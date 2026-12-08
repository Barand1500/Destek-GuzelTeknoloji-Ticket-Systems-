import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,randomInt} from 'node:crypto';
import {db} from '../src/config/db.js';
import {register,login,issue,refresh} from '../src/services/auth.service.js';
import {resolveActor} from '../src/middleware/auth.js';
import {createCustomer,createUser,deleteCustomer,deleteUser,updateCustomer,updateProfile,profile} from '../src/services/management.service.js';
import {profileSchema} from '../src/validators/management.js';
import type {Actor} from '../src/types/express.js';
after(async()=>db.$disconnect());

test('account deletion releases login identity while preserving history and isolating replacement accounts',async t=>{
 const suffix=randomUUID(),password='Lifecycle-test-123!';
 const owner=await db.user.create({data:{name:'Lifecycle owner '+suffix,role:'ADMIN',passwordHash:'fixture'}});
 const actor:Actor={id:owner.id,name:owner.name,email:'',role:'ADMIN',departmentIds:[],sessionId:''};
 const department=await db.department.create({data:{name:'Lifecycle '+suffix}});
 const ids=[owner.id];
 const phone=()=> '05'+String(randomInt(100000000,999999999));
 try{
  await t.test('registered customer deletion releases email, revokes every session, preserves history and permits fresh registration',async()=>{
   const email='registered-'+suffix+'@example.invalid';
   const old=await register({name:'Old customer',email,password});ids.push(old.user.id);
   const second=await login({email,password});
   const conversation=await db.conversation.create({data:{subject:'Preserved history',customerId:old.user.id,departmentId:department.id,channel:'TICKET',searchSubject:'preserved history'}});
   await deleteCustomer(actor,old.user.id);
   const stored=await db.user.findUniqueOrThrow({where:{id:old.user.id}});
   assert.equal(stored.loginEmail,null);assert.equal(stored.email,email);assert.equal(stored.isActive,false);assert(stored.deletedAt);
   assert.equal(await db.session.count({where:{userId:old.user.id,revokedAt:null}}),0);
   await assert.rejects(resolveActor(old.accessToken));await assert.rejects(refresh(second.refreshToken));await assert.rejects(login({email,password}));
   const history=await db.conversation.findUniqueOrThrow({where:{id:conversation.id}});assert.equal(history.customerId,old.user.id);assert(history.deletedAt);
   const fresh=await register({name:'Replacement customer',email,password});ids.push(fresh.user.id);
   assert.notEqual(fresh.user.id,old.user.id);assert.equal((await login({email,password})).user.id,fresh.user.id);
   assert.equal(await db.conversation.count({where:{customerId:fresh.user.id}}),0);
   assert.equal(await db.agreement.count({where:{customerId:fresh.user.id}}),0);
   assert.equal((await resolveActor(fresh.accessToken)).id,fresh.user.id);
  });
  await t.test('staff-created customer can set first password after deleting an earlier login with the same email',async()=>{
   const email='contact-'+suffix+'@example.invalid';
   const old=await register({name:'Old contact',email,password});ids.push(old.user.id);await deleteCustomer(actor,old.user.id);
   const fresh=await createCustomer(actor,{name:'New contact',company:'Test company',email,phone:phone()});ids.push(fresh.id);
   const verified=new Date();const session=await issue(fresh.id,db,verified);
   await db.customerLoginChallenge.create({data:{userId:fresh.id,email,codeHash:'x'.repeat(64),expiresAt:new Date(Date.now()+3600000),consumedAt:verified}});
   const customer=await resolveActor(session.accessToken);assert.equal((await profile(customer)).canSetPasswordWithoutCurrent,true);
   await updateProfile(customer,profileSchema.parse({password}));assert.equal((await login({email,password})).user.id,fresh.id);
   await deleteCustomer(actor,fresh.id);assert.equal(await db.session.count({where:{userId:fresh.id,revokedAt:null}}),0);
  });
  await t.test('inactive customer keeps reserved identity and cannot be duplicated',async()=>{
   const email='inactive-'+suffix+'@example.invalid';const account=await register({name:'Inactive contact',email,password});ids.push(account.user.id);
   await updateCustomer(actor,account.user.id,{isActive:false});
   assert.equal((await db.user.findUniqueOrThrow({where:{id:account.user.id}})).loginEmail,email);
   await assert.rejects(register({name:'Duplicate contact',email,password}),{code:'CUSTOMER_EMAIL_EXISTS'});
   await updateCustomer(actor,account.user.id,{isActive:true});assert.equal((await login({email,password})).user.id,account.user.id);
  });
  await t.test('administrator and agent creation, login, deletion and email reuse still work',async()=>{
   for(const role of ['ADMIN','AGENT'] as const){
    const email=role.toLowerCase()+'-'+suffix+'@example.invalid';
    const input={name:'Lifecycle '+role,email,password,role,departmentIds:role==='AGENT'?[department.id]:[],skills:[]};
    const staff=await createUser(actor,input);ids.push(staff.id);const session=await login({email,password});assert.equal((await resolveActor(session.accessToken)).role,role);
    await deleteUser(actor,staff.id);assert.equal((await db.user.findUniqueOrThrow({where:{id:staff.id}})).loginEmail,null);
    await assert.rejects(resolveActor(session.accessToken));await assert.rejects(refresh(session.refreshToken));await assert.rejects(login({email,password}));
    const replacement=await createUser(actor,input);ids.push(replacement.id);assert.equal((await login({email,password})).user.id,replacement.id);
   }
  });
 }finally{
  await db.conversationMessage.deleteMany({where:{conversation:{customerId:{in:ids}}}});await db.conversation.deleteMany({where:{customerId:{in:ids}}});
  await db.notification.deleteMany({where:{OR:[{userId:{in:ids}},{message:{contains:suffix}}]}});
  await db.activityLog.deleteMany({where:{userId:{in:ids}}});await db.customerLoginChallenge.deleteMany({where:{userId:{in:ids}}});await db.session.deleteMany({where:{userId:{in:ids}}});
  await db.departmentAgent.deleteMany({where:{userId:{in:ids}}});await db.user.deleteMany({where:{id:{in:ids}}});await db.department.delete({where:{id:department.id}});
 }
});


