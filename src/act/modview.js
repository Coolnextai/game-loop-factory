// What the gameplay modules draw (their shapes(), mods/index.js), in whitebox:
//   ring  a ring on a thin pole standing at `at`, or hanging in the air at `ring` (air: no pole);
//         `hot`: the one the crosshair is on, drawn in green. The pole is only
//         drawn: nothing stands in the way there.
//   mark  where the crosshair holds (a small ball at `at`): green when a shot would hold there,
//         grey when not (too far, a surface the hook does not hold, no ropes left in the air).
//   rope  a thin line from the hero's chest (chest m above the feet drawn this frame) to `to`.
//   person  a figure (lavender, unarmed) standing at `at`, facing `yaw`, breathing (the idle clip)
//   sign  a stone slab of `size` standing at `at`, facing `yaw`
//   altar  a gold block of `size` (an altar's cards: mods/cards.js), its top cube turning while it is open;
//          grey while its room's foes stand, grey with no top cube once spent
//   pickup  a small thing bobbing and turning over the floor: a gold coin, or a cube coloured by what
//           it is (a potion red, gear steel, a material tan, a quest item violet) (mods/things.js)
//   chest   a brown box of `size`, its lid up once opened
//   board   a wooden board on two posts with notes pinned on it
//   boat    a rowing boat at a landing (mods/raid.js): where a night's raid starts, or where it gets away
//   plot    a stake with a plank (mods/town.js): a building to pay for; green once it is built
//   gate    a stone frame round a wall of the opening's size: blue while it can be walked into, dark while not
//   post    a place to put a thing on (mods/line.js): a ring on the ground, breathing
//   parts   a thing made of plain parts (made.js createThing: what is put on a line, the kept thing): its 'aim' parts
//           turn to `aim`, its 'flame' parts flicker; `lit`: a light in it; `hit`: it flashes red; a bar over it
//           while hp < hpMax; `shot`: a bolt from it to that point for a moment
// Meshes are made the first time a shape's id is seen and hidden when it is not there; a ring the
// camera is right by (just pulled past it) is hidden too, so it does not fill the view.
import * as THREE from 'three';
import { createFigure } from './figure.js';
import { fitLabel, labelSprite } from './view.js';
import { createThing } from './made.js';

const COLORS = { ring: '#5d6670', hot: '#4caf50', pole: '#8b939b', rope: '#3b3f44', no: '#9aa1a8', person: '#c4a8e0', sign: '#8d8478', altar: '#d4a73c', altarOff: '#6f675a',
  gold: '#e0b840', consumable: '#e05a6a', gear: '#8fb3d9', material: '#b09a7a', quest: '#c78ae0', chest: '#8a5a2b', lid: '#6e4520',
  wood: '#9a7a4e', note: '#efe6cf', stone: '#7d7a74', gateOpen: '#5b8fd6', gateShut: '#3a3d42' };

