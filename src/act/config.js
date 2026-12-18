// What a game can be set to, from the components' own word (plan SU.12; the user, 12-15: "不要为这个游戏专门做，
// 而是我们的思路所衍生的这个组件的配置"). The base is made of components (docs/24 code layer): kinds of foe,
// items, bounties, loot tables, merchants, the places foes stand, each gameplay module. Each one says, where it
// is written, what of it can be set: a CONFIG next to its code (combat.js, items.js, quests.js, loot.js,
// shop.js, level.js) or a module's MOD.config (mods/*.js). Nothing here knows any of them: the studio's page,
// the one change that sets a value and the said line are all made from what they declare, so a new component
// or module is set in the studio once it declares itself, and a game other than the pirate island shows its own.
//
// A declaration:
//   { id, name, about, base?: the base page's list it is (base.js), defaults?: the base's values,
//     store: where its entries are kept in a game (below), fields: [field], note?(e, ctx): a word on an entry }
// The base gives the defaults; a game keeps only what it changed, and what is read is the game's value or else
// the base's (combat.js foeKind, a module's { ...DEFAULTS, ...tune }). Stores (the first key says which):
//   { kinds: key, piece?, skip?, all?, plain? }  defaults[id] with the game's own camp[key][id] = { base, ...what
//                                  differs } over it (plain: no base, the id is the base's); a game's entries: the
//                                  kinds its pieces use (piece: their kind) and its own, or every one (all)
//   { list: key }                  the game's own list camp[key] ([{ id, ... }]): items, bounties
//   { levelList: key }             a list on every level, spec[key]: loot tables
//   { pieces: { kind, has } }      pieces of a kind with `has` (a person with a shop): the entry is piece[has]
//   { levelKey: key }              a level's own object spec[key] (a module's data there: waves)
//   { entries(ctx) }               a module's nested entries ({ id, name, lv, obj }), e.g. individual moves
//   { places: true }               each level, and each hour of it that has its own pieces
//   { tune: modId }                a module's numbers for the whole game: camp.tune[modId] over its defaults
//                                  (level.js keeps it, trip.js carries it to every level, mods/index.js hands it in)
// A field:
//   { k, name, type: number | text | color | choice | clip | boxes | counts, min?, max?, step?, unit?, int?,
//     max? (text: length), options? (choice: [{ id, name }]), reach?, most? (boxes: how far from the socket, how many),
//     of?: a component id (counts: whose entries are the keys), label?(e, key, ctx), addIf?(now),
//     if?(e, ctx): shown for this entry, get?(e, ctx), set?(e, v, ctx, key) → said | { why } | undefined,
//     standin?(e, ctx): what is missing when the value is only a stand-in }
// and view?(e, ctx): what the studio's 3D preview draws for an entry (looks.js: the whole look), the draft laid over it.
//   counts: a value per key (how many of each item a merchant has, of each foe a place); a change names its key.
//   clip: one of the animation pack's clips (anim/names.js; the studio plays it on a figure as it is picked).
//   boxes: a look's boxes, [{ size: [x, y, z], at: [x, y, z], color }] (the studio shows them on a figure).
// A component may also say what is wrong with a game as a whole, check(ctx) → [problem] (remake.js check runs
// every one before a change is kept: a clip the pack does not have, a socket the body has not).
// One change sets one value (remake.js op 'set'): { op: 'set', of: component, id: entry, k: field, key?, v,
// scope?: 'game' }. scope 'base' (every game) is kept by committing to the repository (SU.9), not here.
import { CONFIG as FOE } from './combat.js';
import { CONFIG as ITEM } from './items.js';
import { CONFIG as QUEST } from './quests.js';
import { CONFIG as LOOT } from './loot.js';
import { CONFIG as SHOP } from './shop.js';
import { CONFIG as PLACE, buildLevel } from './level.js';
import { FIELD_CONFIG } from './field-config.js';
import { withParts } from './parts.js';
import { CONFIG as BODY } from './bodies.js';
import { CONFIG as LOOK } from './looks.js';
import { CONFIG as HARDER } from './world.js';
import { MODS } from './mods/index.js';
import { CLIPS } from './anim/names.js';

