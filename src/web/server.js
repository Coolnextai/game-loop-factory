// The player-facing web server: a page to make wishes and play the results,
// and the JSON API the page uses.
//   GET  /                         the page (src/web/public)
//   GET  /api/wishes               { wishes }
//   POST /api/wishes               { text, family? }  -> 202 { wish }
//   GET  /api/health               { ok, families } (families with example wishes, default first)
//   GET  /api/wishes/:id?after=n   { wish, events, next }
//   POST /api/wishes/:id/revise    { text }  -> 202 { wish }
//   POST /api/wishes/:id/retry               -> 202 { wish }
//   GET  /play/:id/v:n/<file>      version n's build (open .../index.html)
// Games run in a sandboxed iframe with an opaque origin, so a game's code
// cannot call the API as the page; that is why /play answers with CORS *.
import http from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TYPES, readBody } from '../core/server.js';
import { isWishId } from '../wish/store.js';
import { listFamilies } from '../families/index.js';

const PUBLIC = fileURLToPath(new URL('./public/', import.meta.url));
const PAGES = { '/': 'index.html', '/index.html': 'index.html', '/app.js': 'app.js', '/design.js': 'design.js', '/map.js': 'map.js', '/style.css': 'style.css' };

const STATUS = {
  EMPTY_WISH: 400, WISH_TOO_LONG: 400, BAD_WISH_ID: 404, WISH_NOT_FOUND: 404,
  WISH_BUSY: 409, NO_VERSION: 409, HAS_VERSION: 409, UNKNOWN_FAMILY: 400,
};

/** What the page may see of a wish (no process ids, no file paths). */
export function wishView(w) {
  if (!w) return null;
  const cur = w.versions.find((v) => v.v === w.current);
  return {
    id: w.id,
    text: w.text,
    family: w.family,
    status: w.status,
    createdAt: w.createdAt,
    updatedAt: w.updatedAt,
    current: w.current,
    title: cur?.title || null,
    controls: cur?.controls || null,
    job: w.job && { kind: w.job.kind, text: w.job.text, stage: w.job.stage, attempt: w.job.attempt, startedAt: w.job.startedAt },
    error: w.error && { kind: w.error.kind, text: w.error.text, problems: w.error.problems, at: w.error.at },
    versions: w.versions.map((v) => ({
      v: v.v, kind: v.kind, text: v.text, at: v.at, title: v.title, controls: v.controls,
      attempts: v.attempts, seconds: v.seconds, cost: v.cost, currency: v.currency, fixes: v.fixes,
      check: v.check || null,
      play: `/play/${w.id}/v${v.v}/index.html`,
    })),
  };
}

function send(res, status, body, headers = {}) {
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, {
    'content-type': typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...headers,
  });
  res.end(text);
}

async function sendFile(res, file, headers = {}) {
  const body = await fs.readFile(file);
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store', ...headers });
  res.end(body);
}

/**
 * @param {object} o
 * @param {object} o.service   createWishService() result
 * @param {number} [o.port=0]
 * @param {string} [o.host='127.0.0.1']
 */
export function startWishServer({ service, port = 0, host = '127.0.0.1' }) {
  async function api(req, url) {
    const parts = url.pathname.split('/').filter(Boolean); // ['api', 'wishes', id?, action?]
    if (parts[1] === 'health' && parts.length === 2 && req.method === 'GET') return [200, { ok: true, families: listFamilies() }];
    if (parts[1] !== 'wishes' || parts.length > 4) return [404, { error: 'not found' }];
    const [, , id, action] = parts;
    if (req.method === 'POST') {
      // same-origin only: the page served here, not other sites or a game's sandboxed frame
      const origin = req.headers.origin;
      if (origin && origin !== `http://${req.headers.host}`) return [403, { error: 'cross-origin request refused' }];
    }
    let body = null;
    if (req.method === 'POST') {
      try { body = JSON.parse((await readBody(req)) || 'null'); } catch { return [400, { error: 'bad json' }]; }
    }
    if (!id) {
      if (req.method === 'GET') return [200, { wishes: (await service.list()).map(wishView) }];
      if (req.method === 'POST') {
        const family = typeof body?.family === 'string' && body.family ? body.family : undefined;
        return [202, { wish: wishView(await service.create(body?.text, { family })) }];
      }
      return [405, { error: 'method not allowed' }];
    }
    if (!isWishId(id)) return [404, { error: 'not found' }];
    if (!action && req.method === 'GET') {
      const w = await service.get(id);
      if (!w) return [404, { error: 'not found' }];
      const after = Math.max(0, Number(url.searchParams.get('after')) || 0);
      const events = await service.events(id, { after });
      return [200, { wish: wishView(w), events, next: after + events.length }];
    }
    if (action === 'revise' && req.method === 'POST') return [202, { wish: wishView(await service.revise(id, body?.text)) }];
    if (action === 'retry' && req.method === 'POST') return [202, { wish: wishView(await service.retry(id)) }];
    return [404, { error: 'not found' }];
  }

  async function play(req, res, url) {
    // /play/<id>/v<n>/<file...>
    const m = /^\/play\/([^/]+)\/v(\d+)\/(.*)$/.exec(url.pathname);
    if (!m || !isWishId(m[1])) { send(res, 404, 'not found'); return; }
    const dir = await service.buildDir(m[1], Number(m[2]));
    if (!dir) { send(res, 404, 'this version has no build on disk'); return; }
    let rel = decodeURIComponent(m[3] || 'index.html');
    if (rel.endsWith('/') || rel === '') rel += 'index.html';
    const file = path.resolve(dir, rel);
    if (!file.startsWith(dir + path.sep)) { send(res, 403, 'forbidden'); return; }
    await sendFile(res, file, { 'access-control-allow-origin': '*' });
  }

  const server = http.createServer(async (req, res) => {
    let url;
    try { url = new URL(req.url, 'http://x'); } catch { send(res, 400, 'bad url'); return; }
    try {
      if (url.pathname.startsWith('/api/')) {
        const [status, body] = await api(req, url);
        send(res, status, body);
        return;
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') { send(res, 405, 'method not allowed'); return; }
      if (url.pathname.startsWith('/play/')) { await play(req, res, url); return; }
      const page = PAGES[url.pathname];
      if (page) { await sendFile(res, path.join(PUBLIC, page)); return; }
      send(res, 404, 'not found');
    } catch (e) {
      if (res.headersSent) { res.end(); return; }
      if (e.code && STATUS[e.code]) { send(res, STATUS[e.code], { error: e.message, code: e.code }); return; }
      if (e.code === 'ENOENT') { send(res, 404, 'not found'); return; }
      send(res, 500, { error: e.message });
    }
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      const addr = server.address();
      resolve({ url: `http://${host}:${addr.port}/`, port: addr.port, server, close: () => new Promise((r) => server.close(r)) });
    });
  });
}
