import { armed } from './chains.js';

// The hero's blade. Its moves lie on the map every weapon has (chains.js: four light blows, a finisher under each, and
// an opener for each thing the hero may have been doing). A light blow is struck where the hero stands and hardly pushes
// whoever it hits, so the next one reaches; a finisher steps in. Several are cut from the library's heavy combo: animFrom,
// animAt, animTo: where in the clip the blow starts (and is held, wound up), strikes and ends.
// cuts: when it hurts, by the blade itself: [{ at, span }], s from the end of the windup. With none, all of `active`. A blow
// may have several (多段): `share` of the damage each. The last one has the blow's force (footing, throw), or the one that
// says `force`; the others hold whoever is there (knock). round: it goes all the way about, from this bearing (deg; back: the
// other way about), and hurts each as it comes to them; far: its reach, of the blow's. Whoever an early cut would kill is kept for the last (doom), so
// that none of them goes through air. quake: the ground after the blade, out to its own reach. hot: what is different with the
// blade at its hottest (chains.js TURN). What a blow does in all is the same however many cuts it is in.
// track: [[s from the end of the windup, s in the clip, deg, m]]: the clip run by hand, the whole body spun so far besides and
// how far it is off the ground (it is only drawn there: after someone thrown up).
// armor: light blows do not break it off. lift: throws who reels up. cost: the wind it takes (COMBAT.heavyCost if not said).
const C4 = (from, at, to) => ({ anim: 'Sword_Heavy_Combo', animFrom: from, animAt: at, animTo: to });
// the spin: the clip goes round once; for each time round after it the body spins, the blade held out
const ROUND = .16;
const spins = (...shares) => shares.map((share, i) => ({ at: i * ROUND, span: ROUND, share, knock: 1, round: 100 }));
const spun = (n, after) => [[0, .385], [ROUND, .53], [n * ROUND, .55, (n - 1) * 360], [n * ROUND + after, .62, (n - 1) * 360]];
const BLADE = {
  a1: { name: '横斩', dmg: 2, knock: 1.8, poise: 1, windup: 0.18, active: 0.1, recover: 0.26, lunge: 0, swing: 'r2l', anim: 'Sword_Regular_A' },
  a2: { name: '反手斩', dmg: 2, knock: 1.8, poise: 1, windup: 0.17, active: 0.1, recover: 0.28, lunge: 0, swing: 'l2r', anim: 'Sword_Regular_B' },
  a3: { name: '拖刀', dmg: 2, knock: 1.8, poise: 1.5, windup: 0.18, active: 0.12, recover: 0.3, lunge: 0, swing: 'r2l', arc: 150, ...C4(1.6, 1.82, 2.2) },
  a4: { name: '转身劈', cuts: [{ at: .05, span: .07 }], dmg: 3, knock: 5, poise: 2, windup: 0.32, active: 0.12, recover: 0.42, lunge: 0, swing: 'spin', anim: 'Sword_Regular_C' },
  h1: { name: '重劈', cuts: [{ at: .07, span: .07 }], dmg: 5, knock: 7, poise: 5, windup: 0.14, active: 0.14, recover: 0.5, lunge: 0, swing: 'down', reach: 2.4, arc: 140, anim: 'Sword_Attack', animFrom: 0.23, animTo: 0.74 },
  h2: { name: '回旋斩', cost: 20, dmg: 4, knock: 8, poise: 4, windup: 0.14, active: 0.32, recover: 0.34, lunge: 1.5, swing: 'spin', reach: 3, arc: 360, ...C4(0.2, 0.435, 0.95),
    cuts: spins(.4, .6), track: spun(2, .34), hot: { active: .48, cuts: spins(.25, .25, .5), track: spun(3, .34) } },
  h3: { name: '上挑', cost: 20, dmg: 3, knock: 1, poise: 7, lift: 8, windup: 0.16, active: 0.34, recover: 0.32, lunge: 2.5, swing: 'l2r', reach: 2.7, arc: 100, ...C4(0.88, 1.14, 1.6),
    cuts: [{ at: .02, span: .07, share: .5, force: true }, { at: .23, span: .11, share: .5, knock: .6, arc: 360, far: 1.15, round: 100, back: true }],
    track: [[0, 1.09], [.1, 1.2], [.13, 1.26, 0, .2], [.19, 1.68, 0, .75], [.25, 1.78, 0, .95], [.34, 1.91, 0, .85], [.48, 2.02, 0, 0], [.66, 2.15]] },
  h4: { name: '裂地斩', cost: 30, armor: true, dmg: 7, knock: 9, poise: 8, windup: 0.3, active: 0.26, recover: 0.45, lunge: 5.5, swing: 'down', reach: 2.8, arc: 150, ...C4(2.22, 2.57, 3.3),
    cuts: [{ at: .06, span: .05, share: .7, force: true }, { at: .2, span: .06, share: .3, knock: 3, quake: true, reach: 3.7 }], track: [[0, 2.52], [.1, 2.64], [.26, 2.75], [.71, 3.3]],
    hot: { active: .4, cuts: [{ at: .06, span: .05, share: .6, force: true }, { at: .2, span: .06, share: .2, knock: 3, quake: true, reach: 3.7 }, { at: .34, span: .06, share: .2, knock: 4, quake: true, reach: 4.8 }],
      track: [[0, 2.52], [.1, 2.64], [.4, 2.8], [.8, 3.3]] } },
  // Running selects a stronger opener. Grounded blade swings plant through recovery.
  run: { name: '冲刺斩', cuts: [{ at: .03, span: .11 }], dmg: 3, knock: 3, poise: 2, windup: 0.14, active: 0.14, recover: 0.36, lunge: 0, swing: 'thrust', reach: 2.4, arc: 120, dash: true, anim: 'Sword_Dash' },
  roll: { name: '滚身刺', cuts: [{ at: .03, span: .11 }], dmg: 3, knock: 3, poise: 3, windup: 0.14, active: 0.14, recover: 0.32, lunge: 8, swing: 'thrust', reach: 2.6, arc: 80, anim: 'Sword_Dash' },
  guard: { name: '挡反', armor: true, dmg: 4, knock: 3, poise: 7, windup: 0.16, active: 0.13, recover: 0.36, lunge: 2.5, swing: 'r2l', reach: 2.4, arc: 170, ...C4(1.6, 1.82, 2.2) },
  // on a foe that reels (what it takes then is doubled: COMBAT.riposte), once each time it does
  open: { name: '处决', armor: true, dmg: 5, knock: 5, poise: 0, windup: 0.24, active: 0.12, recover: 0.42, lunge: 8, swing: 'thrust', form: 'thrust', reach: 2.6 },
  // in the air: straight down, onto a foe below as well
  air: { name: '跳劈', cuts: [{ at: .09, span: .09 }], dmg: 3, knock: 3, poise: 2.5, windup: 0.12, active: 0.18, recover: 0.3, lunge: 0, swing: 'down', reach: 2.0, arc: 140, air: true, anim: 'Sword_Attack', animFrom: 0.2, animTo: 0.74 },
};
const clip = (anim) => ({ anim, animFrom: undefined, animAt: undefined, animTo: undefined, cuts: undefined, track: undefined, hot: undefined });
const thrust = (m) => ({ swing: 'thrust', form: 'thrust', ...clip(undefined), arc: undefined, ...m }); // no clip: figure.js poses it
/** The same moves in another hand: from: a map of moves, more: { id: what is different }. */
const like = (from, more) => Object.fromEntries(Object.keys(from).map((id) => [id, { ...from[id], ...(more[id]?.anim ? clip(more[id].anim) : {}), ...more[id] }]));

