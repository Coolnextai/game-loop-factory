// One project on the studio's canvas (plan SU.1, SU.2): what the canvas shows for one game, worked out from
// the game itself by the same checks the tests and the chat run (design.js, sources.js, MODS, remake.js,
// unlock.js). Shared by the build (scripts/studio-data.mjs, in node) and the studio's worker (remake.worker.js,
// in the browser, after a sentence in the chat changed the game). No files, no fetch: the caller loads.
import { readGraph } from '../../src/act/region-graph.js';
import { GRAPH_VERSION } from '../../src/act/graph-brief.js';
import { levelsOf, apply, check, hintsOf } from '../../src/act/remake.js';
import { tryMeta } from '../../src/act/tries.js';
import { solveGame } from '../../src/act/unlock.js';
import { checkDesign, answerOf, modsUsed, partsWith, CHECKS, GAPS, KINDS } from '../../src/act/design.js';
import { classOf, sourcesOf, usedOf, neededOf, askedOf, WAYS } from '../../src/act/sources.js';
import { resolveLevel, solveDungeon } from '../../src/act/dungeon.js';
import { buildLevel } from '../../src/act/level.js';
import { campaignNights } from '../../src/act/campaign.js';
import { playsOf, requestedExperiences } from '../../src/act/plays.js';
import { reviewExperience } from '../../src/act/experience.js';
import { canStart } from './ideas.js';
import { startMeta } from '../../src/act/world.js';
import { MODS } from '../../src/act/mods/index.js';
import { FOES } from '../../src/act/combat.js';
import { playOf } from './entries.js';
import { configOf } from '../../src/act/config.js';
import { partsOf, playSwitches, withParts, STAGES } from '../../src/act/parts.js';
import { playOffers } from '../../src/act/add-play.js';
import { TRIES } from '../../src/act/tries.js';

// A work can also be imported from a file. Invalid optional metadata must
// not prevent opening an otherwise playable saved game.
function editableRegions(plan) {
  if (plan?.version !== GRAPH_VERSION || !Array.isArray(plan.request?.graph?.zones)) return {};
  if (plan.locked != null && !Array.isArray(plan.locked)) return {};
  try {
    readGraph(plan.request);
    return {regions:plan};
  } catch {
    return {};
  }
}

export const LOOP = { moment: '几秒', run: '一局', long: '长线' };

