// The parts a game is made of (plan SU.18; the user, 12-15: "我需要的创造游戏 需要分为很多部分……钩锁，其实也是一个
// 开关……更提前的问题是，玩法里要不要有钩锁?，还有，支不支持多视角"). The moves, the fight, the gear, the buildings,
// the things, each gameplay module, the view, the screen: for each one, first whether the game has it or which
// kind (要不要、选哪种), then whether it is good (好不好), judged on a stage that shows only it. Nothing here knows
// any of them: each declares itself where its code is (a PART beside it: controller.js, combat.js, looks.js,
// kit.js, items.js, quests.js, camera.js, hud.js; a module's MOD.part and MOD.off: mods/*.js), so a new one is
// in every game's tree once it says what it is.
//
// A part:
//   { id, name, group (GROUPS), about: one sentence for a person and the model,
//     pick: 'always' (every game has it, or every game whose data has it: in(spec)) | 'switch' (on or off) | { one: [{ id, name, about, ready }], default },
//     stage: where it is looked at (STAGES: tried by hand, watched, walked round) or null (in the whole game),
//     components: what of it can be set (config.js component ids: the knobs, and the AI's context),
//     needs?: parts it cannot be on without, off?(spec) → the level's spec without it }
// A module is a part by itself: its MOD.part gives group, stage, needs and about; it is a switch when it says
// how to be off (MOD.off), and its config is its knob.
//
// In a game, camp.parts = { id: false | option id }: what the game turned off or picked; what is not there is
// the default (on, where the game's data has it; the first option). Turned off, the part's data stays in the
// game (turned on again, it is back) and is taken out where a level is made from its spec (withParts): the
// runtime (main.js, sim.js), the solver (unlock.js), the checks (remake.js, design.js, sources.js) all see the
// game without it, so a part the game cannot be finished without is refused when it is turned off.
import { PART as moves } from './controller.js';
import { PART as gear } from './looks.js';
import { PART as fight } from './combat.js';
import { PART as build } from './kit.js';
import { PART as goods } from './items.js';
import { PART as bounties } from './quests.js';
import { PART as view } from './camera.js';
import { PART as react } from './react.js';
import { PART as behave } from './behave.js';
import { modesPart } from './modes.js';
import { PART as ui } from './hud.js';
import { MODS } from './mods/index.js';
import { buildLevel } from './level.js';
import { selectedExperiences } from './plays.js';

export const GROUPS = { hero: '主角', fight: '战斗', world: '世界和东西', play: '玩法', screen: '视角和界面' };
export const STAGES = {
  try: { name: '亲手试', about: '只有平地、主角和这个部件，别的都拿掉，自己上手' },
  watch: { name: '旁观演示', about: '不能控制，自动一遍遍放，3D 绕着看、能慢放' },
  look: { name: '绕着看', about: '东西摆在那里不动，绕着看' },
};

const fromMod = (m) => ({
  id: m.id, name: m.name, group: 'play', stage: 'try', ...(m.part || {}),
  pick: m.off ? 'switch' : 'always', module: true,
  components: [...(m.config ? [m.id] : []), ...(m.configs || []).map((c) => c.id), ...(m.part?.components || [])],
  off: m.off, uses: m.uses, hang: m.hang,
});

/** Every part there is: the base's, then each gameplay module. */
export const PARTS = [moves, gear, fight, react, behave, build, goods, bounties, ...MODS.map(fromMod), modesPart(MODS), view, ui];
export const partOf = (id) => PARTS.find((p) => p.id === id) || null;
const optionsOf = (p) => (typeof p.pick === 'object' ? p.pick.one : null);
const defaultOf = (p) => (typeof p.pick === 'object' ? p.pick.default : true);

/** The spec with the parts it turned off taken out (spec.parts, the game's: trip.js carries it to every level). */
export function withParts(spec, parts = spec?.parts) {
  if (!spec || !parts) return spec;
  let out = spec;
  for (const p of PARTS) if (parts[p.id] === false && p.off) out = p.off(out);
  return out;
}

