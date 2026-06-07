import { describe, expect, test, beforeAll } from 'vitest';
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const DIST = new URL('../dist/', import.meta.url);
const p = (f) => new URL(f, DIST);

describe('build smoke', () => {
  beforeAll(() => {
    execSync('node build.mjs', { cwd: new URL('..', import.meta.url), stdio: 'inherit' });
  }, 60_000);

  test('all expected artifacts exist in dist/', () => {
    for (const f of [
      'background.js', 'content.js', 'popup.js', 'dashboard.js', 'onboarding.js',
      'popup.html', 'dashboard.html', 'onboarding.html',
      'icon16.png', 'icon48.png', 'icon128.png', 'manifest.json',
    ]) {
      expect(existsSync(p(f)), `${f} should exist`).toBe(true);
    }
  });

  test('manifest.json is valid JSON with MV3 + the required (minimal) permissions', () => {
    const m = JSON.parse(readFileSync(p('manifest.json'), 'utf8'));
    expect(m.manifest_version).toBe(3);
    for (const perm of ['contextMenus', 'storage', 'identity', 'alarms', 'clipboardWrite']) {
      expect(m.permissions).toContain(perm);
    }
    // Trimmed for Web Store review — these are unused/redundant and must NOT be present.
    expect(m.permissions).not.toContain('scripting');
    expect(m.permissions).not.toContain('activeTab');
  });
});
