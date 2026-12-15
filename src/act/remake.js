// One sentence changes the game, with the model (样板关 SP.19, docs/22 §4, docs/20 §8-9). A sentence in
// the chat is sent to the model with what the game has (its places, foes, items, bounties, by name); the
// model answers with changes over four layers, and what it cannot do yet:
//   numbers      { op: 'kind', id, ...hp/speed/dmg/notice }      a kind of foe made weaker or stronger
//                { op: 'price', item, value }
//   mechanics    { op: 'kind', id, base, name, scale, color, ... } a new kind of foe from an old one's parts
//                { op: 'swap', level, from, to }                  every foe of one kind there is of another
//   play         { op: 'waves', level, place, phase, waves: [[kinds], ...], gold }   hold a place (mods/waves.js)
//                { op: 'critters', id, name, level, places, n, base?, color?, bounty? } creatures to catch (mods/catch.js)
//                { op: 'foes', level, place, phase?, types }      more foes somewhere
//   world        { op: 'theme', levels, colors?, sky?, tint?, weather? }  the ground's colours, sky, snow (view.js)
//                { op: 'rename', level, place?, name }            a place or a level called something else
//   by hand (the studio's data page, SU.6; same apply, check and save as the model's):
//                { op: 'quest', quest, n?, gold? }                a bounty asks n (and takes n), pays gold
//                { op: 'stock', person, item, n }                 a merchant has n of an item (0: no longer sells it)
//                { op: 'loot', table, rolls?, entry?, w? }        a loot table rolls so many times; an entry's weight
//                { op: 'count', level, phase?, type, n }          so many foes of a kind there (phase null: those with
//                                                                 none; left out: any) (more: placed by the
//                                                                 ones there; fewer: the last ones placed go)
// Then, before anything is kept, the changed game is checked (every name right, every level builds) and
// played through by the solver (unlock.js): it must still be finishable and what was added must be reached.
// What is wrong goes back to the model, up to twice. Kept in the browser with its undo (edit.js's store).
import { FOES } from './combat.js';
import { itemTable } from './items.js';
import { checkQuests } from './quests.js';
import { buildLevel } from './level.js';
import { solveGame } from './unlock.js';
import { writeEdits } from './edit.js';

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
// what a level is called: its title, or the name of the gate that leads there (the first level: 外港岛)
export function labelOf(name, game, id) {
  const levels = levelsOf(name, game); const spec = levels[id];
  if (spec.title) return spec.title;
  if (id === name) return '外港岛';
  for (const s of Object.values(levels)) { const g = (s.pieces || []).find((p) => p.kind === 'gate' && p.to === id && p.name); if (g) return g.name.replace(/^(出海：|登上|去)/, ''); }
  return spec.name || id;
}
const kindName = (game, id) => game.camp.foeKinds?.[id]?.name || FOES[id]?.name || id;

/** What the game has, for the model: short, by name. */
export function describe(name, game) {
  const levels = levelsOf(name, game);
  const kinds = { ...Object.fromEntries(Object.entries(FOES).filter(([k]) => k !== 'dummy').map(([k, v]) => [k, { name: v.name, hp: v.hp, speed: v.speed }])) };
  for (const [k, v] of Object.entries(game.camp.foeKinds || {})) kinds[k] = { name: v.name || kindName(game, v.base), base: v.base, ...(v.critter ? { critter: true } : {}) };
  return {
    levels: Object.entries(levels).map(([id, s]) => {
      const foes = {};
      for (const p of s.pieces || []) if (p.kind === 'foe') { const k = `${p.phase || '全天'}:${p.type}`; foes[k] = (foes[k] || 0) + 1; }
      return { id, name: labelOf(name, game, id), phases: phasesOf(s), places: placesOf(s).map((p) => p.name), foes, ...(s.weather ? { weather: s.weather } : {}), ...(s.theme ? { theme: s.theme } : {}) };
    }),
    foeKinds: kinds,
    items: (game.camp.items || []).map((i) => ({ id: i.id, name: i.name, value: i.value })),
    bounties: (game.camp.quests || []).map((q) => ({ id: q.id, name: q.name })),
    people: placesOf(game.camp).filter((p) => p.person).map((p) => ({ id: p.id, name: p.name })),
  };
}

