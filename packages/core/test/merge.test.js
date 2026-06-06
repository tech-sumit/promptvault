import { describe, expect, test } from 'vitest';
import { mergeVaults, pruneTombstones } from '../src/merge.js';
import { emptyDoc } from '../src/model.js';

function prompt(id, updated, body = 'b') {
  return { id, title: id, category: 'snippet', body, tags: [], created: 0, updated };
}
function doc(prompts = {}, tombstones = {}) {
  return { schema: 1, updated: 0, prompts, tombstones };
}

describe('mergeVaults', () => {
  test('union of disjoint prompts; counts pulled and pushed', () => {
    const local = doc({ a: prompt('a', 10) });
    const remote = doc({ b: prompt('b', 20) });
    const { doc: merged, summary } = mergeVaults(local, remote);
    expect(Object.keys(merged.prompts).sort()).toEqual(['a', 'b']);
    expect(summary.pushed).toBe(1); // a is local-only
    expect(summary.pulled).toBe(1); // b is remote-only
  });

  test('same id: newer updated wins and counts as a conflict', () => {
    const local = doc({ a: prompt('a', 10, 'old') });
    const remote = doc({ a: prompt('a', 20, 'new') });
    const { doc: merged, summary } = mergeVaults(local, remote);
    expect(merged.prompts.a.body).toBe('new');
    expect(summary.pulled).toBe(1);
    expect(summary.conflicts).toBe(1);
  });

  test('equal timestamps: no conflict, no pull/push', () => {
    const local = doc({ a: prompt('a', 10) });
    const remote = doc({ a: prompt('a', 10) });
    const { summary } = mergeVaults(local, remote);
    expect(summary).toEqual({ pulled: 0, pushed: 0, conflicts: 0, deleted: 0 });
  });

  test('tombstone newer than prompt deletes it and counts deleted', () => {
    const local = doc({ a: prompt('a', 10) });
    const remote = doc({}, { a: 20 });
    const { doc: merged, summary } = mergeVaults(local, remote);
    expect(merged.prompts.a).toBeUndefined();
    expect(merged.tombstones.a).toBe(20);
    expect(summary.deleted).toBe(1);
  });

  test('prompt re-created after a tombstone survives (updated > tombstone)', () => {
    const local = doc({ a: prompt('a', 30) });
    const remote = doc({}, { a: 20 });
    const { doc: merged } = mergeVaults(local, remote);
    expect(merged.prompts.a).toBeDefined();
    expect(merged.tombstones.a).toBeUndefined();
  });

  test('keeps the newer of two tombstones', () => {
    const local = doc({}, { a: 5 });
    const remote = doc({}, { a: 9 });
    const { doc: merged } = mergeVaults(local, remote);
    expect(merged.tombstones.a).toBe(9);
  });

  test('merging against an empty remote pushes everything', () => {
    const local = doc({ a: prompt('a', 10), b: prompt('b', 11) });
    const { summary } = mergeVaults(local, emptyDoc());
    expect(summary.pushed).toBe(2);
    expect(summary.pulled).toBe(0);
  });
});

describe('pruneTombstones', () => {
  test('removes tombstones older than maxAgeMs, keeps recent', () => {
    const now = 100 * 24 * 3600 * 1000; // day 100
    const d = doc({}, { old: 1000, recent: now - 1000 });
    const pruned = pruneTombstones(d, now, 90 * 24 * 3600 * 1000);
    expect(pruned.tombstones.old).toBeUndefined();
    expect(pruned.tombstones.recent).toBe(now - 1000);
  });
});
