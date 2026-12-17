import test from 'node:test';
import assert from 'node:assert/strict';
import { serveAct, recastModule } from '../src/act/serve.js';

test('the local game and pose sheet can load the same navigation module as the published bundle', async () => {
  const srv = await serveAct({ port: 0 });
  try {
    const html = await (await fetch(srv.url)).text();
    const { imports } = JSON.parse(html.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1]);
    assert.equal(imports['recast-navigation'], imports['recast-navigation/generators']);
    const r = await fetch(new URL(imports['recast-navigation'], srv.url));
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /javascript/);
    const data = new Uint8Array(await r.arrayBuffer());
    assert.ok(data.length > 0 && Buffer.from(data).equals(await recastModule()));
  } finally { await srv.close(); }
});
