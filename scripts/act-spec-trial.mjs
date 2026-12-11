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
import { LIMITS, checkDungeon, solveDungeon, buildDungeon } from '../src/act/dungeon.js';
import { makeScene, run } from '../src/act/sim.js';
import { playPlan } from '../src/act/dungeonbot.js';

const args = process.argv.slice(2);
const out = args[0];
if (!out || out.startsWith('--')) { console.error('usage: node scripts/act-spec-trial.mjs <out dir> [--n 10] [--effort high]'); process.exit(2); }
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const N = Number(opt('n', 10)); const effort = opt('effort', 'high'); const FIXES = 2;
const replay = args.includes('--replay');
await fs.mkdir(out, { recursive: true });
await R.init();

const set = JSON.parse(await fs.readFile(new URL('../bench/set.json', import.meta.url), 'utf8'));
const example = JSON.parse(await fs.readFile(new URL('../src/act/levels/dungeon-1.json', import.meta.url), 'utf8'));
const L = LIMITS;

const SYSTEM = `你为一个白模动作冒险游戏设计一座小地牢。玩家说一句愿望，你把它变成一份地牢说明（JSON）。游戏只有白色方块，没有素材，所以愿望里的主题要靠房间名字、房间的排列、机关和敌人来表达。

## 地牢说明的格式

- 房间放在格子上，一格 12 米见方。room.at = [gx, gz] 是格子坐标（整数），room.size = [宽, 深]（格数，默认 [1, 1]），room.floor 是地面高度（米，默认 0）。房间不能重叠。
- room.items：{ "kind": "key", "id", "name" }（钥匙）、{ "kind": "switch", "id", "name" }（一根柱子，砍一下就开）、{ "kind": "checkpoint" }（存档点）。id 全局唯一。
- room.foes：敌人类型的列表：dummy（木桩，不还手）、brute（莽汉，慢而重）、skirmisher（游击，快，绕着打）、archer（射手，远处放箭）。每个房间最多 3 个。
- links：两个房间之间的连接。两个房间必须共用一面墙（格子相邻），墙上开一个 4 米宽的口。同一面墙（同一格的边）上只能有一条连接。via 是口上有什么：
  - open：什么都没有。两边地面一样高。
  - key：钥匙门，"key" 写钥匙的 id。一样高。钥匙必须在不经过这扇门就能走到的地方。
  - switch：开关门，"switch" 写开关的 id。一样高。
  - plate：压板门。a 房间里放一个箱子和一块压板，把箱子推上压板门就开。一样高。
  - breakable：一面要砍碎的墙。一样高。
  - gap：a 房间靠这个口的一侧有一道沟，"width" 米宽（1 到 ${L.gap}），要跑起来跳过去。一样高。
  - ledge：一道台，高差 0 到 ${L.climb} 米（不含 0）。往上能爬，往下能跳。
  - crateLedge：一道更高的台，高差大于 ${L.climb}、不超过 ${L.crateClimb} 米。低的房间里放一个箱子，推到台下垫脚才爬得上去。
  - drop：只能往下跳，高差大于 ${L.climb} 米。跳下去就回不来，注意别让玩家卡死。
- start、goal：起点和终点房间的 id。

## 要求

- 6 到 10 个房间。从起点出发每个房间都走得到，终点一定走得到，不能有走进去就再也到不了终点的情况。
- 至少用 4 种不同的 via，至少一把钥匙或一个开关，至少两个房间有敌人。
- 每一道锁（key、switch、plate、breakable、crateLedge）都必须挡在去终点的路上：不经过它就到不了终点。不要留能绕过锁的近路。
- 房间名字（中文，两三个字）和地牢名字要贴合愿望。
- expressed：愿望里的东西你用什么表达了（一条一句）。unexpressed：愿望里你想表达、但这个格式做不出来的东西（比如会动的地形、天气、昼夜、能交谈的人物、新的工具或能力），一条一句，写清缺什么。不要编造格式里没有的字段。

## 例子

${JSON.stringify(example)}`;