export function addModMeshes(scene, mods, mat, { lib = null, states = null } = {}) {
  const list = mods.filter((m) => m.shapes);
  if (!list.length) return null;
  const meshes = new Map();
  // plain colours: the grid of the level's material turns a thin ring into mostly lines
  const flat = (color) => new THREE.MeshLambertMaterial({ color });
  const ringMat = flat(COLORS.ring); const hotMat = flat(COLORS.hot); const ropeMat = flat(COLORS.rope); const noMat = flat(COLORS.no);
  const Y = new THREE.Vector3(0, 1, 0);

  function make(s) {
    const g = new THREE.Group(); scene.add(g);
    if (s.type === 'ring') {
      const h = s.ring[1] - s.at[1];
      if (!s.air) { const pole = new THREE.Mesh(new THREE.BoxGeometry(0.08, h - 0.3, 0.08), mat(COLORS.pole)); pole.position.y = (h - 0.3) / 2; g.add(pole); }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.06, 8, 20), ringMat); ring.position.y = h; g.add(ring);
      g.userData.ring = ring;
    } else if (s.type === 'bond' || s.type === 'cast') {
      const m = new THREE.MeshBasicMaterial({ color: s.color, transparent: true, opacity: 0.88, depthWrite: false });
      const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.055, 6, 36), m);
      rim.rotation.x = -Math.PI / 2; g.add(rim);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.085, 1, 7), m);
      if (s.type === 'cast') g.add(beam);
      const mote = new THREE.Mesh(new THREE.OctahedronGeometry(0.16), m); g.add(mote);
      Object.assign(g.userData, { m, rim, beam, mote });
    } else if (s.type === 'mark') {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), hotMat); g.add(ball);
      g.userData.ball = ball;
    } else if (s.type === 'gull') {
      // a gull, whitebox: a body block and two wing slabs that flap (mods/life.js)
      const white = flat('#eef0f2');
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.42), white));
      const wing = (x) => { const w = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.03, 0.18), white); w.geometry.translate(x * 0.18, 0, 0); g.add(w); return w; };
      g.userData.wings = [wing(-1), wing(1)];
    } else if (s.type === 'puff') {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), new THREE.MeshBasicMaterial({ color: '#9a9ea4', transparent: true, opacity: 0.5, depthWrite: false }));
      g.add(m); g.userData.puff = m;
    } else if (s.type === 'rope') {
      const line = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 6), ropeMat); g.add(line);
      g.userData.line = line;
    } else if (s.type === 'person' && lib) {
      const fig = createFigure(lib, { color: COLORS.person, weapon: null, states }); g.add(fig.root); // the game's own clips (SU.7)
      g.userData.fig = fig;
      if (s.name) { const l = labelSprite(s.name); l.position.y = 2.25; g.add(l); g.userData.label = l; } // one on its rounds: its name goes with it
    } else if (s.type === 'sign') {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(...s.size), mat(COLORS.sign)); slab.position.y = s.size[1] / 2; g.add(slab);
    } else if (s.type === 'altar') {
      const on = flat(COLORS.altar); const off = flat(COLORS.altarOff);
      const block = new THREE.Mesh(new THREE.BoxGeometry(...s.size), on); block.position.y = s.size[1] / 2; g.add(block);
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), on); top.position.y = s.size[1] + 0.45; g.add(top);
      Object.assign(g.userData, { top, block, on, off });
    } else if (s.type === 'pickup') {
      const m = s.gold ? new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.06, 16), flat(COLORS.gold)) : new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), flat(COLORS[s.kind] || COLORS.material));
      if (s.gold) m.rotation.x = Math.PI / 2;
      g.add(m); g.userData.thing = m;
    } else if (s.type === 'chest') {
      const [w, h, d] = s.size;
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.7, d), flat(COLORS.chest)); body.position.y = h * 0.35; g.add(body);
      const hinge = new THREE.Group(); hinge.position.set(0, h * 0.7, -d / 2); g.add(hinge);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.3, d), flat(COLORS.lid)); lid.position.set(0, h * 0.15, d / 2); hinge.add(lid);
      g.userData.hinge = hinge;
    } else if (s.type === 'board') {
      const [w, h, d] = s.size;
      for (const x of [-w / 2 + 0.08, w / 2 - 0.08]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, h, 0.12), flat(COLORS.wood)); post.position.set(x, h / 2, -0.04); g.add(post); }
      const plank = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.5, d), flat(COLORS.wood)); plank.position.y = h * 0.7; g.add(plank);
      for (const [x, y] of [[-0.5, 0.78], [0.05, 0.66], [0.55, 0.76]]) { const note = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.02), flat(COLORS.note)); note.position.set(x, h * y, d / 2 + 0.01); g.add(note); }
    } else if (s.type === 'boat') {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.6, 3.6), flat(COLORS.lid)); hull.position.y = 0.3; g.add(hull);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.4), flat(COLORS.wood)); seat.position.set(0, 0.55, 0.3); g.add(seat);
      const oar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 2.6), flat(COLORS.wood)); oar.position.set(0.9, 0.7, 0); oar.rotation.y = 0.3; g.add(oar);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.3, 0.25), flat('#f2d36b')); lamp.position.set(0, 1.0, 1.6); g.add(lamp);
    } else if (s.type === 'bell') {
      // the night's start point as a post with a bell (mods/raid.js shape: 'bell'): a watch rung in, not a boat
      for (const x of [-0.7, 0.7]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.6, 0.16), flat(COLORS.wood)); post.position.set(x, 1.3, 0); g.add(post); }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.16, 0.2), flat(COLORS.wood)); beam.position.y = 2.6; g.add(beam);
      const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.36, 0.5, 8), flat('#c9a24a')); bell.position.y = 2.2; g.add(bell);
    } else if (s.type === 'plot') {
      const stake = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.6, 0.15), flat(COLORS.wood)); stake.position.y = 0.8; g.add(stake);
      const plank = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.6, 0.08), flat(COLORS.note)); plank.position.y = 1.35; g.add(plank);
      g.userData.plank = plank; g.userData.built = flat('#7fc27a'); g.userData.open = plank.material;
    } else if (s.type === 'cask') {
      const [w, h] = s.size;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2 * 0.85, h, 14), flat(COLORS.wood)); body.position.y = h / 2; g.add(body);
      for (const y of [0.2, 0.8]) { const hoop = new THREE.Mesh(new THREE.CylinderGeometry(w / 2 + 0.02, w / 2 + 0.02, 0.06, 14), flat(COLORS.stone)); hoop.position.y = h * y; g.add(hoop); }
      const top = new THREE.Mesh(new THREE.CylinderGeometry(w / 2 - 0.05, w / 2 - 0.05, 0.03, 14), flat('#5a3b22')); top.position.y = h + 0.01; g.add(top);
      g.userData.top = top; g.userData.spiked = flat('#7bc47f');
    } else if (s.type === 'keg') {
      const keg = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.55, 12), flat('#3a2c22')); keg.position.y = 0.28; g.add(keg);
      const fuse = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), hotMat); fuse.position.y = 0.62; g.add(fuse);
      g.userData.fuse = fuse;
    } else if (s.type === 'post') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.07, 8, 28), flat('#e8d27a')); ring.rotation.x = Math.PI / 2; ring.position.y = 0.06; g.add(ring);
      g.userData.ring = ring;
    } else if (s.type === 'parts') {
      const t = createThing(s.parts); g.add(t.root); g.userData.thing = t;
      g.userData.bounds = new THREE.Box3().setFromObject(t.root);
      if (s.lit) { const l = new THREE.PointLight('#ffb060', 2.2, 9, 1.6); l.position.y = 1.4; g.add(l); g.userData.light = l; }
      const back = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 0.02), new THREE.MeshBasicMaterial({ color: '#222', depthTest: false }));
      const fill = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 0.03), new THREE.MeshBasicMaterial({ color: '#e8a33a', depthTest: false }));
      fill.geometry.translate(0.5, 0, 0); fill.position.x = -0.5;
      const bar = new THREE.Group(); bar.add(back, fill); bar.renderOrder = 20; back.renderOrder = fill.renderOrder = 20;
      const top = Math.max(...s.parts.map((p) => p.at[1] + (p.shape === 'ball' ? p.size[0] / 2 : p.size[1] / 2)));
      bar.position.y = top + 0.5; g.add(bar); Object.assign(g.userData, { bar, fill });
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 5), flat('#3a2c22')); bolt.visible = false; scene.add(bolt); g.userData.bolt = bolt;
    } else if (s.type === 'gate') {
      const G = s.gate; const stone = flat(COLORS.stone);
      for (const k of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(G.post, G.h + 0.4, G.deep + 0.2), stone); post.position.set(k * (G.w + G.post) / 2, (G.h + 0.4) / 2, 0); g.add(post); }
      const top = new THREE.Mesh(new THREE.BoxGeometry(G.w + 2 * G.post, 0.4, G.deep + 0.2), stone); top.position.y = G.h + 0.2; g.add(top);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(G.w, G.h, 0.1), flat(COLORS.gateShut)); wall.position.set(0, G.h / 2, -G.deep / 2); g.add(wall);
      Object.assign(g.userData, { wall, lit: flat(COLORS.gateOpen), shut: wall.material });
    }
    return g;
  }
  let clock = 0;

  // Like a roof, a drawn structure can be between the camera and the
  // hero even though the physical camera sweep has no solid to hit.
  const ray = new THREE.Ray(); const hit = new THREE.Vector3();
  function structureOpacity(g, feet, eye) {
    const box = g.userData.bounds;
    ray.origin.copy(eye).sub(g.position).applyAxisAngle(Y, -g.rotation.y);
    if (box.containsPoint(ray.origin)) return 0;
    ray.direction.set(feet[0], feet[1] + 1.25, feet[2]).sub(eye).applyAxisAngle(Y, -g.rotation.y);
    const length = ray.direction.lengthSq();
    ray.direction.normalize();
    return ray.intersectBox(box, hit) !== null && hit.distanceToSquared(ray.origin) < length ? 0.12 : 1;
  }
  return function update(feet, eye = null, dt = 0, fromAbove = false) {
    clock += dt;
    const seen = new Set();
    for (const m of list) {
      for (const s of m.shapes()) {
        const id = `${m.id}:${s.id}`; seen.add(id);
        if (!meshes.has(id)) meshes.set(id, make(s));
        const g = meshes.get(id); g.visible = true;
        if (s.type === 'ring') {
          g.position.set(...s.at);
          if (eye && Math.hypot(eye.x - s.at[0], eye.z - s.at[2]) < 1.8 && eye.y > Math.min(s.at[1], s.ring[1] - 1) - 0.5 && eye.y < s.ring[1] + 1) g.visible = false;
          g.userData.ring.material = s.hot ? hotMat : ringMat;
          g.userData.ring.rotation.y += s.hot ? 0.04 : 0;
        } else if (s.type === 'bond') {
          const { m, rim, mote } = g.userData;
          m.color.set(s.color); g.position.set(...s.at);
          rim.position.y = 0.08; rim.scale.setScalar(s.stationed ? 0.96 : 0.58);
          mote.position.y = 1.65 + 0.08 * Math.sin(clock * 4); mote.rotation.y += dt * 2.5;
          mote.visible = s.stationed;
        } else if (s.type === 'cast') {
          const { m, rim, beam, mote } = g.userData;
          const a = new THREE.Vector3(...s.at); const b = new THREE.Vector3(...s.to);
          const d = b.clone().sub(a); const fade = Math.min(1, s.t / 0.26);
          m.color.set(s.color); m.opacity = 0.15 + 0.85 * Math.sqrt(fade);
          beam.position.lerpVectors(a, b, 0.5); beam.scale.set(fade, d.length(), fade);
          beam.quaternion.setFromUnitVectors(Y, d.normalize());
          mote.position.copy(b); mote.scale.setScalar(1 + 2 * fade);
          rim.position.copy(b); rim.position.y -= 0.2; rim.scale.setScalar(s.radius * (1 - fade * fade));
        } else if (s.type === 'mark') {
          g.position.set(...s.at);
          g.userData.ball.material = s.ok ? hotMat : noMat;
        } else if (s.type === 'gull') {
          g.position.set(s.at[0], s.at[1] + 0.12, s.at[2]); g.rotation.y = s.yaw || 0;
          const a = s.flap ? Math.sin(clock * 14 + s.at[0]) * 0.7 : -0.15;
          g.userData.wings[0].rotation.z = -a; g.userData.wings[1].rotation.z = a;
        } else if (s.type === 'puff') {
          g.position.set(...s.at); const k = 0.5 + s.k * 1.6; g.scale.set(k, k, k);
          g.userData.puff.material.opacity = 0.5 * (1 - s.k);
        } else if (s.type === 'rope') {
          const a = new THREE.Vector3(feet[0], feet[1] + (s.chest ?? 1.45), feet[2]); const b = new THREE.Vector3(...s.to);
          const d = b.clone().sub(a); const l = d.length();
          g.position.copy(a).addScaledVector(d, 0.5);
          g.userData.line.scale.set(1, Math.max(0.01, l), 1);
          g.quaternion.setFromUnitVectors(Y, d.normalize());
        } else if (s.type === 'altar') {
          g.position.set(...s.at); g.rotation.y = s.yaw || 0;
          const lit = s.state !== 'locked' && s.state !== 'spent'; const u = g.userData;
          u.block.material = u.top.material = lit ? u.on : u.off;
          u.top.visible = s.state !== 'spent';
          u.top.rotation.y += s.open ? 0.08 : lit ? 0.01 : 0;
        } else if (s.type === 'pickup') {
          g.position.set(s.at[0], s.at[1] + 0.35 + 0.08 * Math.sin(clock * 3 + s.at[0]), s.at[2]);
          g.rotation.y += dt * 2;
        } else if (s.type === 'chest') {
          g.position.set(...s.at); g.rotation.y = s.yaw || 0;
          const want = s.opened ? -1.9 : 0; const h = g.userData.hinge; h.rotation.x += (want - h.rotation.x) * Math.min(1, dt * 6);
        } else if (s.type === 'board' || s.type === 'boat' || s.type === 'bell') {
          g.position.set(...s.at); g.rotation.y = s.yaw || 0;
        } else if (s.type === 'plot') {
          g.position.set(...s.at); g.rotation.y = s.yaw || 0;
          g.userData.plank.material = s.built ? g.userData.built : g.userData.open;
        } else if (s.type === 'cask') {
          g.position.set(...s.at); g.rotation.y = s.yaw || 0;
          if (s.spiked) g.userData.top.material = g.userData.spiked;
        } else if (s.type === 'keg') {
          g.position.set(...s.at);
          g.userData.fuse.visible = Math.sin(clock * 20) > -0.3;
        } else if (s.type === 'post') {
          g.position.set(...s.at); const k = 1 + 0.06 * Math.sin(clock * 3); g.userData.ring.scale.set(k, k, k);
        } else if (s.type === 'parts') {
          const u = g.userData; g.position.set(...s.at); g.rotation.y = s.yaw || 0;
          const opacity = eye && !fromAbove ? structureOpacity(g, feet, eye) : 1;
          if (opacity !== (u.opacity ?? 1)) {
            u.opacity = opacity;
            u.thing.root.visible = opacity > 0;
            for (const m of u.thing.mats) {
              m.transparent = opacity < 1; m.opacity = opacity; m.depthWrite = opacity === 1; m.needsUpdate = true;
            }
          }
          for (const a of u.thing.aims) a.rotation.y = (s.aim || 0) - (s.yaw || 0);
          for (const f of u.thing.flames) { const k = 0.85 + 0.25 * Math.sin(clock * 17 + f.id) * Math.sin(clock * 7.3); f.scale.set(1, k, 1); }
          if (u.light) u.light.intensity = 2 + 0.5 * Math.sin(clock * 11);
          for (const m of u.thing.mats) m.emissive?.setRGB(s.hit ? 0.8 : 0, 0, 0);
          u.bar.visible = s.hp != null && s.hp < s.hpMax; if (u.bar.visible) { u.fill.scale.x = Math.max(0.001, s.hp / s.hpMax); if (eye) u.bar.lookAt(eye); }
          u.bolt.visible = !!s.shot;
          if (s.shot) {
            const a = new THREE.Vector3(s.at[0], s.at[1] + 1.5, s.at[2]); const b = new THREE.Vector3(s.shot[0], s.shot[1] + 0.6, s.shot[2]);
            const d = b.clone().sub(a); u.bolt.position.copy(a).addScaledVector(d, 0.5); u.bolt.scale.set(1, d.length(), 1); u.bolt.quaternion.setFromUnitVectors(Y, d.normalize());
          }
        } else if (s.type === 'gate') {
          g.position.set(...s.at); g.rotation.y = s.yaw || 0;
          g.userData.wall.material = s.open ? g.userData.lit : g.userData.shut;
        } else if (s.type === 'person' || s.type === 'sign') {
          g.position.set(...s.at); g.rotation.y = s.yaw || 0;
          if (eye && g.userData.label) fitLabel(g.userData.label, eye, g.position);
          // on its rounds (people.js): walking (carrying), at its work, sitting, talking with the hero, or standing
          const pose = s.doing === 'walk' ? (s.carry ? 'carry' : s.speed > 2.5 ? 'run' : 'walk') : s.doing === 'work' ? 'work'
            : s.doing === 'sit' ? (s.talking ? 'sitTalk' : 'sit') : s.reply ? s.reply : s.talking || s.doing === 'talk' ? 'talk' : 'idle';
          g.userData.fig?.update({ pose, speed: s.speed || 0, t: clock, acc: 0, turn: 0, armed: false }, dt, null);
        }
      }
    }
    for (const [id, g] of meshes) if (!seen.has(id)) { g.visible = false; if (g.userData.bolt) g.userData.bolt.visible = false; }
  };
}