const r2 = (x) => (typeof x === 'number' ? Math.round(x * 100) / 100 : x);
const PHASE = { day: '白天', night: '夜里' };

/** Every component that says what of it can be set: the base's own, then each module that declares a config. */
export const COMPONENTS = [
  FOE, ITEM, QUEST, LOOT, SHOP, PLACE, FIELD_CONFIG, BODY, LOOK, HARDER,
  ...MODS.filter((m) => m.config).map((m) => ({ id: m.id, name: m.name, base: 'mods', module: true, store: { tune: m.id }, ...m.config })),
  ...MODS.flatMap((m) => (m.configs || []).map((c) => ({ base: 'mods', module: true, ...c }))),
];

// ------------------------------------------------------------ the game as the components see it

/** What every store and field reads: the game, its levels by id, names. base: the base page (no game). */
export function contextOf(name, game, { components = COMPONENTS } = {}) {
  const camp = game?.camp || {};
  const levels = game ? { [name]: camp, ...(game.dungeons || {}) } : {};
  const ctx = { name, game, camp, levels, components, base: !game, clips: Object.keys(CLIPS), added: { foes: [], critters: [], waves: [] } };
  ctx.activeSpec = (lv) => withParts(levels[lv], camp.parts);
  ctx.label = (id) => {
    const spec = levels[id]; if (!spec) return id;
    if (spec.title) return spec.title;
    for (const s of Object.values(levels)) { const g = (s.pieces || []).find((p) => p.kind === 'gate' && p.to === id && p.name); if (g) return g.name.replace(/^(出海：|登上|去)/, ''); }
    return id === name ? (spec.name && spec.name !== 'level' ? spec.name : '营地') : spec.name || id;
  };
  ctx.comp = (id) => components.find((c) => c.id === id);
  ctx.nameOf = (of, id) => { const c = ctx.comp(of); const e = c && entry(c, ctx, id); return e ? e.name : id; };
  ctx.has = (of, id) => { const c = ctx.comp(of); return !!(c && entry(c, ctx, id)); };
  let built = null;
  ctx.built = () => (built ||= Object.entries(levels).flatMap(([id, s]) => { try { return [{ id, level: buildLevel(id === name ? s : { ...s, foeKinds: { ...(camp.foeKinds || {}), ...(s.foeKinds || {}) }, items: [...(camp.items || []), ...(s.items || [])] }) }]; } catch { return []; } }));
  return ctx;
}

const piecesOf = (ctx) => Object.entries(ctx.levels).flatMap(([lv, s]) => (s.pieces || []).map((p) => ({ lv, spec: s, p })));

