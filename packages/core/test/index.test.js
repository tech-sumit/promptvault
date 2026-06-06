import { describe, expect, test } from 'vitest';
import * as core from '../src/index.js';

describe('public API', () => {
  test('exports the documented surface', () => {
    expect(typeof core.createVault).toBe('function');
    expect(typeof core.mergeVaults).toBe('function');
    expect(typeof core.pruneTombstones).toBe('function');
    expect(typeof core.normalizePrompt).toBe('function');
    expect(typeof core.uid).toBe('function');
    expect(typeof core.emptyDoc).toBe('function');
    expect(typeof core.DriveClient).toBe('function');
    expect(core.ConflictError.prototype instanceof Error).toBe(true);
    expect(Array.isArray(core.CATEGORIES)).toBe(true);
    expect(core.SCHEMA_VERSION).toBe(1);
  });
});