export const WEAPON = armed({
  name: '刀', reach: 2.1, arc: 110, planted: true,
  moves: BLADE,
  // struck with the guard button (chains.js TURN): what differs from the finisher held for
  turns: { h1: { recover: 0.4 }, h2: { dmg: 4.5 }, h3: { dmg: 4 }, h4: { windup: 0.26, recover: 0.4 } },
  stopsArrows: false, // a blade's guard does not stop an arrow (a shield does: SHIELDS)
  // how it feels in the hand (SC.8): stop scales the pause when a blow lands; move changes the hero's
  // movement while it is held (modifiers.js applies it, the same changes as gear: 'x0.9', '+1', '=2')
  feel: { stop: 1 },
});

// the weapons the hero can hold (样板关 SP.10): the blade above, and gear that swaps it (items with fight.weapon).
// What an archer does with a foe at the elbow and the bow not raised: a knock with the hand that holds it.
const BASH = { dmg: 1.5, knock: 6, poise: 2, windup: 0.13, active: 0.09, recover: 0.26, lunge: 1.8, swing: 'thrust', anim: 'Punch_Cross' };

// A spear reaches further and thrusts along a line; a flintlock pistol shoots one ball, aimed, then reloads.
// The other hand (hands: a weapon with 2 leaves none free, and what must be aimed takes both): a shield, by name in
// a worn item's fight.shield. Held up it covers more than a blade does (arc), stops arrows too, and a blow stopped
// costs less wind (cost: of guardCost); the feet are quicker behind it (speed: m/s). With no hand for it, it
// hangs on the back and does nothing, and comes back by itself with a weapon of one hand.
export const SHIELDS = {
  wood: { name: '木盾', arc: 150, cost: 0.6, speed: 2.3 },
  iron: { name: '铁边盾', arc: 170, cost: 0.35, speed: 1.9 },
};
export const handsOf = (w) => (w?.aim ? 2 : w?.hands || 1);

