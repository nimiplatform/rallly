import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { nimiAppVitePlugin } from '@nimiplatform/app-tools/vite';
import { defineConfig } from 'vite';

const ROOT_DIR = import.meta.dirname;

export default defineConfig(({ mode }) => {
  const isWebTarget = mode === 'web' || mode === 'web-release' || process.env.NIMI_APP_CARRIER === 'web';
  return {
    root: ROOT_DIR,
    base: './',
    cacheDir: path.join(ROOT_DIR, '.vite'),
    optimizeDeps: {
      entries: [path.join(ROOT_DIR, 'index.html')],
    },
    plugins: [
      nimiAppVitePlugin({ root: ROOT_DIR }),
      react(),
      tailwindcss(),
    ],
    resolve: {
      alias: {
        '@': path.join(ROOT_DIR, 'src'),
      },
    },
    build: {
      outDir: path.join(ROOT_DIR, isWebTarget ? 'dist-web' : 'dist/renderer'),
      emptyOutDir: true,
    },
    server: {
      watch: {
        ignored: [
          '**/.nimi/local/**',
          '**/dist/**',
          '**/dist-web/**',
          '**/dist-electron/**',
          '**/dist-electron-package/**',
          '**/dist-mobile/**',
          '**/apps/**',
          '**/packages/**',
        ],
      },
    },
  };
});
