import { SCHEMA_VERSION } from './model.js';

const NINETY_DAYS = 90 * 24 * 3600 * 1000;

// Reconcile two vault documents with per-prompt last-write-wins + tombstones.
// `summary` is reported relative to `local`: what the merge pulled from remote,
// what local will push to remote, deletions applied, and same-id timestamp clashes.
export function mergeVaults(local, remote) {
  const ids = new Set([
    ...Object.keys(local.prompts), ...Object.keys(remote.prompts),
    ...Object.keys(local.tombstones), ...Object.keys(remote.tombstones),
  ]);

  const prompts = {};
  const tombstones = {};
  let pulled = 0, pushed = 0, conflicts = 0, deleted = 0;

  for (const id of ids) {
    const lp = local.prompts[id];
    const rp = remote.prompts[id];
    const tomb = Math.max(local.tombstones[id] || 0, remote.tombstones[id] || 0);

    let winner = null;
    let side = null;
    if (lp && rp) {
      if (lp.updated !== rp.updated) conflicts++;
      if (rp.updated > lp.updated) { winner = rp; side = 'remote'; }
      else { winner = lp; side = 'local'; }
    } else if (lp) {
      winner = lp; side = 'local';
    } else if (rp) {
      winner = rp; side = 'remote';
    }

    if (winner && tomb > winner.updated) {
      // A live prompt (on either side) is removed by a newer tombstone.
      tombstones[id] = tomb;
      deleted++;
      continue;
    }
    if (winner) {
      prompts[id] = winner;
      if (side === 'remote' && (!lp || lp.updated < rp.updated)) pulled++;
      else if (side === 'local' && (!rp || rp.updated < lp.updated)) pushed++;
    } else if (tomb) {
      tombstones[id] = tomb;
    }
  }

  return {
    doc: {
      schema: SCHEMA_VERSION,
      updated: Math.max(local.updated || 0, remote.updated || 0),
      prompts,
      tombstones,
    },
    summary: { pulled, pushed, conflicts, deleted },
  };
}

export function pruneTombstones(doc, now, maxAgeMs = NINETY_DAYS) {
  const tombstones = {};
  for (const [id, t] of Object.entries(doc.tombstones)) {
    if (now - t <= maxAgeMs) tombstones[id] = t;
  }
  return { ...doc, tombstones };
}
