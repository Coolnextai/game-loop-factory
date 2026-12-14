// Rules as edits. After the checks find problems in a rules module, the model
// answers with the few edits that fix them instead of writing the whole module
// again; and a change to a game ("改一句") edits the current rules instead of
// rewriting them. A whole module (1000-2000 lines) takes three to six minutes
// to write; edits take a fraction of that. In the records of the first runs the
// rules retries were most of the time and money spent on answers that were
// thrown away (docs/13).
//
// An edit is { find, replace }: find is copied from the module; it must occur
// once. Copies that differ only in indentation or trailing spaces still apply.
// An answer may also give the whole module ("logic_js") when the old one cannot
// be fixed; that is also what recorded answers of earlier runs look like, so a
// replay of them still works.

const obj = { type: 'object' };

export const patchSchema = {
  type: 'object',
  required: ['edits'],
  properties: {
    edits: {
      type: 'array',
      items: {
        type: 'object',
        required: ['find', 'replace'],
        properties: {
          find: { type: 'string', description: 'two to ten whole lines copied exactly from the module, occurring once' },
          replace: { type: 'string', description: 'the new text for those lines: complete code' },
        },
      },
    },
    params: obj,
    params_schema: obj,
    logic_js: { type: 'string', description: 'only when the module cannot be fixed with edits: the whole new module (then no edits)' },
    notes: { type: 'string' },
  },
};

const reply = (where) => `## Reply with edits
This time do not write the whole module again. Reply with one JSON object: { "edits": [{ "find": "...", "replace": "..." }], "params"?: {...}, "params_schema"?: {...}, "notes": "what you changed and why" }.
- Each edit replaces one passage of the module ${where}. "find" is copied exactly from it: two to ten whole lines, enough to occur only once. "replace" is the new text for those lines: complete code, never "..." or "unchanged".
- Edits apply in order; a later edit may find text an earlier one wrote.
- To add a function or a self-test, find the line next to where it goes and replace it with that line plus the new code.
- Give "params" and "params_schema" ({ "params": { ... } }) only with the knobs you add or change; the others stay as they are.
- Only when the module cannot be changed with edits: give "logic_js", the whole new module, and an empty "edits".`;
export const PATCH_REPLY = reply('you are fixing or changing');

/** The system prompt of a fix: the rules system with its reply line replaced by the edit format. */
export function patchSystem(codeSystem) {
  const i = codeSystem.lastIndexOf('\nReply with one JSON object');
  return `${i >= 0 ? codeSystem.slice(0, i).trimEnd() : codeSystem}\n\n${PATCH_REPLY}`;
}

/**
 * The prompt of a fix: the family's rules prompt with the previous module shown as code, plus
 * its params. With `change` (the lines designChanges gives), the prompt of a change to a game:
 * the family's prompt shows the current rules, and the edits go to them.
 */
export function patchPrompt(codePrompt, args, { change = null } = {}) {
  if (change) {
    const cur = args.current;
    const base = codePrompt({ ...args, previous: null });
    const params = `## The current params (they stay unless your answer gives new ones)\n${JSON.stringify(cur.params || {}, null, 1)}`;
    const what = [
      '## What the change asks of the rules',
      'The design above is the new one; the current rules implement the one before it. What changed in the design:',
      ...(change.length ? change.map((l) => `- ${l}`) : ['- (no field of the design changed: the wish may need only numbers, wording or the world)']),
      'Change the current rules with edits so they do what the new design says. Keep everything else working, its self-tests included; add a self-test for what the change adds.',
    ].join('\n');
    return `${base}\n\n${params}\n\n${what}\n\n${reply('under "The current rules"')}`;
  }
  const prev = args.previous;
  const base = codePrompt({ ...args, previous: prev.logic_js });
  const params = `## The previous params (they stay unless your answer gives new ones)\n${JSON.stringify({ params_schema: prev.params_schema, params: prev.params }, null, 1)}`;
  return `${base}\n\n${params}\n\n${reply('under "Your previous answer"')}`;
}

const short = (v, n = 300) => { const t = JSON.stringify(v); return t.length > n ? `${t.slice(0, n)}…` : t; };
const byId = (x) => Array.isArray(x) && x.length > 0 && x.every((e) => e && typeof e === 'object' && typeof e.id === 'string');

/**
 * What changed from the current design to the new one, one line per field: in lists of things
 * with ids, which were added, removed or changed (with what they were before); else the value
 * before. The new values are in the new design itself.
 */
