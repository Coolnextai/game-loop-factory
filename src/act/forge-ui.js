// The smithy's page (forge.js has the rules). The weapon itself lies on the anvil, the one the hero carries, in the metal
// it is made of (weapon-stage.js); one part of it glows and the hammer runs along it to and fro: a tap brings it down where
// it is. Every good blow turns more of it into the next metal. Then the quench, and the new weapon held up to be looked at.
// Drawn small and blown up, so it is the game's own pixels. The world waits meanwhile.
import { EDGE, pointer, roomOf } from './forge.js';

/** A bar to strike on, in `host`: at(centre, width, secs) lights it and starts the pointer; read() is where that is now. */
export function timingBar(host) {
  const el = document.createElement('div'); el.className = 'strikebar';
  el.innerHTML = '<s></s><i></i><u></u>';
  host.append(el);
  const [edge, gold, dot] = el.children;
  let start = 0, secs = 1, on = false, raf = 0;
  const read = (now = performance.now()) => pointer((now - start) / 1000, secs);
  const draw = () => { if (!on || !el.isConnected) return; dot.style.left = read() * 100 + '%'; raf = requestAnimationFrame(draw); };
  return {
    el, read,
    at(c, zone, pace, keep = false) {
      const pct = (v) => Math.max(0, v) * 100 + '%';
      gold.style.left = pct(c - zone / 2); gold.style.width = pct(zone);
      edge.style.left = pct(c - zone / 2 - EDGE); edge.style.width = pct(zone + EDGE * 2);
      if (!keep || !on) start = performance.now();
      secs = pace; on = true; el.classList.remove('idle'); cancelAnimationFrame(raf); draw();
    },
    stop() { on = false; cancelAnimationFrame(raf); el.classList.add('idle'); },
  };
}

const W = 256, H = 150, X0 = 34, X1 = 222, TOP = 93; // small pixels: the picture, the anvil's face
const HOLD = { true: .1, fine: .17, edge: .06, off: .13 }; // s everything stands still as the hammer lands
const mixHex = (a, b, k) => { const p = (h, i) => parseInt(h.slice(i, i + 2), 16); return '#' + [1, 3, 5].map((i) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * k).toString(16).padStart(2, '0')).join(''); };
const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/** The room behind it, drawn once: brick, the hearth on the left, the trough on the right, the anvil. */
function smithyRoom() {
  const c = sheet(W, H), g = c.getContext('2d'), r = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
  r(0, 0, W, H, '#1c1430');
  for (let y = 0; y < 13; y++) for (let x = -1; x < 14; x++) { const n = (x * 7 + y * 13 + 91) % 5; r(x * 20 + (y % 2) * 10, y * 9, 19, 8, ['#2a1e42', '#2e2147', '#271b3d', '#33244c', '#2a1d40'][n]); }
  r(0, 117, W, 33, '#241734'); for (let i = 0; i < 9; i++) r(i * 31 - 8, 119 + (i % 3) * 9, 28, 1, '#38264c');
  // the hearth
  r(0, 40, 26, 80, '#3a2a3e'); r(0, 46, 22, 70, '#4b3546'); r(0, 58, 18, 40, '#1a0d18'); for (let y = 0; y < 7; y++) r(18 + (y % 2) * 3, 48 + y * 10, 5, 8, '#5d4350');
  // tools on the wall, the trough
  for (const [x, h] of [[196, 26], [205, 20], [214, 30]]) { r(x, 18, 2, h, '#7a5440'); r(x - 3, 18 + h, 8, 5, '#78869a'); r(x - 3, 18 + h, 8, 1, '#b8c6d4'); } r(190, 15, 34, 3, '#5a3b34');
  r(226, 96, 30, 28, '#6d4430'); r(228, 98, 28, 5, '#2d6f93'); r(228, 98, 28, 1, '#8fd8ee'); r(226, 108, 30, 2, '#b98a4a'); r(226, 118, 30, 2, '#b98a4a');
  // the anvil: a horn to the left, a heel, a waist, a foot
  r(28, TOP + 1, 204, 12, '#120c22'); r(30, TOP + 2, 200, 9, '#5b6a80'); r(30, TOP + 2, 200, 2, '#c3d2de'); r(30, TOP + 9, 200, 2, '#3a465c');
  r(14, TOP + 3, 16, 4, '#5b6a80'); r(14, TOP + 3, 16, 1, '#c3d2de'); r(8, TOP + 4, 7, 2, '#47546a');
  r(74, TOP + 13, 108, 5, '#120c22'); r(76, TOP + 12, 104, 5, '#47546a'); r(92, TOP + 17, 72, 14, '#120c22'); r(94, TOP + 17, 68, 14, '#3a465c'); r(94, TOP + 17, 5, 14, '#5b6a80');
  r(72, TOP + 31, 112, 11, '#120c22'); r(74, TOP + 32, 108, 9, '#47546a'); r(74, TOP + 32, 108, 1, '#8b9cb0');
  return c;
}
/** The same picture as if it were red hot: its lights and darks on an ember's colours. */
function heated(src) {
  const c = sheet(src.width, src.height), g = c.getContext('2d'); g.drawImage(src, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height), v = d.data, ramp = [[92, 20, 18], [214, 62, 24], [255, 160, 48], [255, 236, 160], [255, 255, 236]];
  for (let i = 0; i < v.length; i += 4) { if (!v[i + 3]) continue; const l = Math.min(.999, (.3 * v[i] + .59 * v[i + 1] + .11 * v[i + 2]) / 255 * .8 + .12) * 4, n = Math.floor(l), k = l - n; for (let j = 0; j < 3; j++) v[i + j] = ramp[n][j] + (ramp[n + 1][j] - ramp[n][j]) * k; }
  g.putImageData(d, 0, 0); return c;
}
/** The hammer, its face at (x, y), lifted by `up` pixels and turned back as far as it is lifted. */
function drawHammer(g, x, y, up) {
  g.save(); g.translate(Math.round(x), Math.round(y - up)); g.rotate(Math.min(.62, up / 70));
  const r = (a, b, w, h, c) => { g.fillStyle = c; g.fillRect(a, b, w, h); };
  r(9, -21, 50, 7, '#140d24'); r(10, -20, 48, 5, '#a0623c'); r(10, -20, 48, 1, '#dc9c62'); r(44, -21, 9, 7, '#5e3426');
  r(-10, -31, 21, 31, '#140d24'); r(-9, -30, 19, 29, '#5d7186'); r(-9, -30, 5, 29, '#a5bccb'); r(6, -30, 4, 29, '#38475c'); r(-9, -5, 19, 4, '#d6e4ec'); r(-9, -24, 19, 3, '#f0b95a'); r(-9, -10, 19, 2, '#f0b95a');
  g.restore();
}

