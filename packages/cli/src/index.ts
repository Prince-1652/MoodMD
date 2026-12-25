#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as p from '@clack/prompts';
import pc from 'picocolors';
import { getIdeRegistry, type IdeEntry } from './registry.js';
import {
  getInstalledSkillVersion,
  installMcpConfig,
  installSkill,
  isMcpConfigured,
  uninstallMcpConfig,
  uninstallSkill,
  type RuntimeManifest,
} from './config.js';

const CLI_VERSION = '1.0.2';
const RELEASES_URL = 'https://github.com/Prince-1652/MoodMD/releases/latest';

const BANNER = `
  __  __                 _ __  __ ____  
 |  \\/  | ___   ___   __| |  \\/  |  _ \\ 
 | |\\/| |/ _ \\ / _ \\ / _\` | |\\/| | | | |
 | |  | | (_) | (_) | (_| | |  | | |_| |
 |_|  |_|\\___/ \\___/ \\__,_|_|  |_|____/ 
`;

function loadRuntimeManifest(): RuntimeManifest | null {
  const home = process.env.USERPROFILE || os.homedir();
  const manifestPath = path.join(home, '.moodmd', 'runtime.json');
  if (!fs.existsSync(manifestPath)) return null;
  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as RuntimeManifest;
    if (!manifest.executablePath || !fs.existsSync(manifest.executablePath)) {
      return null;
    }
    return manifest;
  } catch {
    return null;
  }
}

function resolveSkillTemplateDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '..', 'templates', 'skill');
}

function printBanner(): void {
  console.log(pc.bold(BANNER));
  console.log(pc.dim(`  MoodMD CLI v${CLI_VERSION} — Offline Moodboard to DESIGN.md`));
  console.log('');
}

function parseFlagAgents(args: string[]): string[] | null {
  const idx = args.indexOf('--agent');
  if (idx === -1 || !args[idx + 1]) return null;
  return args[idx + 1]
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

async function runSetup(args: string[]): Promise<void> {
  const runtime = loadRuntimeManifest();
  if (!runtime) {
    p.log.error('MoodMD Desktop installation not found (~/.moodmd/runtime.json missing or outdated).');
    p.log.info(`Install and launch MoodMD Desktop first: ${pc.underline(RELEASES_URL)}`);
    process.exit(1);
  }

  const registry = getIdeRegistry();
  const installAll = args.includes('--all');
  const flagAgents = parseFlagAgents(args);

  let selected: IdeEntry[];
  if (installAll) {
    selected = registry;
  } else if (flagAgents) {
    selected = registry.filter((i) => flagAgents.includes(i.id));
    if (selected.length === 0) {
      p.log.error(`No matching IDE IDs for --agent ${flagAgents.join(',')}`);
      process.exit(1);
    }
  } else {
    p.intro(pc.dim('[Up/Down] Move  [Space] Toggle  [A] All  [Enter] Install'));
    const choices = await p.multiselect({
      message: 'Select AI IDEs to configure with MoodMD MCP + skill:',
      options: registry.map((ide) => ({
        value: ide.id,
        label: ide.name,
        hint: ide.detected
          ? ide.skillDir
            ? 'detected — MCP + skill'
            : 'detected — MCP only'
          : ide.skillDir
            ? 'not detected — MCP + skill'
            : 'not detected — MCP only',
      })),
      initialValues: registry.filter((i) => i.detected).map((i) => i.id),
      required: true,
    });

    if (p.isCancel(choices)) {
      p.cancel('Setup cancelled.');
      process.exit(0);
    }
    const chosenSet = new Set(choices as string[]);
    selected = registry.filter((i) => chosenSet.has(i.id));
  }

  const templateDir = resolveSkillTemplateDir();
  const s = p.spinner();
  s.start(`Configuring ${selected.length} IDE(s)...`);

  for (const ide of selected) {
    installMcpConfig(ide, runtime);
    installSkill(ide, templateDir, runtime.skillVersion || CLI_VERSION);
  }

  s.stop(`Configured ${selected.map((i) => i.name).join(', ')}`);

  p.note(
    [
      '1. Restart your selected AI IDE(s).',
      '2. Open MoodMD, add inspo images/notes/fonts, and pick Web, App, or Both.',
      '3. Ask your AI IDE: "Generate design from my <board-name> moodboard."',
    ].join('\n'),
    'How to Use',
  );

  p.outro('MoodMD setup complete.');
}

function runStatus(): void {
  const runtime = loadRuntimeManifest();
  console.log(
    runtime
      ? pc.green(`  Runtime: v${runtime.appVersion} (${runtime.executablePath})`)
      : pc.yellow(`  Runtime: not found (install from ${RELEASES_URL})`),
  );
  console.log(runtime ? pc.dim(`  DataDir: ${runtime.dataDir}\n`) : '\n');

  for (const ide of getIdeRegistry()) {
    const mcpOk = isMcpConfigured(ide);
    const skillVer = getInstalledSkillVersion(ide);
    const badge = ide.detected ? pc.green('detected') : pc.dim('absent  ');
    const mcpLabel = mcpOk ? pc.green('MCP: ok') : pc.dim('MCP: --');
    const skillLabel = !ide.skillDir
      ? pc.dim('Skill: n/a')
      : skillVer
        ? pc.green(`Skill: v${skillVer}`)
        : pc.dim('Skill: --');
    console.log(`  ${ide.name.padEnd(20)} ${badge}  ${mcpLabel.padEnd(16)}  ${skillLabel}`);
  }
}

async function runUninstall(args: string[]): Promise<void> {
  const installed = getIdeRegistry().filter(
    (ide) => isMcpConfigured(ide) || Boolean(getInstalledSkillVersion(ide)),
  );
  if (installed.length === 0) {
    p.log.info('No MoodMD IDE integrations found to remove.');
    return;
  }

  let selected: IdeEntry[];
  if (args.includes('--all')) {
    selected = installed;
  } else {
    const choices = await p.multiselect({
      message: 'Select AI IDEs to remove MoodMD from (your moodboard data is kept safe):',
      options: installed.map((ide) => ({ value: ide.id, label: ide.name })),
      initialValues: installed.map((i) => i.id),
      required: true,
    });
    if (p.isCancel(choices)) {
      p.cancel('Uninstall cancelled.');
      process.exit(0);
    }
    const chosenSet = new Set(choices as string[]);
    selected = installed.filter((i) => chosenSet.has(i.id));
  }

  for (const ide of selected) {
    uninstallMcpConfig(ide);
    uninstallSkill(ide);
  }
  p.outro(`Removed MoodMD from ${selected.map((i) => i.name).join(', ')}. Data in ~/.moodmd/data was untouched.`);
}

async function main(): Promise<void> {
  if (process.platform !== 'win32') {
    console.error('MoodMD Desktop is currently Windows-only. macOS & Linux support is coming soon.');
    process.exit(1);
  }

  printBanner();
  const [command = 'setup', ...rest] = process.argv.slice(2);

  if (command === 'status') {
    runStatus();
  } else if (command === 'uninstall') {
    await runUninstall(rest);
  } else if (command === 'setup') {
    await runSetup(rest);
  } else {
    console.log('Usage: moodmd [setup | status | uninstall] [--all] [--agent id1,id2]');
  }
}

main().catch((err) => {
  p.log.error((err as Error).message);
  process.exit(1);
});