export function designChanges(before = {}, after = {}) {
  const lines = [];
  for (const k of new Set([...Object.keys(before || {}), ...Object.keys(after || {})])) {
    const a = before?.[k]; const b = after?.[k];
    if (JSON.stringify(a) === JSON.stringify(b)) continue;
    if (a === undefined) { lines.push(`${k}: new`); continue; }
    if (b === undefined) { lines.push(`${k}: removed (it was ${short(a)})`); continue; }
    if (byId(a) && byId(b)) {
      const A = new Map(a.map((e) => [e.id, e])); const B = new Map(b.map((e) => [e.id, e]));
      const parts = [];
      const added = [...B.keys()].filter((id) => !A.has(id));
      const removed = [...A.keys()].filter((id) => !B.has(id));
      if (added.length) parts.push(`added ${added.join(', ')}`);
      if (removed.length) parts.push(`removed ${removed.join(', ')}`);
      for (const id of B.keys()) if (A.has(id) && JSON.stringify(A.get(id)) !== JSON.stringify(B.get(id))) parts.push(`changed ${id} (it was ${short(A.get(id), 400)})`);
      lines.push(`${k}: ${parts.join('; ')}`);
    } else lines.push(`${k}: changed (it was ${short(a)})`);
  }
  return lines.slice(0, 40);
}

const trimLines = (s) => {
  const lines = s.split('\n').map((l) => l.trim());
  while (lines.length && !lines[0]) lines.shift();
  while (lines.length && !lines.at(-1)) lines.pop();
  return lines;
};

/** Where `find` is in `code`: { start, end } or { error }. Exact first, then line by line ignoring indentation. */
export function locate(code, find) {
  if (!find || !find.trim()) return { error: 'the text to find is empty' };
  const at = code.indexOf(find);
  if (at >= 0) {
    const again = code.indexOf(find, at + 1);
    if (again >= 0) return { error: `the text to find occurs ${code.split(find).length - 1} times; include more lines so it occurs once` };
    return { start: at, end: at + find.length };
  }
  const want = trimLines(find);
  const lines = code.split('\n');
  const offs = [];
  let o = 0;
  for (const l of lines) { offs.push(o); o += l.length + 1; }
  const hits = [];
  for (let k = 0; k + want.length <= lines.length; k++) {
    let ok = true;
    for (let m = 0; m < want.length && ok; m++) ok = lines[k + m].trim() === want[m];
    if (ok) hits.push(k);
  }
  if (hits.length === 1) {
    const k = hits[0]; const last = k + want.length - 1;
    return { start: offs[k], end: offs[last] + lines[last].length };
  }
  if (hits.length > 1) return { error: `the text to find occurs ${hits.length} times; include more lines so it occurs once` };
  return { error: 'the text to find is not in the module: copy whole lines exactly from it' };
}

/** Applies edits in order. Returns { code, errors }; with any error the code is the original. */
export function applyEdits(code, edits) {
  let out = code;
  const errors = [];
  (edits || []).forEach((e, i) => {
    if (errors.length) return;
    const find = typeof e?.find === 'string' ? e.find : '';
    const where = locate(out, find);
    if (where.error) { errors.push(`edit ${i + 1} (${JSON.stringify(find.trim().split('\n')[0].slice(0, 60))}): ${where.error}`); return; }
    out = out.slice(0, where.start) + String(e.replace ?? '') + out.slice(where.end);
  });
  return errors.length ? { code, errors } : { code: out, errors };
}

/**
 * The rules answer a fix gives: the previous one with the edits applied and the params merged,
 * or the whole new module when the answer gives one. Returns { value, errors, whole }.
 */
export function patchedAnswer(previous, data) {
  const pick = (k) => (data?.[k] && typeof data[k] === 'object' ? data[k] : null);
  const notes = typeof data?.notes === 'string' ? data.notes : previous.notes || '';
  if (typeof data?.logic_js === 'string' && data.logic_js.trim() && !(data.edits || []).length) {
    return { whole: true, errors: [], value: { logic_js: data.logic_js, params: pick('params') || previous.params, params_schema: pick('params_schema') || previous.params_schema, notes } };
  }
  const edits = Array.isArray(data?.edits) ? data.edits : [];
  if (!edits.length) return { whole: false, errors: ['the answer has no edits'], value: previous };
  const { code, errors } = applyEdits(previous.logic_js, edits);
  if (errors.length) return { whole: false, errors, value: previous };
  const schema = pick('params_schema');
  return {
    whole: false, errors,
    value: {
      logic_js: code,
      params: { ...(previous.params || {}), ...(pick('params') || {}) },
      params_schema: schema ? { ...(previous.params_schema || {}), ...schema, params: { ...(previous.params_schema?.params || {}), ...(schema.params || {}) } } : previous.params_schema,
      notes,
    },
  };
}
