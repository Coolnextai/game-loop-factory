// What the studio's canvas shows (plan SU.1, docs/18): for the sample level and every gameplay to try on its
// own (src/act/tries.js), the wish, the design skeleton and its checkup, the gameplay modules that are on, the
// data, where things come from, and the solver's play-through. Nothing here is typed in by hand: every number
// comes from running the same checks the tests and the chat run (design.js, sources.js, remake.js, unlock.js).
//   node scripts/studio-data.mjs [out.json] [--fast]    --fast: no solver (it takes about 20 s a game)
// scripts/platform-build.mjs writes it as studio/data.json in the site.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import R from '@dimforge/rapier3d-compat';
import { TRIES, tryMeta } from '../src/act/tries.js';
import { gameOf, levelsOf, apply, check } from '../src/act/remake.js';
import { solveGame } from '../src/act/unlock.js';
import { checkDesign, answerOf, CHECKS, GAPS, KINDS } from '../src/act/design.js';
import { classOf, sourcesOf, usedOf, neededOf, WAYS } from '../src/act/sources.js';
import { resolveLevel, solveDungeon } from '../src/act/dungeon.js';
import { buildLevel } from '../src/act/level.js';
import { startMeta } from '../src/act/world.js';
import { MODS } from '../src/act/mods/index.js';
import { FOES } from '../src/act/combat.js';

const ROOT = new URL('..', import.meta.url);
const read = (p) => JSON.parse(fs.readFileSync(new URL(p, ROOT), 'utf8'));
const load = async (n) => read(`src/act/levels/${n}.json`);
const has = (p) => fs.existsSync(new URL(p, ROOT));
const LOOP = { moment: '几秒', night: '一夜', long: '长线' };
// the design skeletons there are (src/act/design/<game>.json), by the levels of their acts
const DESIGNS = fs.readdirSync(new URL('src/act/design/', ROOT)).filter((f) => f.endsWith('.json')).map((f) => read(`src/act/design/${f}`));
const designOf = (level) => DESIGNS.find((d) => d.acts.some((a) => a.levels.includes(level))) || null;
const IMG = { harbor: 'harbor.jpg', gym: 'cards.jpg', 'rogue-1': 'rogue.jpg', base: 'fight.jpg' };
const BASE_WISH = '官方白模，不是一款游戏，是每个游戏都站在上面的动作基础：走、跑、冲刺、跳、蹲、攀爬、游泳潜水、滑行、钩索；轻重连击、翻滚、格挡弹开、锁定；机关、水、会说话的人物。一个游戏开哪些由它自己定。';

/** The skeleton as the canvas shows it: the three loops, the acts, the resources, the lines, the interlocks. */
function skeletonOf(d) {
  return {
    game: d.game, name: d.name, fantasy: d.fantasy, restored: !!d.source,
    loops: d.loops.map((l) => ({ id: l.id, short: LOOP[l.id], name: l.name, what: l.what, choices: l.choices || [] })),
    acts: d.acts.map((a) => ({ name: a.name, boss: a.boss, opens: a.opens })),
    resources: d.resources.map((x) => ({ name: x.name, kind: KINDS[x.kind] || x.kind })),
    growth: d.growth.map((g) => ({ name: g.name, hero: g.hero, foe: g.foe })),
    interlocks: d.interlocks.map((k) => k.what),
    pacing: d.pacing || [],
  };
}

/** The checkup (docs/24 §2.1): each part's four checks, what failed read as a gap in the base, the flows. */
function checkupOf(d, levels) {
  const r = checkDesign(d, { mods: MODS, levels });
  const issues = r.issues.map((x) => ({ name: x.name, fails: x.fails, gaps: x.gaps, note: x.note || '' }));
  const groups = Object.entries(GAPS).map(([id, [label, fix]]) => ({ id, label, fix, names: issues.filter((x) => x.gaps.includes(id)).map((x) => x.name) })).filter((g) => g.names.length);
  const parts = d.parts.map((p) => {
    const a = answerOf(d, p);
    const marks = { ...p.checks, answer: a.mark };
    return { id: p.id, kind: p.kind, name: p.name, loop: p.loop ? LOOP[p.loop] : null, choice: p.choice || '', cost: p.cost || '', answer: a.text, marks: Object.fromEntries(Object.entries(CHECKS).map(([k, n]) => [n, marks[k] || '待定'])), ok: Object.values(marks).every((m) => m === '好'), gaps: p.gaps || [] };
  });
  return { checks: Object.values(CHECKS), parts, pass: parts.filter((p) => p.ok).length, issues, groups, flows: r.flows.map((x) => `${x.name}：${x.what}`), foes: r.foes.map((x) => `${x.name}：${x.what}`), bad: r.bad };
}

