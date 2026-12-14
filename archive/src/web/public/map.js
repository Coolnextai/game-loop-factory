// The map tab: the whole world from above, drawn from the build's own world.json with the
// build's own engine (the same expansion the game does), with places, landmarks, the spawn
// and the far goal (or, in a small adventure world, its objectives). Names the model wrote
// go on the canvas as text.

function hex(c) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(c || ''));
  const n = m ? parseInt(m[1], 16) : 0x8a8f7a;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {HTMLElement} legend
 * @param {{ base: string, design?: object }} o  base: the version's build URL ending in '/'
 * @returns {Promise<string>} a one-line note about the world
 */
export async function drawMap(canvas, legend, { base, design }) {
  const [E, spec] = await Promise.all([
    import(`${base}engine/index.js`),
    fetch(`${base}world.json`).then((r) => { if (!r.ok) throw new Error('这个版本没有世界文件'); return r.json(); }),
  ]);
  const w = E.loadWorld(spec);
  const { W, D, cell, heights } = w;
  const water = Number.isFinite(w.waterLevel) ? w.waterLevel : -Infinity;
  const colors = w.materialIds.map((m) => hex((w.materials[m] || {}).color));

  // one pixel per column, shaded by the slope toward the light (north-west)
  const img = new ImageData(W, D);
  const used = new Map();
  for (let z = 0; z < D; z++) {
    for (let x = 0; x < W; x++) {
      const i = z * W + x;
      const h = heights[i];
      let rgb;
      if (h <= water) {
        const deep = Math.min(1, (water - h) / 6);
        rgb = [40 - 20 * deep, 92 - 40 * deep, 138 - 40 * deep];
      } else {
        const m = w.mats[i];
        used.set(m, (used.get(m) || 0) + 1);
        const hn = heights[Math.max(0, z - 1) * W + Math.max(0, x - 1)];
        const shade = Math.max(0.55, Math.min(1.35, 1 + (hn - h) * 0.25));
        rgb = colors[m].map((v) => Math.min(255, v * shade));
      }
      img.data.set([rgb[0], rgb[1], rgb[2], 255], i * 4);
    }
  }
  const px = document.createElement('canvas');
  px.width = W; px.height = D;
  px.getContext('2d').putImageData(img, 0, 0);

  // fits the panel's width and the window's height
  const size = Math.min(900, canvas.parentElement.clientWidth || 900, Math.max(420, window.innerHeight - 380));
  const scale = size / Math.max(W, D);
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(W * scale * ratio); canvas.height = Math.round(D * scale * ratio);
  canvas.style.width = `${Math.round(W * scale)}px`; canvas.style.height = `${Math.round(D * scale)}px`;
  const g = canvas.getContext('2d');
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.imageSmoothingEnabled = scale < 3; // a small world shows its cells instead of a blur
  g.drawImage(px, 0, 0, W * scale, D * scale);
  const at = (p) => [p[0] / cell * scale, p[2] / cell * scale];

  // marks, then names by importance; a name that would cover one already written is left out
  const marks = [];
  for (const p of w.places || []) marks.push({ pos: p.pos, name: p.name, color: '#f4efe1', r: 3.5, rank: 3 });
  for (const l of w.landmarks || []) marks.push({ pos: l.pos, name: l.name, color: '#ffd166', r: 4.5, rank: 2, diamond: true });
  if (w.spawn) marks.push({ pos: w.spawn, name: '出生点', color: '#ffffff', r: 6, rank: 1, ring: true });
  const goalId = design?.goal && typeof design.goal === 'object' ? design.goal.id : null;
  const goalObj = goalId ? (w.objects || []).find((o) => o.id === goalId) : null;
  if (goalObj) marks.push({ pos: goalObj.pos, name: `目标：${design.goal.label || ''}`, color: '#ff9f1c', r: 7, rank: 0 });
  // a small adventure world: each objective that names an object
  const byId = new Map((w.objects || []).map((o) => [o.id, o]));
  const objectives = (Array.isArray(design?.objectives) ? design.objectives : []).filter((o) => byId.has(o.id));
  objectives.forEach((o, i) => marks.push({ pos: byId.get(o.id).pos, name: `${i + 1}. ${o.label || o.id}`, color: '#ff9f1c', r: 5, rank: 0 }));
  for (const m of marks) {
    const [x, y] = at(m.pos);
    g.fillStyle = m.color; g.strokeStyle = m.color; g.lineWidth = 2;
    g.beginPath();
    if (m.ring) { g.arc(x, y, m.r, 0, Math.PI * 2); g.stroke(); continue; }
    if (m.diamond) { g.moveTo(x, y - m.r); g.lineTo(x + m.r, y); g.lineTo(x, y + m.r); g.lineTo(x - m.r, y); g.closePath(); } else g.arc(x, y, m.r, 0, Math.PI * 2);
    g.fill();
  }
  g.font = '12px system-ui, sans-serif'; g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.lineWidth = 3;
  const boxes = [];
  for (const m of marks.filter((m) => m.name).sort((a, b) => a.rank - b.rank)) {
    const [mx, my] = at(m.pos);
    const x = mx + m.r + 3, y = my + 4, tw = g.measureText(m.name).width;
    if (boxes.some((b) => x < b.x + b.w && b.x < x + tw && Math.abs(y - b.y) < 13)) continue;
    boxes.push({ x, y, w: tw });
    g.strokeText(m.name, x, y); g.fillText(m.name, x, y);
  }
  // a scale bar of a round length, at most a third of the map
  const meters = [200, 100, 50, 20, 10, 5].find((m) => m / cell * scale <= W * scale / 3) || 5;
  const bar = meters / cell * scale;
  g.fillStyle = '#fff'; g.fillRect(12, D * scale - 18, bar, 3);
  g.strokeText(`${meters} 米`, 12 + bar + 6, D * scale - 13); g.fillText(`${meters} 米`, 12 + bar + 6, D * scale - 13);

  // legend: the ground the world is made of, most first
  legend.replaceChildren();
  const total = [...used.values()].reduce((a, b) => a + b, 0) || 1;
  const add = (color, text) => {
    const s = document.createElement('span');
    const sw = document.createElement('i');
    sw.style.background = color;
    s.append(sw, text);
    legend.append(s);
  };
  for (const [m, n] of [...used].sort((a, b) => b[1] - a[1])) {
    if (n / total < 0.005) continue;
    const id = w.materialIds[m];
    add((w.materials[id] || {}).color || '#8a8f7a', `${(w.materials[id] || {}).name || id} ${Math.round((n / total) * 100)}%`);
  }
  if (water > -Infinity) add('#28588a', '水');
  if ((w.places || []).length) add('#f4efe1', '地方');
  if ((w.landmarks || []).length) add('#ffd166', '地标');
  if (goalObj) add('#ff9f1c', '远处目标');
  if (objectives.length) add('#ff9f1c', '目标');
  const size2 = `${Math.round(W * cell)} × ${Math.round(D * cell)} 米`;
  const what = (w.places || []).length
    ? `${w.places.length} 个地方 · ${(w.landmarks || []).length} 个地标`
    : `${objectives.length} 个目标`;
  return `${size2} · ${what} · ${(w.objects || []).length} 个物件`;
}
