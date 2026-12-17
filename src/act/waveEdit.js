// The model gets a short view. A view is never a replacement for spawn anchors, routes or hand-placed foes.
import { spotsNear } from './level.js';
import { checkTable } from './spawns.js';

const hand = (p) => p.kind === 'foe' && p.wave != null;
const entrances = (s) => s.pieces.filter((p) => p.kind === 'spawner');
const numbered = (s) => [...new Set(s.pieces.filter(hand).map((p) => p.wave))].sort((a, b) => a - b);
const phaseOf = (s) => s.waves?.phase || s.phase || 'day';

export function waveSummary(s) {
  if (!s.waves) return null;
  const points = entrances(s);
  const ref = (id) => {
    const p = points.find((x) => x.id === id);
    // Plain holds used to take place names. A named view and the actual mouth of a lane may be metres apart.
    return !s.line && p?.name && points.filter((x) => x.name === p.name || x.id === p.name).length === 1 ? p.name : id;
  };
  const rows = s.waves.table ? s.waves.table.map(({ budget, kinds, from, spare, boss }) => ({
    budget, kinds: [...kinds], ...(from ? { from: from.map(ref) } : {}), ...(spare != null ? { spare } : {}), ...(boss ? { boss } : {}),
  })) : numbered(s).map((n) => s.pieces.filter((p) => hand(p) && p.wave === n).map((p) => p.type));
  return { place: s.waves.name || '', phase: phaseOf(s), waves: rows,
    ...(points.length ? { entrances: points.map(({ id, name, lane }) => ({ id, name, lane })) } : {}) };
}

function single(s, c) {
  const rows = s.waves?.table ? structuredClone(s.waves.table) : waveSummary(s)?.waves;
  const i = c.n - 1;
  if (!Number.isInteger(c.n) || !rows?.[i]) throw new Error(`找不到第 ${c.n} 波`);
  if (Array.isArray(rows[i])) {
    if (!Array.isArray(c.kinds) || ['budget', 'from', 'spare', 'boss'].some((k) => k in c)) throw new Error('手摆的一波用 kinds 写这一波的敌人');
    rows[i] = c.kinds;
  } else {
    const keys = ['budget', 'kinds', 'from', 'spare', 'boss'].filter((k) => k in c);
    if (!keys.length) throw new Error('没写要改这一波的哪一项');
    for (const k of keys) rows[i][k] = c[k];
  }
  return rows;
}

// Keeping the earlier draw costs lets the following waves draw their original enemies on *each* night.
const draws = (w) => ({ budget: w.budget, kinds: w.kinds, spare: w.spare || 0 });

function setTable(s, w, rows, c, ctx) {
  const { phase, places, uid, known, kindOf } = ctx;
  const points = entrances(s);
  const sid = (ref) => {
    const id = points.find((p) => p.id === ref);
    const same = points.filter((p) => p.name === ref);
    if (!id && same.length > 1) throw new Error(`有同名刷怪点「${ref}」，请写编号`);
    const p = id || same[0];
    if (p) {
      if (p.phase && p.phase !== phase) throw new Error(`这个时段没有刷怪点「${ref}」`);
      if (s.line && !p.lane) throw new Error(`刷怪点「${ref}」没有路线`);
      return p.id;
    }
    const lane = s.line?.lanes.find((l) => l.id === ref);
    if (s.line && !lane) throw new Error(`没有带路线的刷怪点「${ref}」，请用刷怪点或路线编号`);
    const pl = lane ? { id: lane.id, name: lane.name || lane.id, at: [lane.path[0][0], 0, lane.path[0][1]] } : places(ref);
    if (!pl) throw new Error(`没有叫「${ref}」的地方，敌人没处来`);
    const point = { ground: true, kind: 'spawner', id: uid(s, 'spawn-' + (String(pl.id).replace(/[^a-z0-9-]/gi, '') || 'in')),
      name: pl.name, at: [pl.at[0], 0, pl.at[2]], ...(lane ? { lane: lane.id } : {}), ...(w.phase ? { phase } : {}) };
    points.push(point); s.pieces.push(point);
    return point.id;
  };
  const sources = new Map();
  const resolve = (ref) => {
    if (!sources.has(ref)) sources.set(ref, sid(ref));
    return sources.get(ref);
  };
  const table = rows.map((r, i) => {
    const before = s.waves?.table?.[i];
    const from = r.from ?? c.from ?? before?.from;
    if (from != null && !Array.isArray(from)) throw new Error('from 要列出刷怪点');
    if (!from?.length && !before && !points.length) throw new Error('守城的波次表要写敌人从哪儿来（from：位置名）');
    const row = { ...before, budget: r.budget, kinds: r.kinds, ...(from ? { from: from.map(resolve) } : {}) };
    for (const key of ['boss', 'spare']) {
      if (r[key] != null) row[key] = r[key];
      else delete row[key];
    }
    if (before && i < rows.length - 1) {
      const base = w.draws?.[i] || draws(before);
      if (JSON.stringify(draws(row)) !== JSON.stringify(base)) (w.draws ||= {})[i] = base;
      else if (w.draws) delete w.draws[i];
    }
    return row;
  });
  if (w.draws) {
    for (const i of Object.keys(w.draws)) if (+i >= rows.length - 1) delete w.draws[i];
    if (!Object.keys(w.draws).length) delete w.draws;
  }
  const bad = checkTable(table, points.filter((p) => !p.phase || p.phase === phase), { known, kindOf });
  if (bad.length) throw new Error('守城的波次表：' + bad.join('；'));
  s.pieces = s.pieces.filter((p) => !hand(p));
  w.table = table;
  const name = (id) => points.find((p) => p.id === id)?.name || id;
  return table.map((r) => `${r.kinds.map(ctx.label).join('/')}共 ${r.budget} 份，从${r.from?.length ? r.from.map(name).join('、') : '各处'}来${r.spare ? `，打得轻松再多 ${r.spare} 份` : ''}${r.boss ? `，首领${ctx.label(r.boss)}压阵` : ''}`);
}

