import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: ROOT_DIR,
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.join(ROOT_DIR, 'src'),
    },
  },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.{ts,tsx}'],
    globals: true,
    restoreMocks: true,
    clearMocks: true,
  },
});
