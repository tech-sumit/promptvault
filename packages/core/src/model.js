export const SCHEMA_VERSION = 1;

export const CATEGORIES = [
  { id: 'preface', label: 'Preface', hint: 'Prepended before your message' },
  { id: 'guardrail', label: 'Guardrail', hint: 'Rules / constraints for the model' },
  { id: 'system', label: 'System / persona', hint: 'Role & behaviour preferences' },
  { id: 'personal', label: 'Personal info', hint: 'Context about you to reuse' },
  { id: 'snippet', label: 'Snippet', hint: 'Any reusable text' },
  { id: 'media', label: 'Media / link', hint: 'A URL or small asset to drop in' },
];

export const CATEGORY_IDS = new Set(CATEGORIES.map((c) => c.id));

export function uid() {
  const t = Date.now().toString(36);
  const r = Math.random().toString(36).slice(2, 8);
  return `${t}${r}`;
}

export function emptyDoc() {
  return { schema: SCHEMA_VERSION, updated: 0, prompts: {}, tombstones: {} };
}

export function normalizePrompt(input, now) {
  const body = typeof input.body === 'string' ? input.body : '';
  const category = CATEGORY_IDS.has(input.category) ? input.category : 'snippet';
  const title = (input.title && String(input.title).trim()) || body.slice(0, 40);
  const out = {
    id: input.id || uid(),
    title,
    category,
    body,
    tags: Array.isArray(input.tags) ? input.tags : [],
    created: typeof input.created === 'number' ? input.created : now,
    updated: now,
  };
  if (input.url !== undefined) out.url = input.url;
  if (input.drive !== undefined) out.drive = input.drive;
  return out;
}
