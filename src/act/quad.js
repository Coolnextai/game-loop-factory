// A four-legged whitebox body (plan SC.6, docs/23 §3.5): a dog, a wolf, a cat… whatever the body list
// (bodies.js) gives it: a trunk, a neck and head with a jaw, a tail, and four legs of two parts each, all
// plain boxes in the body's colour, moved with no clips (the free packs have no dog that barks, lies or
// sniffs; docs/23). It reads the same state the man-shaped figure reads (the controller's anim, the
// fight's anim.fight, and the foe's mind: anim.mind, anim.asleep, anim.barkT) and makes of it:
//
//   idle     standing, breathing, the tail swinging slowly
//   walk     the legs in a walk (hind left, fore left, hind right, fore right), the head nodding
//   run      the legs in a bound (both hinds, then both fores), the back flexing, the ears back
//   alert    a foe that has noticed: head up, tail up and stiff
//   sniff    looking, checking or searching and standing about: the head down, the nose working
//   bark     after a bark: the head thrown up and forward, the jaw open, again and again
//   pounce   a blow: crouched back on the hind legs, then stretched out forward, then landing
//   hurt     a blow taken: thrown back from it
//   lie      asleep: down on its belly, legs folded, the head on the paws
//   down     knocked out: on its side
//
// Every joint eases to where the state puts it, so a change of state never pops. Faces +z like the
// figure; `state()` says which of the above it is in (the tests read it). Same outside as createFigure:
// { root, rig, tint, reset, update(anim, dt, env) }.
import * as THREE from 'three';
import { QUAD_STATES } from './bodies.js';

export { QUAD_STATES };
const LOOKING = new Set(['look', 'check', 'search']);
const TAU = Math.PI * 2;

