import {test,expect,type Page} from '@playwright/test';
const customerId='11111111-1111-4111-8111-111111111111';
async function setup(page:Page, failDelete=false){
 const files=[{id:'remove',originalName:'Silinecek.png',mimeType:'image/png',size:100},{id:'keep',originalName:'Kalacak.png',mimeType:'image/png',size:100}];
 const counts={details:0,files:0,previews:0};let deleted=false;let release!:()=>void;
 const gate=new Promise<void>(resolve=>{release=resolve});
 const customer={id:customerId,name:'Test customer',company:'Test company',email:'test@example.invalid',phone:'5301234567',role:'CUSTOMER',isActive:true};
 await page.route('**/socket.io/**',route=>route.abort());
 await page.route('**/api/v1/**',async route=>{
  const path=new URL(route.request().url()).pathname.replace('/api/v1','');
  if(path==='/auth/refresh')return route.fulfill({json:{data:{accessToken:'test',user:{id:'admin',name:'Test admin',role:'ADMIN'}}}});
  if(path===`/customers/${customerId}/files/remove`&&route.request().method()==='DELETE'){
   if(failDelete)return route.fulfill({status:500,json:{error:{message:'Dosya silinemedi.'}}});
   deleted=true;return route.fulfill({json:{success:true,data:{id:'remove'}}});
  }
  if(path===`/customers/${customerId}`){counts.details++;return route.fulfill({json:{data:customer}})}
  if(path===`/customers/${customerId}/relations`)return route.fulfill({json:{data:{customer,children:[]}}});
  if(path===`/customers/${customerId}/files`){counts.files++;if(counts.files>1)await gate;return route.fulfill({json:{data:files.filter(file=>!deleted||file.id!=='remove')}})}
  if(path.endsWith('/download')){counts.previews++;return route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jG1kAAAAASUVORK5CYII=','base64')})}
  return route.fulfill({json:{success:true,data:[],pagination:{page:1,totalPages:1,total:0}}});
 });
 await page.goto(`/admin/customers/${customerId}`,{waitUntil:'domcontentloaded'});
 await expect(page.getByRole('button',{name:'Silinecek.png sil',exact:true})).toBeVisible();
 await expect(page.locator('img.customer-management-file-preview')).toHaveCount(2);
 return {counts,release};
}
test('successful file deletion updates the list without waiting for refresh or downloading other previews',async({page})=>{
 const {counts,release}=await setup(page);
 try{
  await page.getByRole('button',{name:'Silinecek.png sil',exact:true}).click();
  await expect.poll(()=>counts.files).toBe(2);
  await expect(page.getByRole('button',{name:'Silinecek.png sil',exact:true})).toHaveCount(0,{timeout:1500});
  await expect(page.getByRole('button',{name:'Kalacak.png sil',exact:true})).toBeEnabled();
  expect(counts.details).toBe(1);expect(counts.previews).toBe(2);
  release();await expect(page.locator('img.customer-management-file-preview')).toHaveCount(1);
 }finally{release()}
});
test('failed file deletion keeps both files and shows the error',async({page})=>{
 const {counts,release}=await setup(page,true);
 try{
  await page.getByRole('button',{name:'Silinecek.png sil',exact:true}).click();
  await expect(page.getByText('Dosya silinemedi.',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Silinecek.png sil',exact:true})).toBeEnabled();
  await expect(page.locator('img.customer-management-file-preview')).toHaveCount(2);
  expect(counts.files).toBe(1);expect(counts.details).toBe(1);expect(counts.previews).toBe(2);
 }finally{release()}
});
