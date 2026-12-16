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
import { FOES, SAMPLE_FOES } from './combat.js';
import { itemTable } from './items.js';
import { checkQuests } from './quests.js';
import { buildLevel, spotsNear } from './level.js';
import { checkTable } from './spawns.js';
import { solveGame } from './unlock.js';
import { writeEdits } from './edit.js';
import { contextOf, setValue, checksOf, aiContext } from './config.js';
import { setPart, checkParts, partsContext, withParts } from './parts.js';
import { PROPS, checkReactions, reactContext, reactionWords } from './react.js';
import { BEHAVES, checkBehave, behaveContext } from './behave.js';
import { PLAYS, playWords } from './plays.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const PHASES = ['day', 'night'];
const PHASE = { day: '白天', night: '夜里' };

// ------------------------------------------------------------ the game: a camp and every level behind its gates

/** The game whose first level is `name`: { camp, dungeons: { id: spec } }, every level a gate leads to. */
export async function gameOf(name, load) {
  const camp = await load(name);
  const dungeons = {};
  const todo = [camp];
  while (todo.length) {
    const spec = todo.pop();
    for (const p of spec.pieces || []) {
      if (p.kind !== 'gate' || !p.to || p.to === name || dungeons[p.to]) continue;
      const d = await load(p.to).catch(() => null);
      if (d) { dungeons[p.to] = d; todo.push(d); }
    }
  }
  return { camp, dungeons };
}
export const levelsOf = (name, game) => ({ [name]: game.camp, ...game.dungeons });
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
    levels: Object.entries(levels).map(([id, s]) => {
      const foes = {};
      for (const p of s.pieces || []) if (p.kind === 'foe') { const k = `${p.phase || '全天'}:${p.type}`; foes[k] = (foes[k] || 0) + 1; }
      // a place to hold: where, and what comes in each wave (the waves op replaces them)
      const inName = (id) => (s.pieces || []).find((p) => p.id === id)?.name || id;
      const waves = s.waves ? { place: s.waves.name || '', phase: s.waves.phase || 'day', waves: s.waves.table
        ? s.waves.table.map((w) => ({ budget: w.budget, kinds: w.kinds, from: (w.from || []).map(inName), ...(w.spare ? { spare: w.spare } : {}), ...(w.boss ? { boss: w.boss } : {}) })) // a table (spawns.js): told as one
        : [...new Set((s.pieces || []).filter((p) => p.kind === 'foe' && p.wave).map((p) => p.wave))].sort((a, b) => a - b).map((n) => (s.pieces || []).filter((p) => p.kind === 'foe' && p.wave === n).map((p) => p.type)) } : null;
      for (const p of s.pieces || []) if (p.kind === 'foe' && p.wave) foes[`${p.phase || '全天'}:${p.type}`] -= 1; // counted in waves, not as standing there
      for (const k of Object.keys(foes)) if (!foes[k]) delete foes[k];
      // the gameplays it is (plays.js, SB.5): what it is won and lost by, in words
      const plays = (s.plays || []).map((id) => PLAYS[id]).filter(Boolean).map(playWords);
      return { id, name: labelOf(name, game, id), phases: phasesOf(s), places: placesOf(s).map((p) => p.name), foes, ...(plays.length ? { plays } : {}), ...(waves ? { waves } : {}), ...(s.weather ? { weather: s.weather } : {}), ...(s.theme ? { theme: s.theme } : {}) };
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
  const foe = pieces.find((p) => p.kind === 'foe' && !kinds[p.type]?.critter && !p.catch && (kinds[p.type] || FOES[p.type]));
  const out = [];
  if (foe) out.push(`${kinds[foe.type]?.name || FOES[foe.type].name}再凶一点`);
  if (specs.some((s) => s.waves)) out.push('守的时候多来一波');
  else if (specs.some((s) => s.night || pieces.some((p) => p.phase === 'night'))) out.push('夜里改成守城');
  if (!pieces.some((p) => p.catch)) out.push('加个捉精灵');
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
  const kindOk = (k) => !!(FOES[k] || camp.foeKinds[k]);
  const L = (id) => labelOf(name, g, id);
  const lvOf = (ref) => { const id = Object.keys(levels).find((k) => k === ref || L(k) === ref); return id ? { id, spec: levels[id] } : null; };
  const placeOf = (spec, ref) => placesOf(spec).find((p) => p.id === ref || p.name === ref) || placesOf(spec).find((p) => ref && (p.name.includes(ref) || ref.includes(p.name)));
  const uid = (spec, base) => { let i = 1; while ((spec.pieces || []).some((p) => p.id === `${base}-${i}`)) i++; return `${base}-${i}`; };
  for (const c of changes || []) {
    const lv = c.level != null && c.level !== 'all' ? lvOf(c.level) : null;
    if (c.level != null && c.level !== 'all' && !lv) return { why: `没有叫「${c.level}」的地方` };
    if (c.op === 'kind') {
      const was = camp.foeKinds[c.id];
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
      camp.foeKinds[c.id] = k;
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
      let n = 0;
      for (const [, spec] of Object.entries(levels)) {
        if (lv && spec !== lv.spec) continue;
        for (const p of spec.pieces || []) if (p.kind === 'foe' && p.type === c.from && (!c.phase || p.phase === c.phase)) { p.type = c.to; n++; }
      }
      if (!n) return { why: `${lv ? L(lv.id) : '哪里'}都没有${kindName(g, c.from)}` };
      said.push(`${lv ? L(lv.id) : '所有地方'}${c.phase ? PHASE[c.phase] : ''}的 ${n} 个${kindName(g, c.from)}换成了${kindName(g, c.to)}`);
    } else if (c.op === 'foes' || c.op === 'waves' || c.op === 'critters') {
      const at = lv || lvOf(name);
      const phase = c.phase || at.spec.phase || 'day';
      if (!phasesOf(at.spec).includes(phase)) return { why: `${L(at.id)}没有${PHASE[phase] || phase}` };
      if (c.op === 'foes') {
        const pl = placeOf(at.spec, c.place); if (!pl) return { why: `${L(at.id)}没有叫「${c.place}」的地方` };
        const types = (c.types || []).slice(0, 8);
        if (!types.length || !types.every(kindOk)) return { why: '加的敌人要用现有的种类或新做的种类' };
        const spots = spotsNear(at.spec, phase, pl.at, types.length);
        if (spots.length < types.length) return { why: `${pl.name}附近放不下 ${types.length} 个敌人` };
        types.forEach((t, i) => { const id = uid(at.spec, `add-${t}`); at.spec.pieces.push({ ground: true, kind: 'foe', id, type: t, at: spots[i], yaw: 0, ...(phase !== (at.spec.phase || null) && phasesOf(at.spec).length > 1 ? { phase } : {}) }); added.foes.push({ lv: at.id, id }); });
        said.push(`${L(at.id)}${PHASE[phase]}的${pl.name}多了：${types.map((t) => kindName(g, t)).join('、')}`);
      } else if (c.op === 'waves') {
        const pl = placeOf(at.spec, c.place); if (!pl) return { why: `${L(at.id)}没有叫「${c.place}」的地方` };
        // two ways to say the waves: each wave's foes one by one ([["wolf","wolf"], ...], stood round the place), or a
        // table (spawns.js, SB.4): each wave's budget, the kinds it is made of, where they come in (places), what more
        // comes if the hero has it easy — the foes then made at those places when the level is built
        const isTable = (c.waves || []).some((w) => w && !Array.isArray(w));
        const was = at.spec.waves || null;
        const gold = Number.isInteger(c.gold) && c.gold >= 0 && c.gold <= 500 ? c.gold : was?.gold ?? 50;
        // a level that has a place to hold already: the new waves take the old ones' place (SC.10: a game made with
        // waves could not have them changed); the flag stays, so what waited on holding it (a bounty) still does
        const clear = () => { at.spec.pieces = at.spec.pieces.filter((p) => !(p.kind === 'foe' && p.wave) && p.kind !== 'spawner'); };
        if (isTable) {
          const rows = (c.waves || []).slice(0, 6);
          if (!rows.every((w) => w && !Array.isArray(w))) return { why: '守城的波次表每一波都要写成 {"budget":…,"kinds":[…],"from":[…]}' };
          const names = [...new Set(rows.flatMap((w) => w.from?.length ? w.from : c.from || []))];
          if (!names.length) return { why: '守城的波次表要写敌人从哪儿来（from：位置名）' };
          const ins = names.map((n) => ({ n, pl: placeOf(at.spec, n) }));
          const lost = ins.filter((x) => !x.pl).map((x) => x.n);
          if (lost.length) return { why: `${L(at.id)}没有叫「${lost.join('」「')}」的地方，敌人没处来` };
          clear();
          const spawners = ins.map(({ n, pl }) => ({ ground: true, kind: 'spawner', id: uid(at.spec, `spawn-${String(pl.id).replace(/[^a-z0-9-]/gi, '') || 'in'}`), name: pl.name, at: [pl.at[0], 0, pl.at[2]], ...(phasesOf(at.spec).length > 1 ? { phase } : {}), ref: n }));
          const sid = (n) => spawners.find((x) => x.ref === n).id;
          const table = rows.map((w) => ({ budget: Math.min(40, Math.max(0, Number(w.budget) || 0)), kinds: (w.kinds || []).slice(0, 6), from: (w.from?.length ? w.from : c.from).map(sid), ...(w.spare > 0 ? { spare: Math.min(20, Number(w.spare)) } : {}), ...(w.boss ? { boss: String(w.boss) } : {}) }));
          const kindOf = (k) => camp.foeKinds[k] || at.spec.foeKinds?.[k] || null;
          const bad = checkTable(table, spawners, { known: kindOk, kindOf });
          if (bad.length) return { why: `守城的波次表：${bad.join('；')}` };
          for (const x of spawners) { delete x.ref; at.spec.pieces.push(x); }
          at.spec.waves = { ...(was || {}), at: [pl.at[0], pl.at[2]], r: was?.r || 12, gap: was?.gap || 4, gold, name: pl.name, phase, flag: was?.flag || `held:${at.id}`, table };
          added.waves.push(at.id);
          const nm = (id) => at.spec.pieces.find((x) => x.id === id)?.name;
          said.push(`${L(at.id)}${PHASE[phase]}要守住${pl.name}：敌人分 ${table.length} 波来（${table.map((w) => `${w.kinds.map((t) => kindName(g, t)).join('/')}共 ${w.budget} 份，从${w.from.map(nm).join('、')}来${w.spare ? `，打得轻松再多 ${w.spare} 份` : ''}${w.boss ? `，首领${kindName(g, w.boss)}压阵` : ''}`).join(' → ')}），守住得 ${gold} 金`);
          continue;
        }
        const waves = (c.waves || []).slice(0, 5).map((w) => (w || []).slice(0, 6));
        if (!waves.length || !waves.every((w) => w.length && w.every(kindOk))) return { why: '守城要写每一波来什么敌人（现有的种类）' };
        if (was) clear();
        const spots = spotsNear(at.spec, phase, pl.at, Math.max(...waves.map((w) => w.length)), [7, 12]);
        if (spots.length < Math.max(...waves.map((w) => w.length))) return { why: `${pl.name}周围放不下一波敌人` };
        const { table: _t, ...hand } = was || {};
        at.spec.waves = { ...hand, at: [pl.at[0], pl.at[2]], r: was?.r || 12, gap: was?.gap || 4, gold, name: pl.name, phase, flag: was?.flag || `held:${at.id}` };
        waves.forEach((w, i) => w.forEach((t, j) => at.spec.pieces.push({ ground: true, kind: 'foe', id: uid(at.spec, `wave${i + 1}-${t}`), type: t, at: spots[j], yaw: 0, phase, wave: i + 1, watch: false })));
        added.waves.push(at.id);
        said.push(`${L(at.id)}${PHASE[phase]}要守住${pl.name}：敌人分 ${waves.length} 波来（${waves.map((w) => w.map((t) => kindName(g, t)).join('+')).join(' → ')}），守住得 ${gold} 金`);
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
      for (const id of ids) levels[id].theme = { ...(levels[id].theme || {}), ...theme };
      said.push(`${ids.length === Object.keys(levels).length ? '整个游戏' : ids.map(L).join('、')}换了样子：${[colors.grass || colors.sand ? '地面颜色' : null, theme.sky ? '天色' : null, theme.weather === 'snow' ? '下雪' : null].filter(Boolean).join('、')}`);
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
      const r = setValue(ctx, c);
      if (r.why) return { why: r.why };
      added.foes.push(...ctx.added.foes);
      said.push(r.said);
    } else if (c.op === 'part') {
      const r = setPart(name, g, c.id, c.v);
      if (r.why) return { why: r.why };
      if (r.game.camp.parts) camp.parts = r.game.camp.parts; else delete camp.parts;
      said.push(r.said);
    } else return { why: `不认识的改法 ${c.op}` };
  }
  if (!said.length) return { why: '什么也没改' };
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
  for (const [id, spec] of Object.entries(levels)) for (const ph of phasesOf(spec)) { try { buildLevel(withParts(id === name ? spec : { ...spec, parts: game.camp.parts, foeKinds: { ...(game.camp.foeKinds || {}), ...(spec.foeKinds || {}) } }), { phase: ph }); } catch (e) { out.push(`${labelOf(name, game, id)}（${PHASE[ph]}）建不起来：${e.message}`); } }
  if (out.length) return out;
  const r = solveGame(R, levels, { start: name });
  seen.solved = r;
  if (!r.done || r.stuck.length) out.push(`改了以后通不了关：${r.stuck.slice(0, 3).join('；') || '有悬赏做不完'}`);
  const hasStep = (re) => r.steps.some((s) => re.test(s));
  for (const f of added.foes) if (!r.state.counts[`foe-down:${f.id}`]) out.push(`加的敌人 ${f.id}（${labelOf(name, game, f.lv)}）走不到`);
  for (const f of added.critters) if (!hasStep(new RegExp(`捉住 ${f.id}$`))) out.push(`${f.id}（${labelOf(name, game, f.lv)}）走不到，捉不着`);
  for (const lv of added.waves) if (!hasStep(/守住/)) out.push(`${labelOf(name, game, lv)}要守的地方走不到`);
  return out;
}

// ------------------------------------------------------------ asking the model

export const SYSTEM = `你在改一个动作冒险游戏。玩家说一句话，你把它变成对游戏的改动。游戏的内容（地方、敌人种类、物品、悬赏）在用户消息里，只能用里面有的名字和编号。
能改四层：数值和样子（用户消息里“能配的东西”列的每一样：敌人种类、东西、悬赏、掉落表、商人、各地的敌人、人物的动作、装备的样子、每个玩法的数，写着是什么、范围、现在是多少）、机制（新的敌人种类，从现有种类改出来；把一种敌人换成另一种）、玩法组合（守城：一处地方分几波来敌人；捉精灵：会跑的小生物，打晕了按 F 捉；在某处加敌人）、世界（地面颜色、天色、下雪，地方改名）。
改动的写法（只能用这些）：
{"op":"kind","id":"新种类编号或现有编号","base":"现有种类编号","name":"名字","hp":数,"speed":数,"dmg":伤害倍数,"notice":视野米数,"scale":个子倍数,"color":"#rrggbb","props":["性质",...],"notProps":["去掉的性质",...],"behave":"行为名或自己写的状态"}  性质照“性质和反应”里的写，写上就自动和世界里已有的东西发生关系；行为照“行为”里的写
{"op":"react","on":"刺激","has":"性质","does":"反应","far":true或省略}  给这个游戏加一条规则：任何有这个性质的东西碰到这个刺激都会这样（只能用“性质和反应”里列的词）
{"op":"swap","level":"地方编号或all","from":"种类","to":"种类","phase":"day|night 可省"}
{"op":"foes","level":"地方编号","place":"地方里的位置名","phase":"day|night","types":["种类",...]}
{"op":"waves","level":"地方编号","place":"位置名","phase":"day|night","waves":[["种类",...],[...]],"gold":数}  已经有守城的地方（游戏里的 waves）再写一次就是整个换掉：要多一波、换敌人，把每一波都写全
  守城也能写成波次表：{"op":"waves","level":…,"place":"要守的位置名","phase":…,"waves":[{"budget":份数,"kinds":["种类",...],"from":["敌人从哪个位置名来",...],"spare":打得轻松时多来的份数,"boss":"首领的种类（可不写）"}],"gold":数}  每个敌人占 1 份（种类写了 threat 的占那么多份），在这些种类里挑到份数用完；玩家开打前会看到下一波来什么、从哪边来；从不同方向来、一波比一波多，比一个个写更好调；首领不占份数，通常放在最后一波，它来之前玩家会被告知、来时有警告，它的阶段（发怒、换招）是种类自己的
{"op":"critters","id":"英文编号","name":"名字","level":"地方编号","places":["位置名",...],"phase":"day|night","n":只数,"color":"#rrggbb","bounty":{"who":"给悬赏的人的编号","n":只数,"gold":数}}
{"op":"theme","levels":"all或[地方编号]","colors":{"sand":"#","grass":"#","rock":"#","low":"#","path":"#","stone":"#"},"sky":"#rrggbb","tint":"#rrggbb","weather":"snow"}
{"op":"rename","level":"地方编号","place":"位置名，省略就是改地方本身的名字","name":"新名字"}
{"op":"set","of":"组件","id":"条目编号","k":"字段","v":新值}  改“能配的东西”里的任何一样；“每样几个”的字段加 "key":"那一样的编号"（比如商人上架、某处加几个某种敌人）
{"op":"part","id":"部件","v":true或false或"选项"}  “部件”里的要不要、选哪种：关掉一个部件（不要钩索）、打开关掉的、换一种（视角）；关掉的东西还在，打开就回来；游戏里没有的部件打开没用，得先加它的东西
规则：从玩家想要的感觉出发，往往要几层一起改（比如“夜里改成守城”= 夜里在镇上一处地方分三波来敌人，最后一波强一些，守住有赏）。改数值、名字、颜色、动作片段、装备样子都用 set，值照“能配的东西”里写的范围和意思来定，想清楚改了对玩家有什么影响。不要删掉已有的东西（玩家不要哪一部分，用 part 把那个部件关掉，东西留着），游戏要还能通关。做不出来的（比如新的建筑、动作库里没有的动作、新的天气）写进 cannot，不要硬凑。
只回一个 JSON：{"said":["给玩家看的一句话改了什么",...],"changes":[...],"cannot":["做不出来的，一句话一条"]}`;

export const firstPrompt = (name, game, text) => `游戏现在有：\n${JSON.stringify(describe(name, game))}\n\n${partsContext(name, game)}\n\n${reactContext(game.camp)}\n\n${behaveContext()}\n\n${aiContext(name, game)}\n\n玩家说：「${text}」`;
export const againPrompt = (problems) => `这样改不行，游戏检查出来：\n- ${problems.join('\n- ')}\n换个改法，再回一个完整的 JSON。`;

export const API = 'https://api.deepseek.com/chat/completions';
/** One question to the model: the answer's JSON. The key goes only to the model's own address. */
export async function ask(key, messages, { fetchImpl = globalThis.fetch, model = 'deepseek-flash' } = {}) {
  let r;
  try {
    r = await fetchImpl(API, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, stream: false, response_format: { type: 'json_object' }, max_tokens: 8000, messages }),
    });
  } catch {
    // a claude.ai page may not reach other sites at all: say where it does work
    throw new Error('连不上模型。claude.ai 上的页面不让连外网，要在 GitHub 上的平台页面（合并到 main 以后）或命令行 glf act remake 里改');
  }
  if (!r.ok) throw new Error(`模型返回 ${r.status}：${(await r.text()).slice(0, 160)}`);
  const j = await r.json();
  return JSON.parse(j.choices[0].message.content);
}

