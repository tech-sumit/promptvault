import { describe, expect, test } from 'vitest';
import { imageName } from '../src/background.js';

describe('imageName', () => {
  test('uses the filename from the URL when it has an extension', () => {
    expect(imageName('https://x.com/a/photo.jpg')).toBe('photo.jpg');
    expect(imageName('https://x.com/a/photo.jpg?token=1')).toBe('photo.jpg');
    expect(imageName('https://x.com/a/My%20Pic.PNG')).toBe('My Pic.PNG');
  });

  test('falls back to a generated name from the mime type', () => {
    expect(imageName('https://x.com/image-without-extension', 'image/webp')).toMatch(/^image-\d+\.webp$/);
    expect(imageName('not a url', 'image/png')).toMatch(/^image-\d+\.png$/);
    expect(imageName('https://x.com/x')).toMatch(/^image-\d+\.png$/);
  });
});
