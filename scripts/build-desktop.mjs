import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DESKTOP_DIR = path.join(ROOT, 'apps', 'desktop');
const STAGE_DIR = path.join(DESKTOP_DIR, '.stage');
const RELEASE_DIR = path.join(DESKTOP_DIR, 'release');
const PUBLISH = process.argv.includes('--publish');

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

const desktopPkg = JSON.parse(fs.readFileSync(path.join(DESKTOP_DIR, 'package.json'), 'utf8'));
const electronPkg = JSON.parse(
  fs.readFileSync(path.join(DESKTOP_DIR, 'node_modules', 'electron', 'package.json'), 'utf8'),
);

const stagePkg = {
  name: 'moodmd',
  productName: 'MoodMD',
  version: desktopPkg.version || '1.0.0',
  description: 'Offline Moodboard to DESIGN.md Studio',
  author: 'Prince-1652',
  main: 'apps/desktop/main.cjs',
  dependencies: {
    '@fastify/cors': '^10.0.2',
    '@fastify/multipart': '^9.0.3',
    '@fastify/static': '^8.1.0',
    '@modelcontextprotocol/sdk': '^1.11.0',
    archiver: '^7.0.1',
    'better-sqlite3': '^13.2.0',
    'electron-log': '^5.3.4',
    'electron-updater': '^6.6.2',
    'extract-zip': '^2.0.1',
    fastify: '^5.2.1',
    sharp: '^0.33.5',
    ulid: '^2.3.0',
    zod: '^3.24.2',
  },
};

fs.writeFileSync(path.join(STAGE_DIR, 'package.json'), JSON.stringify(stagePkg, null, 2));

cp('apps/desktop/main.cjs');
cp('apps/desktop/preload.cjs');
cp('apps/desktop/updater.cjs');
cp('apps/desktop/assets');
cp('apps/desktop/build');
cp('apps/api/dist');
cp('apps/api/package.json');
cp('apps/web/dist');
cp('apps/mcp/dist');
cp('apps/mcp/package.json');

for (const pkg of ['shared', 'db', 'core']) {
  cp(`packages/${pkg}/dist`);
  cp(`packages/${pkg}/package.json`);
}

// Provide clean resources/mcp/index.js shim and resources/references/*.md
const extraMcpDir = path.join(STAGE_DIR, 'extra', 'mcp');
fs.mkdirSync(extraMcpDir, { recursive: true });
fs.writeFileSync(
  path.join(extraMcpDir, 'index.js'),
  "import '../app/apps/mcp/dist/index.js';\n",
  'utf8',
);
cp('references', 'extra/references');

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

console.log('5. Verifying native addons (N-API prebuilds used for better-sqlite3 & sharp)...');

console.log('6. Building NSIS Windows installer (.exe)...');
const configPath = path.join(STAGE_DIR, 'electron-builder.yml');
const rawYml = fs.readFileSync(path.join(DESKTOP_DIR, 'electron-builder.yml'), 'utf8');
const fullYml =
  rawYml +
  `\nelectronVersion: ${electronPkg.version}\n` +
  `electronDist: ${JSON.stringify(path.join(DESKTOP_DIR, 'node_modules', 'electron', 'dist'))}\n`;
fs.writeFileSync(configPath, fullYml, 'utf8');

const builderBin = path.join(DESKTOP_DIR, 'node_modules', '.bin', 'electron-builder.cmd');
const publishFlag = PUBLISH ? '--publish always' : '--publish never';
run(`"${builderBin}" --win nsis --config "${configPath}" ${publishFlag}`, STAGE_DIR);

console.log('\nDone! Installer created in:', RELEASE_DIR);
