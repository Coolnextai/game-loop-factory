// What the player knows about a big world, drawn from the world and observe()
// only: a compass strip of the landmarks they have seen (and the game's own
// marks and goal), and a map (M) of the ground they have walked near, the
// places they found and the journal. Nothing here knows the game.
import * as E from './engine/index.js';

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

const EXPLORE = 16; // meters per explored cell
const SEE = 48; // meters around the player that count as explored
const VIEW = 1000; // landmarks farther than this are not seen

// terrain-only line of sight, one sample per column: cheap enough for a few checks per frame
function terrainSight(world, a, b) {
  const d = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const n = Math.max(2, Math.ceil(d / world.cell));
  for (let k = 1; k < n; k++) {
    const t = k / n;
    const x = a[0] + (b[0] - a[0]) * t; const z = a[2] + (b[2] - a[2]) * t;
    const y = a[1] + (b[1] - a[1]) * t;
    if (E.columnHeight(world, x, z) > y) return false;
  }
  return true;
}

export function createAtlas(world, root) {
  const marks = world.landmarks || [];
  const seen = new Set();
  const found = new Set();
  const EX = Math.ceil(world.sizeM[0] / EXPLORE); const EZ = Math.ceil(world.sizeM[1] / EXPLORE);
  const explored = new Uint8Array(EX * EZ);
  let next = 0;
  let journal = [];

  // ---- compass strip
  const compass = el('div', 'compass');
  const strip = el('div', 'strip');
  compass.append(strip);
  root.append(compass);
  // the corner panels sit under the strip, so a narrow window does not lay one over the other
  document.body.classList.add('has-compass');

  // ---- map overlay
  const overlay = el('div', 'atlas');
  overlay.hidden = true;
  const canvas = el('canvas', 'atlas-map');
  const side = el('div', 'atlas-side');
  overlay.append(canvas, side);
  document.body.append(overlay);
  let base = null;

  function baseImage() {
    const { W, D, heights, mats, materialIds, materials } = world;
    const c = document.createElement('canvas');
    c.width = W; c.height = D;
    const g = c.getContext('2d');
    const img = g.createImageData(W, D);
    const rgb = materialIds.map((m) => {
      const hex = ((materials[m] || {}).color || '#8a8f7a').replace('#', '');
      return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
    });
    for (let z = 0; z < D; z++) {
      for (let x = 0; x < W; x++) {
        const i = z * W + x;
        const h = heights[i];
        let col = rgb[mats[i]];
        // light from the north-west
        const hw = heights[z * W + Math.max(0, x - 1)]; const hn = heights[Math.max(0, z - 1) * W + x];
        let k = 1 + Math.max(-0.35, Math.min(0.35, ((hw - h) + (hn - h)) * 0.12));
        if (h < world.waterLevel) { col = [47, 120, 160]; k = 0.75 + 0.25 * Math.max(0, 1 + (h - world.waterLevel) / 6); }
        img.data[i * 4] = col[0] * k; img.data[i * 4 + 1] = col[1] * k; img.data[i * 4 + 2] = col[2] * k; img.data[i * 4 + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  function drawMap(obs) {
    if (!base) base = baseImage();
    const size = Math.floor(Math.min(window.innerWidth * 0.62, window.innerHeight * 0.86));
    const sx = size / world.sizeM[0]; const sz = size / world.sizeM[1];
    const s = Math.min(sx, sz);
    canvas.width = Math.round(world.sizeM[0] * s); canvas.height = Math.round(world.sizeM[1] * s);
    const g = canvas.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(base, 0, 0, canvas.width, canvas.height);
    // fog over ground never walked near (soft edges: a small image scaled up)
    const fog = document.createElement('canvas');
    fog.width = EX; fog.height = EZ;
    const fg = fog.getContext('2d');
    const fi = fg.createImageData(EX, EZ);
    for (let k = 0; k < EX * EZ; k++) { fi.data[k * 4] = 12; fi.data[k * 4 + 1] = 16; fi.data[k * 4 + 2] = 26; fi.data[k * 4 + 3] = explored[k] ? 0 : 160; }
    fg.putImageData(fi, 0, 0);
    g.imageSmoothingEnabled = true;
    g.drawImage(fog, 0, 0, EX * EXPLORE * s, EZ * EXPLORE * s);
    // dots first; then labels by importance (goal, marks, landmarks, places), and a label that
    // would cover one already written is left out (its dot stays)
    const dots = [];
    const dot = (p, color, r, label, rank) => dots.push({ p, color, r, label, rank });
    for (const pl of world.places || []) if (found.has(pl.id)) dot(pl.pos, '#f4efe1', 4, pl.name, 3);
    for (const m of marks) if (seen.has(m.id)) dot(m.pos, '#ffd166', 5, m.name, 2);
    for (const m of obs.marks || []) if (m?.pos) dot(m.pos, '#9ad1ff', 4, m.label, 1);
    if (obs.goal?.pos) dot(obs.goal.pos, '#ff9f1c', 7, obs.goal.label, 0);
    for (const d of dots) { g.fillStyle = d.color; g.beginPath(); g.arc(d.p[0] * s, d.p[2] * s, d.r, 0, Math.PI * 2); g.fill(); }
    g.font = '12px sans-serif'; g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,0.7)'; g.lineWidth = 3;
    const boxes = [];
    for (const d of dots.filter((d) => d.label).sort((a, b) => a.rank - b.rank)) {
      const x = d.p[0] * s + d.r + 3, y = d.p[2] * s + 4, w = g.measureText(d.label).width;
      if (boxes.some((b) => x < b.x + b.w && b.x < x + w && Math.abs(y - b.y) < 13)) continue;
      boxes.push({ x, y, w });
      g.strokeText(d.label, x, y); g.fillText(d.label, x, y);
    }
    // the player
    const p = obs.player;
    g.save();
    g.translate(p.pos[0] * s, p.pos[2] * s);
    g.rotate(-(p.yaw || 0));
    g.fillStyle = '#ef476f';
    g.beginPath(); g.moveTo(0, 9); g.lineTo(-6, -6); g.lineTo(6, -6); g.closePath(); g.fill();
    g.restore();
    side.replaceChildren();
    side.append(el('h2', '', '地图'));
    side.append(el('p', 'atlas-count', `找到的地方 ${found.size} / ${(world.places || []).length} · 看见的地标 ${seen.size} / ${marks.length}`));
    if (journal.length) {
      side.append(el('h3', '', '手记'));
      for (const j of journal.slice().reverse()) {
        const row = el('div', 'atlas-entry');
        row.append(el('b', '', j.title || ''), el('span', '', j.text ? ` ${j.text}` : ''));
        side.append(row);
      }
    }
    side.append(el('p', 'atlas-hint', '按 M 关闭'));
  }

  // every tick: what the player has walked near, found and seen
  function track(obs) {
    const p = obs.player.pos;
    // explored ground
    const r = Math.ceil(SEE / EXPLORE);
    const ex = Math.floor(p[0] / EXPLORE); const ez = Math.floor(p[2] / EXPLORE);
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      const x = ex + dx; const z = ez + dz;
      if (x >= 0 && z >= 0 && x < EX && z < EZ && Math.hypot(dx, dz) * EXPLORE <= SEE + EXPLORE) explored[z * EX + x] = 1;
    }
    // places walked into
    for (const pl of E.placesNear(world, p[0], p[2], 12)) found.add(pl.id);
    // landmarks seen: two line-of-sight checks per frame, round robin
    for (let k = 0; k < Math.min(2, marks.length); k++) {
      const m = marks[next % marks.length]; next++;
      if (seen.has(m.id)) continue;
      const d = Math.hypot(m.pos[0] - p[0], m.pos[2] - p[2]);
      if (d < 40 || (d <= VIEW && terrainSight(world, [p[0], p[1] + 1.7, p[2]], [m.pos[0], m.pos[1] + Math.max(2, m.height * 0.85), m.pos[2]]))) seen.add(m.id);
    }
    // the same words under two ids are shown once
    if (Array.isArray(obs.journal)) { const seenJ = new Set(); journal = obs.journal.filter((j) => { const k = `${j?.title}|${j?.text}`; if (seenJ.has(k)) return false; seenJ.add(k); return true; }); }
  }

  // every frame: the compass, and the map when open
  function update(obs, cam) {
    const p = obs.player.pos;
    // compass: bearings within +-80 degrees of the camera
    strip.replaceChildren();
    const W = strip.clientWidth || 560;
    // labels in order of importance; one that would overlap a placed label shrinks to its icon
    const items = [];
    const put = (dx, dz, icon, text, cls, rank) => {
      let a = Math.atan2(dx, dz) - cam.yaw;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      if (Math.abs(a) > 1.4) return;
      items.push({ x: W / 2 - (a / 1.4) * (W / 2), icon, text, cls, rank });
    };
    const textWidth = (t) => [...t].reduce((n, ch) => n + (ch.charCodeAt(0) > 255 ? 13 : 7), 0) + 6;
    const near = (q) => Math.round(Math.hypot(q[0] - p[0], q[2] - p[2]));
    put(0, -1, '北', '', 'dir', 0); put(1, 0, '东', '', 'dir', 0); put(0, 1, '南', '', 'dir', 0); put(-1, 0, '西', '', 'dir', 0);
    if (obs.goal?.pos) put(obs.goal.pos[0] - p[0], obs.goal.pos[2] - p[2], '★', ` ${obs.goal.label || ''} ${near(obs.goal.pos)}m`, 'goal', 1);
    for (const m of obs.marks || []) if (m?.pos) put(m.pos[0] - p[0], m.pos[2] - p[2], '●', ` ${m.label || ''} ${near(m.pos)}m`, 'own', 2);
    for (const m of marks) {
      if (!seen.has(m.id)) continue;
      const d = near(m.pos);
      if (d < 3) continue;
      put(m.pos[0] - p[0], m.pos[2] - p[2], '◆', ` ${m.name} ${d}m`, 'mark', 3 + d / 1e4);
    }
    items.sort((a, b) => a.rank - b.rank);
    const taken = [];
    const free = (x, w) => taken.every(([l, r]) => x + w / 2 < l || x - w / 2 > r);
    for (const it of items) {
      let text = it.icon + it.text; let w = textWidth(text);
      if (!free(it.x, w)) { text = it.icon; w = textWidth(text); if (!free(it.x, w) && it.rank > 0) continue; }
      taken.push([it.x - w / 2 - 4, it.x + w / 2 + 4]);
      const node = el('span', `cp ${it.cls}`, text);
      node.style.left = `${it.x}px`;
      strip.append(node);
    }
    if (!overlay.hidden) drawMap(obs);
  }

  function toggle(open = overlay.hidden) {
    overlay.hidden = !open;
  }

  function reset() { seen.clear(); found.clear(); explored.fill(0); journal = []; }

  return { track, update, toggle, reset, isOpen: () => !overlay.hidden, known: () => ({ seen: [...seen], found: [...found] }) };
}
