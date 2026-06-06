import { describe, expect, test } from 'vitest';
import { escapeHtml } from '../src/ui/escape.js';

describe('escapeHtml', () => {
  test('escapes the five HTML-sensitive characters', () => {
    expect(escapeHtml(`<a href="x">&'`)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
  });
  test('coerces non-strings', () => {
    expect(escapeHtml(42)).toBe('42');
  });
});
