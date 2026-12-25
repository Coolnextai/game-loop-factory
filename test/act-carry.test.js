// Bow, spear and staff stay outside the body that carries them: held, slung on the back, moving and striking.
// The body is measured as capsules between the joints (a little thinner than drawn), the weapon as points along it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { LOOKS, wornLooks } from '../src/act/looks.js';
import { WEAPONS, deepOf } from '../src/act/combat.js';
import { loadLibrary } from '../src/act/clips.js';
import { createFigure } from '../src/act/figure.js';
import { dressFigure } from '../src/act/gear.js';

const lib = loadLibrary(JSON.parse(fs.readFileSync(new URL('../src/act/anim/ual.json', import.meta.url), 'utf8')));
const DT = 1 / 60, flat = () => ({ y: 0, n: [0, 1, 0] });
const LIMBS = [['pelvis', 'spine_03', .13], ['spine_03', 'neck_01', .12], ['neck_01', 'Head', .08], ['thigh_l', 'calf_l', .07], ['calf_l', 'foot_l', .055], ['thigh_r', 'calf_r', .07], ['calf_r', 'foot_r', .055]];

function man(id) {
  const fig = createFigure(lib, { weapon: 'blade' }), d = dressFigure(fig.rig), L = LOOKS[id];
  d.wear(wornLooks({}, new Map(), id));
  const own = [];
  for (const p of L.parts) {
    const k = p.size.indexOf(Math.max(...p.size));
    for (let i = 0; i <= 8; i++) { const v = new THREE.Vector3(...p.at); v.setComponent(k, p.at[k] + p.size[k] * (i / 8 - .5)); own.push(v); }
  }
  const joints = () => LIMBS.map(([a, b, r]) => [fig.joint(a), fig.joint(b), r]).concat([[fig.joint('Head').add(new THREE.Vector3(0, .08, 0)), fig.joint('Head').add(new THREE.Vector3(0, .14, 0)), .1]]);
  /** The deepest any part of the weapon is inside the body, m, and how low its lowest point is. */
  const measure = (armed) => {
    fig.root.updateMatrixWorld(true);
    const g = armed ? d.sockets[L.socket] : d.sockets.back, piece = armed ? null : fig.rig.onBack.children.at(-1);
    let deep = 0, low = 9, where = '';
    const from = armed ? g : piece.children[0] || piece;
    const line = new THREE.Line3(), near = new THREE.Vector3();
    for (const v of own) {
      const p = v.clone().applyMatrix4(from.matrixWorld); low = Math.min(low, p.y);
      joints().forEach(([a, b, r], i) => { line.set(a, b).closestPointToPoint(p, true, near); const in_ = r - near.distanceTo(p); if (in_ > deep) { deep = in_; where = (LIMBS[i] || ['Head'])[0]; } });
    }
    return { deep, low, where };
  };
  let t = 0;
  const play = (anim, seconds, fight = () => null, armed = true) => {
    let worst = { deep: 0, where: '' }, low = 9;
    for (let s = 0; s < seconds; s += DT) {
      t += DT;
      fig.update({ pose: 'idle', speed: 0, dist: (anim.speed || 0) * t, t, acc: 0, turn: 0, side: 0, up: 0, vy: 0, armed, ...anim, fight: fight(s) }, DT, { pos: [0, 0, 0], yaw: 0, ground: flat });
      if (s < .3 && !anim.now) continue;
      const m = measure(armed); if (m.deep > worst.deep) worst = { ...m, s }; low = Math.min(low, m.low);
    }
    return { ...worst, low };
  };
  return { play, fig, d };
}
const blow = (s, extra = {}) => (t) => {
  const { windup: W, active: A, recover: R } = s;
  if (t >= W + A + R) return { pose: 'ready' };
  const [phase, u] = t < W ? ['windup', t / W] : t < W + A ? ['active', (t - W) / A] : ['recover', (t - W - A) / R];
  return { pose: 'swing', swing: s.swing, form: s.form, ...(s.form === 'thrust' && !s.air ? { deep: deepOf(s) } : {}), anim: s.anim, animFrom: s.animFrom, animAt: s.animAt, animTo: s.animTo, pitch: s.pitch, lift: !!s.lift, phase, u, step: 0, w: [W, A, R], ...extra };
};
const MOVES = { 站: {}, 走: { pose: 'run', speed: 1.8 }, 跑: { pose: 'run', speed: 5 }, 蹲: { pose: 'crouch', speed: 0 }, 蹲走: { pose: 'crouch', speed: 1.4 }, 跳: { pose: 'jump', vy: 3 }, 落: { pose: 'fall', vy: -3 } };

for (const id of ['bow', 'spear', 'staff']) test(`${WEAPONS[id].name}拿着、背着、动起来都不穿过身体，也不插进地里`, () => {
  const bad = [];
  const check = (name, r) => { if (process.env.SHOW) console.log(id, name, r.deep.toFixed(3), r.where, 'low', r.low.toFixed(2)); if (r.deep > .03) bad.push(`${name}：进身体 ${r.deep.toFixed(3)} 米（${r.where}）`); if (r.low < .02 && !/蹲/.test(name)) bad.push(`${name}：离地 ${r.low.toFixed(2)}`); };
  for (const [name, a] of Object.entries(MOVES)) {
    check(name, man(id).play(a, 1.6));
    check('背着' + name, man(id).play(a, 1.6, () => null, false));
  }
  check('备战', man(id).play({}, 1.2, () => ({ pose: 'ready' })));
  check('备战走', man(id).play({ pose: 'run', speed: 1.8 }, 1.2, () => ({ pose: 'ready' })));
  for (const [name, f] of Object.entries({ 格挡: { pose: 'guard' }, 挡住: { pose: 'block', u: .3, dir: 0 }, 挨打: { pose: 'hurt', u: .4, dir: 0 }, 落地: null })) {
    if (id === 'bow' && f?.pose === 'guard') continue; // a bow never guards: the other hand's button aims it
    check(name, man(id).play(f ? {} : { pose: 'land', impact: 6 }, .8, () => f));
  }
  const W = WEAPONS[id];
  if (id === 'bow') {
    check('拉弓', man(id).play({}, 1.2, (t) => ({ pose: 'aim', form: 'bow', k: Math.min(1, t / .15), draw: Math.min(1, t), pitch: 0 })));
  } else {
    for (const [i, s] of (W.moves ? Object.values(W.moves).filter((m) => m.form === 'thrust' && !m.air) : W.combo).entries()) check(s.name || '第' + (i + 1) + '式', man(id).play({ now: true }, 1.4, blow(s, { step: i, pose: s.heavyBlow ? 'heavy' : 'swing' })));
  }
  if (id === 'spear') {
    check('举矛', man(id).play({}, 1, () => ({ pose: 'charge', form: 'throw', k: 1 })));
    check('举矛走', man(id).play({ pose: 'run', speed: 1.8 }, 1.2, () => ({ pose: 'charge', form: 'throw', k: 1 })));
  }
  assert.deepEqual(bad, []);
});
