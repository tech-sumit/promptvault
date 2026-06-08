import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';

const r = (p) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  // Default base '/' (Firebase Hosting). The GitHub Pages build sets
  // VITE_BASE=/promptvault/ for the tech-sumit.github.io/promptvault/ project path.
  base: process.env.VITE_BASE || '/',
  plugins: [svelte()],
  build: {
    rollupOptions: {
      input: { main: r('index.html'), app: r('app/index.html') },
    },
  },
});