/**
 * One sentence, through the model: { game, said, changes, cannot, added, solved } when the changed game is kept, { why,
 * cannot } when it was not (the game as it was). The model's answer is applied, checked and played
 * through; what is wrong goes back to it, up to `rounds` more times. answer(messages) → the model's JSON.
 */
export async function remake(R, name, game, text, { answer, rounds = 2, onStep = () => {} }) {
  const messages = [{ role: 'system', content: SYSTEM }, { role: 'user', content: firstPrompt(name, game, text) }];
  let last = null;
  for (let round = 0; round <= rounds; round++) {
    onStep(round ? `第 ${round + 1} 次问模型…` : '问模型…');
    const out = await answer(messages);
    const cannot = (out?.cannot || []).map(String).slice(0, 6);
    if (!out?.changes?.length) return { why: cannot.length ? '这一句现在做不出来' : '模型没有给出改动', cannot };
    onStep('检查改了以后还能不能通关（要十几秒）…');
    await new Promise((res) => setTimeout(res, 60)); // the page says so before the solver holds it
    const a = apply(name, game, out.changes);
    const seen = {};
    const problems = a.why ? [a.why] : check(R, name, a.game, a.added, seen);
    if (!problems.length) return { game: a.game, said: a.said, changes: out.changes, cannot, model: (out.said || []).map(String), added: a.added, solved: seen.solved };
    last = { problems, cannot };
    onStep(`没过检查：${problems.slice(0, 2).join('；')}`);
    messages.push({ role: 'assistant', content: JSON.stringify(out) }, { role: 'user', content: againPrompt(problems) });
  }
  return { why: `改了 ${rounds + 1} 次都不行：${last.problems.slice(0, 2).join('；')}`, cannot: last.cannot };
}

