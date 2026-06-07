// Generates Chrome Web Store listing graphics as HTML, to be screenshotted by
// headless Chrome at exact pixel sizes (see render.sh). Pure string templates —
// the PromptVault mark is inline SVG so it stays crisp at any size.
import { mkdirSync, writeFileSync } from 'node:fs';

const ACCENT = '#185fa5';
const INK = '#1f2330';

const MARK = (s) => `<svg width="${s}" height="${s}" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" aria-label="PromptVault">
  <rect x="0" y="0" width="100" height="100" rx="22" fill="${ACCENT}"/>
  <rect x="22" y="22" width="56" height="60" rx="7" fill="#f8fafc"/>
  <rect x="39" y="15" width="22" height="11" rx="4" fill="#0d4073"/>
  <rect x="33" y="37" width="34" height="6" rx="3" fill="${ACCENT}"/>
  <rect x="33" y="49" width="34" height="6" rx="3" fill="${ACCENT}"/>
  <rect x="33" y="61" width="20" height="6" rx="3" fill="${ACCENT}"/>
</svg>`;

const BASE = `
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{font-family:-apple-system,system-ui,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:${INK};-webkit-font-smoothing:antialiased}
  .frame{overflow:hidden;position:relative}
  .wm{font-weight:800;letter-spacing:-.5px}
  .pill{display:inline-block;background:#e6f1fb;color:${ACCENT};border-radius:8px;padding:3px 12px;font-size:13px;font-weight:600}
  .btn{display:inline-block;border:1px solid #d8dde3;border-radius:8px;padding:7px 12px;font-size:13px;background:#fff;font-weight:500}
  .btn.primary{background:${ACCENT};color:#fff;border-color:${ACCENT}}
  .card{background:#fff;border:1px solid #e7e9ee;border-radius:12px;padding:12px}
  .shadow{box-shadow:0 14px 40px rgba(20,40,80,.14)}
  .banner{background:${ACCENT};color:#fff;padding:44px 56px}
  .h{font-size:40px;font-weight:800;letter-spacing:-.5px;line-height:1.1}
  .sub{font-size:19px;opacity:.92;margin-top:10px}
  .stage{background:linear-gradient(160deg,#fbfdff 0%,#e9f2fb 100%)}
`;

const page = (w, h, body, extra = '') => `<!doctype html><html><head><meta charset="utf-8"><style>${BASE}
  .frame{width:${w}px;height:${h}px}${extra}</style></head><body><div class="frame">${body}</div></body></html>`;

const promptCard = (cat, title, body) => `
  <div class="card" style="margin-bottom:10px">
    <span class="pill">${cat}</span>
    <div style="font-weight:700;margin:7px 0 3px">${title}</div>
    <div style="color:#5b6470;font-size:13px;line-height:1.45">${body}</div>
    <div style="display:flex;gap:6px;margin-top:9px"><span class="btn primary">Inject</span><span class="btn">Copy</span></div>
  </div>`;

const gridCard = (cat, title, body, tags) => `
  <div class="card">
    <span class="pill">${cat}</span>
    <div style="font-weight:700;margin:7px 0 3px">${title}</div>
    <div style="color:#5b6470;font-size:13px;line-height:1.45">${body}</div>
    <div style="margin-top:9px;font-size:12px;color:#9aa1ab">${tags}</div>
  </div>`;

const assets = {};

// ---- Small promo tile 440x280 ----
assets['promo-440x280'] = {
  w: 440, h: 280,
  html: page(440, 280, `
    <div class="frame stage" style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;text-align:center">
      <div class="shadow" style="border-radius:24px;line-height:0">${MARK(92)}</div>
      <div class="wm" style="font-size:34px">Prompt<span style="color:${ACCENT}">Vault</span></div>
      <div style="font-size:15px;color:#5b6470;max-width:330px">Your AI prompts, saved in your own Google Drive — injected anywhere.</div>
    </div>`),
};