const levelList = (name, game) => [[name, game.camp], ...Object.entries(game.dungeons || {}).filter(([, s]) => s)];

/** Whether the game's data has the part at all, whatever is turned off: a switch whose off changes something;
 *  a module that some level, by day or by night, uses; a part with in(spec) where some level's data has it; any
 *  other part is in every game. */
function hasOf(name, game) {
  const levels = levelList(name, game);
  const camp = game.camp;
  const used = new Set();
  for (const [id, spec] of levels) for (const phase of [null, 'night']) {
    let level;
    try { level = buildLevel(id === name ? spec : { ...spec, foeKinds: { ...(camp.foeKinds || {}), ...(spec.foeKinds || {}) }, items: [...(camp.items || []), ...(spec.items || [])] }, { phase }); } catch { continue; }
    for (const m of MODS) if (m.uses(level)) used.add(m.id);
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  return (p) => {
    if (p.module && !p.off) return used.has(p.id);
    // (a level made of rooms has no pieces list: an off that filters pieces makes an empty one, which is no change)
    if (p.off) return levels.some(([, spec]) => { const s = { ...spec, pieces: spec.pieces || [] }; return !same(p.off(s), s); }) || (p.module && used.has(p.id));
    if (p.in) return levels.some(([, spec]) => p.in(spec)); // a part that is there only when the data has it (bounties)
    return true;
  };
}

/**
 * The game's part tree: every part, grouped, with whether it has it, what it is set to and why.
 * names: what this game calls a part (its skeleton's part names, design/<game>.json), by id.
 *   { id, name, base, group, groupName, about, pick, options?, value, has, state: on|off|none|always|picked,
 *     stateText, stage, stageName, components, needs, neededBy, module }
 */
export function partsOf(name, game, { names = {} } = {}) {
  const set = game.camp.parts || {};
  const has = hasOf(name, game);
  const moments = selectedExperiences(withParts(game.camp));
  const rows = PARTS.map((p) => {
    const h = has(p);
    const opts = optionsOf(p);
    const value = set[p.id] ?? defaultOf(p);
    const state = opts ? 'picked' : p.pick === 'always' ? (h ? 'always' : 'none') : !h ? 'none' : value === false ? 'off' : 'on';
    const pickedName = opts ? opts.find((o) => o.id === value)?.name || value : null;
    const stateText = { picked: pickedName, always: '一直有', none: '这个游戏里没有', off: '关了（东西还在，打开就回来）', on: '开着' }[state];
    return {
      id: p.id, name: names[p.id] || p.name, base: p.name, group: p.group, groupName: GROUPS[p.group] || p.group, about: p.about || '',
      pick: opts ? 'one' : p.pick, ...(opts ? { options: opts.map((o) => ({ id: o.id, name: o.name, about: o.about || '', ready: o.ready !== false })) } : {}),
      value, has: h, state, stateText, stage: p.stage || null, stageName: p.stage ? STAGES[p.stage].name : '整局里看',
      components: p.components || [], needs: p.needs || [], module: !!p.module,
      experiences: moments.filter((m) => m.parts.includes(p.id)).map((m) => m.name),
      // where a gameplay module hangs on a game's loops (MOD.hang, SC.14): what the player chooses, at what cost
      ...(p.hang?.loop ? { hang: { loop: p.hang.loop, choice: p.hang.choice, cost: p.hang.cost } } : {}),
    };
  });
  const on = (r) => r.state === 'on' || r.state === 'always' || r.state === 'picked';
  for (const r of rows) r.neededBy = rows.filter((x) => on(x) && x.needs.includes(r.id)).map((x) => x.name);
  return rows;
}

/** What is wrong with the game's parts as set ([] when nothing): a part there is not, one that cannot be off,
 *  a choice that is not made yet, a part on whose need is off. */
export function checkParts(name, game) {
  const set = game.camp.parts || {};
  const out = [];
  for (const [id, v] of Object.entries(set)) {
    const p = partOf(id);
    if (!p) { out.push(`没有叫 ${id} 的部件`); continue; }
    const opts = optionsOf(p);
    if (opts) {
      const o = opts.find((x) => x.id === v);
      if (!o) out.push(`${p.name}没有“${v}”这一种（有：${opts.map((x) => x.name).join('、')}）`);
      else if (o.ready === false) out.push(`${p.name}“${o.name}”还没做`);
    } else if (p.pick === 'always') out.push(`${p.name}不能关`);
    else if (v !== false && v !== true) out.push(`${p.name}只能开或关`);
  }
  if (out.length) return out;
  const rows = partsOf(name, game);
  for (const r of rows.filter((x) => x.state === 'on')) {
    for (const n of r.needs) { const need = rows.find((x) => x.id === n); if (need?.state === 'off') out.push(`${r.name}要有${need.name}，${need.name}关了`); }
  }
  return out;
}

/** One part set (remake.js op 'part'): { game, said } or { why }. v: true | false for a switch, an option id. */
export function setPart(name, game, id, v) {
  const p = partOf(id);
  if (!p) return { why: `没有叫 ${id} 的部件（有：${PARTS.map((x) => `${x.id} ${x.name}`).join('、')}）` };
  const opts = optionsOf(p);
  const row = partsOf(name, game).find((r) => r.id === id);
  if (opts) {
    const o = opts.find((x) => x.id === v);
    if (!o) return { why: `${p.name}没有“${v}”这一种（有：${opts.map((x) => `${x.id} ${x.name}`).join('、')}）` };
    if (o.ready === false) return { why: `${p.name}“${o.name}”还没做，现在只有：${opts.filter((x) => x.ready !== false).map((x) => x.name).join('、')}` };
  } else if (p.pick === 'always') return { why: `${p.name}每个游戏都有，不能关；要改它，改它能配的东西` };
  else if (typeof v !== 'boolean') return { why: `${p.name}只能开（true）或关（false）` };
  else if (v && !row.has) return { why: `这个游戏里还没有${p.name}的东西，打开也没有：要加，说加什么（比如在哪里加）` };
  const parts = { ...(game.camp.parts || {}) };
  if (v === defaultOf(p)) delete parts[id]; else parts[id] = v;
  const camp = { ...game.camp };
  if (Object.keys(parts).length) camp.parts = parts; else delete camp.parts;
  const said = opts ? `${p.name}换成${opts.find((x) => x.id === v).name}` : v ? `打开${row.name}` : `关掉${row.name}（东西还在，打开就回来）`;
  return { game: { ...game, camp }, said };
}

const HANG_LOOP = { moment: '几秒', run: '一局', long: '长线' };
/** The parts as the model reads them (remake.js firstPrompt): what each is, whether the game has it, how to set it. */
export function partsContext(name, game) {
  const rows = partsOf(name, game);
  const line = (r) => {
    const how = r.pick === 'one' ? `选一种：${r.options.map((o) => `${o.id} ${o.name}${o.ready ? '' : '（还没做）'}`).join('、')}` : r.pick === 'switch' ? (r.has ? '能开关' : '没有它的东西，要加得先说加什么') : '一直有';
    const hang = r.hang ? `；挂在${HANG_LOOP[r.hang.loop]}那层：玩家选${r.hang.choice}，代价是${r.hang.cost}` : '';
    const keep = r.experiences.length ? '，影响' + r.experiences.join('、') : '';
    return `- ${r.id} ${r.name}：${r.about}。现在：${r.stateText}；${how}${r.needs.length ? `；要有 ${r.needs.join('、')}` : ''}${hang}${keep}`;
  };
  return `部件（这个游戏由哪些部分组成；要不要、选哪种用 {"op":"part","id":"部件","v":true|false|"选项"} 改，关掉的东西留着，打开就回来）：\n${rows.map(line).join('\n')}`;
}