// each store: its entries' ids, and one entry { id, name, obj (what the game keeps), base (the base's), now, write() }
const STORES = {
  entries(c, ctx) {
    const entries = new Map(c.store.entries(ctx).map((e) => [e.id, e]));
    return { ids: () => [...entries.keys()], one(id) {
      const e = entries.get(id);
      return e ? { ...e, now: e.obj, write: () => e.obj } : null;
    } };
  },
  kinds(c, ctx) {
    const key = c.store.kinds; const skip = new Set(c.store.skip || []); const D = c.defaults || {};
    const over = () => ctx.camp[key] || {};
    // The same id may have a different definition in another map. Give its override a qualified
    // editor id, while references in the actual level keep using the local kind id.
    const local = () => c.store.perLevel && !ctx.base ? Object.entries(ctx.levels).filter(([lv]) => lv !== ctx.name)
      .flatMap(([lv, s]) => Object.keys(s[key] || {}).filter((k) => !skip.has(k)).map((k) => `${lv}|${k}`)) : [];
    return {
      ids: () => (ctx.base || c.store.all ? Object.keys(D) : [...new Set([...piecesOf(ctx).filter(({ p }) => p.kind === (c.store.piece || p.kind) && p.type).map(({ p }) => p.type), ...Object.keys(over())])])
        .filter((id) => !skip.has(id) && (D[id] || D[over()[id]?.base])).concat(local()),
      one: (id) => {
        if (c.store.perLevel && id?.includes?.('|')) {
          const [lv, k] = id.split('|');
          const o = ctx.levels[lv]?.[key]?.[k]; const base = D[o?.base || k];
          if (!o || !base) return null;
          return { id, lv, name: `${ctx.label(lv)}·${o.name || base.name || k}`, obj: o, base, now: { ...base, ...o }, own: true, write: () => o };
        }
        const o = over()[id]; const base = D[o?.base || id];
        if (!base) return null;
        return { id, obj: o || {}, base, now: { ...base, ...(o || {}) }, own: !!o, write: () => { ctx.camp[key] ||= {}; return (ctx.camp[key][id] ||= c.store.plain ? {} : { base: id }); } };
      },
    };
  },
  list(c, ctx) {
    const key = c.store.list; const list = () => ctx.camp[key] || [];
    return { ids: () => list().map((x) => x.id), one: (id) => { const o = list().find((x) => x.id === id); return o ? { id, obj: o, base: c.defaults || {}, now: { ...(c.defaults || {}), ...o }, write: () => o } : null; } };
  },
  levelList(c, ctx) {
    const key = c.store.levelList; const all = () => Object.entries(ctx.levels).flatMap(([lv, s]) => (s[key] || []).map((o) => ({ lv, o })));
    return { ids: () => [...new Set(all().map((x) => x.o.id))], one: (id) => { const x = all().find((y) => y.o.id === id); return x ? { id, lv: x.lv, obj: x.o, base: c.defaults || {}, now: { ...(c.defaults || {}), ...x.o }, write: () => x.o } : null; } };
  },
  pieces(c, ctx) {
    const { kind, has } = c.store.pieces; const all = () => piecesOf(ctx).filter(({ p }) => p.kind === kind && p[has]);
    return { ids: () => all().map((x) => x.p.id), one: (id) => { const x = all().find((y) => y.p.id === id); return x ? { id, lv: x.lv, piece: x.p, name: x.p.name, obj: x.p[has], base: c.defaults || {}, now: { ...(c.defaults || {}), ...x.p[has] }, write: () => x.p[has] } : null; } };
  },
  levelKey(c, ctx) {
    const key = c.store.levelKey;
    return { ids: () => Object.keys(ctx.levels).filter((lv) => ctx.levels[lv][key]), one: (id) => { const o = ctx.levels[id]?.[key]; return o ? { id, lv: id, spec: ctx.levels[id], name: o.name ? `${ctx.label(id)}·${o.name}` : ctx.label(id), obj: o, base: c.defaults || {}, now: { ...(c.defaults || {}), ...o }, write: () => o } : null; } };
  },
  places(c, ctx) {
    // a level's pieces at every hour (no phase of their own) are one entry; each hour with its own pieces another
    const groups = () => Object.entries(ctx.levels).flatMap(([lv, s]) => [...new Set((s.pieces || []).filter((p) => p.kind === 'foe').map((p) => p.phase || ''))].map((ph) => `${lv}|${ph}`));
    return {
      ids: () => groups(),
      one: (id) => {
        const [lv, ph] = id.split('|'); const spec = ctx.levels[lv];
        if (!spec || ph === undefined) return null;
        return { id, lv, spec, phase: ph || null, name: `${ctx.label(lv)}${ph ? `·${PHASE[ph] || ph}` : ''}`, obj: spec, base: {}, now: spec, write: () => spec };
      },
    };
  },
  tune(c, ctx) {
    const mod = c.store.tune; const D = c.defaults || {};
    const used = () => ctx.base || ctx.built().some(({ level }) => MODS.find((m) => m.id === mod)?.uses(level));
    return { ids: () => (used() ? [mod] : []), one: (id) => (id !== mod || !used() ? null : { id, name: c.name, obj: ctx.camp.tune?.[mod] || {}, base: D, now: { ...D, ...(ctx.camp.tune?.[mod] || {}) }, write: () => { ctx.camp.tune ||= {}; return (ctx.camp.tune[mod] ||= {}); } }) };
  },
};
const storeOf = (c, ctx) => STORES[Object.keys(c.store)[0]](c, ctx);

