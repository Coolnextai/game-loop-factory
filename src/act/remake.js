// One sentence changes the game, with the model (样板关 SP.19, docs/22 §4, docs/20 §8-9). A sentence in
// the chat is sent to the model with what the game has (its places, foes, items, bounties, by name); the
// model answers with changes over four layers, and what it cannot do yet:
//   numbers      { op: 'kind', id, ...hp/speed/dmg/notice }      a kind of foe made weaker or stronger
//                { op: 'price', item, value }  (old saves; the model is now taught set instead, SU.13)
//   mechanics    { op: 'kind', id, base, name, scale, color, ... } a new kind of foe from an old one's parts
//                { op: 'swap', level, from, to }                  every foe of one kind there is of another
//   play         { op: 'waves', level, place, phase, waves: [[kinds], ...], gold }   hold a place (mods/waves.js)
//                { op: 'waves', level, place, phase, waves: [{ budget, kinds, from: [places], spare?, boss? }], gold }   the same as a
//                                                                 table: foes made from a budget where they come in (spawns.js)
//                { op: 'critters', id, name, level, places, n, base?, color?, bounty? } creatures to catch (mods/catch.js)
//                { op: 'foes', level, place, phase?, types }      more foes somewhere
//   world        { op: 'theme', levels, colors?, sky?, tint?, weather? }  the ground's colours, sky, snow (view.js)
//                { op: 'rename', level, place?, name }            a place or a level called something else
//   any component's value, from what it declares (config.js, SU.12; the model is told every one of them, what it
//   means and what it is now, by aiContext, SU.13 — the studio's page has only the ones opened to people):
//                { op: 'set', of, id, k, key?, v }                one value of one entry (a kind of foe's speed,
//                                                                 a merchant's stock of rum, a module's number)
//   a part, from what the parts declare (parts.js, SU.18): whether the game has it, or which kind
//                { op: 'part', id, v: true | false | option }     the hook off, the fight back on, the view
// Then, before anything is kept, the changed game is checked (every name right, every level builds) and
// played through by the solver (unlock.js): it must still be finishable and what was added must be reached.
// What is wrong goes back to the model, up to twice. Kept in the browser with its undo (edit.js's store).
import { FOES, SAMPLE_FOES, foeKind } from './combat.js';
import { itemTable } from './items.js';
import { checkQuests } from './quests.js';
import { buildLevel, spotsNear } from './level.js';
import { waveSummary, editWaves } from './waveEdit.js';
import { solveGame } from './unlock.js';
import { readEdits, addEdit, lockEdits } from './edit.js';
import { intentContext, inspectEdit, reviewWords } from './intent.js';
import { resolveScene } from './trial.js';
import { contextOf, setValue, checksOf, aiContext } from './config.js';
import { setPart, checkParts, partsContext, withParts } from './parts.js';
import { PROPS, checkReactions, reactContext, reactionWords, propsOfFoe } from './react.js';
import { BEHAVES, checkBehave, behaveContext } from './behave.js';
import { PLAYS, playWords, checkPlaysOf, requestedExperiences } from './plays.js';
import { reviewExperience } from './experience.js';
import { MODS } from './mods/index.js';
import { gameOf, levelsOf, checkLinks, campaignNights } from './campaign.js';
import { withGame } from './trip.js';
export { gameOf, levelsOf };

const clone = (x) => JSON.parse(JSON.stringify(x));
const PHASES = ['day', 'night'];
const PHASE = { day: '白天', night: '夜里' };

const phasesOf = (spec) => PHASES.filter((ph) => ph === (spec.phase || 'day') || (spec.phase == null && (spec.night || (spec.pieces || []).some((p) => p.phase === ph))));

// the places of a level, by name: its views and its people
function placesOf(spec) {
  const views = Object.entries(spec.views || {}).map(([id, v]) => ({ id, name: v.name || id, at: v.at }));
  const people = (spec.pieces || []).filter((p) => p.kind === 'person' && p.name).map((p) => ({ id: p.id, name: p.name, at: p.at, person: true }));
  return [...views, ...people];
}
// what a level is called: its title, or the name of the gate that leads there (the first level: its own name)
export function labelOf(name, game, id) {
  const levels = levelsOf(name, game); const spec = levels[id];
  if (spec.title) return spec.title;
  if (id === name) return spec.name && spec.name !== 'level' && spec.name !== id ? spec.name : '营地';
  for (const s of Object.values(levels)) { const g = (s.pieces || []).find((p) => p.kind === 'gate' && p.to === id && p.name); if (g) return g.name.replace(/^(出海：|登上|去)/, ''); }
  return spec.name || id;
}
const kindName = (game, id) => game.camp.foeKinds?.[id]?.name || FOES[id]?.name || id;

