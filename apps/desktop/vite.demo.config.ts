import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Mock mode: the renderer alone in a browser, fed by src/renderer/demo.
// Its own port so it never collides with `pnpm dev` (5173).
export default defineConfig({
  root: resolve(import.meta.dirname, 'src/renderer'),
  plugins: [react(), tailwindcss()],
  server: { port: 5199, strictPort: true, open: false },
});
