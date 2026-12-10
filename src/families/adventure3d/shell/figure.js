// Bodies with limbs, drawn from code: a humanoid (head, torso, arms, legs,
// hands that hold a weapon) and a four-legged beast. Every joint is a pivot,
// and pose() turns observe() data into a pose each frame: the walk cycle
// follows the distance actually travelled, attacks follow the hero kit's
// anim { name, t, len, hitAt, combo, weapon }, and older games without anim
// get poses from mode, speed and onGround. No assets: boxes and cylinders.
import * as THREE from './vendor/three.module.js';

const box = new THREE.BoxGeometry(1, 1, 1);
const cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
const cone = new THREE.ConeGeometry(0.5, 1, 10);
const ball = new THREE.SphereGeometry(0.5, 14, 10);
function part(geo, color, sx, sy, sz, y = 0) {
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color }));
  m.scale.set(sx, sy, sz);
  m.position.y = y;
  m.castShadow = true;
  return m;
}
const pivot = (x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); return g; };

// ---------------------------------------------------------------- weapons

function weaponMesh(type, color) {
  const g = new THREE.Group();
  const metal = color || '#c9ced6';
  const wood = '#6b4a2b';
  if (type === 'blade') {
    g.add(part(cyl, wood, 0.05, 0.22, 0.05, 0.0));
    g.add(part(box, '#3a3a40', 0.24, 0.04, 0.06, 0.12));
    g.add(part(box, metal, 0.07, 0.95, 0.025, 0.6));
  } else if (type === 'spear') {
    g.add(part(cyl, wood, 0.05, 2.2, 0.05, 0.45));
    g.add(part(cone, metal, 0.11, 0.32, 0.11, 1.68));
  } else if (type === 'staff') {
    // held a third of the way up: the long end reaches forward
    g.add(part(cyl, color || wood, 0.055, 2.0, 0.055, 0.35));
    g.add(part(ball, color || wood, 0.11, 0.11, 0.11, 1.36));
  } else if (type === 'heavy') {
    g.add(part(cyl, wood, 0.06, 1.0, 0.06, 0.35));
    g.add(part(box, metal, 0.42, 0.3, 0.24, 0.9));
  } else if (type === 'bow') {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.03, 6, 16, Math.PI * 0.9), new THREE.MeshLambertMaterial({ color: color || wood }));
    arc.rotation.z = Math.PI / 2 + Math.PI * 0.05;
    arc.position.x = -0.05;
    g.add(arc);
  }
  g.userData.type = type;
  return g;
}

// ---------------------------------------------------------------- humanoid

/**
 * A humanoid h metres tall. colors: { skin, shirt, pants, hair }.
 * Returns { root, pose(view, ctx) } where root sits at the feet, facing +z.
 */
