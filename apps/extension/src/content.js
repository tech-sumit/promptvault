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
    if (msg && msg.type === 'PV_INJECT') {
      const target = pickTarget();
      if (insertIntoField(target, msg.text)) {
        toast('Prompt injected');
        sendResponse({ ok: true });
      } else {
        navigator.clipboard.writeText(msg.text).catch(() => {});
        toast('No text field focused — copied to clipboard');
        sendResponse({ ok: false, copied: true });
      }
      return true;
    }
    if (msg && msg.type === 'PV_INJECT_MEDIA') {
      (async () => {
        let blob;
        try { blob = await (await fetch(msg.dataUrl)).blob(); }
        catch { toast('Could not load image'); sendResponse({ ok: false }); return; }
        const type = blob.type || msg.mimeType || 'image/png';
        try {
          await navigator.clipboard.write([new ClipboardItem({ [type]: blob })]);
          toast('Image copied — press ⌘/Ctrl+V to paste');
          sendResponse({ ok: true, copied: true });
        } catch {
          // Image clipboard write can fail (unsupported type, no focus) — fall back to the link.
          if (msg.url) {
            try { await navigator.clipboard.writeText(msg.url); toast('Image link copied — paste to insert'); sendResponse({ ok: true, copied: true }); }
            catch { toast('Could not copy image'); sendResponse({ ok: false }); }
          } else { toast('Could not copy image'); sendResponse({ ok: false }); }
        }
      })();
      return true;
    }
    if (msg && msg.type === 'PV_TOAST') {
      toast(msg.text);
    }
  });
}

if (typeof chrome !== 'undefined' && chrome.runtime) init();