/**
 * piece(canvas, item, tier, how): draws a weapon as it is in that grade (view.js piece). icon: the small signs elsewhere.
 */
export function forgePage({ current, icon, piece = null, sound, saved = () => {}, reduced = false }) {
  const dlg = document.createElement('dialog');
  dlg.className = 'smithy'; dlg.setAttribute('aria-label', '铁匠铺');
  document.body.append(dlg);
  let picked = null, combo = 0, say = '', tone = '', raf = 0, canvas = null, locked = 0, show = null, turnBy = 0, bits = [], pops = [], rings = [];
  // the work under way as it is seen: the pointer's own clock, which stands still as a blow lands
  let run = null;
  const homes = () => current(), forge = () => homes()?.forge, clock = () => performance.now() / 1000;
  const node = (parent, tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; parent.append(e); return e; };
  const button = (parent, cls, text, note, act, why) => {
    const b = node(parent, 'button', cls); node(b, 'b', null, text); if (note || why) node(b, 'small', null, why || note);
    b.disabled = !!why; b.onclick = act; return b;
  };
  const buzz = (p) => { try { navigator.vibrate?.(p); } catch { /* not allowed here */ } };
  const chosen = () => forge().weapons().find((w) => w.id === picked) || forge().weapons()[0];
  const grade = (t) => forge().plan.grades[t], pct = (p) => (p > 1 ? '+' + Math.round((p - 1) * 100) + '%' : '无加成');
  let room = null; const pictures = new Map();
  /** The weapon lying on the anvil in grade t, cold and hot. */
  function lying(w, t) {
    const key = w.id + ':' + t;
    if (!pictures.has(key)) { const c = sheet(X1 - X0 + 12, 58); piece?.(c, w.d, t, { w: c.width, h: 58, lying: true, fill: .97 }); pictures.set(key, { cold: c, hot: heated(c) }); }
    return pictures.get(key);
  }
  const where = (now = clock()) => {
    if (!run) return .5;
    if (run.stopAt != null && now >= run.goAt) { run.start += run.goAt - run.stopAt; run.stopAt = null; } // it runs on from where it stood
    return pointer(Math.max(0, (run.stopAt ?? now) - run.start), run.secs);
  };
  const px = (x) => X0 + x * (X1 - X0);

  function sparks(x, y, n, color, force = 1, up = 1) {
    if (reduced) n = Math.ceil(n / 4);
    for (let i = 0; i < n; i++) { const a = Math.random() < .5 ? -1 : 1, v = (30 + Math.random() * 130) * force; bits.push({ x, y, vx: a * v * (.35 + Math.random() * .75), vy: -v * (.25 + Math.random() * .9) * up, t: 0, life: .28 + Math.random() * .5, c: Math.random() < .35 ? '#ffffff' : Math.random() < .6 ? '#ffd76a' : color, g: 260, len: 1 }); }
  }
  const steam = (n) => { if (reduced) n = Math.ceil(n / 3); for (let i = 0; i < n; i++) bits.push({ x: X0 + Math.random() * (X1 - X0), y: TOP - Math.random() * 8, vx: (Math.random() - .5) * 26, vy: -22 - Math.random() * 40, t: 0, life: .7 + Math.random() * .8, c: Math.random() < .5 ? '#e8f4ff' : '#b9cfe6', g: -8, size: 3 + Math.floor(Math.random() * 5), soft: true }); };
  const pop = (x, y, text, color, big = false) => pops.push({ x, y, text, color, big, t: 0 });

  function paintForge(g, now, dt) {
    room ??= smithyRoom();
    const w = run.w, r = forge().round, ago = now - run.hitAt, land = run.hit ? HOLD[run.hit] : 0, still = ago < land;
    const shake = !reduced && ago >= .045 && ago < .045 + run.jolt * .1 ? Math.round(Math.sin(now * 95) * run.jolt * 2.2) : 0;
    g.setTransform(1, 0, 0, 1, 0, shake);
    g.drawImage(room, 0, 0);
    // the hearth breathes, and lights the room
    const f = reduced ? .8 : .72 + Math.sin(now * 7) * .08 + Math.sin(now * 17.3) * .06;
    const glow = g.createRadialGradient(10, 80, 2, 10, 80, 110); glow.addColorStop(0, `rgba(255,140,50,${.62 * f})`); glow.addColorStop(1, 'rgba(255,90,30,0)'); g.fillStyle = glow; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 6; i++) { const h = 7 + Math.abs(Math.sin(now * (3 + i) + i * 2)) * 15; g.fillStyle = i % 2 ? '#ffb040' : '#ff7a2c'; g.fillRect(i * 3, Math.round(97 - h), 3, Math.round(h)); g.fillStyle = '#ffe9a0'; g.fillRect(i * 3, Math.round(97 - h * .45), 3, Math.round(h * .45)); }
    // the weapon: cold metal, hot over it as far as it still is, the next grade coming through blow by blow
    run.heat = Math.max(.25, run.heat - dt * .3); // red as it is struck, and one sees what it is made of again
    const goal = run.up != null ? run.done / run.need : 0; run.shown += (goal - run.shown) * Math.min(1, dt * 9);
    const lift = still ? 0 : ago < .3 ? Math.sin((ago - land) / (.3 - land) * Math.PI) * -2.4 * run.jolt : 0, wy = Math.round(TOP - 27 + lift), wx = X0 - 6;
    const pic = lying(w, w.t), next = run.up != null ? lying(w, run.up) : null;
    g.drawImage(pic.cold, wx, wy);
    if (next && run.shown > .01) { const cut = Math.round(next.cold.width * run.shown); g.drawImage(next.cold, 0, 0, cut, 58, wx, wy, cut, 58); if (run.shown < .995) { g.fillStyle = '#ffffff'; g.globalAlpha = .7; for (let y = 0; y < 14; y++) if ((y + Math.floor(now * 14)) % 3) g.fillRect(wx + cut, TOP - 6 + y, 1, 1); g.globalAlpha = 1; } }
    g.globalAlpha = run.heat * .6; g.drawImage(pic.hot, wx, wy); g.globalAlpha = 1;
    // where to strike: that part is white hot, and marked on the anvil's edge just under it
    if (r || still) {
      run.lit += (run.at - run.lit) * Math.min(1, dt * 16);
      const zone = run.zone * (X1 - X0), c = px(run.lit), a = Math.round(c - zone / 2), b = Math.round(c + zone / 2), beat = reduced ? 1 : .86 + Math.sin(now * 11) * .14, rim = EDGE * (X1 - X0);
      g.save(); g.beginPath(); g.rect(a, 0, b - a, H); g.clip(); g.globalAlpha = beat; g.drawImage(pic.hot, wx, wy); g.globalCompositeOperation = 'lighter'; g.globalAlpha = .55 * beat; g.drawImage(pic.hot, wx, wy); g.restore();
      const shine = g.createRadialGradient(c, TOP, 1, c, TOP, 34); shine.addColorStop(0, 'rgba(255,214,110,.5)'); shine.addColorStop(1, 'rgba(255,140,40,0)'); g.fillStyle = shine; g.fillRect(c - 36, TOP - 36, 72, 60);
      g.fillStyle = '#120c22'; g.fillRect(X0 - 2, TOP + 14, X1 - X0 + 4, 9); g.fillStyle = '#2f2550'; g.fillRect(X0, TOP + 16, X1 - X0, 5);
      g.fillStyle = '#9a5a2c'; g.fillRect(Math.round(a - rim), TOP + 16, Math.round(b - a + rim * 2), 5); g.fillStyle = '#ffcf4a'; g.fillRect(a, TOP + 15, b - a, 7); g.fillStyle = '#fff8d0'; g.fillRect(Math.round(c - zone * .17), TOP + 15, Math.max(1, Math.round(zone * .34)), 7);
    }
    // the hammer: over the work, down in a blink, still, then back up
    const x = px(where(now)), up = ago < .045 ? 40 * (1 - (ago / .045) ** 2) : ago < land + .045 ? 0 : ago < land + .2 ? 40 * (1 - (1 - (ago - land - .045) / .155) ** 2) : 40 + (reduced ? 0 : Math.sin(now * 5) * 1.5);
    if (r || ago < .5) {
      if (r) { g.fillStyle = '#fff'; g.fillRect(Math.round(x) - 1, TOP + 12, 2, 13); g.fillStyle = '#120c22'; g.fillRect(Math.round(x) - 2, TOP + 12, 1, 13); g.fillRect(Math.round(x) + 1, TOP + 12, 1, 13); g.globalAlpha = .28; g.fillStyle = '#fff'; for (let y = TOP - 36; y < TOP - 4; y += 4) g.fillRect(Math.round(x), y, 1, 2); g.globalAlpha = 1; }
      drawHammer(g, x, TOP - 3, up);
    }
    if (ago >= .045 && ago < .13 && run.hit !== 'off') { const k = 1 - (ago - .045) / .085, s = Math.round((run.hit === 'fine' ? 30 : run.hit === 'true' ? 21 : 9) * k); g.fillStyle = '#fff'; g.fillRect(Math.round(x) - s, TOP - 4, s * 2, 2); g.fillRect(Math.round(x) - 1, TOP - 3 - s, 2, s * 1.4); g.fillStyle = '#ffe27a'; g.fillRect(Math.round(x - s * .6), TOP - 6, Math.round(s * 1.2), 6); }
  }

  /** The weapon held up: turning slowly by itself, or as it is dragged. After a grade won, rays, and what it gained. */
  const stand = sheet(1, 1); let stood = '';
  function paintStand(g, now, dt) {
    const w = chosen(); if (!w) return;
    const c = grade(w.t).color, age = show ? now - show.at : 9, cx = W / 2, cy = 70;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#1c1430'; g.fillRect(0, 0, W, H);
    const halo = g.createRadialGradient(cx, cy, 4, cx, cy, 108); halo.addColorStop(0, mixHex(c, '#2a1d44', .35)); halo.addColorStop(.55, mixHex(c, '#1c1430', .8)); halo.addColorStop(1, '#1c1430'); g.fillStyle = halo; g.fillRect(0, 0, W, H);
    if (w.t >= 2 || show) { g.save(); g.translate(cx, cy); g.rotate(reduced ? 0 : now * .12); g.fillStyle = c; const n = 6 + w.t * 2; for (let i = 0; i < n; i++) { g.rotate(Math.PI * 2 / n); g.globalAlpha = (show ? .3 : .11) + (i % 2) * .05; g.beginPath(); g.moveTo(0, 0); g.lineTo(-7, -140); g.lineTo(7, -140); g.fill(); } g.restore(); g.globalAlpha = 1; }
    // the stone it stands on
    g.fillStyle = '#120c22'; g.fillRect(cx - 46, 131, 92, 14); g.fillStyle = '#4c3f68'; g.fillRect(cx - 44, 132, 88, 5); g.fillStyle = '#7b6a9e'; g.fillRect(cx - 44, 132, 88, 1); g.fillStyle = '#382c52'; g.fillRect(cx - 40, 137, 80, 7); g.fillStyle = c; for (let i = 0; i < 6; i++) if (i < w.t) g.fillRect(cx - 21 + i * 8, 139, 4, 3);
    if (!reduced) turnBy += dt * (show ? 1.5 : .55);
    const key = w.id + ':' + w.t + ':' + Math.round(turnBy * 22);
    if (key !== stood && piece) { stood = key; piece(stand, w.d, w.t, { w: 134, h: 134, turn: Math.sin(turnBy) * .95, tilt: -.5, fill: .94 }); }
    const rise = show && !reduced ? Math.max(0, 1 - age / .35) ** 2 * 26 : 0, bob = reduced ? 0 : Math.round(Math.sin(now * 1.6) * 1.6);
    g.drawImage(stand, Math.round(cx - 67), Math.round(cy - 69 + bob + rise));
    if (w.t >= 3 && !reduced && Math.random() < dt * (3 + w.t * 2)) bits.push({ x: cx + (Math.random() - .5) * 90, y: 118 - Math.random() * 90, vx: 0, vy: -9, t: 0, life: 1, c: Math.random() < .5 ? '#fff' : c, g: 0, glint: true });
    if (show && age < .2) { g.globalAlpha = 1 - age / .2; g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
  }

  function paint() {
    if (!dlg.open || !canvas?.isConnected) { raf = 0; return; }
    raf = requestAnimationFrame(paint);
    const now = clock(), dt = Math.min(.05, now - (paint.last || now)); paint.last = now;
    const g = canvas.getContext('2d'); g.imageSmoothingEnabled = false;
    if (run) paintForge(g, now, dt); else paintStand(g, now, dt);
    if (run && !forge().round && !forge().offer && now > run.endAt) finish();
    for (const o of rings) { o.t += dt; const k = o.t / .5; if (k < 1) { g.strokeStyle = o.c; g.globalAlpha = 1 - k; g.lineWidth = 2; g.beginPath(); g.ellipse(o.x, TOP, 6 + k * o.r, 2 + k * o.r * .3, 0, 0, 6.3); g.stroke(); } } rings = rings.filter((o) => o.t < .5); g.globalAlpha = 1;
    bits = bits.filter((b) => (b.t += dt) < b.life);
    for (const b of bits) {
      b.vy += (b.g || 0) * dt; b.x += b.vx * dt; b.y += b.vy * dt; const k = b.t / b.life;
      if (b.g > 0 && b.y > TOP + 1 && b.x > 28 && b.x < 230 && b.vy > 0) { b.vy *= -.42; b.vx *= .7; b.y = TOP + 1; }
      g.globalAlpha = b.soft ? .5 * (1 - k) : 1 - k * k; g.fillStyle = b.c; const X = Math.round(b.x), Y = Math.round(b.y);
      if (b.glint) { const s = k < .5 ? 2 : 1; g.fillRect(X - s, Y, s * 2 + 1, 1); g.fillRect(X, Y - s, 1, s * 2 + 1); }
      else if (b.len) { g.fillRect(X, Y, 2, 2); g.globalAlpha *= .5; g.fillRect(Math.round(b.x - b.vx * .018), Math.round(b.y - b.vy * .018), 2, 1); }
      else g.fillRect(X, Y, Math.round(b.size * (1 + k)), Math.round(b.size * (1 + k)));
    } g.globalAlpha = 1;
    g.textAlign = 'center'; pops = pops.filter((p) => (p.t += dt) < .8);
    for (const p of pops) { const k = p.t / .8, s = p.t < .09 ? .6 + p.t * 8 : 1.3 - Math.min(.3, (p.t - .09) * 3); g.save(); g.translate(Math.max(40, Math.min(W - 40, p.x)), p.y - 20 * (1 - (1 - k) ** 2)); g.scale(s, s); g.globalAlpha = k > .7 ? (1 - k) / .3 : 1; g.font = `800 ${p.big ? 17 : 13}px system-ui,sans-serif`; g.lineWidth = 3; g.strokeStyle = '#1a0f2a'; g.lineJoin = 'round'; g.strokeText(p.text, 0, 0); g.fillStyle = p.color; g.fillText(p.text, 0, 0); g.restore(); } g.globalAlpha = 1;
  }

  let told = () => {}, lights = () => {};
  function begin() {
    const r = forge().round, w = chosen(), now = clock();
    run = { w, need: r.need, done: r.hits, up: r.kind === 'grade' ? w.t + 1 : null, at: r.at, lit: r.at, zone: r.zone, secs: r.secs, start: now + .25, stopAt: null, hitAt: -9, hit: null, jolt: 0, heat: 1, shown: 0, endAt: Infinity };
    bits = []; pops = []; show = null;
  }
  function blow(x, now, at) {
    const f = forge(), r = f.round; if (!r || now < locked) return;
    const from = run.w.t, res = f.strike(x), kind = res.fine ? 'fine' : res.hit, hold = HOLD[kind], X = px(x);
    Object.assign(run, { hitAt: now, hit: kind, jolt: kind === 'fine' ? 1.6 : kind === 'true' ? 1 : kind === 'edge' ? .4 : 1.2 });
    // the hammer stands where it fell, then runs on from there
    const pause = .045 + hold; run.stopAt = at; run.goAt = locked = now + pause;
    if (res.hit === 'true') { combo++; run.heat = 1; sound('anvil', { n: combo - 1, fine: res.fine }); buzz(res.fine ? 32 : 18); setTimeout(() => { sparks(X, TOP - 3, res.fine ? 54 : 30, '#ff9a3c', res.fine ? 1.35 : 1); rings.push({ x: X, t: 0, r: res.fine ? 64 : 40, c: '#ffe6a0' }); pop(X, TOP - 34, res.fine ? '正中！' : '好锤', res.fine ? '#ffe45c' : '#ffffff', res.fine); }, 45); say = combo > 1 ? '连着 ' + combo + ' 锤' : ''; tone = 'good'; }
    else { combo = 0; sound(res.hit === 'edge' ? 'mend' : 'clank'); buzz(res.hit === 'edge' ? 8 : [30, 40, 30]); setTimeout(() => { sparks(X, TOP - 3, res.hit === 'edge' ? 8 : 5, '#8fa2b8', .6); pop(X, TOP - 34, res.hit === 'edge' ? '擦边' : res.saved ? '砧挡下了' : '偏了', res.hit === 'edge' ? '#ffd9a0' : '#ff8a78'); }, 45); say = res.hit === 'edge' ? '不算，再来' : ''; tone = res.hit === 'edge' ? '' : 'bad'; }
    if (res.done) {
      if (res.up) { run.done = run.need; run.endAt = now + .95; say = ''; setTimeout(() => { sound('quench'); steam(46); }, 260); }
      else if (res.fell) { run.endAt = now + 1; sparks(X, TOP - 3, 30, '#ff5a4a', 1.3); sound('thunder', { near: false }); say = '走火 · 跌回' + grade(res.t).name; tone = 'bad'; }
      else if (res.fizzled) { run.endAt = now + .9; say = '火候散了 · 料没了，品质没掉'; }
      else { say = f.offer.words.length > 1 ? '淬出 ' + f.offer.words.length + ' 条，挑一条' : '只淬出 1 条'; setTimeout(() => sound('quench'), 200); steam(20); setTimeout(() => { run = null; if (dlg.open) draw(); }, 650); }
      run.result = { ...res, from }; saved();
    } else setTimeout(() => { if (run && f.round === r) Object.assign(run, { at: r.at, done: r.hits }); }, pause * 1000);
    lights(); told();
  }
  /** The work is off the anvil: a grade won is shown, anything else goes back to the bench. */
  function finish() {
    const res = run.result; run = null; stood = ''; pops = []; rings = [];
    if (res?.up) { show = { at: clock(), from: res.from, to: res.t }; turnBy = -1.2; bits = []; const c = grade(res.t).color; for (let i = 0; i < (reduced ? 16 : 70); i++) { const a = Math.random() * 6.28, v = 40 + Math.random() * 120; bits.push({ x: W / 2, y: 70, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: .5 + Math.random() * .7, c: i % 3 ? c : '#fff', g: 40, len: 1 }); } sound('thunder', { near: true }); sound('chest'); buzz([40, 50, 90]); say = ''; }
    draw();
  }
  const strike = (e) => { if (!forge()?.round || !run) return; e?.preventDefault(); const now = clock(); if (now < locked) return; const at = e?.timeStamp > 0 && Math.abs(e.timeStamp / 1000 - now) < .2 ? e.timeStamp / 1000 : now; if (at < run.start) return; blow(where(at), now, at); };
  function start(slot = null) {
    const why = forge().start(chosen().id, slot);
    if (why) { say = why; tone = 'bad'; } else { combo = 0; say = '锤子走到烧亮的那段，就落锤'; tone = ''; sound('hook'); saved(); begin(); }
    draw();
  }
  function draw() {
    const f = forge(), h = homes().smithy; if (!f) return dlg.close();
    const w = chosen(); picked = w?.id;
    const keep = canvas; dlg.replaceChildren();
    const head = node(dlg, 'header'); node(head, 'h2', null, '铁匠铺');
    node(head, 'b', 'funds', f.gold() + ' 金　' + f.bag.def(f.plan.item).name + ' ' + f.bag.count(f.plan.item));
    const shut = node(head, 'button', 'shut', '×'); shut.setAttribute('aria-label', '离开'); shut.onclick = () => dlg.close();
    if (!w) { node(dlg, 'p', null, '身上没有武器'); return; }
    const grades = f.plan.grades, g = grades[w.t], round = f.round, offer = f.offer; dlg.style.setProperty('--grade', g.color);
    const body = node(dlg, 'div', 'hearth' + (run ? ' forging' : show ? ' won' : ''));
    const stage = node(body, 'div', 'stage');
    canvas = keep || sheet(W, H); stage.append(canvas); canvas.where = where; // (for the page's own checks)
    if (!raf) { paint.last = 0; raf = requestAnimationFrame(paint); }
    const line = () => { const p = node(stage, 'p', 'said'); p.setAttribute('role', 'status'); told = () => { p.textContent = say; p.className = 'said ' + tone; p.style.animation = 'none'; void p.offsetWidth; p.style.animation = ''; }; told(); };
    canvas.onpointerdown = canvas.onpointermove = null; stage.onpointerdown = null;
    if (run) {
      const top = node(stage, 'div', 'work'); node(top, 'b', null, w.d.name);
      if (run.up != null) { const to = node(top, 'span'); node(to, 'i', null, g.name).style.color = g.color; to.append(' → '); node(to, 'i', null, grades[run.up].name).style.color = grades[run.up].color; } else node(top, 'span', null, '淬词条');
      const pips = node(top, 'div', 'pips'); lights = () => { const r = f.round, n = r ? r.hits : run?.result?.up ? run.need : run?.done || 0; pips.replaceChildren(); for (let i = 0; i < run.need; i++) node(pips, 'i', i < n ? 'on' : ''); }; lights();
      line();
      const go = node(stage, 'button', 'hammer', '落锤'); stage.onpointerdown = strike; go.onclick = (e) => { if (e.detail === 0) strike(); }; go.focus({ preventScroll: true });
      node(stage, 'small', 'odds', run.up == null ? '正中出 3 条，擦边 2 条，偏了 1 条' : w.t >= f.plan.safe ? '偏了会跌一阶' : '偏了退一锤，这一阶不会跌');
      return;
    }
    if (show) {
      const card = node(stage, 'div', 'prize'); node(card, 'small', null, '锻成'); node(card, 'strong', null, g.name + ' · ' + w.d.name);
      const gain = node(card, 'div', 'gain'); node(gain, 'span', null, '伤害 ' + pct(grades[show.from].power)); node(gain, 'i', null, '▶'); const up = node(gain, 'b', null, pct(grades[show.from].power));
      const a = grades[show.from].power, b = g.power, at = show.at; const count = () => { if (!up.isConnected) return; const k = reduced ? 1 : Math.max(0, Math.min(1, (clock() - at - .35) / .5)); up.textContent = pct(a + (b - a) * k); if (k < 1) requestAnimationFrame(count); }; count();
      if (roomOf(w.t) > roomOf(show.from)) node(card, 'em', null, '多了一格词条');
      const go = node(card, 'button', 'forge-go', '收下'); go.onclick = () => { show = null; bits = []; draw(); }; go.focus({ preventScroll: true });
      return;
    }
    // dragged, it turns
    let hold = null; canvas.onpointerdown = (e) => { hold = e.clientX; canvas.setPointerCapture?.(e.pointerId); }; canvas.onpointermove = (e) => { if (hold == null || !e.buttons) return; turnBy += (e.clientX - hold) * .018; hold = e.clientX; };
    const plate = node(stage, 'div', 'plate'); node(plate, 'strong', 'title', w.d.name); const cap = node(plate, 'span', 'capsule'); node(cap, 'b', null, g.name); node(cap, 'i', null, w.t + '/' + (grades.length - 1) + ' 阶 · 伤害 ' + pct(g.power));
    line();
    const side = node(body, 'div', 'side');
    if (offer) {
      node(side, 'h3', null, '挑一条词条'); const old = f.plan.words[w.w[offer.slot]];
      for (const id of offer.words) { const x = f.plan.words[id]; button(side, 'word', x.name, x.about, () => { f.take(id); say = '换上了 · ' + x.name; tone = 'good'; sound('chest'); saved(); draw(); }); }
      button(side, 'word keep', old ? '留着 · ' + old.name : '都不要', old?.about, () => { f.take(null); say = ''; saved(); draw(); });
      return;
    }
    const racks = node(side, 'div', 'rack');
    for (const x of f.weapons()) {
      const b = node(racks, 'button'); b.style.setProperty('--grade', grades[x.t].color); b.setAttribute('aria-pressed', String(x.id === w.id));
      if (piece) { const c = sheet(44, 44); piece(c, x.d, x.t, { w: 44, h: 44, tilt: -.7 }); b.append(c); } else b.innerHTML = icon(x.d);
      node(b, 'small', null, x.d.name); if (x.held) node(b, 'u', null, '手上'); b.onclick = () => { picked = x.id; say = ''; tone = ''; stood = ''; draw(); };
    }
    const next = f.next(w.id), cost = (c) => f.bag.def(f.plan.item).name + ' ×' + c.n + ' · ' + c.gold + ' 金';
    if (next) button(side, 'forge-go', '锻打 → ' + next.to.name, '伤害 ' + pct(g.power) + ' → ' + pct(next.to.power) + ' · ' + next.need + ' 锤 · ' + cost(next) + (next.risk ? ' · 偏了跌一阶' : ''), () => start(), next.why);
    else node(side, 'p', 'peak', '已经是' + g.name + ' · 伤害 ' + pct(g.power));
    node(side, 'h3', null, '词条');
    for (let i = 0; i < 3; i++) {
      const x = f.plan.words[w.w[i]], c = f.rework(w.id, i), need = [1, 3, 5][i];
      if (roomOf(w.t) <= i) { node(side, 'div', 'word shut', '打到' + grades[need].name + '开第 ' + (i + 1) + ' 条'); continue; }
      button(side, 'word', x ? x.name + '　' + x.about : '空着', (x ? '重淬 · ' : '淬一条 · ') + cost(c), () => start(i), c.why);
    }
    const shut2 = f.lore().filter((x) => !x.known);
    if (shut2.length) node(side, 'p', 'lore', '盖了工场，能淬出的词条更多：' + [...new Set(shut2.map((x) => x.from))].map((from) => (homes().shopName?.(from) || from) + '（' + shut2.filter((x) => x.from === from).map((x) => x.name).join('、') + '）').join(' '));
    if (h.next) button(side, 'grow', h.next.name + '　' + h.price(h.next), h.next.about, () => { const why = homes().grow('smith'); if (why) { say = why; tone = 'bad'; } else { say = h.next?.name ? '扩建好了' : '铺子扩到头了'; tone = 'good'; sound('chest'); saved(); } draw(); }, h.short(h.next) && h.next.about + ' · ' + h.short(h.next));
  }
  dlg.addEventListener('keydown', (e) => { if (!run || !['Space', 'KeyF', 'Enter', 'KeyJ'].includes(e.code)) return; e.preventDefault(); e.stopPropagation(); if (!e.repeat) strike(e); });
  dlg.addEventListener('close', () => { forge()?.leave(); run = null; show = null; saved(); });
  return {
    get visible() { return dlg.open; },
    open() {
      if (!forge() || document.querySelector('dialog[open]')) return;
      if (document.pointerLockElement) document.exitPointerLock();
      say = ''; tone = ''; combo = 0; bits = []; pops = []; run = show = null; stood = ''; pictures.clear(); dlg.showModal(); draw(); dlg.scrollTop = 0;
    },
  };
}
