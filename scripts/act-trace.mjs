// (scripts/act-shot.mjs takes real screenshots through Playwright where a browser is installed; this one needs none.)
// A picture of a level without a browser (样板关 SP.5: "截图里一眼看得到灯塔和要塞"): the level built as
// the page builds it (level.js), then traced ray by ray in plain JavaScript (no WebGL), so a session with
// no browser can still look at what a player would see. Not the page's renderer: flat colours, a sun
// by day, the lamps' pools of light at night, no figures' poses; boxes, cylinders, the terrain and the
// water are the level's own. Foes stand as red posts, people as lilac posts, chests and gates as markers.
//   node scripts/act-trace.mjs <level> [--phase=day|night] [--view=<name>|spawn] [--map] [--w=640] [--h=360] [--out=shot.png]
//   --view: one of the level's views (where the camera stands behind the hero, looking its way); spawn by default
//   --sight: no picture; what a 16 x 9 grid of the camera's rays first meets (id and distance), as JSON
//   --map: straight down over the whole level (the map's own picture), labels' places marked yellow
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { buildLevel } from '../src/act/level.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (k, d) => args.find((a) => a.startsWith(`--${k}=`))?.split('=')[1] ?? d;
const name = args.find((a) => !a.startsWith('--')) || 'harbor';
const phase = opt('phase', 'day');
const map = args.includes('--map');
const W = +opt('w', map ? 640 : 640); const Hh = +opt('h', map ? 640 : 360);
const out = path.resolve(opt('out', `${name}-${map ? 'map' : opt('view', 'spawn')}-${phase}.png`));

