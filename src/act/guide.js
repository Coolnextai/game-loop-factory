// The way and the map (样板关 SP.13; P1 "不迷路", P3): what the player is to do next and where, and a
// picture of the level seen from above for the minimap and the map panel. Both are worked out from the
// level and the world as they are, so a level made by a sentence gets them for nothing.
//
// nextThing({ level, world, quests }) → { text, at: [x, y, z] | null, why } | null
//   quests: the level's bounty list; a bounty may say where it is done and when:
//     where: a spot's id, a foe's id, or [x, z]       (the map marks it)
//     phase: 'night' | 'day'                         (it can only be done then; the way there is a boat)
//     way: [level names]                             (where in the game: the levels walked through to its
//                                                     place, in order; away from it the guide points at the
//                                                     open gate one step along, and back the other way when
//                                                     it is done; 样板关 SP.16, the keep is three levels in)
//   In this order: a bounty done → back to whoever gave it; a bounty taken → where it is done (or the
//   boat that takes the hero there, at the wrong time of day); none taken → whoever gives bounties; then a
//   gate that has just opened. why: 'turn-in' | 'go' | 'boat' | 'take' | 'gate'.
//
// mapPicture(level, { size }) → { w, h, data (RGBA, row by row), toPx(x, z), toWorld(px, py), x0, z0, span }
//   north up and east on the right, as every game's map. In this world north is +z and EAST IS -x: the view is
//   three.js's, where facing +z the -x side is on the right, so a level's text that says east means -x (the
//   lighthouse at x -76 is on the east cliffs); the map is never a mirror of what the player sees; the terrain by height and slope, roads and paving,
//   the sea, and every solid's footprint, the taller drawn over the lower.
import { RAID } from './mods/raid.js';
import { test } from './rules.js';

const envOf = (world) => ({ state: world.state, bag: world.bag });
const holds = (c, world) => !c || test(c, envOf(world));

function placeOf(level, where) {
  if (!where) return null;
  if (Array.isArray(where)) {
    const t = level.terrains?.[0]; const y = t ? t.heightAt(where[0], where[1]) : 0;
    return [where[0], y, where[1]];
  }
  const s = level.spots.find((x) => x.id === where); if (s) return s.at;
  const f = (level.foes || []).find((x) => x.id === where); if (f) return f.at;
  return null;
}
const stateOf = (world, id) => world.state.quests?.[id]?.state || 'offered';
// an open gate in this level one step along a bounty's way (toward its place), or back toward the camp
function gateAlong(level, world, way, back) {
  const gates = level.spots.filter((s) => s.kind === 'gate' && s.to && holds(s.when, world)); // a restart gate (the helm) leads nowhere on a way
  if (!back) {
    const i = way.indexOf(level.name);
    const to = way[i + 1]; // i -1: not on the way yet, so its first level
    return to ? gates.find((g) => g.to === to) || null : null;
  }
  // back: the gate whose level is nearest the camp (one not on the way at all is the camp's side)
  let best = null; let bi = Infinity;
  for (const g of gates) { const i = way.indexOf(g.to); if (i < bi) { bi = i; best = g; } }
  return best && bi < way.indexOf(level.name) ? best : null;
}