// ------------------------------------------------------------ changes → a new game, said in words

// a free spot near a place: not inside a building, not under water, about level with the place
function spotsNear(spec, phase, at, n, [r0, r1] = [2.5, 6]) {
  let level;
  try { level = buildLevel(spec, { phase }); } catch { return []; }
  const gy = (x, z) => level.groundAt?.(x, z) ?? 0;
  const y0 = gy(at[0], at[2]);
  const blocked = (x, z) => {
    for (const s of level.solids) {
      if (s.shape === 'box') {
        const c = Math.cos(-(s.yaw || 0)); const sn = Math.sin(-(s.yaw || 0));
        const dx = x - s.at[0]; const dz = z - s.at[2];
        const lx = dx * c + dz * sn; const lz = -dx * sn + dz * c;
        if (Math.abs(lx) < s.half[0] + 0.8 && Math.abs(lz) < s.half[2] + 0.8 && s.at[1] + s.half[1] * 2 > gy(x, z) + 0.4) return true;
      } else if (s.shape === 'cyl' && Math.hypot(x - s.at[0], z - s.at[2]) < s.r + 0.8) return true;
    }
    for (const w of level.waters) if (x > w.min[0] && x < w.max[0] && z > w.min[2] && z < w.max[2] && w.max[1] > gy(x, z)) return true;
    return Math.abs(gy(x, z) - y0) > 1.2 || gy(x, z) < -0.3;
  };
  const out = [];
  for (let r = r0; r <= r1 && out.length < n; r += 1.5) {
    for (let i = 0; i < 12 && out.length < n; i++) {
      const a = (i / 12) * Math.PI * 2 + r;
      const x = at[0] + Math.cos(a) * r; const z = at[2] + Math.sin(a) * r;
      if (!blocked(x, z) && out.every((p) => Math.hypot(p[0] - x, p[2] - z) > 1.6)) out.push([+x.toFixed(2), 0, +z.toFixed(2)]);
    }
  }
  return out;
}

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
      if (c.color) k.look = { ...(k.look || {}), color: String(c.color) };
      camp.foeKinds[c.id] = k;
      const nm = k.name || kindName(g, base);
      const parts = [...['hp', 'speed', 'notice'].filter((f) => c[f] != null).map((f) => `${{ hp: '血', speed: '速度', notice: '视野' }[f]} ${c[f]}`), ...(c.dmg != null ? [`伤害 ×${c.dmg}`] : []), ...(c.scale ? [`个子 ×${c.scale}`] : [])];
      said.push(was || FOES[c.id] ? `${nm}：${parts.join('，') || '样子变了'}` : `新的敌人「${nm}」（从${kindName(g, base)}改来）${parts.length ? `：${parts.join('，')}` : ''}`);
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
        if (at.spec.waves) return { why: `${L(at.id)}已经有一处要守的地方了` };
        const waves = (c.waves || []).slice(0, 5).map((w) => (w || []).slice(0, 6));
        if (!waves.length || !waves.every((w) => w.length && w.every(kindOk))) return { why: '守城要写每一波来什么敌人（现有的种类）' };
        const spots = spotsNear(at.spec, phase, pl.at, Math.max(...waves.map((w) => w.length)), [7, 12]);
        if (spots.length < Math.max(...waves.map((w) => w.length))) return { why: `${pl.name}周围放不下一波敌人` };
        const gold = Number.isInteger(c.gold) && c.gold >= 0 && c.gold <= 500 ? c.gold : 50;
        at.spec.waves = { at: [pl.at[0], pl.at[2]], r: 12, gap: 4, gold, name: pl.name, phase, flag: `held:${at.id}` };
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
    } else if (c.op === 'quest') {
      const q = camp.quests.find((x) => x.id === c.quest || x.name === c.quest);
      if (!q) return { why: `没有叫「${c.quest}」的悬赏` };
      const parts = [];
      if (c.n != null) {
        if (!(Number.isInteger(c.n) && c.n >= 1 && c.n <= 50)) return { why: '悬赏要的数量是 1 到 50 的整数' };
        if (q.goal?.n == null) return { why: `「${q.name}」没有数量可改` };
        const take = (q.reward || []).find((r) => r.take && r.take === q.goal.has);
        parts.push(`要 ${q.goal.n} → ${c.n}`); q.goal.n = c.n; if (take) take.n = c.n;
      }
      if (c.gold != null) {
        if (!(Number.isInteger(c.gold) && c.gold >= 0 && c.gold <= 5000)) return { why: '赏金是 0 到 5000 的整数' };
        const earn = (q.reward ||= []).find((r) => r.earn != null);
        parts.push(`赏 ${earn?.earn ?? 0} → ${c.gold} 金`);
        if (earn) earn.earn = c.gold; else q.reward.push({ earn: c.gold });
      }
      if (!parts.length) return { why: `「${q.name}」什么也没改` };
      said.push(`悬赏「${q.name}」：${parts.join('，')}`);
    } else if (c.op === 'stock') {
      const people = Object.values(levels).flatMap((s) => (s.pieces || []).filter((p) => p.kind === 'person' && p.shop));
      const who = people.find((p) => p.id === c.person || p.name === c.person);
      if (!who) return { why: `没有叫「${c.person}」的商人` };
      const it = camp.items.find((i) => i.id === c.item || i.name === c.item);
      if (!it) return { why: `没有叫「${c.item}」的东西` };
      if (!(Number.isInteger(c.n) && c.n >= 0 && c.n <= 99)) return { why: '货的数量是 0 到 99 的整数' };
      const stock = (who.shop.stock ||= []); const row = stock.find((x) => x.item === it.id);
      if (!row && !c.n) return { why: `${who.name}本来就不卖${it.name}` };
      if (!c.n) { stock.splice(stock.indexOf(row), 1); said.push(`${who.name}不再卖${it.name}`); } else if (row) { said.push(`${who.name}的${it.name}：${row.n} → ${c.n} 个`); row.n = c.n; } else { stock.push({ item: it.id, n: c.n }); said.push(`${who.name}开始卖${it.name}（${c.n} 个）`); }
    } else if (c.op === 'loot') {
      const tables = Object.values(levels).flatMap((s) => s.loot || []);
      const t = tables.find((x) => x.id === c.table);
      if (!t) return { why: `没有叫「${c.table}」的掉落表` };
      const parts = [];
      if (c.rolls != null) { if (!(Number.isInteger(c.rolls) && c.rolls >= 1 && c.rolls <= 6)) return { why: '掉几次是 1 到 6 的整数' }; parts.push(`掉 ${t.rolls ?? 1} → ${c.rolls} 次`); t.rolls = c.rolls; }
      if (c.entry != null) {
        const e = t.entries?.[c.entry]; if (!e) return { why: `掉落表 ${t.id} 没有第 ${c.entry + 1} 条` };
        if (!(Number.isInteger(c.w) && c.w >= 0 && c.w <= 20)) return { why: '权重是 0 到 20 的整数' };
        const what = e.item ? (camp.items.find((i) => i.id === e.item)?.name || e.item) : e.gold ? '钱' : '什么也不掉';
        parts.push(`${what}的权重 ${e.w ?? 1} → ${c.w}`); e.w = c.w;
      }
      if (!parts.length) return { why: `掉落表 ${t.id} 什么也没改` };
      said.push(`掉落表「${t.id}」：${parts.join('，')}`);
    } else if (c.op === 'count') {
      const at = lv || lvOf(name);
      if (!kindOk(c.type)) return { why: `没有 ${c.type} 这种敌人` };
      if (!(Number.isInteger(c.n) && c.n >= 0 && c.n <= 30)) return { why: '敌人的数量是 0 到 30 的整数' };
      const anyPhase = c.phase === undefined; // null: the ones there at every hour (no phase of their own)
      const here = (p) => p.kind === 'foe' && p.type === c.type && (anyPhase || (p.phase || null) === c.phase) && !p.wave && !p.catch;
      const now = at.spec.pieces.filter(here);
      if (c.n === now.length) return { why: `${L(at.id)}本来就是 ${c.n} 个${kindName(g, c.type)}` };
      if (c.n < now.length) {
        const gone = new Set(now.slice(c.n).map((p) => p.id));
        at.spec.pieces = at.spec.pieces.filter((p) => !gone.has(p.id));
      } else {
        const by = now[0] || at.spec.pieces.find((p) => p.kind === 'foe' && !p.wave && !p.catch && (anyPhase || (p.phase || null) === c.phase));
        if (!by) return { why: `${L(at.id)}${c.phase ? PHASE[c.phase] : ''}没有敌人，不知道放在哪；先用“在某处加敌人”` };
        const want = c.n - now.length;
        const spots = spotsNear(at.spec, c.phase || at.spec.phase || 'day', by.at, want, [2.5, 9]);
        if (spots.length < want) return { why: `${L(at.id)}那里放不下 ${want} 个${kindName(g, c.type)}` };
        for (const s of spots) { const id = uid(at.spec, `add-${c.type}`); at.spec.pieces.push({ ...by, id, type: c.type, at: [s[0], by.at[1], s[2]] }); added.foes.push({ lv: at.id, id }); }
      }
      said.push(`${L(at.id)}${c.phase ? PHASE[c.phase] : ''}的${kindName(g, c.type)}：${now.length} → ${c.n} 个`);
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
  for (const [id, spec] of Object.entries(levels)) for (const ph of phasesOf(spec)) { try { buildLevel(id === name ? spec : { ...spec, foeKinds: { ...(game.camp.foeKinds || {}), ...(spec.foeKinds || {}) } }, { phase: ph }); } catch (e) { out.push(`${labelOf(name, game, id)}（${PHASE[ph]}）建不起来：${e.message}`); } }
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
能改四层：数值（敌人的血/速度/伤害倍数/视野，价格）、机制（新的敌人种类，从现有种类改出来；把一种敌人换成另一种）、玩法组合（守城：一处地方分几波来敌人；捉精灵：会跑的小生物，打晕了按 F 捉；在某处加敌人）、世界（地面颜色、天色、下雪，地方改名）。
改动的写法（只能用这些）：
{"op":"kind","id":"新种类编号或现有编号","base":"现有种类编号","name":"名字","hp":数,"speed":数,"dmg":伤害倍数,"notice":视野米数,"scale":个子倍数,"color":"#rrggbb"}
{"op":"swap","level":"地方编号或all","from":"种类","to":"种类","phase":"day|night 可省"}
{"op":"foes","level":"地方编号","place":"地方里的位置名","phase":"day|night","types":["种类",...]}
{"op":"waves","level":"地方编号","place":"位置名","phase":"day|night","waves":[["种类",...],[...]],"gold":数}
{"op":"critters","id":"英文编号","name":"名字","level":"地方编号","places":["位置名",...],"phase":"day|night","n":只数,"color":"#rrggbb","bounty":{"who":"给悬赏的人的编号","n":只数,"gold":数}}
{"op":"theme","levels":"all或[地方编号]","colors":{"sand":"#","grass":"#","rock":"#","low":"#","path":"#","stone":"#"},"sky":"#rrggbb","tint":"#rrggbb","weather":"snow"}
{"op":"rename","level":"地方编号","place":"位置名，省略就是改地方本身的名字","name":"新名字"}
price：{"op":"price","item":"物品编号","value":整数}
规则：从玩家想要的感觉出发，往往要几层一起改（比如“夜里改成守城”= 夜里在镇上一处地方分三波来敌人，最后一波强一些，守住有赏）。不要拿掉已有的东西，游戏要还能通关。做不出来的（比如新的建筑、新的动作、新的天气）写进 cannot，不要硬凑。
只回一个 JSON：{"said":["给玩家看的一句话改了什么",...],"changes":[...],"cannot":["做不出来的，一句话一条"]}`;

export const firstPrompt = (name, game, text) => `游戏现在有：\n${JSON.stringify(describe(name, game))}\n\n玩家说：「${text}」`;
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
 * Changes made by hand (the studio's data page, SU.6), kept like a sentence: applied, checked, played through,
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