const spec = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/act/levels', `${name}.json`), 'utf8'));
const lv = buildLevel(spec, { phase });
const night = lv.phase === 'night';
const hex = (h) => { const n = parseInt(String(h || '#e4e7ea').replace('#', '').slice(0, 6), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };

// what a ray can hit: oriented boxes, upright cylinders, the terrain, the water's surface
const boxes = []; const cyls = [];
for (const s of lv.solids) {
  if (s.shape === 'box') {
    const c = Math.cos(s.yaw || 0); const sn = Math.sin(s.yaw || 0);
    boxes.push({ id: s.id, cx: s.at[0], cy: s.at[1] + s.half[1], cz: s.at[2], hx: s.half[0], hy: s.half[1], hz: s.half[2], c, s: sn, col: hex(s.color || (s.tag === 'climb' ? '#d8c39a' : '#e4e7ea')) });
  } else if (s.shape === 'cyl') cyls.push({ id: s.id, x: s.at[0], y0: s.at[1], y1: s.at[1] + s.h, r: s.r, col: hex(s.color || '#e4e7ea') });
}
const post = (at, r, h, col, id) => cyls.push({ id, x: at[0], y0: at[1], y1: at[1] + h, r, col: hex(col), z: at[2] });
for (const c of cyls) if (c.z === undefined) c.z = lv.solids.find((s) => s.shape === 'cyl' && s.at[0] === c.x && s.at[1] === c.y0)?.at[2] ?? 0;
const FOE = { dog: 0.6, brute: 1.25, boss: 1.55, foreman: 1.5 };
for (const f of lv.foes || []) post(f.at, 0.45 * (FOE[f.type] || 1), 1.8 * (FOE[f.type] || 1), '#d0483c', `foe:${f.id || f.type}`);
for (const s of lv.spots) {
  if (s.kind === 'person') post(s.at, 0.4, 1.8, '#b48ad8', `person:${s.id}`);
  else if (s.kind === 'chest') boxes.push({ cx: s.at[0], cy: s.at[1] + 0.4, cz: s.at[2], hx: 0.6, hy: 0.4, hz: 0.4, c: 1, s: 0, col: hex('#8a5a2b') });
  else if (s.kind === 'gate' || s.kind === 'boat' || s.kind === 'invest' || s.kind === 'board') post(s.at, 0.12, 1.2, '#2b8fd8', `${s.kind}:${s.id}`);
}
const T = lv.terrains[0] || null;
const waters = lv.waters;

function hitBox(o, d, b, tmax) {
  // into the box's own frame (yaw about y)
  const px = o[0] - b.cx; const py = o[1] - b.cy; const pz = o[2] - b.cz;
  const lx = px * b.c - pz * b.s; const lz = px * b.s + pz * b.c;
  const dx = d[0] * b.c - d[2] * b.s; const dz = d[0] * b.s + d[2] * b.c;
  let t0 = 0; let t1 = tmax; let ax = -1;
  const slab = (p, v, h, axis) => {
    if (Math.abs(v) < 1e-9) return p >= -h && p <= h;
    let a = (-h - p) / v; let bb = (h - p) / v; if (a > bb) [a, bb] = [bb, a];
    if (a > t0) { t0 = a; ax = axis * (v > 0 ? -1 : 1); }
    if (bb < t1) t1 = bb;
    return t0 <= t1;
  };
  if (!slab(lx, dx, b.hx, 1) || !slab(py, d[1], b.hy, 2) || !slab(lz, dz, b.hz, 3) || ax === -1 && t0 === 0) return null;
  // the face's normal back in the world
  const a = Math.abs(ax); const sg = Math.sign(ax);
  let n = a === 2 ? [0, sg, 0] : a === 1 ? [sg, 0, 0] : [0, 0, sg];
  if (a !== 2) n = [n[0] * b.c + n[2] * b.s, 0, -n[0] * b.s + n[2] * b.c];
  return { t: t0, n, col: b.col };
}
function hitCyl(o, d, c, tmax) {
  const ox = o[0] - c.x; const oz = o[2] - c.z;
  const A = d[0] * d[0] + d[2] * d[2]; const B = 2 * (ox * d[0] + oz * d[2]); const C = ox * ox + oz * oz - c.r * c.r;
  let best = null;
  if (A > 1e-9) {
    const D = B * B - 4 * A * C;
    if (D >= 0) { const t = (-B - Math.sqrt(D)) / (2 * A); const y = o[1] + d[1] * t; if (t > 0 && t < tmax && y >= c.y0 && y <= c.y1) best = { t, n: [(ox + d[0] * t) / c.r, 0, (oz + d[2] * t) / c.r], col: c.col }; }
  }
  if (Math.abs(d[1]) > 1e-9) for (const [y, ny] of [[c.y1, 1], [c.y0, -1]]) {
    const t = (y - o[1]) / d[1]; if (t <= 0 || t >= (best?.t ?? tmax)) continue;
    const x = ox + d[0] * t; const z = oz + d[2] * t; if (x * x + z * z <= c.r * c.r) best = { t, n: [0, ny, 0], col: c.col };
  }
  return best;
}
const ground = (x, z) => (T ? T.heightAt(x, z) : null);
const paint = (x, z) => (T?.paintAt ? T.paintAt(x, z) : null);
const GROUND = { sand: hex('#e3d3a8'), grass: hex('#a9c48a'), rock: hex('#9a958c'), low: hex('#8fa6a8'), path: hex('#b89c70'), stone: hex('#bdb5a5') };
function hitTerrain(o, d, tmax) {
  if (!T) return null;
  let t = 0.05; let prev = o[1] - (ground(o[0], o[2]) ?? -1e9);
  const step = (tt) => Math.max(0.25, tt * 0.012);
  while (t < tmax) {
    const nt = t + step(t);
    const x = o[0] + d[0] * nt; const z = o[2] + d[2] * nt; const g = ground(x, z);
    const dy = g == null ? 1e9 : o[1] + d[1] * nt - g;
    if (dy < 0 && prev >= 0) {
      let a = t; let b = nt;
      for (let i = 0; i < 12; i++) { const m = (a + b) / 2; const gm = ground(o[0] + d[0] * m, o[2] + d[2] * m); if (o[1] + d[1] * m - gm < 0) b = m; else a = m; }
      const hx = o[0] + d[0] * b; const hz = o[2] + d[2] * b; const e = 0.5;
      const n0 = [ground(hx - e, hz) - ground(hx + e, hz), 2 * e, ground(hx, hz - e) - ground(hx, hz + e)];
      const l = Math.hypot(...n0); const n = n0.map((v) => v / l); const y = ground(hx, hz);
      let col = y < -0.6 ? GROUND.low : y < 1 ? mix(GROUND.sand, GROUND.grass, Math.max(0, Math.min(1, (y - 0.4) / 0.6))) : GROUND.grass;
      if (n[1] < 0.8) col = mix(col, GROUND.rock, Math.min(1, (0.8 - n[1]) / 0.2));
      const pt = paint(hx, hz); if (pt) { if (pt.stone > 0) col = mix(col, GROUND.stone, pt.stone); if (pt.path > 0) col = mix(col, GROUND.path, pt.path * 0.9); }
      return { t: b, n, col };
    }
    prev = dy; t = nt;
  }
  return null;
}
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
function hitWater(o, d, tmax) {
  let best = null;
  for (const w of waters) {
    if (Math.abs(d[1]) < 1e-9) continue;
    const t = (w.max[1] - o[1]) / d[1]; if (t <= 0 || t >= (best?.t ?? tmax)) continue;
    const x = o[0] + d[0] * t; const z = o[2] + d[2] * t;
    if (x >= w.min[0] && x <= w.max[0] && z >= w.min[2] && z <= w.max[2]) best = { t, n: [0, 1, 0], col: hex('#3f7fa8'), water: true };
  }
  return best;
}

const SUN = (() => { const v = [0.45, 0.8, 0.35]; const l = Math.hypot(...v); return v.map((x) => x / l); })();
const SKY = night ? hex('#0d1424') : hex('#b9c4cf');
const lamps = lv.lamps || [];
function shade(o, d, h) {
  const p = [o[0] + d[0] * h.t, o[1] + d[1] * h.t, o[2] + d[2] * h.t];
  const ndl = Math.max(0, h.n[0] * SUN[0] + h.n[1] * SUN[1] + h.n[2] * SUN[2]);
  let light;
  if (!night) light = [0.42 + 0.62 * ndl, 0.42 + 0.62 * ndl, 0.45 + 0.58 * ndl];
  else {
    // as the page: the hour's light at 0.24, tinted blue (view.js SKY), a weak moon
    light = [0.62, 0.7, 0.9].map((v) => v * 0.24 * (1 + 0.8 * ndl));
    for (const l of lamps) {
      const r = l.r || 8; const dd = Math.hypot(p[0] - l.at[0], p[1] - l.at[1], p[2] - l.at[2]);
      if (dd < r) { const k = (1 - dd / r) ** 2 * 1.4; light = [light[0] + k * 1.0, light[1] + k * 0.78, light[2] + k * 0.45]; }
    }
  }
  let c = h.col.map((v, i) => v * light[i]);
  if (h.water) c = mix(c, SKY, 0.25);
  // the page's fog: 140 to 520 m by day, 40 to 230 m at night
  const [fn, ff] = night ? [40, 230] : [140, 520];
  const fog = map ? 0 : Math.min(1, Math.max(0, (h.t - fn) / (ff - fn)));
  return mix(c, SKY, fog);
}
let lastHit = null;
function trace(o, d, probe = false) {
  let best = null; let tmax = 1200;
  for (const b of boxes) { const h = hitBox(o, d, b, tmax); if (h && h.t > 0.02 && h.t < tmax) { best = { ...h, what: b.id }; tmax = h.t; } }
  for (const c of cyls) { const h = hitCyl(o, d, c, tmax); if (h && h.t < tmax) { best = { ...h, what: c.id }; tmax = h.t; } }
  const w = hitWater(o, d, tmax); if (w) { best = w; tmax = w.t; }
  const g = hitTerrain(o, d, Math.min(tmax, 700)); if (g) { best = { ...g, what: 'terrain' }; tmax = g.t; }
  lastHit = best ? { what: best.what || (best.water ? 'water' : 'post'), t: +best.t.toFixed(1) } : { what: 'sky', t: Infinity };
  if (probe) console.log('probe:', best ? `${best.what || (best.water ? 'water' : 'post')} at ${best.t.toFixed(1)} m, at ${[0, 1, 2].map((i) => (o[i] + d[i] * best.t).toFixed(1))}` : 'sky');
  if (!best) return map ? (night ? [0.03, 0.05, 0.1] : [0.24, 0.45, 0.6]) : mix(SKY, night ? [0.02, 0.03, 0.06] : [0.5, 0.68, 0.9], Math.max(0, d[1]));
  return shade(o, d, best);
}

const img = new Uint8Array(W * Hh * 3);
const put = (x, y, c) => { if (x < 0 || y < 0 || x >= W || y >= Hh) return; const i = (y * W + x) * 3; img[i] = Math.min(255, c[0] * 255); img[i + 1] = Math.min(255, c[1] * 255); img[i + 2] = Math.min(255, c[2] * 255); };
let project = null;
const probes = args.filter((a) => a.startsWith('--probe=')).map((a) => a.slice(8).split(',').map(Number)); // --probe=x,y: what the ray at that pixel hits
if (map) {
  // the whole level: the terrain's extent, or the solids'
  let x0; let x1; let z0; let z1;
  if (T) { x0 = T.x0; z0 = T.z0; x1 = T.x0 + (T.nx - 1) * T.cell; z1 = T.z0 + (T.nz - 1) * T.cell; } else {
    x0 = Math.min(...boxes.map((b) => b.cx - b.hx)); x1 = Math.max(...boxes.map((b) => b.cx + b.hx)); z0 = Math.min(...boxes.map((b) => b.cz - b.hz)); z1 = Math.max(...boxes.map((b) => b.cz + b.hz));
  }
  const span = Math.max(x1 - x0, z1 - z0); const mx = (x0 + x1) / 2; const mz = (z0 + z1) / 2;
  // +z up the picture, +x to the left: as the player sees it facing +z (guide.js mapPicture)
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
    const wx = mx - ((x + 0.5) / W - 0.5) * span; const wz = mz - ((y + 0.5) / Hh - 0.5) * span;
    put(x, y, trace([wx, 300, wz], [0, -1, 0]));
  }
  project = (p) => [Math.round((0.5 - (p[0] - mx) / span) * W), Math.round((0.5 - (p[2] - mz) / span) * Hh)];
} else {
  const v = opt('view', 'spawn');
  const at = v === 'spawn' ? lv.spawn : (lv.views?.[v]?.at && [lv.views[v].at[0], lv.views[v].at[1] + (lv.views[v].ground ? ground(lv.views[v].at[0], lv.views[v].at[2]) ?? 0 : 0), lv.views[v].at[2]]);
  if (!at) throw new Error(`no view ${v}: ${Object.keys(lv.views || {}).join(', ')}`);
  // as camera.js: behind the hero at the view's yaw, pitch and distance, pulled in where something stands between
  const vw = v === 'spawn' ? {} : lv.views[v];
  const yaw = v === 'spawn' ? lv.spawnYaw || 0 : (vw.camYaw ?? vw.yaw ?? 0);
  const fwd = [Math.sin(yaw), 0, Math.cos(yaw)];
  const pitch = -(vw.pitch ?? 0.28); let dist = vw.dist ?? 5.2;
  const look = [fwd[0] * Math.cos(pitch), Math.sin(pitch), fwd[2] * Math.cos(pitch)];
  const focus = [at[0], at[1] + 1.55, at[2]];
  trace(focus, look.map((q) => -q));
  if (lastHit.t < dist + 0.3) dist = Math.max(0.3, lastHit.t - 0.3);
  const eye = focus.map((q, i) => q - look[i] * dist);
  const right = [-look[2], 0, look[0]].map((x, i, a) => x / Math.hypot(a[0], a[2]));
  const up = [right[1] * look[2] - right[2] * look[1], right[2] * look[0] - right[0] * look[2], right[0] * look[1] - right[1] * look[0]];
  const f = 1 / Math.tan((62 * Math.PI / 180) / 2);
  if (args.includes('--sight')) {
    // what the player's eye meets: a grid of 16 by 9 rays over the picture, as JSON (test/act-sight.test.js)
    const hits = [];
    for (let gy = 0; gy < 9; gy++) for (let gx = 0; gx < 16; gx++) {
      const sx = ((gx + 0.5) / 16 * 2 - 1) * (W / Hh); const sy = 1 - (gy + 0.5) / 9 * 2;
      const d0 = [0, 1, 2].map((i) => look[i] * f + right[i] * sx - up[i] * -sy); const l = Math.hypot(...d0);
      trace(eye, d0.map((q) => q / l)); hits.push({ gx, gy, ...lastHit, t: Number.isFinite(lastHit.t) ? lastHit.t : 9999 });
    }
    console.log(JSON.stringify({ level: name, view: v, phase, eye: eye.map((q) => +q.toFixed(2)), hits }));
    process.exit(0);
  }
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
    const sx = ((x + 0.5) / W * 2 - 1) * (W / Hh); const sy = 1 - (y + 0.5) / Hh * 2;
    const d0 = [0, 1, 2].map((i) => look[i] * f + right[i] * sx - up[i] * -sy);
    const l = Math.hypot(...d0);
    put(x, y, trace(eye, d0.map((q) => q / l), probes.some(([px, py]) => px === x && py === y)));
  }
  // the hero: a white post where it stands
  project = (p) => {
    const q = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
    const z = q[0] * look[0] + q[1] * look[1] + q[2] * look[2]; if (z <= 0.1) return null;
    const sx = (q[0] * right[0] + q[1] * right[1] + q[2] * right[2]) / z * f; const sy = (q[0] * up[0] + q[1] * up[1] + q[2] * up[2]) / z * f;
    return [Math.round((sx / (W / Hh) + 1) / 2 * W), Math.round((1 - sy) / 2 * Hh)];
  };
}
// the labels' places, as yellow marks (their words are listed on the side, in the output)
const marked = [];
for (const lb of lv.labels || []) {
  const s = project(lb.at); if (!s || s[0] < 0 || s[1] < 0 || s[0] >= W || s[1] >= Hh) continue;
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) put(s[0] + dx, s[1] + dy, [1, 0.85, 0.1]);
  marked.push(`${lb.text} @${s[0]},${s[1]}`);
}
const hero = project(lv.spawn);
if (hero && map) for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) put(hero[0] + dx, hero[1] + dy, [1, 1, 1]);

// PNG: rows with filter 0, deflated
const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (buf) => { let c = -1; for (const b of buf) c = crcT[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
const raw = Buffer.alloc((W * 3 + 1) * Hh);
for (let y = 0; y < Hh; y++) { raw[y * (W * 3 + 1)] = 0; Buffer.from(img.buffer, y * W * 3, W * 3).copy(raw, y * (W * 3 + 1) + 1); }
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(Hh, 4); ihdr[8] = 8; ihdr[9] = 2;
fs.writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log(out);
if (marked.length) console.log('labels:', marked.join(' | '));