/** What the game has, for the model: short, by name. */
export function describe(name, game) {
  const levels = levelsOf(name, game);
  const used = new Set(Object.values(levels).flatMap((s) => (s.pieces || []).filter((p) => p.kind === 'foe').map((p) => p.type)));
  // the base's kinds to make this game's from, and the sample's own (its bosses) only where this game has them
  const kinds = { ...Object.fromEntries(Object.entries(FOES).filter(([k]) => k !== 'dummy' && (!SAMPLE_FOES.has(k) || used.has(k))).map(([k, v]) => [k, { name: v.name, hp: v.hp, speed: v.speed }])) };
  for (const [k, v] of Object.entries(game.camp.foeKinds || {})) kinds[k] = { name: v.name || kindName(game, v.base), base: v.base, ...(v.critter ? { critter: true } : {}), ...(v.props ? { props: v.props } : {}), ...(v.notProps ? { notProps: v.notProps } : {}), ...(v.behave ? { behave: v.behave } : {}) };
  return {
    ...(game.camp.grow?.next ? { nights: campaignNights(name, game) } : {}),
    levels: Object.entries(levels).map(([id, s]) => {
      const foes = {};
      for (const p of s.pieces || []) if (p.kind === 'foe' && !p.pet) { const k = `${p.phase || '全天'}:${p.type}`; foes[k] = (foes[k] || 0) + 1; }
      // a place to hold: where, and what comes in each wave (the waves op replaces them)
      const waves = waveSummary(s);
      for (const p of s.pieces || []) if (p.kind === 'foe' && p.wave) foes[`${p.phase || '全天'}:${p.type}`] -= 1; // counted in waves, not as standing there
      for (const k of Object.keys(foes)) if (!foes[k]) delete foes[k];
      // the gameplays it is (plays.js, SB.5): what it is won and lost by, in words
      const active = withParts(s, game.camp.parts);
      const plays = (active.plays || []).map((id) => PLAYS[id]).filter(Boolean).map((p) => playWords(p, active));
      const local = id !== name && s.foeKinds ? Object.fromEntries(Object.entries(s.foeKinds).map(([k, v]) => [k, v.name || v.base])) : null;
      const wild = (s.pieces || []).filter((p) => p.pet).map((p) => {
        const def = foeKind(p.type, s) || foeKind(p.type, game.camp);
        const element = (s.pets?.kinds || game.camp.pets?.kinds)?.[p.type]?.element;
        return { id: p.id, type: p.type, resting: !!p.resting, name: def?.name, element, flies: propsOfFoe({ def }).has('flies') };
      });
      return { id, name: labelOf(name, game, id), phases: phasesOf(s), places: placesOf(s).map((p) => p.name), foes,
        ...(wild.length ? { wild } : {}), ...(local ? { foeKinds: local } : {}), ...(plays.length ? { plays } : {}),
        ...(waves ? { waves } : {}), ...(s.weather ? { weather: s.weather } : {}), ...(s.theme ? { theme: s.theme } : {}) };
    }),
    foeKinds: kinds,
    items: (game.camp.items || []).map((i) => ({ id: i.id, name: i.name, value: i.value })),
    bounties: (game.camp.quests || []).map((q) => ({ id: q.id, name: q.name })),
    people: placesOf(game.camp).filter((p) => p.person).map((p) => ({ id: p.id, name: p.name })),
  };
}

/**
 * A few sentences to try on this game, made from it (SC.10: they were the sample's for every game): a kind of foe
 * it has made fiercer, a gameplay it has not yet, the night held if it has a night and no waves, the weather.
 * camp: the game's first level; others: the levels behind its gates.
 */
export function hintsOf(camp, others = []) {
  const specs = [camp, ...others];
  const pieces = specs.flatMap((s) => s.pieces || []);
  const kinds = { ...(camp.foeKinds || {}) };
  const foe = pieces.find((p) => p.kind === 'foe' && !kinds[p.type]?.critter && !p.catch && !p.pet && (kinds[p.type] || FOES[p.type]));
  const out = [];
  const move = Object.values(camp.pets?.kinds || {}).flatMap((d) => d.skills).find((s) => s?.splash);
  if (move) out.push(`让${move.name}打到更大一片`);
  if (foe) out.push(`${kinds[foe.type]?.name || FOES[foe.type].name}再凶一点`);
  if (specs.some((s) => s.waves)) out.push('守的时候多来一波');
  else if (specs.some((s) => s.night || pieces.some((p) => p.phase === 'night'))) out.push('夜里改成守城');
  const sleeper = camp.pieces?.find((p) => p.pet && p.resting);
  if (sleeper && kinds[sleeper.type]?.name) out.push(`让野外的${kinds[sleeper.type].name}醒着游走`);
  else if (camp.pets) out.push(camp.pets.tracking === 'habitat' ? '把发现距离拉远一些' : '只给栖息地方向，靠近再显示位置');
  if (!pieces.some((p) => p.catch || p.pet)) out.push('加个捉精灵');
  out.push(specs.some((s) => s.weather === 'snow') ? '雪停了，改成晴天' : '改成下雪天');
  return out.slice(0, 3);
}

// ------------------------------------------------------------ changes → a new game, said in words

const NUMS = { hp: [1, 400], speed: [0, 9], notice: [2, 40], scale: [0.3, 2.5], flee: [2, 20], dazed: [1, 20] };

/**
 * The game with the changes made (a copy): { game, said, added } or { why }. added: what must be reached
 * for the change to count ({ foes: [{ lv, id }], critters: [{ lv, id, item }], waves: [lv] }).
 */