// ------------------------------------------------------------ kept in the browser, with its undo (edit.js's store)

/**
 * One sentence through the model, kept when it worked: the new game with the old one in its history, and the
 * changes that made it (so the version can be made again from the levels: the studio's blind test link, SU.3).
 * name: the game's first level (what the model and the solver see); opts.as: the save it is kept under,
 * when that is not the level's own (a try: harbor~waves, tries.js).
 */
/**
 * Changes made by hand (the studio's data page, SU.6; each one a 'set' from a component's declaration, SU.12), kept like a sentence: applied, checked, played through,
 * saved with the game before them so an undo, the two-versions page and the blind link work the same.
 * { game, said, changes, added, solved } or { why } (nothing kept). text: what the history shows for it.
 */
export function keepChanges(R, store, name, game, history, changes, { text = '手改', as = null } = {}) {
  const a = apply(name, game, changes);
  if (a.why) return { why: a.why };
  const seen = {};
  const problems = check(R, name, a.game, a.added, seen);
  if (problems.length) return { why: problems.slice(0, 3).join('；'), problems };
  writeEdits(store, as || name, { game: a.game, history: [...history, { text, said: a.said, before: game, changes }] });
  return { game: a.game, said: a.said, changes, added: a.added, solved: seen.solved };
}

export async function remakeAndKeep(R, store, name, game, history, text, opts = {}) {
  const r = await remake(R, name, game, text, opts);
  if (r.why) return r;
  writeEdits(store, opts.as || name, { game: r.game, history: [...history, { text, said: [...r.said, ...(r.cannot.length ? [`还做不出来：${r.cannot.join('；')}`] : [])], before: game, changes: r.changes }] });
  return r;
}
