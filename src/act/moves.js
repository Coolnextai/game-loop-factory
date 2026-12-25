// The moves of the move bench (动作台): each one a short timeline of the same
// state the game gives the figure (the controller's anim and combat's
// anim.fight), so what the bench shows is what the game plays. The blows use
// the game's own numbers (combat.js), with the phases marked for the scrubber.
// The last group is the library's clips as they were recorded.
import { WEAPON, WEAPONS, FOES, COMBAT } from './combat.js';

const calm = (pose, speed = 0, extra = {}) => ({
  pose, speed, t: 0, dist: 0, acc: 0, turn: 0, k: 0, below: 9, impact: 0, jumpT: 99, fwd: speed, lat: 0, slopeAlong: 0,
  side: 0, up: 0, armed: true, fight: null, freeze: false, ...extra,
});

/** A blow's fight state at t seconds after it started (null after it ended). */
function blow(spec, t, step = 0, extra = {}) {
  const W = spec.windup; const A = spec.active; const R = spec.recover;
  if (t < 0 || t >= W + A + R) return null;
  const [phase, u] = t < W ? ['windup', t / W] : t < W + A ? ['active', (t - W) / A] : ['recover', (t - W - A) / R];
  const drawing = spec.draw && phase === 'windup' && t < W * 0.5 ? Math.max(0.001, t / (W * 0.5)) : 0;
  return { pose: spec.heavyBlow ? 'heavy' : 'swing', swing: spec.swing, form: spec.form, pitch: spec.pitch, lift: !!spec.lift, phase, u, step, air: !!spec.air, dash: !!spec.dash, drawing, anim: spec.anim, animFrom: spec.animFrom, animAt: spec.animAt, animTo: spec.animTo, w: [W, A, R], ...extra };
}
const phasesOf = (spec, t0 = 0) => [
  [t0, t0 + spec.windup, 'windup'], [t0 + spec.windup, t0 + spec.windup + spec.active, 'active'],
  [t0 + spec.windup + spec.active, t0 + spec.windup + spec.active + spec.recover, 'recover'],
];
const total = (s) => s.windup + s.active + s.recover;
const ready = { pose: 'ready' };

/** A move that is one blow from standing, then the figure stands on. */
const bladeBlow = (spec, t, step = 0) => blow(spec, t, step, { planted: WEAPON.planted });
function oneBlow(id, name, spec, { after = 1.3, step = 0, info = '' } = {}) {
  return {
    id, group: '主角出招', name, dur: total(spec) + after, info, phases: phasesOf(spec), spec,
    at(t) { const f = bladeBlow(spec, t, step); return calm('idle', 0, { t, fight: f || ready }); },
  };
}

const drawn = { ...WEAPON.combo[0], windup: WEAPON.combo[0].windup + COMBAT.drawTime, draw: true };
// the combo: the next blow starts a little into the last one's recovery (a press held in the buffer)
const C3 = WEAPON.combo; const startAt = [0];
for (let i = 1; i < 3; i++) startAt.push(startAt[i - 1] + C3[i - 1].windup + C3[i - 1].active + 0.06);
const heavy = { ...WEAPON.heavy, heavyBlow: true };
const brute = FOES.brute.attacks[0]; const sk = FOES.skirmisher.attacks;

/** The chains (chains.js) of a weapon, each after what it follows on. */
function chainMoves(wear, W) {
  const g = '连招' + (wear === 'blade' ? '' : ' · ' + W.name);
  return Object.entries(W.chains).filter(([, s]) => s.recover).map(([id, s]) => {
    const spec = { ...s, chain: id }, lead = id === 'roll' ? COMBAT.rollTime : id === 'riposte' ? COMBAT.blockTime + 0.3 : total(W.combo[0]) * 0.75;
    const hv = W.combo[Math.min(s.step, W.combo.length - 1)];
    return { id: `${wear}-chain-${id}`, group: g, ...(wear === 'blade' ? {} : { wear }), name: s.name, dur: lead + total(spec) + 1.2, phases: phasesOf(spec, lead), spec,
      at(t) {
        if (t >= lead) return calm('idle', 0, { t, fight: blow(spec, t - lead, s.step) || ready });
        if (id === 'roll') return calm('run', 8, { t, fight: { pose: 'roll', u: t / COMBAT.rollTime } });
        if (id === 'riposte') return calm('idle', 0, { t, fight: t < 0.3 ? { pose: 'guard', t } : { pose: 'block', u: (t - 0.3) / COMBAT.blockTime } });
        return calm('idle', 0, { t, fight: blow(hv, t, s.step, wear === 'blade' ? { planted: true } : {}) || ready });
      } };
  });
}

