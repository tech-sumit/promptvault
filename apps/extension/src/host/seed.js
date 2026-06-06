const STARTERS = [
  { category: 'guardrail', title: 'Be concise', body: 'Be concise. Prefer short, direct answers without filler.', tags: ['starter'] },
  { category: 'guardrail', title: 'Cite or flag', body: 'Cite sources for factual claims. If you are unsure, say so explicitly rather than guessing.', tags: ['starter'] },
  { category: 'system', title: 'Senior engineer persona', body: 'You are a pragmatic senior software engineer. Explain trade-offs and prefer simple, maintainable solutions.', tags: ['starter'] },
  { category: 'personal', title: 'About me', body: 'Add your background, preferences, and recurring context here so you can reuse it across AI tools.', tags: ['starter'] },
];

export async function seedIfEmpty(vault) {
  if (vault.list().length > 0) return 0;
  for (const s of STARTERS) await vault.save(s);
  return STARTERS.length;
}
