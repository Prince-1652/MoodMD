import { spawn, spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';

function runPnpmSync(args) {
  return isWin
    ? spawnSync('cmd.exe', ['/d', '/s', '/c', `pnpm ${args.join(' ')}`], {
        cwd: rootDir,
        stdio: ['ignore', 'inherit', 'inherit'],
      })
    : spawnSync('pnpm', args, {
        cwd: rootDir,
        stdio: ['ignore', 'inherit', 'inherit'],
      });
}

function spawnPnpm(args) {
  return isWin
    ? spawn('cmd.exe', ['/d', '/s', '/c', `pnpm ${args.join(' ')}`], {
        cwd: rootDir,
        stdio: ['ignore', 'inherit', 'inherit'],
      })
    : spawn('pnpm', args, {
        cwd: rootDir,
        stdio: ['ignore', 'inherit', 'inherit'],
      });
}

// Build workspace packages first so API resolves compiled @moodmd/* exports cleanly
const build = runPnpmSync(['--filter', '@moodmd/api...', 'build']);
if (build.status !== 0) {
  process.exit(build.status ?? 1);
}

const children = [
  spawnPnpm(['--filter', '@moodmd/api', 'dev']),
  spawnPnpm(['--filter', '@moodmd/web', 'dev']),
];

let exiting = false;
function shutdown(code = 0) {
  if (exiting) return;
  exiting = true;
  for (const child of children) {
    if (!child.killed) {
      child.kill();
    }
  }
  process.exit(code);
}

for (const child of children) {
  child.on('exit', (code) => {
    if (!exiting && code && code !== 0) shutdown(code);
  });
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
