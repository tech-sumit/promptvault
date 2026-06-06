import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { makeFakeChrome } from './fake-chrome.js';
import { ChromeStorageCache } from '../src/host/cache.js';

beforeEach(() => { globalThis.chrome = makeFakeChrome(); });
afterEach(() => { delete globalThis.chrome; });

describe('ChromeStorageCache', () => {
  test('load returns null when empty, round-trips a doc, and clears', async () => {
    const cache = new ChromeStorageCache();
    expect(await cache.load()).toBeNull();
    const doc = { schema: 1, updated: 7, prompts: {}, tombstones: {} };
    await cache.save(doc);
    expect((await cache.load()).updated).toBe(7);
    await cache.clear();
    expect(await cache.load()).toBeNull();
  });
});
