<script>
  import { filterPrompts } from '../lib/controller.js';
  import { CATEGORIES } from '@promptvault/core';

  export let controller;
  $: state = $controller;

  let editing = null;       // prompt object being edited / created
  let driveRef = undefined; // pending media ref in the editor
  let upStatus = '';

  function openNew() {
    editing = { id: '', title: '', category: 'snippet', body: '', url: '', tags: [] };
    driveRef = undefined; upStatus = '';
  }
  function openEdit(p) {
    editing = { ...p, tags: [...p.tags] };
    driveRef = p.drive; upStatus = '';
  }
  function closeEditor() { editing = null; }

  async function saveEditor() {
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

  async function onFile(e) {
    const file = e.target.files[0];
    if (!file) return;
    upStatus = 'Uploading…';
    try {
      const ref = await controller.upload(file);
      driveRef = { id: ref.id, mimeType: ref.mimeType, thumb: ref.thumb };
      editing.url = ref.url || '';
      if (!editing.title) editing.title = ref.name || file.name;
      upStatus = 'Uploaded ✓';
    } catch (err) {
      upStatus = `Upload failed: ${err.message}`;
    }
  }

  function copy(text) { navigator.clipboard.writeText(text || ''); }

  async function copyImage(p) {
    try {
      const blob = await controller.imageBlob(p);
      await navigator.clipboard.write([new ClipboardItem({ [blob.type || p.drive.mimeType]: blob })]);
    } catch {
      if (p.url) navigator.clipboard.writeText(p.url);
    }
  }

  function exportFile() {
    const url = URL.createObjectURL(new Blob([controller.exportJson()], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'promptvault-export.json'; a.click();
    URL.revokeObjectURL(url);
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
</script>

<style>
  :global(body) { margin: 0; font: 15px system-ui, sans-serif; color: #1f2330; background: #fafafa; }
  header { display: flex; align-items: center; gap: 10px; padding: 12px 20px; background: #fff; border-bottom: 1px solid #e4e4df; position: sticky; top: 0; }
  .grow { flex: 1; }
  .pill { display: inline-block; background: #e6f1fb; color: #185fa5; border-radius: 8px; padding: 2px 10px; font-size: 13px; }
  button { font: inherit; cursor: pointer; border: 1px solid #e4e4df; background: #fff; border-radius: 8px; padding: 7px 12px; }
  button.primary { background: #185fa5; color: #fff; border-color: #185fa5; }
  input, textarea, select { font: inherit; padding: 8px 10px; border: 1px solid #e4e4df; border-radius: 8px; }
  main { max-width: 1000px; margin: 0 auto; padding: 18px 20px; }
  .panel { background: #fff; border: 1px solid #e4e4df; border-radius: 12px; padding: 14px 16px; margin-bottom: 16px; }
  .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .chips { display: flex; gap: 6px; flex-wrap: wrap; margin: 12px 0; }
  .chip { border: 1px solid #e4e4df; background: #fff; border-radius: 999px; padding: 4px 12px; cursor: pointer; font-size: 13px; }
  .chip.active { background: #185fa5; color: #fff; border-color: #185fa5; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; }
  .card { background: #fff; border: 1px solid #e4e4df; border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 6px; }
  .title { font-weight: 600; }
  .preview { color: #555; font-size: 13px; max-height: 4.5em; overflow: hidden; }
  .card img { max-width: 100%; border-radius: 8px; }
  .actions { display: flex; gap: 6px; flex-wrap: wrap; margin-top: auto; }
  .tags { font-size: 12px; color: #777; }
  .muted { color: #777; font-size: 13px; }
  .modal-bg { position: fixed; inset: 0; background: rgba(0,0,0,.4); display: flex; align-items: center; justify-content: center; }
  .modal { background: #fff; border-radius: 12px; padding: 18px; width: min(560px, 92vw); max-height: 90vh; overflow: auto; display: flex; flex-direction: column; gap: 10px; }
  .modal input, .modal textarea, .modal select { width: 100%; }
  .center { max-width: 460px; margin: 80px auto; text-align: center; }
</style>

<header>
  <span class="pill">PV</span><b>PromptVault</b>
  <span class="grow"></span>
  {#if state.connected}
    <span class="muted">{state.account}</span>
    <button on:click={() => controller.syncNow()}>Sync now</button>
    <button on:click={() => controller.signOut()}>Sign out</button>
  {/if}
</header>

{#if !state.configured}
  <div class="center">
    <h2>Configuration needed</h2>
    <p class="muted">This deployment has no OAuth Client ID set. Add your public Web Client ID to <code>src/config.js</code> and rebuild. See DEPLOY.md.</p>
  </div>
{:else if !state.connected}
  <div class="center">
    <h2>Sign in to PromptVault</h2>
    <p class="muted">Your prompts load from your own Google Drive. Nothing is stored on our servers.</p>
    <button class="primary" on:click={() => controller.signIn()}>Sign in with Google</button>
    <p class="muted">{state.status}</p>
  </div>
{:else}
  <main>
    <div class="panel">
      <div class="row">
        <input class="grow" placeholder="Search…" value={state.search} on:input={(e) => controller.setSearch(e.target.value)} />
        <button class="primary" on:click={openNew}>+ New prompt</button>
        <button on:click={exportFile}>Export</button>
        <button on:click={() => importInput.click()}>Import</button>
        <button on:click={() => controller.syncFromDrive()}>Sync from Drive</button>
        <input type="file" accept="application/json" bind:this={importInput} on:change={onImport} hidden />
      </div>
      <div class="chips">
        <span class="chip {state.filter === 'all' ? 'active' : ''}" on:click={() => controller.setFilter('all')} role="button" tabindex="0">All ({counts.all})</span>
        {#each CATEGORIES as c}
          <span class="chip {state.filter === c.id ? 'active' : ''}" on:click={() => controller.setFilter(c.id)} role="button" tabindex="0">{c.label} ({counts[c.id] || 0})</span>
        {/each}
      </div>
      <div class="muted">{state.status}</div>
    </div>

    <div class="grid">
      {#each visible as p (p.id)}
        <div class="card">
          <span class="pill">{p.category}</span>
          <div class="title">{p.title}</div>
          {#if p.body}<div class="preview">{p.body.slice(0, 200)}</div>{/if}
          {#if p.drive && p.drive.mimeType && p.drive.mimeType.startsWith('image/') && p.drive.thumb}
            <img src={p.drive.thumb} alt={p.title} />
          {/if}
          {#if p.url}<a href={p.url} target="_blank" rel="noreferrer">link</a>{/if}
          {#if p.tags.length}<div class="tags">{p.tags.join(', ')}</div>{/if}
          <div class="actions">
            {#if p.body}<button on:click={() => copy(p.body)}>Copy</button>{/if}
            {#if p.url}<button on:click={() => copy(p.url)}>Copy link</button>{/if}
            {#if p.drive && p.drive.mimeType && p.drive.mimeType.startsWith('image/')}<button on:click={() => copyImage(p)}>Copy image</button>{/if}
            <button on:click={() => openEdit(p)}>Edit</button>
            <button on:click={() => { if (confirm(`Delete "${p.title}"?`)) controller.remove(p.id); }}>Delete</button>
          </div>
        </div>
      {/each}
      {#if !visible.length}<p class="muted">No prompts.</p>{/if}
    </div>
  </main>
{/if}

{#if editing}
  <div class="modal-bg" on:click|self={closeEditor} role="presentation">
    <div class="modal">
      <h3>{editing.id ? 'Edit prompt' : 'New prompt'}</h3>
      <input placeholder="Title" bind:value={editing.title} />
      <select bind:value={editing.category}>
        {#each CATEGORIES as c}<option value={c.id}>{c.label}</option>{/each}
      </select>
      <div class="muted">{hint}</div>
      <textarea rows="6" placeholder="Prompt text…" bind:value={editing.body}></textarea>
      {#if editing.category === 'media'}
        <label class="muted">Media file (uploads to your Drive)</label>
        <input type="file" on:change={onFile} />
        <div class="muted">{upStatus}</div>
      {/if}
      <input placeholder="Link / media URL" bind:value={editing.url} />
      <input placeholder="tags, comma separated" value={Array.isArray(editing.tags) ? editing.tags.join(', ') : editing.tags} on:input={(e) => editing.tags = e.target.value} />
      <div class="row">
        <button class="primary" on:click={saveEditor}>Save</button>
        <button on:click={closeEditor}>Cancel</button>
      </div>
    </div>
  </div>
{/if}