// ---- Marquee 1400x560 ----
assets['marquee-1400x560'] = {
  w: 1400, h: 560,
  html: page(1400, 560, `
    <div class="frame stage" style="display:flex;align-items:center;padding:0 90px;gap:60px">
      <div style="flex:1">
        <div class="wm" style="font-size:78px">Prompt<span style="color:${ACCENT}">Vault</span></div>
        <div style="font-size:30px;color:#3b4452;margin-top:14px;line-height:1.35;max-width:640px">Save your AI prompts once.<br>Reuse them in Claude, ChatGPT, Gemini &amp; any text field.</div>
        <div style="display:flex;gap:12px;margin-top:30px">
          <span class="pill" style="font-size:16px;padding:8px 18px">Inject anywhere</span>
          <span class="pill" style="font-size:16px;padding:8px 18px">Your own Google Drive</span>
          <span class="pill" style="font-size:16px;padding:8px 18px">No backend · Free</span>
        </div>
      </div>
      <div style="position:relative;width:430px;height:430px;display:flex;align-items:center;justify-content:center">
        <div class="shadow" style="border-radius:64px;line-height:0">${MARK(300)}</div>
        <div class="card shadow" style="position:absolute;bottom:18px;right:-6px;width:260px">
          ${promptCard('guardrail', 'Be concise', 'Prefer short, direct answers without filler.')}
        </div>
      </div>
    </div>`),
};

// ---- Screenshot 1: popup / one-click reuse ----
assets['screenshot-1-1280x800'] = {
  w: 1280, h: 800,
  html: page(1280, 800, `
    <div class="frame" style="background:#fff;display:flex;flex-direction:column">
      <div class="banner"><div class="h">Reuse any prompt in one click</div><div class="sub">The toolbar popup: search, inject at the cursor, or copy — on any site.</div></div>
      <div class="stage" style="flex:1;display:flex;align-items:center;justify-content:center;padding:40px">
        <div class="card shadow" style="width:380px;padding:0;overflow:hidden">
          <div style="display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid #eef0f3">
            <span class="pill">PV</span><b style="flex:1">PromptVault</b><span style="color:#9aa1ab">⚙</span>
          </div>
          <div style="padding:12px 14px">
            <div style="border:1px solid #e1e5ea;border-radius:8px;padding:8px 10px;color:#9aa1ab;font-size:13px;margin-bottom:10px">Search prompts…</div>
            ${promptCard('guardrail', 'Be concise', 'Prefer short, direct answers without filler.')}
            ${promptCard('system', 'Senior engineer persona', 'You are a pragmatic senior engineer. Explain trade-offs…')}
            ${promptCard('snippet', 'Code review checklist', 'Check: correctness, edge cases, naming, tests, security…')}
          </div>
        </div>
      </div>
    </div>`),
};

// ---- Screenshot 2: dashboard organise ----
assets['screenshot-2-1280x800'] = {
  w: 1280, h: 800,
  html: page(1280, 800, `
    <div class="frame" style="background:#fff;display:flex;flex-direction:column">
      <div class="banner"><div class="h">Organise with categories, tags &amp; search</div><div class="sub">A full dashboard for your whole prompt library.</div></div>
      <div class="stage" style="flex:1;padding:34px 48px">
        <div style="display:flex;gap:8px;margin-bottom:16px;flex-wrap:wrap">
          <span class="btn primary">All (12)</span><span class="btn">Preface (2)</span><span class="btn">Guardrail (3)</span>
          <span class="btn">System / persona (2)</span><span class="btn">Personal (1)</span><span class="btn">Snippet (3)</span><span class="btn">Media (1)</span>
        </div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:14px">
          ${gridCard('guardrail', 'Cite or flag', 'Cite sources for claims; if unsure, say so explicitly.', 'starter')}
          ${gridCard('system', 'Senior engineer persona', 'Pragmatic senior engineer; explain trade-offs.', 'work, coding')}
          ${gridCard('preface', 'Output as Markdown', 'Format the answer as clean Markdown with headings.', 'format')}
          ${gridCard('personal', 'About me', 'Background &amp; preferences to reuse across tools.', 'context')}
          ${gridCard('snippet', 'Code review checklist', 'Correctness, edge cases, naming, tests, security.', 'coding')}
          ${gridCard('guardrail', 'Be concise', 'Prefer short, direct answers without filler.', 'starter')}
        </div>
      </div>
    </div>`),
};