/** One entry of a component in this game (or in the base), or null. */
export function entry(c, ctx, id) {
  const e = storeOf(c, ctx).one(id);
  if (!e) return null;
  e.name ||= e.now.name || id;
  return e;
}

const valueOf = (f, e, ctx) => (f.get ? f.get(e, ctx) : e.now[f.k]);
const shown = (f, e, ctx) => !f.if || f.if(e, ctx);
const keyName = (f, e, ctx, key) => (f.label ? f.label(e, key, ctx) : f.of ? ctx.nameOf(f.of, key) : key);
function addable(f, e, ctx) {
  if (f.type !== 'counts' || !f.of) return [];
  const c = ctx.comp(f.of); if (!c) return [];
  const have = valueOf(f, e, ctx) || {};
  return storeOf(c, ctx).ids().concat(c.store.kinds ? Object.keys(c.defaults || {}) : [])
    .filter((id) => !c.store.perLevel || !id.includes('|') || id.startsWith(e.lv + '|'))
    .map((id) => c.store.perLevel && ctx.levels[e.lv]?.[c.store.kinds]?.[id] && e.lv !== ctx.name ? `${e.lv}|${id}` : id)
    .filter((id, i, a) => a.indexOf(id) === i && !(id in have) && !(c.store.skip || []).includes(id))
    .map((id) => entry(c, ctx, id)).filter((x) => x && (!f.addIf || f.addIf(x.now)))
    .map((x) => ({ id: c.store.perLevel ? x.id.split('|').at(-1) : x.id, name: x.name })).filter((x) => !(x.id in have));
}
// a field as the page sees it: no code, only what to draw
const schema = (f, e0) => Object.fromEntries(Object.entries({ k: f.k, name: f.name, type: f.type, min: f.min, max: f.max, step: f.step ?? (f.type === 'number' ? 1 : undefined), unit: f.unit, int: f.int, of: f.of, about: f.about, options: f.options, reach: f.reach, most: f.most, people: f.people ? true : undefined }).filter(([, v]) => v !== undefined));

/**
 * What can be set in this game, from every component's declaration: [{ id, name, about, base, module, fields,
 * entries: [{ id, name, note, fields (the keys shown for it), values, defaults (the base's, where there is one),
 * names (counts: key → name), add (counts: key → [{ id, name }] that can be added) }] }]. Only components with
 * entries in this game. game null: the base (every kind's and module's defaults).
 */
