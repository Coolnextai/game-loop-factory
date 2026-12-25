// The smithy's page: the weapon over the fire, a bar with a lit place in it, a pointer that runs to and fro, one tap a
// blow (forge.js has the rules). Drawn small and blown up, so it is the game's own pixels. The world waits meanwhile.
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

const W = 132, H = 150;
const shade = (hex, k) => { const n = parseInt(hex.slice(1), 16); return '#' + [n >> 16, n >> 8 & 255, n & 255].map((v) => Math.round(Math.max(0, Math.min(255, k < 0 ? v * (1 + k) : v + (255 - v) * k))).toString(16).padStart(2, '0')).join(''); };
/** A weapon of `kind` in its grade's colour, point down, on small pixels round (cx, cy). */
function drawWeapon(g, kind, t, color, cx, cy, time) {
  const lite = shade(color, .55), dim = shade(color, -.38), ink = '#1a1430', gold = t >= 5 ? '#ffd76a' : t >= 3 ? '#e8b04a' : '#a87442', grip = '#6b3d36';
  const r = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(cx + x), Math.round(cy + y), w, h); };
  if (kind === 'bow') {
    for (let i = -42; i <= 42; i++) { const x = Math.round(Math.cos(i / 42 * 1.45) * 20 - 14), w = 5 - Math.floor(Math.abs(i) / 16); r(x - 1, i, w + 2, 1, ink); r(x, i, w, 1, i % 9 === 0 && t >= 3 ? lite : color); r(x, i, 1, 1, lite); r(x + w - 1, i, 1, 1, dim); }
    r(-12, -42, 1, 84, '#f4ead0'); r(3, -7, 8, 14, ink); r(4, -6, 6, 12, grip); r(4, -6, 6, 2, gold); r(4, 4, 6, 2, gold);
    for (const s of [-1, 1]) { r(-13, s * 41 - 2, 5, 4, gold); }
    return;
  }
  if (kind === 'spear' || kind === 'staff') {
    r(-3, -48, 6, 74, ink); r(-2, -48, 4, 74, grip); r(-2, -48, 1, 74, '#a8694e');
    for (const y of [-40, -18, 4]) r(-3, y, 6, 3, gold);
    if (kind === 'spear') { for (let i = 0; i < 28; i++) { const w = i < 7 ? 3 + i : Math.max(1, 10 - Math.floor((i - 7) * .46)); r(-w - 1, 24 + i, w * 2 + 2, 1, ink); r(-w, 24 + i, w, 1, lite); r(0, 24 + i, w, 1, i % 4 === 0 && t >= 3 ? lite : color); } r(-8, 20, 16, 4, gold); }
    else { for (let i = -11; i <= 11; i++) { const w = Math.round(Math.sqrt(121 - i * i)); r(-w - 1, 36 + i, w * 2 + 2, 1, ink); r(-w, 36 + i, w * 2, 1, color); r(-w + 2, 36 + i, Math.max(1, Math.floor(w / 2)), 1, i < 2 ? lite : color); } r(-3, 34, 6, 1, '#fff'); r(-1, 32, 2, 6, '#fff'); for (const s of [-1, 1]) { r(s * 13 - 1, 25, 3, 16, gold); r(s * 10 - 1, 22, 4, 4, gold); } }
    return;
  }
  const curve = kind === 'cutlass' ? (i) => Math.round(Math.sin(i / 58 * 2.4) * 8 - 2) : () => 0;
  for (let i = 0; i < 62; i++) {
    const w = i > 54 ? Math.max(1, 6 - Math.ceil((i - 54) * .7)) : kind === 'cutlass' ? 5 + Math.floor(i / 18) : 6, x = curve(i);
    r(x - w - 1, -16 + i, w * 2 + 2, 1, ink); r(x - w, -16 + i, w, 1, lite); r(x, -16 + i, w, 1, color); r(x + w - 1, -16 + i, 1, 1, dim); r(x, -16 + i, 1, 1, dim);
    if (t >= 3 && i % 11 === 5) { r(x - 2, -16 + i, 4, 1, '#fff'); r(x - 1, -17 + i, 2, 3, '#fff'); }
  }
  r(-15, -21, 30, 7, ink); r(-14, -20, 28, 5, gold); r(-14, -20, 28, 1, '#fff2c0'); r(-3, -23, 6, 10, ink); r(-2, -22, 4, 8, color);
  r(-4, -42, 8, 20, ink); r(-3, -41, 6, 19, grip); for (let i = 0; i < 5; i++) r(-3, -39 + i * 4, 6, 1, gold); r(-5, -48, 10, 7, ink); r(-4, -47, 8, 5, gold);
  if (t >= 4 && Math.sin(time * 9) > .1) for (let i = 0; i < 4; i++) r((i % 2 ? 9 : -12) + Math.round(Math.sin(time * 31 + i * 7) * 3), -8 + i * 15, 3, 1, '#fff');
}
function drawHammer(g, x, y, k) {
  g.save(); g.translate(x, y); g.rotate(-1.05 + k * 1.5);
  const r = (a, b, w, h, c) => { g.fillStyle = c; g.fillRect(a, b, w, h); };
  r(-3, -34, 6, 40, '#1a1430'); r(-2, -34, 4, 39, '#a0623c'); r(-2, -34, 1, 39, '#d6965e');
  r(-14, -46, 28, 16, '#1a1430'); r(-13, -45, 26, 14, '#5a7080'); r(-13, -45, 26, 3, '#a9c3cc'); r(-13, -34, 26, 3, '#38485a'); r(-13, -45, 4, 14, '#ffc05f'); r(9, -45, 4, 14, '#ffc05f');
  g.restore();
}