function spearMoves() {
  const S = WEAPONS.spear; const sc = S.combo; const at = [0];
  for (let i = 1; i < sc.length; i++) at.push(at[i - 1] + sc[i - 1].windup + sc[i - 1].active + 0.06);
  const hv = { ...S.heavy, heavyBlow: true };
  const g = '长枪'; const wear = 'spear';
  return [
    {
      id: 'spear-combo', group: g, wear, name: '三连刺', dur: at[2] + total(sc[2]) + 1.2,
      phases: sc.flatMap((s, i) => phasesOf(s, at[i])).filter(([a], i, all) => !all[i + 1] || all[i + 1][0] >= a),
      at(t) {
        let f = null;
        for (let i = sc.length - 1; i >= 0 && !f; i--) if (t >= at[i]) f = blow(sc[i], t - at[i], i);
        return calm('idle', 0, { t, fight: f || ready });
      },
    },
    {
      id: 'spear-heavy', group: g, wear, name: '蓄力挑', dur: 0.9 + total(hv) + 1.2, phases: [[0, 0.9, 'charge'], ...phasesOf(hv, 0.9)],
      at(t) {
        if (t < 0.9) return calm('idle', 0, { t, fight: { pose: 'charge', form: 'thrust', k: Math.max(0, (t + COMBAT.chargeAfter - COMBAT.chargeMin) / (COMBAT.chargeMax - COMBAT.chargeMin)) } });
        return calm('idle', 0, { t, fight: blow(hv, t - 0.9) || ready });
      },
    },
    {
      id: 'spear-dash', group: g, wear, name: '冲刺刺', dur: 0.6 + total(S.dash) + 1.2, phases: phasesOf(S.dash, 0.6),
      at(t) {
        if (t < 0.6) return calm('run', 6, { t });
        const f = blow(S.dash, t - 0.6);
        const sp = f ? Math.max(0, 6 * (1 - Math.max(0, t - 0.6 - S.dash.windup) / 0.3)) : 0;
        return calm(sp > 3.3 ? 'run' : sp > 0.2 ? 'walk' : 'idle', sp, { t, fight: f || ready });
      },
    },
    {
      id: 'spear-air', group: g, wear, name: '跳起下刺', dur: 2, phases: phasesOf(S.air, 0.2),
      at(t) {
        const f = blow(S.air, t - 0.2);
        if (t < 0.3) return calm('jump', 0, { t, jumpT: t, fight: f || ready });
        if (t < 0.75) return calm('fall', 0, { t, below: 1.5 * (0.75 - t) / 0.45, fight: f || ready });
        if (t < 0.95) return calm('land', 0, { t, impact: 7, fight: f || ready });
        return calm('idle', 0, { t, fight: f || ready });
      },
    },
  ];
}

// the flintlock pistol (SR.2): attack once raises it (walking slow, aimed), again fires, it reloads by itself and
// stays up; the same crouched (the legs crouch, the arms aim) (figure.js: the library's pistol clips)
function gunMoves() {
  const M = WEAPONS.pistol; const s = M.combo[0]; const g = '手枪'; const wear = 'pistol';
  const R = M.reload; const aimFor = 1.0; const shotEnd = aimFor + total(s);
  const reAt = (t) => (t >= shotEnd && t < shotEnd + R ? { pose: 'reload', form: s.form, u: (t - shotEnd) / R } : null);
  const aim = (k) => ({ pose: 'aim', form: s.form, k, pitch: 0 });
  const phases = [[0, aimFor, 'aim'], ...phasesOf(s, aimFor), [shotEnd, shotEnd + R, 'reload'], [shotEnd + R, shotEnd + R + 0.8, 'aim']];
  const fightAt = (t) => (t < aimFor ? aim(Math.min(1, t / COMBAT.aimRaise)) : blow(s, t - aimFor, 0, { aimed: true }) || reAt(t) || aim(1));
  return [
    {
      id: 'gun-aim', group: g, wear, name: '按一下举枪瞄准，再按一下开枪，自己装弹', dur: shotEnd + R + 0.8, phases,
      at: (t) => (t < aimFor && t >= 0.4 ? calm('walk', M.aim.speed, { t, fight: fightAt(t) }) : calm('idle', 0, { t, fight: fightAt(t) })),
    },
    {
      id: 'gun-crouch', group: g, wear, name: '蹲着举枪、开枪、装弹', dur: shotEnd + R + 0.8, phases,
      at: (t) => calm('crouch', 0, { t, fight: fightAt(t) }),
    },
  ];
}