export function configOf(name, game, opts = {}) {
  const ctx = contextOf(name, game, opts);
  return ctx.components.map((c) => {
    const st = storeOf(c, ctx);
    if (ctx.base && !c.defaults) return null;
    const entries = st.ids().map((id) => entry(c, ctx, id)).filter(Boolean).map((e) => {
      const fs = c.fields.filter((f) => shown(f, e, ctx));
      const values = {}; const defaults = {}; const names = {}; const add = {};
      for (const f of fs) {
        values[f.k] = r2(valueOf(f, e, ctx));
        if (f.type === 'counts') { names[f.k] = Object.fromEntries(Object.keys(values[f.k] || {}).map((key) => [key, keyName(f, e, ctx, key)])); add[f.k] = ctx.base ? [] : addable(f, e, ctx); } else if (c.defaults) defaults[f.k] = r2(valueOf(f, { ...e, obj: {}, now: e.base }, ctx));
      }
      // a value that is only a stand-in (the pack has nothing for it yet): what is missing, for the page to say
      const standins = Object.fromEntries(fs.filter((f) => f.standin).map((f) => [f.k, f.standin(e, ctx)]).filter(([, w]) => w));
      return { id: e.id, name: e.name, note: c.note?.(e, ctx) || '', fields: fs.map((f) => f.k), values, defaults, names, add, standins, ...(c.view ? { view: c.view(e, ctx) } : {}) };
    }).filter((e) => e.fields.length); // an entry with nothing of it to set (a body drawn by code) is not shown
    if (!entries.length) return null;
    // what a field of type clip picks from: the pack's clips and their lengths, once per component
    const sources = c.fields.some((f) => f.type === 'clip') ? { clips: CLIPS } : undefined;
    return { id: c.id, name: c.name, about: c.about || '', base: c.base || null, module: !!c.module, fields: c.fields.map(schema), entries, ...(sources ? { sources } : {}) };
  }).filter(Boolean);
}

// ------------------------------------------------------------ the same, for an AI to read (SU.13)

// The user, 12-15: "配置大部分作用还是需要作为优质上下文给其他ai去获取信息并能够合理修改，而对于人来说则是放开应该放开的".
// What a game can be set to, written out for a model: each component, what it is, each field's meaning, kind and
// range, and this game's values (where they differ from the base, the base's too). remake.js puts it in the
// chat's prompt; `glf act config <game>` prints it for any other AI. A field with people: true is also on the
// studio's page; the rest is only here.
const unitOf = (f) => (f.unit || '').trim();
function kindText(f, ctx) {
  if (f.type === 'number') return `数 ${f.min}～${f.max}${unitOf(f) ? ` ${unitOf(f)}` : ''}${f.int ? '，整数' : ''}`;
  if (f.type === 'counts') return `每样几个（${f.min}～${f.max}，整数），key 是${f.of ? `「${ctx.comp(f.of)?.name || f.of}」的编号` : '这一条里的编号'}`;
  if (f.type === 'text') return `字，最多 ${f.max || 16} 个`;
  if (f.type === 'color') return '颜色 #rrggbb';
  if (f.type === 'choice') return `只能是 ${f.options.map((o) => `${o.id}（${o.name}）`).join(' / ')}`;
  if (f.type === 'clip') return '动作库里的片段名（见最后的动作库）';
  if (f.type === 'boxes') return `[{"size":[x,y,z],"at":[x,y,z],"color":"#rrggbb"}]，1～${f.most || 12} 块，长宽高 ${f.min ?? 0.005}～${f.max ?? 3} 米，离挂点不超过 ${f.reach ?? 3} 米`;
  return f.type;
}
function valueText(f, v, e, ctx) {
  if (v == null || v === '') return '原样';
  if (f.type === 'counts') return Object.entries(v).map(([key, n]) => { const nm = keyName(f, e, ctx, key); return `${key}${nm !== key ? `（${nm}）` : ''} ${n}`; }).join('、') || '没有';
  if (f.type === 'boxes') return JSON.stringify(v.map((b) => ({ size: b.size.map(r2), at: b.at.map(r2), color: b.color })));
  if (f.type === 'number') return `${r2(v)}`;
  return String(v);
}
/** This game's configuration as text for a model: what can be set, what it means, what it is now. */
export function aiContext(name, game, opts = {}) {
  const ctx = contextOf(name, game, opts);
  const out = ['能配的东西：每样都用 {"op":"set","of":组件,"id":条目,"k":字段,"v":新值} 改（“每样几个”的字段要加 "key":那一样的编号）。只改这一局；值要在范围里，越界会被退回。'];
  let clips = false;
  for (const c of ctx.components) {
    const st = storeOf(c, ctx);
    const es = st.ids().map((id) => entry(c, ctx, id)).filter(Boolean).map((e) => ({ e, fs: c.fields.filter((f) => shown(f, e, ctx)) })).filter((x) => x.fs.length);
    if (!es.length) continue;
    const used = c.fields.filter((f) => es.some((x) => x.fs.includes(f)));
    if (used.some((f) => f.type === 'clip')) clips = true;
    out.push('', `## ${c.id}：${c.name}。${c.about || ''}`);
    // fields that read the same (a body's states: each a clip) are said once
    const said = [];
    for (const f of used) {
      const how = `${kindText(f, ctx)}${f.about ? `；${f.about}` : ''}`;
      const same = said.find((x) => x.how === how);
      if (same) same.ks.push(`${f.k} ${f.name}`); else said.push({ how, ks: [`${f.k} ${f.name}`] });
    }
    out.push(`字段：${said.map((x) => `${x.ks.join('、')}（${x.how}）`).join('；')}`);
    for (const { e, fs } of es) {
      const vals = fs.filter((f) => { const v = valueOf(f, e, ctx); return v != null && v !== ''; }).map((f) => {
        const v = valueOf(f, e, ctx);
        const b = c.defaults && f.type !== 'counts' ? valueOf(f, { ...e, obj: {}, now: e.base }, ctx) : undefined;
        const diff = b !== undefined && JSON.stringify(r2(b)) !== JSON.stringify(r2(v)) ? `（底座 ${valueText(f, b, e, ctx)}）` : '';
        return `${f.k}=${valueText(f, v, e, ctx)}${diff}`;
      });
      const note = c.note?.(e, ctx);
      out.push(`- ${e.id}${e.name !== e.id ? `（${e.name}）` : ''}${note ? `［${note}］` : ''}：${vals.join('；')}`);
    }
  }
  if (clips) out.push('', `动作库（片段名 秒数）：${Object.entries(CLIPS).map(([k, d]) => `${k} ${r2(d)}`).join('、')}`);
  return out.join('\n');
}

