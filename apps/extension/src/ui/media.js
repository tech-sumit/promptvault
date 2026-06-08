// Loads images stored in the user's Drive. Drive's thumbnailLink is often empty
// right after upload and doesn't render reliably under the drive.file scope, so
// we fetch the actual bytes (authed) and hand back an object URL. Results are
// cached per Drive id for the page session so each image downloads at most once.
const cache = new Map(); // driveId -> Promise<string|null>

export function driveImageUrl(vault, id) {
  if (cache.has(id)) return cache.get(id);
  const p = vault.blob(id).then((blob) => URL.createObjectURL(blob)).catch(() => null);
  cache.set(id, p);
  return p;
}

// Lazily fill every <img data-drive="<id>"> under `root` once it scrolls near view.
export function hydrateImages(root, vault) {
  const imgs = root.querySelectorAll('img[data-drive]');
  if (!imgs.length) return;
  const load = async (img) => {
    const url = await driveImageUrl(vault, img.getAttribute('data-drive'));
    if (url) { img.src = url; img.classList.add('loaded'); }
    else { const w = img.closest('.thumbwrap'); if (w) w.classList.add('failed'); }
  };
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries, obs) => {
      for (const e of entries) if (e.isIntersecting) { obs.unobserve(e.target); load(e.target); }
    }, { rootMargin: '150px' });
    imgs.forEach((img) => io.observe(img));
  } else {
    imgs.forEach(load);
  }
}
