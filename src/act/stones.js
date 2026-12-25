// What flies high and comes down: a stone from an engine, a pot of fire from a captain. One mesh each, few at a time.
// Where one lands, or where a strong one strikes the ground, clods jump and a ring of dust runs out to the edge of what
// was struck. Everything is read from the fight's marks (combat.js cb.marks); nothing here decides a hit.
import * as T from 'three';

const CLODS = 7, LIFE = .62;
export function createStones(scene, groundAt) {
  const rock = new T.DodecahedronGeometry(.42), pot = new T.IcosahedronGeometry(.27);
  const mats = { stone: new T.MeshLambertMaterial({ color: '#8d8a86' }), fire: new T.MeshBasicMaterial({ color: '#ff8a2c' }) };
  const inks = new Map(), tinted = (c) => { if (!inks.has(c)) inks.set(c, new T.MeshBasicMaterial({ color: c })); return inks.get(c); }; // a companion's throw has its own colour
  const shadow = new T.MeshBasicMaterial({ color: '#1f1321', opacity: .4, transparent: true, depthWrite: false }), disc = new T.CircleGeometry(.5, 14).rotateX(-Math.PI / 2);
  const clod = new T.BoxGeometry(.24, .2, .24), earth = { stone: new T.MeshLambertMaterial({ color: '#8a6a4b' }), fire: new T.MeshBasicMaterial({ color: '#ffb54a' }) };
  const flying = new Map(), bursts = [], idle = [];
  let marks = [];
  function burst(m) {
    const g = new T.Group(), kind = m.stone?.look === 'fire' ? 'fire' : 'stone', own = m.stone?.color;
    const ring = new T.Mesh(new T.RingGeometry(.86, 1, 36).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: own || (kind === 'fire' ? '#ffb352' : '#f1ddb2'), transparent: true, depthWrite: false, side: T.DoubleSide }));
    g.add(ring);
    const many = CLODS + Math.round(m.r), bits = Array.from({ length: many }, (_, i) => {
      const b = new T.Mesh(clod, own ? tinted(own) : earth[kind]), a = i / many * Math.PI * 2 + i * .7, v = 1.3 + (i * 37 % 10) / 7;
      b.userData = { x: Math.sin(a) * v * m.r * .55, z: Math.cos(a) * v * m.r * .55, y: 4 + (i * 53 % 10) * .32, s: .7 + (i * 29 % 10) / 14 };
      g.add(b); return b;
    });
    g.position.set(m.at[0], groundAt?.(m.at[0], m.at[2]) ?? m.at[1], m.at[2]);
    scene.add(g); bursts.push({ g, ring, bits, r: m.r, t: 0 });
  }
  return {
    get live() { return flying.size + bursts.length; },
    paint(now, dt, reduced = false) {
      for (const m of marks) if (!now.includes(m) && m.landed) burst(m);
      for (const [m, o] of flying) if (!now.includes(m)) { o.stone.visible = o.shade.visible = false; idle.push(o); flying.delete(m); }
      marks = now.filter((m) => m.spare);
      for (const m of marks) {
        if (!m.stone) continue;
        let o = flying.get(m);
        if (!o) { o = idle.pop() || { stone: new T.Mesh(rock, mats.stone), shade: new T.Mesh(disc, shadow) }; o.stone.geometry = m.stone.look === 'stone' ? rock : pot; o.stone.material = m.stone.color ? tinted(m.stone.color) : mats[m.stone.look] || mats.stone; scene.add(o.stone, o.shade); o.stone.visible = o.shade.visible = true; flying.set(m, o); }
        const k = Math.max(0, Math.min(1, 1 - m.t / m.blow.delay)), a = m.stone.origin, x = a[0] + (m.at[0] - a[0]) * k, z = a[2] + (m.at[2] - a[2]) * k;
        o.stone.position.set(x, a[1] + (m.at[1] - a[1]) * k + 4 * m.stone.top * k * (1 - k), z);
        o.stone.rotation.set(k * 9, k * 5, 0);
        o.shade.position.set(x, (groundAt?.(x, z) ?? m.at[1]) + .07, z); o.shade.scale.setScalar(.6 + 1.3 * k);
      }
      for (let i = bursts.length - 1; i >= 0; i--) {
        const b = bursts[i], k = (b.t += dt) / LIFE;
        if (k >= 1) { scene.remove(b.g); b.ring.geometry.dispose(); b.ring.material.dispose(); bursts.splice(i, 1); continue; }
        b.ring.scale.setScalar(b.r * (.3 + .7 * (1 - (1 - k) ** 2))); b.ring.position.y = .12; b.ring.material.opacity = .85 * (1 - k);
        for (const c of b.bits) { const u = c.userData; c.visible = !reduced; c.position.set(u.x * k, Math.max(.05, u.y * b.t - 9.5 * b.t * b.t), u.z * k); c.rotation.set(k * 6 * u.s, k * 4, 0); c.scale.setScalar(u.s * (1 - k * .5)); }
      }
    },
  };
}
