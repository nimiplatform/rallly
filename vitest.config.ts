import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const ROOT_DIR = import.meta.dirname;

export default defineConfig({
  root: ROOT_DIR,
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.join(ROOT_DIR, 'src'),
    },
  },
  test: {
    environment: 'happy-dom',
    include: ['tests/**/*.test.{ts,tsx}'],
    globals: false,
    restoreMocks: true,
    clearMocks: true,
  },
});
