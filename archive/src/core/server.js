// Minimal static file server for builds (play locally, headless checks).
// `inject` adds HTML before </body> of every served .html page (the play
// panel); `routes` maps "METHOD /path" to handlers for small JSON endpoints.
import http from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';

export const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};
export const MAX_BODY = 64 * 1024;

export function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error('body too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export function serveDir(root, { port = 0, host = '127.0.0.1', inject = '', routes = {} } = {}) {
  const base = path.resolve(root);
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      const route = routes[`${req.method} ${url.pathname}`];
      if (route) {
        // same-origin only: the page served here, not other sites the browser has open
        const origin = req.headers.origin;
        if (req.method !== 'GET' && origin && origin !== `http://${req.headers.host}`) { res.writeHead(403).end(); return; }
        let body = null;
        if (req.method !== 'GET') {
          try { body = JSON.parse(await readBody(req) || 'null'); } catch { res.writeHead(400, { 'content-type': 'application/json' }).end('{"error":"bad json"}'); return; }
        }
        const out = await route({ url, body });
        res.writeHead(out.status || 200, { 'content-type': out.type || 'application/json; charset=utf-8', 'cache-control': 'no-store' });
        res.end(out.text ?? JSON.stringify(out.json ?? {}));
        return;
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
      let rel = decodeURIComponent(url.pathname);
      if (rel.endsWith('/')) rel += 'index.html';
      const file = path.resolve(base, `.${rel}`);
      if (!file.startsWith(base + path.sep) && file !== base) { res.writeHead(403).end(); return; }
      let body = await fs.readFile(file);
      if (inject && file.endsWith('.html')) {
        const html = body.toString('utf8');
        body = Buffer.from(html.includes('</body>') ? html.replace('</body>', `${inject}\n</body>`) : html + inject);
      }
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(404).end('not found');
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const addr = server.address();
      resolve({ url: `http://${host}:${addr.port}/`, close: () => new Promise((r) => server.close(r)) });
    });
  });
}
