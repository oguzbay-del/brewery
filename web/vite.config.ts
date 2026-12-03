import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  server: {
    fs: { allow: ['..'] },
  },
  ...(mode === 'web04'
    ? {
        build: {
          outDir: 'dist-web04',
          rolldownOptions: {
            input: {
              app: 'index.html',
              web04: 'src/screen-delivery/web04/visual.html',
            },
          },
        },
      }
    : {}),
  ...(mode === 'kit'
    ? {
        build: {
          outDir: 'dist-kit',
          rolldownOptions: { input: 'kit.html' },
        },
      }
    : {}),
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
}));