export function createHumanoid(h = 1.75, colors = {}) {
  const skin = colors.skin || '#e8c39e';
  const shirt = colors.shirt || '#3d6e8a';
  const pants = colors.pants || '#4a4036';
  const hair = colors.hair || '#2b211b';
  const k = h / 1.75;
  const leg = 0.82 * k; const thigh = leg * 0.5; const shin = leg * 0.5;
  const torsoH = 0.56 * k; const headS = 0.24 * k;
  const arm = 0.62 * k; const upper = arm * 0.5; const fore = arm * 0.5;

  const root = new THREE.Group();
  const body = pivot(0, leg, 0); // at the hips: turned for rolls, swimming and lying down
  root.add(body);
  const hips = pivot(0, 0, 0);
  body.add(hips);
  const torso = pivot(0, 0, 0);
  hips.add(torso);
  const chest = part(box, shirt, 0.42 * k, torsoH, 0.24 * k, torsoH / 2);
  torso.add(chest);
  const belt = part(box, '#3b2d22', 0.43 * k, 0.07 * k, 0.25 * k, 0.03 * k);
  torso.add(belt);
  const neck = pivot(0, torsoH, 0);
  torso.add(neck);
  const head = part(box, skin, headS, headS * 1.1, headS, headS * 0.62);
  neck.add(head);
  const hairCap = part(box, hair, headS * 1.06, headS * 0.4, headS * 1.06, headS * 1.05);
  neck.add(hairCap);
  const eyes = part(box, '#1d1a17', headS * 0.6, headS * 0.1, 0.02, headS * 0.7);
  eyes.position.z = headS * 0.51;
  neck.add(eyes);
  const charm = part(ball, '#ffd166', 0.07 * k, 0.07 * k, 0.07 * k, torsoH * 0.62);
  charm.position.z = 0.13 * k;
  charm.visible = false;
  torso.add(charm);

  function makeArm(side) {
    const shoulder = pivot(side * 0.27 * k, torsoH * 0.9, 0);
    torso.add(shoulder);
    shoulder.add(part(box, shirt, 0.13 * k, upper, 0.13 * k, -upper / 2));
    const elbow = pivot(0, -upper, 0);
    shoulder.add(elbow);
    elbow.add(part(box, skin, 0.11 * k, fore, 0.11 * k, -fore / 2));
    const hand = pivot(0, -fore, 0);
    elbow.add(hand);
    hand.add(part(box, skin, 0.12 * k, 0.12 * k, 0.12 * k, -0.04 * k));
    return { shoulder, elbow, hand };
  }
  function makeLeg(side) {
    const hip = pivot(side * 0.11 * k, 0, 0);
    hips.add(hip);
    hip.add(part(box, pants, 0.16 * k, thigh, 0.17 * k, -thigh / 2));
    const knee = pivot(0, -thigh, 0);
    hip.add(knee);
    knee.add(part(box, pants, 0.14 * k, shin, 0.15 * k, -shin / 2));
    const foot = part(box, '#2e2620', 0.15 * k, 0.08 * k, 0.26 * k, -shin + 0.03 * k);
    foot.position.z = 0.05 * k;
    knee.add(foot);
    return { hip, knee };
  }
  const L = makeArm(1); const R = makeArm(-1);
  const LL = makeLeg(1); const RL = makeLeg(-1);

  let weapon = null; let weaponKey = '';
  let shirtNow = shirt;
  const state = { stride: 0, last: null, lean: 0, speed: 0 };

  function wear(equip) {
    const w = equip?.weapon;
    const key = w ? `${w.type}|${w.color}` : '';
    if (key !== weaponKey) {
      if (weapon) R.hand.remove(weapon);
      weapon = w && w.type !== 'fist' ? weaponMesh(w.type, w.color) : null;
      if (weapon) {
        if (w.type === 'bow') { L.hand.add(weapon); weapon.rotation.set(0, 0, 0); weapon.position.set(0, -0.06 * k, 0.08 * k); } else {
          R.hand.add(weapon);
          weapon.position.set(0, -0.06 * k, 0);
          weapon.rotation.set(Math.PI / 2, 0, 0);
        }
      }
      weaponKey = key;
    }
    const s = equip?.armor?.color || shirt;
    if (s !== shirtNow) { shirtNow = s; for (const m of [chest, L.shoulder.children[0], R.shoulder.children[0]]) m.material.color.set(s); }
    charm.visible = !!equip?.charm;
    if (equip?.charm) { charm.material.color.set(equip.charm.color || '#ffd166'); charm.material.emissive.set(equip.charm.color || '#ffd166'); charm.material.emissiveIntensity = 0.5; }
  }

  function reset() {
    for (const j of [body, hips, torso, neck, L.shoulder, L.elbow, L.hand, R.shoulder, R.elbow, R.hand, LL.hip, LL.knee, RL.hip, RL.knee]) j.rotation.set(0, 0, 0);
    body.position.set(0, leg, 0);
    hips.position.y = 0;
  }

  /**
   * v: { pos, vel?, yaw, onGround?, mode?, anim?, equip?, guard? }; ctx: { time (s), frac (0..1 into the tick), flash }
   */
  function pose(v, ctx) {
    reset();
    if (v.equip !== undefined) wear(v.equip);
    // distance travelled drives the walk cycle
    if (state.last) {
      const d = Math.hypot(v.pos[0] - state.last[0], v.pos[2] - state.last[2]);
      if (d < 3) state.stride += d;
      state.speed += ((ctx.dt > 0 ? d / ctx.dt : 0) - state.speed) * 0.2;
    }
    state.last = v.pos.slice();
    const sp = v.vel ? Math.hypot(v.vel[0], v.vel[2]) : state.speed;
    const a = v.anim || { name: v.mode || 'walk', t: 0, len: 1 };
    const name = a.name;
    const t = (a.t || 0) + (ctx.frac || 0);
    const p = Math.min(1, t / Math.max(1, a.len || 1));
    const time = ctx.time || 0;
    const wtype = a.weapon || v.equip?.weapon?.type || v.weapon || 'fist';

    const walk = (amp, rate = 1.25) => {
      const ph = (state.stride / rate) * Math.PI * 2;
      const s = Math.sin(ph);
      LL.hip.rotation.x = s * amp; RL.hip.rotation.x = -s * amp;
      LL.knee.rotation.x = Math.max(0, -Math.cos(ph)) * amp * 1.3; RL.knee.rotation.x = Math.max(0, Math.cos(ph)) * amp * 1.3;
      L.shoulder.rotation.x = -s * amp * 0.9; R.shoulder.rotation.x = s * amp * 0.9;
      L.elbow.rotation.x = -0.3 - amp * 0.4; R.elbow.rotation.x = -0.3 - amp * 0.4;
      hips.position.y = -Math.abs(Math.cos(ph)) * amp * 0.06 * k + amp * 0.02;
    };
    const idle = () => {
      const b = Math.sin(time * 2.2) * 0.02;
      torso.rotation.x = b; L.shoulder.rotation.z = 0.08; R.shoulder.rotation.z = -0.08;
      L.elbow.rotation.x = -0.15; R.elbow.rotation.x = -0.2;
    };
    // the right arm holds the weapon out in front when not swinging
    const ready = () => { if (wtype !== 'fist' && wtype !== 'bow') { R.elbow.rotation.x = Math.min(R.elbow.rotation.x, -0.9); } };

    switch (name) {
      case 'run': case 'walk': case 'roam': case 'chase': case 'flee': case 'idle': {
        if (sp > 0.4) { walk(Math.min(0.85, 0.25 + sp * 0.09)); torso.rotation.x = Math.min(0.18, sp * 0.02); } else idle();
        ready();
        break;
      }
      case 'sprint':
        walk(1.0, 1.7); torso.rotation.x = 0.32; L.elbow.rotation.x = -1.4; R.elbow.rotation.x = -1.4;
        break;
      case 'air': case 'jump': case 'fall':
        LL.hip.rotation.x = -0.7; LL.knee.rotation.x = 1.1; RL.hip.rotation.x = 0.25; RL.knee.rotation.x = 0.5;
        L.shoulder.rotation.z = 0.9; R.shoulder.rotation.z = -0.9; L.shoulder.rotation.x = -0.4; R.shoulder.rotation.x = -0.4;
        ready();
        break;
      case 'glide': case 'fly':
        L.shoulder.rotation.z = 1.5; R.shoulder.rotation.z = -1.5; torso.rotation.x = 0.35;
        LL.hip.rotation.x = 0.2; RL.hip.rotation.x = 0.3; LL.knee.rotation.x = 0.3; RL.knee.rotation.x = 0.4;
        break;
      case 'climb': {
        const ph = v.pos[1] * 2.2;
        const s = Math.sin(ph);
        L.shoulder.rotation.x = -2.6 + s * 0.5; R.shoulder.rotation.x = -2.6 - s * 0.5;
        L.elbow.rotation.x = -0.6 - Math.max(0, s) * 0.6; R.elbow.rotation.x = -0.6 - Math.max(0, -s) * 0.6;
        LL.hip.rotation.x = -0.9 - s * 0.4; RL.hip.rotation.x = -0.9 + s * 0.4; LL.knee.rotation.x = 1.4; RL.knee.rotation.x = 1.4;
        torso.rotation.x = -0.1;
        break;
      }
      case 'swim': {
        const ph = time * 4.5;
        body.rotation.x = 1.25; body.position.y = 0.62 * k;
        L.shoulder.rotation.x = -Math.PI + Math.sin(ph) * 1.6; R.shoulder.rotation.x = -Math.PI - Math.sin(ph) * 1.6;
        LL.hip.rotation.x = Math.sin(ph * 2) * 0.35; RL.hip.rotation.x = -Math.sin(ph * 2) * 0.35;
        break;
      }
      case 'guard':
        walk(Math.min(0.4, sp * 0.1));
        hips.position.y = -leg * 0.08; LL.knee.rotation.x += 0.3; RL.knee.rotation.x += 0.3; LL.hip.rotation.x -= 0.15; RL.hip.rotation.x -= 0.15;
        L.shoulder.rotation.x = -1.5; L.elbow.rotation.x = -1.4; L.shoulder.rotation.z = -0.3;
        R.shoulder.rotation.x = -1.1; R.elbow.rotation.x = -0.8; R.shoulder.rotation.z = 0.5;
        torso.rotation.x = 0.1;
        break;
      case 'dodge': {
        const turn = a.back ? -1 : 1;
        body.rotation.x = turn * p * Math.PI * 2;
        body.position.y = leg * (1 - Math.sin(p * Math.PI) * 0.45);
        LL.hip.rotation.x = -1.4 * Math.sin(p * Math.PI); RL.hip.rotation.x = -1.4 * Math.sin(p * Math.PI);
        LL.knee.rotation.x = 2.0 * Math.sin(p * Math.PI); RL.knee.rotation.x = 2.0 * Math.sin(p * Math.PI);
        L.shoulder.rotation.x = -1.2; R.shoulder.rotation.x = -1.2; torso.rotation.x = 0.6 * Math.sin(p * Math.PI);
        break;
      }
      case 'hurt': case 'stagger': {
        const q = name === 'stagger' ? 0.6 + Math.sin(time * 20) * 0.1 : Math.sin(Math.min(1, p) * Math.PI);
        torso.rotation.x = -0.45 * q; neck.rotation.x = -0.3 * q;
        L.shoulder.rotation.z = 0.8 * q; R.shoulder.rotation.z = -0.8 * q;
        LL.hip.rotation.x = -0.3 * q; RL.hip.rotation.x = 0.2 * q;
        break;
      }
      case 'down':
        body.rotation.x = -Math.PI / 2; body.position.y = 0.15 * k; body.position.z = 0;
        L.shoulder.rotation.z = 1.2; R.shoulder.rotation.z = -0.6; LL.hip.rotation.z = 0.2;
        break;
      case 'charge': {
        const shake = Math.sin(time * 40) * 0.02 * Math.min(1, (a.t || 0) / 10);
        hips.position.y = -leg * 0.12; LL.hip.rotation.x = -0.5; LL.knee.rotation.x = 0.8; RL.hip.rotation.x = 0.4; RL.knee.rotation.x = 0.5;
        torso.rotation.y = 0.9 + shake; torso.rotation.x = 0.15;
        if (wtype === 'bow') { L.shoulder.rotation.x = -1.55; R.shoulder.rotation.x = -1.5; R.elbow.rotation.x = -1.6; torso.rotation.y = 0.4; } else if (wtype === 'spear') {
          R.shoulder.rotation.x = -0.9; R.elbow.rotation.x = -1.2; R.shoulder.rotation.z = 0.2; L.shoulder.rotation.x = -1.0;
        } else { R.shoulder.rotation.x = -2.6; R.elbow.rotation.x = -0.9; L.shoulder.rotation.x = -0.6; }
        break;
      }
      case 'attack': case 'heavy': case 'windup': case 'strike': case 'recover':
        swing(name, a, t, wtype);
        break;
      default:
        if (sp > 0.4) walk(Math.min(0.8, 0.25 + sp * 0.09)); else idle();
        ready();
    }
    if (ctx.flash !== undefined) chest.material.emissive.set(ctx.flash ? '#ff3b1f' : '#000000');
  }

  // attack poses: q in 0..1 is windup, 1..2 the blow, 2..3 the follow-through and recovery
  function swing(name, a, t, wtype) {
    let q;
    if (name === 'windup') q = Math.min(1, t / Math.max(1, a.len));
    else if (name === 'strike') q = 1 + Math.min(1, t / Math.max(1, a.len));
    else if (name === 'recover') q = 2 + Math.min(1, t / Math.max(1, a.len));
    else {
      const hitAt = a.hitAt || Math.round(a.len * 0.3);
      const act = Math.max(2, Math.round(a.len * 0.2));
      q = t < hitAt ? t / hitAt : t < hitAt + act ? 1 + (t - hitAt) / act : 2 + Math.min(1, (t - hitAt - act) / Math.max(1, a.len - hitAt - act));
    }
    const ease = (x) => x * x * (3 - 2 * x);
    const wind = Math.min(1, q); const blow = ease(Math.max(0, Math.min(1, q - 1))); const back = Math.max(0, Math.min(1, q - 2));
    const combo = a.combo || 1;
    const heavy = name === 'heavy';
    // a step into the blow
    LL.hip.rotation.x = -0.45 * blow * (1 - back); LL.knee.rotation.x = 0.4 * blow * (1 - back); RL.hip.rotation.x = 0.35 * blow * (1 - back);
    if (wtype === 'bow') {
      L.shoulder.rotation.x = -1.55; L.shoulder.rotation.z = -0.1;
      R.shoulder.rotation.x = -1.5; R.elbow.rotation.x = -1.6 * wind * (1 - blow);
      torso.rotation.y = 0.5;
      return;
    }
    if (wtype === 'spear') {
      // thrust
      R.shoulder.rotation.x = -0.9 - 0.6 * blow * (1 - back); R.elbow.rotation.x = -1.4 * (1 - blow) + -0.1;
      R.shoulder.rotation.z = 0.25; L.shoulder.rotation.x = -1.0; L.elbow.rotation.x = -0.6;
      torso.rotation.y = 0.5 * wind - 0.7 * blow * (1 - back);
      torso.rotation.x = 0.2 * blow;
      return;
    }
    if (wtype === 'fist') {
      const arm = combo % 2 === 1 ? R : L; const other = arm === R ? L : R;
      arm.shoulder.rotation.x = -0.6 - 0.95 * blow * (1 - back); arm.elbow.rotation.x = -1.9 * (1 - blow * (1 - back));
      other.shoulder.rotation.x = -0.9; other.elbow.rotation.x = -1.8;
      torso.rotation.y = (arm === R ? -1 : 1) * (0.5 * blow * (1 - back) - 0.3 * wind * (1 - blow));
      return;
    }
    if (heavy || combo === 3 || wtype === 'heavy') {
      // overhead: raise, then down
      R.shoulder.rotation.x = -2.9 * wind * (1 - blow) + -0.6 * blow * (1 - back);
      R.elbow.rotation.x = -0.7 * wind * (1 - blow);
      L.shoulder.rotation.x = R.shoulder.rotation.x * (wtype === 'heavy' ? 0.95 : 0.4); L.elbow.rotation.x = -0.5;
      torso.rotation.x = -0.2 * wind * (1 - blow) + 0.45 * blow * (1 - back);
      if (heavy) torso.rotation.y = 0.8 * wind * (1 - blow) - 0.6 * blow * (1 - back);
      return;
    }
    // horizontal slashes: right to left, then back
    const dir = combo === 2 ? -1 : 1;
    R.shoulder.rotation.x = -1.45;
    R.shoulder.rotation.z = 0;
    R.elbow.rotation.x = -0.5;
    torso.rotation.y = dir * (1.0 * wind * (1 - blow) - 1.0 * blow * (1 - back));
    R.shoulder.rotation.y = dir * (0.9 * wind * (1 - blow) - 1.1 * blow * (1 - back));
    L.shoulder.rotation.x = -0.5; L.elbow.rotation.x = -0.9;
  }

  return { root, pose, height: h };
}

