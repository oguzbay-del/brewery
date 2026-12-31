// Same-origin gateway for the browser end-to-end suite (T3.27). It does the job of the
// production Gateway: `/v1/*` goes to the API and every other path goes to the static web host
// (the compose `web` service, so the real security headers and SPA fallback apply).
// The address must be `WEB_BASE_URL` of compose (`http://localhost:3000`): the server puts it
// in the e-mailed sign-in link and checks it as the `Origin` of web writes.
import { createServer, request } from 'node:http';

const port = Number(process.env['E2E_GATEWAY_PORT'] ?? 3000);
const api = new URL(process.env['E2E_API_URL'] ?? 'http://127.0.0.1:8080');
const web = new URL(process.env['E2E_WEB_UPSTREAM'] ?? 'http://127.0.0.1:3001');

const server = createServer((incoming, outgoing) => {
  const target = incoming.url?.startsWith('/v1/') ? api : web;
  const upstream = request(
    {
      hostname: target.hostname,
      port: target.port,
      method: incoming.method,
      path: incoming.url,
      headers: incoming.headers,
    },
    (answer) => {
      outgoing.writeHead(answer.statusCode ?? 502, answer.headers);
      // Server-sent events stay open; send each chunk at once.
      outgoing.flushHeaders();
      answer.pipe(outgoing);
    },
  );
  upstream.on('error', (error) => {
    // The browser left the page and dropped the request; this is not a failure.
    if (outgoing.destroyed) return;
    console.error(`gateway: ${incoming.method} ${incoming.url}: ${error.message}`);
    if (!outgoing.headersSent) outgoing.writeHead(502);
    outgoing.end();
  });
  outgoing.on('close', () => upstream.destroy());
  incoming.pipe(upstream);
});

// `localhost` can resolve to IPv4 or IPv6; listen on the address that the name gives.
server.listen(port, 'localhost');