export function apply(name, game, changes) {
  const g = clone(game);
  const levels = levelsOf(name, g);
  const said = []; const added = { foes: [], critters: [], waves: [] };
  const camp = g.camp; camp.foeKinds ||= {}; camp.items ||= []; camp.quests ||= [];
  const L = (id) => labelOf(name, g, id);
  const lvOf = (ref) => {
    if (Object.hasOwn(levels, ref)) return { id: ref, spec: levels[ref] };
    const ids = Object.keys(levels).filter((k) => L(k) === ref);
    return ids.length === 1 ? { id: ids[0], spec: levels[ids[0]] } : null;
  };
  const placeOf = (spec, ref) => {
    const all = placesOf(spec);
    const id = all.find((p) => p.id === ref);
    const matches = all.filter((p) => p.name === ref);
    return id || (matches.length === 1 ? matches[0] : null);
  };
  const uid = (spec, base) => { let i = 1; while ((spec.pieces || []).some((p) => p.id === `${base}-${i}`)) i++; return `${base}-${i}`; };
  for (const c of changes || []) {
    if (!c || typeof c.op !== 'string') return { why: '改动缺少 op' };
    if ([c.id, c.key, c.base].some((k) => typeof k === 'string' && Object.hasOwn(Object.prototype, k))) return { why: '编号不可用' };
    const lv = c.level != null && c.level !== 'all' ? lvOf(c.level) : null;
    if (c.level != null && c.level !== 'all' && !lv) return { why: `没有叫「${c.level}」的地方` };
    const kindOk = (k) => !!(FOES[k] || camp.foeKinds[k] || lv?.spec.foeKinds?.[k]);
    if (c.op === 'kind') {
      const target = lv?.spec || camp;
      const was = target.foeKinds?.[c.id] || camp.foeKinds[c.id];
      const base = c.base || was?.base || (FOES[c.id] ? c.id : null);
      if (!FOES[base]) return { why: `新敌人「${c.name || c.id}」要从现有的敌人改出来，${c.base || '?'} 不是现有的敌人` };
      const k = { ...(was || {}), base };
      if (c.name) k.name = String(c.name).slice(0, 12);
      for (const [f, [lo, hi]] of Object.entries(NUMS)) if (c[f] != null) { if (!(typeof c[f] === 'number' && c[f] >= lo && c[f] <= hi)) return { why: `${f} 要在 ${lo} 到 ${hi} 之间` }; k[f] = c[f]; }
      if (c.dmg != null) {
        if (!(c.dmg > 0 && c.dmg <= 4)) return { why: '伤害倍数要在 0 到 4 之间' };
        const b = FOES[base];
        if (b.attacks) k.attacks = b.attacks.map((a) => ({ ...a, dmg: +(a.dmg * c.dmg).toFixed(2) }));
        if (b.shot) k.shot = { ...b.shot, dmg: +(b.shot.dmg * c.dmg).toFixed(2) };
      }
      if (c.critter) k.critter = true;
      // properties (react.js, SB.1): what the kind is, so every reaction already in the world reaches it
      for (const f of ['props', 'notProps']) if (c[f] != null) {
        const bad = (Array.isArray(c[f]) ? c[f] : [c[f]]).filter((p) => !PROPS[p]);
        if (bad.length || !Array.isArray(c[f])) return { why: `没有这种性质：${bad.join('、') || c[f]}（性质只能用“性质和反应”里列的）` };
        k[f] = [...new Set(c[f])];
      }
      if (c.color) k.look = { ...(k.look || {}), color: String(c.color) };
      // what it does (behave.js, SB.3): a behaviour by name, or its own states
      if (c.behave != null) { const bad = checkBehave(c.behave); if (bad.length) return { why: bad.join('；') }; k.behave = c.behave; }
      (target.foeKinds ||= {})[c.id] = k;
      const nm = k.name || kindName(g, base);
      const parts = [...['hp', 'speed', 'notice'].filter((f) => c[f] != null).map((f) => `${{ hp: '血', speed: '速度', notice: '视野' }[f]} ${c[f]}`), ...(c.dmg != null ? [`伤害 ×${c.dmg}`] : []), ...(c.scale ? [`个子 ×${c.scale}`] : [])];
      if (k.props?.length && c.props) parts.push(`${k.props.map((p) => PROPS[p].name).join('、')}`);
      if (k.notProps?.length && c.notProps) parts.push(`不再${k.notProps.map((p) => PROPS[p].name).join('、')}`);
      if (c.behave != null) parts.push(typeof c.behave === 'string' ? `行为：${BEHAVES[c.behave].name}` : `行为：自己写的 ${Object.keys(c.behave.states).length} 个状态`);
      said.push(was || FOES[c.id] ? `${nm}：${parts.join('，') || '样子变了'}` : `新的敌人「${nm}」（从${kindName(g, base)}改来）${parts.length ? `：${parts.join('，')}` : ''}`);
    } else if (c.op === 'react') {
      // a reaction of the game's own (react.js): any thing with that property, met by that stimulus, does that
      const r = { on: c.on, has: c.has, does: c.does, ...(c.far ? { far: true } : {}) };
      const bad = checkReactions([r], camp.foeKinds);
      if (bad.length) return { why: bad.join('；') };
      camp.react = [...(camp.react || []).filter((x) => !(x.on === r.on && x.has === r.has && x.does === r.does)), r];
      said.push(`新规则：${reactionWords([r])[0]}`);
    } else if (c.op === 'price') {
      const it = camp.items.find((i) => i.id === c.item || i.name === c.item);
      if (!it) return { why: `没有叫「${c.item}」的东西` };
      if (!(Number.isInteger(c.value) && c.value > 0 && c.value < 10000)) return { why: '价格要是大于 0 的整数' };
      said.push(`${it.name}的价格：${it.value} → ${c.value}`); it.value = c.value;
    } else if (c.op === 'swap') {
      if (!kindOk(c.from) || !kindOk(c.to)) return { why: `换敌人要用现有的种类（${c.from} → ${c.to}）` };
      let n = 0; let swapped = 0;
      for (const [id, spec] of Object.entries(levels)) {
        if (lv && spec !== lv.spec) continue;
        for (const p of spec.pieces || []) if (p.kind === 'foe' && !p.pet && p.type === c.from && (!c.phase || p.phase === c.phase)) { p.type = c.to; n++; }
        if (!spec.waves?.table || (c.phase && (spec.waves.phase || spec.phase || 'day') !== c.phase)) continue;
        for (const [i, w] of spec.waves.table.entries()) {
          if (!w.kinds.includes(c.from) && w.boss !== c.from) continue;
          const r = { op: 'wave', n: i + 1, kinds: [...new Set(w.kinds.map((k) => k === c.from ? c.to : k))] };
          if (w.boss === c.from) r.boss = c.to;
          const kindOf = (k) => spec.foeKinds?.[k] || camp.foeKinds[k] || FOES[k];
          try {
            editWaves(spec, id, r, { phase: spec.waves.phase || spec.phase || 'day', uid, kindOf, known: (k) => !!kindOf(k), label: (k) => kindOf(k)?.name || k });
          } catch (e) { return { why: e.message }; }
          swapped++;
          if (!added.waves.includes(id)) added.waves.push(id);
        }
      }
      if (!n && !swapped) return { why: `${lv ? L(lv.id) : '哪里'}都没有${kindName(g, c.from)}` };
      said.push(`${lv ? L(lv.id) : '所有地方'}${c.phase ? PHASE[c.phase] : ''}的${n ? ' ' + n + ' 个' : ''}${swapped ? ' ' + swapped + ' 波里的' : ''}${kindName(g, c.from)}换成了${kindName(g, c.to)}`);
    } else if (['foes', 'waves', 'wave', 'critters'].includes(c.op)) {
      const at = lv || lvOf(name);
      const phase = c.phase || (['waves', 'wave'].includes(c.op) && at.spec.waves?.phase) || at.spec.phase || 'day';
      if (!phasesOf(at.spec).includes(phase)) return { why: `${L(at.id)}没有${PHASE[phase] || phase}` };
      const hour = phasesOf(at.spec).length > 1 ? PHASE[phase] : '';
      if (c.op === 'foes') {
        const point = c.place === '@point' && Array.isArray(c.at) && c.at.length === 3 && c.at.every(Number.isFinite);
        const pl = point ? { name: `标记点 (${c.at[0]}, ${c.at[2]})`, at: c.at } : placeOf(at.spec, c.place);
        if (!pl) return { why: `${L(at.id)}没有叫「${c.place}」的地方` };
        const types = (c.types || []).slice(0, 8);
        if (!types.length || !types.every(kindOk)) return { why: '加的敌人要用现有的种类或新做的种类' };
        const spots = spotsNear(at.spec, phase, pl.at, types.length);
        if (spots.length < types.length) return { why: `${pl.name}附近放不下 ${types.length} 个敌人` };
        types.forEach((t, i) => { const id = uid(at.spec, `add-${t}`); at.spec.pieces.push({ ground: true, kind: 'foe', id, type: t, at: spots[i], yaw: 0, ...(phase !== (at.spec.phase || null) && phasesOf(at.spec).length > 1 ? { phase } : {}) }); added.foes.push({ lv: at.id, id }); });
        said.push(`${L(at.id)}${hour}的${pl.name}多了：${types.map((t) => kindName(g, t)).join('、')}`);
      } else if (c.op === 'waves' || c.op === 'wave') {
        const kindOf = (k) => at.spec.foeKinds?.[k] || camp.foeKinds[k] || FOES[k];
        const places = (ref) => {
          const all = placesOf(at.spec);
          const id = all.find((p) => p.id === ref);
          if (id) return id;
          const named = all.filter((p) => p.name === ref);
          if (named.length > 1) throw new Error(`位置「${ref}」重名，请用编号`);
          return named[0];
        };
        try {
          const words = editWaves(at.spec, at.id, c, { phase, places, uid, kindOf, known: (k) => !!kindOf(k), label: (k) => kindOf(k)?.name || k });
          added.waves.push(at.id);
          said.push(`${L(at.id)}${hour}${words}`);
        } catch (e) { return { why: e.message }; }
      } else {
        const id = String(c.id || 'sprite').replace(/[^a-z0-9-]/gi, '').slice(0, 16) || 'sprite';
        const nm = String(c.name || '精灵').slice(0, 10);
        const n = Math.max(1, Math.min(8, c.n || 3));
        if (camp.items.some((i) => i.id === id) || FOES[id]) return { why: `「${id}」这个名字已经有了` };
        camp.items.push({ id, name: nm, kind: 'material', stack: 10, value: Number.isInteger(c.value) ? c.value : 15 });
        camp.foeKinds[id] = { base: FOES[c.base] ? c.base : 'dog', name: nm, critter: true, hp: 4, speed: c.speed || 4.2, flee: 7, notice: 9, dazed: 6, scale: c.scale || (FOES[c.base] && FOES[c.base].body !== 'dog' ? 0.6 : 1), look: { color: c.color || '#7fd6ff' } };
        const places = (c.places?.length ? c.places : [c.place]).map((p) => placeOf(at.spec, p));
        if (places.some((p) => !p)) return { why: `${L(at.id)}没有这几个地方：${(c.places || [c.place]).join('、')}` };
        for (let i = 0; i < n; i++) {
          const pl = places[i % places.length];
          const s = spotsNear(at.spec, phase, pl.at, 1 + Math.floor(i / places.length), [3, 7]).at(-1);
          if (!s) return { why: `${pl.name}附近放不下${nm}` };
          const pid = uid(at.spec, id);
          at.spec.pieces.push({ ground: true, kind: 'foe', id: pid, type: id, at: s, yaw: 0, catch: id, watch: false, ...(phasesOf(at.spec).length > 1 ? { phase } : {}) });
          added.critters.push({ lv: at.id, id: pid, item: id });
        }
        said.push(`${L(at.id)}${PHASE[phase]}的${places.map((p) => p.name).filter((x, i, a) => a.indexOf(x) === i).join('、')}有 ${n} 只${nm}：它会跑，打晕了按 F 捉进背包`);
        if (c.bounty) {
          const giver = placesOf(camp).find((p) => p.person && (p.id === c.bounty.who || p.name === c.bounty.who)) || placesOf(camp).find((p) => p.person && camp.pieces.find((x) => x.id === p.id)?.quests);
          const want = Math.max(1, Math.min(n, c.bounty.n || n));
          const reward = Number.isInteger(c.bounty.gold) && c.bounty.gold > 0 && c.bounty.gold <= 500 ? c.bounty.gold : 40;
          const qid = `q-${id}`;
          camp.quests.push({ id: qid, name: `捉 ${want} 只${nm}`, text: `把 ${want} 只${nm}打晕了捉回来。`, goal: { has: id, n: want }, reward: [{ take: id, n: want }, { earn: reward }] });
          const gp = camp.pieces.find((p) => p.id === giver.id); gp.quests = [...(gp.quests || []), qid];
          said.push(`${giver.name}给一个新悬赏「捉 ${want} 只${nm}」，赏 ${reward} 金`);
        }
      }
    } else if (c.op === 'theme') {
      const ids = c.levels === 'all' || c.levels == null ? Object.keys(levels) : [].concat(c.levels).map((r) => lvOf(r)?.id);
      if (ids.some((x) => !x)) return { why: `换样子的地方有不认识的：${[].concat(c.levels).join('、')}` };
      const colors = Object.fromEntries(Object.entries(c.colors || {}).filter(([k, v]) => ['sand', 'grass', 'rock', 'low', 'path', 'stone'].includes(k) && /^#[0-9a-f]{6}$/i.test(v)));
      if (c.weather && c.weather !== 'snow') return { why: `天气只能是下雪（${c.weather} 还做不出来）` };
      const theme = { ...(Object.keys(colors).length ? { colors } : {}), ...(/^#[0-9a-f]{6}$/i.test(c.sky || '') ? { sky: c.sky } : {}), ...(/^#[0-9a-f]{6}$/i.test(c.tint || '') ? { tint: c.tint } : {}), ...(c.weather ? { weather: c.weather } : {}) };
      if (!Object.keys(theme).length) return { why: '换样子要给颜色、天色或者天气' };
      for (const id of ids) {
        const old = levels[id].theme || {};
        levels[id].theme = { ...old, ...theme, ...(theme.colors ? { colors: { ...old.colors, ...colors } } : {}) };
      }
      said.push(`${ids.length === Object.keys(levels).length ? '整个游戏' : ids.map(L).join('、')}换了样子：${[Object.keys(colors).length ? '地面颜色 ' + Object.values(colors).join('、') : null, theme.sky ? '天色 ' + theme.sky : null, theme.tint ? '色调 ' + theme.tint : null, theme.weather === 'snow' ? '下雪' : null].filter(Boolean).join('、')}`);
    } else if (c.op === 'rename') {
      const at = lv || lvOf(name);
      const nm = String(c.name || '').trim().slice(0, 16);
      if (!nm) return { why: '改名要给新名字' };
      if (c.place) {
        const pl = placeOf(at.spec, c.place); if (!pl) return { why: `${L(at.id)}没有叫「${c.place}」的地方` };
        if (pl.person) at.spec.pieces.find((p) => p.id === pl.id).name = nm; else at.spec.views[pl.id].name = nm;
        said.push(`${pl.name} 改叫 ${nm}`);
      } else { said.push(`${L(at.id)} 改叫 ${nm}`); at.spec.title = nm; }
    } else if (c.op === 'set') {
      const ctx = contextOf(name, g);
      const store = ctx.comp(c.of)?.store;
      if (lv && ((store?.levelKey && c.id !== lv.id) || (String(c.id).includes('|') && String(c.id).split('|')[0] !== lv.id))) return { why: '地图和条目指向不同的地方' };
      const local = lv && lv.spec !== camp && store?.perLevel && !String(c.id).includes('|');
      const r = setValue(ctx, local ? { ...c, id: `${lv.id}|${c.id}` } : c);
      if (r.why) return { why: r.why };
      for (const group of ['foes', 'critters', 'waves']) added[group].push(...ctx.added[group]);
      said.push(r.said);
    } else if (c.op === 'part') {
      const r = setPart(name, g, c.id, c.v);
      if (r.why) return { why: r.why };
      if (r.game.camp.parts) camp.parts = r.game.camp.parts; else delete camp.parts;
      said.push(r.said);
    } else return { why: `不认识的改法 ${c.op}` };
  }
  if (!said.length) return { why: '什么也没改' };
  // A change to both size and origin can flag the same destination several
  // times. Use the final enabled parts even if the switch comes last.
  if (added.critters.length || added.waves.length) {
    const active = (lv) => withParts(levels[lv], camp.parts);
    added.critters = [...new Map(added.critters.map((p) => [p.lv + '|' + p.id, p])).values()]
      .filter(({ lv, id }) => active(lv).pieces.some((p) => p.id === id));
    added.waves = [...new Set(added.waves)].filter((lv) => active(lv).waves);
  }
  for (const key of ['foeKinds', 'items', 'quests']) if (!game.camp[key] && !Object.keys(camp[key]).length) delete camp[key];
  return { game: g, said, added };
}

// ------------------------------------------------------------ checked and played through before it is kept

/**
 * What is wrong with the changed game, [] when it can be kept: every level builds at each hour, the items
 * and bounties are right, the solver plays it through (finishable, nothing stuck) and reaches what was added.
 * seen.solved: the solver's run (unlock.js solveGame), for whoever shows it (the studio, SU.2).
 */
export function check(R, name, game, added = { foes: [], critters: [], waves: [] }, seen = {}) {
  const out = [];
  let table;
  const levels = levelsOf(name, game);
  try { table = itemTable(game.camp.items || []); } catch (e) { return [`物品写错了：${e.message}`]; }
  out.push(...checkQuests(game.camp.quests || [], { items: new Set(table.keys()) }).map((x) => `悬赏写错了：${x}`));
  out.push(...checksOf(name, game)); // each component's own check (config.js): a clip the pack has not, a socket the body has not
  out.push(...checkParts(name, game)); // the parts as set (parts.js): a choice not made yet, a part on whose need is off
  for (const [id, spec] of Object.entries(levels)) for (const ph of phasesOf(spec)) {
    try {
      const s = withParts(id === name ? spec : withGame(spec, game.camp));
      const level = buildLevel(s, { phase: ph });
      if (s.plays?.length && (!s.waves?.phase || s.waves.phase === ph)) {
        const active = MODS.filter((m) => m.uses(level)).map((m) => m.id);
        out.push(...checkPlaysOf(s.plays, active).map((why) => `${labelOf(name, game, id)}：${why}`));
      }
      const names = new Set(level.foes.map((f) => f.type));
      for (const type of Object.keys(level.pets?.kinds || {})) names.add(type);
      for (const w of level.waves?.table || []) for (const k of [...w.kinds, w.boss].filter(Boolean)) names.add(k);
      for (const w of s.harder?.swap || []) { names.add(w.from); names.add(w.to); }
      for (const k of names) if (!foeKind(k, level)) out.push(`${labelOf(name, game, id)}没有敌人种类 ${k}`);
    } catch (e) { out.push(`${labelOf(name, game, id)}（${PHASE[ph]}）建不起来：${e.message}`); }
  }
  if (!out.length) out.push(...checkLinks(levels));
  if (out.length) return out;
  let r;
  try { r = solveGame(R, levels, { start: name }); } catch (e) { return [`改了以后通不了关：${e.message}`]; }
  seen.solved = r;
  if (!r.done || r.stuck.length) out.push(`改了以后通不了关：${r.stuck.slice(0, 3).join('；') || '有悬赏做不完'}`);

  for (const f of added.foes) if (!r.reachedFoes.has(`${f.lv}|${f.id}`)) out.push(`加的敌人 ${f.id}（${labelOf(name, game, f.lv)}）走不到`);
  for (const f of added.critters) if (!r.caught.has(`${f.lv}|${f.id}`)) out.push(`${f.id}（${labelOf(name, game, f.lv)}）走不到，捉不着`);
  for (const lv of added.waves) if (!r.held.has(lv)) out.push(`${labelOf(name, game, lv)}要守的地方走不到`);
  return out;
}

// ------------------------------------------------------------ asking the model

export const SYSTEM = `你在改一个动作冒险游戏。玩家说一句话，你把它变成对游戏的改动。游戏的内容（地方、敌人种类、物品、悬赏）在用户消息里，只能用里面有的名字和编号。
能改四层：数值和样子（用户消息里“能配的东西”列的每一样：敌人种类、东西、悬赏、掉落表、商人、各地的敌人、人物的动作、装备的样子、每个玩法的数，写着是什么、范围、现在是多少）、机制（新的敌人种类，从现有种类改出来；把一种敌人换成另一种）、玩法组合（守城：一处地方分几波来敌人；捉精灵：会跑的小生物，打晕了按 F 捉；在某处加敌人）、世界（地面颜色、天色、下雪，地方改名）。
改动的写法（只能用这些）：
{"op":"kind","id":"新种类编号或现有编号","base":"现有种类编号","name":"名字","hp":数,"speed":数,"dmg":伤害倍数,"notice":视野米数,"scale":个子倍数,"color":"#rrggbb","props":["性质",...],"notProps":["去掉的性质",...],"behave":"行为名或自己写的状态"}  性质照“性质和反应”里的写，写上就自动和世界里已有的东西发生关系；行为照“行为”里的写
{"op":"react","on":"刺激","has":"性质","does":"反应","far":true或省略}  给这个游戏加一条规则：任何有这个性质的东西碰到这个刺激都会这样（只能用“性质和反应”里列的词）
{"op":"swap","level":"地方编号或all","from":"种类","to":"种类","phase":"day|night 可省"}
  wild 是野外能入队的伙伴，换来敌不会替换它。图鉴、培养和互斗用 set 改 pets、species 和 skill，必须使用当前作品列出的整条编号。入队伙伴跟交悬赏的捕获物用途不同，不能用 critters 代替伙伴。
  只改野外那只用 set 的 wild，保留同种来敌和友方。resting 控制起初睡没睡，behave 控制野外行为，wildSpeed 控制野外速度。改地面大小、出发点用 field。放大边界不会搬动物件，要拉长寻找过程就核对实际坐标、地形、图鉴的 home 和 pets 的 sight、tracking。只改愿望涉及的部分。旧存档已收下的伙伴会留下，要试野外个体可用版本比较从头试。
  要让已有物种来袭，wave.kinds 直接填 wild 里对应的 type，不要另造相似种类。flies=true 已经会飞，不需要再加性质。props 仅用于 kind 操作，不能用 set 写。element 是被 beats 克制的属性。招式和属性按物种共用，改首招会影响敌我双方。
{"op":"foes","level":"地方编号","place":"地方里的位置名","phase":"day|night","types":["种类",...]}
{"op":"wave","level":"地方编号","n":第几波,"budget":份数,"kinds":["种类"],"from":["刷怪点编号"],"spare":加的份数,"boss":"首领种类"}  改已有的一波优先用 wave，只写要改的字段。手摆的一波只写 kinds。路线用 entrances 里的刷怪点编号，保留原来的用法就省略 from。
{"op":"waves","level":"地方编号","place":"位置名","phase":"day|night","waves":[["种类",...],[...]],"gold":数}  已经有守城的地方（游戏里的 waves）再写一次就是整个换掉：要多一波、换敌人，把每一波都写全
  守城也能写成波次表：{"op":"waves","level":…,"place":"要守的位置名","phase":…,"waves":[{"budget":份数,"kinds":["种类",...],"from":["敌人从哪个位置名来",...],"spare":打得轻松时多来的份数,"boss":"首领的种类（可不写）"}],"gold":数}  每个敌人占 1 份（种类写了 threat 的占那么多份），在这些种类里挑到份数用完；玩家开打前会看到下一波来什么、从哪边来；从不同方向来、一波比一波多，比一个个写更好调；首领不占份数，通常放在最后一波，它来之前玩家会被告知、来时有警告，它的阶段（发怒、换招）是种类自己的
{"op":"critters","id":"英文编号","name":"名字","level":"地方编号","places":["位置名",...],"phase":"day|night","n":只数,"color":"#rrggbb","bounty":{"who":"给悬赏的人的编号","n":只数,"gold":数}}
{"op":"theme","levels":"all或[地方编号]","colors":{"sand":"#","grass":"#","rock":"#","low":"#","path":"#","stone":"#"},"sky":"#rrggbb","tint":"#rrggbb","weather":"snow"}
{"op":"rename","level":"地方编号","place":"位置名，省略就是改地方本身的名字","name":"新名字"}
{"op":"set","of":"组件","id":"条目编号","k":"字段","v":新值}  改“能配的东西”里的任何一样；“每样几个”的字段加 "key":"那一样的编号"（比如商人上架、某处加几个某种敌人）
{"op":"part","id":"部件","v":true或false或"选项"}  “部件”里的要不要、选哪种：关掉一个部件（不要钩索）、打开关掉的、换一种（视角）；关掉的东西还在，打开就回来；游戏里没有的部件打开没用，得先加它的东西
规则：从玩家想要的感觉出发，往往要几层一起改（比如“夜里改成守城”= 夜里在镇上一处地方分三波来敌人，最后一波强一些，守住有赏）。改数值、名字、颜色、动作片段、装备样子都用 set，值照“能配的东西”里写的范围和意思来定，想清楚改了对玩家有什么影响。不要删掉已有的东西（玩家不要哪一部分，用 part 把那个部件关掉，东西留着），游戏要还能通关。做不出来的（比如新的建筑、动作库里没有的动作、新的天气）写进 cannot，不要硬凑。
只回一个 JSON：{"said":["给玩家看的一句话改了什么",...],"changes":[...],"cannot":["做不出来的，一句话一条"]}`;

export const firstPrompt = (name, game, text, { edits, scene } = {}) => `游戏现在有：\n${JSON.stringify(describe(name, game))}\n\n${partsContext(name, game)}\n\n${reactContext(game.camp)}\n\n${behaveContext()}\n\n${aiContext(name, game)}\n\n${intentContext(edits, scene)}只改本次要求涉及的内容，别顺手改名、重写整张地图。无法做到的愿望逐条放进 cannot。\n玩家说：「${text}」`;
export const againPrompt = (problems) => `这样改不行，游戏检查出来：\n- ${problems.join('\n- ')}\n换个改法，再回一个完整的 JSON。`;

export const API = 'https://api.deepseek.com/chat/completions';
/** One question to the model: the answer's JSON. The key goes only to the model's own address. */
export async function ask(key, messages, { fetchImpl = globalThis.fetch, model = 'deepseek-flash' } = {}) {
  let r;
  try {
    r = await fetchImpl(API, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      // Keep the output budget for the JSON. The default mode can consume it before returning any map.
      body: JSON.stringify({ model, stream: false, thinking: { type: 'disabled' }, response_format: { type: 'json_object' }, max_tokens: 8000, messages }),
    });
  } catch {
    // a claude.ai page may not reach other sites at all: say where it does work
    throw new Error('连不上模型。claude.ai 上的页面不让连外网，要在 GitHub 上的平台页面（合并到 main 以后）或命令行 glf act remake 里改');
  }
  // A provider's error body can echo private request data. Don't put it on screen or in a trial report.
  if (!r.ok) throw new Error(`模型返回 ${r.status}，${[401, 403].includes(r.status) ? '请检查调用密钥和权限' : r.status === 429 ? '请稍后再试' : '请检查服务状态'}`);
  const j = await r.json();
  const choice = j.choices?.[0];
  if (choice?.finish_reason === 'length') {
    const error = new SyntaxError('输出达到长度上限，未收到完整 JSON。请精简内容后再试');
    error.code = 'OUTPUT_LIMIT';
    throw error;
  }
  try { return JSON.parse(choice?.message?.content); }
  catch { throw new SyntaxError('没有收到完整 JSON'); }
}

/**
 * One sentence, through the model: { game, said, changes, cannot, added, solved } when the changed game is kept, { why,
 * cannot } when it was not (the game as it was). The model's answer is applied, checked and played
 * through; what is wrong goes back to it, up to `rounds` more times. answer(messages) → the model's JSON.
 */
export async function remake(R, name, game, text, { answer, rounds = 2, onStep = () => {}, edits, scene } = {}) {
  const messages = [{ role: 'system', content: SYSTEM }, { role: 'user', content: firstPrompt(name, game, text, { edits, scene }) }];
  let last = null;
  for (let round = 0; round <= rounds; round++) {
    onStep(round ? `第 ${round + 1} 次问模型…` : '问模型…');
    const out = await answer(messages);
    const cannot = [].concat(out?.cannot || []).map(String).slice(0, 12);
    if (!Array.isArray(out?.changes) || !out.changes.length) return { why: cannot.length ? '这一句现在做不出来' : '模型没有给出有效改动', cannot };
    onStep('检查改了以后还能不能通关（要十几秒）…');
    await new Promise((res) => setTimeout(res, 60)); // the page says so before the solver holds it
    let problems;
    try {
      const changes = resolveScene(out.changes, scene);
      const a = apply(name, game, changes);
      const seen = {};
      const review = a.why ? { problems: [a.why] } : inspectEdit(name, game, a.game, text, changes, cannot);
      problems = review.problems.length ? review.problems : check(R, name, a.game, a.added, seen);
      if (!problems.length) return { game: a.game, titles: review.titles, said: a.said, changes, cannot, model: [].concat(out.said || []).map(String),
        experience: reviewEdit(game, a.game, edits), added: a.added, solved: seen.solved, calls: round + 1 };
    } catch (e) { problems = [`改动格式不对：${e.message}`]; }
    last = { problems, cannot };
    onStep(`没过检查：${problems.slice(0, 2).join('；')}`);
    messages.push({ role: 'assistant', content: JSON.stringify(out) }, { role: 'user', content: againPrompt(problems) });
  }
  return { why: `改了 ${rounds + 1} 次都不行：${last.problems.slice(0, 2).join('；')}`, cannot: last.cannot };
}

// ------------------------------------------------------------ kept in the browser, with its undo (edit.js's store)

function reviewEdit(game, next, edits) {
  return reviewExperience(withParts(next.camp), {}, { before: withParts(game.camp), expected: requestedExperiences(edits).map((e) => e.id) });
}

/**
 * Changes made by hand (the studio's data page, SU.6; each one a 'set' from a component's declaration, SU.12), kept like a sentence: applied, checked, played through,
 * saved with the game before them so an undo, the two-versions page and the blind link work the same.
 * { game, said, changes, added, solved } or { why } (nothing kept). text: what the history shows for it.
 */
export function keepChanges(R, store, name, game, history, changes, { text = '手改', as = null } = {}) {
  const a = apply(name, game, changes);
  if (a.why) return { why: a.why };
  if (JSON.stringify(a.game) === JSON.stringify(game)) return { why: '游戏内容没有变化' };
  const seen = {};
  const problems = check(R, name, a.game, a.added, seen);
  if (problems.length) return { why: problems.slice(0, 3).join('；'), problems };
  const slot = as || name;
  const before = readEdits(store, slot);
  const experience = reviewEdit(game, a.game, before);
  const kept = addEdit(store, slot, before, game, history, { text, said: a.said, changes, manual: true }, a.game);
  if (kept.why) return kept;
  return { game: a.game, said: a.said, changes, added: a.added, solved: seen.solved, experience };
}

/**
 * One sentence through the model, kept when it worked: the new game with the old one in its history, and the
 * changes that made it (so the version can be made again from the levels: the studio's blind test link, SU.3).
 * name: the game's first level (what the model and the solver see); opts.as: the save it is kept under,
 * when that is not the level's own (a try: harbor~waves, tries.js).
 */
export async function remakeAndKeep(R, store, name, game, history, text, opts = {}) {
  const slot = opts.as || name;
  const edits = Object.hasOwn(opts, 'before') ? opts.before : readEdits(store, slot);
  const r = await remake(R, name, game, text, { ...opts, edits: edits || { history } });
  if (r.why) return r;
  if (opts.review && !(await opts.review(reviewWords(r)))) return { why: '已取消，原版没动', cannot: r.cannot };
  const entry = { text, said: [...r.said, ...(r.cannot.length ? [`还做不出来：${r.cannot.join('；')}`] : [])], changes: r.changes };
  const kept = await lockEdits(slot, () => addEdit(store, slot, edits, game, history, entry, r.game));
  if (kept.why) return kept;
  return r;
}