/** Where every thing in the game comes from (SC.18), by class. */
function sourcesFor(d, levels) {
  const items = levels.flatMap((l) => l.spec.items || []);
  const uniq = [...new Map(items.map((i) => [i.id, i])).values()];
  const src = sourcesOf(levels); const used = usedOf(levels); const needed = neededOf(levels);
  const classes = (d?.items || []).map((c) => ({ name: c.name, ways: c.ways.map((w) => WAYS[w]?.name || w), luck: c.random !== false, items: [] }));
  const loose = [];
  for (const it of uniq) {
    const c = d ? classOf(d.items || [], it, { used: used.has(it.id), needed: needed.has(it.id) }) : null;
    const ways = [...new Set((src[it.id] || []).map((s) => WAYS[s.way]?.name || s.way))];
    const row = { name: it.name, ways, need: needed.has(it.id) };
    if (c) classes.find((x) => x.name === c.name).items.push(row); else loose.push(row);
  }
  return { n: uniq.length, homeless: uniq.filter((it) => !(src[it.id] || []).length).map((it) => it.name), classes, loose };
}

const foeName = (camp, t) => camp.foeKinds?.[t]?.name || FOES[t]?.name || t;

/** The game's content, counted from its levels (the camp and every level behind its gates). */
function dataOf(name, game) {
  const levels = levelsOf(name, game); const camp = game.camp;
  const pieces = Object.values(levels).flatMap((s) => s.pieces || []);
  const foes = [...new Set(pieces.filter((p) => p.kind === 'foe').map((p) => foeName(camp, p.type)))];
  const people = pieces.filter((p) => p.kind === 'person' && p.name).map((p) => p.name);
  const goods = new Set(pieces.flatMap((p) => (p.shop?.stock || []).map((s) => s.item)));
  return {
    levels: Object.entries(levels).map(([id, s]) => s.title || s.name || id),
    places: Object.values(camp.views || {}).map((v) => v.name).filter(Boolean),
    foes, people,
    bounties: (camp.quests || []).map((q) => q.name),
    chests: pieces.filter((p) => p.kind === 'chest').length,
    goods: goods.size,
    critters: Object.values(camp.foeKinds || {}).filter((k) => k.critter).map((k) => k.name),
  };
}

/** The modules on in the level as a try opens it (each phase it has), with where each hangs on the skeleton. */
async function modulesOf(raw, t, d) {
  const spec = await resolveLevel(raw, load);
  const on = new Set();
  for (const night of [false, true]) {
    const meta = t ? tryMeta(t, startMeta(spec)) : startMeta(spec);
    if (night) meta.stats.raid = 1;
    let level; try { level = buildLevel(spec, { meta, phase: night ? 'night' : null }); } catch { continue; }
    for (const m of MODS) if (m.uses(level)) on.add(m.id);
  }
  const part = (id) => d?.parts.find((p) => p.kind === 'mod' && p.id === id);
  return MODS.filter((m) => on.has(m.id)).map((m) => ({ id: m.id, name: m.name, main: t ? m.id === t.mod : false, loop: part(m.id)?.loop ? LOOP[part(m.id).loop] : null, choice: part(m.id)?.choice || '', added: !!t?.changes && m.id === t.mod }));
}

/** The solver's play-through of the whole game: finishable, how many steps, where it gets stuck. A dungeon
 *  (rooms and links) has its own solver; the test field has no end to reach, so nothing to prove there. */
function solveOf(name, game, added) {
  const t0 = Date.now();
  if (game.camp.rooms) {
    const r = solveDungeon(game.camp);
    return { done: !!r.ok, steps: r.plan?.length || 0, stuck: [...(r.problems || []), ...(r.softlocks?.length ? [`${r.softlocks.length} 处走进去就出不来`] : [])].slice(0, 3), first: [], last: [], problems: null, secs: +((Date.now() - t0) / 1000).toFixed(1), how: '地牢求解：房间 × 做过的事，找从起点到终点的路，每道锁都挡在路上' };
  }
  if (!game.camp.camp) return { none: '测试场没有终点，不用证明打得完：每一块地方单独试' };
  const levels = levelsOf(name, game);
  const label = (id) => levels[id]?.title || levels[id]?.name || id;
  const problems = added ? check(R, name, game, added) : null;
  const r = solveGame(R, levels, { start: name });
  const say = (s) => s.replace(/^(白天|夜里)在([\w-]+)：/, (_, ph, id) => `${ph}在${label(id)}：`);
  return { done: r.done && !r.stuck.length && !problems?.length, steps: r.steps.length, stuck: r.stuck.slice(0, 3).map(say), first: r.steps.slice(0, 4).map(say), last: r.steps.slice(-3).map(say), problems, secs: +((Date.now() - t0) / 1000).toFixed(1), how: '整局求解：白天黑夜、每张图、钱和东西、悬赏都算进去，一直走到做完所有悬赏' };
}

