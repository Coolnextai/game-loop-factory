// Generic 2D view for any grid game that implements the observation contract
// (docs/contracts.md section 2). Reads logic.observe(state) only, so a newly
// generated rule module is playable without a hand-made renderer.
import * as logic from './logic.js';

const KIND_COLORS = ['#ffd166', '#c792ea', '#82aaff', '#f78c6c', '#89ddff', '#c3e88d', '#ff9cac', '#b2ccd6'];
function colorOf(kind) {
  let h = 0;
  for (const ch of String(kind)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return KIND_COLORS[h % KIND_COLORS.length];
}

export function createView(canvas) {
  const ctx = canvas.getContext('2d');
  let size = 24;
  let ox = 0;
  let oy = 0;
  function fit(o) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = canvas.clientWidth || window.innerWidth;
    const H = canvas.clientHeight || window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const padH = document.body.classList.contains('touch') ? 190 : 0; // on-screen pad below the map
    size = Math.max(4, Math.floor(Math.min((W - 24) / o.w, (H - 70 - padH) / o.h)));
    ox = Math.floor((W - size * o.w) / 2);
    oy = padH ? 54 : Math.floor((H - size * o.h) / 2) + 20;
  }
  const at = (mx, my) => [ox + (mx / 1000 + 0.5) * size, oy + (my / 1000 + 0.5) * size];
  function tileRect(t, color, inset = 0) {
    ctx.fillStyle = color;
    ctx.fillRect(ox + t[0] * size + inset, oy + t[1] * size + inset, size - 2 * inset, size - 2 * inset);
  }
  function disc(x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  function label(t, text, color) {
    ctx.fillStyle = color;
    ctx.font = `${Math.max(9, Math.floor(size * 0.42))}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, ox + (t[0] + 0.5) * size, oy + (t[1] + 0.5) * size);
  }
  function render(state) {
    const o = logic.observe(state);
    fit(o);
    ctx.fillStyle = '#0e121a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let y = 0; y < o.h; y++) {
      for (let x = 0; x < o.w; x++) tileRect([x, y], o.walls[y * o.w + x] ? '#3a4660' : '#1b2230', 0.5);
    }
    for (const p of o.props || []) {
      tileRect(p.tile, colorOf(p.kind) + '55', size * 0.08);
      label(p.tile, String(p.kind)[0].toUpperCase(), colorOf(p.kind));
    }
    tileRect(o.goal.tile, o.goal.open ? '#55e39b' : '#5c6378', size * 0.12);
    for (const t of o.targets) {
      const [x, y] = at(t.tile[0] * 1000, t.tile[1] * 1000);
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4); ctx.fillStyle = '#ffd166'; ctx.fillRect(-size * 0.17, -size * 0.17, size * 0.34, size * 0.34); ctx.restore();
    }
    for (const e of o.enemies) {
      const [x, y] = at(e.pos[0], e.pos[1]);
      disc(x, y, size * 0.34, !e.active ? '#6b6f7a' : e.chasing ? '#ff5a5f' : '#c2585c');
    }
    const blink = o.player.invuln > 0 && Math.floor(o.tick / 3) % 2 === 0;
    const [px, py] = at(o.player.pos[0], o.player.pos[1]);
    disc(px, py, size * 0.36, blink ? '#ffffff' : '#7fe3ff');
  }
  return { render, rebuild: () => {} };
}