// ---------------------------------------------------------------- beast

/** A four-legged beast filling size [w, h, l]; colour. */
export function createBeast(size = [0.8, 1, 1.5], color = '#6b6f78') {
  const [w, h, l] = size;
  const root = new THREE.Group();
  const body = pivot(0, h * 0.55, 0);
  root.add(body);
  const trunk = part(box, color, w * 0.8, h * 0.42, l * 0.7, 0);
  body.add(trunk);
  const neck = pivot(0, h * 0.12, l * 0.33);
  body.add(neck);
  const head = part(box, color, w * 0.5, h * 0.34, l * 0.3, h * 0.08);
  head.position.z = l * 0.13;
  neck.add(head);
  const eye = part(box, '#1b1712', w * 0.42, h * 0.05, 0.02, h * 0.14);
  eye.position.z = l * 0.285;
  neck.add(eye);
  const tail = pivot(0, h * 0.1, -l * 0.35);
  body.add(tail);
  tail.add(part(box, color, w * 0.12, w * 0.12, l * 0.3, 0));
  tail.children[0].position.z = -l * 0.15;
  const legs = [];
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const hip = pivot(sx * w * 0.28, -h * 0.12, sz * l * 0.26);
    body.add(hip);
    const lg = part(box, color, w * 0.16, h * 0.45, w * 0.16, -h * 0.22);
    hip.add(lg);
    legs.push(hip);
  }
  const state = { stride: 0, last: null };
  function pose(v, ctx) {
    if (state.last) { const d = Math.hypot(v.pos[0] - state.last[0], v.pos[2] - state.last[2]); if (d < 3) state.stride += d; }
    state.last = v.pos.slice();
    const a = v.anim || { name: v.state || 'idle', t: 0, len: 1 };
    const name = a.name || v.state;
    const ph = (state.stride / (l * 1.3)) * Math.PI * 2;
    body.rotation.set(0, 0, 0); neck.rotation.set(0, 0, 0); body.position.y = h * 0.55;
    for (const [i, hip] of legs.entries()) hip.rotation.x = Math.sin(ph + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.6;
    tail.rotation.y = Math.sin((ctx.time || 0) * 6) * 0.3;
    if (/wind|crouch|tele|warn|aim/.test(name)) { body.position.y = h * 0.4; neck.rotation.x = 0.25; body.rotation.x = -0.1; }
    if (/strike|lunge/.test(name)) { body.rotation.x = -0.3; for (const hip of legs.slice(0, 2)) hip.rotation.x = -1.0; for (const hip of legs.slice(2)) hip.rotation.x = 0.8; }
    if (/stagger|hurt/.test(name)) body.rotation.z = Math.sin((ctx.time || 0) * 20) * 0.15;
    if (name === 'down') { body.rotation.z = Math.PI / 2; body.position.y = w * 0.4; }
    if (ctx.flash !== undefined) trunk.material.emissive.set(ctx.flash ? '#ff3b1f' : '#000000');
  }
  return { root, pose };
}

