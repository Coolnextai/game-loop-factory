// The shore's palm and the moonlit wood's fir. edition-pack.mjs builds the whole kits and needs their source archives;
// run alone, this file only replaces the tree inside each shipped kit and leaves every other part as it is.
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import * as T from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { checkCrown } from './crown-check.mjs';
import { fir, palm } from './tree-forms.mjs';
import { hug } from '../src/act/crown.js';

export const PLACE_TREES = { coast: { grow: palm, from: 'scripts/tree-forms.mjs palm' }, lunar: { grow: fir, from: 'scripts/tree-forms.mjs fir' } };
export function placeTree(id) {
  const parts = [];
  const paint = (shape, color, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const g = shape.index ? shape.toNonIndexed() : shape, c = new T.Color(color), n = g.attributes.position.count;
    g.deleteAttribute('uv'); g.setAttribute('color', new T.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
    parts.push(g.rotateX(rx).rotateZ(rz).rotateY(ry).translate(x, y, z));
  };
  PLACE_TREES[id].grow({ T, paint });
  const g = mergeVertices(mergeGeometries(parts), 1e-5);
  // A theme's own tree is eased into the crown once, when the kit loads (view.js planted). Check it as it will stand.
  checkCrown(hug(g.clone()), id);
  return g;
}

const KIND = { 5120: [Int8Array, 127], 5121: [Uint8Array, 255], 5122: [Int16Array, 32767], 5123: [Uint16Array, 65535], 5125: [Uint32Array, 1], 5126: [Float32Array, 1] };
/** Puts new data under one named mesh of a packed GLB, in the grid and number formats the file already uses.
 *  Every other part keeps its bytes. (gltfpack cannot do this: it would lay metres and grid steps on one grid.) */
export function swapMesh(glb, name, g) {
  const size = glb.readUInt32LE(12), doc = JSON.parse(glb.toString('utf8', 20, 20 + size)), bin = glb.subarray(28 + size);
  const top = doc.nodes.find(n => n.name === name), node = top.mesh != null ? top : doc.nodes[top.children[0]];
  const { translation: at = [0, 0, 0], scale = [1, 1, 1] } = node, prims = doc.meshes[node.mesh].primitives;
  if (prims.length !== 1 || doc.nodes.filter(n => n.mesh === node.mesh).length !== 1 || g.attributes.position.count > 65535) throw Error(name + ' 不能单独替换');
  const { attributes, indices } = prims[0], fresh = new Map();
  const rows = (a, map) => Array.from({ length: a.count }, (_, i) => [a.getX(i), a.getY(i), a.getZ(i)].map(map));
  fresh.set(attributes.POSITION, rows(g.attributes.position, (v, k) => Math.round((v - at[k]) / scale[k])));
  fresh.set(attributes.NORMAL, rows(g.attributes.normal, v => v)); fresh.set(attributes.COLOR_0, rows(g.attributes.color, v => v));
  fresh.set(indices, [...g.index.array].map(v => [v]));
  const out = [];
  let end = 0;
  doc.bufferViews.forEach((view, n) => {
    const start = end, all = doc.accessors.map((a, i) => ({ a, i })).filter(({ a }) => a.bufferView === n).sort((p, q) => (p.a.byteOffset || 0) - (q.a.byteOffset || 0));
    for (const { a, i } of all) {
      const [Kind, one] = KIND[a.componentType], wide = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type], step = view.byteStride || wide * Kind.BYTES_PER_ELEMENT, data = fresh.get(i);
      let bytes;
      if (data) {
        a.count = data.length; bytes = Buffer.alloc(step * a.count);
        data.forEach((row, r) => { const v = Kind.from({ length: wide }, (_, k) => { const x = row[k] ?? 1; return a.normalized ? Math.round(x * one) : x; }); Buffer.from(v.buffer).copy(bytes, r * step); });
        if (a.min) { a.min = []; a.max = []; for (let k = 0; k < wide; k++) { a.min[k] = Math.min(...data.map(r => r[k])); a.max[k] = Math.max(...data.map(r => r[k])); } }
        if (a.componentType === 5123 && data.some(r => r.some(v => v < 0 || v > one))) throw Error(name + ' 超出素材包的坐标格子');
      } else { const from = (view.byteOffset || 0) + (a.byteOffset || 0); bytes = bin.subarray(from, from + Math.min(step * a.count, (view.byteOffset || 0) + view.byteLength - from)); }
      const gap = Buffer.alloc((4 - end % 4) % 4); out.push(gap, bytes); end += gap.length;
      a.byteOffset = end - start; end += bytes.length;
    }
    const gap = Buffer.alloc((4 - end % 4) % 4); out.push(gap); end += gap.length;
    view.byteOffset = start; view.byteLength = end - start;
  });
  if (doc.images?.length) throw Error('带贴图的素材包不走这里');
  doc.buffers[0].byteLength = end;
  let json = Buffer.from(JSON.stringify(doc)); json = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 32)]);
  const head = (...n) => { const b = Buffer.alloc(n.length * 4); n.forEach((v, i) => b.writeUInt32LE(v, i * 4)); return b; };
  return Buffer.concat([head(0x46546c67, 2, 28 + json.length + end, json.length, 0x4e4f534a), json, head(end, 0x004e4942), ...out]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = new URL('../src/act/assets/', import.meta.url), receipt = JSON.parse(await fs.readFile(new URL('editions.json', dir), 'utf8'));
  for (const id of Object.keys(PLACE_TREES)) {
    const name = id + '.glb', old = await fs.readFile(new URL(name, dir)), out = swapMesh(old, 'broadleaf', placeTree(id)), file = receipt.files[name];
    await fs.writeFile(new URL(name, dir), out);
    // The archived run in docs/data/editions was made with the kit before its tree was redrawn.
    file.measured ??= file.bytes;
    file.inputs.broadleaf = PLACE_TREES[id].from; file.bytes = out.length; file.sha256 = createHash('sha256').update(out).digest('hex');
    console.log(name, old.length, '→', out.length);
  }
  await fs.writeFile(new URL('editions.json', dir), JSON.stringify(receipt, null, 2) + '\n');
}
