// JSON helpers for providers whose structured output is "valid JSON" but not
// schema-constrained (DeepSeek JSON mode, CLI agents): extract, describe the
// expected shape in the prompt, and check the result against the schema.

// Pull the first JSON object out of free text. Raw control characters
// inside strings (a code module with real newlines in it) are escaped first
// if a plain parse fails. A failure says where, with the text around it.
export function extractJson(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('no JSON object in model output');
  const body = text.slice(start, end + 1);
  try { return JSON.parse(body); } catch (first) {
    try { return JSON.parse(escapeControlChars(body)); } catch { throw new Error(whereJsonFails(body, first)); }
  }
}

// Mend an answer that left an object open. A key that appears twice in one
// object is the sure sign: the brace that should have closed that object
// before it is missing, so it is put back before the key's comma (a schema
// object that itself has a "params" key, then the real "params" after it,
// came back this way). What is still open at the end is closed there, and a
// key the schema requires at the top level that ended up one level down is
// moved back up. Returns null when this does not give an object.
export function closeAndHoist(text, schema) {
  const start = text.indexOf('{');
  if (start < 0) return null;
  const s = escapeControlChars(text.slice(start));
  let out = '';
  const stack = []; // { c: '{' | '[', keys: Set, comma: index in out of the last comma at this level }
  let inStr = false; let esc = false; let strAt = -1; let mended = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      out += c;
      if (esc) { esc = false; continue; }
      if (c === '\\') { esc = true; continue; }
      if (c !== '"') continue;
      inStr = false;
      let j = i + 1; while (j < s.length && /\s/.test(s[j])) j++;
      const obj = stack.at(-1);
      if (s[j] !== ':' || !obj || obj.c !== '{') continue;
      let key; try { key = JSON.parse(out.slice(strAt)); } catch { continue; }
      if (obj.keys.has(key) && stack.length >= 2 && obj.comma >= 0) {
        // a repeated key: close this object before the comma that precedes it
        out = `${out.slice(0, obj.comma)}}${out.slice(obj.comma)}`;
        stack.pop(); mended = true;
        const parent = stack.at(-1);
        if (parent) { parent.comma = obj.comma + 1; if (parent.c === '{') parent.keys.add(key); }
        continue;
      }
      obj.keys.add(key);
      continue;
    }
    if (c === '"') { inStr = true; strAt = out.length; out += c; continue; }
    if (c === '{' || c === '[') stack.push({ c, keys: new Set(), comma: -1 });
    else if ((c === '}' || c === ']') && stack.length) stack.pop();
    else if (c === ',' && stack.length) stack.at(-1).comma = out.length;
    out += c;
  }
  if (!stack.length && !inStr && !mended) return null; // nothing was left open: not this kind of break
  let tail = inStr ? '"' : '';
  while (stack.length) tail += stack.pop().c === '{' ? '}' : ']';
  let data;
  try { data = JSON.parse(out + tail); } catch { return null; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  for (const k of schema?.required || []) {
    if (k in data) continue;
    for (const [pk, v] of Object.entries(data)) {
      if (!v || typeof v !== 'object' || Array.isArray(v) || !(k in v)) continue;
      if (schema.properties?.[pk]?.properties && k in schema.properties[pk].properties) continue; // it belongs there
      data[k] = v[k]; delete v[k];
      break;
    }
  }
  return data;
}

// Escape the control characters that sit inside JSON strings.
export function escapeControlChars(s) {
  let out = ''; let inStr = false; let esc = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (esc) { esc = false; out += c; continue; }
      if (c === '\\') { esc = true; out += c; continue; }
      if (c === '"') { inStr = false; out += c; continue; }
      const code = c.charCodeAt(0);
      if (code < 0x20) { out += c === '\n' ? '\\n' : c === '\r' ? '\\r' : c === '\t' ? '\\t' : `\\u${code.toString(16).padStart(4, '0')}`; continue; }
      out += c;
    } else {
      if (c === '"') inStr = true;
      out += c;
    }
  }
  return out;
}

// "Expected ',' ... at position 1234 (line 40 column 7)" plus the text there.
function whereJsonFails(body, err) {
  const msg = String(err?.message || err);
  const m = msg.match(/position (\d+)/);
  if (!m) return msg;
  const at = Number(m[1]);
  const near = body.slice(Math.max(0, at - 60), at + 40).replace(/\s+/g, ' ');
  return `${msg}; near: ${JSON.stringify(near)}`;
}

// A placeholder instance of a JSON Schema, used as the "example of the desired
// JSON format" that JSON-mode providers ask for.
export function exampleFromSchema(schema) {
  if (!schema || typeof schema !== 'object') return null;
  if (Array.isArray(schema.enum)) return schema.enum[0];
  switch (schema.type) {
    case 'object': {
      const out = {};
      for (const [k, v] of Object.entries(schema.properties || {})) out[k] = exampleFromSchema(v);
      return out;
    }
    case 'array': return [exampleFromSchema(schema.items)];
    case 'string': return schema.description ? `<${schema.description}>` : '...';
    case 'integer': return 0;
    case 'number': return 0.0;
    case 'boolean': return false;
    default: return null;
  }
}

// Minimal JSON Schema check (type, required, additionalProperties: false,
// enum, items). Returns a list of human-readable problems; empty means OK.
export function checkSchema(value, schema, at = '$') {
  const problems = [];
  if (!schema || typeof schema !== 'object') return problems;
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
    problems.push(`${at}: must be one of ${schema.enum.map((e) => JSON.stringify(e)).join(', ')}`);
    return problems;
  }
  const t = schema.type;
  const typeOk = {
    object: () => value !== null && typeof value === 'object' && !Array.isArray(value),
    array: () => Array.isArray(value),
    string: () => typeof value === 'string',
    integer: () => Number.isInteger(value),
    number: () => typeof value === 'number' && Number.isFinite(value),
    boolean: () => typeof value === 'boolean',
  }[t];
  if (typeOk && !typeOk()) {
    problems.push(`${at}: expected ${t}, got ${Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value}`);
    return problems;
  }
  if (t === 'object') {
    for (const k of schema.required || []) if (!(k in value)) problems.push(`${at}.${k}: missing`);
    for (const [k, v] of Object.entries(value)) {
      const sub = schema.properties?.[k];
      if (sub) problems.push(...checkSchema(v, sub, `${at}.${k}`));
      else if (schema.additionalProperties === false) problems.push(`${at}.${k}: unexpected property`);
    }
  }
  if (t === 'array' && schema.items) {
    value.forEach((v, i) => problems.push(...checkSchema(v, schema.items, `${at}[${i}]`)));
  }
  return problems;
}
