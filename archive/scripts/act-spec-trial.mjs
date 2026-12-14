// D0, the spec-format trial (docs/14 section 16, docs/15 row D): DeepSeek
// writes a dungeon spec (src/act/dungeon.js) for each of the first N bench
// wishes; each spec is checked and solved, the problems are sent back for up
// to two fixes, and a spec that passes is built and played by the headless
// player along the solver's plan. Measures: can the format say what the wish
// asks (what the model says it could not express), how long a spec takes, how
// many pass at once and after fixes, and whether the passing ones play through.
//
//   DEEPSEEK_API_KEY=... NODE_USE_ENV_PROXY=1 node scripts/act-spec-trial.mjs <out dir> [--n 10] [--effort high]
//   node scripts/act-spec-trial.mjs <out dir> --replay     (no model: the saved specs judged and played again)
//
// Writes <out>/<case>.json (each round's answer, problems, timing, cost) and <out>/summary.json.
import fs from 'node:fs/promises';
import path from 'node:path';
import R from '@dimforge/rapier3d-compat';
import { createDeepSeekProvider } from '../src/providers/deepseek.js';
import { buildDungeon } from '../../src/act/dungeon.js';
import { specSystem, SPEC_SCHEMA, firstPrompt, fixPrompt, judgeSpec } from '../../src/act/specgen.js';
import { makeScene, run } from '../../src/act/sim.js';
import { playPlan } from '../../src/act/dungeonbot.js';

const args = process.argv.slice(2);
const out = args[0];
if (!out || out.startsWith('--')) { console.error('usage: node scripts/act-spec-trial.mjs <out dir> [--n 10] [--effort high]'); process.exit(2); }
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const N = Number(opt('n', 10)); const effort = opt('effort', 'high'); const FIXES = 2;
const replay = args.includes('--replay');
await fs.mkdir(out, { recursive: true });
await R.init();

const set = JSON.parse(await fs.readFile(new URL('../bench/set.json', import.meta.url), 'utf8'));
const example = await Promise.all(['dungeon-1', 'rogue-1'].map(async (n) => JSON.parse(await fs.readFile(new URL(`../../src/act/levels/${n}.json`, import.meta.url), 'utf8'))));

const SYSTEM = specSystem(example);

const ai = replay ? null : createDeepSeekProvider({ effort, maxTokens: 32000 });

/** The solver's plan played by the headless player in the built dungeon (foes left out). */
function play(spec, plan) {
  const { level, geo } = buildDungeon(spec, { foes: false });
  const sc = makeScene(R, level, { combat: true });
  run(sc, 0.5);
  const r = playPlan(sc, geo, plan);
  return { ok: r.ok, time: +r.time.toFixed(1), failed: r.steps.filter((s) => !s.ok).map((s) => `${s.do} ${s.id ?? s.link}${s.from ? ` ${s.from}->${s.to}` : ''}`) };
}

/** A case recorded before, its last answer judged and played again with the code as it is now. */
async function again(c) {
  const rec = JSON.parse(await fs.readFile(path.join(out, `${c.id}.json`), 'utf8'));
  const last = rec.rounds.filter((r) => r.answer).at(-1);
  delete rec.play; delete rec.plan; delete rec.states;
  if (last) {
    const j = judgeSpec(last.answer.dungeon);
    rec.ok = j.stage === 'ok';
    if (rec.ok) { rec.plan = j.plan.length; rec.states = j.states; rec.play = play(last.answer.dungeon, j.plan); } else rec.notOk = j.problems;
  }
  await fs.writeFile(path.join(out, `${c.id}.json`), JSON.stringify(rec, null, 1));
  console.log(`${c.id}: ${rec.ok ? 'ok' : 'NOT OK'}${rec.play ? `, played: ${rec.play.ok ? `goal in ${rec.play.time} s` : `failed ${rec.play.failed.join(', ')}`}` : ''}`);
  return rec;
}

async function one(c) {
  if (replay) return again(c);
  const rec = { id: c.id, wish: c.text, rounds: [] };
  let prompt = firstPrompt(c.text, c.id);
  let last = null;
  for (let round = 0; round <= FIXES; round++) {
    const t0 = Date.now();
    let res;
    try { res = await ai.json({ system: SYSTEM, prompt, schema: SPEC_SCHEMA }); } catch (e) {
      rec.rounds.push({ error: e.message, secs: (Date.now() - t0) / 1000, cost: e.usage?.cost || 0 });
      break;
    }
    const spec = res.data.dungeon;
    const j = judgeSpec(spec);
    rec.rounds.push({ secs: +((Date.now() - t0) / 1000).toFixed(1), cost: +res.usage.cost.toFixed(4), outTokens: res.usage.outputTokens, stage: j.stage, problems: j.problems, answer: res.data });
    last = { spec, j, data: res.data };
    if (!j.problems.length) break;
    prompt = fixPrompt(c.text, res.data, j.problems);
  }
  rec.okFirst = rec.rounds[0]?.stage === 'ok';
  rec.ok = last?.j.stage === 'ok';
  rec.secs = +rec.rounds.reduce((a, r) => a + (r.secs || 0), 0).toFixed(1);
  rec.cost = +rec.rounds.reduce((a, r) => a + (r.cost || 0), 0).toFixed(4);
  if (last) {
    const sp = last.spec;
    rec.rooms = sp.rooms?.length; rec.links = sp.links?.length;
    rec.vias = [...new Set((sp.links || []).map((l) => l.via))];
    rec.expressed = last.data.expressed; rec.unexpressed = last.data.unexpressed;
    if (rec.ok) { rec.plan = last.j.plan.length; rec.states = last.j.states; rec.play = play(sp, last.j.plan); }
  }
  await fs.writeFile(path.join(out, `${c.id}.json`), JSON.stringify(rec, null, 1));
  console.log(`${c.id}: ${rec.ok ? 'ok' : 'NOT OK'} after ${rec.rounds.length} round(s), ${rec.secs} s, ¥${rec.cost}${rec.play ? `, played: ${rec.play.ok ? 'goal' : `failed ${rec.play.failed.join(', ')}`}` : ''}`);
  return rec;
}

const cases = set.cases.slice(0, N);
const recs = [];
for (let i = 0; i < cases.length; i += 5) recs.push(...await Promise.all(cases.slice(i, i + 5).map(one)));
const sum = {
  n: recs.length, effort,
  okFirst: recs.filter((r) => r.okFirst).length,
  ok: recs.filter((r) => r.ok).length,
  played: recs.filter((r) => r.play?.ok).length,
  secsFirst: recs.map((r) => r.rounds[0]?.secs || 0),
  secs: recs.map((r) => r.secs), cost: +recs.reduce((a, r) => a + r.cost, 0).toFixed(3),
  problems: recs.flatMap((r) => r.rounds.flatMap((x) => x.problems || [])),
  unexpressed: Object.fromEntries(recs.map((r) => [r.id, r.unexpressed || []])),
};
await fs.writeFile(path.join(out, 'summary.json'), JSON.stringify(sum, null, 1));
console.log(`\n${sum.ok}/${sum.n} pass (${sum.okFirst} at once), ${sum.played} played to the goal, ¥${sum.cost}`);
