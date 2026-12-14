// The test console's reading and writing (12-14, the user: "给个命令台，各种状态都能自定义"): any live state
// of the game as rows of values, and a value typed in set back where it came from. Generic: it walks whatever
// object it is given (the save, the hero, a foe, a module's numbers), so a new state shows up with no new code.
// No DOM here (console.js draws it), so the tests run it in node.
//
// rows(obj, depth): [{ path: [keys], value, kind: 'number' | 'bool' | 'string' | 'null' | 'object' | 'array',
//   size? }] for every value down to depth levels; functions, keys starting with _ , three.js things and
//   anything seen already are left out. An object or array deeper than depth is one row (its size) to open.
// setAt(obj, path, text): the value typed, read as the kind that is there now (a number stays a number);
//   returns '' or why not. addAt(obj, path, key, text): a new key on an object (or a new entry on an array).

const SKIP = (k, v) => typeof v === 'function' || String(k).startsWith('_') || (v && typeof v === 'object' && (v.isObject3D || v.isMaterial || v.isBufferGeometry || v.isTexture || ArrayBuffer.isView(v)));

export function kindOf(v) {
  if (v === null || v === undefined) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'number') return 'number';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'string') return 'string';
  if (typeof v === 'object') return 'object';
  return null;
}

export function rows(obj, depth = 3) {
  const out = []; const seen = new Set();
  const walk = (o, path, d) => {
    if (!o || typeof o !== 'object' || seen.has(o)) return;
    seen.add(o);
    for (const k of Object.keys(o)) {
      let v; try { v = o[k]; } catch { continue; }
      if (SKIP(k, v)) continue;
      const kind = kindOf(v); if (!kind) continue;
      const p = [...path, k];
      if (kind === 'object' || kind === 'array') {
        if (seen.has(v)) continue;
        const size = Object.keys(v).length;
        // a short list of numbers (a position) reads as one row of its numbers
        if (kind === 'array' && size && size <= 4 && v.every((x) => typeof x === 'number')) { out.push({ path: p, value: v, kind: 'vector' }); continue; }
        out.push({ path: p, value: null, kind, size, open: d > 1 });
        if (d > 1) walk(v, p, d - 1);
      } else out.push({ path: p, value: v, kind });
    }
  };
  walk(obj, [], depth);
  return out;
}

const parent = (obj, path) => path.slice(0, -1).reduce((o, k) => (o == null ? o : o[k]), obj);

/** A typed value as the kind there now; undefined: it cannot be read so. */
export function parseAs(kind, text) {
  const t = String(text).trim();
  if (kind === 'number') { const n = Number(t); return t !== '' && Number.isFinite(n) ? n : undefined; }
  if (kind === 'bool') return t === 'true' || t === '1' || t === '是' ? true : t === 'false' || t === '0' || t === '否' ? false : undefined;
  if (kind === 'string') return String(text);
  if (kind === 'vector') { const ns = t.split(/[\s,，]+/).filter(Boolean).map(Number); return ns.length && ns.every(Number.isFinite) ? ns : undefined; }
  // nothing there yet (null): a number, true/false, JSON, or the words as they are
  if (t === '' || t === 'null') return null;
  try { return JSON.parse(t); } catch { return String(text); }
}

export function setAt(obj, path, text) {
  const o = parent(obj, path); const k = path.at(-1);
  if (!o || typeof o !== 'object') return '没有这一项';
  const kind = kindOf(o[k]) === 'array' && o[k].every?.((x) => typeof x === 'number') ? 'vector' : kindOf(o[k]);
  if (kind === 'object' || kind === 'array') return '这一项是一组，改里面的';
  const v = parseAs(kind, text);
  if (v === undefined) return `要${{ number: '一个数', bool: 'true 或 false', vector: '几个数，用空格隔开' }[kind] || '别的写法'}`;
  if (kind === 'vector' && Array.isArray(o[k])) { o[k].length = 0; o[k].push(...v); } else o[k] = v; // a position stays the same array
  return '';
}

export function addAt(obj, path, key, text) {
  const o = path.length ? path.reduce((x, k) => (x == null ? x : x[k]), obj) : obj;
  if (!o || typeof o !== 'object') return '没有这一组';
  const v = parseAs('null', text);
  if (Array.isArray(o)) { o.push(v); return ''; }
  const k = String(key).trim();
  if (!k) return '要写名字';
  o[k] = v; return '';
}
