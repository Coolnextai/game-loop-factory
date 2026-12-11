// Tuned numbers back into the code as defaults: the feel panel's "复制数值" JSON
// goes into MOVE (controller.js) and CAMERA (camera.js), so what someone tuned in
// the page becomes what every game on this runtime starts from. Text in, text out;
// `glf act feel` reads and writes the files.

/**
 * Sets `key: number` entries inside `export const <objectName> = { ... };` of a
 * module's source. Keys the object does not have are left for another object.
 * Returns { text, changed: [[key, old, new]], used: [key] }.
 */
export function setDefaults(source, objectName, values) {
  const start = source.indexOf(`export const ${objectName} = {`);
  if (start < 0) throw new Error(`${objectName}: not found`);
  const end = source.indexOf('\n};', start);
  if (end < 0) throw new Error(`${objectName}: no end`);
  let body = source.slice(start, end);
  const changed = []; const used = [];
  for (const [k, v] of Object.entries(values)) {
    if (!/^[A-Za-z_]\w*$/.test(k)) throw new Error(`${k}: not a key`);
    const re = new RegExp(`(\\b${k}:\\s*)(-?\\d+(?:\\.\\d+)?)\\b`, 'g');
    const hits = [...body.matchAll(re)];
    if (hits.length === 0) continue;
    if (hits.length > 1) throw new Error(`${objectName}.${k}: written ${hits.length} times`);
    if (!Number.isFinite(v)) throw new Error(`${k}: ${v} is not a number`);
    used.push(k);
    const old = Number(hits[0][2]); const nv = Number(v.toFixed(4));
    if (old !== nv) { body = body.replace(re, (_, a) => `${a}${nv}`); changed.push([k, old, nv]); }
  }
  return { text: source.slice(0, start) + body + source.slice(end), changed, used };
}
