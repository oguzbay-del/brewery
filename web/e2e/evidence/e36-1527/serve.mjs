/* global console, process */
// Serve the built web app on http://localhost:4317 and proxy /v1 to the local API (same origin,
// as behind the gateway). Run in web/ after `npm run build`.
import { createRequire } from 'node:module';
const { preview } = await import(createRequire(`${process.cwd()}/`).resolve('vite'));
await preview({
  root: process.cwd(),
  preview: {
    port: 4317,
    strictPort: true,
    host: 'localhost',
    proxy: { '/v1': 'http://127.0.0.1:58080' },
  },
});
console.log('web on http://localhost:4317');
