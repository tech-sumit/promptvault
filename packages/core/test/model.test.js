import { describe, expect, test } from 'vitest';
import { CATEGORIES, CATEGORY_IDS, uid, normalizePrompt, emptyDoc } from '../src/model.js';

describe('categories', () => {
  test('has the six fixed categories with id and label', () => {
    expect(CATEGORIES.map((c) => c.id)).toEqual([
      'preface', 'guardrail', 'system', 'personal', 'snippet', 'media',
    ]);
    expect(CATEGORIES.every((c) => c.id && c.label && c.hint)).toBe(true);
    expect(CATEGORY_IDS.has('snippet')).toBe(true);
  });
});

describe('uid', () => {
  test('returns a non-empty string and is unique across calls', () => {
    const a = uid();
    const b = uid();
    expect(typeof a).toBe('string');
    expect(a.length).toBeGreaterThan(0);
    expect(a).not.toBe(b);
  });
});

describe('normalizePrompt', () => {
  const now = 1000;

  test('fills id, created, updated, defaults, and title fallback', () => {
    const p = normalizePrompt({ body: 'x'.repeat(60), category: 'snippet' }, now);
    expect(p.id).toBeTruthy();
    expect(p.created).toBe(now);
    expect(p.updated).toBe(now);
    expect(p.tags).toEqual([]);
    expect(p.title).toBe('x'.repeat(40)); // fallback = body.slice(0,40)
  });

  test('preserves id and created on update, bumps updated', () => {
    const p = normalizePrompt(
      { id: 'abc', created: 1, title: 'Keep', body: 'b', category: 'system', tags: ['t'] },
      now,
    );
    expect(p.id).toBe('abc');
    expect(p.created).toBe(1);
    expect(p.updated).toBe(now);
    expect(p.title).toBe('Keep');
    expect(p.tags).toEqual(['t']);
  });

  test('falls back to snippet for an unknown category', () => {
    const p = normalizePrompt({ body: 'b', category: 'nonsense' }, now);
    expect(p.category).toBe('snippet');
  });
});

describe('emptyDoc', () => {
  test('returns a fresh schema-1 document', () => {
    const d = emptyDoc();
    expect(d).toEqual({ schema: 1, updated: 0, prompts: {}, tombstones: {} });
  });
});
