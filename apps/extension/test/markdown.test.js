import { describe, expect, test } from 'vitest';
import { renderMarkdown } from '../src/ui/markdown.js';

describe('renderMarkdown', () => {
  test('escapes HTML before formatting (no XSS)', () => {
    const out = renderMarkdown('<script>alert(1)</script>');
    expect(out).not.toContain('<script>');
    expect(out).toContain('&lt;script&gt;');
  });

  test('renders headings, bold, inline code and lists', () => {
    expect(renderMarkdown('# Hi')).toContain('<h1>Hi</h1>');
    expect(renderMarkdown('a **b** c')).toContain('<strong>b</strong>');
    expect(renderMarkdown('use `x`')).toContain('<code>x</code>');
    const list = renderMarkdown('- one\n- two');
    expect(list).toContain('<ul><li>one</li><li>two</li></ul>');
  });

  test('only allows http(s) links', () => {
    expect(renderMarkdown('[ok](https://x.com)')).toContain('href="https://x.com"');
    // javascript: links are not matched, so they stay inert escaped text
    expect(renderMarkdown('[no](javascript:alert(1))')).not.toContain('href="javascript:');
  });

  test('fenced code block is preserved and escaped', () => {
    const out = renderMarkdown('```\n<b>&\n```');
    expect(out).toContain('<pre><code>&lt;b&gt;&amp;</code></pre>');
  });

  test('empty input yields empty string', () => {
    expect(renderMarkdown('')).toBe('');
  });
});
