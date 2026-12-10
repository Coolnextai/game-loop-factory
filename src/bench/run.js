// The bench, regenerated (docs/13 section 6): every case of the set is wished
// afresh with a real model, then changed with its sentences one after another,
// each case in its own wish home so no game sees another (a new wish is told
// the games already in its home and must differ from them). What the jobs did
// is in each wish's events.jsonl; run.json says which wish is which case and
// whether each change did what its sentence asked.
import fs from 'node:fs/promises';
import path from 'node:path';

/** The value at a dotted path ('straight.goal.distM') of a check summary, or undefined. */
export function at(obj, p) {
  return String(p).split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}

/**
 * Whether a check summary meets a change's condition.
 * accept: { path, op (>=, <=, >, <, ==, includes), value | "prev" }; prev: the summary of the version before.
 * -> { pass, got, want }
 */
export function judge(accept, check, prev) {
  const got = at(check, accept.path);
  const want = accept.value === 'prev' ? at(prev, accept.path) : accept.value;
  let pass = false;
  if (got !== undefined && want !== undefined) {
    switch (accept.op) {
      case '>=': pass = got >= want; break;
      case '<=': pass = got <= want; break;
      case '>': pass = got > want; break;
      case '<': pass = got < want; break;
      case '==': pass = got === want; break;
      case 'includes': pass = Array.isArray(got) && got.includes(want); break;
      default: throw new Error(`bench: unknown op ${accept.op}`);
    }
  }
  return { pass, got: got ?? null, want: want ?? null };
}

async function pool(items, n, fn) {
  let i = 0;
  const one = async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(n, items.length)) }, one));
}

/**
 * @param {object} o
 * @param {{ cases: object[], version?: number }} o.set
 * @param {string} o.home                  where the cases' wish homes and run.json go
 * @param {(home:string)=>Promise<object>|object} o.makeService   a wish service for one home (src/wish)
 * @param {number} [o.jobs=4]              cases at once
 * @param {string[]} [o.only]              case ids to run (default: all)
 * @param {object} [o.platform]            what made it (commit, engine, provider, model), kept in run.json
 * @param {(line:string)=>void} [o.log]
 */
export async function runBench({ set, home, makeService, jobs = 4, only, platform = {}, log = () => {} }) {
  const cases = set.cases.filter((c) => !only?.length || only.includes(c.id));
  if (!cases.length) throw new Error('bench: no case to run');
  await fs.mkdir(home, { recursive: true });
  const run = { format: 'glf-bench-run/1', set: set.version ?? null, startedAt: new Date().toISOString(), endedAt: null, platform, cases: [] };
  const file = path.join(home, 'run.json');
  let writing = Promise.resolve();
  const save = () => { writing = writing.then(() => fs.writeFile(file, JSON.stringify(run, null, 1))); return writing; };
  await save();

  await pool(cases, jobs, async (c) => {
    const row = { id: c.id, home: c.id, wish: null, steps: [] };
    run.cases.push(row);
    const svc = await makeService(path.join(home, c.id));
    try {
      const made = await svc.create(c.text);
      row.wish = made.id;
      let w = await svc.wait(made.id);
      const v1 = w.versions.find((v) => v.v === w.current);
      const first = { kind: 'create', text: c.text, ok: Boolean(v1), v: v1?.v ?? null, ...(v1 ? pick(v1) : {}) };
      row.steps.push(first);
      log(`${c.id}: ${first.ok ? `做成《${first.title}》` : '没做出来'}`);
      await save();
      for (const ch of c.then || []) {
        if (!w.current) { row.steps.push({ kind: 'revise', text: ch.text, ok: false, skipped: true }); continue; }
        const prev = w.versions.find((v) => v.v === w.current);
        await svc.revise(w.id, ch.text);
        w = await svc.wait(w.id);
        const cur = w.versions.find((v) => v.v === w.current);
        const ok = cur.v !== prev.v;
        const s = { kind: 'revise', text: ch.text, ok, v: ok ? cur.v : null, ...(ok ? pick(cur) : {}) };
        if (ch.accept) {
          s.accept = ok ? judge(ch.accept, cur.check, prev.check) : null;
          // a condition the version before already met says nothing about this change
          if (ch.accept.value !== 'prev') s.before = judge(ch.accept, prev.check, null);
        }
        row.steps.push(s);
        log(`${c.id}: 改"${ch.text.slice(0, 16)}…" ${ok ? (s.accept ? (s.accept.pass ? '改成了，验收过' : '改成了，验收没过') : '改成了') : '没改成'}`);
        await save();
      }
    } catch (e) {
      row.error = e.message;
      log(`${c.id}: ${e.message}`);
    }
    await save();
  });
  run.endedAt = new Date().toISOString();
  await save();
  return run;
}

function pick(ver) {
  return { title: ver.title, seconds: ver.seconds, cost: ver.cost, attempts: ver.attempts };
}
