// The moves of the move bench (动作台): each one a short timeline of the same
// state the game gives the figure (the controller's anim and combat's
// anim.fight), so what the bench shows is what the game plays. The blows use
// the game's own numbers (combat.js), with the phases marked for the scrubber.
// The last group is the library's clips as they were recorded.
import { WEAPON, WEAPONS, FOES, COMBAT, deepOf } from './combat.js';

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
  return { pose: spec.heavyBlow ? 'heavy' : 'swing', swing: spec.swing, form: spec.form, pitch: spec.pitch, ...(spec.form === 'thrust' && !spec.air ? { deep: deepOf(spec) } : {}), lift: !!spec.lift, phase, u, step, air: !!spec.air, dash: !!spec.dash, drawing, anim: spec.anim, animFrom: spec.animFrom, animAt: spec.animAt, animTo: spec.animTo, track: spec.track, w: [W, A, R], ...extra };
}
const phasesOf = (spec, t0 = 0) => [
  [t0, t0 + spec.windup, 'windup'], [t0 + spec.windup, t0 + spec.windup + spec.active, 'active'],
  [t0 + spec.windup + spec.active, t0 + spec.windup + spec.active + spec.recover, 'recover'],
];
const total = (s) => s.windup + s.active + s.recover;
const ready = { pose: 'ready' };

const brute = FOES.brute.attacks[0]; const sk = FOES.skirmisher.attacks;

/** Blows one after another, each a little into the last one's recovery: [{ spec, charge? }] (charge: seconds wound up before it). */
function string(list, lead = 0) {
  let at = lead; const parts = [];
  list.forEach(({ spec, charge = 0 }, i) => {
    if (charge) { parts.push({ t: at, end: at + charge, charge: spec }); at += charge; }
    parts.push({ t: at, end: i === list.length - 1 ? at + total(spec) : at + spec.windup + spec.active + 0.06, spec }); at = parts.at(-1).end;
  });
  return parts;
}
const chargeAt = (s, t) => ({ pose: 'charge', form: s.form, anim: s.anim, animFrom: s.animFrom, k: Math.max(0, (t + COMBAT.chargeAfter - COMBAT.chargeMin) / (COMBAT.chargeMax - COMBAT.chargeMin)) });

/** Every move of a weapon's map (chains.js) by itself, its string of light blows, and each finisher as it is played. */
function mapMoves(wear, W) {
  const own = wear === 'blade'; const group = own ? '主角出招' : W.name; const as = own ? {} : { wear };
  const blowAt = (s, t) => blow(s, t, s.step, { planted: !!W.planted && !s.lunge && !s.air });
  const play = (id, name, list, before = null, lead = 0) => {
    const parts = string(list, lead); const end = parts.at(-1).end;
    return {
      id: own ? id : `${wear}-${id}`, group, ...as, name, dur: end + 1.3, spec: list.length === 1 ? list[0].spec : undefined,
      phases: parts.flatMap((p) => (p.charge ? [[p.t, p.end, 'charge']] : phasesOf(p.spec, p.t).filter(([from]) => from < p.end).map(([from, to, what]) => [from, Math.min(to, p.end), what]))),
      at(t) {
        if (t < lead) return before(t);
        const p = parts.find((q) => t < q.end);
        return calm('idle', 0, { t, fight: (p && (p.charge ? chargeAt(p.charge, t - p.t) : blowAt(p.spec, t - p.t))) || ready });
      },
    };
  };
  const m = W.moves; const lights = W.combo; const one = (s) => [{ spec: s }];
  const air = m.air;
  return [
    play('combo', '连点：' + lights.map((s) => s.name).join('、'), lights.map((spec) => ({ spec }))),
    ...lights.map((s, i) => play(`combo${i + 1}`, `点第 ${i + 1} 下：${s.name}`, one(s))),
    ...lights.map((s, i) => play(i ? `hold${i + 1}` : 'heavy', `${i ? `点 ${i} 下再按住` : '按住'}：${m['h' + (s.step + 1)].name}`, [...lights.slice(0, i + 1).map((spec) => ({ spec })), { spec: m['h' + (s.step + 1)], charge: i ? 0.3 : 0.9 }])),
    play('dash', `跑着点：${m.run.name}`, one(m.run), (t) => calm('run', 6, { t }), 0.6),
    play('rolled', `翻滚后点：${m.roll.name}`, one(m.roll), (t) => calm('run', 8, { t, fight: { pose: 'roll', u: t / COMBAT.rollTime } }), COMBAT.rollTime),
    play('blocked', `挡住后点：${m.guard.name}`, one(m.guard), (t) => calm('idle', 0, { t, fight: t < 0.3 ? { pose: 'guard', t } : { pose: 'block', u: (t - 0.3) / COMBAT.blockTime } }), 0.3 + COMBAT.blockTime),
    play('open', `对方踉跄时点：${m.open.name}`, one(m.open)),
    {
      id: own ? 'air' : `${wear}-air`, group, ...as, name: `空中点：${air.name}`, dur: 2, phases: phasesOf(air, 0.2), spec: air,
      at(t) {
        const f = blow(air, t - 0.2);
        if (t < 0.3) return calm('jump', 0, { t, jumpT: t, fight: f || ready });
        if (t < 0.75) return calm('fall', 0, { t, below: 1.5 * (0.75 - t) / 0.45, fight: f || ready });
        if (t < 0.95) return calm('land', 0, { t, impact: 7, fight: f || ready });
        return calm('idle', 0, { t, fight: f || ready });
      },
    },
  ];
}
const drawn = { ...WEAPON.combo[0], windup: WEAPON.combo[0].windup + COMBAT.drawTime, draw: true };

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
  // the hero's blows (chains.js: the map every weapon has)
  ...mapMoves('blade', WEAPON),
  {
    id: 'draw', group: '主角出招', name: '拔刀就砍', dur: total(drawn) + 1.3, phases: phasesOf(drawn), spec: drawn,
    at(t) { return calm('idle', 0, { t, armed: t > drawn.windup * 0.5, fight: blow(drawn, t, 0, { planted: true }) || ready }); },
  },
  ...mapMoves('spear', WEAPONS.spear),
  ...mapMoves('fists', WEAPONS.fists),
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
