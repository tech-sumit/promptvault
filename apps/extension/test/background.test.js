import { describe, expect, test } from 'vitest';
import { buildMenuChildren, imageName } from '../src/background.js';

const P = (id, category, title) => ({ id, category, title });

describe('buildMenuChildren', () => {
  test('not connected → a single finish-setup child', () => {
    expect(buildMenuChildren([P('a', 'snippet', 'A')], false)).toEqual([
      { id: 'pv-setup', title: 'Finish PromptVault setup' },
    ]);
  });
  test('connected but empty → a single open-dashboard child', () => {
    expect(buildMenuChildren([], true)).toEqual([
      { id: 'pv-empty', title: 'No items yet — open dashboard' },
    ]);
  });
  test('connected with prompts → labelled paste children capped at 18', () => {
    const prompts = Array.from({ length: 20 }, (_, i) => P(`id${i}`, 'snippet', `T${i}`));
    const children = buildMenuChildren(prompts, true);
    expect(children).toHaveLength(18);
    expect(children[0]).toEqual({ id: 'pv-inject:id0', title: '[snippet] T0' });
  });
});

describe('imageName', () => {
  test('uses the filename from the URL when it has an extension', () => {
    expect(imageName('https://x.com/a/photo.jpg')).toBe('photo.jpg');
    expect(imageName('https://x.com/a/photo.jpg?token=1')).toBe('photo.jpg');
    expect(imageName('https://x.com/a/My%20Pic.PNG')).toBe('My Pic.PNG');
  });
  test('falls back to a generated name from the mime type', () => {
    expect(imageName('https://x.com/image-without-extension', 'image/webp')).toMatch(/^image-\d+\.webp$/);
    expect(imageName('not a url', 'image/png')).toMatch(/^image-\d+\.png$/);
  });
});
