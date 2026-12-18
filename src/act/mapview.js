// The minimap, the map panel and the "next thing" line (样板关 SP.13; P1, P3): the picture from above
// (guide.js mapPicture) drawn once, then each frame the hero, the people, the chests, the gates and boats,
// and where the next thing is. The line under the health bars says what to do next, how far it is and
// which way (an arrow turned as the camera is). M (or the map button) opens the whole map with its names.
import { mapPicture } from './guide.js';

export const MAP_RADIUS = 40; // m from the hero to the minimap's edge
export function actorsForMap(combat, feet) {
  return [...combat.foes, ...combat.allies].filter((f) => !f.gone && !f.obscured && f.hp > 0
    && Math.hypot(f.ch.feet[0] - feet[0], f.ch.feet[2] - feet[2]) < MAP_RADIUS)
    .map((f) => ({ at: f.ch.feet, alert: f.aware, friend: f.side === 'ally', wild: f.pet }));
}

const el = (tag, cls, parent = document.body) => { const e = document.createElement(tag); if (cls) e.className = cls; parent.appendChild(e); return e; };

export function createMapView(level, { coarse = false } = {}) {
  const pic = mapPicture(level, { size: 512 });
  const base = document.createElement('canvas'); base.width = pic.w; base.height = pic.h;
  base.getContext('2d').putImageData(new ImageData(pic.data, pic.w, pic.h), 0, 0);
  const scale = pic.w / pic.span; // px per m on the base picture

  const mini = el('canvas', 'hud minimap'); const M = coarse ? 120 : 160; mini.width = M * 2; mini.height = M * 2;
  mini.style.width = mini.style.height = `${M}px`;
  mini.addEventListener('click', () => toggle(true)); // a tap on the minimap opens the map (phones have no M)
  const goal = el('div', 'hud goal'); goal.hidden = true;
  goal.innerHTML = '<span class="arrow">▲</span><span class="text"></span><span class="far"></span>';
  const [arrow, gText, gFar] = goal.children;
  const panel = el('div', 'hud mappanel'); panel.hidden = true;
  const big = el('canvas', '', panel); const hint = el('div', 'hint', panel);
  hint.textContent = (level.pets ? '金色野生 · 青色伙伴 · 红色来敌　' : '') + (coarse ? '点一下关上' : 'M 或 Esc 关上');
  panel.addEventListener('click', () => toggle(false));

  let last = null;
  function marks(ctx, toCanvas, s, { names = false } = {}) {
    const { feet, yaw, next, spots, foes } = last;
    const dot = (p, r, fill, stroke = 'rgba(0,0,0,0.55)') => { const [x, y] = toCanvas(p); ctx.beginPath(); ctx.arc(x, y, r * s, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = s; ctx.strokeStyle = stroke; ctx.stroke(); };
    for (const sp of spots) {
      if (sp.kind === 'person') dot(sp.at, 3, '#b48ad8');
      else if (sp.kind === 'chest' && !sp.opened) dot(sp.at, 2.5, '#8a5a2b');
      else if (sp.kind === 'gate' || sp.kind === 'boat') dot(sp.at, 3, sp.open === false ? '#6c7a86' : '#2b8fd8');
      else if (sp.kind === 'board' || sp.kind === 'invest') dot(sp.at, 2.5, '#e0b94a');
    }
    for (const f of foes) {
      if (f.friend) dot(f.at, 3.5, '#36ffe1');
      else if (f.wild) dot(f.at, 3.5, '#ffd444');
      else dot(f.at, f.alert ? 3 : 2.2, f.alert ? '#ff3b2e' : '#c0453a');
    }
    if (names) {
      ctx.font = `${12 * s}px sans-serif`; ctx.textAlign = 'center'; ctx.lineWidth = 3 * s; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.fillStyle = '#222';
      for (const lb of level.labels || []) { const [x, y] = toCanvas(lb.at); ctx.strokeText(lb.text, x, y - 6 * s); ctx.fillText(lb.text, x, y - 6 * s); }
    }
    if (next?.at) {
      const [x, y] = toCanvas(next.at); const t = (performance.now() / 600) % 1;
      ctx.beginPath(); ctx.arc(x, y, (6 + 6 * t) * s, 0, Math.PI * 2); ctx.strokeStyle = `rgba(230,40,30,${1 - t})`; ctx.lineWidth = 2.5 * s; ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, 3.5 * s, 0, Math.PI * 2); ctx.fillStyle = next.why === 'wild' ? '#ffd444' : '#e6281e'; ctx.fill();
    }
    // the hero: a white arrow its way (north up, east = -x on the right: guide.js)
    const [hx, hy] = toCanvas(feet);
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(-yaw);
    ctx.beginPath(); ctx.moveTo(0, -7 * s); ctx.lineTo(5 * s, 5 * s); ctx.lineTo(0, 2.5 * s); ctx.lineTo(-5 * s, 5 * s); ctx.closePath();
    ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#222'; ctx.lineWidth = 1.5 * s; ctx.stroke(); ctx.restore();
  }
  function drawMini() {
    const ctx = mini.getContext('2d'); const W = mini.width; const s = W / M;
    const [cx, cy] = pic.toPx(last.feet[0], last.feet[2]); const half = MAP_RADIUS * scale;
    ctx.save(); ctx.clearRect(0, 0, W, W);
    ctx.beginPath(); ctx.arc(W / 2, W / 2, W / 2 - s, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#3f6f8f'; ctx.fillRect(0, 0, W, W);
    ctx.drawImage(base, cx - half, cy - half, half * 2, half * 2, 0, 0, W, W);
    const toCanvas = (p) => { const [x, y] = pic.toPx(p[0], p[2]); return [(x - cx) / (half * 2) * W + W / 2, (y - cy) / (half * 2) * W + W / 2]; };
    marks(ctx, toCanvas, s);
    // a target off the minimap: an arrowhead on its rim
    if (last.next?.at) {
      const [tx, ty] = toCanvas(last.next.at); const dx = tx - W / 2; const dy = ty - W / 2; const d = Math.hypot(dx, dy);
      if (d > W / 2 - 8 * s) {
        const a = Math.atan2(dy, dx); const r = W / 2 - 9 * s;
        ctx.save(); ctx.translate(W / 2 + Math.cos(a) * r, W / 2 + Math.sin(a) * r); ctx.rotate(a + Math.PI / 2);
        ctx.beginPath(); ctx.moveTo(0, -7 * s); ctx.lineTo(6 * s, 5 * s); ctx.lineTo(-6 * s, 5 * s); ctx.closePath(); ctx.fillStyle = '#e6281e'; ctx.fill(); ctx.restore();
      }
    }
    ctx.restore();
    ctx.beginPath(); ctx.arc(W / 2, W / 2, W / 2 - s, 0, Math.PI * 2); ctx.lineWidth = 2 * s; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke();
    ctx.font = `bold ${11 * s}px sans-serif`; ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText('北', W / 2, 13 * s);
  }
  function drawBig() {
    const size = Math.min(innerWidth, innerHeight) * 0.86; const s = devicePixelRatio || 1;
    big.width = big.height = Math.round(size * s); big.style.width = big.style.height = `${Math.round(size)}px`;
    const ctx = big.getContext('2d'); const W = big.width;
    ctx.drawImage(base, 0, 0, W, W);
    const toCanvas = (p) => { const [x, y] = pic.toPx(p[0], p[2]); return [x / pic.w * W, y / pic.h * W]; };
    marks(ctx, toCanvas, s * Math.max(1, size / 420), { names: true });
  }
  function toggle(on = panel.hidden) { panel.hidden = !on; if (on && last) drawBig(); }

  return {
    mini, goal, // the minimap and the next-thing line, placed by the hud's zones (ui.js)
    get open() { return !panel.hidden; },
    toggle,
    /** Each frame: feet, yaw (the hero's), camYaw, next (guide.js nextThing), spots and foes as they are now. */
    update({ feet, yaw, camYaw, next, spots = [], foes = [] }) {
      last = { feet, yaw, next, spots, foes };
      drawMini();
      if (!panel.hidden) drawBig();
      goal.hidden = !next;
      if (next) {
        if (gText.textContent !== next.text) gText.textContent = next.text;
        if (next.at) {
          const dx = next.at[0] - feet[0]; const dz = next.at[2] - feet[2]; const d = Math.hypot(dx, dz);
          // the arrow turned as the camera looks: facing +z (north), -x (east) is on the right (three.js)
          const rel = Math.atan2(dx, dz) - camYaw;
          arrow.style.transform = `rotate(${-rel}rad)`; arrow.hidden = d < 3;
          gFar.textContent = d < 3 ? '就在这儿' : `${Math.round(d)} 米`;
        } else { arrow.hidden = true; gFar.textContent = ''; }
      }
    },
  };
}
