// JSON helpers for providers whose structured output is "valid JSON" but not
// schema-constrained (DeepSeek JSON mode, CLI agents): extract, describe the
// expected shape in the prompt, and check the result against the schema.

// Pull the first JSON object out of free text.
export function extractJson(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('no JSON object in model output');
  return JSON.parse(text.slice(start, end + 1));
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