export function forgePage({ current, icon, sound, saved = () => {}, reduced = false }) {
  const dlg = document.createElement('dialog');
  dlg.className = 'smithy'; dlg.setAttribute('aria-label', '铁匠铺');
  document.body.append(dlg);
  let picked = null, bar = null, combo = 0, say = '', tone = '', swing = -9, shake = 0, flash = -9, bolt = null, bits = [], raf = 0, ring = -9, canvas = null, held = false;
  const homes = () => current(), forge = () => homes()?.forge;
  const node = (parent, tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; parent.append(e); return e; };
  const button = (parent, cls, text, note, act, why) => {
    const b = node(parent, 'button', cls); node(b, 'b', null, text); if (note || why) node(b, 'small', null, why || note);
    b.disabled = !!why; b.onclick = act; return b;
  };
  const chosen = () => forge().weapons().find((w) => w.id === picked) || forge().weapons()[0];
  function burst(n, color, y = 62, wide = 1) { if (reduced) n = Math.ceil(n / 4); for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = (20 + Math.random() * 70) * wide; bits.push({ x: W / 2, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 26, t: 0, life: .35 + Math.random() * .5, c: Math.random() < .4 ? '#fff' : color }); } }
  function paint() {
    if (!dlg.open || !canvas?.isConnected) { raf = 0; return; }
    raf = requestAnimationFrame(paint);
    const now = performance.now() / 1000, dt = Math.min(.05, now - (paint.last || now)); paint.last = now;
    const g = canvas.getContext('2d'), w = chosen(); if (!w) return;
    const grade = forge().plan.grades[w.t], busy = forge().round;
    g.clearRect(0, 0, W, H);
    // the grade's light behind it, a ring from the better ones
    const halo = g.createRadialGradient(W / 2, 68, 4, W / 2, 68, 58); halo.addColorStop(0, grade.color + (w.t ? '66' : '2e')); halo.addColorStop(1, grade.color + '00'); g.fillStyle = halo; g.fillRect(0, 0, W, H);
    if (w.t >= 3) for (let i = 0; i < 28; i++) { const a = i / 28 * 6.283 + (reduced ? 0 : now * .35); g.fillStyle = i % 4 ? grade.color : '#fff'; g.globalAlpha = i % 4 ? .5 : .95; g.fillRect(Math.round(W / 2 + Math.cos(a) * 54), Math.round(68 + Math.sin(a) * 56), 2, 2); } g.globalAlpha = 1;
    // embers off the hearth
    if (!reduced && Math.random() < .3) bits.push({ x: 20 + Math.random() * 92, y: H, vx: 0, vy: -24 - Math.random() * 20, t: 0, life: 1.4, c: '#ff9a4a', up: true });
    const hit = now - swing, k = hit < .09 ? hit / .09 : hit < .34 ? 1 - (hit - .09) / .25 : 0, off = now < shake && !reduced ? Math.round(Math.sin(now * 90) * 2) : 0;
    const bob = reduced ? 0 : Math.round(Math.sin(now * 1.7) * 1.4);
    drawWeapon(g, w.d.fight?.weapon || 'blade', w.t, grade.color, W / 2 + off, 68 + bob, now);
    if (busy) drawHammer(g, W - 16 - k * 14, 84 - k * 10, k);
    const gone = now - ring; if (gone < .7) { g.strokeStyle = grade.color; g.lineWidth = 3; g.globalAlpha = 1 - gone / .7; g.beginPath(); g.arc(W / 2, 68, 14 + gone * 72, 0, 6.3); g.stroke(); g.globalAlpha = 1; }
    if (bolt && now - bolt.t < .42) { g.fillStyle = now - bolt.t < .12 || (now * 40 | 0) % 2 ? '#fff' : bolt.c; for (const [x, y, n] of bolt.p) g.fillRect(x, y, n, 4); }
    if (now - flash < .16) { g.globalAlpha = .75 * (1 - (now - flash) / .16); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    bits = bits.filter((b) => (b.t += dt) < b.life);
    for (const b of bits) { if (!b.up) b.vy += 150 * dt; b.x += b.vx * dt; b.y += b.vy * dt; g.fillStyle = b.c; g.globalAlpha = 1 - b.t / b.life; g.fillRect(Math.round(b.x), Math.round(b.y), 2, 2); } g.globalAlpha = 1;
  }
  function strikeBolt(color) {
    const p = []; let x = W / 2 + 14;
    for (let y = 0; y < 66; y += 4) { x += Math.round((Math.random() - .5) * 14 + (W / 2 - x) * .2); p.push([x, y, y % 12 ? 3 : 5]); if (Math.random() < .3) for (let j = 1; j < 5; j++) p.push([x + j * (Math.random() < .5 ? 3 : -3), y + j * 3, 2]); }
    bolt = { t: performance.now() / 1000, c: color, p };
  }
  function blow(x) {
    const f = forge(), r = f.round; if (!r) return;
    const was = f.weapons().find((w) => w.id === r.id).t, res = f.strike(x), now = performance.now() / 1000, color = f.plan.grades[was].color;
    swing = now;
    if (res.hit === 'true') { combo++; burst(res.fine ? 26 : 14, res.fine ? '#ffe066' : color); sound('block'); say = res.fine ? '正中火候' : '好锤'; tone = 'good'; }
    else { combo = 0; sound(res.hit === 'edge' ? 'mend' : 'hit'); say = res.hit === 'edge' ? '擦边 · 不算，再来' : res.saved ? '星铁砧挡下了这一次' : '偏了'; tone = res.hit === 'edge' ? '' : 'bad'; shake = now + .25; }
    if (res.up) { const g = f.plan.grades[res.t]; flash = ring = now; strikeBolt(g.color); burst(60, g.color, 62, 1.5); sound('thunder', { near: true }); say = '锻成 · ' + g.name; tone = 'up'; }
    else if (res.fell) { flash = now; strikeBolt('#ff5a4a'); burst(26, '#ff5a4a'); sound('thunder', { near: false }); say = '走火 · 跌回' + f.plan.grades[res.t].name; tone = 'bad'; }
    else if (res.fizzled) { say = '火候散了 · 料没了，品质没掉'; }
    else if (res.done) { say = f.offer.words.length > 1 ? '淬出 ' + f.offer.words.length + ' 条，挑一条' : '只淬出 1 条'; tone = 'good'; ring = now; }
    if (res.done) { saved(); held = true; setTimeout(() => { held = false; if (dlg.open) draw(); }, res.up || res.fell ? 700 : 380); lights(); told(); return; }
    bar.at(f.round.at, f.round.zone, f.round.secs, true); lights(); told();
  }
  let told = () => {}, lights = () => {};
  const strike = (e) => { if (!forge()?.round || held) return; e?.preventDefault(); blow(bar.read(e?.timeStamp > 0 && Math.abs(e.timeStamp - performance.now()) < 200 ? e.timeStamp : undefined)); };
  function start(slot = null) {
    const why = forge().start(chosen().id, slot);
    if (why) { say = why; tone = 'bad'; } else { say = '指针进亮区就落锤'; tone = ''; combo = 0; sound('hook'); saved(); }
    draw();
  }
  function draw() {
    const f = forge(), h = homes().smithy; if (!f) return dlg.close();
    const w = chosen(); picked = w?.id;
    bar?.stop(); const keep = canvas; dlg.replaceChildren();
    const head = node(dlg, 'header'); node(head, 'h2', null, '铁匠铺');
    node(head, 'b', 'funds', f.gold() + ' 金　' + f.bag.def(f.plan.item).name + ' ' + f.bag.count(f.plan.item));
    const shut = node(head, 'button', 'shut', '×'); shut.setAttribute('aria-label', '离开'); shut.onclick = () => dlg.close();
    if (!w) { node(dlg, 'p', null, '身上没有武器'); return; }
    const grades = f.plan.grades, g = grades[w.t], round = f.round, offer = f.offer; dlg.style.setProperty('--grade', g.color);
    const body = node(dlg, 'div', 'hearth' + (round ? ' forging' : ''));
    const stage = node(body, 'div', 'stage');
    const cap = node(stage, 'div', 'capsule'); node(cap, 'span', null, w.t + '/' + (grades.length - 1) + ' 阶'); node(cap, 'b', null, g.name);
    if (combo > 1) node(stage, 'div', 'combo', '✦' + combo);
    canvas = keep || document.createElement('canvas'); canvas.width = W; canvas.height = H; stage.append(canvas);
    node(stage, 'strong', 'title', (w.t ? g.name + ' · ' : '') + w.d.name);
    const pips = node(stage, 'div', 'pips'); lights = () => { const r = f.round; pips.replaceChildren(); if (round) for (let i = 0; i < round.need; i++) node(pips, 'i', i < (r ? r.hits : tone === 'up' || tone === 'good' ? round.need : 0) ? 'on' : ''); }; lights();
    if (round) {
      const strip = node(stage, 'div', 'strip'); bar = timingBar(strip); bar.at(round.at, round.zone, round.secs);
      const go = node(stage, 'button', 'hammer', '落锤'); stage.onpointerdown = strike; go.onclick = (e) => { if (e.detail === 0) strike(); }; go.focus({ preventScroll: true });
    }
    const line = node(stage, 'p', 'said'); line.setAttribute('role', 'status'); told = () => { line.textContent = say; line.className = 'said ' + tone; line.style.animation = 'none'; void line.offsetWidth; line.style.animation = ''; const c = stage.querySelector('.combo'); if (c) c.textContent = combo > 1 ? '✦' + combo : ''; else if (combo > 1) stage.querySelector('.capsule').after(Object.assign(document.createElement('div'), { className: 'combo', textContent: '✦' + combo })); }; told();
    if (!raf) raf = requestAnimationFrame(paint);
    if (round) { node(stage, 'small', 'odds', (round.kind === 'word' ? '正中出 3 条，擦边 2 条，偏了 1 条' : '亮区 ' + (round.zone * 100).toFixed(1) + '%　' + (w.t >= f.plan.safe ? '偏了会跌一阶' : '偏了退一锤，这一阶不会跌'))); return; }
    const side = node(body, 'div', 'side');
    if (offer) {
      node(side, 'h3', null, '挑一条词条'); const old = f.plan.words[w.w[offer.slot]];
      for (const id of offer.words) { const x = f.plan.words[id]; button(side, 'word', x.name, x.about, () => { f.take(id); say = '换上了 · ' + x.name; tone = 'good'; sound('chest'); saved(); draw(); }); }
      button(side, 'word keep', old ? '留着 · ' + old.name : '都不要', old?.about, () => { f.take(null); say = ''; saved(); draw(); });
      return;
    }
    const racks = node(side, 'div', 'rack');
    for (const x of f.weapons()) { const b = node(racks, 'button'); b.innerHTML = icon(x.d); b.style.setProperty('--grade', grades[x.t].color); b.setAttribute('aria-pressed', String(x.id === w.id)); node(b, 'small', null, x.d.name + (x.held ? ' · 手上' : '')); b.onclick = () => { picked = x.id; say = ''; tone = ''; draw(); }; }
    const next = f.next(w.id), cost = (c) => f.bag.def(f.plan.item).name + ' ×' + c.n + ' · ' + c.gold + ' 金';
    const pct = (p) => '+' + Math.round((p - 1) * 100) + '%';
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
    if (h.next) button(side, 'grow', h.next.name + '　' + h.price(h.next), h.next.about, () => { const why = homes().grow('smith'); if (why) { say = why; tone = 'bad'; } else { say = h.next.name + '好了'; tone = 'good'; sound('chest'); saved(); } draw(); }, h.short(h.next) && h.next.about + ' · ' + h.short(h.next));
  }
  dlg.addEventListener('keydown', (e) => { if (!forge()?.round || !['Space', 'KeyF', 'Enter', 'KeyJ'].includes(e.code)) return; e.preventDefault(); e.stopPropagation(); if (!e.repeat) strike(); });
  dlg.addEventListener('close', () => { forge()?.leave(); bar?.stop(); saved(); });
  return {
    get visible() { return dlg.open; },
    open() {
      if (!forge() || document.querySelector('dialog[open]')) return;
      if (document.pointerLockElement) document.exitPointerLock();
      say = ''; tone = ''; combo = 0; bits = []; dlg.showModal(); draw(); dlg.scrollTop = 0;
    },
  };
}