/** The skeleton as the canvas shows it: the three loops, the acts, the resources, the lines, the interlocks. */
export function skeletonOf(d) {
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
export function checkupOf(d, levels) {
  const r = checkDesign(d, { mods: MODS, levels, used: levels ? modsUsed(levels, MODS) : null });
  const issues = r.issues.map((x) => ({ name: x.name, fails: x.fails, gaps: x.gaps, note: x.note || '' }));
  const groups = Object.entries(GAPS).map(([id, [label, fix]]) => ({ id, label, fix, names: issues.filter((x) => x.gaps.includes(id)).map((x) => x.name) })).filter((g) => g.names.length);
  // r.parts: the skeleton's parts, and one read from its declaration for each module it uses and does not name (SC.14)
  const parts = r.parts.map((p) => {
    const a = answerOf(d, p);
    const marks = { ...p.checks, answer: a.mark };
    return { id: p.id, kind: p.kind, name: p.name, loop: p.loop ? LOOP[p.loop] : null, choice: p.choice || '', cost: p.cost || '', answer: a.text, marks: Object.fromEntries(Object.entries(CHECKS).map(([k, n]) => [n, marks[k] || '待定'])), ok: Object.values(marks).every((m) => m === '好'), gaps: p.gaps || [], auto: !!p.auto, lacks: p.lacks || [] };
  });
  const content = r.content.map((c) => `${c.name}（${LOOP[c.loop] || '不在循环里'}那层的内容，${c.level}）：${c.why}`);
  return { checks: Object.values(CHECKS), parts, pass: parts.filter((p) => p.ok).length, issues, groups, flows: r.flows.map((x) => `${x.name}：${x.what}`), foes: r.foes.map((x) => `${x.name}：${x.what}`), content, bad: r.bad };
}

/** Where every thing in the game comes from (SC.18), by class. */
export function sourcesFor(d, levels) {
  const items = levels.flatMap((l) => l.spec.items || []);
  const uniq = [...new Map(items.map((i) => [i.id, i])).values()];
  const src = sourcesOf(levels); const used = usedOf(levels); const needed = neededOf(levels); const asked = askedOf(levels);
  const classes = (d?.items || []).map((c) => ({ name: c.name, ways: c.ways.map((w) => WAYS[w]?.name || w), luck: c.random !== false, items: [] }));
  const loose = [];
  for (const it of uniq) {
    const c = d ? classOf(d.items || [], it, { used: used.has(it.id), needed: needed.has(it.id), asked: asked.has(it.id) }) : null;
    const ways = [...new Set((src[it.id] || []).map((s) => WAYS[s.way]?.name || s.way))];
    const row = { name: it.name, ways, need: needed.has(it.id) };
    if (c) classes.find((x) => x.name === c.name).items.push(row); else loose.push(row);
  }
  return { n: uniq.length, homeless: uniq.filter((it) => !(src[it.id] || []).length).map((it) => it.name), classes, loose };
}

const foeName = (camp, t) => camp.foeKinds?.[t]?.name || FOES[t]?.name || t;

/** The game's content, counted from its levels (the camp and every level behind its gates). */
export function dataOf(name, game) {
  const levels = levelsOf(name, game); const camp = game.camp;
  const pieces = Object.values(levels).flatMap((s) => s.pieces || []);
  const foes = [...new Set(Object.values(levels).flatMap((s) => [
    ...(s.pieces || []).filter((p) => p.kind === 'foe').map((p) => p.type),
    ...(s.waves?.table || []).flatMap((w) => [...w.kinds, w.boss].filter(Boolean)),
  ].map((k) => s.foeKinds?.[k]?.name || foeName(camp, k))))];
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
export async function modulesOf(raw, t, d, load) {
  const spec = await resolveLevel(raw, load);
  const on = new Set();
  for (const night of [false, true]) {
    const meta = t ? tryMeta(t, startMeta(spec)) : startMeta(spec);
    if (night) meta.stats.raid = 1;
    let level; try { level = buildLevel(withParts(spec), { meta, phase: night ? 'night' : null }); } catch { continue; }
    for (const m of MODS) if (m.uses(level)) on.add(m.id);
  }
  const parts = d ? partsWith(d, MODS) : [];
  const part = (id) => parts.find((p) => p.kind === 'mod' && p.id === id);
  // name: what this game calls it (its skeleton's part), module: the base's module
  return MODS.filter((m) => on.has(m.id)).map((m) => ({ id: m.id, name: part(m.id)?.name || m.name, module: m.name, main: t ? m.id === t.mod : false, loop: part(m.id)?.loop ? LOOP[part(m.id).loop] : null, choice: part(m.id)?.choice || '', added: !!t?.changes && m.id === t.mod }));
}

/** The solver's play-through of the whole game: finishable, how many steps, where it gets stuck. A dungeon
 *  (rooms and links) has its own solver; the test field has no end to reach, so nothing to prove there. */
export function solveOf(R, name, game, { added = null, run = null } = {}) {
  const t0 = Date.now();
  if (game.camp.rooms) {
    const r = solveDungeon(game.camp);
    return { done: !!r.ok, steps: r.plan?.length || 0, stuck: [...(r.problems || []), ...(r.softlocks?.length ? [`${r.softlocks.length} 处走进去就出不来`] : [])].slice(0, 3), first: [], last: [], problems: null, secs: +((Date.now() - t0) / 1000).toFixed(1), how: '地牢求解：房间 × 做过的事，找从起点到终点的路，每道锁都挡在路上' };
  }
  if (!game.camp.camp) return { none: '测试场没有终点，不用证明打得完：每一块地方单独试' };
  const levels = levelsOf(name, game);
  const label = (id) => levels[id]?.title || levels[id]?.name || id;
  // a run the chat's check already made is used as it is (remake.js seen.solved); else the check makes one
  const seen = { solved: run };
  const problems = added && !run ? check(R, name, game, added, seen) : null;
  const r = seen.solved || solveGame(R, levels, { start: name });
  const say = (s) => s.replace(/^(白天|夜里)在([\w-]+)：/, (_, ph, id) => `${ph}在${label(id)}：`);
  return { done: r.done && !r.stuck.length && !problems?.length, steps: r.steps.length, stuck: r.stuck.slice(0, 3).map(say), first: r.steps.slice(0, 4).map(say), last: r.steps.slice(-3).map(say), problems, secs: +((Date.now() - t0) / 1000).toFixed(1), how: '整局求解：白天黑夜、每张图、钱和东西、悬赏都算进去，一直走到做完所有悬赏' };
}

/** The design skeleton whose acts hold this level, or null. */
export const designOf = (designs, level) => designs.find((d) => d.acts.some((a) => a.levels.includes(level))) || null;

/** The game a project opens: the level's game, with a try's changes (the sentence that added it) made. */
export function triedGame(entry, base) {
  if (!entry.t?.changes) return { game: base, added: null, said: null };
  const a = apply(entry.level, base, entry.t.changes);
  if (a.why) throw new Error(`${entry.t.name}：${a.why}`);
  return { game: a.game, added: a.added, said: a.said };
}

/**
 * What the canvas shows for one project, its game as given (as the build has it, or as the chat changed it).
 * entry: { id, name, level, tag, t, wish? }; extra: whatever the caller knows that the game does not say
 * (play, img). solve: false (not run), true (run here), or { run } (a solver run already made, remake.js).
 */
export async function projectOf(entry, game, { R, designs, load, added = null, said = null, solve = true, extra = {}, edits, experience }) {
  const { t } = entry;
  const d = designOf(designs, entry.level);
  const levels = d
    ? await Promise.all(d.acts.flatMap((a) => a.levels).map(async (id) => ({ id, spec: id === entry.level ? game.camp : game.dungeons[id] || await load(id) })))
    : Object.entries(levelsOf(entry.level, game)).map(([id, spec]) => ({ id, spec }));
  const views = Object.entries(game.camp.views || {}).map(([id, v]) => ({ id, name: v.name || id }));
  const checkup = d ? checkupOf(d, levels) : null;
  const active = withParts(game.camp);
  return {
    id: entry.id, name: entry.name, kind: entry.kind, tag: entry.tag, level: entry.level,
    game: t ? `${entry.level}~${t.id}` : entry.level,
    play: playOf(entry),
    ...(entry.kind === 'game' && canStart(game.camp) ? { starter: true } : {}),
    ...editableRegions(game.camp.worldPlan),
    playNames: active.creation ? [active.title] : active.invention ? [active.invention.title] : playsOf(active).map((p) => p.name),
    playSwitches: playSwitches(game.camp),
    playOffers: playOffers(Object.values(levelsOf(entry.level, game))),
    experience: experience || reviewExperience(active, {}, { expected: requestedExperiences(edits).map((e) => e.id) }),
    ...(active.plays?.includes('td') ? { nights: campaignNights(entry.level, game) } : {}),
    img: null,
    wish: entry.wish || (t ? t.text : d?.fantasy || ''),
    said: t?.said || null,
    changes: said,
    skeleton: d ? skeletonOf(d) : null,
    checkup,
    focus: d && t ? (checkup.parts.find((x) => x.id === t.mod) || null) : null,
    modules: await modulesOf(game.camp, t, d, load),
    data: dataOf(entry.level, game),
    // what of it can be set, from its components' own declarations (config.js, SU.12): each one, how many entries
    // the parts it is made of (parts.js, SU.18), named as this game's skeleton names them; where each is tried on its own
    parts: partsOf(entry.level, game.camp.rooms ? { ...game, camp: await resolveLevel(game.camp, load) } : game, { names: Object.fromEntries((d?.parts || []).map((x) => [x.id, x.name])) }).map((r) => ({ ...r, stageAbout: r.stage ? STAGES[r.stage].about : '', tries: TRIES.filter((x) => x.mod === r.id).map((x) => ({ id: x.id, name: x.name })) })),
    configs: game.camp.camp ? configOf(entry.level, game).map((c) => ({ id: c.id, name: c.name, module: c.module, n: c.entries.length, some: c.entries.slice(0, 3).map((e) => e.name), people: c.fields.some((f) => f.people) })) : null,
    sources: sourcesFor(d, levels),
    solve: solve ? solveOf(R, entry.level, game, { added, run: solve.run || null }) : null,
    views: t?.view ? [views.find((v) => v.id === t.view), ...views.filter((v) => v.id !== t.view)].filter(Boolean) : views,
    // the chat that changes it: a camp with the model (remake.js), a camp with fixed rules (edit.js), or none
    chat: !game.camp.camp ? null : game.camp.chat === 'model' ? 'model' : game.camp.chat === false ? null : 'words',
    hints: game.camp.camp ? hintsOf(game.camp, Object.values(game.dungeons || {})) : [], // sentences to try, made from this game
    ...extra,
  };
}
