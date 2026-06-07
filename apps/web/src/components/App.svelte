<script>
  import { filterPrompts } from '../lib/controller.js';
  import { CATEGORIES } from '@promptvault/core';

  export let controller;
  $: state = $controller;

  let editing = null;       // prompt object being edited / created
  let driveRef = undefined; // pending media ref in the editor
  let upStatus = '';
  let titleInput;           // autofocus target in editor
  let copiedId = null;      // transient "Copied ✓" feedback per action key

  function openNew() {
    editing = { id: '', title: '', category: 'snippet', body: '', url: '', tags: [] };
    driveRef = undefined; upStatus = '';
  }
  function openEdit(p) {
    editing = { ...p, tags: [...p.tags] };
    driveRef = p.drive; upStatus = '';
  }
  function closeEditor() { editing = null; }

  // Autofocus the title field when the editor opens.
  $: if (editing && titleInput) titleInput.focus();

  async function saveEditor() {
    if (!editing) return;
    const body = (editing.body || '').trim();
    const hasMedia = !!driveRef;
    if (!body && !hasMedia && !(editing.url || '').trim()) {
      controller.toast('Add some text, a link, or media before saving', 'error');
      return;
    }
    const rec = {
      title: editing.title.trim(),
      category: editing.category,
      body: editing.body,
      url: (editing.url || '').trim() || undefined,
      tags: (Array.isArray(editing.tags) ? editing.tags.join(',') : editing.tags || '')
        .split(',').map((t) => t.trim()).filter(Boolean),
      drive: driveRef,
    };
    if (editing.id) { rec.id = editing.id; rec.created = editing.created; }
    await controller.save(rec);
    editing = null;
  }

  function onEditorKeydown(e) {
    if (e.key === 'Escape') { e.preventDefault(); closeEditor(); }
    else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); saveEditor(); }
  }

  async function onFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    upStatus = 'Uploading…';
    try {
      const ref = await controller.upload(file);
      driveRef = { id: ref.id, mimeType: ref.mimeType, thumb: ref.thumb };
      editing.url = ref.url || '';
      if (!editing.title) editing.title = ref.name || file.name;
      upStatus = `Uploaded ✓ ${ref.name || file.name}`;
    } catch (err) {
      upStatus = `Upload failed: ${err.message}`;
    }
  }

  function flashCopied(key) {
    copiedId = key;
    setTimeout(() => { if (copiedId === key) copiedId = null; }, 1200);
  }

  async function copy(text, key) {
    try { await navigator.clipboard.writeText(text || ''); controller.toast('Copied'); flashCopied(key); }
    catch { controller.toast('Copy failed', 'error'); }
  }

  async function copyImage(p, key) {
    try {
      const blob = await controller.imageBlob(p);
      await navigator.clipboard.write([new ClipboardItem({ [blob.type || p.drive.mimeType]: blob })]);
      controller.toast('Image copied'); flashCopied(key);
    } catch {
      if (p.url) { await navigator.clipboard.writeText(p.url); controller.toast('Copied link instead'); flashCopied(key); }
      else controller.toast('Copy failed', 'error');
    }
  }

  function exportFile() {
    const url = URL.createObjectURL(new Blob([controller.exportJson()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'promptvault-export.json'; a.click();
    URL.revokeObjectURL(url);
    controller.toast('Exported');
  }

  let importInput;
  async function onImport(e) {
    const file = e.target.files[0];
    if (file) await controller.importJson(await file.text());
    e.target.value = '';
  }

  $: counts = (() => {
    const c = { all: state.prompts.length };
    for (const cat of CATEGORIES) c[cat.id] = 0;
    for (const p of state.prompts) c[p.category] = (c[p.category] || 0) + 1;
    return c;
  })();
  $: visible = filterPrompts(state.prompts, { search: state.search, filter: state.filter });
  $: hint = (CATEGORIES.find((c) => editing && c.id === editing.category) || {}).hint || '';
  $: catLabel = (id) => (CATEGORIES.find((c) => c.id === id) || {}).label || id;
</script>

<style>
  :global(:root) {
    --accent: #185fa5; --accent-dark: #0d4073; --accent-bg: #e6f1fb;
    --ink: #1f2330; --muted: #5b6470; --line: #e7e9ee; --bg: #f7f9fc;
    --danger: #c0392b; --ok: #2e7d32;
  }
  :global(body) { margin: 0; font: 15px -apple-system, system-ui, sans-serif; color: var(--ink); background: var(--bg); }

  header {
    display: flex; align-items: center; gap: 10px; padding: 12px 20px;
    background: #fff; border-bottom: 1px solid var(--line); position: sticky; top: 0; z-index: 20; flex-wrap: wrap;
  }
  .brand { display: flex; align-items: center; gap: 9px; }
  .brand b { font-size: 17px; letter-spacing: -0.01em; }
  .brand b .accent { color: var(--accent); }
  .grow { flex: 1 1 auto; }
  .sync-ind { display: inline-flex; align-items: center; gap: 6px; color: var(--muted); font-size: 13px; }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--ok); }
  .dot.busy { background: var(--accent); animation: pulse 1.2s ease infinite; }

  .pill {
    display: inline-block; background: var(--accent-bg); color: var(--accent);
    border-radius: 8px; padding: 2px 10px; font-size: 12px; font-weight: 600; text-transform: capitalize;
  }

  button {
    font: inherit; cursor: pointer; border: 1px solid var(--line); background: #fff;
    color: var(--ink); border-radius: 8px; padding: 7px 12px; transition: background 140ms ease, border-color 140ms ease, transform 140ms ease, box-shadow 140ms ease;
  }
  button:hover { background: #f1f4f9; }
  button.primary { background: var(--accent); color: #fff; border-color: var(--accent); }
  button.primary:hover { background: var(--accent-dark); border-color: var(--accent-dark); }
  button.ghost { background: transparent; border-color: transparent; color: var(--muted); }
  button.ghost:hover { background: #eef1f6; color: var(--ink); }
  button.danger:hover { background: #fdecea; border-color: #f0c4be; color: var(--danger); }
  button:disabled { opacity: .55; cursor: default; }
  :global(button:focus-visible), :global(a:focus-visible), :global(input:focus-visible),
  :global(textarea:focus-visible), :global(select:focus-visible), .chip:focus-visible {
    outline: 2px solid var(--accent); outline-offset: 2px;
  }

  input, textarea, select {
    font: inherit; padding: 8px 10px; border: 1px solid var(--line); border-radius: 8px; background: #fff; color: var(--ink);
  }
  input:focus, textarea:focus, select:focus { border-color: var(--accent); }

  main { max-width: 1040px; margin: 0 auto; padding: 18px 20px 64px; }
  .panel { background: #fff; border: 1px solid var(--line); border-radius: 12px; padding: 14px 16px; margin-bottom: 16px; }
  .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }

  .chips { display: flex; gap: 6px; flex-wrap: wrap; margin: 12px 0 0; }
  .chip {
    border: 1px solid var(--line); background: #fff; color: var(--ink); border-radius: 8px;
    padding: 4px 12px; cursor: pointer; font: inherit; font-size: 13px; transition: background 140ms ease, border-color 140ms ease;
  }
  .chip:hover { background: #f1f4f9; }
  .chip.active { background: var(--accent); color: #fff; border-color: var(--accent); }
  .chip .num { opacity: .7; font-variant-numeric: tabular-nums; }

  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 14px; }
  .card {
    background: #fff; border: 1px solid var(--line); border-radius: 12px; padding: 14px;
    display: flex; flex-direction: column; gap: 8px; transition: box-shadow 140ms ease, transform 140ms ease, border-color 140ms ease;
  }
  .card:hover { box-shadow: 0 6px 20px rgba(31,35,48,.08); transform: translateY(-2px); border-color: #d8dde6; }
  .card-head { display: flex; align-items: center; gap: 8px; }
  .title { font-weight: 600; line-height: 1.3; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
  .preview { color: var(--muted); font-size: 13px; line-height: 1.5; max-height: 4.5em; overflow: hidden; white-space: pre-wrap; }
  .card img { max-width: 100%; border-radius: 8px; display: block; }
  .card a.link { font-size: 13px; color: var(--accent); word-break: break-all; }
  .actions { display: flex; gap: 6px; flex-wrap: wrap; margin-top: auto; padding-top: 4px; }
  .actions button { padding: 5px 10px; font-size: 13px; }
  .tags { font-size: 12px; color: var(--muted); }
  .muted { color: var(--muted); font-size: 13px; }

  /* Centered states (loading, sign-in, config) */
  .center { max-width: 440px; margin: 9vh auto; text-align: center; padding: 0 20px; }
  .center h2 { font-size: 22px; margin: 18px 0 8px; }
  .center p { color: var(--muted); margin: 0 auto 18px; max-width: 360px; line-height: 1.55; }
  .reassure { font-size: 12px; color: var(--muted); margin-top: 16px; }

  .spinner {
    width: 34px; height: 34px; border-radius: 50%;
    border: 3px solid var(--line); border-top-color: var(--accent);
    margin: 22vh auto 0; animation: spin .8s linear infinite;
  }
  .spinner-label { text-align: center; color: var(--muted); margin-top: 14px; }

  /* Empty state */
  .empty { text-align: center; padding: 48px 20px; }
  .empty h2 { font-size: 22px; margin: 18px 0 8px; }
  .empty p { color: var(--muted); max-width: 380px; margin: 0 auto 20px; line-height: 1.55; }
  .empty .row { justify-content: center; }

  /* Modal */
  .modal-bg { position: fixed; inset: 0; background: rgba(20,25,35,.45); display: flex; align-items: center; justify-content: center; z-index: 40; padding: 16px; }
  .modal {
    background: #fff; border-radius: 14px; padding: 20px; width: min(560px, 100%); max-height: 90vh;
    overflow: auto; display: flex; flex-direction: column; gap: 11px; box-shadow: 0 20px 60px rgba(0,0,0,.3);
  }
  .modal h3 { margin: 0; font-size: 18px; }
  .modal input, .modal textarea, .modal select { width: 100%; }
  .modal textarea { resize: vertical; min-height: 110px; line-height: 1.5; }
  .modal-actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 4px; }
  .modal-actions .save-hint { flex: 1; align-self: center; }
  .field-label { font-size: 13px; font-weight: 600; color: var(--ink); margin-top: 2px; }
  .upload-box { border: 1px dashed var(--line); border-radius: 8px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; background: var(--accent-bg); }
  .upload-box .state { font-size: 12px; color: var(--accent-dark); }

  /* Toasts */
  .toasts { position: fixed; left: 50%; bottom: 22px; transform: translateX(-50%); display: flex; flex-direction: column-reverse; gap: 8px; z-index: 60; pointer-events: none; }
  .toast {
    background: #2a2f3a; color: #fff; padding: 9px 16px; border-radius: 999px; font-size: 13.5px;
    box-shadow: 0 8px 24px rgba(0,0,0,.25); animation: toast-in 180ms ease; max-width: 90vw; text-align: center;
  }
  .toast.error { background: var(--danger); }

  @keyframes spin { to { transform: rotate(360deg); } }
  @keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: .35; } }
  @keyframes toast-in { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }

  @media (prefers-reduced-motion: reduce) {
    *, button, .card, .chip, .toast { transition: none !important; animation: none !important; }
    .card:hover { transform: none; }
  }

  @media (max-width: 560px) {
    .grid { grid-template-columns: 1fr; }
    header { padding: 10px 14px; }
    main { padding: 14px; }
  }
</style>

<header>
  <span class="brand">
    <svg viewBox="0 0 100 100" width="26" height="26" aria-hidden="true"><rect width="100" height="100" rx="22" fill="#185fa5"/><rect x="22" y="22" width="56" height="60" rx="7" fill="#f8fafc"/><rect x="39" y="15" width="22" height="11" rx="4" fill="#0d4073"/><rect x="33" y="37" width="34" height="6" rx="3" fill="#185fa5"/><rect x="33" y="49" width="34" height="6" rx="3" fill="#185fa5"/><rect x="33" y="61" width="20" height="6" rx="3" fill="#185fa5"/></svg>
    <b>Prompt<span class="accent">Vault</span></b>
  </span>
  <span class="grow"></span>
  {#if state.connected}
    <span class="sync-ind" aria-live="polite">
      <span class="dot" class:busy={state.syncing}></span>
      {state.syncing ? 'Syncing…' : (state.status || 'Ready')}
    </span>
    <span class="muted" title={state.account}>{state.account}</span>
    <button on:click={() => controller.syncNow()} disabled={state.syncing} aria-label="Sync now">Sync now</button>
    <button class="ghost" on:click={() => controller.signOut()}>Sign out</button>
  {/if}
</header>

{#if state.loading}
  <div class="spinner" role="status" aria-label="Loading"></div>
  <p class="spinner-label">Loading your vault…</p>
{:else if !state.configured}
  <div class="center">
    <svg viewBox="0 0 100 100" width="64" height="64" aria-hidden="true"><rect width="100" height="100" rx="22" fill="#185fa5"/><rect x="22" y="22" width="56" height="60" rx="7" fill="#f8fafc"/><rect x="39" y="15" width="22" height="11" rx="4" fill="#0d4073"/><rect x="33" y="37" width="34" height="6" rx="3" fill="#185fa5"/><rect x="33" y="49" width="34" height="6" rx="3" fill="#185fa5"/><rect x="33" y="61" width="20" height="6" rx="3" fill="#185fa5"/></svg>
    <h2>Configuration needed</h2>
    <p>This deployment has no OAuth Client ID set. Add your public Web Client ID to <code>src/config.js</code> and rebuild. See DEPLOY.md.</p>
  </div>
{:else if !state.connected}
  <div class="center">
    <svg viewBox="0 0 100 100" width="64" height="64" aria-hidden="true"><rect width="100" height="100" rx="22" fill="#185fa5"/><rect x="22" y="22" width="56" height="60" rx="7" fill="#f8fafc"/><rect x="39" y="15" width="22" height="11" rx="4" fill="#0d4073"/><rect x="33" y="37" width="34" height="6" rx="3" fill="#185fa5"/><rect x="33" y="49" width="34" height="6" rx="3" fill="#185fa5"/><rect x="33" y="61" width="20" height="6" rx="3" fill="#185fa5"/></svg>
    <h2>Sign in to PromptVault</h2>
    <p>Your prompts live in your own Google Drive. There's no backend and nothing is stored on our servers.</p>
    <button class="primary" on:click={() => controller.signIn()} disabled={state.loading}>Sign in with Google</button>
    <p class="reassure">Least-privilege access · only files this app creates · no telemetry.</p>
  </div>
{:else}
  <main>
    <div class="panel">
      <div class="row">
        <input class="grow" placeholder="Search prompts…" value={state.search} on:input={(e) => controller.setSearch(e.target.value)} aria-label="Search prompts" />
        <button class="primary" on:click={openNew}>+ New prompt</button>
        <button on:click={exportFile}>Export</button>
        <button on:click={() => importInput.click()}>Import</button>
        <button on:click={() => controller.syncFromDrive()}>Sync from Drive</button>
        <input type="file" accept="application/json" bind:this={importInput} on:change={onImport} hidden />
      </div>
      <div class="chips">
        <button class="chip" class:active={state.filter === 'all'} on:click={() => controller.setFilter('all')} aria-pressed={state.filter === 'all'}>All <span class="num">({counts.all})</span></button>
        {#each CATEGORIES as c}
          <button class="chip" class:active={state.filter === c.id} on:click={() => controller.setFilter(c.id)} aria-pressed={state.filter === c.id}>{c.label} <span class="num">({counts[c.id] || 0})</span></button>
        {/each}
      </div>
    </div>

    {#if !state.prompts.length}
      <div class="empty">
        <svg viewBox="0 0 100 100" width="72" height="72" aria-hidden="true"><rect width="100" height="100" rx="22" fill="#185fa5"/><rect x="22" y="22" width="56" height="60" rx="7" fill="#f8fafc"/><rect x="39" y="15" width="22" height="11" rx="4" fill="#0d4073"/><rect x="33" y="37" width="34" height="6" rx="3" fill="#185fa5"/><rect x="33" y="49" width="34" height="6" rx="3" fill="#185fa5"/><rect x="33" y="61" width="20" height="6" rx="3" fill="#185fa5"/></svg>
        <h2>Your vault is empty</h2>
        <p>Save reusable prompts, personas and snippets once — then reuse them anywhere you type.</p>
        <div class="row">
          <button class="primary" on:click={openNew}>Create your first prompt</button>
          <button on:click={() => controller.seedStarters()}>Add starter prompts</button>
        </div>
      </div>
    {:else}
      <div class="grid">
        {#each visible as p (p.id)}
          <div class="card">
            <div class="card-head">
              <span class="pill">{catLabel(p.category)}</span>
            </div>
            <div class="title">{p.title}</div>
            {#if p.body}<div class="preview">{p.body.slice(0, 200)}</div>{/if}
            {#if p.drive && p.drive.mimeType && p.drive.mimeType.startsWith('image/') && p.drive.thumb}
              <img src={p.drive.thumb} alt={p.title} />
            {/if}
            {#if p.url}<a class="link" href={p.url} target="_blank" rel="noreferrer">{p.url}</a>{/if}
            {#if p.tags.length}<div class="tags">{p.tags.join(', ')}</div>{/if}
            <div class="actions">
              {#if p.body}<button on:click={() => copy(p.body, `b${p.id}`)}>{copiedId === `b${p.id}` ? 'Copied ✓' : 'Copy'}</button>{/if}
              {#if p.url}<button on:click={() => copy(p.url, `u${p.id}`)}>{copiedId === `u${p.id}` ? 'Copied ✓' : 'Copy link'}</button>{/if}
              {#if p.drive && p.drive.mimeType && p.drive.mimeType.startsWith('image/')}<button on:click={() => copyImage(p, `i${p.id}`)}>{copiedId === `i${p.id}` ? 'Copied ✓' : 'Copy image'}</button>{/if}
              <button on:click={() => openEdit(p)}>Edit</button>
              <button class="danger" on:click={() => { if (confirm(`Delete "${p.title}"?`)) controller.remove(p.id); }} aria-label={`Delete ${p.title}`}>Delete</button>
            </div>
          </div>
        {/each}
        {#if !visible.length}
          <p class="muted">No prompts match your search.</p>
        {/if}
      </div>
    {/if}
  </main>
{/if}

{#if editing}
  <div class="modal-bg" on:click|self={closeEditor} on:keydown={onEditorKeydown} role="presentation">
    <div class="modal" role="dialog" aria-modal="true" aria-label={editing.id ? 'Edit prompt' : 'New prompt'}>
      <h3>{editing.id ? 'Edit prompt' : 'New prompt'}</h3>
      <input bind:this={titleInput} placeholder="Title" bind:value={editing.title} aria-label="Title" />
      <select bind:value={editing.category} aria-label="Category">
        {#each CATEGORIES as c}<option value={c.id}>{c.label}</option>{/each}
      </select>
      {#if hint}<div class="muted">{hint}</div>{/if}
      <textarea rows="6" placeholder="Prompt text…" bind:value={editing.body} aria-label="Prompt text"></textarea>
      {#if editing.category === 'media'}
        <div class="upload-box">
          <span class="field-label">Media file</span>
          <span class="muted">Uploads to your Drive — only a lightweight reference is stored.</span>
          <input type="file" on:change={onFile} aria-label="Choose media file" />
          {#if upStatus}<span class="state">{upStatus}</span>{/if}
        </div>
      {/if}
      <input placeholder="Link / media URL" bind:value={editing.url} aria-label="Link or media URL" />
      <input placeholder="tags, comma separated" value={Array.isArray(editing.tags) ? editing.tags.join(', ') : editing.tags} on:input={(e) => editing.tags = e.target.value} aria-label="Tags" />
      <div class="modal-actions">
        <span class="muted save-hint">⌘/Ctrl + Enter to save · Esc to close</span>
        <button on:click={closeEditor}>Cancel</button>
        <button class="primary" on:click={saveEditor}>Save</button>
      </div>
    </div>
  </div>
{/if}

{#if state.toasts && state.toasts.length}
  <div class="toasts" aria-live="polite" aria-atomic="false">
    {#each state.toasts as t (t.id)}
      <div class="toast" class:error={t.variant === 'error'} role="status">{t.text}</div>
    {/each}
  </div>
{/if}