/** body: an entry of BODIES with frame 'quad' (its size: shoulder, length); opts: color, scale. */
export function createQuad(body, { color = '#8a6b4a', scale = 1 } = {}) {
  const sz = body.size; const S = sz.shoulder; const L = sz.length; const W = sz.width || L * 0.3;
  const root = new THREE.Group(); const inner = new THREE.Group(); inner.scale.setScalar(scale); root.add(inner);
  const mats = [];
  const mat = (c) => { const m = new THREE.MeshLambertMaterial({ color: c }); mats.push(m); return m; };
  const main = mat(color); const dark = mat('#3a3f45'); const pale = mat(new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.25));
  const box = (parent, w, h, d, m, x = 0, y = 0, z = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); parent.add(b); return b; };
  const joint = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };

  // the trunk hangs from a pivot over the hips, so it can sit back, stretch and lie down
  const legLen = S - 0.04; const up = legLen * 0.52; const low = legLen * 0.48;
  const hipsJ = joint(inner, 0, S, -L * 0.36);
  const trunk = joint(hipsJ, 0, 0, L * 0.36);
  box(trunk, W, S * 0.42, L, main, 0, 0.02, 0);
  box(trunk, W * 0.8, S * 0.1, L * 0.7, pale, 0, -S * 0.2, 0.02); // the belly
  const legs = {};
  for (const [id, x, z] of [['lh', W * 0.36, -L * 0.36], ['rh', -W * 0.36, -L * 0.36], ['lf', W * 0.36, L * 0.36], ['rf', -W * 0.36, L * 0.36]]) {
    const hip = joint(trunk, x, -S * 0.08, z);
    box(hip, W * 0.3, up, W * 0.34, main, 0, -up / 2, 0);
    const knee = joint(hip, 0, -up, 0);
    box(knee, W * 0.22, low, W * 0.24, main, 0, -low / 2, 0);
    box(knee, W * 0.28, 0.04, W * 0.36, dark, 0, -low + 0.02, 0.02); // the paw
    legs[id] = { hip, knee, front: id.endsWith('f'), left: id.startsWith('l') };
  }
  const neck = joint(trunk, 0, S * 0.12, L * 0.48);
  box(neck, W * 0.5, S * 0.42, W * 0.5, main, 0, S * 0.16, 0.02);
  const head = joint(neck, 0, S * 0.36, 0.04);
  box(head, W * 0.62, S * 0.3, L * 0.3, main, 0, 0.02, 0.06);
  const snout = box(head, W * 0.36, S * 0.14, L * 0.2, pale, 0, -0.02, L * 0.27);
  box(head, W * 0.16, S * 0.08, 0.04, dark, 0, 0.02, L * 0.37); // the nose
  const jaw = joint(head, 0, -S * 0.1, L * 0.18);
  box(jaw, W * 0.3, S * 0.05, L * 0.2, pale, 0, -0.01, L * 0.08);
  const ears = [W * 0.22, -W * 0.22].map((x) => { const e = joint(head, x, S * 0.17, -0.02); box(e, W * 0.14, S * 0.18, 0.04, dark, 0, S * 0.08, 0); return e; });
  const tail = joint(trunk, 0, S * 0.12, -L * 0.5);
  box(tail, W * 0.14, W * 0.14, L * 0.38, main, 0, 0, -L * 0.19);
  void snout;

  // ---------------------------------------------------------------- the pose: target angles, eased
  const keys = ['bodyY', 'bodyPitch', 'bodyRoll', 'bodyZ', 'neck', 'head', 'jaw', 'ears', 'tailUp', 'tailSide',
    'lhA', 'lhK', 'rhA', 'rhK', 'lfA', 'lfK', 'rfA', 'rfK'];
  const now = Object.fromEntries(keys.map((k) => [k, 0]));
  const want = { ...now };
  const st = { phase: 0, t: 0, state: 'idle', hurtT: 9, lastFight: null };

  function legsAt(phase, A, K, order) {
    for (const [id, off] of Object.entries(order)) {
      const p = (phase + off) * TAU; const lg = legs[id];
      want[`${id}A`] = A * Math.sin(p) * (lg.front ? 1 : 0.9);
      // the knee bends while the foot swings forward (fore knees bend back, hind knees forward)
      const lift = Math.max(0, Math.cos(p)) * K;
      want[`${id}K`] = lg.front ? -lift : lift;
    }
  }
  const WALK = { lh: 0, lf: 0.25, rh: 0.5, rf: 0.75 };
  const BOUND = { lh: 0, rh: 0.08, lf: 0.5, rf: 0.58 };
  const stand = () => { for (const id of Object.keys(legs)) { want[`${id}A`] = 0; want[`${id}K`] = 0; } };

  function pick(anim) {
    const f = anim.fight;
    if (f?.pose === 'gone') return 'gone';
    if (f?.pose === 'down') return anim.asleep ? 'lie' : 'down';
    if (f && (f.pose === 'swing' || f.pose === 'heavy')) return 'pounce';
    if (f && ['hurt', 'stagger', 'parried', 'knock'].includes(f.pose)) return 'hurt';
    if ((anim.barkT ?? 9) < 1.4) return 'bark';
    const v = anim.speed || 0;
    if (v > 3.2) return 'run';
    if (v > 0.4) return 'walk';
    if (LOOKING.has(anim.mind)) return 'sniff';
    if (f?.pose === 'ready' || f?.pose === 'guard') return 'alert';
    return 'idle';
  }

  function aim(s, anim, dt) {
    const v = anim.speed || 0; const t = st.t;
    Object.assign(want, { bodyY: 0, bodyPitch: 0, bodyRoll: 0, bodyZ: 0, neck: 0.15, head: -0.1, jaw: 0, ears: 0, tailUp: 0.25, tailSide: 0 });
    if (s === 'walk' || s === 'run') {
      const run = s === 'run';
      st.phase += dt * v / (run ? 1.7 * L / 0.95 : 0.95 * L / 0.95);
      legsAt(st.phase, run ? 0.75 : 0.42, run ? 0.9 : 0.55, run ? BOUND : WALK);
      const c = Math.sin(st.phase * TAU * 2);
      if (run) Object.assign(want, { bodyPitch: 0.12 * Math.sin(st.phase * TAU), bodyY: 0.03 * c, neck: -0.05, head: 0.05, ears: -0.7, tailUp: 0.05 });
      else Object.assign(want, { bodyY: 0.012 * c, neck: 0.15 + 0.06 * c, tailSide: 0.25 * Math.sin(st.phase * TAU) });
      if (LOOKING.has(anim.mind)) Object.assign(want, { neck: -0.55, head: -0.25 }); // on the scent
      return;
    }
    stand();
    if (s === 'idle') Object.assign(want, { bodyY: 0.006 * Math.sin(t * 2.2), tailSide: 0.35 * Math.sin(t * 2.5) });
    if (s === 'alert') Object.assign(want, { neck: 0.45, head: -0.25, ears: 0.35, tailUp: 0.9, bodyPitch: -0.04 });
    if (s === 'sniff') Object.assign(want, { neck: -0.95, head: -0.2 + 0.12 * Math.sin(t * 9), bodyPitch: 0.08, tailUp: 0.4, tailSide: 0.15 * Math.sin(t * 3), lfA: 0.12, rfA: 0.12 });
    if (s === 'bark') {
      const k = Math.max(0, Math.sin(t * TAU / 0.38)); // each bark: the head thrown up and forward
      Object.assign(want, { neck: 0.35 + 0.25 * k, head: -0.3 - 0.2 * k, jaw: 0.55 * k, ears: 0.3, tailUp: 0.8, bodyPitch: -0.06 - 0.05 * k, lfA: -0.15, rfA: -0.15 });
    }
    if (s === 'pounce') {
      const f = anim.fight; const ph = f.phase; const u = f.u || 0;
      if (ph === 'windup') { // crouched back, ready to spring
        Object.assign(want, { bodyY: -0.12 * u, bodyPitch: 0.18 * u, neck: -0.1, head: 0.1, ears: -0.6, tailUp: 0.2,
          lhA: -0.5 * u, lhK: 1.1 * u, rhA: -0.5 * u, rhK: 1.1 * u, lfA: 0.3 * u, rfA: 0.3 * u, lfK: -0.6 * u, rfK: -0.6 * u });
      } else if (ph === 'active') { // stretched out at the target, the jaw open
        Object.assign(want, { bodyY: 0.1, bodyPitch: -0.3, bodyZ: 0.18, neck: 0.2, head: -0.1, jaw: 0.7, ears: -0.8, tailUp: 0,
          lhA: 0.9, rhA: 0.9, lfA: -1.1, rfA: -1.1, lfK: -0.2, rfK: -0.2 });
      } else Object.assign(want, { bodyY: -0.04 * (1 - u), bodyPitch: 0.1 * (1 - u), lfK: -0.3 * (1 - u), rfK: -0.3 * (1 - u) });
    }
    if (s === 'hurt') {
      const k = Math.max(0, 1 - st.hurtT / 0.4);
      Object.assign(want, { bodyZ: -0.12 * k, bodyPitch: -0.25 * k, bodyRoll: 0.2 * k, neck: 0.5 * k, ears: -0.8, tailUp: -0.4, jaw: 0.3 * k });
    }
    if (s === 'lie') { // on its belly, the legs folded under, the head on the fore paws
      Object.assign(want, { bodyY: -(S - S * 0.26), neck: -0.55, head: 0.25, ears: -0.3, tailUp: -0.3, tailSide: 0.6,
        lhA: -1.3, lhK: 2.3, rhA: -1.3, rhK: 2.3, lfA: -1.35, rfA: -1.35, lfK: 0.1, rfK: 0.1 });
    }
    if (s === 'down') Object.assign(want, { bodyY: -(S - W * 0.55), bodyRoll: 1.45, neck: -0.2, head: 0.2, tailUp: -0.2, lfA: 0.4, rfA: 0.5, lhA: 0.5, rhA: 0.3 });
  }

  function write() {
    hipsJ.position.y = S + now.bodyY; hipsJ.position.z = -L * 0.36 + now.bodyZ;
    hipsJ.rotation.set(now.bodyPitch, 0, now.bodyRoll);
    for (const id of Object.keys(legs)) { legs[id].hip.rotation.x = now[`${id}A`]; legs[id].knee.rotation.x = now[`${id}K`]; }
    // the hind legs stand on the ground under the hips, whatever the trunk's pitch
    neck.rotation.x = -now.neck; head.rotation.x = -now.head; jaw.rotation.x = now.jaw;
    for (const e of ears) e.rotation.x = -now.ears;
    tail.rotation.set(now.tailUp, now.tailSide, 0);
  }

  let tintK = 0;
  return {
    root, rig: { root, mats, legs, head, jaw, tail }, quad: true,
    /** Which of QUAD_STATES (or 'gone') it is showing. */
    state: () => st.state,
    /** A joint's place in the world (after update): 'head', 'jaw', 'tail', or a leg's paw: 'lf' 'rf' 'lh' 'rh'. */
    joint(name) {
      root.updateMatrixWorld(true);
      const o = legs[name]?.knee || { head, jaw, tail }[name];
      const off = legs[name] ? new THREE.Vector3(0, -low, 0) : new THREE.Vector3();
      return o.localToWorld(off);
    },
    tint(hex, k) {
      if (k === tintK) return; tintK = k;
      const c = new THREE.Color(hex);
      for (const m of mats) m.emissive?.copy(c).multiplyScalar(k);
    },
    reset() { Object.assign(st, { phase: 0, t: 0, state: 'idle', hurtT: 9, lastFight: null }); for (const k of keys) now[k] = want[k] = 0; write(); },
    update(anim, dt) {
      if (anim.freeze) dt = 0;
      st.t += dt;
      const f = anim.fight?.pose || null;
      if (f !== st.lastFight && ['hurt', 'stagger', 'parried', 'knock'].includes(f)) st.hurtT = 0;
      st.hurtT += dt; st.lastFight = f;
      const s = pick(anim);
      st.state = s;
      root.visible = s !== 'gone';
      if (s === 'gone') return;
      aim(s, anim, dt);
      // each joint eases to its target: quick in a fight, slower lying down
      const rate = s === 'pounce' || s === 'hurt' || s === 'bark' ? 22 : s === 'lie' || s === 'down' ? 5 : 12;
      const k = dt > 0 ? 1 - Math.exp(-rate * dt) : 0;
      for (const key of keys) now[key] += (want[key] - now[key]) * (st.t <= dt ? 1 : k);
      write();
    },
  };
}
