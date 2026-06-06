// @vitest-environment jsdom
import { describe, expect, test, vi } from 'vitest';
import { insertIntoField } from '../src/content.js';

describe('insertIntoField (textarea)', () => {
  test('inserts at the caret and dispatches a bubbling input event', () => {
    const ta = document.createElement('textarea');
    document.body.appendChild(ta);
    ta.value = 'ab';
    ta.setSelectionRange(1, 1);
    const onInput = vi.fn();
    ta.addEventListener('input', onInput);

    const ok = insertIntoField(ta, 'X');

    expect(ok).toBe(true);
    expect(ta.value).toBe('aXb');
    expect(onInput).toHaveBeenCalledTimes(1);
  });

  test('returns false for a non-editable element', () => {
    const div = document.createElement('div');
    expect(insertIntoField(div, 'x')).toBe(false);
  });
});