function setHand(s, w, rows, moved, { phase, uid, known, label }) {
  if (!rows.every((r) => r.length && r.every(known))) throw new Error('守城要写每一波来什么敌人（现有的种类）');
  const ns = numbered(s);
  const old = ns.map((n) => s.pieces.filter((p) => hand(p) && p.wave === n));
  const slots = old.slice().sort((a, b) => b.length - a.length)[0] || [];
  const keep = new Set();
  const need = Math.max(...rows.map((r) => r.length));
  const spots = !s.line && (moved || rows.some((r, i) => r.length > (old[i]?.length || 0)))
    ? spotsNear(s, phase, [w.at[0], 0, w.at[1]], need, [7, 12]) : [];
  delete w.table; delete w.draws;
  rows.forEach((r, i) => r.forEach((type, j) => {
    const p = old[i]?.[j];
    if (p && !moved) {
      keep.add(p); p.type = type;
      if (phase !== phaseOf(s)) p.phase = phase;
      return;
    }
    const wave = ns[i] ?? (ns.at(-1) || 0) + i - ns.length + 1;
    const lane = s.line?.lanes[j % s.line.lanes.length];
    const slot = lane && slots[j];
    const at = slot?.at || (lane ? [lane.path[0][0] + 1.8 * Math.floor(j / s.line.lanes.length), 0, lane.path[0][1]] : spots[j]);
    if (!at) throw new Error(`${w.name}周围放不下一波敌人`);
    const foe = { ground: slot?.ground ?? true, kind: 'foe', id: uid(s, `wave${wave}-${type}`), type, at: [...at],
      yaw: slot?.yaw ?? 0, ...(w.phase ? { phase } : {}), wave, watch: false, ...(lane ? { lane: slot?.lane || lane.id } : {}) };
    keep.add(foe); s.pieces.push(foe);
  }));
  s.pieces = s.pieces.filter((p) => !hand(p) || keep.has(p));
  return rows.map((r) => r.map(label).join('+'));
}

/** Mutates only the private copy made by apply(). Errors discard that copy. */
export function editWaves(s, id, c, ctx) {
  const { phase, places } = ctx; const was = s.waves;
  const rows = c.op === 'wave' ? single(s, c) : c.waves;
  if (!Array.isArray(rows) || !rows.length) throw new Error('守城至少要有一波');
  const manual = rows.every(Array.isArray);
  if (!manual && !rows.every((r) => r && typeof r === 'object' && !Array.isArray(r))) throw new Error('守城的波次表每一波都要写成 {"budget":…,"kinds":[…],"from":[…]}');
  const moved = !was || (c.place != null && c.place !== (was.name || ''));
  const w = { ...(was || { r: 12, gap: 4, gold: 50, flag: `held:${id}` }) };
  if (moved) {
    const pl = places(c.place);
    if (!pl) throw new Error(`没有叫「${c.place}」的地方`);
    if (s.line && was) throw new Error('移动守点还要一起改守线和路线，不能只挪触发点');
    w.at = [pl.at[0], pl.at[2]]; w.name = pl.name;
  }
  if (!was || phase !== phaseOf(s)) w.phase = phase;
  if (c.gold != null) {
    if (!Number.isInteger(c.gold) || c.gold < 0) throw new Error('守住后的金币要写非负整数');
    w.gold = c.gold;
  }
  const words = manual ? setHand(s, w, rows, moved, ctx) : setTable(s, w, rows, c, ctx);
  s.waves = w;
  return c.op === 'wave' ? `第 ${c.n} 波改为${words[c.n - 1]}`
    : `要守住${w.name || '这里'}：敌人分 ${rows.length} 波来（${words.join(' → ')}），守住得 ${w.gold ?? 0} 金`;
}