export const WEAPONS = {
  blade: WEAPON,
  // light: quicker blows (a shorter windup and recovery), quick to turn, a short pause on a hit
  cutlass: armed({ ...WEAPON, name: '弯刀', feel: { stop: 0.85, move: { turnRun: 'x1.1' } },
    moves: Object.fromEntries(Object.entries(BLADE).map(([id, m]) => [id, /^[ag]/.test(id) && id !== 'air' ? { ...m, windup: +(m.windup * 0.85).toFixed(3), recover: +(m.recover * 0.9).toFixed(3) } : m])) }),
  // a spear (SC.16): every blow is a thrust (form 'thrust': two hands drive it along a line and draw it back; no
  // clip, figure.js poses it), hitting along that line out to the tip; the heavy one ends lifting the tip (挑);
  // in the air it stabs down
  spear: armed({
    name: '长矛', reach: 3.1, arc: 50, stopsArrows: false, hands: 2,
    feel: { stop: 1.15, move: { run: 'x0.95', turnRun: 'x0.85', turnStill: 'x0.85' } }, // long: slower to turn, it bites
    moves: like(BLADE, {
      a1: thrust({ name: '直刺', dmg: 2, knock: 2, poise: 1.5, windup: 0.2, active: 0.1, recover: 0.3, lunge: 2.2 }),
      a2: thrust({ name: '连刺', dmg: 2, knock: 2, poise: 1.5, windup: 0.2, active: 0.1, recover: 0.32, lunge: 2.2 }),
      a3: thrust({ name: '压低刺', dmg: 2, knock: 2, poise: 1.5, windup: 0.18, active: 0.1, recover: 0.32, lunge: 2.2, pitch: -12 }),
      a4: thrust({ name: '进步长刺', dmg: 3, knock: 6, poise: 3, windup: 0.3, active: 0.14, recover: 0.45, lunge: 3.4, reach: 3.4 }),
      h1: thrust({ name: '重挑', dmg: 6, knock: 7, poise: 9, lift: 9, windup: 0.16, active: 0.14, recover: 0.55, lunge: 5, reach: 3.6 }),
      h2: { name: '横扫千军', dmg: 3.5, knock: 9, reach: 3.3 },
      h3: { name: '挑矛', dmg: 4, lift: 9.5, reach: 3 },
      h4: { name: '劈矛', reach: 3.4, arc: 70 },
      run: thrust({ name: '冲刺刺', dmg: 4, knock: 4, poise: 3, windup: 0.14, active: 0.16, recover: 0.4, lunge: 0, reach: 3.3 }),
      roll: thrust({ name: '滚身突刺', dmg: 4, knock: 4, poise: 3, windup: 0.13, active: 0.16, recover: 0.36, lunge: 9, reach: 3.6 }),
      guard: thrust({ name: '挡反刺', dmg: 5, knock: 4, poise: 7, windup: 0.14, active: 0.12, recover: 0.4, lunge: 3, reach: 3.5 }),
      open: thrust({ name: '贯穿', dmg: 6, reach: 3.5 }),
      air: thrust({ name: '下刺', dmg: 3, knock: 3, poise: 2.5, windup: 0.12, active: 0.18, recover: 0.3, lunge: 0, pitch: -50, reach: 2.6, arc: 70 }),
    }),
    // a weapon with throw (SC.7): a held attack with no foe within the heavy blow's reach raises it, and let go it
    // flies: at the foe locked on, else at what the crosshair is on (or the nearest foe in front within range, or just
    // ahead, where there is no crosshair); with a foe near, it is the heavy blow; it leaves the hand
    // (the hand is bare after: combat.bare) and lies where it lands, to be picked up again (mods/things.js)
    throw: { dmg: 7, knock: 8, poise: 6, speed: 27, grav: 7, range: 14, far: 34 },
  }),
  // What must be aimed (aim): the other hand's button held raises it to the eye, the view over the shoulder and the
  // crosshair on, the feet slow (on the ground, crouched, or in the air, where time slows: timeScaleOf); attack,
  // pressed and let go, looses it. With draw it is a bow: the longer held (draw: seconds to the full), the
  // faster and harder the arrow, and it flies where it points (shot.free) and falls on the way, nothing worked out
  // for the player. A gun has no draw: it fires where the crosshair is, then reloads (a press meanwhile clicks).
  // Not raised, neither ever shoots: attack is a knock with whatever is in the hand (bash).
  pistol: {
    name: '燧发手枪', reach: 1.5, arc: 100, stopsArrows: false, reload: 1.67,
    aim: { speed: 2.2, range: 40 }, bash: BASH, // m/s on the feet while aiming; how far the crosshair's line reaches
    feel: { stop: 1.15 }, // a hit lands hard
    combo: [{ dmg: 0, knock: 0, poise: 0, windup: 0.04, active: 0.05, recover: 0.45, lunge: 0, swing: 'thrust', form: 'pistol',
      shot: { dmg: 6, knock: 5, poise: 4, speed: 60 } }],
  },
  bow: {
    name: '猎弓', reach: 1.5, arc: 100, stopsArrows: false, reload: .3, draw: .95, hands: 2,
    aim: { speed: 2.8, range: 60, lock: 46 }, bash: BASH, arts: { roll: { name: '滚身速射', quick: 2 } }, // quick: the string comes back so much faster
    combo: [{ dmg: 0, knock: 0, poise: 0, windup: .03, active: .05, recover: .24, lunge: 0, swing: 'thrust', form: 'bow',
      shot: { bolt: true, free: true, dmg: 5, knock: 4, poise: 2.5, speed: 48, grav: 18, stay: 7 } }],
  },
  crossbow: {
    name: '猎手弩', reach: 1.5, arc: 100, stopsArrows:false, reload:.74,
    aim: { speed:2.8, range:46, lock:46 }, bash: BASH,
    combo:[{ dmg:0, knock:0, poise:0, windup:.05, active:.05, recover:.23, lunge:0, swing:'thrust', form:'pistol',
      shot:{ bolt:true, lead:true, dmg:4, knock:4, poise:2, speed:37, grav:22 } }],
  },
  // A staff casts the element it is set to (field.js: infuse), at once and with no aiming: at the foe locked on, or the
  // one the view is on, or else where it looks (cast.arc: how far off the middle still counts). Held, it goes on casting.
  // It needs no scrolls, it draws on the wind instead (cost: stamina a cast), reaches less far than a bow, and its bolt
  // bursts (splash) on whoever stands close by.
  staff: {
    name: '法杖', reach: 1.5, arc: 100, stopsArrows: false, reload: .5, casts: true, cost: 15, hands: 2,
    cast: { speed: 4, range: 20, arc: 32 },
    arts: { finish: { name: '大法球', after: 3, within: 1.4, shot: { orb: true, lead: true, big: 1.9, dmg: 5, knock: 6, poise: 5, speed: 22, splash: { r: 3.4, dmg: 4 } } } }, // the cast after so many, each within so long of the last
    combo: [{ dmg: 0, knock: 0, poise: 0, windup: .09, active: .05, recover: .24, lunge: 0, swing: 'thrust', form: 'pistol',
      shot: { orb: true, lead: true, dmg: 3, knock: 3, poise: 2, speed: 27, splash: { r: 2.1, dmg: 1.5 } } }],
  },
  // nothing in the hand: fists. Where a level has weapons to wear, this is what the hero fights with until one is on
  // (world.js setBare): short, light, quick: a jab, a cross, a hook; held, a big hook
  fists: armed({
    name: '空手', bare: true, reach: 1.5, arc: 100, stopsArrows: false,
    feel: { stop: 0.8 },
    moves: like(BLADE, {
      a1: { name: '刺拳', dmg: 1, knock: 1.5, poise: 0.7, windup: 0.12, active: 0.08, recover: 0.2, lunge: 1.8, swing: 'thrust', anim: 'Punch_Jab' },
      a2: { name: '直拳', dmg: 1, knock: 1.5, poise: 0.7, windup: 0.15, active: 0.08, recover: 0.22, lunge: 1.8, swing: 'thrust', anim: 'Punch_Cross' },
      a3: { name: '刺拳', dmg: 1, knock: 1.5, poise: 0.7, windup: 0.12, active: 0.08, recover: 0.2, lunge: 1.8, swing: 'thrust', arc: 100, ...clip('Punch_Jab') },
      a4: { name: '摆拳', dmg: 1.5, knock: 4, poise: 1.5, windup: 0.22, active: 0.1, recover: 0.34, lunge: 2.4, swing: 'l2r', anim: 'Melee_Hook' },
      h1: { name: '重摆拳', dmg: 2.5, knock: 8, poise: 4, windup: 0.2, active: 0.12, recover: 0.45, lunge: 3.4, swing: 'l2r', reach: 1.7, arc: 90, ...clip('Melee_Hook') },
      h2: { name: '回旋扫', dmg: 2, reach: 1.9 },
      h3: { name: '上勾拳', dmg: 1.5, reach: 1.7 },
      h4: { name: '砸地拳', dmg: 3.5, reach: 1.9 },
      run: { name: '冲拳', dmg: 1.5, knock: 3, poise: 1.5, windup: 0.12, active: 0.12, recover: 0.32, reach: 1.7, arc: 100 },
      roll: { name: '滚身直拳', dmg: 2, knock: 3, poise: 2, windup: 0.16, active: 0.1, recover: 0.26, lunge: 7, reach: 1.8, arc: 90, anim: 'Punch_Cross' },
      guard: { name: '格挡反拳', dmg: 2.5, knock: 3, poise: 6, windup: 0.2, active: 0.1, recover: 0.3, lunge: 3, swing: 'l2r', reach: 1.8, arc: 110, ...clip('Melee_Hook') },
      open: { name: '重拳', dmg: 3, windup: 0.2, active: 0.12, recover: 0.4, reach: 1.9, arc: 90, form: undefined, ...clip('Punch_Cross') },
      air: { name: '下砸', dmg: 1.5, knock: 3, poise: 1.5, windup: 0.1, active: 0.16, recover: 0.28, reach: 1.5 },
    }),
  }),
};
