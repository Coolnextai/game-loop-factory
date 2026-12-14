// What a change must move, and whether it did. A change to a game ("改一句")
// says, in the design stage, which measured numbers of the game the sentence
// asks to move ("the hero climbs higher": movement.climb > the current one);
// after the checks measure the new version, the job judges them against the
// current version's numbers. The bench judges its own sentences the same way.

/** The value at a dotted path ('straight.goal.distM') of a check summary, or undefined. */
export function at(obj, p) {
  return String(p).split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

export const OPS = ['>=', '<=', '>', '<', '==', 'includes'];

/**
 * Whether a check summary meets a condition.
 * cond: { path, op (>=, <=, >, <, ==, includes), value | "prev" }; prev: the summary of the version before.
 * -> { pass, got, want } (got or want null: not measured, cannot be judged)
 */
export function judge(cond, check, prev) {
  const got = at(check, cond.path);
  const want = cond.value === 'prev' ? at(prev, cond.path) : cond.value;
  let pass = false;
  if (got !== undefined && want !== undefined) {
    switch (cond.op) {
      case '>=': pass = got >= want; break;
      case '<=': pass = got <= want; break;
      case '>': pass = got > want; break;
      case '<': pass = got < want; break;
      case '==': pass = got === want; break;
      case 'includes': pass = Array.isArray(got) && got.includes(want); break;
      default: throw new Error(`expect: unknown op ${cond.op}`);
    }
  }
  return { pass, got: got ?? null, want: want ?? null };
}

/**
 * The expectations of a change as the design gave them, kept to the measures a family offers
 * (menu: { path: what it measures }). Returns { expect, fixes }.
 */
export function normalizeExpect(raw, menu) {
  const fixes = [];
  const expect = [];
  for (const e of Array.isArray(raw) ? raw : []) {
    if (!e || typeof e !== 'object') continue;
    const path = String(e.path || '').trim();
    if (!(path in menu)) { fixes.push(`revise.expect: "${path}" is not a measure; dropped`); continue; }
    const op = String(e.op || '').trim();
    if (!OPS.includes(op)) { fixes.push(`revise.expect ${path}: op "${op}" unknown; dropped`); continue; }
    let value = e.value;
    if (typeof value === 'string' && value !== 'prev' && value.trim() !== '' && Number.isFinite(Number(value))) value = Number(value);
    if (value === 'true' || value === 'false') value = value === 'true';
    if (value === undefined || value === null || typeof value === 'object') { fixes.push(`revise.expect ${path}: no value; dropped`); continue; }
    expect.push({ path, op, value, says: typeof e.says === 'string' ? e.says.slice(0, 120) : '' });
  }
  return { expect: expect.slice(0, 3), fixes };
}

/**
 * "More than" a number the current version already beats means more than now: a design can say
 * climb 5 while its rules deliver 11.5, and "> 5" then passes a change that climbs lower than
 * before. So a > (or <) against a number the current version is already past is judged against
 * the current version ("prev"). >= and <= are bounds the wish names ("至少四百米") and stay.
 */
export function againstNow(expect, prev) {
  return expect.map((e) => {
    const now = prev ? at(prev, e.path) : undefined;
    if (typeof e.value !== 'number' || typeof now !== 'number') return e;
    if ((e.op === '>' && e.value < now) || (e.op === '<' && e.value > now)) return { ...e, value: 'prev', asked: e.value };
    return e;
  });
}

const show = (v) => (Array.isArray(v) ? `[${v.join(', ')}]` : typeof v === 'number' ? String(Math.round(v * 100) / 100) : JSON.stringify(v));

/** One line per expectation a new version does not meet; [] when all are met or cannot be judged. */
export function unmetExpectations(expect, check, prev) {
  const out = [];
  for (const e of expect || []) {
    const r = judge(e, check, prev);
    if (r.got === null || r.want === null || r.pass) continue;
    out.push({ ...e, got: r.got, want: r.want, line: `the change did not take${e.says ? ` (${e.says})` : ''}: ${e.path} is ${show(r.got)}; it must be ${e.op} ${show(r.want)}${e.value === 'prev' ? ' (the current version\'s)' : ''}` });
  }
  return out;
}
