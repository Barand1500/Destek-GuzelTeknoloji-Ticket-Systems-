import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeStartup, shellQuote, startupEntry } from './pm2.mjs';

test('startup uses absolute Node and PM2 paths with the project configuration', () => {
  const entry = startupEntry('/home/site/.nvm/bin/node', '/home/site/.nvm/bin/pm2', '/home/site/my app/ecosystem.config.cjs', '/home/site', '/usr/bin:/bin');
  assert.match(entry, /^@reboot env 'PATH=\/home\/site\/\.nvm\/bin:\/usr\/bin:\/bin'/);
  assert.ok(entry.includes("'/home/site/.nvm/bin/node' '/home/site/.nvm/bin/pm2'"));
  assert.ok(entry.includes("'/home/site/my app/ecosystem.config.cjs' --only destek-api --update-env"));
});

test('install preserves other jobs and replaces only its own entry without duplicates', () => {
  const other = '# backups\n0 3 * * * /home/site/backup.sh\n@reboot other-service\n';
  const old = startupEntry('/old/node', '/old/pm2', '/app/ecosystem.config.cjs', '/home/site', '/bin');
  const next = startupEntry('/new/node', '/new/pm2', '/app/ecosystem.config.cjs', '/home/site', '/bin');
  const merged = mergeStartup(other + old + '\n', next);
  assert.equal(merged, other + next + '\n');
  assert.equal(mergeStartup(merged, next), merged);
  assert.equal(mergeStartup('', next), next + '\n');
});

test('shell and cron special characters are escaped and multiline paths rejected', () => {
  assert.equal(shellQuote("a'b"), "'a'\\''b'");
  assert.throws(() => shellQuote('bad\npath'));
  const entry = startupEntry('/node', '/pm2', '/app/100%/ecosystem.config.cjs', '/home/site', '/bin');
  assert.ok(entry.includes('100\\%'));
});
