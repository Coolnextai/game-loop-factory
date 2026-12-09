// Mechanical repairs of a model's answer before it is checked, so a slip that
// has exactly one right fix does not cost a whole new attempt. Each repair is
// reported, so the wish's history shows what the tool changed.
//   - rows of unequal length: pad with '#' to the longest row
//   - border not all walls: wrap the grid in one ring of '#'
//   - more than one S or E: keep the first, the rest become floor '.'
//   - params JSON nested as { params: {...} }: unwrap
//   - a default outside its schema range, or not on an integer: clamp / round
// What it does not touch: rules code, a missing S or E, unreachable tiles.
// Those go back to the model as problems.

function parse(s) {
  try { return { ok: true, value: JSON.parse(s) }; } catch { return { ok: false }; }
}

export function normalizeLevel(level) {
  const fixes = [];
  if (!level || !Array.isArray(level.grid) || !level.grid.length || level.grid.some((r) => typeof r !== 'string')) return { level, fixes };
  let grid = level.grid.slice();
  const w = Math.max(...grid.map((r) => r.length));
  const short = grid.filter((r) => r.length < w).length;
  if (short) {
    grid = grid.map((r) => r.padEnd(w, '#'));
    fixes.push(`level: padded ${short} short row(s) with '#' to ${w} columns`);
  }
  const h = grid.length;
  const border = grid[0] + grid[h - 1] + grid.map((r) => r[0] + r[w - 1]).join('');
  if (/[^#]/.test(border)) {
    grid = ['#'.repeat(w + 2), ...grid.map((r) => `#${r}#`), '#'.repeat(w + 2)];
    fixes.push('level: border was not all walls; wrapped the grid in a ring of \'#\'');
  }
  for (const g of ['S', 'E']) {
    let seen = false;
    let dropped = 0;
    grid = grid.map((r) => r.replace(new RegExp(g, 'g'), () => {
      if (!seen) { seen = true; return g; }
      dropped++;
      return '.';
    }));
    if (dropped) fixes.push(`level: kept the first '${g}', turned ${dropped} more into floor '.'`);
  }
  return { level: fixes.length ? { ...level, grid } : level, fixes };
}

export function normalizeParams(params, schema) {
  const fixes = [];
  const out = { ...params };
  for (const [k, spec] of Object.entries(schema?.params || {})) {
    let v = out[k];
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    const before = v;
    if (spec.type === 'int' || spec.type === undefined) v = Math.round(v);
    if (Number.isFinite(spec.min)) v = Math.max(spec.min, v);
    if (Number.isFinite(spec.max)) v = Math.min(spec.max, v);
    if (v !== before) {
      out[k] = v;
      fixes.push(`params: ${k} ${before} -> ${v} (range ${spec.min}..${spec.max})`);
    }
  }
  return { params: out, fixes };
}

/** @returns {{ answer: object, fixes: string[] }} a repaired copy of the answer */
export function normalizeAnswer(answer) {
  const fixes = [];
  const out = { ...answer };
  const level = parse(out.level_json);
  if (level.ok) {
    const r = normalizeLevel(level.value);
    if (r.fixes.length) { out.level_json = JSON.stringify(r.level, null, 2); fixes.push(...r.fixes); }
  }
  const schema = parse(out.params_schema_json);
  let schemaValue = schema.ok ? schema.value : null;
  if (schemaValue && !schemaValue.params) {
    schemaValue = { params: schemaValue };
    out.params_schema_json = JSON.stringify(schemaValue, null, 2);
    fixes.push('params schema: wrapped in { "params": ... }');
  }
  const params = parse(out.params_json);
  if (params.ok && params.value && typeof params.value === 'object') {
    let p = params.value;
    let changed = false;
    if (p.params && typeof p.params === 'object' && Object.keys(p).length === 1) {
      p = p.params;
      changed = true;
      fixes.push('params: unwrapped { "params": ... }');
    }
    if (schemaValue) {
      const r = normalizeParams(p, schemaValue);
      if (r.fixes.length) { p = r.params; changed = true; fixes.push(...r.fixes); }
    }
    if (changed) out.params_json = JSON.stringify(p, null, 2);
  }
  return { answer: out, fixes };
}
