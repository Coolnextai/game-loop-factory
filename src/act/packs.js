// Only the publisher's manifest supplies paths and integrity. Optional packs
// are independent of the runtime and of the portable work's JSON.
import { published } from './release.js';
import { ZSTDDecoder } from 'three/addons/libs/zstddec.module.js';

// The entry and the game share a single decompressor and its WASM heap.
// Direct ES module builds remain standalone.
const packed = typeof __ACT_PACKED__ !== 'undefined';
export const decoder = packed ? globalThis[Symbol.for('act.boot')].decoder : new ZSTDDecoder();
export const {initial,level:initialName} = packed ? globalThis[Symbol.for('act.boot')] : {};

export async function unpack(url, pack, priority = 'auto', signal) {
  const key = url.includes('?') || /^(?:data|blob):/.test(url) ? url : url+'?asset='+encodeURIComponent(pack.integrity.slice(-16));
  // Preloads use a CORS request with same-origin credentials. Match it
  // for reuse, limiting publisher assets to this origin.
  if (typeof location !== 'undefined' && new URL(key,location.href).origin!==location.origin)
    throw Error('资源包不在本站');
  const [response] = await Promise.all([
    fetch(key, {mode:'cors',cache:'force-cache',integrity:pack.integrity,priority,signal}),
    pack.codec === 'zstd' && decoder.init(),
  ]);
  if (!response.ok) throw Error(String(response.status));
  let data;
  if (pack.codec === 'zstd') {
    data = decoder.decode(new Uint8Array(await response.arrayBuffer()), pack.bytes);
  } else {
    const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
    data = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  if (data.byteLength !== pack.bytes) throw Error('资源长度不符');
  return data;
}

// Start known maps in parallel with physics. An imported work may have a
// different name. In that case only fetch after matching actual geometry.
export function prepareRoutes(library, name, cycle, cache) {
  const chapter = atlas => atlas.chapters[Math.min(cycle,atlas.chapters.length-1)];
  function load(atlas) {
    const {routes,stamp} = chapter(atlas);
    const files = new Map();
    for (const {pack} of routes) if (!files.has(pack)) {
      const entry=atlas.packs[pack];
      // Share immutable navigation bytes only, never yesterday's crowd or roadblocks.
      const load=cache?.get(entry.integrity) || unpack(published(entry.file),entry,'low',AbortSignal.timeout?.(8000))
        .catch(() => { cache?.delete(entry.integrity);return null; });
      cache?.set(entry.integrity,load);
      files.set(pack,load);
    }
    return async hub => {
      const rows = await Promise.all(routes.map(async row => {
        const bytes=await files.get(row.pack);
        return {...row,data:bytes?.subarray(row.offset,row.offset+row.length)};
      }));
      files.clear();
      return hub.restore(stamp,rows);
    };
  }
  if (name && Object.hasOwn(library,name)) return load(library[name]);
  return hub => {
    const matching = Object.values(library).find(a=>chapter(a).stamp===hub.stamp());
    if (matching) return load(matching)(hub);
  };
}
