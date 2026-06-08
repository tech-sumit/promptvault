// Copying an image to the clipboard: Chrome's async clipboard write only accepts
// image/png, so a JPEG/GIF/WebP blob must be re-encoded to PNG first (via canvas)
// or `new ClipboardItem({'image/jpeg': blob})` throws — which is why "Copy image"
// previously failed and fell back to copying the link.

export async function toPng(blob) {
  if (blob.type === 'image/png') return blob;
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    canvas.getContext('2d').drawImage(img, 0, 0);
    return await new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Returns true if the image landed on the clipboard. Tries the async Clipboard
// API first (needs the document focused), then an execCommand('copy') of a
// rendered <img> as a focus-independent fallback.
export async function copyImageToClipboard(blob) {
  let png;
  try { png = await toPng(blob); } catch { return false; }
  try {
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard && navigator.clipboard.write) {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
      return true;
    }
  } catch { /* not focused / blocked — fall through to execCommand */ }
  return execCommandCopyImage(png);
}

async function execCommandCopyImage(pngBlob) {
  const url = URL.createObjectURL(pngBlob);
  const host = document.createElement('div');
  host.contentEditable = 'true';
  host.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;overflow:hidden;pointer-events:none;';
  const img = document.createElement('img');
  img.src = url;
  host.appendChild(img);
  document.body.appendChild(host);
  let ok = false;
  try {
    await img.decode().catch(() => {});
    const range = document.createRange();
    range.selectNode(img);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    ok = document.execCommand('copy');
    sel.removeAllRanges();
  } catch { ok = false; }
  host.remove();
  URL.revokeObjectURL(url);
  return ok;
}
