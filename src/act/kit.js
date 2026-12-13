// The building kit (样板关 SP.3, docs/22): a town, a fort, a harbour are a few pieces of data — a house
// with a door you walk through, a tower with stairs inside, a wall with a gate, a pier, a ship, lamps,
// trees, rocks, crates — that this file turns into the plain pieces of level.js (boxes, cylinders,
// stairs). Each stands on the terrain where it is (ground: the height under its middle; a wall or a
// pier, under each stretch), with a foundation reaching down so a slope leaves no gap. Pure data.
//
//   { kind: 'house',  at, yaw?, size?: [w, d, h] (8, 6, 3.6), door?: 'front'|'back'|'left'|'right'|'none',
//                     floors?: 1|2 (a second floor reached by stairs inside), roof?: color, color?, name?, id? }
//   { kind: 'tower',  at, yaw?, size?: [w, h] (8, 12), floors?: (h / 4), color?, name?, id?, lamp? }
//                     stairs inside up to every floor and the top, a parapet round the top
//   { kind: 'lighthouse', at, h?: 24, r?: 3.5, name? }   a landmark seen from anywhere, its lamp lit at night
//   { kind: 'wall',   from: [x, z], to: [x, z], h?: 5, thick?: 1.2, gate?: { at: 0..1, w: 4 }, color?, walk?: true }
//                     walk: a walkway on top (reached by its stairs)
//   { kind: 'pier',   from, to, w?: 4, y?: 0.8 }        planks on posts, at sea level + y
//   { kind: 'ship',   at, yaw?, size?: [w, l] (7, 22), y?: 0 (the waterline), mast?: true }
//   { kind: 'lantern', at, r?: 9 }  { kind: 'fire', at, r?: 11 }   a lamp: lights a pool at night (view, stealth)
//   { kind: 'tree', at, h?: 6 }  { kind: 'rock', at, size?: 2.5, yaw? }  { kind: 'crates', at, n?: 3, yaw? }
//   { kind: 'stall', at, yaw?, color? }   a market stall with an awning
// Every kit piece may have id (its parts are <id>-wall-n …), show (a condition: there only while it
// holds, level.js) and phase ('day' | 'night').
import { DEG } from './level.js';

export const KIT = new Set(['house', 'tower', 'lighthouse', 'wall', 'pier', 'ship', 'lantern', 'fire', 'tree', 'rock', 'crates', 'stall']);
const WOOD = '#b99a72'; const STONE = '#c3bfb6'; const ROOF = '#a36b55'; const PLANK = '#a88c66'; const DARK = '#6d5a45';

const rot = (x, z, yaw) => { const c = Math.cos(yaw); const s = Math.sin(yaw); return [x * c + z * s, -x * s + z * c]; };