/** A small thing lying on the ground for loot: a weapon, a pouch, a piece of armor. */
export function createLoot(item, color) {
  const g = new THREE.Group();
  const inner = new THREE.Group();
  g.add(inner);
  if (item?.kind === 'weapon' && item.type && item.type !== 'fist') {
    const w = weaponMesh(item.type, color);
    w.rotation.z = Math.PI / 2.6;
    w.scale.setScalar(0.8);
    inner.add(w);
  } else if (item?.kind === 'armor') {
    inner.add(part(box, color, 0.45, 0.4, 0.22, 0.3));
  } else if (item?.kind === 'food') {
    inner.add(part(ball, color, 0.3, 0.26, 0.3, 0.2));
  } else {
    inner.add(part(box, color, 0.28, 0.28, 0.28, 0.2));
  }
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.55, 24), new THREE.MeshBasicMaterial({ color: '#fff1b8', transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  g.add(ring);
  return { root: g, pose(v, ctx) { inner.rotation.y = (ctx.time || 0) * 1.5; inner.position.y = 0.25 + Math.sin((ctx.time || 0) * 3) * 0.08; } };
}

/** An arrow or a thrown stone in flight. */
export function createShot(color) {
  const g = new THREE.Group();
  const shaft = part(cyl, color || '#d8cfb8', 0.04, 0.8, 0.04, 0);
  shaft.rotation.x = Math.PI / 2;
  g.add(shaft);
  const tip = part(cone, '#8a8f99', 0.08, 0.16, 0.08, 0);
  tip.rotation.x = Math.PI / 2;
  tip.position.z = 0.45;
  g.add(tip);
  return { root: g, pose() {} };
}

