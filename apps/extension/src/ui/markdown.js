import { escapeHtml } from './escape.js';

// Inline formatting applied to an ALREADY HTML-escaped string. Because the input
// is escaped first, the only tags in the output are the ones we add here — links
// are restricted to http(s), so no javascript: or data: URLs can sneak through.
function inline(s) {
  return s
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer">$1</a>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/(^|[\s(])((?:https?:\/\/)[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noreferrer">$2</a>');
}

// Minimal, dependency-free Markdown → safe HTML. Supports headings, fenced and
// inline code, bold/italic, links, ordered/unordered lists, blockquotes, and
// paragraphs with single-newline line breaks. Good enough to "visualise" stored
// prompts without pulling in a library (PRD forbids external deps).
export function renderMarkdown(src) {
  if (!src) return '';
  const lines = escapeHtml(src).split('\n');
  let html = '';
  let inUl = false;
  let inOl = false;
  const closeLists = () => {
    if (inUl) { html += '</ul>'; inUl = false; }
    if (inOl) { html += '</ol>'; inOl = false; }
  };
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^```/.test(line.trim())) {
      closeLists();
      i++;
      const buf = [];
      while (i < lines.length && !/^```/.test(lines[i].trim())) { buf.push(lines[i]); i++; }
      i++; // consume closing fence
      html += `<pre><code>${buf.join('\n')}</code></pre>`;
      continue;
    }
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) { closeLists(); html += `<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`; i++; continue; }
    const ul = line.match(/^\s*[-*]\s+(.*)$/);
    if (ul) { if (!inUl) { closeLists(); html += '<ul>'; inUl = true; } html += `<li>${inline(ul[1])}</li>`; i++; continue; }
    const ol = line.match(/^\s*\d+\.\s+(.*)$/);
    if (ol) { if (!inOl) { closeLists(); html += '<ol>'; inOl = true; } html += `<li>${inline(ol[1])}</li>`; i++; continue; }
    const bq = line.match(/^\s*&gt;\s?(.*)$/);
    if (bq) { closeLists(); html += `<blockquote>${inline(bq[1])}</blockquote>`; i++; continue; }
    if (line.trim() === '') { closeLists(); i++; continue; }
    closeLists();
    const para = [line];
    i++;
    while (i < lines.length && lines[i].trim() !== '' &&
           !/^(#{1,6})\s|^\s*[-*]\s|^\s*\d+\.\s|^```|^\s*&gt;/.test(lines[i])) { para.push(lines[i]); i++; }
    html += `<p>${para.map(inline).join('<br>')}</p>`;
  }
  closeLists();
  return html;
}
