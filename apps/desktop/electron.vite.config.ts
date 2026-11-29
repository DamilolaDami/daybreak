import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';

// Workspace packages ship TypeScript source, so they are bundled, not externalized.
const workspace = [
  '@daybreak/agent',
  '@daybreak/connector-app-store-connect',
  '@daybreak/connector-google-play',
  '@daybreak/connector-revenuecat',
  '@daybreak/connector-sentry',
  '@daybreak/contracts',
  '@daybreak/core',
  '@daybreak/db',
  '@daybreak/llm',
  '@daybreak/secrets',
];

export default defineConfig({
  main: {
    build: {
      externalizeDeps: { exclude: workspace },
      rolldownOptions: {
        input: {
          index: resolve(import.meta.dirname, 'src/main/index.ts'),
          worker: resolve(import.meta.dirname, 'src/worker/index.ts'),
        },
      },
    },
  },
  preload: {
    build: {
      // Sandboxed preloads cannot require() packages, and must be CommonJS.
      externalizeDeps: false,
      rolldownOptions: {
        input: { index: resolve(import.meta.dirname, 'src/preload/index.ts') },
        output: { format: 'cjs', entryFileNames: '[name].cjs' },
      },
    },
  },
  renderer: {
    root: resolve(import.meta.dirname, 'src/renderer'),
    plugins: [react(), tailwindcss()],
    build: {
      rolldownOptions: { input: resolve(import.meta.dirname, 'src/renderer/index.html') },
    },
  },
});