export const MOVES = [
  // on foot
  { id: 'idle', group: '移动', name: '站着', dur: 4, loop: true, at: (t) => calm('idle', 0, { t, armed: false }) },
  { id: 'walk', group: '移动', name: '走（2.2 米/秒）', dur: 2, loop: true, at: (t) => calm('walk', 2.2, { t, armed: false }) },
  { id: 'run', group: '移动', name: '跑（5.5 米/秒）', dur: 2, loop: true, at: (t) => calm('run', 5.5, { t, armed: false }) },
  { id: 'sprint', group: '移动', name: '冲刺（8 米/秒）', dur: 2, loop: true, at: (t) => calm('sprint', 8, { t, armed: false }) },
  {
    id: 'startstop', group: '移动', name: '起跑和急停', dur: 3.2,
    phases: [[0, 0.35, 'accel'], [1.6, 1.85, 'brake']],
    at(t) {
      const sp = t < 0.35 ? 5.5 * t / 0.35 : t < 1.6 ? 5.5 : Math.max(0, 5.5 * (1 - (t - 1.6) / 0.25));
      const acc = t < 0.35 ? 15.7 : t >= 1.6 && t < 1.85 ? -22 : 0;
      return calm(sp < 0.2 ? 'idle' : sp < 3.3 ? 'walk' : 'run', sp, { t, acc, armed: false });
    },
  },
  { id: 'armedrun', group: '移动', name: '拿着刀跑', dur: 2, loop: true, at: (t) => calm('run', 5.5, { t }) },
  { id: 'crouch', group: '移动', name: '蹲着', dur: 3, loop: true, at: (t) => calm('crouch', 0, { t, armed: false }) },
  { id: 'crouchwalk', group: '移动', name: '蹲着走', dur: 2.5, loop: true, at: (t) => calm('crouchWalk', 1.8, { t, armed: false }) },
  { id: 'push', group: '移动', name: '顶住墙', dur: 3, loop: true, at: (t) => calm('push', 0, { t, armed: false }) },
  { id: 'skid', group: '移动', name: '急停回身', dur: 1, at: (t) => calm(t < 0.5 ? 'skid' : 'idle', t < 0.5 ? 3 : 0, { t, armed: false }) },
  {
    id: 'strafe', group: '移动', name: '锁定时横着走、后退', dur: 4.5, loop: true,
    at(t) {
      const [fwd, lat] = t < 1.5 ? [0, 2.6] : t < 3 ? [-2.6, 0] : [0, -2.6];
      return calm('walk', 2.6, { t, fwd, lat, fight: ready });
    },
  },
  // in the air
  {
    id: 'jump', group: '空中', name: '起跳、落下、落地', dur: 2,
    phases: [[0, 0.36, 'up'], [0.36, 0.86, 'down'], [0.86, 1.06, 'land']],
    at(t) {
      if (t < 0.36) return calm('jump', 0, { t, jumpT: t, armed: false });
      if (t < 0.86) return calm('fall', 0, { t, below: 1.2 * (0.86 - t) / 0.5, armed: false });
      if (t < 1.06) return calm('land', 0, { t, impact: 6, armed: false });
      return calm('idle', 0, { t, armed: false });
    },
  },
  {
    id: 'landhard', group: '空中', name: '高处落下（重落地）', dur: 2.2, phases: [[0.8, 1.2, 'land']],
    at: (t) => (t < 0.8 ? calm('fall', 0, { t, below: 2 * (0.8 - t), armed: false }) : t < 1.2 ? calm('landHard', 0, { t, impact: 14, armed: false }) : calm('idle', 0, { t, armed: false })),
  },
  { id: 'vault', group: '空中', name: '翻越矮墙', dur: 1.2, at: (t) => (t < 0.55 ? calm('vault', 3, { t, k: t / 0.55, armed: false }) : calm('run', 3, { t, armed: false })) },
  { id: 'hang', group: '攀爬', name: '扒住边缘', dur: 3, loop: true, at: (t) => calm('hang', 0, { t, armed: false }) },
  { id: 'shimmy', group: '攀爬', name: '扒着横挪', dur: 2, loop: true, at: (t) => calm('shimmy', 0, { t, dist: t * 1.2, side: 1, armed: false }) },
  { id: 'climbup', group: '攀爬', name: '爬上去', dur: 1.4, at: (t) => (t < 0.7 ? calm('climbUp', 0, { t, k: t / 0.7, armed: false }) : calm('idle', 0, { t, armed: false })) },
  { id: 'climb', group: '攀爬', name: '攀墙', dur: 2, loop: true, at: (t) => calm('climb', 0, { t, dist: t * 1.1, up: 1, armed: false }) },
  { id: 'swim', group: '水里', name: '游泳', dur: 2.7, loop: true, at: (t) => calm('swim', 2.4, { t, armed: false }) },
  { id: 'tread', group: '水里', name: '踩水', dur: 3.3, loop: true, at: (t) => calm('tread', 0, { t, armed: false }) },
  { id: 'dive', group: '水里', name: '潜水（往下）', dur: 2.7, loop: true, at: (t) => calm('dive', 1.2, { t, vy: -2.2, pitch: 1.07, armed: false }) },
  // the hero's blows
  oneBlow('combo1', '第一击', C3[0]),
  oneBlow('combo2', '第二击', C3[1], { step: 1 }),
  oneBlow('combo3', '第三击（收尾）', C3[2], { step: 2 }),
  {
    id: 'combo', group: '主角出招', name: '三连击', dur: startAt[2] + total(C3[2]) + 1.4,
    phases: C3.flatMap((s, i) => phasesOf(s, startAt[i])).filter(([a, b], i, all) => !all[i + 1] || all[i + 1][0] >= a),
    at(t) {
      let f = null;
      for (let i = 2; i >= 0 && !f; i--) if (t >= startAt[i]) f = bladeBlow(C3[i], t - startAt[i], i);
      return calm('idle', 0, { t, fight: f || ready });
    },
  },
  { ...oneBlow('draw', '拔刀出第一击', drawn), at(t) { const f = bladeBlow(drawn, t); return calm('idle', 0, { t, armed: t > drawn.windup * 0.5, fight: f || ready }); } },
  {
    id: 'dash', group: '主角出招', name: '冲刺斩', dur: 0.6 + total(WEAPON.dash) + 1.2, phases: phasesOf(WEAPON.dash, 0.6),
    at(t) {
      if (t < 0.6) return calm('run', 6, { t });
      const f = bladeBlow(WEAPON.dash, t - 0.6);
      return calm('idle', 0, { t, fight: f || ready });
    },
  },
  {
    id: 'heavy', group: '主角出招', name: '蓄力重击', dur: 0.9 + total(heavy) + 1.4, phases: [[0, 0.9, 'charge'], ...phasesOf(heavy, 0.9)],
    at(t) {
      if (t < 0.9) return calm('idle', 0, { t, fight: { pose: 'charge', k: Math.max(0, (t + COMBAT.chargeAfter - COMBAT.chargeMin) / (COMBAT.chargeMax - COMBAT.chargeMin)) } });
      return calm('idle', 0, { t, fight: bladeBlow(heavy, t - 0.9) || ready });
    },
  },
  {
    id: 'air', group: '主角出招', name: '跳劈', dur: 2, phases: phasesOf(WEAPON.air, 0.2),
    at(t) {
      const f = blow(WEAPON.air, t - 0.2);
      if (t < 0.3) return calm('jump', 0, { t, jumpT: t, fight: f || ready });
      if (t < 0.75) return calm('fall', 0, { t, below: 1.5 * (0.75 - t) / 0.45, fight: f || ready });
      if (t < 0.95) return calm('land', 0, { t, impact: 7, fight: f || ready });
      return calm('idle', 0, { t, fight: f || ready });
    },
  },
  // the spear (SC.16): every blow a thrust, posed by code (figure.js thrust); the bench holds a spear (wear)
  ...chainMoves('blade', WEAPON),
  ...spearMoves(),
  ...chainMoves('spear', WEAPONS.spear),
  ...gunMoves(),
  {
    id: 'roll', group: '主角出招', name: '翻滚（跑着滚）', dur: 2, phases: [[0.5, 0.5 + COMBAT.rollTime, 'roll']],
    at(t) {
      if (t < 0.5) return calm('run', 5.5, { t });
      if (t < 0.5 + COMBAT.rollTime) return calm('run', 7, { t, fight: { pose: 'roll', u: (t - 0.5) / COMBAT.rollTime } });
      return calm('run', 5.5, { t });
    },
  },
  { id: 'guard', group: '主角出招', name: '举刀格挡', dur: 2.4, at: (t) => calm('idle', 0, { t, fight: t > 0.3 && t < 1.9 ? { pose: 'guard', t } : ready }) },
  { id: 'guardwalk', group: '主角出招', name: '举着格挡走', dur: 2, loop: true, at: (t) => calm('walk', 1.6, { t, fight: { pose: 'guard', t } }) },
  {
    id: 'block', group: '主角出招', name: '挡住一刀', dur: 1.6, phases: [[0.5, 0.5 + COMBAT.blockTime, 'block']],
    at: (t) => calm('idle', 0, { t, fight: t >= 0.5 && t < 0.5 + COMBAT.blockTime ? { pose: 'block', u: (t - 0.5) / COMBAT.blockTime, dir: 0 } : { pose: 'guard', t } }),
  },
  // being hit
  ...[['hurtfront', '从前面挨一刀', 0], ['hurtleft', '从左边挨一刀', Math.PI / 2], ['hurtback', '从背后挨一刀', Math.PI], ['hurtright', '从右边挨一刀', -Math.PI / 2]].map(([id, name, dir]) => ({
    id, group: '受击', name, dur: 1.3, phases: [[0.3, 0.3 + COMBAT.hurtTime, 'hurt']],
    at: (t) => calm('idle', 0, { t, fight: t >= 0.3 && t < 0.3 + COMBAT.hurtTime ? { pose: 'hurt', u: (t - 0.3) / COMBAT.hurtTime, dir } : ready }),
  })),
  { id: 'stagger', group: '受击', name: '踉跄（被打断）', dur: 1.6, phases: [[0.2, 0.2 + COMBAT.staggerTime, 'stagger']], at: (t) => calm('idle', 0, { t, fight: t >= 0.2 && t < 0.2 + COMBAT.staggerTime ? { pose: 'stagger', u: (t - 0.2) / COMBAT.staggerTime, dir: 0 } : ready }) },
  { id: 'parried', group: '受击', name: '被弹开', dur: 1.7, phases: [[0.2, 0.2 + COMBAT.parriedTime, 'parried']], at: (t) => calm('idle', 0, { t, fight: t >= 0.2 && t < 0.2 + COMBAT.parriedTime ? { pose: 'parried', u: (t - 0.2) / COMBAT.parriedTime } : ready }) },
  { id: 'down', group: '受击', name: '倒下', dur: 2.6, at: (t) => calm('idle', 0, { t, fight: t >= 0.3 ? { pose: 'down', u: t - 0.3, dir: 0 } : ready }) },
  // the foes
  {
    id: 'brute', group: '敌人', name: '莽汉：重劈（长前摇）', dur: total(brute) + 1.2, phases: phasesOf(brute), look: 'brute',
    at: (t) => calm('idle', 0, { t, fight: blow(brute, t) || ready }),
  },
  {
    id: 'skirmisher', group: '敌人', name: '游击：两连击', dur: total(sk[0]) + total(sk[1]) + 1, phases: [...phasesOf(sk[0]), ...phasesOf(sk[1], total(sk[0]))], look: 'skirmisher',
    at: (t) => calm('idle', 0, { t, fight: blow(sk[0], t) || blow(sk[1], t - total(sk[0]), 1) || ready }),
  },
  {
    id: 'archer', group: '敌人', name: '射手：拉弓放箭', dur: FOES.archer.shot.windup + 1.4, look: 'archer', phases: [[0, FOES.archer.shot.windup, 'windup']],
    at: (t) => calm('idle', 0, { t, fight: t < FOES.archer.shot.windup ? { pose: 'draw', u: t / FOES.archer.shot.windup } : t < FOES.archer.shot.windup + 0.9 ? { pose: 'draw', u: 1, fired: true } : ready }),
  },
];

export const PHASE_NAMES = { windup: '前摇', active: '出手', recover: '收招', charge: '蓄力', roll: '翻滚', block: '挡住', hurt: '受击', stagger: '踉跄', parried: '被弹开', up: '上升', down: '下落', land: '落地', accel: '起跑', brake: '急停', aim: '瞄准', reload: '装弹' };
export const PHASE_COLORS = { windup: '#f0a33a', active: '#e0503f', recover: '#9aa4ae', charge: '#c77dd6', roll: '#4fa3d9', block: '#4fa3d9', hurt: '#e0503f', stagger: '#e8c23a', parried: '#e8c23a', up: '#6cc46a', down: '#4fa3d9', land: '#e0503f', accel: '#6cc46a', brake: '#e0503f', aim: '#c77dd6', reload: '#6a8fd9' };