export function nextThing({ level, world, quests: all = [] }) {
  const quests = all.filter((q) => !q.auto); // a set's pieces come by themselves
  const phase = level.phase || world.phase || 'day';
  const people = level.spots.filter((s) => s.kind === 'person' && s.quests?.length);
  const boards = level.spots.filter((s) => s.kind === 'board' && s.quests?.length);
  const giverOf = (id) => people.find((p) => p.quests.includes(id)) || null;
  const boatNow = level.spots.find((s) => s.kind === 'boat' && holds(s.when, world));
  const by = level.night?.by ?? RAID.by; // how one gets to it, in the game's own word (mods/raid.js)
  const viaBoat = (text) => (boatNow ? { text: `${text}：${by}${boatNow.name}`, at: boatNow.at, why: 'boat' } : { text, at: null, why: 'boat' });
  // a bounty done: hand it in
  for (const q of quests) {
    if (stateOf(world, q.id) !== 'ready') continue;
    const g = giverOf(q.id) || boards.find((b) => b.quests.includes(q.id));
    if (g) return { text: `${q.name}办好了：回去交给${g.name}`, at: g.at, why: 'turn-in' };
    const out = q.way?.length && gateAlong(level, world, q.way, true);
    if (out) return { text: `${q.name}办好了，回去交：走${out.name}`, at: out.at, why: 'turn-in' };
    return viaBoat(`${q.name}办好了，回去交`);
  }
  // a bounty taken: where it is done
  for (const q of quests) {
    if (stateOf(world, q.id) !== 'active') continue;
    if (q.phase && q.phase !== phase) return viaBoat(`${q.name}（${q.phase === 'night' ? '要等天黑' : '要等天亮'}）`);
    const at = placeOf(level, q.where);
    const g = !at && q.way?.length ? gateAlong(level, world, q.way, false) : null;
    if (g) return { text: `${q.name}：走${g.name}`, at: g.at, why: 'go' };
    return { text: q.name, at, why: 'go' };
  }
  // nothing taken: whoever gives bounties
  const open = quests.filter((q) => stateOf(world, q.id) === 'offered' && holds(q.when, world));
  if (open.length) {
    const g = people.find((p) => p.quests.some((id) => open.some((q) => q.id === id))) || boards.find((b) => b.quests.some((id) => open.some((q) => q.id === id)));
    if (g) return { text: `找${g.name}接悬赏`, at: g.at, why: 'take' };
  }
  // a story gate open now (one that had a condition)
  const story = level.spots.filter((s) => s.kind === 'gate' && s.when && holds(s.when, world));
  const gate = story.find((s) => s.restart) || story[0]; // the helm, once taken, before any other
  if (gate) return { text: `去${gate.name}`, at: gate.at, why: 'gate' };
  return null;
}

