import { mkdir, readdir, rename, rm } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

function isolateSourceMaps(): Plugin {
  return {
    name: 'isolate-source-maps',
    apply: 'build',
    async writeBundle({ dir }) {
      if (!dir) throw new Error('Expected a build output directory for source maps.');
      const output = resolve(dir);
      // Keep maps out of the public artifact and in an already ignored directory.
      const privateOutput = resolve(output, '../node_modules/.cache/gristora-sourcemaps');
      await rm(privateOutput, { recursive: true, force: true });
      for (const file of await readdir(output, { recursive: true, withFileTypes: true })) {
        if (!file.isFile() || !file.name.endsWith('.map')) continue;
        const source = resolve(file.parentPath, file.name);
        const target = resolve(privateOutput, source.slice(output.length + 1));
        await mkdir(dirname(target), { recursive: true });
        await rename(source, target);
      }
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'web04' || mode === 'kit' ? [] : [isolateSourceMaps()])],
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
    : mode === 'web04'
      ? {}
      : { build: { sourcemap: 'hidden' } }),
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test-setup.ts'],
    testTimeout: 15_000,
    include: ['src/**/*.test.{ts,tsx}'],
  },
}));
