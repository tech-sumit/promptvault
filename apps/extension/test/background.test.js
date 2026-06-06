import { describe, expect, test } from 'vitest';
import { buildMenuChildren } from '../src/background.js';

const P = (id, category, title) => ({ id, category, title });

describe('buildMenuChildren', () => {
  test('not connected → a single finish-setup child', () => {
    expect(buildMenuChildren([P('a', 'snippet', 'A')], false)).toEqual([
      { id: 'pv-setup', title: 'Finish PromptVault setup' },
    ]);
  });
  test('connected but empty → a single open-dashboard child', () => {
    expect(buildMenuChildren([], true)).toEqual([
      { id: 'pv-empty', title: 'No prompts yet — open dashboard' },
    ]);
  });
  test('connected with prompts → labelled inject children capped at 18', () => {
    const prompts = Array.from({ length: 20 }, (_, i) => P(`id${i}`, 'snippet', `T${i}`));
    const children = buildMenuChildren(prompts, true);
    expect(children).toHaveLength(18);
    expect(children[0]).toEqual({ id: 'pv-inject:id0', title: '[snippet] T0' });
  });
});
