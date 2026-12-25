import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DESKTOP_DIR = path.join(ROOT, 'apps', 'desktop');
const STAGE_DIR = path.join(DESKTOP_DIR, '.stage');
const RELEASE_DIR = path.join(DESKTOP_DIR, 'release');

function run(cmd, cwd = ROOT) {
  console.log(`\n> ${cmd}`);
  execSync(cmd, { cwd, stdio: 'inherit' });
}

function cp(srcRel, destRel = srcRel) {
  const src = path.join(ROOT, srcRel);
  const dest = path.join(STAGE_DIR, destRel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true });
}

console.log('1. Building all workspace packages...');
run('pnpm build');

console.log('2. Preparing clean staging directory...');
fs.rmSync(STAGE_DIR, { recursive: true, force: true });
fs.rmSync(RELEASE_DIR, { recursive: true, force: true });
fs.mkdirSync(STAGE_DIR, { recursive: true });

const electronPkg = JSON.parse(
  fs.readFileSync(path.join(DESKTOP_DIR, 'node_modules', 'electron', 'package.json'), 'utf8'),
);

const stagePkg = {
  name: 'moodmd',
  productName: 'MoodMD',
  version: '0.1.0',
  description: 'Offline Moodboard to DESIGN.md Studio',
  author: 'MoodMD',
  main: 'apps/desktop/main.cjs',
  dependencies: {
    '@fastify/cors': '^10.0.2',
    '@fastify/multipart': '^9.0.3',
    '@fastify/static': '^8.1.0',
    '@modelcontextprotocol/sdk': '^1.11.0',
    archiver: '^7.0.1',
    'better-sqlite3': '^13.2.0',
    'extract-zip': '^2.0.1',
    fastify: '^5.2.1',
    sharp: '^0.33.5',
    ulid: '^2.3.0',
    zod: '^3.24.2',
  },
  build: {
    appId: 'com.moodmd.studio',
    productName: 'MoodMD',
    electronVersion: electronPkg.version,
    electronDist: path.join(DESKTOP_DIR, 'node_modules', 'electron', 'dist'),
    asar: false,
    npmRebuild: false,
    directories: {
      output: '../release',
    },
    win: {
      target: 'nsis',
      icon: 'apps/desktop/assets/icon.ico',
    },
    nsis: {
      oneClick: false,
      perMachine: false,
      allowToChangeInstallationDirectory: true,
      createDesktopShortcut: true,
      createStartMenuShortcut: true,
      shortcutName: 'MoodMD',
      uninstallDisplayName: 'MoodMD',
      deleteAppDataOnUninstall: false,
    },
  },
};

fs.writeFileSync(path.join(STAGE_DIR, 'package.json'), JSON.stringify(stagePkg, null, 2));

cp('apps/desktop/main.cjs');
cp('apps/desktop/assets');
cp('apps/api/dist');
cp('apps/api/package.json');
cp('apps/web/dist');
cp('apps/mcp/dist');
cp('apps/mcp/package.json');

for (const pkg of ['shared', 'db', 'core']) {
  cp(`packages/${pkg}/dist`);
  cp(`packages/${pkg}/package.json`);
}

console.log('3. Installing flat production dependencies...');
run('npm install --omit=dev --no-audit --no-fund', STAGE_DIR);

console.log('4. Linking internal @moodmd/* packages...');
for (const pkg of ['shared', 'db', 'core']) {
  const dest = path.join(STAGE_DIR, 'node_modules', '@moodmd', pkg);
  fs.mkdirSync(dest, { recursive: true });
  fs.cpSync(path.join(STAGE_DIR, 'packages', pkg), dest, { recursive: true });
}
stagePkg.dependencies['@moodmd/shared'] = '0.1.0';
stagePkg.dependencies['@moodmd/db'] = '0.1.0';
stagePkg.dependencies['@moodmd/core'] = '0.1.0';
fs.writeFileSync(path.join(STAGE_DIR, 'package.json'), JSON.stringify(stagePkg, null, 2));

console.log('5. Bundling standalone node.exe...');
const nodeBinSrc = process.execPath;
const nodeBinDest = path.join(STAGE_DIR, 'bin', 'node.exe');
fs.mkdirSync(path.dirname(nodeBinDest), { recursive: true });
fs.copyFileSync(nodeBinSrc, nodeBinDest);

console.log('6. Building NSIS Windows installer (.exe)...');
const builderBin = path.join(DESKTOP_DIR, 'node_modules', '.bin', 'electron-builder.cmd');
run(`"${builderBin}" --win nsis`, STAGE_DIR);

console.log('\nDone! Installer created in:', RELEASE_DIR);