// ---- Screenshot 3: inject into composer ----
assets['screenshot-3-1280x800'] = {
  w: 1280, h: 800,
  html: page(1280, 800, `
    <div class="frame" style="background:#fff;display:flex;flex-direction:column">
      <div class="banner"><div class="h">Inject into Claude, ChatGPT &amp; Gemini</div><div class="sub">Right-click any text field and drop a saved prompt at the cursor.</div></div>
      <div class="stage" style="flex:1;display:flex;align-items:center;justify-content:center;gap:26px;padding:44px">
        <div class="card shadow" style="width:680px;padding:0;overflow:hidden">
          <div style="background:#f1f3f5;padding:10px 16px;font-size:13px;color:#737b86">● ● ●&nbsp;&nbsp;chatgpt.com</div>
          <div style="padding:28px">
            <div style="border:1.5px solid #cfd6de;border-radius:14px;padding:16px;min-height:120px;font-size:15px;color:${INK};line-height:1.5">Be concise. Prefer short, direct answers without filler.<span style="display:inline-block;width:2px;height:18px;background:${ACCENT};vertical-align:-3px;margin-left:1px"></span></div>
            <div style="text-align:right;margin-top:14px"><span class="btn primary" style="padding:9px 20px">Send ▸</span></div>
          </div>
        </div>
        <div class="card shadow" style="width:270px;padding:6px">
          <div style="padding:8px 10px;color:#9aa1ab;font-size:12px;border-bottom:1px solid #eef0f3;margin-bottom:4px">Inject prompt ▸</div>
          <div style="padding:9px 10px;border-radius:7px;background:#e6f1fb;color:${ACCENT};font-weight:600;font-size:13px">[guardrail] Be concise</div>
          <div style="padding:9px 10px;font-size:13px;color:#4b5563">[system] Senior engineer persona</div>
          <div style="padding:9px 10px;font-size:13px;color:#4b5563">[preface] Output as Markdown</div>
          <div style="padding:9px 10px;font-size:13px;color:#4b5563">[snippet] Code review checklist</div>
        </div>
      </div>
    </div>`),
};

// ---- Screenshot 4: privacy / your Drive ----
assets['screenshot-4-1280x800'] = {
  w: 1280, h: 800,
  html: page(1280, 800, `
    <div class="frame" style="background:#fff;display:flex;flex-direction:column">
      <div class="banner"><div class="h">Stored in your own Google Drive</div><div class="sub">No backend, no telemetry. You own your data.</div></div>
      <div class="stage" style="flex:1;display:flex;align-items:center;justify-content:center;gap:50px;padding:44px">
        <div class="shadow" style="border-radius:48px;line-height:0">${MARK(220)}</div>
        <div style="max-width:520px">
          <div style="display:flex;gap:12px;align-items:flex-start;margin-bottom:18px"><span style="font-size:22px">🔒</span><div><b>Least-privilege access</b><div style="color:#5b6470;font-size:15px">Only the <code style="background:#eef1f5;padding:1px 6px;border-radius:5px">drive.file</code> scope — PromptVault sees only the files it creates.</div></div></div>
          <div style="display:flex;gap:12px;align-items:flex-start;margin-bottom:18px"><span style="font-size:22px">🚫</span><div><b>No servers, ever</b><div style="color:#5b6470;font-size:15px">Prompts live in your Drive and your browser. There is nothing for us to host or see.</div></div></div>
          <div style="display:flex;gap:12px;align-items:flex-start"><span style="font-size:22px">🔄</span><div><b>Synced across devices</b><div style="color:#5b6470;font-size:15px">The same library on every browser and the companion web app.</div></div></div>
        </div>
      </div>
    </div>`),
};

mkdirSync('store-assets/html', { recursive: true });
for (const [name, a] of Object.entries(assets)) {
  writeFileSync(`store-assets/html/${name}.html`, a.html);
}
writeFileSync('store-assets/manifest.json', JSON.stringify(
  Object.fromEntries(Object.entries(assets).map(([k, v]) => [k, { w: v.w, h: v.h }])), null, 2));
console.log('wrote', Object.keys(assets).length, 'html templates to store-assets/html/');
