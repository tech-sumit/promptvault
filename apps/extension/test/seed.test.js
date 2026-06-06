import { describe, expect, test } from 'vitest';
import { seedIfEmpty } from '../src/host/seed.js';

function fakeVault() {
  const prompts = [];
  return {
    list: () => prompts,
    save: async (p) => { prompts.push(p); return p; },
  };
}

describe('seedIfEmpty', () => {
  test('seeds four starter prompts into an empty vault', async () => {
    const v = fakeVault();
    const n = await seedIfEmpty(v);
    expect(n).toBe(4);
    expect(v.list()).toHaveLength(4);
    expect(v.list().every((p) => p.tags.includes('starter'))).toBe(true);
  });

  test('seeds nothing into a non-empty vault', async () => {
    const v = fakeVault();
    await v.save({ body: 'x', category: 'snippet', tags: [] });
    expect(await seedIfEmpty(v)).toBe(0);
    expect(v.list()).toHaveLength(1);
  });
});
