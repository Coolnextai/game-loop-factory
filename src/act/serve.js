// A small static server for the whitebox runtime: the page from src/act,
// three.js and Rapier straight from node_modules. `glf act` starts it.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
// Both import names must resolve to the same initialized WebAssembly instance, in development too.
export async function recastModule() {
  const { build } = await import('esbuild');
  const { outputFiles } = await build({
    stdin: { contents: "export * from 'recast-navigation'; export * from 'recast-navigation/generators';", resolveDir: HERE },
    write: false, bundle: true, format: 'esm', minify: true, logLevel: 'warning', legalComments: 'none', platform: 'browser',
  });
  return outputFiles[0].contents;
}
const ROOTS = [
  ['/vendor/three/', path.dirname(require.resolve('three'))],
  ['/vendor/three-addons/', path.join(path.dirname(require.resolve('three')), '..', 'examples', 'jsm')], // the model loader (props.js asset slot)
  ['/vendor/rapier/', path.dirname(require.resolve('@dimforge/rapier3d-compat'))],
  ['/', HERE],
];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.wasm': 'application/wasm', '.gltf': 'model/gltf+json', '.glb': 'model/gltf-binary' };

export function serveAct({ port = 4500, host = '127.0.0.1' } = {}) {
  let recast;
  const server = http.createServer(async (req, res) => {
    let url;
    try { url = decodeURIComponent(new URL(req.url, 'http://x').pathname); }
    catch { res.writeHead(400).end(); return; }
    if (url === '/vendor/recast/recast.mjs') {
      try {
        const body = await (recast ||= recastModule());
        res.writeHead(200, { 'content-type': TYPES['.mjs'] }).end(body);
      } catch (e) {
        recast = null;
        res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }).end(e.message);
      }
      return;
    }
    const [prefix, dir] = ROOTS.find(([p]) => url.startsWith(p));
    const rel = url.slice(prefix.length) || 'index.html';
    const file = path.resolve(dir, rel);
    if (!file.startsWith(dir + path.sep) && file !== dir) { res.writeHead(403).end(); return; }
    try {
      const body = await fs.readFile(file);
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(404).end('not found');
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve({ server, url: `http://${host}:${server.address().port}/`, close: () => new Promise((r) => server.close(r)) }));
  });
}
