// Draws the companions' ways of attacking (ways.js): each has a shape of its own that reads from the hero's eye and
// from above. Seven small solids, one instanced mesh each, so any number of moves is at most seven draws. Nothing is
// see-through: a thing goes by shrinking.
import * as T from 'three';

const MOST = 160, UP = new T.Vector3(0, 1, 0), X = new T.Vector3(1, 0, 0);
const clamp = (v) => Math.max(0, Math.min(1, v));
export function createWaysView(scene) {
  const solids = {
    shard: new T.OctahedronGeometry(.5), spike: new T.ConeGeometry(.5, 1, 5).translate(0, .5, 0), bar: new T.BoxGeometry(1, 1, 1),
    ring: new T.TorusGeometry(1, .045, 5, 40).rotateX(Math.PI / 2), arc: new T.TorusGeometry(.55, .1, 5, 12, Math.PI * 1.15).rotateX(Math.PI / 2),
    claw: new T.TorusGeometry(.6, .06, 4, 10, Math.PI * .8), clod: new T.BoxGeometry(.3, .24, .3),
  };
  const m4 = new T.Matrix4(), p = new T.Vector3(), q = new T.Quaternion(), q2 = new T.Quaternion(), sc = new T.Vector3(), a = new T.Vector3(), b = new T.Vector3(), tint = new T.Color();
  const sets = Object.fromEntries(Object.entries(solids).map(([k, g]) => {
    const mesh = new T.InstancedMesh(g, new T.MeshBasicMaterial({ side: T.DoubleSide }), MOST);
    mesh.setColorAt(0, tint.set('#fff')); mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = false; mesh.name = 'way-' + k;
    scene.add(mesh); return [k, mesh];
  }));
  function put(k, at, size, color, light = 0, turn = q.identity()) {
    const s = sets[k]; if (s.count >= MOST) return;
    const [x, y, z] = typeof size === 'number' ? [size, size, size] : size; if (!(x > .004)) return;
    s.setMatrixAt(s.count, m4.compose(p.set(at[0], at[1], at[2]), turn, sc.set(x, y, z)));
    s.setColorAt(s.count++, tint.set(color).lerp(WHITE, light));
  }
  const WHITE = new T.Color('#ffffff');
  const yaw = (y, x = 0) => q.setFromAxisAngle(UP, y).multiply(q2.setFromAxisAngle(X, x));
  const beam = (from, to, w, color, light) => { a.fromArray(from); b.fromArray(to).sub(a); const l = b.length(); if (l < .01) return; put('bar', [from[0] + b.x / 2, from[1] + b.y / 2, from[2] + b.z / 2], [w, w, l], color, light, q.setFromUnitVectors(a.set(0, 0, 1), b.divideScalar(l))); };
  const fwd = (y) => [Math.sin(y), Math.cos(y)];
  const DRAW = {
    pounce(s, k) {
      const [dx, dz] = fwd(s.yaw);
      if (s.ended == null) { if (s.t > .16) for (let i = -1; i < 2; i++) beam([s.chest[0] - dx * .5 + dz * i * .28, s.chest[1] + .1 * i, s.chest[2] - dz * .5 - dx * i * .28], [s.chest[0] - dx * 1.6 + dz * i * .28, s.chest[1] + .1 * i, s.chest[2] - dz * 1.6 - dx * i * .28], .06, s.color, .4); return; }
      for (let i = -1; i < 2; i++) { const g = .75 + .7 * k; yaw(s.yaw + Math.PI, 0).multiply(q2.setFromAxisAngle(new T.Vector3(0, 0, 1), .5)); put('claw', [s.at[0] + dz * i * .3, s.at[1] + .15, s.at[2] - dx * i * .3], [g, g, 1.6 * (1 - k)], s.color, i ? .1 : .7, q); }
    },
    charge(s, k) {
      const [dx, dz] = fwd(s.yaw), on = s.t > .3 && s.ended == null;
      if (!on) { for (let i = 0; i < 4; i++) put('clod', [s.feet[0] - dx * (.5 + .2 * i) + dz * (i - 1.5) * .25, s.feet[1] + .1 + .3 * ((s.t * 5 + i * .37) % 1), s.feet[2] - dz * (.5 + .2 * i) - dx * (i - 1.5) * .25], .5 * (1 - k), s.color, .5); return; }
      for (const side of [-1, 1]) beam([s.feet[0] + dx * .95, s.chest[1], s.feet[2] + dz * .95], [s.feet[0] - dx * .1 + dz * side * .75, s.chest[1], s.feet[2] - dz * .1 - dx * side * .75], .1, s.color, .5);
      for (let i = 0; i < 6; i++) { const d = .5 + i * .42, w = .5 * Math.sin(i * 2.4 + s.n); put('clod', [s.feet[0] - dx * d + dz * w, s.feet[1] + .12 + .3 * ((s.t * 4 + i * .3) % 1), s.feet[2] - dz * d - dx * w], .75 - i * .1, s.color, .35); }
    },
    slam(s, k) {
      if (s.ended == null) { if (s.t > .2) put('ring', [s.feet[0], s.feet[1] - .1, s.feet[2]], .7, s.color, .3); return; }
      const e = 1 - (1 - k) ** 2; put('ring', [s.at[0], s.at[1] + .12, s.at[2]], [s.r * (.25 + .75 * e), 3 * (1 - k), s.r * (.25 + .75 * e)], s.color, .5);
      for (let i = 0; i < 12; i++) { const t = i * Math.PI / 6 + s.n, d = s.r * (.45 + .45 * e), up = Math.sin(Math.PI * k); put('spike', [s.at[0] + Math.sin(t) * d, s.at[1] - .05, s.at[2] + Math.cos(t) * d], [.42 * (1 - k * .5), .95 * up + .01, .42 * (1 - k * .5)], s.color, i % 2 ? .35 : 0, yaw(t, .5)); }
    },
    cone(s) {
      for (let i = 0; i < 26; i++) {
        const born = .06 + i * .024, u = (s.t - born) / .34; if (u <= 0 || u >= 1) continue;
        const t = s.yaw + (((i * 7) % 13) / 6 - 1) * .46, d = .5 + (s.reach - .5) * u; yaw(s.t * 9 + i, i);
        put('shard', [s.feet[0] + Math.sin(t) * d, s.chest[1] + .18 * Math.sin(i * 2.1) * u + .1, s.feet[2] + Math.cos(t) * d], (.26 + .5 * u) * Math.min(1, (1 - u) * 3), s.color, i % 3 ? .1 : .65, q);
      }
    },
    chain(s, k) {
      const fade = 1 - k;
      for (let j = 1; j < s.pts.length; j++) {
        const from = s.pts[j - 1], to = s.pts[j], bits = 6; let last = from;
        for (let i = 1; i <= bits; i++) {
          const u = i / bits, w = i < bits ? .34 * Math.sin(i * 12.9 + j * 5 + Math.floor(s.t * 24) * 3.1) : 0, v = i < bits ? .3 * Math.cos(i * 7.7 + Math.floor(s.t * 24) * 2.3) : 0, l = Math.hypot(to[0] - from[0], to[2] - from[2]) || 1;
          const at = [from[0] + (to[0] - from[0]) * u + (to[2] - from[2]) / l * w, from[1] + (to[1] - from[1]) * u + v, from[2] + (to[2] - from[2]) * u - (to[0] - from[0]) / l * w];
          beam(last, at, .15 * fade, s.color, .15); beam(last, at, .06 * fade, '#ffffff', 0); last = at;
        }
        put('shard', to, .7 * fade, s.color, .6, yaw(s.t * 12));
      }
    },
    orbit(s) {
      const grow = Math.min(1, s.t * 5), y = s.feet[1] + .55;
      for (let i = 0; i < 3; i++) { const t = s.t * 7 + i * Math.PI * 2 / 3; put('arc', [s.feet[0] + Math.sin(t) * s.r * grow, y, s.feet[2] + Math.cos(t) * s.r * grow], .85, s.color, i ? .1 : .5, yaw(t + s.t * 9)); for (let j = 1; j < 4; j++) put('shard', [s.feet[0] + Math.sin(t - j * .2) * s.r * grow, y, s.feet[2] + Math.cos(t - j * .2) * s.r * grow], .3 - j * .07, s.color, .5); }
      put('ring', [s.feet[0], s.feet[1] + .06, s.feet[2]], [s.r * grow, .6, s.r * grow], s.color, .2);
    },
    boomerang(s) { put('arc', s.at, 1.15, s.color, .1, yaw(s.t * 22)); put('arc', s.at, .75, '#ffffff', 0, yaw(s.t * 22)); },
    rain(s) {
      for (const [i, d] of (s.fall || []).entries()) {
        if (d.t > 0) { const u = 1 - d.t / .42; put('ring', [d.at[0], d.at[1] + .07, d.at[2]], [s.r * (1 - .35 * u), .7, s.r * (1 - .35 * u)], s.color, .1); put('spike', [d.at[0], d.at[1] + 7 * (1 - u) + 1.1, d.at[2]], [.45, 1.4, .45], s.color, i % 2 ? .3 : .6, yaw(i, Math.PI)); }
        else { const k = clamp((s.t - .14 * i - .42) / .32); if (k >= 1) continue; put('ring', [d.at[0], d.at[1] + .1, d.at[2]], [s.r * (.3 + .7 * k), 2 * (1 - k), s.r * (.3 + .7 * k)], s.color, .5); for (let j = 0; j < 5; j++) { const t = j * 1.257 + i; put('shard', [d.at[0] + Math.sin(t) * s.r * k * .8, d.at[1] + .2 + 1.2 * k * (1 - k) * 2, d.at[2] + Math.cos(t) * s.r * k * .8], .34 * (1 - k), s.color, .4); } }
      }
    },
    spikes(s) {
      for (const [i, d] of (s.rows || []).entries()) {
        const age = s.t - d.t, up = age < .09 ? age / .09 : 1 - clamp((age - .3) / .25); if (up <= 0) continue;
        const [dx, dz] = fwd(s.yaw);
        for (let j = -1; j < 2; j++) { const h = (j ? .8 : 1.35) * up; put('spike', [d.at[0] + dz * j * .42, d.at[1] - .06, d.at[2] - dx * j * .42], [j ? .42 : .55, h, j ? .42 : .55], s.color, j ? 0 : .4, yaw(s.yaw + j * .7 + i, .28)); }
      }
    },
    // 合击 (mods/pets.js join): the dash past the foe, and where it comes down
    join(s, k) {
      const [dx, dz] = fwd(s.yaw);
      if (s.ended == null) { for (let i = -2; i < 3; i++) { const o = i * .2, l = 1.7 + .5 * Math.sin(i * 2.7 + s.n); beam([s.chest[0] - dx * .3 + dz * o, s.chest[1] + .16 * (i % 2), s.chest[2] - dz * .3 - dx * o], [s.chest[0] - dx * l + dz * o, s.chest[1] + .16 * (i % 2), s.chest[2] - dz * l - dx * o], i ? .07 : .12, s.color, i ? .15 : .7); } return; }
      const e = 1 - (1 - k) ** 2; put('ring', [s.at[0], s.at[1] + .1, s.at[2]], [s.r * (.3 + .7 * e), 2.4 * (1 - k), s.r * (.3 + .7 * e)], s.color, .5);
    },
    // its blow in the joint strike, on each it hits: a burst in its own colour round a white heart
    clap(s, k) {
      const e = 1 - (1 - k) ** 3, small = 1 - k * k;
      if (k < .45) put('shard', s.at, 1.5 * (1 - k / .45), '#ffffff', 0, yaw(s.n + k * 6));
      put('ring', s.at, [.3 + 1.7 * e, 3.2 * small, .3 + 1.7 * e], s.color, .35);
      for (let i = 0; i < 12; i++) {
        const t = i * Math.PI / 6 + s.n * 1.7, up = ((i * 5) % 7) / 3 - .8, d = (.35 + 1.75 * e) * (i % 2 ? 1 : .72), x = Math.sin(t) * d, z = Math.cos(t) * d;
        beam([s.at[0] + x * .55, s.at[1] + up * d * .3, s.at[2] + z * .55], [s.at[0] + x, s.at[1] + up * d * .55, s.at[2] + z], .17 * small, i % 3 ? s.color : '#ffe9b0', i % 3 ? .2 : .5);
      }
    },
    // it is ready to come in: three sparks go round over its head
    set(s) { for (let i = 0; i < 3; i++) { const t = s.t * 5 + i * Math.PI * 2 / 3; put('shard', [s.at[0] + Math.sin(t) * .26, s.at[1] + .04 * Math.sin(s.t * 9 + i), s.at[2] + Math.cos(t) * .26], .15, i % 2 ? '#ff7a26' : s.color, .25, yaw(t)); } },
  };
  let drawn = false;
  return {
    sets,
    begin() { if (drawn) for (const s of Object.values(sets)) s.count = 0; drawn = false; },
    add(s) { drawn = true; DRAW[s.way]?.(s, s.ended == null ? 0 : clamp((s.t - s.ended) / (LAST[s.way] || .2))); },
    end() { if (drawn) for (const s of Object.values(sets)) if (s.count) { s.instanceMatrix.needsUpdate = true; s.instanceColor.needsUpdate = true; } },
  };
}
const LAST = { join: .3, clap: .42, pounce: .22, slam: .45, chain: .3, charge: .1 };