// --- the picture from above
const hex = (h) => { const n = parseInt(String(h || '#e4e7ea').replace('#', '').slice(0, 6), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const C = { sea: hex('#5c8fae'), deep: hex('#3f6f8f'), sand: hex('#e3d3a8'), grass: hex('#a9c48a'), rock: hex('#9a958c'), path: hex('#b89c70'), stone: hex('#bdb5a5'), low: hex('#8fa6a8') };

export function mapPicture(level, { size = 256 } = {}) {
  const T = level.terrains?.[0] || null;
  const boxes = level.solids.filter((s) => s.shape === 'box');
  const cyls = level.solids.filter((s) => s.shape === 'cyl');
  let x0; let z0; let x1; let z1;
  if (T) { x0 = T.x0; z0 = T.z0; x1 = T.x0 + (T.nx - 1) * T.cell; z1 = T.z0 + (T.nz - 1) * T.cell; } else {
    x0 = Math.min(...boxes.map((b) => b.at[0] - Math.hypot(b.half[0], b.half[2]))); x1 = Math.max(...boxes.map((b) => b.at[0] + Math.hypot(b.half[0], b.half[2])));
    z0 = Math.min(...boxes.map((b) => b.at[2] - Math.hypot(b.half[0], b.half[2]))); z1 = Math.max(...boxes.map((b) => b.at[2] + Math.hypot(b.half[0], b.half[2])));
  }
  // A ferry or coach can take the hero outside the main terrain.
  const rides = (level.spots || []).filter(p => p.ride?.to);
  if (T && rides.length) for (const p of rides) {
    const [x,,z] = p.ride.to;
    const margin = p.ride.mapRadius || 12;
    x0 = Math.min(x0, x - margin); x1 = Math.max(x1, x + margin);
    z0 = Math.min(z0, z - margin); z1 = Math.max(z1, z + margin);
  }
  const span = Math.max(x1 - x0, z1 - z0) || 1; const mx = (x0 + x1) / 2; const mz = (z0 + z1) / 2;
  const w = size; const h = size;
  const toPx = (x, z) => [(0.5 - (x - mx) / span) * w, (0.5 - (z - mz) / span) * h];
  const toWorld = (px, py) => [mx - (px / w - 0.5) * span, mz - (py / h - 0.5) * span];
  const data = new Uint8ClampedArray(w * h * 4);
  const top = new Float32Array(w * h).fill(-1e9);
  const relief = !!(level.waves?.watch?.trails || level.waves?.watch?.clock);
  const clip = rides.length || level.waves?.watch?.clock;
  const sea = Math.max(-1e9, ...level.waters.map((wt) => wt.max[1]));
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) {
    const [x, z] = toWorld(px + 0.5, py + 0.5); const i = py * w + px;
    let col = C.deep; let y = -1e9;
    if (T && (!clip || (x >= T.x0 && x <= T.x0 + (T.nx - 1) * T.cell &&
        z >= T.z0 && z <= T.z0 + (T.nz - 1) * T.cell))) {
      y = T.heightAt(x, z);
      const e = 0.8; const dx = T.heightAt(x + e, z) - T.heightAt(x - e, z); const dz = T.heightAt(x, z + e) - T.heightAt(x, z - e);
      const up = 2 * e / Math.hypot(dx, 2 * e, dz);
      col = y < sea - 0.3 ? mix(C.sea, C.deep, Math.min(1, (sea - y) / 6)) : y < sea + 0.9 ? C.sand : C.grass;
      if (y >= sea - 0.3 && up < 0.8) col = mix(col, C.rock, Math.min(1, (0.8 - up) / 0.2));
      if(relief && y>=sea-.3) {
        const rise=Math.min(1,Math.max(0,(y-1)/9));
        col=mix(col,[78,129,112],rise*.8);
        if(y>T.snowLine) col=mix(col,[219,225,210],Math.min(.88,(y-T.snowLine)/3));
      }
      const pt = T.paintAt?.(x, z); if (pt && y >= sea - 0.3) { if (pt.stone > 0) col = mix(col, C.stone, pt.stone); if (pt.path > 0) col = mix(col, C.path, pt.path * 0.9); }
      // a little light from the north-west on the slopes
      col = col.map((v) => v * (1 + Math.max(-0.25, Math.min(0.25, (dx - dz) * -0.08))));
    } else if (!T) col = hex('#d9dde2');
    top[i] = y; data.set([col[0], col[1], col[2], 255], i * 4);
  }
  // the solids from above, the lower first
  const shapes = [
    ...boxes.map((b) => ({ b, y: b.at[1] + 2 * b.half[1] })),
    ...cyls.map((c) => ({ c, y: c.at[1] + c.h })),
  ].sort((a, b) => a.y - b.y);
  for (const s of shapes) {
    if (s.b) {
      const b = s.b; const c = Math.cos(b.yaw || 0); const sn = Math.sin(b.yaw || 0);
      const r = Math.hypot(b.half[0], b.half[2]); const [pa, pb] = toPx(b.at[0] + r, b.at[2] + r); const [pc, pd] = toPx(b.at[0] - r, b.at[2] - r);
      const col = mix(hex(b.color || (b.tag === 'climb' ? '#d8c39a' : '#e4e7ea')), [40, 40, 44], 0.12);
      for (let py = Math.max(0, Math.floor(pb)); py <= Math.min(h - 1, Math.ceil(pd)); py++) for (let px = Math.max(0, Math.floor(pa)); px <= Math.min(w - 1, Math.ceil(pc)); px++) {
        const [x, z] = toWorld(px + 0.5, py + 0.5); const qx = x - b.at[0]; const qz = z - b.at[2];
        const lx = qx * c - qz * sn; const lz = qx * sn + qz * c;
        if (Math.abs(lx) > b.half[0] || Math.abs(lz) > b.half[2]) continue;
        const i = py * w + px; if (s.y < top[i] + 0.05) continue;
        top[i] = s.y; const edge = Math.abs(lx) > b.half[0] - span / w || Math.abs(lz) > b.half[2] - span / w;
        const k = edge ? mix(col, [30, 30, 34], 0.35) : col; data.set([k[0], k[1], k[2], 255], i * 4);
      }
    } else {
      const c = s.c; const [cx, cy] = toPx(c.at[0], c.at[2]); const rp = c.r / span * w; const col = hex(c.color || '#e4e7ea');
      for (let py = Math.max(0, Math.floor(cy - rp)); py <= Math.min(h - 1, Math.ceil(cy + rp)); py++) for (let px = Math.max(0, Math.floor(cx - rp)); px <= Math.min(w - 1, Math.ceil(cx + rp)); px++) {
        if (Math.hypot(px + 0.5 - cx, py + 0.5 - cy) > Math.max(rp, 0.6)) continue;
        const i = py * w + px; if (s.y < top[i] + 0.05) continue;
        top[i] = s.y; data.set([col[0], col[1], col[2], 255], i * 4);
      }
    }
  }
  return { w, h, data, toPx, toWorld, x0: mx - span / 2, z0: mz - span / 2, span };
}
