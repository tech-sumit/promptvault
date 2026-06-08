import * as esbuild from 'esbuild';
import { cpSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';

const watch = process.argv.includes('--watch');

const entryPoints = [
  { in: 'src/background.js', out: 'background' },
  { in: 'src/content.js', out: 'content' },
  { in: 'src/pages/popup.js', out: 'popup' },
  { in: 'src/pages/dashboard.js', out: 'dashboard' },
  { in: 'src/pages/onboarding.js', out: 'onboarding' },
  { in: 'src/offscreen.js', out: 'offscreen' },
];

const opts = {
  entryPoints,
  bundle: true,
  format: 'iife',
  target: 'chrome120',
  outdir: 'dist',
  logLevel: 'info',
};

function copyStatic() {
  if (!existsSync('icons/icon16.png')) execSync('node scripts/gen-icons.mjs', { stdio: 'inherit' });
  cpSync('manifest.json', 'dist/manifest.json');
  for (const f of ['popup.html', 'dashboard.html', 'onboarding.html', 'offscreen.html']) cpSync(`src/pages/${f}`, `dist/${f}`);
  for (const s of [16, 48, 128]) cpSync(`icons/icon${s}.png`, `dist/icon${s}.png`);
}

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });

if (watch) {
  const ctx = await esbuild.context(opts);
  await ctx.watch();
  copyStatic();
  console.log('watching… (static copied once; re-run for html/icon changes)');
} else {
  await esbuild.build(opts);
  copyStatic();
  console.log('build complete → dist/');
}
