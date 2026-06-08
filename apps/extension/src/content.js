import { copyImageToClipboard } from './ui/clipboard-image.js';

const TEXT_INPUT_TYPES = new Set(['text', 'search', 'url', 'email', 'tel', 'password', '']);

let lastEditable = null;

function isEditable(el) {
  if (!el) return false;
  if (el.tagName === 'TEXTAREA') return true;
  if (el.tagName === 'INPUT') return TEXT_INPUT_TYPES.has((el.type || '').toLowerCase());
  return !!el.isContentEditable;
}

export function insertIntoField(el, text) {
  if (!isEditable(el)) return false;

  if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const next = el.value.slice(0, start) + text + el.value.slice(end);
    setter.call(el, next); // native setter so React-controlled editors register the change
    const caret = start + text.length;
    if (el.setSelectionRange) el.setSelectionRange(caret, caret);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }

  // contenteditable
  el.focus();
  let ok = false;
  try { ok = document.execCommand('insertText', false, text); } catch { ok = false; }
  if (!ok) {
    const sel = window.getSelection();
    if (sel && sel.rangeCount) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      range.insertNode(document.createTextNode(text));
    }
  }
  el.dispatchEvent(new InputEvent('input', { bubbles: true }));
  return true;
}

function pickTarget() {
  if (lastEditable && document.contains(lastEditable)) return lastEditable;
  const active = document.activeElement;
  return isEditable(active) ? active : null;
}

// execCommand copy works in a content script WITHOUT a user gesture because the
// extension holds the clipboardWrite permission (the async Clipboard API does
// not get that exemption). Used for the link/text fallback.
function copyTextExec(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.cssText = 'position:fixed;left:-100000px;top:0;';
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  ta.remove();
  return ok;
}

// Try to paste an image straight into a focused rich editor. Only contenteditable
// targets can hold an image (a textarea/input can't), so we skip those.
function autoPasteImage(blob) {
  const target = pickTarget();
  if (!target || !target.isContentEditable) return false;
  target.focus();
  // 1) Native paste of the clipboard we just wrote — works without a gesture
  //    because of the clipboardRead permission.
  try { if (document.execCommand('paste')) return true; } catch { /* ignore */ }
  // 2) Synthetic paste event carrying the image file (editors that read
  //    clipboardData.files and call preventDefault will handle it).
  try {
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'image.png', { type: blob.type || 'image/png' }));
    if (target.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })) === false) return true;
  } catch { /* ignore */ }
  return false;
}

function toast(text) {
  const el = document.createElement('div');
  el.textContent = text;
  el.style.cssText = [
    'position:fixed', 'left:50%', 'bottom:24px', 'transform:translateX(-50%)',
    'background:#1f2330', 'color:#fff', 'padding:10px 16px', 'border-radius:999px',
    'font:14px system-ui,sans-serif', 'z-index:2147483647', 'box-shadow:0 4px 16px rgba(0,0,0,.3)',
    'pointer-events:none', 'max-width:80vw',
  ].join(';');
  document.documentElement.appendChild(el);
  setTimeout(() => el.remove(), 1800);
}

function init() {
  document.addEventListener('focusin', (e) => { if (isEditable(e.target)) lastEditable = e.target; }, true);
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    // Text: insert straight at the caret (no clipboard needed); fall back to copy.
    if (msg && msg.type === 'PV_INJECT') {
      const target = pickTarget();
      if (insertIntoField(target, msg.text)) {
        toast('Pasted into the field');
        sendResponse({ ok: true });
      } else {
        const copied = copyTextExec(msg.text);
        toast(copied ? 'No field focused — copied, press ⌘/Ctrl+V' : 'No text field focused here');
        sendResponse({ ok: false, copied });
      }
      return true;
    }
    // Image: copy to the clipboard, then try to paste it straight into a focused
    // rich editor (execCommand('paste') needs the clipboardRead permission; a
    // synthetic paste event is the fallback). If neither lands, it's still on the
    // clipboard for a manual ⌘/Ctrl+V.
    if (msg && msg.type === 'PV_INJECT_MEDIA') {
      (async () => {
        let blob;
        try { blob = await (await fetch(msg.dataUrl)).blob(); }
        catch { toast('Could not load image'); sendResponse({ ok: false }); return; }
        const copied = await copyImageToClipboard(blob);
        const pasted = copied && autoPasteImage(blob);
        if (pasted) {
          toast('Image pasted');
          sendResponse({ ok: true });
        } else if (copied) {
          toast('Image copied — press ⌘/Ctrl+V to paste');
          sendResponse({ ok: true, copied: true });
        } else if (msg.url && copyTextExec(msg.url)) {
          toast('Image link copied — paste to insert');
          sendResponse({ ok: true, copied: true });
        } else {
          toast('Could not copy the image here');
          sendResponse({ ok: false });
        }
      })();
      return true;
    }
    if (msg && msg.type === 'PV_TOAST') toast(msg.text);
  });
}

if (typeof chrome !== 'undefined' && chrome.runtime) init();
