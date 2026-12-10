// The bench, regenerated (docs/13 section 6): every case of the set is wished
// afresh with a real model, then changed with its sentences one after another,
// each case in its own wish home so no game sees another (a new wish is told
// the games already in its home and must differ from them). What the jobs did
// is in each wish's events.jsonl; run.json says which wish is which case and
// whether each change did what its sentence asked.
import fs from 'node:fs/promises';
import path from 'node:path';
import { at, judge } from '../core/expect.js';

// the same judge as a change's own expectations (src/core/expect.js)
export { at, judge };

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
 * @param {boolean} [o.resume]           keep the cases an earlier run in this home finished; run
 *                                         the rest, setting a cut-off case's folder aside in .partial
 * @param {(line:string)=>void} [o.log]
 */
export async function runBench({ set, home, makeService, jobs = 4, only, resume = false, platform = {}, log = () => {} }) {
  let cases = set.cases.filter((c) => !only?.length || only.includes(c.id));
  if (!cases.length) throw new Error('bench: no case to run');
  await fs.mkdir(home, { recursive: true });
  const file = path.join(home, 'run.json');
  let run = { format: 'glf-bench-run/1', set: set.version ?? null, startedAt: new Date().toISOString(), endedAt: null, platform, cases: [] };
  if (resume) {
    const prev = await fs.readFile(file, 'utf8').then(JSON.parse).catch(() => null);
    if (prev) {
      const kept = prev.cases.filter((row) => finished(row, set.cases.find((c) => c.id === row.id)));
      run = { ...prev, endedAt: null, cases: kept, resumed: [...(prev.resumed || []), { at: run.startedAt, platform }] };
      if (prev.platform?.commit && platform.commit && prev.platform.commit !== platform.commit) log(`接着跑：上次的平台是 ${prev.platform.commit}，这次是 ${platform.commit}`);
      const done = new Set(kept.map((r) => r.id));
      cases = cases.filter((c) => !done.has(c.id));
      log(`接着跑：${done.size} 个愿望上次已跑完，还剩 ${cases.length} 个`);
    }
    // a case cut off half way starts again; what it did so far is kept aside, out of the stats
    for (const c of cases) {
      const dir = path.join(home, c.id);
      if (await fs.stat(dir).catch(() => null)) {
        await fs.mkdir(path.join(home, '.partial'), { recursive: true });
        await fs.rename(dir, path.join(home, '.partial', `${c.id}-${Date.now()}`));
      }
    }
  }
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

// a case is done when its first wish failed (its changes are skipped) or every change was tried
function finished(row, kase) {
  if (!row || !kase || row.error || !row.steps.length) return false;
  if (row.steps[0].ok === false) return true;
  return row.steps.length >= 1 + (kase.then || []).length;
}

function pick(ver) {
  return { title: ver.title, seconds: ver.seconds, cost: ver.cost, attempts: ver.attempts };
}
