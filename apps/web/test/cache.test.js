import 'fake-indexeddb/auto';
import { describe, expect, test } from 'vitest';
import { IdbCache } from '../src/host/cache.js';

describe('IdbCache', () => {
  test('load null when empty, round-trips a doc, clears', async () => {
    const cache = new IdbCache();
    expect(await cache.load()).toBeNull();
    const doc = { schema: 1, updated: 9, prompts: { a: { id: 'a' } }, tombstones: {} };
    await cache.save(doc);
    const loaded = await cache.load();
    expect(loaded.updated).toBe(9);
    expect(loaded.prompts.a.id).toBe('a');
    await cache.clear();
    expect(await cache.load()).toBeNull();
  });
});