const ROOM = {
  type: 'object', required: ['id', 'name', 'at'],
  properties: {
    id: { type: 'string' }, name: { type: 'string' }, at: { type: 'array', items: { type: 'integer' } },
    size: { type: 'array', items: { type: 'integer' } }, floor: { type: 'number' },
    items: { type: 'array', items: { type: 'object', required: ['kind'], properties: { kind: { type: 'string' }, id: { type: 'string' }, name: { type: 'string' } } } },
    foes: { type: 'array', items: { type: 'string' } },
  },
};
const LINK = {
  type: 'object', required: ['a', 'b', 'via'],
  properties: { a: { type: 'string' }, b: { type: 'string' }, via: { type: 'string' }, key: { type: 'string' }, switch: { type: 'string' }, width: { type: 'number' } },
};
const SCHEMA = {
  type: 'object', required: ['dungeon', 'expressed', 'unexpressed'],
  properties: {
    dungeon: {
      type: 'object', required: ['id', 'name', 'start', 'goal', 'rooms', 'links'],
      properties: { id: { type: 'string' }, name: { type: 'string' }, start: { type: 'string' }, goal: { type: 'string' }, rooms: { type: 'array', items: ROOM }, links: { type: 'array', items: LINK } },
    },
    expressed: { type: 'array', items: { type: 'string' } },
    unexpressed: { type: 'array', items: { type: 'string' } },
  },
};

const ai = replay ? null : createDeepSeekProvider({ effort, maxTokens: 32000 });

/** Problems of a spec, as the checker and solver say them; and the plan. */
function judge(spec) {
  const c = checkDungeon(spec);
  if (c.problems.length) return { problems: c.problems, stage: 'check' };
  const s = solveDungeon(spec);
  if (!s.ok) return { problems: s.problems, stage: 'solve', plan: s.plan };
  const names = { key: 'key door', switch: 'switch door', plate: 'plate door', breakable: 'breakable wall', crateLedge: 'crate ledge' };
  if (s.bypassed.length) {
    return {
      problems: s.bypassed.map((b) => `link ${b.link + 1} (${b.a} - ${b.b}): the ${names[b.via]} can be bypassed: the goal is reached without going through it. Every lock must be on the way to the goal: move it, or close the other way`),
      stage: 'bypassed', plan: s.plan,
    };
  }
  try { buildDungeon(spec); } catch (e) { return { problems: [e.message], stage: 'build' }; }
  return { problems: [], stage: 'ok', plan: s.plan, states: s.states };
}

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
    const j = judge(last.answer.dungeon);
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
  let prompt = `愿望：${c.text}\n\n地牢的 id 用 "${c.id}"，钥匙、开关的 id 用 "${c.id}-" 开头。`;
  let last = null;
  for (let round = 0; round <= FIXES; round++) {
    const t0 = Date.now();
    let res;
    try { res = await ai.json({ system: SYSTEM, prompt, schema: SCHEMA }); } catch (e) {
      rec.rounds.push({ error: e.message, secs: (Date.now() - t0) / 1000, cost: e.usage?.cost || 0 });
      break;
    }
    const spec = res.data.dungeon;
    const j = judge(spec);
    rec.rounds.push({ secs: +((Date.now() - t0) / 1000).toFixed(1), cost: +res.usage.cost.toFixed(4), outTokens: res.usage.outputTokens, stage: j.stage, problems: j.problems, answer: res.data });
    last = { spec, j, data: res.data };
    if (!j.problems.length) break;
    prompt = `愿望：${c.text}\n\n你上次写的地牢说明：\n${JSON.stringify(res.data)}\n\n检查发现这些问题：\n${j.problems.map((p) => `- ${p}`).join('\n')}\n\n改好这些问题，其他地方尽量不动，整份重新给出（同样的 JSON 格式）。`;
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
