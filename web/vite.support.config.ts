import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Internal support panel (#2285). A separate build: it is not part of the customer application.
export default defineConfig({
  plugins: [react()],
  publicDir: false,
  server: { fs: { allow: ['..'] } },
  build: { outDir: 'dist-support', rolldownOptions: { input: 'support.html' } },
});
