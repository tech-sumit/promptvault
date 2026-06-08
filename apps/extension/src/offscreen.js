// Offscreen document: copies an image to the clipboard on behalf of the service
// worker. Unlike a content script, an offscreen document can run execCommand
// without depending on tab focus, so the copy works even when another window or
// devtools is focused.
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.type !== 'PV_COPY_IMAGE') return;
  copyImage(msg.dataUrl).then((ok) => sendResponse({ ok })).catch(() => sendResponse({ ok: false }));
  return true;
});

async function copyImage(dataUrl) {
  // Select an <img> inside a contenteditable host and execCommand('copy').
  // This places the decoded image on the clipboard (pasteable into composers).
  const host = document.createElement('div');
  host.contentEditable = 'true';
  host.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
  const img = document.createElement('img');
  img.src = dataUrl;
  host.appendChild(img);
  document.body.appendChild(host);
  try { await img.decode(); } catch { /* proceed; data URLs are usually ready */ }
  const range = document.createRange();
  range.selectNode(img);
  const sel = window.getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  sel.removeAllRanges();
  host.remove();
  return ok;
}
