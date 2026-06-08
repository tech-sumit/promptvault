<script>
  import { filterPrompts } from '../lib/controller.js';
  import { CATEGORIES, renderMarkdown } from '@promptvault/core';
  import { fade, scale, fly } from 'svelte/transition';
  import { flip } from 'svelte/animate';

  export let controller;
  $: state = $controller;

  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dur = (ms) => (reduce ? 0 : ms);

  let editing = null;       // item being edited / created
  let driveRef = undefined; // pending media ref in the editor
  let previewUrl = null;    // instant local preview of a dropped image
  let upStatus = '';
  let uploading = false;
  let titleInput;
  let fileInput;
  let copiedId = null;

  // drag-and-drop (window-wide) state
  let dragDepth = 0;
  let dragging = false;

  function clearPreview() { if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; } }

  function openNew() {
    clearPreview();
    editing = { id: '', title: '', category: 'snippet', body: '', url: '', tags: [] };
    driveRef = undefined; upStatus = ''; uploading = false;
  }
  function openEdit(p) {
    clearPreview();
    editing = { ...p, tags: [...p.tags] };
    driveRef = p.drive; upStatus = ''; uploading = false;
  }
  function closeEditor() { clearPreview(); editing = null; }

  $: if (editing && titleInput) titleInput.focus();

  function removeMedia() {
    clearPreview();
    driveRef = undefined; editing.url = ''; upStatus = '';
  }

  // Upload a dropped/picked file, attach it to the (open or new) item.
  async function handleFiles(files) {
    const file = files && files[0];
    if (!file) return;
    if (!editing) openNew();
    if (file.type && file.type.startsWith('image/')) { clearPreview(); previewUrl = URL.createObjectURL(file); }
    if (editing.category === 'snippet') editing.category = 'media'; // a dropped file defaults to a media item
    uploading = true; upStatus = `Uploading ${file.name}…`;
    try {
      const ref = await controller.upload(file);
      driveRef = { id: ref.id, mimeType: ref.mimeType, thumb: ref.thumb };
      editing.url = ref.url || '';
      if (!editing.title) editing.title = ref.name || file.name;
      upStatus = `Attached ✓ ${ref.name || file.name}`;
    } catch (err) {
      upStatus = `Upload failed: ${err.message}`;
      controller.toast('Upload failed', 'error');
    }
    uploading = false;
  }

  function hasFiles(e) { return e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files'); }
  function onDragEnter(e) { if (state.connected && hasFiles(e)) { dragDepth++; dragging = true; } }
  function onDragLeave() { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) dragging = false; }
  function onDragOver(e) { if (state.connected && hasFiles(e)) e.preventDefault(); }
  function onDrop(e) {
    if (!state.connected || !hasFiles(e)) return;
    e.preventDefault(); dragDepth = 0; dragging = false;
    handleFiles(e.dataTransfer.files);
  }

  async function saveEditor() {
    if (!editing) return;
    const body = (editing.body || '').trim();
    if (!body && !driveRef && !(editing.url || '').trim()) {
      controller.toast('Add some text, a link, or a file before saving', 'error');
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
    closeEditor();
  }

  function onEditorKeydown(e) {
    if (e.key === 'Escape') { e.preventDefault(); closeEditor(); }
    else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); saveEditor(); }
  }

  function flashCopied(key) { copiedId = key; setTimeout(() => { if (copiedId === key) copiedId = null; }, 1200); }
  async function copy(text, key) {
    try { await navigator.clipboard.writeText(text || ''); controller.toast('Copied'); flashCopied(key); }
    catch { controller.toast('Copy failed', 'error'); }
  }
  // Chrome's clipboard write() only accepts image/png, so re-encode first.
  async function toPng(blob) {
    if (blob.type === 'image/png') return blob;
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image(); img.src = url; await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth || img.width; c.height = img.naturalHeight || img.height;
      c.getContext('2d').drawImage(img, 0, 0);
      return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('toBlob failed'))), 'image/png'));
    } finally { URL.revokeObjectURL(url); }
  }

  async function copyImage(p, key) {
    try {
      const png = await toPng(await controller.imageBlob(p));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
      controller.toast('Image copied'); flashCopied(key);
    } catch {
      if (p.url) { await navigator.clipboard.writeText(p.url); controller.toast('Copied link instead'); flashCopied(key); }
      else controller.toast('Copy failed', 'error');
    }
  }

  // Drive's thumbnailLink is often empty/unreliable under drive.file, so load the
  // real bytes via an authed fetch and cache the object URL for the session.
  const imgCache = new Map();
  function driveImg(node, id) {
    let cancelled = false;
    async function load(driveId) {
      if (!driveId) return;
      if (imgCache.has(driveId)) { node.src = imgCache.get(driveId); return; }
      try {
        const blob = await controller.imageBlob({ drive: { id: driveId } });
        if (cancelled) return;
        const objUrl = URL.createObjectURL(blob);
        imgCache.set(driveId, objUrl);
        node.src = objUrl;
      } catch { /* leave empty */ }
    }
    load(id);
    return { update(newId) { load(newId); }, destroy() { cancelled = true; } };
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

<svelte:window on:dragenter={onDragEnter} on:dragleave={onDragLeave} on:dragover={onDragOver} on:drop={onDrop} />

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
    color: var(--ink); border-radius: 8px; padding: 7px 12px; transition: background 140ms ease, border-color 140ms ease, transform 90ms ease, box-shadow 140ms ease;
  }
  button:hover { background: #f1f4f9; }
  button:active { transform: translateY(1px); }
  button.primary { background: var(--accent); color: #fff; border-color: var(--accent); }
  button.primary:hover { background: var(--accent-dark); border-color: var(--accent-dark); }
  button.ghost { background: transparent; border-color: transparent; color: var(--muted); }
  button.ghost:hover { background: #eef1f6; color: var(--ink); }
  button.danger:hover { background: #fdecea; border-color: #f0c4be; color: var(--danger); }
  button.link { border: none; background: none; color: var(--accent); padding: 0; font-weight: 600; }
  button.link:hover { background: none; text-decoration: underline; }
  button:disabled { opacity: .55; cursor: default; }
  :global(button:focus-visible), :global(a:focus-visible), :global(input:focus-visible),
  :global(textarea:focus-visible), :global(select:focus-visible), .chip:focus-visible {
    outline: 2px solid var(--accent); outline-offset: 2px;
  }

  input, textarea, select {
    font: inherit; padding: 8px 10px; border: 1px solid var(--line); border-radius: 8px; background: #fff; color: var(--ink);
    transition: border-color 140ms ease, box-shadow 140ms ease;
  }
  input:focus, textarea:focus, select:focus { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-bg); outline: none; }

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
    display: flex; flex-direction: column; gap: 8px; transition: box-shadow 160ms ease, transform 160ms ease, border-color 160ms ease;
  }
  .card:hover { box-shadow: 0 8px 24px rgba(31,35,48,.10); transform: translateY(-3px); border-color: #d8dde6; }
  .card-head { display: flex; align-items: center; gap: 8px; }
  .title { font-weight: 600; line-height: 1.3; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
  .preview { color: var(--muted); font-size: 13px; line-height: 1.5; max-height: 4.5em; overflow: hidden; white-space: pre-wrap; }
  /* rendered markdown preview */
  .preview.md { color: var(--ink); white-space: normal; max-height: 240px; overflow: auto; }
  .preview.md p { margin: 0 0 8px; }
  .preview.md h1, .preview.md h2, .preview.md h3, .preview.md h4, .preview.md h5, .preview.md h6 { margin: 8px 0 4px; font-size: 14px; line-height: 1.3; }
  .preview.md ul, .preview.md ol { margin: 4px 0 8px; padding-left: 18px; }
  .preview.md li { margin: 2px 0; }
  .preview.md a { color: var(--accent); }
  .preview.md code { background: #eef1f6; padding: 1px 5px; border-radius: 5px; font-family: ui-monospace, SFMono-Regular, monospace; font-size: 12px; }
  .preview.md pre { background: #0f172a; color: #e2e8f0; padding: 10px 12px; border-radius: 8px; overflow: auto; margin: 6px 0; }
  .preview.md pre code { background: none; padding: 0; color: inherit; }
  .preview.md blockquote { margin: 6px 0; padding: 2px 0 2px 10px; border-left: 3px solid var(--line); color: var(--muted); }
  .card img { max-width: 100%; border-radius: 8px; display: block; }
  .card img.thumb { max-height: 260px; object-fit: contain; background: #f1f3f7; min-height: 60px; }
  .card a.link { font-size: 13px; color: var(--accent); word-break: break-all; }
  .actions { display: flex; gap: 6px; flex-wrap: wrap; margin-top: auto; padding-top: 4px; }
  .actions button { padding: 5px 10px; font-size: 13px; }
  .tags { font-size: 12px; color: var(--muted); }
  .muted { color: var(--muted); font-size: 13px; }

  .center { max-width: 440px; margin: 9vh auto; text-align: center; padding: 0 20px; }
  .center h2 { font-size: 22px; margin: 18px 0 8px; }
  .center p { color: var(--muted); margin: 0 auto 18px; max-width: 360px; line-height: 1.55; }
  .reassure { font-size: 12px; color: var(--muted); margin-top: 16px; }

  .spinner { width: 34px; height: 34px; border-radius: 50%; border: 3px solid var(--line); border-top-color: var(--accent); margin: 22vh auto 0; animation: spin .8s linear infinite; }
  .spinner-label { text-align: center; color: var(--muted); margin-top: 14px; }

  .empty { text-align: center; padding: 48px 20px; }
  .empty h2 { font-size: 22px; margin: 18px 0 8px; }
  .empty p { color: var(--muted); max-width: 380px; margin: 0 auto 20px; line-height: 1.55; }
  .empty .row { justify-content: center; }

  .modal-bg { position: fixed; inset: 0; background: rgba(20,25,35,.45); display: flex; align-items: center; justify-content: center; z-index: 40; padding: 16px; }
  .modal {
    background: #fff; border-radius: 14px; padding: 20px; width: min(560px, 100%); max-height: 90vh;
    overflow: auto; display: flex; flex-direction: column; gap: 11px; box-shadow: 0 24px 60px rgba(0,0,0,.32);
  }
  .modal h3 { margin: 0; font-size: 18px; }
  .modal input, .modal textarea, .modal select { width: 100%; }
  .modal textarea { resize: vertical; min-height: 110px; line-height: 1.5; }
  .modal-actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 4px; }
  .modal-actions .save-hint { flex: 1; align-self: center; }
  .field-label { font-size: 13px; font-weight: 600; color: var(--ink); }

  /* drop zone in editor */
  .dropzone {
    border: 1.5px dashed #c6ceda; border-radius: 10px; padding: 16px; text-align: center;
    background: var(--bg); color: var(--muted); font-size: 13px; transition: border-color 140ms ease, background 140ms ease;
  }
  .dropzone:hover { border-color: var(--accent); }
  .dropzone .state { margin-top: 8px; color: var(--accent-dark); font-size: 12px; }
  .media-preview { display: flex; gap: 12px; align-items: center; border: 1px solid var(--line); border-radius: 10px; padding: 10px; }
  .media-preview img { width: 56px; height: 56px; object-fit: cover; border-radius: 8px; flex: none; }
  .media-preview .fileicon { width: 56px; height: 56px; border-radius: 8px; background: var(--accent-bg); color: var(--accent); display: flex; align-items: center; justify-content: center; font-size: 24px; flex: none; }
  .media-preview .meta { flex: 1; min-width: 0; text-align: left; }
  .media-preview .meta .nm { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  /* full-screen drop overlay */
  .drop-overlay {
    position: fixed; inset: 0; z-index: 80; background: rgba(24,95,165,.12); backdrop-filter: blur(2px);
    display: flex; align-items: center; justify-content: center; pointer-events: none;
  }
  .drop-overlay .box {
    background: #fff; border: 2px dashed var(--accent); border-radius: 16px; padding: 28px 40px;
    font-size: 17px; font-weight: 600; color: var(--accent-dark); box-shadow: 0 20px 60px rgba(0,0,0,.2);
    display: flex; align-items: center; gap: 12px;
  }

  .toasts { position: fixed; left: 50%; bottom: 22px; transform: translateX(-50%); display: flex; flex-direction: column-reverse; gap: 8px; z-index: 60; pointer-events: none; }
  .toast { background: #2a2f3a; color: #fff; padding: 9px 16px; border-radius: 999px; font-size: 13.5px; box-shadow: 0 8px 24px rgba(0,0,0,.25); max-width: 90vw; text-align: center; }
  .toast.error { background: var(--danger); }

  @keyframes spin { to { transform: rotate(360deg); } }
  @keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: .35; } }

  @media (prefers-reduced-motion: reduce) {
    *, button, .card, .chip { transition: none !important; animation: none !important; }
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
    <p>Your items live in your own Google Drive. There's no backend and nothing is stored on our servers.</p>
    <button class="primary" on:click={() => controller.signIn()} disabled={state.loading}>Sign in with Google</button>
    <p class="reassure">Least-privilege access · only files this app creates · no telemetry.</p>
  </div>
{:else}
  <main>
    <div class="panel">
      <div class="row">
        <input class="grow" placeholder="Search…" value={state.search} on:input={(e) => controller.setSearch(e.target.value)} aria-label="Search items" />
        <button class="primary" on:click={openNew}>+ New item</button>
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
        <p>Add reusable prompts, personas and snippets — or drag &amp; drop a file anywhere to save media.</p>
        <div class="row">
          <button class="primary" on:click={openNew}>Create your first item</button>
          <button on:click={() => controller.seedStarters()}>Add starter prompts</button>
        </div>
      </div>
    {:else}
      <div class="grid">
        {#each visible as p (p.id)}
          <div class="card" animate:flip={{ duration: dur(220) }}>
            <div class="card-head"><span class="pill">{catLabel(p.category)}</span></div>
            <div class="title">{p.title}</div>
            {#if p.body}<div class="preview md">{@html renderMarkdown(p.body)}</div>{/if}
            {#if p.drive && p.drive.mimeType && p.drive.mimeType.startsWith('image/')}
              <img class="thumb" use:driveImg={p.drive.id} alt={p.title} loading="lazy" />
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
        {#if !visible.length}<p class="muted">No items match your search.</p>{/if}
      </div>
    {/if}
  </main>
{/if}

{#if editing}
  <div class="modal-bg" on:click|self={closeEditor} on:keydown={onEditorKeydown} role="presentation" transition:fade={{ duration: dur(140) }}>
    <div class="modal" role="dialog" aria-modal="true" aria-label={editing.id ? 'Edit item' : 'New item'} transition:scale={{ start: 0.97, duration: dur(160) }}>
      <h3>{editing.id ? 'Edit item' : 'New item'}</h3>
      <input bind:this={titleInput} placeholder="Title" bind:value={editing.title} aria-label="Title" />
      <select bind:value={editing.category} aria-label="Category">
        {#each CATEGORIES as c}<option value={c.id}>{c.label}</option>{/each}
      </select>
      {#if hint}<div class="muted">{hint}</div>{/if}
      <textarea rows="6" placeholder="Text…" bind:value={editing.body} aria-label="Text"></textarea>

      <span class="field-label">Attachment</span>
      <input type="file" bind:this={fileInput} on:change={(e) => handleFiles(e.target.files)} hidden aria-label="Choose a file" />
      {#if driveRef}
        <div class="media-preview">
          {#if previewUrl}<img src={previewUrl} alt="preview" />
          {:else if driveRef.mimeType && driveRef.mimeType.startsWith('image/')}<img use:driveImg={driveRef.id} alt="preview" />
          {:else}<div class="fileicon">📄</div>{/if}
          <div class="meta">
            <div class="nm">{editing.title || 'Attached file'}</div>
            <div class="muted">{uploading ? upStatus : (upStatus || 'Stored in your Drive')}</div>
          </div>
          <button on:click={removeMedia} aria-label="Remove attachment">Remove</button>
        </div>
      {:else}
        <div class="dropzone">
          Drag &amp; drop a file here, or <button class="link" on:click={() => fileInput.click()}>browse</button><br />
          <span class="muted">Uploads to your Google Drive — only a lightweight reference is stored.</span>
          {#if upStatus}<div class="state">{upStatus}</div>{/if}
        </div>
      {/if}

      <input placeholder="Link / media URL" bind:value={editing.url} aria-label="Link or media URL" />
      <input placeholder="tags, comma separated" value={Array.isArray(editing.tags) ? editing.tags.join(', ') : editing.tags} on:input={(e) => editing.tags = e.target.value} aria-label="Tags" />
      <div class="modal-actions">
        <span class="muted save-hint">⌘/Ctrl + Enter to save · Esc to close</span>
        <button on:click={closeEditor}>Cancel</button>
        <button class="primary" on:click={saveEditor} disabled={uploading}>{uploading ? 'Uploading…' : 'Save'}</button>
      </div>
    </div>
  </div>
{/if}

{#if dragging && state.connected}
  <div class="drop-overlay" transition:fade={{ duration: dur(120) }}>
    <div class="box">⬆️ Drop a file to add a media item</div>
  </div>
{/if}

{#if state.toasts && state.toasts.length}
  <div class="toasts" aria-live="polite" aria-atomic="false">
    {#each state.toasts as t (t.id)}
      <div class="toast" class:error={t.variant === 'error'} role="status" in:fly={{ y: 10, duration: dur(180) }} out:fade={{ duration: dur(140) }}>{t.text}</div>
    {/each}
  </div>
{/if}
