import { accessSync, constants, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const marker = '# destek-api managed startup';

export function shellQuote(value) {
  if (/[\r\n\0]/.test(value)) throw new Error('Invalid command path');
  return `'${value.replaceAll("'", "'\\''")}'`;
}

export function startupEntry(node, pm2, config, home, currentPath) {
  const searchPath = [path.posix.dirname(node), ...currentPath.split(':')].filter(Boolean).join(':');
  const command = [
    'env', shellQuote(`PATH=${searchPath}`), shellQuote(node), shellQuote(pm2),
    'startOrRestart', shellQuote(config), '--only destek-api --update-env',
    '>>', shellQuote(path.posix.join(home, '.pm2', 'destek-api-startup.log')), '2>&1',
  ].join(' ').replaceAll('%', '\\%');
  return `@reboot ${command} ${marker}`;
}

export function mergeStartup(existing, entry) {
  const lines = existing.split('\n').filter(line => !line.trimEnd().endsWith(marker));
  while (lines.at(-1) === '') lines.pop();
  return [...lines, entry, ''].join('\n');
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${path.basename(command)} failed (${result.status})`);
  return result;
}

function main(action) {
  if (!['start', 'restart', 'startup'].includes(action)) throw new Error('Use start, restart or startup');
  if (process.platform !== 'linux') throw new Error('Run this command on the Linux server as the site user.');
  const config = path.join(root, 'ecosystem.config.cjs');
  if (!existsSync(path.join(root, 'backend', 'dist', 'src', 'server.js'))) {
    throw new Error('Build the API first: npm run build -w backend');
  }
  const pm2 = (process.env.PATH ?? '').split(path.delimiter).map(dir => path.join(dir, 'pm2')).find(candidate => {
    try { accessSync(candidate, constants.X_OK); return true; } catch { return false; }
  });
  if (!pm2) throw new Error('PM2 was not found in PATH.');

  let cron;
  if (action === 'startup') {
    const existing = spawnSync('crontab', ['-l'], {
      encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' },
    });
    if (existing.error) throw existing.error;
    if (existing.status !== 0 && !(existing.status === 1 && /no crontab for/i.test(existing.stderr))) {
      throw new Error(`Cannot read crontab: ${existing.stderr.trim()}`);
    }
    cron = mergeStartup(existing.stdout, startupEntry(process.execPath, pm2, config, homedir(), process.env.PATH ?? ''));
  }

  run(process.execPath, [pm2, 'startOrRestart', config, '--only', 'destek-api', '--update-env']);
  run(process.execPath, [pm2, 'save']);
  if (cron !== undefined) {
    run('crontab', ['-'], { input: cron, encoding: 'utf8', stdio: ['pipe', 'inherit', 'inherit'] });
    console.log('Linux startup installed for the current site user. Other cron jobs were preserved.');
  }
  run(process.execPath, [pm2, 'status']);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv[2]); }
  catch (error) { console.error(error instanceof Error ? error.message : String(error)); process.exitCode = 1; }
}