/** The plain pieces a kit piece stands for, and its lamps ({ at, r }). ground(x, z): the terrain's height (or 0). */
export function expandKit(p, ground) {
  const out = []; const lamps = []; const rooms = []; // rooms: a house or a tower walked into (ui.js roomAt: its roof lifts, its name said)
  const yawD = p.yaw || 0; const yaw = yawD * DEG; const id = p.id || `${p.kind}${Math.round(p.at?.[0] ?? p.from?.[0] ?? 0)}_${Math.round(p.at?.[2] ?? p.from?.[1] ?? 0)}`;
  const base = p.at ? p.at[1] + (ground(p.at[0], p.at[2]) ?? 0) : 0;
  const o = p.at || [0, 0, 0];
  // a part at local (x, y, z) from the piece's ground point, turned with it
  const at = (x, y, z) => { const [rx, rz] = rot(x, z, yaw); return [o[0] + rx, base + y, o[2] + rz]; };
  const box = (name, x, y, z, size, extra = {}) => out.push({ kind: 'box', id: `${id}-${name}`, at: at(x, y, z), size, yaw: yawD, ...extra });
  const keep = { ...(p.show ? { show: p.show } : {}), ...(p.phase ? { phase: p.phase } : {}) };

  if (p.kind === 'house') {
    const [w, d, h] = p.size || [8, 6, 3.6]; const t = 0.35; const color = p.color || WOOD; const floors = p.floors || 1;
    const H = h * floors; const dw = 1.8; const dh = 2.5;
    box('found', 0, -2, 0, [w + 0.4, 2.15, d + 0.4], { color: STONE }); // foundation and floor
    const side = { front: [0, -1], back: [0, 1], left: [-1, 0], right: [1, 0] }[p.door || 'front'];
    const wall = (name, cx, cz, len, along) => {
      // along x (front/back) or z (left/right); a door gap in the middle if this is the door's side
      const isDoor = side && ((along === 'x' && side[1] && Math.sign(cz) === side[1]) || (along === 'z' && side[0] && Math.sign(cx) === side[0]));
      const sz = (l) => (along === 'x' ? [l, H, t] : [t, H, l]);
      if (!isDoor) { box(name, cx, 0.15, cz, sz(len)); return; }
      const seg = (len - dw) / 2; const off = dw / 2 + seg / 2;
      for (const [k, s] of [['a', -1], ['b', 1]]) box(`${name}${k}`, along === 'x' ? cx + s * off : cx, 0.15, along === 'x' ? cz : cz + s * off, sz(seg));
      box(`${name}top`, cx, 0.15 + dh, cz, along === 'x' ? [dw, H - dh, t] : [t, H - dh, dw]);
    };
    const n0 = out.length;
    wall('wall-s', 0, -d / 2 + t / 2, w, 'x'); wall('wall-n', 0, d / 2 - t / 2, w, 'x');
    wall('wall-w', -w / 2 + t / 2, 0, d - 2 * t, 'z'); wall('wall-e', w / 2 - t / 2, 0, d - 2 * t, 'z');
    for (let i = n0; i < out.length; i++) out[i].color = color;
    if (floors > 1) {
      // stairs along the back wall up to the upper floor, a hole above them
      const steps = Math.ceil(h / 0.25); const run = Math.min(0.35, (w - 2 * t - 3.2) / steps);
      out.push({ kind: 'stairs', at: at(-w / 2 + t + 1.3, 0.15, d / 2 - t - 0.75), steps, rise: h / steps, run, width: 1.4, yaw: yawD + 90 });
      // the upper floor: past the stair's top, and beside the stair (a hole over it)
      const x1 = -w / 2 + t + 1.3 + steps * run; const inX = w / 2 - t;
      box('floor2a', (x1 + inX) / 2, h - 0.05, 0, [inX - x1, 0.2, d - 2 * t], { color });
      box('floor2b', (-inX + x1) / 2, h - 0.05, -0.75, [x1 + inX, 0.2, d - 2 * t - 1.5], { color });
    }
    // a roof with a little overhang and a ridge
    box('roof', 0, H + 0.15, 0, [w + 0.8, 0.3, d + 0.8], { color: p.roof || ROOF });
    box('ridge', 0, H + 0.45, 0, [w + 0.4, 0.6, d * 0.5], { color: p.roof || ROOF });
    if (p.name) out.push({ kind: 'label', at: at(0, H + 1.6, 0), text: p.name });
    if (p.lamp !== false) lamps.push({ at: at(0, 2.2, -d / 2 - 0.6), r: 6 });
    rooms.push({ id, name: p.name || null, at: at(0, 0, 0), yaw: yawD, w, d, h: H + 0.6, roof: [`${id}-roof`, `${id}-ridge`], ...(floors > 1 ? { upper: [`${id}-floor2a`, `${id}-floor2b`], floorY: h } : {}) });
  } else if (p.kind === 'tower' || p.kind === 'lighthouse') {
    const lh = p.kind === 'lighthouse';
    const w = lh ? 2 * (p.r || 3.5) : (p.size?.[0] || 8); const h = lh ? p.h || 24 : p.size?.[1] || 12;
    const t = 0.5; const color = p.color || (lh ? '#e9e4da' : STONE);
    const fh = h / (p.floors || Math.max(1, Math.round(h / 4)));
    const nf = Math.round(h / fh);
    box('found', 0, -2, 0, [w + 0.6, 2.15, w + 0.6], { color: STONE });
    // walls, the door gap at the front (local -z)
    const dw = 1.8; const dh = 2.6; const seg = (w - dw) / 2;
    box('wall-n', 0, 0.15, w / 2 - t / 2, [w, h, t], { color });
    box('wall-w', -w / 2 + t / 2, 0.15, 0, [t, h, w - 2 * t], { color });
    box('wall-e', w / 2 - t / 2, 0.15, 0, [t, h, w - 2 * t], { color });
    for (const s of [-1, 1]) box(`wall-s${s < 0 ? 'a' : 'b'}`, s * (dw / 2 + seg / 2), 0.15, -w / 2 + t / 2, [seg, h, t], { color });
    box('wall-stop', 0, 0.15 + dh, -w / 2 + t / 2, [dw, h - dh, t], { color });
    // a stair per floor, along alternate walls, a floor with a hole over each stair
    const inner = w - 2 * t;
    for (let f = 0; f < nf; f++) {
      const steps = Math.ceil(fh / 0.25); const run = Math.min(0.33, (inner - 1.6) / steps); const len = steps * run;
      const right = f % 2 === 0; const x = right ? inner / 2 - 0.7 : -inner / 2 + 0.7;
      // goes from local -z to +z on even floors, back on odd
      const z0 = f % 2 === 0 ? -len / 2 : len / 2;
      out.push({ kind: 'stairs', at: at(x, 0.15 + f * fh, z0), steps, rise: fh / steps, run, width: 1.3, yaw: yawD + (f % 2 === 0 ? 0 : 180) });
      // the floor above this stair: all but a 1.5 m strip over it
      const y = 0.15 + (f + 1) * fh - 0.25;
      const top = f === nf - 1;
      const hx = right ? -0.75 : 0.75; // the floor's middle, away from the hole
      box(`floor${f + 1}`, hx, y, 0, [inner - 1.5, 0.25, inner], { color });
      // the rest of the strip beside the stair's top, so the stair lands on something
      box(`floor${f + 1}b`, x, y, f % 2 === 0 ? len / 2 + (inner / 2 - len / 2) / 2 + 0.01 : -len / 2 - (inner / 2 - len / 2) / 2 - 0.01, [1.4, 0.25, Math.max(0.2, inner / 2 - len / 2)], { color });
      if (top) {
        // a parapet round the top, waist high, with gaps every other stone
        for (let k = 0; k < 4; k++) {
          const [px, pz, sx, sz] = [[0, w / 2 - 0.2, w, 0.4], [0, -w / 2 + 0.2, w, 0.4], [w / 2 - 0.2, 0, 0.4, w], [-w / 2 + 0.2, 0, 0.4, w]][k];
          box(`parapet${k}`, px, y + 0.25, pz, [sx, 1.0, sz], { color });
        }
      }
    }
    if (lh) {
      box('lamp', 0, h + 0.15 + 0.1, 0, [2.2, 1.6, 2.2], { color: '#f2d36b', nohook: true });
      box('cap', 0, h + 1.9, 0, [2.8, 0.4, 2.8], { color: ROOF });
      lamps.push({ at: at(0, h + 1, 0), r: 22 });
    } else if (p.lamp !== false) lamps.push({ at: at(0, 3, -w / 2 - 0.6), r: 7 });
    if (p.name) out.push({ kind: 'label', at: at(0, h + (lh ? 3.2 : 1.8), 0), text: p.name });
  } else if (p.kind === 'wall') {
    const h = p.h || 5; const t = p.thick || 1.2; const color = p.color || STONE;
    const [ax, az] = p.from; const [bx, bz] = p.to; const L = Math.hypot(bx - ax, bz - az);
    const wy = Math.atan2(bx - ax, bz - az) / DEG; // the wall runs along local +z
    const gate = p.gate ? { c: p.gate.at * L, w: p.gate.w || 4 } : null;
    const segs = Math.max(1, Math.ceil(L / 4));
    for (let i = 0; i < segs; i++) {
      let s0 = (i / segs) * L; let s1 = ((i + 1) / segs) * L;
      const parts = gate && s1 > gate.c - gate.w / 2 && s0 < gate.c + gate.w / 2 ? [[s0, gate.c - gate.w / 2], [gate.c + gate.w / 2, s1]] : [[s0, s1]];
      for ([s0, s1] of parts) {
        if (s1 - s0 < 0.05) continue;
        const m = (s0 + s1) / 2; const x = ax + (bx - ax) * m / L; const z = az + (bz - az) * m / L;
        const g = Math.min(ground(x, z) ?? 0, ground(ax + (bx - ax) * s0 / L, az + (bz - az) * s0 / L) ?? 0, ground(ax + (bx - ax) * s1 / L, az + (bz - az) * s1 / L) ?? 0);
        const top = Math.max(ground(x, z) ?? 0, ground(ax + (bx - ax) * s0 / L, az + (bz - az) * s0 / L) ?? 0) + h;
        out.push({ kind: 'box', id: `${id}-${i}${s0 === parts[0][0] ? '' : 'b'}`, at: [x, g - 2, z], size: [t, top - g + 2, s1 - s0 + 0.02], yaw: wy, color });
      }
    }
    if (gate) {
      const x = ax + (bx - ax) * gate.c / L; const z = az + (bz - az) * gate.c / L; const g = ground(x, z) ?? 0;
      out.push({ kind: 'box', id: `${id}-arch`, at: [x, g + Math.max(3.4, h - 1.2), z], size: [t + 0.2, 1.2, gate.w + 0.2], yaw: wy, color });
    }
  } else if (p.kind === 'pier') {
    const w = p.w || 4; const y = p.y ?? 0.8; const [ax, az] = p.from; const [bx, bz] = p.to; const L = Math.hypot(bx - ax, bz - az);
    const wy = Math.atan2(bx - ax, bz - az) / DEG; const mx = (ax + bx) / 2; const mz = (az + bz) / 2;
    out.push({ kind: 'box', id: `${id}-deck`, at: [mx, y - 0.3, mz], size: [w, 0.3, L], yaw: wy, color: PLANK });
    for (let s = 2; s < L; s += 5) for (const side of [-1, 1]) {
      const [rx, rz] = rot(side * (w / 2 - 0.2), s - L / 2, wy * DEG);
      const g = ground(mx + rx, mz + rz) ?? -4;
      if (y - 0.3 - g > 0.15) out.push({ kind: 'cyl', at: [mx + rx, g, mz + rz], r: 0.2, h: y - 0.3 - g, color: DARK }); // on land the planks lie on the ground
    }
  } else if (p.kind === 'ship') {
    const [w, l] = p.size || [7, 22]; const y = p.y ?? 0;
    const o2 = [o[0], y, o[2]];
    const sat = (x, yy, z) => { const [rx, rz] = rot(x, z, yaw); return [o2[0] + rx, yy, o2[2] + rz]; };
    const sbox = (name, x, yy, z, size, extra = {}) => out.push({ kind: 'box', id: `${id}-${name}`, at: sat(x, yy, z), size, yaw: yawD, ...extra });
    sbox('hull', 0, y - 2.2, 0, [w, 3.4, l], { color: DARK });
    sbox('bow', 0, y - 1.6, l / 2 + 1.5, [w * 0.6, 2.8, 3], { color: DARK });
    sbox('rail-w', -w / 2 + 0.15, y + 1.2, 0, [0.3, 0.9, l], { color: WOOD });
    sbox('rail-e', w / 2 - 0.15, y + 1.2, 0, [0.3, 0.9, l], { color: WOOD });
    sbox('cabin', 0, y + 1.2, -l / 2 + 3, [w - 1, 2.6, 4.5], { color: WOOD });
    sbox('poop', 0, y + 3.8, -l / 2 + 3, [w, 0.3, 5], { color: PLANK });
    out.push({ kind: 'stairs', at: sat(w / 2 - 1.2, y + 1.2, -l / 2 + 5.8), steps: 10, rise: 0.27, run: 0.32, width: 1.2, yaw: yawD + 180 });
    if (p.mast !== false) {
      out.push({ kind: 'cyl', at: sat(0, y + 1.2, 2), r: 0.35, h: 14, color: WOOD });
      sbox('yard', 0, y + 11, 2, [w + 3, 0.3, 0.3], { color: WOOD });
      sbox('sail', 0, y + 6, 2.3, [w + 2, 5, 0.1], { color: '#ece6d6', nohook: true });
    }
    lamps.push({ at: sat(0, y + 3, -l / 2 + 0.5), r: 8 });
  } else if (p.kind === 'lantern' || p.kind === 'fire') {
    if (p.kind === 'lantern') {
      out.push({ kind: 'cyl', at: at(0, 0, 0), r: 0.1, h: 2.4, color: DARK, nohook: true });
      box('lamp', 0, 2.4, 0, [0.4, 0.5, 0.4], { color: '#f2d36b', nohook: true });
      lamps.push({ at: at(0, 2.6, 0), r: p.r || 9 });
    } else {
      box('logs', 0, 0, 0, [1.2, 0.4, 1.2], { color: DARK, nohook: true });
      lamps.push({ at: at(0, 1, 0), r: p.r || 11 });
    }
  } else if (p.kind === 'tree') {
    const h = p.h || 6;
    out.push({ kind: 'cyl', at: at(0, -0.3, 0), r: 0.3, h: h * 0.55 + 0.3, color: DARK });
    out.push({ kind: 'cyl', at: at(0, h * 0.5, 0), r: h * 0.32, h: h * 0.5, color: '#7fa56a' });
  } else if (p.kind === 'rock') {
    const s = p.size || 2.5;
    box('rock', 0, -0.5, 0, [s, s * 0.7 + 0.5, s * 0.8], { color: '#9a958c' });
  } else if (p.kind === 'crates') {
    const n = p.n || 3;
    for (let i = 0; i < n; i++) box(`c${i}`, (i % 2) * 1.3 - 0.6, i >= 2 ? 1.2 : 0, Math.floor(i / 4) * 1.3, [1.2, 1.2, 1.2], { color: '#c9a66b' });
  } else if (p.kind === 'stall') {
    box('table', 0, 0, 0, [3, 1, 1.2], { color: p.color || WOOD });
    for (const s of [-1, 1]) out.push({ kind: 'cyl', at: at(s * 1.4, 0, 0.8), r: 0.08, h: 2.6, color: DARK, nohook: true });
    box('awning', 0, 2.6, 0.3, [3.4, 0.15, 2], { color: p.roof || '#d98d6a', nohook: true });
  } else {
    throw new Error(`unknown kit piece ${p.kind}`);
  }
  for (const q of out) Object.assign(q, keep);
  return { pieces: out, lamps: lamps.map((l) => ({ ...l, ...keep })), rooms: rooms.map((r) => ({ ...r, ...keep })) };
}