const git = (...a) => { try { return execFileSync('git', a, { cwd: new URL('.', ROOT), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };

/** Every project the studio opens: the sample level first, then every try. */
export async function studioData({ solve = true, only = null } = {}) {
  await R.init();
  const list = [
    { id: 'harbor', name: '海盗岛小镇', level: 'harbor', tag: '样板关', t: null },
    ...TRIES.map((t) => ({ id: t.id, name: t.name, level: t.level, tag: t.changes ? '一句话加的' : t.level === 'harbor' ? '海盗岛里的' : '单独的图', t })),
    // the base itself: not a game, what every game stands on (docs/18); the test field, a place for each ability
    { id: 'base', name: '动作底座', level: 'gym', tag: '底座', t: null, wish: BASE_WISH },
  ];
  const games = new Map(); const solved = new Map();
  const projects = [];
  for (const p of list.filter((x) => !only || only.includes(x.id))) {
    const { t } = p;
    const base = await (games.get(p.level) || games.set(p.level, gameOf(p.level, load)).get(p.level));
    let game = base; let added = null; let said = null;
    if (t?.changes) {
      const a = apply(p.level, base, t.changes);
      if (a.why) throw new Error(`${t.name}：${a.why}`);
      game = a.game; added = a.added; said = a.said;
    }
    const d = designOf(p.level);
    const levels = d ? d.acts.flatMap((a) => a.levels).map((id) => ({ id, spec: id === p.level ? game.camp : game.dungeons[id] || read(`src/act/levels/${id}.json`) })) : Object.entries(levelsOf(p.level, game)).map(([id, spec]) => ({ id, spec }));
    const key = t?.changes ? p.id : p.level;
    if (solve && !solved.has(key)) solved.set(key, solveOf(p.level, game, added));
    const views = Object.entries(game.camp.views || {}).map(([id, v]) => ({ id, name: v.name || id }));
    projects.push({
      id: p.id, name: p.name, tag: p.tag, level: p.level,
      game: t ? `${p.level}~${t.id}` : p.level,
      play: t ? `act/?level=${p.level}&try=${t.id}` : p.id === 'base' ? 'act/' : `act/?level=${p.level}`,
      img: [IMG[p.id], IMG[p.level]].filter((f) => f && has(`docs/img/act/${f}`)).map((f) => `img/${f}`)[0] || null,
      wish: p.wish || (t ? t.text : d?.fantasy || ''),
      said: t?.said || null,
      changes: said,
      skeleton: d ? skeletonOf(d) : null,
      checkup: d ? checkupOf(d, levels) : null,
      focus: d && t ? (checkupOf(d, levels).parts.find((x) => x.id === t.mod) || null) : null,
      modules: await modulesOf(game.camp, t, d),
      data: dataOf(p.level, game),
      sources: sourcesFor(d, levels),
      solve: solve ? solved.get(key) : null,
      views: t?.view ? [views.find((v) => v.id === t.view), ...views.filter((v) => v.id !== t.view)].filter(Boolean) : views,
      chat: game.camp.chat === 'model' ? 'model' : game.camp.chat === false ? null : 'words',
    });
  }
  const dirty = git('status', '--porcelain', '--', 'src/act', 'platform', 'scripts');
  return { commit: (git('rev-parse', '--short', 'HEAD') || 'unknown') + (dirty ? '+' : ''), projects };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const out = args.find((a) => !a.startsWith('--'));
  const only = args.find((a) => a.startsWith('--only='))?.slice(7).split(',') || null;
  const data = await studioData({ solve: !args.includes('--fast'), only });
  const text = JSON.stringify(data, null, 1);
  if (out) fs.writeFileSync(out, text); else console.log(text);
  const said = (s) => (!s ? '没求解' : s.none ? s.none : s.done ? `求解 ${s.steps} 步打得完（${s.secs} 秒）` : `求解卡住：${[...s.stuck, ...(s.problems || [])].join('；')}`);
  for (const p of data.projects) console.log(`${p.name}：${p.modules.length} 个玩法；${said(p.solve)}`);
}
