import { describe, expect, test, beforeAll } from 'vitest';
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const root = new URL('..', import.meta.url);
const p = (f) => new URL(`dist/${f}`, root);

describe('web build smoke', () => {
  beforeAll(() => {
    execSync('npm run build', { cwd: root, stdio: 'inherit' });
  }, 120_000);

  test('landing and portal HTML are emitted', () => {
    expect(existsSync(p('index.html')), 'landing index.html').toBe(true);
    expect(existsSync(p('app/index.html')), 'portal app/index.html').toBe(true);
  });
});