// ------------------------------------------------------------ the one change: set a value

const show = (f, v) => (v == null || v === '' ? '原样' : f.type === 'number' ? `${r2(v)}${f.unit || ''}` : f.type === 'choice' ? f.options.find((o) => o.id === v)?.name || v : f.type === 'boxes' ? `${v.length} 块方块` : String(v));
const vec = (a, lo, hi) => Array.isArray(a) && a.length === 3 && a.every((x) => typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi);
function wrong(f, v, ctx) {
  if (f.type === 'number' || f.type === 'counts') {
    if (typeof v !== 'number' || !Number.isFinite(v)) return `${f.name}要是数`;
    if ((f.int || f.type === 'counts') && !Number.isInteger(v)) return `${f.name}要是整数`;
    if ((f.min != null && v < f.min) || (f.max != null && v > f.max)) return `${f.name}要在 ${f.min} 到 ${f.max} 之间`;
  } else if (f.type === 'text') {
    if (typeof v !== 'string' || !v.trim() || v.trim().length > (f.max || 16)) return `${f.name}要是 1 到 ${f.max || 16} 个字`;
  } else if (f.type === 'color') {
    if (!/^#[0-9a-f]{6}$/i.test(String(v))) return `${f.name}要是颜色（#rrggbb）`;
  } else if (f.type === 'choice') {
    if (!f.options.some((o) => o.id === v)) return `${f.name}只能是 ${f.options.map((o) => o.name).join('、')}`;
  } else if (f.type === 'clip') {
    if (!ctx.clips.includes(v)) return `动作库里没有「${v}」这段`;
  } else if (f.type === 'boxes') {
    if (!Array.isArray(v) || !v.length || v.length > (f.most || 12)) return `${f.name}要有 1 到 ${f.most || 12} 块`;
    for (const b of v) {
      if (!vec(b?.size, f.min ?? 0.005, f.max ?? 3)) return `${f.name}每块的长宽高要在 ${f.min ?? 0.005} 到 ${f.max ?? 3} 米之间`;
      if (!vec(b?.at, -(f.reach ?? 3), f.reach ?? 3)) return `${f.name}每块离挂点不能超过 ${f.reach ?? 3} 米`;
      if (!/^#[0-9a-f]{6}$/i.test(String(b?.color))) return `${f.name}每块要有颜色（#rrggbb）`;
    }
  } else return `${f.name}：不认识的类型 ${f.type}`;
  return null;
}

/**
 * Sets one value in the game (changed in place; remake.js applies it on a copy): { said } or { why }.
 * ctx: contextOf(name, game) of that game; ctx.added collects what must be reached (foes put somewhere new).
 */
export function setValue(ctx, ch) {
  if (ch.scope && ch.scope !== 'game') return { why: '改底座（所有游戏都变）要提交进仓库，这一步还没做（SU.9）；现在只改这一局' };
  const c = ctx.comp(ch.of); if (!c) return { why: `没有「${ch.of}」这种能配的东西` };
  let e = entry(c, ctx, ch.id); if (!e) return { why: `${c.name}里没有「${ch.id}」` };
  const f = c.fields.find((x) => x.k === ch.k); if (!f) return { why: `${c.name}没有「${ch.k}」这一项` };
  if (!shown(f, e, ctx)) return { why: `${e.name}没有${f.name}可改` };
  let v = f.type === 'text' ? String(ch.v ?? '').trim() : ch.v;
  // Either the menu id or its declared data value can be used in a change.
  // Never coerce arbitrary strings to booleans (in particular, "no").
  if (f.type === 'choice') v = f.options.find((o) => Object.hasOwn(o, 'value') && o.value === v)?.id ?? v;
  if (f.type === 'boxes' && Array.isArray(v)) v = v.map((b) => ({ size: b.size.map(Number), at: b.at.map(Number), color: String(b.color) }));
  const bad = wrong(f, v, ctx); if (bad) return { why: `${e.name}：${bad}` };
  let old = valueOf(f, e, ctx); let what = f.name;
  if (f.type === 'counts') {
    if (ch.key == null) return { why: `${e.name}的${f.name}：要说改哪一样` };
    const key = String(ch.key);
    if (!(key in (old || {})) && !addable(f, e, ctx).some((x) => x.id === key)) return { why: `${e.name}的${f.name}里不能有「${key}」` };
    what = `${f.name}（${keyName(f, e, ctx, key)}）`; old = old?.[key] ?? 0;
    if (old === v) return { why: `${e.name}本来就是 ${v}` };
    ch = { ...ch, key };
  }
  if (f.set) {
    const r = f.set(e, v, ctx, ch.key);
    if (r?.why) return r;
    if (typeof r === 'string') return { said: r };
  } else {
    e.write()[f.k] = f.type === 'text' ? v.slice(0, f.max || 16) : v;
  }
  e = entry(c, ctx, ch.id) || e;
  if (f.type === 'boxes') {
    // which boxes changed, in words: a look's boxes are many numbers, the line says which ones
    const was = old || []; const n = v.filter((x, i) => JSON.stringify(x) !== JSON.stringify(was[i])).length;
    const more = v.length - was.length;
    const how = [more > 0 ? `多了 ${more} 块` : more < 0 ? `少了 ${-more} 块` : '', n - Math.max(0, more) > 0 ? `改了 ${n - Math.max(0, more)} 块` : ''].filter(Boolean).join('，');
    return { said: `${c.name}·${e.name}的${f.name}：${how || '没变'}` };
  }
  return { said: `${e.name === c.name ? c.name : `${c.name}·${e.name}`}的${what}：${show(f, old)} → ${show(f, v)}` };
}

/** What is wrong with the game as a whole, by each component's own check (a clip not in the pack, a bad socket). */
export function checksOf(name, game, opts = {}) {
  const ctx = contextOf(name, game, opts);
  return ctx.components.flatMap((c) => (c.check ? c.check(ctx) : []));
}
