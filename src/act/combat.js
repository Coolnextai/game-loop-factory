// Whitebox combat: the hero and the foes are fighters on one set of rules.
// Every fighter is a character from controller.js (so slopes, steps, gravity
// and walls are the same for all of them) with an act on top: a swing
// (windup -> active -> recover), a charge, a roll, a flinch, a stagger, a
// parried stun, down. While an act runs it drives the body through the
// controller's hooks (drive / face / speedCap); with no act the body moves as
// the input or the brain says.
//
// The hero: a light combo of three, hold to charge a heavy blow, a running
// slash (attack at a run: it carries the speed), a jump attack, a roll with
// invulnerable frames that carries the speed it starts with, a guard whose
// first moments parry, lock-on (flick left or right to the next foe), and
// soft aim (a swing turns toward the nearest foe in front). The blade is
// sheathed out of a fight: an attack draws it and strikes in one, the guard
// draws it, and a few calm seconds (or climbing, hanging, swimming) put it
// away. A blade does not stop arrows: they are dodged. Blows do not pass
// through walls, and a lunge stops at a ledge. Stamina pays for rolls, heavy
// blows and blocked hits; sprinting is free. The foes: a training
// dummy, a brute (slow, hard to interrupt), a boss (a bigger brute that rages at half health), a skirmisher (quick, circles,
// two-hit combo, backs off), an archer (keeps its distance, shoots). At most
// two foes swing at the hero at once. A hit stops both fighters for a few
// hundredths of a second (hit-stop).
//
// No rendering here, no randomness but a seeded one: the same inputs give the
// same fight, in Node and in the browser.
//
// step(input, dt): input = the controller's intent (move, jump, ...) and
//   attack (held), attackPressed, guard (held), rollPressed, lockPressed, camYaw, view ('first': face camYaw),
//   lockSwitch (-1 / 1: a flick to the foe on the left / right of the screen)
import { createCharacter } from './controller.js';
import { DEG } from './level.js';
import { armed, chainsOf, moveOf, finisherOf, nextOf, TURN, turning, turnOf } from './chains.js';
import { senseOf, bodyLoud, landLoud, strength, lineFor } from './sense.js';
import { surfaceAt } from './props.js';
import { colliderOf, bodiesOf } from './bodies.js';
import { propsOfFoe, activeActor } from './react.js';
import { createBehave, BEHAVE, BEHAVES, doingOf, localBehaviour } from './behave.js';
import { advance, contact, shotVelocity } from './ballistics.js';
import { navs } from './nav.js';

// what a fighter is (react.js properties): its shield, its wings are read here, not off its kind's own fields, so a
// kind given a property (props: ['shield']) has it in the fight too; by kind (a boss's last phase is a kind of its own)
const PROPS_OF = new WeakMap();
const hasProp = (f, p) => { let s = PROPS_OF.get(f.def); if (!s) { s = propsOfFoe({ def: f.def }); PROPS_OF.set(f.def, s); } return s.has(p); };
// Behaviour describes movement. It never changes who a blade or arrow can hurt.
const friendly = (a, b) => (a.side === 'foe') === (b.side === 'foe');

// The part it is in a game (parts.js, SU.18): the fight. Off, the game has no foes to fight (a creature to catch
// is not one: mods/catch.js); the hero still swings.
export const PART = {
  id: 'fight', name: '战斗', group: 'fight', pick: 'switch', stage: 'watch', components: ['foe', 'place', 'harder'],
  about: '连招、重击、翻滚、格挡；有哪些敌人、站在哪、挨打怎么反应',
  off: (spec) => ({ ...spec, pieces: (spec.pieces || []).filter((p) => !(p.kind === 'foe' && !p.catch)) }),
};

export const COMBAT = {
  hp: 10, stamina: 100, regen: 45, rest: 0.6, // stamina back per second, after rest s without spending
  // a roll starts at rollSpeed, or rollBoost faster than the speed carried into it (along the
  // roll) if that is more, and eases to the carried speed (at least 0.35 of rollSpeed) by its
  // end: out of a run it comes out running
  rollCost: 20, rollTime: 0.42, rollSpeed: 8, rollBoost: 2.5, rollIFrom: 0.02, rollITo: 0.3,
  dashAt: 4.2, // faster than this on the ground, the first blow is the running slash
  drawTime: 0.06, sheatheAfter: 3, // the blade: drawing adds this to the first blow; put away after this calm
  heavyCost: 25, chargeAfter: 0.2, chargeMin: 0.35, chargeMax: 1.1, chargeSpeed: 1.2, hurlTime: 0.42,
  // guard: raised within parryWindow s of a blow parries it (only if it was down guardRest s first);
  // otherwise a blocked blow costs guardCost stamina per point of damage; empty, the guard breaks
  parryWindow: 0.18, guardRest: 0.25, guardSpeed: 1.6, guardArc: 120, guardCost: 9,
  shieldArc: 150, shieldDown: 3.5, // a foe's shield: how wide it covers (deg), how long a heavy blow knocks it aside (s)
  hurtTime: 0.32, staggerTime: 0.85, parriedTime: 1.1, breakTime: 1.0, blockTime: 0.18,
  knockTime: 0.35, // a knock-back dies away over this long
  hitstop: 0.06, heavyHitstop: 0.11, parryHitstop: 0.14,
  buffer: 0.25, // a press this early still counts
  airSkid: 0.3, // s a jump attack that lands slides to a stop over (the speed it flew at)
  homeRecovery: 12, // seconds without damage before a returning foe can heal at home
  softAim: 4.5, softArc: 75, lockRange: 16, lockKeep: 22,
  thrustWidth: 0.45, // a thrust hits this far either side of its line (plus the body hit)
  aimRaise: 0.22, // seconds for a gun to come up to the eye (SR.2): a shot waits for it
  // the string (chains.js): kept this long standing about, this long whatever the hero does meanwhile (rolls, jumps, a guard up);
  linkFor: 1, stringFor: 2.5, lateLink: 0.5, chainFor: 0.35, counterFor: 0.6, // how far into a finisher's recovery the next blow comes; how long after a roll and after a block their openers come out
  slack: 0.16, // a bow let go with less of a pull than this is only let down (0..1 of its draw)
  strikeTurn: 22, stickArc: 50, // rad/s a blow still turns before it is struck; how far off the stick's line (deg) a foe is still the one meant
  closeUp: 4.5, // m/s: a planted weapon's blow steps up to a foe just out of reach on its line (never without one)
  juggle: 3.2, // m/s up again for one in the air, a cut of the blow that threw it
  riposte: 2, // damage times this on a foe that is parried or staggered
  farOut: 32, // m: a pack out in the field (mods/wilds.js) nobody is this near to stands still, unthought and unstepped
  respawn: 2.6, foeVanish: 2.5, dummyUp: 1.5, // a felled foe stays gone until the level is reset (R)
  foeWindup: 1, // the foes' windups (their warning) times this: below 1 they are quicker to read
  // on guard (样板关 SP.7/SP.8, a foe with watch: at night by default): it sees in a cone, farther in
  // the light (lamps) than in the dark and less of a crouching hero; what it half sees or hears makes it
  // suspicious (it stops, looks, goes to look) before it is sure; sure, it shouts, and alarmAfter s on
  // the alarm goes up: every guard is after the hero. From behind, unaware, a blow takes it down at once
  cone: 55, dark: 0.35, crouchSeen: 0.55, nearSeen: 2.2, susUp: 1.1, susDown: 0.22, suspect: 0.35,
  alarmAfter: 2.2, behind: 105, calmAfter: 4,
  yankSpeed: 15, yankMax: 0.9, yankDaze: 0.7, // the hook's pull on a foe (SP.11): how fast, for how long at most, dazed after
  // the storm (样板关 SP.17): in the rain the foes see this much less, except while lightning lights everything
  stormSeen: 0.7, flashTime: 0.6,
  // (what a guard hears, and its mind when unsure, are sense.js's)
  // the hero's powers (mods/powers.js): the lightning strike's reach and blow
  thunderR: 9, thunder: { dmg: 6, knock: 7, poise: 8 },
};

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
// Aiming in the air slows time (SR.2, a rule over every aim: the hook's, a gun's, a bow's later): for as long
// as it is held, no limit (the user 12-14). The page's clock runs at this scale.
export const AIR_AIM_SLOW = 0.3;
const GROUNDED = new Set(['ground', 'swim', 'hang', 'climb', 'mantle']);
// Any choosing on the weapon wheel (SR.4, docs/26 §3: the exemplar slows time, it does not stop it) slows time
// as much; the two do not stack (the slower of the rules wins)
export const WHEEL_SLOW = 0.3;
export const timeScaleOf = ({ aiming, mode, wheel = false }) => Math.min(aiming && !GROUNDED.has(mode) ? AIR_AIM_SLOW : 1, wheel ? WHEEL_SLOW : 1);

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

export const FOES = {
  dummy: { name: '木桩', hp: 20, poise: 3, speed: 0, scale: 1, rooted: true, notice: 0 },
  brute: {
    name: '莽汉', hp: 14, poise: 8, speed: 2.6, scale: 1.25, notice: 13, armor: true, cooldown: [1.2, 2.2],
    attacks: [{ dmg: 3, knock: 8, poise: 4, windup: 0.8, active: 0.14, recover: 0.85, lunge: 2.4, reach: 2.6, arc: 120, swing: 'down', anim: 'Sword_Attack' }],
  },
  skirmisher: {
    name: '游击', hp: 6, poise: 1.5, speed: 4.6, scale: 0.95, notice: 15, cooldown: [0.8, 1.6], retreat: 0.7,
    attacks: [
      { dmg: 1, knock: 3, poise: 1, windup: 0.38, active: 0.1, recover: 0.3, lunge: 3.2, reach: 1.9, arc: 100, swing: 'r2l', anim: 'Sword_Regular_A' },
      { dmg: 1, knock: 4, poise: 1, windup: 0.22, active: 0.1, recover: 0.55, lunge: 3.2, reach: 1.9, arc: 100, swing: 'l2r', anim: 'Sword_Regular_B' },
    ],
  },
  // the watchdog (样板关 SP.7): small, quick, weak; it hears and smells more than a man (a crouching hero
  // close by too), and once sure it barks: the alarm is up at once, not after a shout (bark)
  dog: {
    name: '看门狗', body: 'dog', hp: 3, poise: 0.5, speed: 6.2, notice: 14, cooldown: [0.5, 1.1], bark: true, hear: 1.6, smell: 3.5,
    attacks: [{ dmg: 1, knock: 2, poise: 1, windup: 0.22, active: 0.1, recover: 0.4, lunge: 3.6, reach: 1.3, arc: 90, swing: 'r2l', anim: 'Sword_Regular_A' }],
  },
  // the boss: a bigger, tougher brute; at half its health it rages: quicker on its feet, a quick
  // sweep into the downswing, shorter rests (a foe's `rage` is laid over it once, then off when it heals)
  boss: {
    name: '首领', hp: 40, poise: 14, speed: 2.4, scale: 1.55, notice: 16, armor: true, cooldown: [1.5, 2.5], boss: true,
    attacks: [{ dmg: 3, knock: 9, poise: 5, windup: 0.9, active: 0.16, recover: 0.8, lunge: 2.8, reach: 3.2, arc: 140, swing: 'down', anim: 'Sword_Attack' }],
    rage: {
      at: 0.5, text: '首领发怒了：更快，连着砍', speed: 3.6, cooldown: [0.7, 1.3],
      attacks: [
        { dmg: 2, knock: 6, poise: 3, windup: 0.55, active: 0.14, recover: 0.3, lunge: 3.2, reach: 3.0, arc: 150, swing: 'r2l', anim: 'Sword_Regular_A' },
        { dmg: 3, knock: 9, poise: 5, windup: 0.45, active: 0.16, recover: 0.9, lunge: 2.8, reach: 3.2, arc: 140, swing: 'down', anim: 'Sword_Attack' },
      ],
    },
  },
  // the dock foreman (样板关 SP.11, the first night's boss): three phases. At two thirds of its health it
  // whistles up its men (foes put with wake: 'foreman-call'), at a third it sweeps its iron hook round wide
  foreman: {
    name: '码头监工', hp: 48, poise: 12, speed: 2.5, scale: 1.5, notice: 16, armor: true, cooldown: [1.4, 2.3], boss: true,
    attacks: [{ dmg: 3, knock: 9, poise: 5, windup: 0.85, active: 0.16, recover: 0.8, lunge: 2.6, reach: 3.1, arc: 130, swing: 'down', anim: 'Sword_Attack' }],
    phases: [
      { at: 0.66, text: '码头监工吹哨：打手从货堆后面冲出来了', wake: 'foreman-call', speed: 2.9, cooldown: [1.1, 1.9] },
      {
        at: 0.33, text: '码头监工急了：铁钩横着扫，往后滚开', speed: 3.3, cooldown: [0.8, 1.4],
        attacks: [
          { dmg: 3, knock: 10, poise: 5, windup: 0.6, active: 0.2, recover: 0.5, lunge: 1.5, reach: 3.8, arc: 220, swing: 'r2l', anim: 'Sword_Regular_A' },
          { dmg: 3, knock: 9, poise: 5, windup: 0.45, active: 0.16, recover: 0.9, lunge: 2.8, reach: 3.1, arc: 130, swing: 'down', anim: 'Sword_Attack' },
        ],
      },
    ],
  },
  archer: {
    name: '射手', hp: 4, poise: 1, speed: 3.6, scale: 0.95, notice: 22, keep: 9, cooldown: [1.4, 2.4],
    shot: { dmg: 1, knock: 3, poise: 1, windup: 0.85, recover: 0.9, speed: 24, grav: 18, bolt: true },
  },
  // the fort's men (样板关 SP.16, act 2). The musketeer: a long aim, then one heavy ball, then a long reload
  // (the time to close in); it hits hard and far but is soft up close
  musketeer: {
    name: '火枪手', hp: 5, poise: 1.5, speed: 3.2, scale: 1, notice: 24, keep: 12, cooldown: [2.6, 3.6],
    // its body: the hero's pistol clips (SR.2: up and aimed, the shot, the reload through the recovery)
    shot: { dmg: 3, knock: 6, poise: 3, windup: 1.25, recover: 1.4, speed: 40, form: 'pistol' },
  },
  // the shield bearer: its shield stops every blow and ball from the front (shield, combat land());
  // a heavy blow, the spear's lift, the hook's yank or a blade from behind gets past it
  shield: {
    name: '盾兵', hp: 10, poise: 6, speed: 2.4, scale: 1.1, notice: 14, cooldown: [1.3, 2.2], shield: true,
    attacks: [{ dmg: 2, knock: 7, poise: 3, windup: 0.6, active: 0.14, recover: 0.7, lunge: 1.8, reach: 2.2, arc: 110, swing: 'r2l', anim: 'Sword_Regular_A' }],
  },
  // the elite captain: a quick two-cut fencer in armour, the fort's sergeant
  captain: {
    name: '精英队长', hp: 22, poise: 9, speed: 3.4, scale: 1.2, notice: 18, armor: true, cooldown: [0.9, 1.6], elite: true,
    attacks: [
      { dmg: 2, knock: 5, poise: 3, windup: 0.42, active: 0.12, recover: 0.25, lunge: 3.0, reach: 2.2, arc: 120, swing: 'r2l', anim: 'Sword_Regular_A' },
      { dmg: 3, knock: 8, poise: 4, windup: 0.5, active: 0.14, recover: 0.8, lunge: 2.6, reach: 2.4, arc: 120, swing: 'down', anim: 'Sword_Attack' },
    ],
  },
  // the fort commander (act 2's boss): sabre and pistol. At two thirds it calls the guard (wake:
  // 'commander-call'); at a third it raises its shield and only a heavy blow or the hook opens it
  commander: {
    name: '要塞司令', hp: 70, poise: 14, speed: 2.7, scale: 1.5, notice: 18, armor: true, cooldown: [1.2, 2.0], boss: true,
    attacks: [
      { dmg: 3, knock: 8, poise: 5, windup: 0.7, active: 0.16, recover: 0.6, lunge: 2.8, reach: 3.0, arc: 130, swing: 'down', anim: 'Sword_Attack' },
      { dmg: 2, knock: 5, poise: 3, windup: 0.45, active: 0.14, recover: 0.5, lunge: 3.0, reach: 2.8, arc: 140, swing: 'r2l', anim: 'Sword_Regular_A' },
    ],
    phases: [
      { at: 0.66, text: '要塞司令拉响铜铃：卫兵从两边的门里冲出来', wake: 'commander-call', speed: 3.0, cooldown: [1.0, 1.7] },
      {
        at: 0.33, text: '要塞司令举起铁盾：正面打不动，用重击、长枪挑或钩索', shield: true, speed: 3.2, cooldown: [0.8, 1.4],
        attacks: [
          { dmg: 3, knock: 10, poise: 5, windup: 0.55, active: 0.2, recover: 0.5, lunge: 3.4, reach: 3.4, arc: 200, swing: 'r2l', anim: 'Sword_Regular_A' },
          { dmg: 4, knock: 10, poise: 6, windup: 0.6, active: 0.16, recover: 0.9, lunge: 2.6, reach: 3.1, arc: 130, swing: 'down', anim: 'Sword_Attack' },
        ],
      },
    ],
  },
};

// act 3 (样板关 SP.17). The boarder: a quick deckhand that goes round to the hero's back while a mate holds
// its front (flank); the captain's bodyguard: an armoured fencer that does the same
FOES.boarder = {
  name: '登船水手', hp: 7, poise: 2, speed: 4.4, scale: 1, notice: 15, cooldown: [0.9, 1.6], retreat: 0.5, flank: true,
  attacks: FOES.skirmisher.attacks,
};
FOES.bodyguard = {
  name: '船长亲卫', hp: 16, poise: 7, speed: 3.6, scale: 1.15, notice: 18, armor: true, cooldown: [1.1, 1.8], flank: true,
  attacks: FOES.captain.attacks,
};
// the sea monster: a tentacle risen from the lagoon. It does not move (fixed: no knock-back, no hook) but
// reaches far: a wide sweep and a slam straight down
FOES.kraken = {
  name: '海怪', hp: 36, poise: 20, speed: 0, scale: 1.6, notice: 9, fixed: true, cooldown: [1.6, 2.6],
  attacks: [
    { dmg: 3, knock: 10, poise: 5, windup: 0.9, active: 0.2, recover: 0.7, lunge: 0, reach: 4.6, arc: 170, swing: 'r2l', anim: 'Sword_Regular_A' },
    { dmg: 4, knock: 8, poise: 6, windup: 0.7, active: 0.16, recover: 1.0, lunge: 0, reach: 5.2, arc: 40, swing: 'down', anim: 'Sword_Attack' },
  ],
};
// the black-sail captain (act 3's boss), on his flagship's deck in the storm. Three phases: the cutlass; at two
// thirds he blows a conch (his bodyguards come up from below) and draws a pistol; at a third the storm answers
// him: lightning strikes where the hero stands (a ring on the deck first: run), and more of his men come up
FOES.blacksail = {
  name: '黑帆船长', hp: 90, poise: 16, speed: 2.9, scale: 1.55, notice: 20, armor: true, cooldown: [1.1, 1.8], boss: true,
  attacks: [
    { dmg: 3, knock: 7, poise: 4, windup: 0.55, active: 0.14, recover: 0.3, lunge: 3.0, reach: 2.9, arc: 140, swing: 'r2l', anim: 'Sword_Regular_A' },
    { dmg: 4, knock: 9, poise: 5, windup: 0.5, active: 0.16, recover: 0.8, lunge: 2.8, reach: 3.0, arc: 130, swing: 'down', anim: 'Sword_Attack' },
  ],
  phases: [
    { at: 0.66, text: '黑帆船长吹响海螺：亲卫从船舱里冲上来；他拔出了手枪', wake: 'blacksail-call-1', speed: 3.1, cooldown: [1.0, 1.6], keep: 7,
      shot: { dmg: 3, knock: 6, poise: 3, windup: 0.9, recover: 0.8, speed: 40 } },
    { at: 0.33, text: '黑帆船长举刀引雷：甲板上亮起光圈就快跑开', wake: 'blacksail-call-2', speed: 3.3, cooldown: [0.8, 1.4], keep: 7,
      shot: { dmg: 3, knock: 6, poise: 3, windup: 0.8, recover: 0.8, speed: 40 },
      bolt: { every: [3.2, 4.6], r: 2.4, delay: 1.1, dmg: 4, knock: 6, poise: 5 } },
  ],
};

// The kinds made for the sample level's bosses and its sea (SP.11, SP.17): they live in the base, but they are
// the pirate island's, not every game's. A game sees them (describe, remake.js) only when its levels use them;
// the rest are the parts every game makes its own kinds from (SC.10).
export const SAMPLE_FOES = new Set(['foreman', 'commander', 'boarder', 'bodyguard', 'kraken', 'blacksail']);

// What of a kind of foe a game can set (the studio, SU.12; config.js reads it): the base's FOES are the
// defaults, a game keeps only what it changed (camp.foeKinds[id] = { base, ...what differs }, foeKind below).
const blowOf = (x, b) => (x && b && b.dmg ? x.dmg / b.dmg : null);
export const CONFIG = {
  id: 'foe', name: '敌人种类', base: 'foes', defaults: FOES,
  about: '每种敌人有多硬、多快、多远看得见你、打人多疼。底座给每种敌人一套数，这一局改了哪项就记哪项，别的游戏不受影响。',
  store: { kinds: 'foeKinds', piece: 'foe', perLevel: true, skip: ['dummy'] },
  note: (e, ctx) => [e.now.critter ? '能捉' : '', !FOES[e.id] ? `从${FOES[e.obj.base]?.name || e.obj.base}改来` : '', e.now.boss ? '头目' : ''].filter(Boolean).join('，'),
  fields: [
    { k: 'name', name: '名字', type: 'text', max: 12, people: true },
    { k: 'hp', name: '血', type: 'number', min: 1, max: 400, step: 1, int: true, people: true, about: '打倒它要打掉的血；主角的刀一下 2～3 点' },
    { k: 'speed', name: '速度', type: 'number', min: 0, max: 9, step: 0.2, unit: ' 米/秒', people: true, about: '走动、追人的速度；主角走 2.2、跑 5.5、冲刺 8 米/秒' },
    { k: 'notice', name: '看得见', type: 'number', min: 2, max: 40, step: 1, unit: ' 米', about: '离主角多远开始发现他；越大越难绕开或偷袭', if: (e) => !e.now.rooted },
    {
      k: 'dmg', name: '伤害倍数', type: 'number', min: 0.1, max: 4, step: 0.1, unit: '×', people: true, about: '它每次出手的伤害乘这个数（近战和射击一起）', if: (e) => !!(e.base.attacks || e.base.shot),
      get: (e) => blowOf(e.now.attacks?.[0], e.base.attacks?.[0]) ?? blowOf(e.now.shot, e.base.shot) ?? 1,
      set: (e, v) => {
        const k = e.write(); const b = e.base;
        if (b.attacks) k.attacks = b.attacks.map((a) => ({ ...a, dmg: +(a.dmg * v).toFixed(2) }));
        if (b.shot) k.shot = { ...b.shot, dmg: +(b.shot.dmg * v).toFixed(2) };
      },
    },
    { k: 'scale', name: '个子', type: 'number', min: 0.3, max: 2.5, step: 0.05, unit: '×', about: '看起来多大（倍数）', get: (e) => e.now.scale ?? 1 },
    { k: 'behave', name: '行为', type: 'choice', options: Object.entries(BEHAVES).map(([id, b]) => ({ id, name: b.name })), about: '它平时做什么、发现主角以后做什么（behave.js）；空着是原来的：能捉的会跑，守夜的守着，别的站着等你来打', if: (e) => !e.now.rooted, get: (e) => (typeof e.now.behave === 'string' ? e.now.behave : '') },
    { k: 'flee', name: '离多远就跑', type: 'number', min: 2, max: 20, step: 1, unit: ' 米', about: '能捉的小动物：主角走到多近它就逃', if: (e) => !!e.now.critter },
    { k: 'dazed', name: '晕多久', type: 'number', min: 1, max: 20, step: 1, unit: ' 秒', about: '能捉的小动物被打晕后多久醒，按 F 捉要赶在这之前', if: (e) => !!e.now.critter },
    { k: 'color', name: '颜色', type: 'color', about: '身上的颜色，空着是底座的', get: (e) => e.obj.look?.color || '', set: (e, v) => { const k = e.write(); k.look = { ...(k.look || {}), color: v }; } },
  ],
};

/**
 * A foe kind by name: a level's own kinds first (level.foeKinds: { name: { base: a kind here, ...what
 * differs } }, so a one-sentence edit can make a new foe from old parts), then the built-in ones.
 */
export function foeKind(type, level = {}) {
  const k = level.foeKinds?.[type];
  if (!k) return FOES[type] || null;
  const base = FOES[k.base] || null;
  if (!base) return null;
  const { base: _b, look: _l, ...over } = k;
  return { ...base, ...over };
}

const hyp = (x, z) => Math.hypot(x, z);
const yawTo = (from, to) => Math.atan2(to[0] - from[0], to[2] - from[2]);
const angleTo = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// a small seeded generator (mulberry32): the fights repeat exactly
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** How deep the legs go under a thrust (figure.js lungeLegs): the further it steps, the deeper. */
export const deepOf = (s) => (s.dash ? 0.9 : Math.min(1, Math.max(0.45, (s.lunge || 0) / 5)));

/** Which part of a swing it is in: 'windup', 'active' or 'recover', and how far through it (0..1). */
export function swingPhase(a) {
  const s = a.spec;
  if (a.t < s.windup) return { phase: 'windup', u: a.t / s.windup };
  if (a.t < s.windup + s.active) return { phase: 'active', u: (a.t - s.windup) / s.active };
  return { phase: 'recover', u: Math.min(1, (a.t - s.windup - s.active) / s.recover) };
}

/** What a swing strikes with at this moment (null: nothing): a blow of several cuts, each in its own time. */
export function cutOf(a) {
  const s = a.spec, t = a.t - s.windup;
  if (!s.cuts) return swingPhase(a).phase === 'active' ? s : null;
  const i = s.cuts.findIndex((c) => t >= c.at && t < c.at + c.span); if (i < 0) return null;
  const c = s.cuts[i], one = s.cuts.length < 2, force = one || c.force || !s.cuts.some((x) => x.force) && i === s.cuts.length - 1;
  const rest = s.cuts.slice(i + 1).reduce((n, x) => n + (x.share ?? 1), 0), share = c.share ?? 1; // part: this cut's of all still to come
  return { ...s, dmg: s.dmg * share, part: share / (share + rest), arc: c.arc ?? s.arc, back: c.back, ...(force ? {} : { knock: c.knock ?? 1, poise: 0, lift: 0, light: true }), cut: i, reach: c.reach ?? (c.far && s.reach ? s.reach * c.far : s.reach), quake: c.quake, round: c.round, u: (t - c.at) / c.span };
}
/** Has a blade going round (from a bearing off the facing, deg; u: how far through) come to someone at `rel` rad off it, so wide (rad)? */
export const cameRound = (from, u, rel, wide, back = false) => { if (back) { from = -from; rel = -rel; } const at = ((rel - wide) / DEG - from) % 360; return (at + 360) % 360 <= 360 * Math.min(1, u * 1.12) || (at + 360) % 360 > 360 - 2 * wide / DEG; };

export function createCombat(phys, level, { hero, tune = {}, seed = 7 } = {}) {
  const C = { ...COMBAT, ...tune };
  const S = senseOf(level); // sound and a guard's mind (sense.js)
  const fighters = [];
  const events = [];
  const arrows = [];
  let time = 0;
  const heroAir = { ground: true, t: 0 }; // the hero off the ground: for how long (its landing is heard)

  function makeFighter({ id, side, type, ch, def, home, homeYaw, n, room, patrol = null, wake = null, watch = false, dayWatch = false, behave = null }) {
    const f = {
      id, side, type, ch, def, room, behave, base: def, raged: false, name: def.name, phaseN: 0,
      patrol, pi: 0, wake, watch, dayWatch, body: false, sus: 0, heard: null, lookT: 0, mind: 'calm', mindT: 0, edgyT: 0, say: null, longSearch: false, searchYaw: 0, spottedT: 0, dormant: !!wake,
      hp: def.hp, hpMax: def.hp, poise: def.poise ?? 0, poiseMax: def.poise ?? 0, poiseT: 0, shieldT: 0, grit: 0, flinches: 0, flinchT: -9,
      stamina: side === 'hero' ? C.stamina : 0, staminaMax: side === 'hero' ? C.stamina : 0, spentT: 9,
      act: null, freeze: 0, guard: false, guardT: 0, guardDown: 9,
      home, homeYaw, aware: false, cool: 0, unseen: 0, orbit: 1, orbitT: 0, retreat: 0,
      gone: false, goneT: 0, rand: rng(seed * 7919 + n * 104729), buf: { attack: 0, roll: 0 }, holdT: 0,
      armed: side === 'foe', calmT: 0, airSwung: false, stopsArrows: side === 'hero' ? WEAPON.stopsArrows : false, wpn: WEAPON, wpnId: 'blade', reloadT: 0,
      ...(side === 'hero' ? { embers: 0, emberT: 0 } : {}),
    };
    fighters.push(f);
    return f;
  }

  const H = makeFighter({ id: 'hero', side: 'hero', type: 'hero', ch: hero, def: { name: '主角', hp: C.hp }, home: [...hero.feet], homeYaw: hero.yaw, n: 0 });
  (level.foes || []).forEach((s, i) => {
    const kind = foeKind(s.type, level);
    if (!kind) throw new Error(`unknown foe type ${s.type}`);
    const def = s.pet ? { ...kind, ...s.wild } : s.site && level.wilds?.foe ? { ...kind, ...level.wilds.foe[s.front ? 'front' : 'pack'], ...level.wilds.foe[s.type] } : s.drill || s.worth!=null ? {...kind} : kind;
    if(s.worth!=null)def.worth=s.worth;
    if(s.drill)for(const k of ['hp','poise','gnaw'])if(s.drill[k])def[k]=(def[k] || 0)+s.drill[k];
    // its collider comes from its body (bodies.js) times its scale: a man's, a dog's, a new species' from the list
    const ch = createCharacter(phys, { pos: s.at, yaw: s.yaw || 0, dormant: !!s.wake, tune: colliderOf(def, bodiesOf(level.bodies)) }); // the game's own bodies too (SG.1)
    if (hasProp({ def }, 'flies')) ch.overBodies = true; // anything that flies (react.js) passes over the others (controller.js)
    const f = makeFighter({ id: s.id || `${s.type}-${i}`, side: 'foe', type: s.type, ch, def, home: [...s.at], homeYaw: s.yaw || 0, n: i + 1, room: s.room,
      patrol: s.patrol || null, wake: s.wake || null, watch: s.watch ?? (level.phase === 'night' || !!S.watchDay), dayWatch: s.watch == null && level.phase !== 'night', behave: s.behave || null });
    if (s.wave) f.wave=s.wave;
    if (s.site) f.site=s.site;
    if (s.drill?.dmgMul) f.dmgMul=s.drill.dmgMul;
    if (s.drill?.brace && def.brace) def.brace=s.drill.brace;
    if (s.catch) f.catch = s.catch;
    if (s.pet) {
      f.pet = true; f.asleep = f.rests = !!s.resting; f.watch = false;
      if (s.wild?.notice) f.behave = localBehaviour(f.behave ?? def.behave, s.wild.notice);
    }
  });
  const foes = fighters.filter((f) => f.side === 'foe');
  // the harder sea (样板关 SP.17, level.harder): each round after a restart the foes have more health, hit
  // harder and see further
  const hd = level.harder || {};
  const round = Math.min(level.cycle || 0,hd.cap ?? Infinity);
  if (round) {
    for (const f of foes) {
      if (hd.watchOnly && !f.wave) continue;
      f.hpMax = f.hp = Math.round(f.def.hp * (1 + (hd.hp ?? 0.5) * round));
      f.dmgMul = 1 + (hd.dmg ?? 0.25) * round; f.seeMul = 1 + (hd.notice ?? 0.1) * round;
    }
  }
  // asleep until woken (a boss's phase calls them): not there at all
  const sleep = (f) => { f.gone = true; f.dormant = true; if (f.ch.hasBody) f.ch.collider.setEnabled(false); };
  for (const f of foes) if (f.wake) sleep(f);

  let boardId = null;
  const onArm = () => { const free = handsOf(H.wpn) < 2; H.shield = boardId && free ? SHIELDS[boardId] : null; H.slung = !!boardId && !free; };
  let bareId = 'blade'; // what the hero holds with no weapon worn (setBare)
  const cb = {
    C, fighters, hero: H, foes, allies: [], arrows, events, lock: null, strikables: null,
    respawnAt: { at: [...level.spawn], yaw: level.spawnYaw },
    alarm: false, // the alarm is up (样板关 SP.8): every guard is after the hero
    flash: 0, // s of a lightning flash left (样板关 SP.17, mods/storm.js): everything is lit
    foeTime: 1, // how fast the foes' time runs (mods/powers.js: the hourglass slows it)
    chains: chainsOf(level.chains), // the chains the hero knows (chains.js); mods/grow.js adds what is learned
    marks: [], // lightning about to strike (a boss's bolt): { at, r, t (s left), by }
    get time() { return time; },
    /** What the hero holds with no weapon worn: 'blade' (a level with nothing to wear) or 'fists' (world.js). */
    setBare(id) { bareId = WEAPONS[id] ? id : 'blade'; },
    get bare() { return bareId; },
    /** The hero's weapon, by name in WEAPONS (the bare hand's when the name is unknown or none). */
    setWeapon(id) { const k = WEAPONS[id] ? id : bareId; if (k !== H.wpnId) { if (H.act?.kind==='aim') H.act=null; H.wasAiming=false; H.wpnId = k; H.wpn = WEAPONS[k]; H.reloadT = 0; H.stopsArrows = !!H.wpn.stopsArrows; onArm(); emit('weapon', { to: k }); } },
    /** The shield worn (SHIELDS, or null): on the arm while the weapon leaves a hand for it (H.shield), else slung (H.slung). */
    setShield(id) { boardId = SHIELDS[id] ? id : null; onArm(); },
    get weapon() { return H.wpnId; },
  };
  // how lit a point is, 0..1: day is light; at night the dark, and pools of light round the lamps (kit.js)
  const lamps = level.lamps || [];
  cb.lightAt = (p) => {
    if (level.phase !== 'night' || cb.flash > 0) return 1;
    let l = C.dark;
    for (const m of lamps) { const d = hyp(p[0] - m.at[0], p[2] - m.at[2]); if (d < m.r) l = Math.max(l, C.dark + (1 - C.dark) * (1 - (d / m.r) ** 2)); }
    return l;
  };
  /** Out of today's field without a fight: beaten before a reload, or gone to ground (mods/wilds.js). Pays nothing. */
  cb.retire = (f) => {
    Object.assign(f, { hp: 0, act: null, gone: true, paid: true, aware: false });
    if (f.ch.hasBody !== false) f.ch.collider.setEnabled(false);
    if (cb.lock === f.id || cb.lock === f) cb.lock = null;
  };
  /** Wakes the sleeping foes called key (a boss's phase): they stand up where they were put, already after the hero. */
  cb.wake = (key) => {
    for (const f of foes) if (f.wake === key && f.dormant) {
      f.dormant = false; f.gone = false; f.ch.collider.setEnabled(true); f.ch.teleport(f.home, f.homeYaw);
      Object.assign(f, { hp: f.hpMax, act: null, aware: true, cool: 0.8 + f.rand() });
      emit('wake', { to: f.id });
    }
  };
  let calmT = 0;
  /**
   * The hook's rope on a foe (样板关 SP.11): an ordinary one is dragged to the hero and stands dazed a
   * moment; a boss or a big one does not move. Returns whether it was pulled.
   */
  cb.yank = (id) => {
    const f = foes.find((g) => g.id === id);
    if (!f || !alive(f)) return false;
    // a big one with a shield up: the hook tears the shield aside, the body stays (样板关 SP.16)
    if (hasProp(f, 'shield') && f.shieldT <= 0 && (f.def.boss || (f.def.scale || 1) > 1.25)) {
      f.shieldT = C.shieldDown; f.act = { kind: 'stagger', t: 0, dur: C.breakTime, knock: null }; f.aware = true;
      emit('shieldBreak', { by: H.id, to: f.id, hook: true });
      return true;
    }
    if (f.def.boss || f.def.rooted || f.def.fixed || (f.def.scale || 1) > 1.25) return false;
    f.act = { kind: 'yanked', t: 0 }; f.guard = false; f.aware = true;
    return true;
  };
  /** Foes a line from `from` along `dir` (unit) meets within max m: [{ id, dist, point }] nearest first. */
  cb.foesOnLine = (from, dir, max) => {
    const out = [];
    for (const f of foes) {
      if (!alive(f)) continue;
      const c = chest(f); const oc = [c[0] - from[0], c[1] - from[1], c[2] - from[2]];
      const t = oc[0] * dir[0] + oc[1] * dir[1] + oc[2] * dir[2];
      if (t < 0 || t > max) continue;
      const miss = Math.hypot(oc[0] - dir[0] * t, oc[1] - dir[1] * t, oc[2] - dir[2] * t);
      if (miss <= f.ch.T.radius + 0.35) out.push({ id: f.id, dist: t, point: c, big: !!f.def.boss || (f.def.scale || 1) > 1.25 });
    }
    return out.sort((a, b) => a.dist - b.dist);
  };
  /**
   * A sound at `at` that carries r m (sense.js): every guard on watch not already after the hero that hears
   * it (its ears, a wall between) grows unsure by how loud and how close: a faint one only turns its head,
   * a loud close one sends it to look. steady: footsteps, this many seconds of them. go: it goes to look
   * whatever (a powder keg going off, 样板关 SP.16). hero: the hero made it (for the noise meter). Returns
   * how many heard it.
   */
  function hearAt(at, r, { steady = 0, go = false, hero = false } = {}) {
    r *= rainy ? S.rain : 1; // the rain swallows sounds
    if (hero) cb.heroLoud = Math.max(cb.heroLoud, r);
    if (!(r > 0)) return 0;
    let n = 0;
    for (const g of foes) {
      if (!alive(g) || g.asleep || !g.watch || g.aware || g.gone || g.dormant) continue;
      const p = g.ch.feet;
      const d = Math.hypot(at[0] - p[0], (at[1] - p[1]) * 0.7, at[2] - p[2]);
      const ear = (g.def.hear || 1) * (g.edgyT > 0 ? S.edgyEar : 1);
      if (d >= r * ear) continue;
      const s = strength(d, r, ear, !openTo(g, [at[0], at[1] + 0.6, at[2]]), S);
      if (s <= 0) continue;
      const base = C.suspect + 0.05 + (steady ? 0.3 : 0.45) * s;
      g.sus = Math.min(0.99, Math.max(g.sus, go ? S.checkAt + 0.05 : 0, base) + steady * S.rise * s); // a sound alone never makes it sure
      g.heard = [...at]; n++;
      if (!g.suspected) { g.suspected = true; emit('suspect', { by: g.id }); }
    }
    return n;
  }
  cb.noise = (at, r, o = {}) => hearAt(at, r, o);
  const rainy = level.weather === 'storm' || level.weather === 'rain';
  // what is under the hero's feet (props.js surfaceAt): wood is loud, sand and grass quiet, shallow water splashes
  cb.surface = 'stone';
  const underfoot = () => (cb.surface = surfaceAt(level, H.ch.feet, H.ch.ground));
  // where the hero hides (props tagged hide: a bush, the hay): inside one's footprint, below its top
  const hides = (level.props || []).filter((p) => p.tags.includes('hide') && p.kind !== 'barrels');
  const hideAt = (p) => hides.some((h) => {
    const y = (h.yaw || 0) * DEG; const dx = p[0] - h.at[0]; const dz = p[2] - h.at[2];
    const lx = dx * Math.cos(y) - dz * Math.sin(y); const lz = dx * Math.sin(y) + dz * Math.cos(y);
    return Math.abs(lx) < h.size[0] / 2 && Math.abs(lz) < h.size[2] / 2 && p[1] > h.at[1] - 0.5 && p[1] < h.at[1] + h.size[1];
  });
  cb.hidden = false; // the hero is in a hiding place, crouched (the screen says so)
  // something wrong a guard can come upon (SQ.8): { id, at, kind: body | chest | door, seen: guards that saw it }
  const clues = [];
  /** Something that is not as it was: a chest left open, a door; a guard that sees it grows sure someone is about. */
  cb.clue = (c) => { if (!clues.some((x) => x.id === c.id)) clues.push({ ...c, at: [...c.at], seen: new Set() }); };
  cb.clues = clues;
  cb.heroLoud = 0; // how far the hero was heard just now (m), for the noise meter
  cb.sense = S;
  /**
   * The named guards fall asleep where they stand (样板关 SP.16: the sleeping draught in their cask): they see
   * and hear nothing, and a blow takes one down at once from any side. Returns the ids that fell asleep.
   */
  cb.sleep = (ids) => {
    const out = [];
    for (const g of foes) {
      if (!ids.includes(g.id) || !alive(g) || g.def.boss || g.asleep) continue;
      g.asleep = true; g.aware = false; g.sus = 0; g.act = null; g.guard = false;
      emit('asleep', { to: g.id }); out.push(g.id);
    }
    return out;
  };
  /** By day, a guard that is sure tells those near it (not the whole place): they are after the hero too. */
  function alertNear(f) {
    if (f.toldNear) return;
    f.toldNear = true;
    for (const g of foes) if (g !== f && alive(g) && g.def.notice && !g.pet && (!f.site || g.site === f.site) && !g.asleep && !g.aware && flatDist(f, g) < (f.def.call ?? S.dayAlert)) { g.aware = true; g.sus = 1; g.toldNear = !!f.site; g.cool = Math.max(g.cool, 0.6 + g.rand()); }
  }
  /** Struck: it knows, whatever it could see, and goes for the one that did it; its own pack comes along. */
  function provoke(f, by) {
    if (f.asleep || f.def.critter || !f.def.notice || f.dormant) return;
    if (f.lane) { if (f.watch) { f.aware = true; f.sus = 1; } return; } // one that marches keeps its file (siege.js says when it turns)
    by = fighters.find((g) => g.id === by.id) || by; // (a companion's blow comes through strike, by name)
    const fresh = !f.aware;
    f.aware = true; f.sus = 1; f.unseen = 0; f.tired = 0; f.struckT = time;
    f.heard = [...(by.ch?.feet || H.ch.feet)];
    if (by.side === 'ally') { f.prey = by; f.preyT = time; } else if (by === H) f.prey = null;
    if (!fresh) return;
    f.cool = Math.max(f.cool, 0.3 + f.rand() * 0.4);
    if (!f.site) return;
    f.toldNear = true;
    say(f, 'spotted');
    for (const g of foes) if (g !== f && g.site === f.site && alive(g) && !g.asleep && !g.aware && flatDist(f, g) < (f.def.call ?? S.dayAlert)) {
      g.aware = true; g.toldNear = true; g.sus = 1; g.unseen = 0; g.tired = 0; g.struckT = time; g.heard = [...f.heard];
      g.cool = Math.max(g.cool, 0.6 + g.rand());
    }
  }
  /** Who a foe is after: the companion that struck it last, while that one is up and near; else the hero. */
  function preyOf(f) {
    const p = f.prey;
    if (!p) return H;
    if (activeActor(p) && time - f.preyT < 6 && flatDist(f, p) < 16 && (!alive(H) || flatDist(f, p) < flatDist(f, H) + 3)) return p;
    f.prey = null; return H;
  }
  /** Raises the alarm: every guard knows where the hero is. */
  function raiseAlarm(by) {
    if (cb.alarm) return;
    cb.alarm = true; calmT = 0;
    for (const g of foes) if (alive(g) && g.def.notice && !g.asleep) { g.aware = true; g.sus = 1; }
    emit('alarm', { by: by.id });
  }

  // ------------------------------------------------------------ helpers

  const alive = (f) => !f.gone && f.act?.kind !== 'down';
  // its eyes: lower while it crouches (behind a barrel a crouching hero is out of sight, SQ.8)
  const eye = (f) => [f.ch.feet[0], f.ch.feet[1] + (f.ch.crouch ? f.ch.T.crouchHeight : f.ch.T.height) * 0.85, f.ch.feet[2]];
  const chest = (f) => [f.ch.feet[0], f.ch.feet[1] + (f.ch.T.hover || 0) + f.ch.T.height * 0.6, f.ch.feet[2]];
  const flatDist = (a, b) => hyp(b.ch.feet[0] - a.ch.feet[0], b.ch.feet[2] - a.ch.feet[2]);
  function canSee(a, b) {
    if (a === H && b.obscured && !b.inBowSight) return false;
    const o = eye(a); const t = eye(b);
    const d = [t[0] - o[0], t[1] - o[1], t[2] - o[2]]; const l = Math.hypot(...d);
    if (l < 1e-3) return true;
    const hit = phys.ray(o, [d[0] / l, d[1] / l, d[2] / l], l, a.ch.collider);
    return !hit || hit.dist > l - 0.3;
  }
  /** Nothing between a foe's eyes and a point (a sound's): what it hears from there is not muffled. */
  function openTo(a, t) {
    const o = eye(a);
    const d = [t[0] - o[0], t[1] - o[1], t[2] - o[2]]; const l = Math.hypot(...d);
    if (l < 1e-3) return true;
    const hit = phys.ray(o, [d[0] / l, d[1] / l, d[2] / l], l, a.ch.collider);
    return !hit || hit.dist > l - 0.9;
  }
  /** No wall between the two chests: a blow cannot pass through one. */
  function clearLine(a, b) {
    const o = chest(a); const t = chest(b);
    const d = [t[0] - o[0], t[1] - o[1], t[2] - o[2]]; const l = Math.hypot(...d);
    if (l < 1e-3) return true;
    const hit = phys.ray(o, [d[0] / l, d[1] / l, d[2] / l], l, a.ch.collider, phys.notBody); // (a shut gate stops ours too)
    return !hit || hit.dist > l - b.ch.T.radius - 0.05;
  }
  /** Ground to step onto `ahead` m past the body's rim along yaw (no drop of more than 0.6 m)? */
  function groundAhead(f, yaw, ahead) {
    const p = f.ch.feet; const r = f.ch.T.radius + ahead;
    const hit = phys.ray([p[0] + Math.sin(yaw) * r, p[1] + 0.5, p[2] + Math.cos(yaw) * r], [0, -1, 0], 1.2, f.ch.collider);
    return !!hit && hit.dist < 1.1 && hit.normal[1] > 0.6;
  }
  const emit = (type, e = {}) => events.push({ type, t: time, ...e });
  /** A foe's rage on (its `rage` laid over its kind) or off. */
  function rage(f, on) {
    if (f.raged === on) return;
    f.raged = on; f.def = on ? { ...f.base, ...f.base.rage } : f.base;
    // The ranged ward comes up once. Towers bounce before land(), so
    // only a damaging action that reaches the body can strip it.
    if (f.base.rage?.arrowWard) f.arrowWard = on ? f.base.rage.arrowWard : null;
    if (on) { f.cool = Math.min(f.cool, 0.5); emit('rage', { by: f.id, text: f.base.rage.text }); }
  }
  const slow = (spec) => (C.foeWindup === 1 ? spec : { ...spec, windup: spec.windup * C.foeWindup });
  const spend = (f, n) => { f.stamina = Math.max(0, f.stamina - n); f.spentT = 0; };

  /** Does a blow from `a` (reach, arc) land on `b`? Measured from a's feet along its facing; low: how far below. */
  function inReach(a, b, reach, arc, low = 1.2, line = 0) {
    const dx = b.ch.feet[0] - a.ch.feet[0]; const dz = b.ch.feet[2] - a.ch.feet[2];
    const dy = b.ch.feet[1] - a.ch.feet[1];
    const d = hyp(dx, dz);
    if (d - b.ch.T.radius > reach || dy < -low || dy > 1.8) return false;
    if (d < a.ch.T.radius + b.ch.T.radius + 0.15) return true; // body to body: always
    if (line) return onLine(a, dx, dz, line + b.ch.T.radius);
    return Math.abs(angleTo(a.ch.yaw, Math.atan2(dx, dz))) <= (arc / 2) * DEG;
  }
  // a thrust (form 'thrust', SC.16) hits along its line, not in a fan: ahead of the body and at most w to either side of it
  function onLine(a, dx, dz, w) {
    const s = Math.sin(a.ch.yaw); const c = Math.cos(a.ch.yaw);
    return dx * s + dz * c > 0 && Math.abs(dx * c - dz * s) <= w;
  }

  /** The same for a spot in the level (the near side of a wall, a switch's post). */
  function reachesPoint(a, q, reach, arc, low = 1.2, line = 0) {
    const dx = q[0] - a.ch.feet[0]; const dz = q[2] - a.ch.feet[2]; const dy = q[1] - a.ch.feet[1];
    const d = hyp(dx, dz);
    if (d > reach || dy < -low || dy > 1.8) return false;
    if (d < a.ch.T.radius + 0.15) return true;
    if (line) return onLine(a, dx, dz, line);
    return Math.abs(angleTo(a.ch.yaw, Math.atan2(dx, dz))) <= (arc / 2) * DEG;
  }
  /** Nothing but the thing itself (id) between a's chest and the spot q, at chest height. */
  function clearTo(a, q, id) {
    const o = chest(a); const t = [q[0], o[1], q[2]];
    const d = [t[0] - o[0], 0, t[2] - o[2]]; const l = Math.hypot(...d);
    if (l < 1e-3) return true;
    const hit = phys.ray(o, [d[0] / l, 0, d[2] / l], l + 0.05, a.ch.collider);
    return !hit || hit.id === id || hit.dist > l - 0.05;
  }

  function startSwing(f, spec, step, yaw, target) {
    f.act = { kind: 'swing', spec, step, t: 0, yaw, target, hit: new Set(), heavy: !!spec.heavyBlow };
    f.guard = false;
    emit('swing', { by: f.id, step, heavy: f.act.heavy });
  }

  /** The blade as hot as it gets (chains.js TURN). */
  const heat = () => { H.embers = TURN.most; H.emberT = 0; };

  function knockOf(a, b, blow) {
    const dx = b.ch.feet[0] - a[0]; const dz = b.ch.feet[2] - a[2]; const l = hyp(dx, dz) || 1;
    const k = (b.def.rooted || b.def.fixed || b.def.steadfast ? 0 : blow.knock);
    return [dx / l * k, dz / l * k];
  }

  // The same guard arc governs the hit and a companion's approach.
  function shieldFaces(f, from) {
    return hasProp(f, 'shield') && f.shieldT <= 0 && !['stagger','parried','yanked'].includes(f.act?.kind)
      && Math.abs(angleTo(f.ch.yaw, yawTo(f.ch.feet, from))) <= (C.shieldArc / 2) * DEG;
  }
  /** A blow from `att` (a fighter, or an arrow's shooter) at `from` lands on `def`. */
  function land(att, def, blow, from, { arrow = false } = {}) {
    if (!alive(def)) return 'none';
    if (def===H ? cb.testing?.hero : def.side==='ally' && cb.testing?.party) return 'dodge';
    const da = def.act;
    def.hitFrom = yawTo(def.ch.feet, from);
    if (da?.kind === 'roll' && da.t >= C.rollIFrom && da.t <= C.rollITo) {
      emit('dodge', { by: att.id, to: def.id });
      // rolled through as it came (chains.js TURN.slip): the blade is hot, whoever struck stands a moment, the turn is ready
      if (def === H && !da.slipped && turning(level, H.wpn)) {
        da.slipped = true; heat(); H.slipT = TURN.slip.lasts; H.slipOn = att.ch ? att : null;
        H.string.n = Math.max(1, H.string.n); H.string.t = H.string.age = 0;
        if (!arrow && !att.def?.boss) att.freeze = Math.max(att.freeze || 0, TURN.slip.stop);
        emit('slip', { by: H.id, to: att.id, at: [...H.ch.feet] });
      }
      return 'dodge';
    }
    if (def === H && level.turns && da?.kind === 'swing' && da.spec.id === 'open') return 'dodge'; // an execution is seen through
    // a turn (chains.js TURN) meets the blow: it is knocked aside, and the turn goes on into whoever struck it
    if (!arrow && da?.spec?.clash && da.t <= da.spec.clash && att.act && att.act.kind === 'swing' && Math.abs(angleTo(da.yaw, yawTo(def.ch.feet, from))) <= (C.guardArc / 2) * DEG) {
      att.act = { kind: 'parried', t: 0, dur: C.parriedTime };
      att.freeze = def.freeze = C.parryHitstop;
      if (def === H) heat();
      emit('parry', { by: def.id, to: att.id, clash: true, at: [...att.ch.feet] });
      return 'parry';
    }
    // a guard facing the blow
    const board = def.shield; // the hero's own, on the arm (setShield)
    const facingIt = Math.abs(angleTo(def.ch.yaw, yawTo(def.ch.feet, from))) <= ((board?.arc || C.guardArc) / 2) * DEG;
    if (def.guard && facingIt && (!arrow || def.stopsArrows || board)) {
      if (!arrow && def.guardT <= C.parryWindow && def.parryOk) {
        att.act = { kind: 'parried', t: 0, dur: C.parriedTime };
        att.freeze = def.freeze = C.parryHitstop;
        emit('parry', { by: def.id, to: att.id });
        if (def === H) H.counterT = C.counterFor + .3;
        return 'parry';
      }
      spend(def, blow.dmg * C.guardCost * (board?.cost || 1));
      if (def.stamina <= 0) {
        def.guard = false; def.act = { kind: 'stagger', t: 0, dur: C.breakTime, knock: knockOf(from, def, blow) };
        emit('guardBreak', { by: att.id, to: def.id });
      } else {
        def.act = { kind: 'block', t: 0, dur: C.blockTime, knock: knockOf(from, def, { knock: blow.knock * 0.35 }) };
        emit('block', { by: att.id, to: def.id, ...(board ? { board: true, arrow } : {}) });
        if (def === H && !arrow) H.counterT = C.counterFor;
      }
      if (!arrow) att.freeze = def.freeze = C.hitstop;
      return 'block';
    }
    // a shield (样板关 SP.16: the shield bearer, the commander's last phase): from the front it stops blows and
    // balls; a heavy blow or a lifting one knocks it aside for a while (shieldT) and the bearer reels
    if (shieldFaces(def, from)) {
      if (!arrow && (blow.heavyBlow || blow.lift)) {
        def.shieldT = C.shieldDown;
        def.act = { kind: 'stagger', t: 0, dur: C.breakTime, knock: knockOf(from, def, blow) };
        emit('shieldBreak', { by: att.id, to: def.id });
        att.freeze = def.freeze = C.heavyHitstop;
        return 'shieldBreak';
      }
      emit('shieldBlock', { by: att.id, to: def.id, arrow });
      // A braced shield tires under sustained fire. A heavy melee strike
      // still breaks it immediately, and other shields keep their own rules.
      if (def.def.brace && arrow && blow.dmg>0) {
        def.pressure=(time < def.restShield ? def.pressure : 0)+blow.dmg;
        def.restShield=time+2.5;
        if(def.pressure>=def.def.brace){
          def.shieldT=C.shieldDown;def.pressure=0;
          emit('shieldBreak',{by:att.id,to:def.id});
        }
      }
      if (!arrow) { att.freeze = def.freeze = C.hitstop; if (att.act?.kind === 'swing') att.act = { kind: 'parried', t: 0, dur: C.parriedTime * 0.5 }; }
      return 'block';
    }
    const open = da?.kind === 'parried' || da?.kind === 'stagger';
    const mine = open && da.from && da.from === att.act; // the opening this very blow made: its later cuts take no more for it
    // a takedown: a guard that has not seen the hero, struck from behind, goes down at once (not a boss)
    const sneak = att === H && def.side === 'foe' && !def.def.boss && !arrow && !def.def.critter && (def.asleep || def.dazed > 0 || (def.watch && !def.aware
      && Math.abs(angleTo(def.ch.yaw, yawTo(def.ch.feet, att.ch.feet))) > C.behind * DEG));
    if (def.asleep && !sneak) { def.asleep = false; emit('woke', { to: def.id }); }
    // Something as big as a house is hurt badly by it, not felled (backstab: how badly).
    let dmg = sneak ? Math.min(def.hp, def.def.backstab * (att.ambush || 1) || def.hp) : blow.dmg * (att.dmgMul || 1) * (open && !mine && !arrow ? C.riposte : 1); // dmgMul: modifiers.js
    if (sneak) emit('takedown', { by: att.id, to: def.id, open: def.dazed > 0 });
    // as good as dead with cuts of the same blow still to come: what it has left goes a part to each, and it falls to the last
    if (blow.part && att === H && def.side === 'foe' && (dmg >= def.hp || def.doom === att.act)) {
      def.doom = blow.part < 1 ? att.act : null; dmg = blow.part < 1 ? def.hp * blow.part : Math.max(dmg, def.hp);
    }
    // the hero's own hand, fought with two buttons: every blow tells, and only a turn breaks a footing
    const own = att === H && !arrow && att.act?.kind === 'swing' && turning(level, H.wpn);
    if (own && !blow.heavyBlow && dmg > 0 && !att.act.lit) { att.act.lit = true; H.embers = Math.min(TURN.most, H.embers + 1); H.emberT = 0; }
    def.hp -= dmg; def.poise -= blow.poise; def.poiseT = 0;
    if (own && !blow.heavyBlow && def.poiseMax > 0) def.poise = Math.max(0.01, def.poise);
    if (def.side === 'foe' && dmg > 0) def.recoverAt = time + C.homeRecovery;
    // Fractional companion hits can leave a few ulps (21 - 5 × 4.2).
    // Settle only roundoff at zero, before deciding stun vs defeat.
    if (dmg > 0 && def.hp > 0 && def.hp <= 8 * Number.EPSILON * def.hpMax) def.hp = 0;
    // a creature to catch (样板关 SP.19, mods/catch.js) is never killed: worn down, it is stunned and can be caught
    if (def.side === 'foe' && def.hp <= 0 && propsOfFoe(def).has('catchable')) {
      def.hp = 1; def.dazed = def.def.dazed || 5;
      // Only an exhausted wild individual can recover. A stun from a blast
      // alone, another enemy of the same species or a recruited ally cannot.
      if (def.pet && def.def.wakeHpPct > 0) def.wakeHp = Math.ceil(def.hpMax * def.def.wakeHpPct / 100);
      emit('dazed', { by: att.id, to: def.id });
    }
    // struck, a foe knows (and so do those that see it fall: it shouts)
    if (def.side === 'foe' && (def.watch && !sneak || def.hp > 0) && dmg > 0) provoke(def, att);
    if (def.arrowWard && dmg > 0) {
      emit('wardBreak', { by: att.id, to: def.id, text: def.arrowWard + '已破 · 可以远程攻击' });
      def.arrowWard = null;
    }
    if (def.base.rage && !def.raged && def.hp > 0 && def.hp <= def.hpMax * def.base.rage.at) rage(def, true);
    // a boss's phases (its `phases`, in order): each laid over its kind as its health drops; one may wake helpers
    const ph = def.base.phases;
    while (ph && def.phaseN < ph.length && def.hp > 0 && def.hp <= def.hpMax * ph[def.phaseN].at) {
      const p = ph[def.phaseN++];
      def.def = { ...def.base, ...p }; def.cool = Math.min(def.cool, 0.6);
      emit('phase', { by: def.id, n: def.phaseN, text: p.text });
      if (p.wake) cb.wake(p.wake);
    }
    const stop = (blow.heavyBlow && !blow.light ? C.heavyHitstop : C.hitstop) * (att === H ? H.wpn.feel?.stop ?? 1 : 1);
    // (a blade going round a ring of them stops once each time round, not at every body)
    if (!arrow && !(blow.round != null && att.act?.halted === blow.cut)) { att.freeze = stop; if (blow.round != null && att.act) att.act.halted = blow.cut; }
    // A volley still deals every hit. It cannot keep restarting the same
    // reaction or freezing the target every frame. Heavy melee can break poise.
    const siege = level.line?.reactionGuard;
    const recovering = siege && !own && def.reactionLock > 0 && !blow.heavyBlow;
    const steady = def.def.steadfast && def.poise > 0;
    if (!recovering && (!steady || own)) def.freeze = stop;
    emit('hit', { by: att.id, to: def.id, dmg, at: [...def.ch.feet], ...(blow.heavyBlow ? { heavy: true } : {}) });
    const knock = knockOf(from, def, blow);
    const bodyMode = ['ground', 'air', 'slide'].includes(def.ch.mode);
    if (def.hp <= 0) {
      def.hp = 0; def.act = { kind: 'down', t: 0, knock };
      def.guard = false; def.downBy = att.id; // who brought it down (mods/grow.js: the hero's xp)
      emit('down', { by: att.id, to: def.id });
      if (cb.lock === def) cb.lock = null;
      return 'down';
    }
    if (!bodyMode || recovering || steady) return 'hit';
    // an arrow hurts, but does not take the drawn string out of the fingers: two archers can trade shots
    if (arrow && def === H && da?.kind === 'aim') return 'hit';
    if (siege && !own && blow.poise < 4 && (att.side === 'world' || da?.kind === 'swing') && def.poise > 0) return 'hit';
    const armored = (def.def.armor || da?.spec?.armor) && da?.kind === 'swing';
    if (def.side === 'hero' ? blow.poise >= 4 : def.poise <= 0) {
      def.poise = def.poiseMax; def.guard = false;
      def.act = { kind: 'stagger', t: 0, dur: C.staggerTime, knock, from: att.act };
      emit('stagger', { by: att.id, to: def.id });
    } else if (!armored && !open && !(def.grit > 0 && !blow.heavyBlow)) {
      def.guard = false;
      // stopped by light blows again and again, it sets its teeth (chains.js TURN.grit): the next ones do not stop it
      if (own) {
        def.grit = 0;
        def.flinches = blow.heavyBlow ? 0 : time - def.flinchT < TURN.grit.within ? def.flinches + 1 : 1; def.flinchT = time;
        if (def.flinches >= TURN.grit.after && def.def.attacks) { def.grit = TURN.grit.lasts; def.cool = 0; emit('grit', { by: def.id }); }
      }
      def.act = { kind: 'hurt', t: 0, dur: def.def.armor ? C.hurtTime * 0.6 : C.hurtTime, knock };
    }
    // reeling from this very blow already: the next cut jolts it again, and one in the air is thrown up a little more
    else if (mine && def.act === da) {
      def.act = { ...da, t: 0, dur: Math.max(C.hurtTime, da.dur - da.t), knock };
      if (def.ch.mode === 'air') def.ch.vel[1] = Math.max(def.ch.vel[1], C.juggle);
    }
    if (siege && def.act !== da && ['stagger','hurt'].includes(def.act?.kind)) {
      if (def.def.steadfast && !own) def.act.dur = Math.min(.32, def.act.dur);
      def.reactionLock = def.act.dur + (def.side === 'hero' ? .4 : .68);
    }
    // a launching blow (the spear's heavy thrust) throws a foe it broke up into the air
    if (blow.lift && def.side === 'foe' && !def.def.rooted && !def.def.fixed && !def.def.steadfast && !def.def.boss && def.act?.kind === 'stagger') {
      def.ch.vel[1] = blow.lift; def.ch.mode = 'air'; def.act.dur = Math.max(def.act.dur, 1.1);
      emit('launch', { by: att.id, to: def.id });
    }
    return 'hit';
  }

  // ------------------------------------------------------------ acts

  /** Advances the fighter's act by dt; ends it when it is done. */
  function tickAct(f, dt) {
    const a = f.act; if (!a) return;
    a.t += dt;
    switch (a.kind) {
      case 'swing': {
        const s = a.spec;
        // a skirmisher backs off once its combo is over
        if (a.t >= s.windup + s.active + s.recover) { f.act = null; if (f.def.retreat) f.retreat = f.def.retreat; }
        break;
      }
      case 'roll': if (a.t >= C.rollTime) f.act = null; break;
      case 'rush': f.ch.passBodies = a.through && a.t < a.dur; if (a.t >= a.dur) f.act = null; break;
      case 'hurt': case 'stagger': case 'parried': case 'block': case 'hurl': if (a.t >= a.dur) f.act = null; break;
      case 'yanked': if (a.t >= C.yankMax || flatDist(f, H) < 1.7) { f.act = { kind: 'stagger', t: 0, dur: C.yankDaze, knock: null }; emit('yanked', { by: H.id, to: f.id }); } break;
      case 'shoot': {
        const s = a.spec;
        if (!a.fired && a.t >= s.windup) { a.fired = true; fire(f, s, a.target || H); }
        if (a.t >= s.windup + s.recover) f.act = null;
        break;
      }
      case 'down':
        if(f.awaitRescue){a.t=Math.min(a.t,C.foeVanish);break;}
        if (f.side === 'hero') { if (a.t >= C.respawn) respawnAll(); } else if (f.def.rooted || f.def.still || f.def.rises) {
          if (a.t >= (+f.def.rises > 1 ? f.def.rises : C.dummyUp)) { f.act = null; f.hp = f.hpMax; f.poise = f.poiseMax; }
        } else if (a.t >= C.foeVanish) {
          f.gone = true; f.goneT = 0; f.ch.collider.setEnabled(false); f.act = null; f.aware = false;
          // a guard's body stays where it fell: another guard that comes upon it knows someone is about (SQ.8)
          if (f.watch && !f.def.boss && !f.site) { f.body = true; cb.clue({ id: `body:${f.id}`, at: f.ch.feet, kind: 'body' }); }
        }
        break;
      default: break;
    }
  }

  /** The body's intent while an act runs (null: the act leaves the body to the input or the brain). */
  function actIntent(f) {
    const a = f.act; const ch = f.ch;
    const still = { drive: { vel: [0, 0] } };
    if (!a) return null;
    switch (a.kind) {
      case 'swing': {
        if (a.planted) return { move: [0, 0], drive: { vel: [0, 0], yaw: a.yaw } };
        const s = a.spec; const { phase, u } = swingPhase(a);
        // the lunge: the windup's last half and the blow, easing off; not into the target
        // in the air the body keeps its flight (no steering); landed in the blow, the flight's
        // speed runs out over a short skid (not at once: off a hook's line that is fast)
        if (s.air && ch.mode === 'air') return { move: [0, 0] };
        if (s.air) {
          if (!a.skid) a.skid = { v: [ch.vel[0], ch.vel[2]], t: a.t };
          const k = Math.max(0, 1 - (a.t - a.skid.t) / C.airSkid) ** 2;
          let sv = [a.skid.v[0] * k, a.skid.v[1] * k]; const sp = hyp(sv[0], sv[1]);
          if (sp > 0.01 && !groundAhead(f, Math.atan2(sv[0], sv[1]), Math.max(0.2, sp * 0.12))) sv = [0, 0];
          return { drive: { vel: sv, yaw: a.yaw } };
        }
        let v = 0;
        if (phase === 'windup' && u > 0.5) v = s.lunge;
        else if (phase === 'active') v = s.lunge * (1 - u * 0.5);
        // the running slash carries the speed it started with into the blow, easing off through it
        // and dying away just after
        if (a.carry) {
          const c = phase === 'windup' ? a.carry : phase === 'active' ? a.carry * (1 - 0.5 * u) : a.carry * 0.5 * Math.max(0, 1 - (a.t - s.windup - s.active) / 0.12);
          v = Math.max(v, c);
        }
        if (v && a.target && alive(a.target)) {
          const d = flatDist(f, a.target) - a.target.ch.T.radius;
          v *= clamp((d - (s.reach || WEAPON.reach) * 0.55) / 0.8, 0, 1);
        }
        // a blow does not carry the body off a ledge
        if (v > 0.01 && !groundAhead(f, a.yaw, Math.max(0.2, v * 0.12))) v = 0;
        return { drive: { vel: [Math.sin(a.yaw) * v, Math.cos(a.yaw) * v], yaw: a.yaw } };
      }
      case 'roll': {
        const u = clamp(a.t / C.rollTime, 0, 1); const v = a.v0 + (a.v1 - a.v0) * u;
        return { drive: { vel: [Math.sin(a.yaw) * v, Math.cos(a.yaw) * v], yaw: a.yaw } };
      }
      case 'hurt': case 'stagger': case 'block': case 'down': {
        const k = a.knock ? Math.max(0, 1 - a.t / C.knockTime) ** 2 : 0;
        return { drive: { vel: a.knock ? [a.knock[0] * k, a.knock[1] * k] : [0, 0] } };
      }
      case 'yanked': {
        // the hook's rope drags it to the hero (样板关 SP.11), stopping short of it
        const to = [H.ch.feet[0] - f.ch.feet[0], H.ch.feet[2] - f.ch.feet[2]]; const l = hyp(to[0], to[1]) || 1;
        const v = l > 1.6 ? C.yankSpeed : 0;
        return { drive: { vel: [to[0] / l * v, to[1] / l * v], yaw: Math.atan2(to[0], to[1]) + Math.PI } };
      }
      // a companion's own body in its move (ways.js): straight on, never off an edge or into deep water
      case 'rush': { const go = a.v && (ch.mode === 'air' || ch.overBodies || groundAhead(f, a.v < 0 ? a.yaw + Math.PI : a.yaw, .35)) ? a.v : 0; return { drive: { vel: [Math.sin(a.yaw) * go, Math.cos(a.yaw) * go], yaw: a.yaw } }; }
      case 'parried': return still;
      case 'charge': return null;
      case 'aim': return null;
      case 'shoot': return { drive: { vel: [0, 0], yaw: a.yaw } };
      default: return still;
    }
  }

  // ------------------------------------------------------------ the hero

  let lockMissUntil = 0;
  const lockRange = () => H.wpn.aim?.lock || H.wpn.cast?.range || C.lockRange;
  function pickLock(camYaw) {
    let best = null; let bestScore = Infinity;
    for (const f of foes) {
      if (!alive(f)) continue;
      const d = flatDist(H, f);
      if (d > lockRange()) continue;
      const off = Math.abs(angleTo(camYaw, yawTo(H.ch.feet, f.ch.feet)));
      if (off > 100 * DEG || !canSee(H, f)) continue;
      const score = off * 2 + d / lockRange();
      if (score < bestScore) { bestScore = score; best = f; }
    }
    return best;
  }

  /** Locked on: a flick moves the lock to the nearest foe on that side of the screen (side 1: right). */
  function switchLock(side) {
    const y0 = yawTo(H.ch.feet, cb.lock.ch.feet);
    let best = null; let bestOff = Infinity;
    for (const f of foes) {
      if (f === cb.lock || !alive(f) || flatDist(H, f) > lockRange() || !canSee(H, f)) continue;
      // + is to the left of the line to the lock (the view looks along it)
      const rel = angleTo(y0, yawTo(H.ch.feet, f.ch.feet));
      if (rel * side >= 0 || Math.abs(rel) > 150 * DEG) continue;
      if (Math.abs(rel) < bestOff) { bestOff = Math.abs(rel); best = f; }
    }
    if (best) { cb.lock = best; emit('lockSwitch', { to: best.id }); }
  }

  /** Somebody within the heavy blow's reach, or a step off it in front: a held attack is that blow, not a throw.
   *  In a melee nothing goes to the shoulder: no far sight comes up over a close fight. */
  function closeBy(W) {
    const near = (W.heavy?.reach ?? W.reach) + 0.5;
    return foes.some((f) => alive(f) && !f.dormant && !f.obscured && !(f.dazed > 0) && flatDist(H, f) <= near + 1.2 && Math.abs(f.ch.feet[1] - H.ch.feet[1]) < 2
      && (f === cb.lock || flatDist(H, f) <= 2.4 || (f.aware || flatDist(H, f) <= near) && Math.abs(angleTo(H.ch.yaw, yawTo(H.ch.feet, f.ch.feet))) < 100 * DEG));
  }
  /** A foe to throw the weapon at (SC.7): the locked one, or the nearest in front within the throw's range; only one out of the heavy blow's reach. */
  function throwTarget(W) {
    const near = (W.heavy?.reach ?? W.reach) + 0.5;
    const far = (f) => alive(f) && !f.obscured && flatDist(H, f) > near && flatDist(H, f) <= W.throw.range && clearLine(H, f);
    if (cb.lock) return far(cb.lock) ? cb.lock : null;
    let best = null; let bestScore = Infinity;
    for (const f of foes) {
      if (!far(f)) continue;
      const off = Math.abs(angleTo(H.ch.yaw, yawTo(H.ch.feet, f.ch.feet)));
      if (off > 30 * DEG || Math.abs(f.ch.feet[1] - H.ch.feet[1]) > 2) continue;
      const score = off + flatDist(H, f) * 0.05;
      if (score < bestScore) { bestScore = score; best = f; }
    }
    return best;
  }

  /** What a cast flies at with no aiming: the foe locked on, the one the view is on or nearest its middle; else the point it looks at. */
  function castAt(W, yaw, ray) {
    const fair = (f) => alive(f) && !f.dormant && !f.obscured && flatDist(H, f) <= W.cast.range && clearLine(H, f);
    if (cb.lock && fair(cb.lock)) return { on: cb.lock, yaw: yawTo(H.ch.feet, cb.lock.ch.feet) };
    let best = null; let least = Infinity;
    for (const f of foes) {
      if (!fair(f)) continue;
      const d = flatDist(H, f); const off = Math.abs(angleTo(yaw, yawTo(H.ch.feet, f.ch.feet)));
      // close by, the body itself is wide: what stands in front of the hero is in front of the staff
      if (off > W.cast.arc * DEG + Math.atan2(f.ch.T.radius, d)) continue;
      const score = off + d * 0.02;
      if (score < least) { least = score; best = f; }
    }
    if (best) return { on: best, yaw: yawTo(H.ch.feet, best.ch.feet) };
    const f = H.ch.feet; const flat = [f[0] + Math.sin(yaw) * W.cast.range, f[1] + 0.6, f[2] + Math.cos(yaw) * W.cast.range];
    if (!ray) return { point: flat, yaw };
    const l = Math.hypot(...ray.dir) || 1; const dir = ray.dir.map((v) => v / l);
    const back = Math.max(0, (f[0] - ray.from[0]) * dir[0] + (f[2] - ray.from[2]) * dir[2]);
    const hit = phys.ray(ray.from, dir, W.cast.range + back, H.ch.collider, phys.throughGates);
    // what the eye meets before it has passed the hero is no target
    const point = hit && hit.dist > back + 1 ? hit.point || ray.from.map((v, i) => v + dir[i] * hit.dist) : flat;
    return { point, yaw: yawTo(f, point) };
  }

  /** The foe a swing turns toward with no lock-on: the nearest in front, within reach of a step (in the air: below too). */
  function softTarget(dirYaw, air = false, arc = C.softArc) {
    let best = null; let bestScore = Infinity;
    const range = C.softAim;
    for (const f of foes) {
      if (!alive(f)) continue;
      const d = flatDist(H, f) - f.ch.T.radius;
      const off = Math.abs(angleTo(dirYaw, yawTo(H.ch.feet, f.ch.feet)));
      const dy = f.ch.feet[1] - H.ch.feet[1];
      if (f.obscured || d > range || off > arc * DEG || dy > 1.5 || dy < (air ? -2.5 : -1.5) || !clearLine(H, f)) continue;
      const score = off + d * 0.15;
      if (score < bestScore) { bestScore = score; best = f; }
    }
    return best;
  }

  /** What must be aimed is up at the eye, or its shot is just leaving: the view over the shoulder, the crosshair on. */
  /** A weapon held up to be thrown. */
  const raised = () => H.act?.kind === 'charge' && !!H.act.up && H.holdT >= C.chargeMin + 0.14;
  const sighting = () => !!H.wpn.aim && (H.act?.kind === 'aim' || (H.act?.kind === 'swing' && !!H.act.aimAt));

  function heroThink(input, dt) {
    const ch = H.ch; const mv = input.move || [0, 0]; const mag = hyp(mv[0], mv[1]);
    H.plain = !!input.plain; // someone else has the hero in hand: no scrolls spent
    if (input.attackPressed) { H.buf.attack = C.buffer; H.holdT = 0; }
    if (input.attack) H.holdT += dt;
    if (input.rollPressed) H.buf.roll = C.buffer;
    // of a jump and a blow asked for while one is being struck, the later is meant
    if (input.attackPressed || input.rollPressed || !H.wpn.moves) H.buf.jump = 0; else if (input.jumpPressed && H.act?.kind === 'swing' && ch.mode === 'ground') { H.buf.jump = C.buffer; H.buf.attack = H.owed = 0; }
    // lock-on: press to lock the best foe in view, again to let go; a flick moves it along. With the weapon away
    // and a person in front, 对准 is for the person (people.js sets lockBlock, SR.3)
    if (input.lockPressed && !cb.lockBlock?.(input.camYaw ?? ch.yaw)) {
      const releasing = !!cb.lock;
      cb.lock = releasing ? null : pickLock(input.camYaw ?? ch.yaw);
      // A refusal must not tell a player if anyone is hiding behind cover.
      lockMissUntil = !releasing && !cb.lock ? time + 0.4 : 0;
    }
    if (cb.lock && (!alive(cb.lock) || flatDist(H, cb.lock) > Math.max(C.lockKeep,lockRange()+1))) cb.lock = null;
    if (cb.lock && input.lockSwitch) switchLock(Math.sign(input.lockSwitch));
    const lockYaw = cb.lock ? yawTo(ch.feet, cb.lock.ch.feet) : null;
    // first person (camera.js, SU.20): the body faces where the eye looks; blows and shots go that way
    const viewYaw = input.view === 'first' && input.camYaw != null ? input.camYaw : null;

    // on a hook's line an attack lets go of it, with all its speed: the jump attack, in flight
    if (ch.mode === 'pull' && input.attackPressed && H.freeze <= 0 && !H.act) ch.letGo?.();
    const a = H.act; const onGround = ch.mode === 'ground'; const inAir = ch.mode === 'air';
    if (!inAir) H.airSwung = false; // one jump attack a jump
    const recover = a?.kind === 'swing' && swingPhase(a).phase === 'recover';
    const free = !a;
    // Sample the centre of the view independently from movement. Choose again
    // at each combo link or charge release. Never steer a committed strike.
    const cameraMelee = input.view === 'shoulder' && Number.isFinite(input.camYaw) && !(H.wpn.aim && (input.guard || a?.kind === 'aim'));
    const facing = cameraMelee ? (input.centerYaw ?? input.camYaw) : viewYaw;
    // The string: how many light blows deep the hero is (n), and which way off the view it is being struck (off). It is
    // the hero's, not the blow's: only time, a finisher, or being knocked off the feet ends it.
    const string = H.string || (H.string = { n: 0, t: 0, age: 0, off: 0 });
    if (string.n && a?.kind !== 'swing' && a?.kind !== 'charge') {
      string.age += dt; if (!a && onGround && !H.guard) string.t += dt;
      if (string.t > C.linkFor || string.age > C.stringFor || a?.kind === 'stagger' || a?.kind === 'down') string.n = 0;
    }
    // Which way a melee blow goes: at the foe locked on; where the stick points, at a foe near that line; with the
    // stick let go, on the way the string was going, turned as the view turns. Chosen anew for each blow, till it is struck.
    const stickYaw = mag > 0.3 ? Math.atan2(mv[0], mv[1]) : null; let leaning = null;
    if (cameraMelee && H.wpn.moves && lockYaw == null) {
      if (stickYaw != null) string.off = Math.abs(angleTo(facing, stickYaw)) > 25 * DEG ? angleTo(facing, stickYaw) : 0;
      else if (!string.n && !a) string.off = 0;
      if (string.off && stickYaw != null) leaning = softTarget(stickYaw, inAir, C.stickArc);
    }
    // just rolled through a blow, with the stick let go: at whoever struck it
    H.slipT = Math.max(0, (H.slipT || 0) - (a?.kind === 'roll' ? 0 : dt));
    if (H.slipT > 0 && stickYaw == null && H.slipOn && alive(H.slipOn) && lockYaw == null && flatDist(H, H.slipOn) < TURN.slip.near && facing != null && cameraMelee) string.off = angleTo(facing, yawTo(ch.feet, H.slipOn.ch.feet));
    H.viewYaw = facing ?? input.camYaw ?? ch.yaw;
    const wantYaw = lockYaw ?? (leaning ? yawTo(ch.feet, leaning.ch.feet) : facing != null ? facing + (H.wpn.moves && cameraMelee ? string.off : 0) : null) ?? (mag > 0.1 ? Math.atan2(mv[0], mv[1]) : ch.yaw);
    if (cameraMelee && a?.kind === 'swing' && !a.spec.shot && !a.spec.air && swingPhase(a).phase === 'windup') {
      // The body turns as the blow is drawn back, and is round before it is struck.
      const by = angleTo(a.yaw, a.onto && alive(a.onto) ? yawTo(ch.feet, a.onto.ch.feet) : wantYaw), step = Math.max(dt * C.strikeTurn, Math.abs(by) * dt / Math.max(dt, a.spec.windup - a.t - dt));
      a.yaw += clamp(by, -step, step);
    }
    const draw = () => { if (!H.armed) { H.armed = true; emit('unsheathe', { by: H.id }); return true; } return false; };
    const swingAt = (spec, step, on = null) => {
      const t = on || cb.lock || softTarget(wantYaw, !!spec.air);
      // sheathed: the blow draws the blade on its way
      if (draw()) spec = { ...spec, windup: spec.windup + C.drawTime, draw: true };
      startSwing(H, spec, step, t && (on || !cameraMelee) ? yawTo(ch.feet, t.ch.feet) : wantYaw, t);
      const yaw = H.act.yaw; if (on) H.act.onto = on;
      if (cameraMelee && W.moves && !spec.air) H.act.yaw = Math.atan2(Math.sin(ch.yaw), Math.cos(ch.yaw)); // (it turns there, above)
      if (W.planted && !spec.lunge && (step > 0 || spec.heavyBlow || leaning || H.sentT > 0) && t && Math.abs(angleTo(yaw, yawTo(ch.feet, t.ch.feet))) < 0.5
        && flatDist(H, t) - t.ch.T.radius > (spec.reach ?? W.reach) * 0.7) H.act.spec = { ...spec, lunge: C.closeUp };
      else if (W.planted && !spec.air && !spec.shot && !spec.lunge) H.act.planted = true;
      else if (spec.dash) H.act.carry = cameraMelee
        ? Math.max(0, ch.vel[0] * Math.sin(wantYaw) + ch.vel[2] * Math.cos(wantYaw))
        : hyp(ch.vel[0], ch.vel[2]);
      if (spec.air) ch.yaw = H.act.yaw;
    };
    const W = H.wpn, twoHands = turning(level, W);
    // A finisher sends them off a step: the blow after it goes after them, as one inside the string does.
    H.sentT = a?.kind === 'swing' && a.heavy ? C.linkFor : Math.max(0, (H.sentT || 0) - dt);
    // The guard button in the string is the turn; it waits in the buffer as a blow does. Out of the string it is the guard.
    if (!twoHands || (H.emberT += dt) > TURN.cool) H.embers = 0;
    H.turnT = a?.kind === 'swing' && !a.heavy || a?.kind === 'parried' ? TURN.wait : H.slipT > 0 && (!a || a.kind === 'roll') ? H.slipT : a || H.guard ? 0 : Math.max(0, (H.turnT || 0) - dt);
    if ((input.guardPressed || input.guard && !H.guardWas) && twoHands && string.n && H.turnT > 0) H.buf.turn = C.buffer;
    H.guardWas = !!input.guard;
    // The moves (chains.js): the next one is picked by the string's count and by what the hero is doing.
    const light = (s) => !s.air && !s.heavyBlow;
    const knows = (id) => moveOf(W, id, cb.chains);
    const special = (id) => (cb.chains.has(id) && H.stamina > 0 && W.arts?.[id]) || null; // what a chain makes of a bow or a staff
    H.rollT = a?.kind === 'roll' ? C.chainFor : Math.max(0, (H.rollT || 0) - dt);
    H.counterT = Math.max(0, (H.counterT || 0) - dt);
    /** Far enough into this blow's recovery for the next. */
    const linked = !!recover && !!a.spec.id && (light(a.spec) || a.spec.air && onGround || swingPhase(a).u >= C.lateLink);
    // The button let go after it was down long enough, the blow before not over: its finisher is owed.
    if (input.attackPressed || a?.kind !== 'swing') H.owed = 0;
    else if (H.attackWas && !input.attack && H.holdT >= C.chargeMin && a.spec.id && light(a.spec)) H.owed = H.holdT;
    H.attackWas = !!input.attack;
    /** The foe ahead that reels, or was parried, a step away at most: struck down once each time it does. */
    const reeling = () => {
      const m = knows('open'); if (!m) return null;
      let best = null, least = Infinity;
      for (const f of foes) {
        if (!alive(f) || f.dormant || f.gone || f.act?.spent || !['stagger', 'parried'].includes(f.act?.kind) || f.ch.mode === 'air' || Math.abs(f.ch.feet[1] - ch.feet[1]) > 1) continue;
        const d = flatDist(H, f) - f.ch.T.radius;
        if (d > m.reach + 1.2 || Math.abs(angleTo(wantYaw, yawTo(ch.feet, f.ch.feet))) > C.softArc * DEG || d >= least || !clearLine(H, f)) continue;
        best = f; least = d;
      }
      return best;
    };
    /** What a press makes now: { move, on? }, or null (it waits in the buffer). */
    const pressed = () => {
      if (!W.moves || H.buf.attack <= 0) return null;
      if (inAir) return free && !H.airSwung && knows('air') ? { move: knows('air') } : null;
      if (!onGround || !free && a.kind !== 'block' && !linked) return null;
      const on = reeling(); if (on) return { move: knows('open'), on };
      if (H.counterT > 0 && !recover && H.stamina > 0 && knows('guard')) return { move: knows('guard') };
      if (!free && !recover) return null;
      if (free && H.rollT > 0 && H.stamina > 0 && knows('roll')) return { move: knows('roll') };
      // (in a string a few steps between two blows are only steps: it takes a sprint)
      if (free && hyp(ch.vel[0], ch.vel[2]) > C.dashAt && (!string.n || input.sprint) && knows('run')) return { move: knows('run') };
      return { move: knows('a' + nextOf(string.n)) };
    };
    const strike = ({ move, on = null, ...more }) => {
      H.buf.attack = 0; H.rollT = H.counterT = H.owed = 0; H.guard = false;
      const step = move.heavyBlow ? move.step : nextOf(string.n) - 1;
      string.t = string.age = 0;
      if (!move.heavyBlow) string.n = step + 1; else if (!on) string.n = 0;
      if (on) on.act.spent = true;
      if (move.air) H.airSwung = true;
      swingAt({ ...move, ...more }, step, on);
      if (move.chain) emit('chain', { by: H.id, id: move.chain, name: move.name });
    };
    /** The finisher of a button held so long: the longer, the harder. */
    const release = (move, held) => {
      const lvl = clamp((held - C.chargeMin) / (C.chargeMax - C.chargeMin), 0, 1);
      spend(H, move.cost ?? C.heavyCost); strike({ move, dmg: move.dmg * (1 + 0.5 * lvl), lvl });
    };
    /** A blow is coming at the hero that a turn begun now would meet. */
    const threatened = () => foes.some((f) => {
      const b = f.act; if (b?.kind !== 'swing' || b.spec.shot || b.hit.has(H.id) || !alive(f)) return false;
      const till = b.spec.windup - b.t;
      return till < TURN.clash && till > -b.spec.active && flatDist(f, H) - ch.T.radius < (b.spec.reach ?? WEAPON.reach) + (b.spec.lunge || 0) * 0.12 && Math.abs(angleTo(b.yaw, yawTo(f.ch.feet, ch.feet))) < 70 * DEG;
    });
    /** The turn asked for: when the blow it turns has been struck (a blow drawn back is given up for one that comes in). */
    const turnNow = () => H.buf.turn > 0 && onGround && string.n > 0
      && (free || a.kind === 'parried' || a.kind === 'block' || linked || a.kind === 'swing' && !a.heavy && swingPhase(a).phase === 'windup' && threatened());
    const turn = () => {
      const embers = H.embers, move = turnOf(W, string.n, cb.chains, embers);
      H.buf.turn = H.embers = H.slipT = 0; H.emberT = 0;
      strike({ move });
      emit('turn', { by: H.id, id: move.id, name: move.name, embers });
    };
    // a gun aimed (SC.17): where the crosshair's line meets something, and the foe it is on
    const aimLine = (ray) => {
      const d = ray.dir; const l = Math.hypot(...d) || 1; const dir = [d[0] / l, d[1] / l, d[2] / l];
      // A shoulder camera can sit several metres behind the muzzle.
      const reach = (W.aim ? W.aim.range : W.throw.far) + (!W.aim || W.aim.lock ? Math.max(0,(ch.feet[0]-ray.from[0])*dir[0]+(ch.feet[2]-ray.from[2])*dir[2]) : 0);
      // What stands between the eye and the hero's back is not aimed at.
      const past = Math.max(0, (ch.feet[0]-ray.from[0])*dir[0]+(ch.feet[2]-ray.from[2])*dir[2] - .6);
      const hit = phys.ray(ray.from.map((v, i) => v + dir[i] * past), dir, reach - past, ch.collider, phys.throughGates);
      let dist = hit ? hit.dist + past : reach; let on = null;
      // the nearest foe the line passes through, short of the wall (the level's ray does not see the bodies)
      for (const g of foes) {
        if (!alive(g) || g.dormant || (g.obscured && !g.inBowSight)) continue;
        const up = g.ch.T.hover || 0; const f = [g.ch.feet[0], g.ch.feet[1] + up, g.ch.feet[2]]; const c = [f[0] - ray.from[0], f[1] + g.ch.T.height / 2 - ray.from[1], f[2] - ray.from[2]];
        const t = c[0] * dir[0] + c[1] * dir[1] + c[2] * dir[2];
        if (t <= 0 || t >= dist) continue;
        const q = [ray.from[0] + dir[0] * t, ray.from[1] + dir[1] * t, ray.from[2] + dir[2] * t];
        if (hyp(q[0] - f[0], q[2] - f[2]) < g.ch.T.radius + 0.15 && q[1] > f[1] - 0.1 && q[1] < f[1] + g.ch.T.height + 0.1) { dist = t; on = g; }
      }
      // An arrow that flies where it points: the crosshair is off the hand's shoulder, so the two lines must meet at
      // the right depth. That is the depth of whoever stands under the crosshair, however far above it is held.
      if (W.combo[0].shot?.free) {
        const flat = hyp(dir[0], dir[2]) || 1e-6; let side = Infinity; let depth = null; let mark = null;
        const near = (at, radius, high, id) => {
          const x = at[0] - ray.from[0]; const z = at[2] - ray.from[2];
          const t = (x * dir[0] + z * dir[2]) / flat; const s = Math.abs(x * dir[2] - z * dir[0]) / flat;
          if (t < 2 || t / flat > dist + 0.5 || s > radius + 0.5 || s > side) return;
          side = s; depth = t / flat; const y = ray.from[1] + dir[1] * depth;
          mark = id && s < radius && y > at[1] - 0.1 && y < at[1] + high ? id : null;
        };
        for (const g of foes) if (alive(g) && !g.dormant && (!g.obscured || g.inBowSight)) near([g.ch.feet[0], g.ch.feet[1] + (g.ch.T.hover || 0), g.ch.feet[2]], g.ch.T.radius, g.ch.T.height);
        for (const o of obstacles) if (o.aim && o.active) near(o.at, o.radius, o.height, o.id);
        const far = depth ?? dist;
        return { point: ray.from.map((v, i) => v + dir[i] * far), on, mark, wall: !on && !mark && hit?.tag === 'fort' && dist < 14, yaw: Math.atan2(dir[0], dir[2]), pitch: Math.asin(clamp(dir[1], -1, 1)) };
      }
      // Physical weak points use the same volume as the flying tip. Keep
      // the aim point inside it so gravity compensation converges there.
      if (W.combo[0].shot) {
        const delta = dir.map(v=>v*dist);
        let nearest = 1, spot;
        for (const o of obstacles) if (o.aim && o.active) {
          const t = contact(ray.from,delta,o.at,o.radius,o.height);
          if (t < nearest) { nearest=t; spot=o; }
        }
        if (spot) {
          const [x,y,z]=spot.at;
          return { point:[x,y+spot.height/2,z], mark:spot.id,
            yaw:Math.atan2(dir[0],dir[2]), pitch:Math.asin(clamp(dir[1],-1,1)) };
        }
      }
      const point = [ray.from[0] + dir[0] * dist, ray.from[1] + dir[1] * dist, ray.from[2] + dir[2] * dist];
      return { point, on, yaw: Math.atan2(dir[0], dir[2]), pitch: Math.asin(clamp(dir[1], -1, 1)) };
    };
    const press = pressed();
    if (H.freeze <= 0 && a?.kind !== 'down') {
      if (H.buf.roll > 0 && onGround && H.stamina > 0 && (free || recover || a.kind === 'charge' || a.kind === 'aim' || a.kind === 'block' || level.turns && a.kind === 'hurt' && a.t >= TURN.shake)) {
        H.buf.roll = H.buf.attack = 0; H.guard = false; spend(H, C.rollCost);
        // the roll goes where the stick points (with no stick: straight ahead), carrying the speed that way
        const yaw = mag > 0.1 ? Math.atan2(mv[0], mv[1]) : ch.yaw;
        const carried = Math.max(0, ch.vel[0] * Math.sin(yaw) + ch.vel[2] * Math.cos(yaw));
        H.act = { kind: 'roll', t: 0, yaw, v0: Math.max(C.rollSpeed, carried + C.rollBoost), v1: Math.max(C.rollSpeed * 0.35, Math.min(carried, ch.T.sprint)) };
        emit('roll', { by: H.id });
      } else if (W.aim && a?.kind === 'aim') {
        // raised (W.aim): the crosshair's line followed; attack held draws, let go it flies; the other hand's button
        // let go, it comes down. A press and its release between two steps are a pull all the same.
        if (input.aim) { a.line = aimLine(input.aim); a.yaw = a.line.yaw; a.pitch = a.line.pitch; }
        const pull = !!(input.attack || input.attackPressed);
        H.buf.attack = 0;
        if (H.reloadT > 0) {
          if (input.attackPressed && !W.draw) emit('dry', { by: H.id, spent: false });
          if (!input.guard && !pull) H.act = null;
        } else if (pull && a.t >= C.aimRaise) {
          if (!a.draw && W.draw) emit('drawBow', { by: H.id });
          a.draw = (a.draw || 0) + dt * (a.quick || 1);
        } else if (a.draw > 0) {
          const u = W.draw ? clamp(a.draw / W.draw, 0, 1) : 1; a.draw = 0;
          if (u >= C.slack) {
            const f = W.draw ? (u * u + 2 * u) / 3 : 1; const s = W.combo[0].shot; const line = a.line;
            const shot = f === 1 ? s : { ...s, dmg: s.dmg * Math.max(0.25, f), knock: s.knock * f, poise: s.poise * f, speed: s.speed * (0.25 + 0.75 * f) };
            H.act = null;
            startSwing(H, { ...W.combo[0], shot }, 0, line ? line.yaw : a.yaw, W.draw ? null : line?.on || null);
            H.act.pull = u; ch.yaw = H.act.yaw;
            H.act.aimAt = line ? line.point : [ch.feet[0] + Math.sin(a.yaw) * 20, ch.feet[1] + ch.T.height * .8, ch.feet[2] + Math.cos(a.yaw) * 20];
            H.act.pitch = line ? line.pitch : 0;
          } else if (!input.guard) H.act = null;
        } else if (!input.guard && !pull) H.act = null;
      } else if (W.aim && free && input.guard && ch.mode !== 'pull') {
        // from the ground, crouched or in the air; after a shot it is still up
        if (!H.wasAiming) draw();
        H.buf.attack = 0;
        const quick = H.rollT > 0 && W.draw && special('roll');
        if (quick) emit('chain', { by: H.id, id: 'roll', name: quick.name });
        H.act = { kind: 'aim', ...(quick ? { quick: quick.quick } : {}), t: H.wasAiming ? C.aimRaise : 0, draw: 0, yaw: lockYaw ?? viewYaw ?? ch.yaw, pitch: 0 };
      } else if (W.aim && free && H.buf.attack > 0 && onGround) {
        H.buf.attack = 0; swingAt(W.bash, 0);
      } else if (W.cast && free && (H.buf.attack > 0 || input.attack) && (onGround || inAir)) {
        if (H.reloadT <= 0) {
          const pressed = H.buf.attack > 0; H.buf.attack = 0;
          if (H.stamina < W.cost * (H.castCost || 1) * .5) { if (pressed) emit('dry', { by: H.id, spent: true }); }
          else {
            draw(); spend(H, W.cost * (H.castCost || 1));
            const to = castAt(W, wantYaw, cb.lock ? null : input.aim);
            const big = special('finish'), last = H.casts || (H.casts = { n: 0, at: -9 });
            last.n = big && time - last.at <= big.within ? last.n + 1 : 1; last.at = time;
            const burst = big && last.n > big.after;
            if (burst) { last.n = 0; emit('chain', { by: H.id, id: 'finish', name: big.name }); }
            startSwing(H, burst ? { ...W.combo[0], shot: big.shot } : W.combo[0], 0, to.yaw, to.on || null); ch.yaw = to.yaw;
            const p = to.on ? to.on.ch.feet.map((v, i) => i === 1 ? v + (to.on.ch.T.hover || 0) + to.on.ch.T.height * .6 : v) : to.point;
            H.act.aimAt = p; H.act.pitch = Math.atan2(p[1] - ch.feet[1] - ch.T.height * .8, Math.max(.5, hyp(p[0] - ch.feet[0], p[2] - ch.feet[2])));
          }
        }
      } else if (turnNow()) turn();
      else if (press) strike(press);
      else if (!twoHands && H.owed && linked && H.stamina > 0) release(finisherOf(W, string.n, cb.chains), H.owed);
      else if (W.moves && !twoHands && onGround && input.attack && (free ? H.holdT >= C.chargeMin : recover && light(a.spec) && H.holdT >= C.chargeAfter)) {
        // kept down: the finisher of the blow just struck is wound up, and let go when the button is
        draw(); H.act = { kind: 'charge', t: H.holdT, yaw: ch.yaw, spec: finisherOf(W, string.n, cb.chains) };
      } else if (a?.kind === 'charge') {
        a.t = H.holdT;
        // raised to be thrown (a.up): it turns to the crosshair's line as an aimed shot does
        a.up = !!W.throw && !closeBy(W);
        if (a.up && !cb.lock && input.aim) { const line = aimLine(input.aim); a.yaw = line.yaw; a.pitch = line.pitch; }
        if (!a.ready && a.t >= C.chargeMin) { a.ready = true; emit('beat', { by: H.id }); } // it can be let go
        if (!W.moves || W.moves[a.spec.id] !== a.spec) H.act = null; // the weapon changed in the hand
        else if (!input.attack) {
          if (W.throw && H.holdT >= C.chargeMin && H.stamina > 0 && !closeBy(W)) {
            // the weapon's own throw, not the heavy blow: at whom it is locked on or the crosshair is on, else where that points
            const line = !cb.lock && input.aim ? aimLine(input.aim) : null;
            const at = line ? line.on || null : throwTarget(W), yaw = at ? yawTo(ch.feet, at.ch.feet) : line ? line.yaw : ch.yaw;
            spend(H, C.heavyCost);
            const n = ++throws;
            ch.yaw = yaw; H.act = { kind: 'hurl', t: 0, dur: C.hurlTime, yaw };
            fire(H, { ...W.throw, thrown: { weapon: H.wpnId, n } }, at, at ? null : line ? line.point
              : [ch.feet[0] + Math.sin(yaw) * W.throw.range, ch.feet[1] + .1, ch.feet[2] + Math.cos(yaw) * W.throw.range]);
            emit('throw', { by: H.id, weapon: H.wpnId, n });
            cb.setWeapon(bareId);
          } else if (H.holdT >= C.chargeMin && H.stamina > 0) release(a.spec, H.holdT);
          else H.act = null;
        }
      }
    }
    H.wasAiming = sighting();
    // a press waits out what the hero is in the middle of, then for a moment more
    const busy = H.freeze > 0 || W.moves && (H.act?.kind === 'roll' || H.act?.kind === 'swing' && swingPhase(H.act).phase !== 'recover');
    if (!busy) { H.buf.attack = Math.max(0, H.buf.attack - dt); H.buf.roll = Math.max(0, H.buf.roll - dt); H.buf.jump = Math.max(0, (H.buf.jump || 0) - dt); H.buf.turn = Math.max(0, (H.buf.turn || 0) - dt); }
    // A committed strike stays planted. After its active frames a directional
    // release can end the tail of a light recovery, without stealing a buffered
    // combo, block, roll, charge or changing the facing of the swing.
    if (level.line?.reactionGuard && onGround && H.act === a && recover && a.planted &&
        light(a.spec) && mag > .1 && !input.attack && !input.guard && H.freeze <= 0 &&
        H.buf.attack <= 0 && H.buf.roll <= 0 && swingPhase(a).u >= .4) H.act = null;
    // a jump leaves a light blow's recovery as a roll does; one asked for while it was struck is made now
    const hop = H.buf.jump > 0 && onGround && H.act === a && linked && !input.guard && H.freeze <= 0;
    if (hop) { H.act = null; H.buf.jump = 0; }
    // the guard: held, on the ground, doing nothing else (it cuts a light blow's recovery short); it draws the blade
    const cuts = H.act?.kind === 'swing' && light(H.act.spec) && swingPhase(H.act).phase === 'recover';
    const guardNow = !!input.guard && !(H.buf.turn > 0) && !W.aim && onGround && (!H.act || H.act.kind === 'block' || cuts);
    if (guardNow && cuts) H.act = null;
    if (guardNow && !H.guard) { H.guardT = 0; H.parryOk = H.guardDown >= C.guardRest; H.guardYaw = ch.yaw; draw(); }
    if (guardNow) { H.guardT += dt; H.guardDown = 0; } else { H.guardDown += dt; }
    H.guard = guardNow;
    // the blade goes away after a calm spell, and at once for climbing, hanging and swimming
    const fighting = !!cb.lock || foes.some((g) => g.aware && alive(g));
    H.calmT = H.act || H.guard || fighting ? 0 : H.calmT + dt;
    const handsBusy = ch.mode === 'hang' || ch.mode === 'climb' || ch.mode === 'swim' || ch.mode === 'pull' || (ch.mode === 'mantle' && ch.mantle?.kind === 'climbUp');
    if (H.armed && !H.act && (H.calmT > C.sheatheAfter || handsBusy)) { H.armed = false; emit('sheathe', { by: H.id }); }

    const gunUp = sighting();
    const base = {
      move: mv, jump: input.jump, jumpPressed: (hop || !!input.jumpPressed) && (!H.act || H.act.kind === 'aim') && !H.guard,
      // a gun up (or its shot) keeps the crouch: aimed and fired from a crouch (SR.2)
      crouch: !!input.crouch && (!H.act || gunUp) && !H.guard, crouchPressed: !!input.crouchPressed && (!H.act || gunUp),
      sprint: !!input.sprint, walk: !!input.walk,
    };
    if (H.freeze > 0) return { ...base, move: [0, 0], jumpPressed: false, drive: { vel: [0, 0] } };
    const ai = actIntent(H);
    if (cameraMelee && ai?.drive && H.act?.kind === 'swing' && !W.planted && !H.act.spec.air && !H.act.spec.shot && !H.act.spec.chain && mag > 0.1) {
      const { yaw, vel } = ai.drive;
      const forward = mv[0] * Math.sin(yaw) + mv[1] * Math.cos(yaw);
      // Sidesteps and retreat keep their direction. Never convert a backwards
      // sprint into a forward dash or double the speed of a forward lunge.
      const pace = Math.min(1, mag) * ch.T.strafe * (H.act.heavy ? 0.55 : 0.82);
      const push = Math.max(0, forward / mag) * Math.max(0, hyp(...vel) - pace);
      const vx = mv[0] / mag * pace + Math.sin(yaw) * push;
      const vz = mv[1] / mag * pace + Math.cos(yaw) * push;
      ai.drive.vel = groundAhead(H, Math.atan2(vx, vz), Math.max(0.2, hyp(vx, vz) * 0.12)) ? [vx, vz] : [0, 0];
      H.act.strafe = true;
    }
    // a shot or a cast does not root the feet
    const loosed = H.act?.kind === 'swing' && H.act.aimAt && (W.aim || W.cast);
    if (loosed) return { ...base, speedCap: loosed.speed, sprint: false, face: H.act.yaw, jumpPressed: false };
    if (ai) return { ...base, ...ai, jumpPressed: false };
    if (H.act?.kind === 'charge') return { ...base, speedCap: C.chargeSpeed, face: lockYaw ?? (H.act.up ? H.act.yaw : facing != null ? wantYaw : H.act.yaw), jumpPressed: false };
    if (H.act?.kind === 'hurl') return { ...base, speedCap: C.chargeSpeed, face: H.act.yaw, jumpPressed: false };
    // aiming a gun: slow on the feet, facing where the crosshair is
    if (H.act?.kind === 'aim') return { ...base, speedCap: W.aim.speed, sprint: false, face: H.act.yaw };
    if (H.guard) return { ...base, speedCap: H.shield?.speed || C.guardSpeed, face: lockYaw ?? viewYaw ?? H.guardYaw, sprint: false };
    if (lockYaw != null && !input.sprint) return { ...base, face: lockYaw };
    if (viewYaw != null) return { ...base, face: viewYaw, faceFree: true }; // looking round is not strafing: full speed
    return base;
  }

  // ------------------------------------------------------------ the foes

  /** Ground ahead to step onto (not a drop, not water)? */
  function safeAhead(f, dir) {
    const p = f.ch.feet; const r = f.ch.T.radius + 0.45;
    const at = [p[0] + dir[0] * r, p[1] + 0.6, p[2] + dir[1] * r];
    // One that flies is lifted over a tower (phys.flyOver): from up there the ground beyond is no cliff.
    const over = f.ch.overBodies ? phys.flyOver?.(p, f.ch.T.radius + 1.1) : null;
    const step = f.ch.overBodies ? over > p[1] - 1 ? 7 : 3.6 : 1.6;
    const hit = phys.ray(at, [0, -1, 0], step+.4, f.ch.collider);
    return !!hit && hit.dist < step && phys.waterAt([at[0], p[1] + 0.2, at[2]]) == null;
  }

  /** A line over its head (sense.js lines), for the screen. */
  function say(f, state) { const text = lineFor(f.def, state, f.rand, S); if (text) f.say = { text, t: time }; return text; }
  /** A guard's mind changes (sense.js): what it says, for the screen and the tests. */
  function setMind(f, m, line = m) {
    if (f.mind === m) return;
    f.mind = m; f.mindT = 0;
    emit('mind', { by: f.id, mind: m, text: line ? say(f, line) : '' });
  }
  /**
   * A guard that does not know where the hero is: what it does about what it heard (or half saw), as its
   * mind goes look → check → search → back (sense.js). Null: nothing to do about it (its post, its rounds).
   */
  function mindThink(f, dt, go, homeD, goTo = null) {
    const ch = f.ch; f.mindT += dt;
    if ((f.mind === 'calm' || f.mind === 'back') && f.sus >= C.suspect && f.heard) setMind(f, 'look');
    if (f.mind === 'look') {
      if (f.sus >= S.checkAt) setMind(f, 'check');
      else if (f.mindT > S.look || f.sus < C.suspect * 0.5) { f.suspected = false; setMind(f, 'back', null); }
    }
    const to = f.heard ? [f.heard[0] - ch.feet[0], f.heard[2] - ch.feet[2]] : [0, 0];
    const far = hyp(to[0], to[1]);
    if (f.mind === 'look') return { move: [0, 0], face: Math.atan2(to[0], to[1]) };
    if (f.mind === 'check') {
      // over to the spot, slowly; stuck on the way (a drop, water), it searches from where it is
      if (far > 1.2 && f.mindT < 10) {
        const extra = { speedCap: f.def.speed * (f.longSearch ? 0.8 : S.checkSpeed) };
        const it = goTo ? goTo(f.heard, extra) : go(to, extra); // by the map, round a wall (behave.js)
        if (it.move[0] || it.move[1] || f.mindT < 1) return it;
      }
      f.searchYaw = far > 0.3 ? Math.atan2(to[0], to[1]) : ch.yaw; setMind(f, 'search');
    }
    if (f.mind === 'search') {
      if (far > 2.5) { setMind(f, 'check', null); return null; } // something new, elsewhere: over there
      if (f.mindT > (f.longSearch ? S.searchLost : S.search)) {
        f.longSearch = false; f.sus = 0; f.suspected = false; f.edgyT = S.edgy; setMind(f, 'back');
      } else return { move: [0, 0], face: f.searchYaw + Math.sin(f.mindT * 1.1) * S.sweep };
    }
    if (f.mind === 'back' && (homeD < 0.8 || f.patrol?.length)) setMind(f, 'calm', null);
    return null;
  }

  /** A guard on watch, not after the hero, that sees something wrong (a body, a chest left open) goes to look, edgy. */
  function noticeClues(f) {
    if (!clues.length || f.asleep) return;
    const ch = f.ch;
    for (const c of clues) {
      if (c.seen.has(f.id)) continue;
      const to = [c.at[0] - ch.feet[0], c.at[2] - ch.feet[2]]; const d = hyp(to[0], to[1]);
      if (d > S.clueSee * Math.max(S.clueDark, cb.lightAt(c.at)) * (f.edgyT > 0 ? S.edgyEye : 1)) continue; // a body is seen in the dark too, nearer
      if (d > 1.5 && Math.abs(angleTo(ch.yaw, Math.atan2(to[0], to[1]))) > C.cone * DEG) continue;
      if (!openTo(f, [c.at[0], c.at[1] + 0.4, c.at[2]])) continue;
      c.seen.add(f.id);
      f.sus = Math.max(f.sus, S.checkAt + 0.1); f.heard = [...c.at]; f.edgyT = S.edgy; f.suspected = true;
      f.mind = 'look'; setMind(f, 'check', c.kind === 'body' || c.kind === 'chest' || c.kind === 'door' ? c.kind : 'clue');
      emit('clue', { by: f.id, kind: c.kind, id: c.id });
      if (c.kind === 'body') {
        // a body: the others near come to look too, on their guard
        for (const g of foes) {
          if (g === f || !alive(g) || !g.watch || g.aware || g.asleep || flatDist(f, g) > S.clueAlert) continue;
          c.seen.add(g.id); g.sus = Math.max(g.sus, S.checkAt + 0.05); g.heard = [...c.at]; g.edgyT = S.edgy; g.suspected = true;
          if (g.mind !== 'check') { g.mind = 'look'; setMind(g, 'check'); }
        }
      }
      return;
    }
  }

  function foeThink(f, dt) {
    const ch = f.ch; const def = f.def;
    if (f.asleep) return { move: [0, 0], drive: { vel: [0, 0] } };
    if (f.casting?.t > 0 && !f.act && !(f.dazed > 0)) return { move: [0, 0], face: ch.yaw };
    // dazed (a creature worn down; any foe that stuns caught in a blast: react.js): it stands where it is for a while
    if (f.dazed > 0) {
      f.dazed -= dt; f.act = null;
      if (f.dazed <= 0 && f.wakeHp) {
        f.hp = Math.min(f.hpMax, Math.max(f.hp, f.wakeHp));
        f.wakeHp = 0;
      }
      return { move: [0, 0], drive: { vel: [0, 0] } };
    }
    f.cool -= dt; f.retreat -= dt; if (f.edgyT > 0) f.edgyT -= dt;
    const heroUp = alive(H);
    const toHero = [H.ch.feet[0] - ch.feet[0], H.ch.feet[2] - ch.feet[2]];
    const dist = hyp(toHero[0], toHero[1]);
    const homeD = hyp(f.home[0] - ch.feet[0], f.home[2] - ch.feet[2]);
    const heroFromHome = hyp(H.ch.feet[0] - f.home[0], H.ch.feet[2] - f.home[2]);
    const yawH0 = Math.atan2(toHero[0], toHero[1]);
    if (f.watch) {
      // on guard: what it sees in its cone (farther in the light, less of a crouch), what it hears
      if (f.tired > 0) f.tired -= dt;
      if (!f.aware && def.notice && heroUp && !(f.tired > 0)) {
        const rain = level.weather === 'storm' && !(cb.flash > 0) ? C.stormSeen : 1;
        const inHide = hideAt(H.ch.feet); const hid = inHide && H.ch.crouch; // in a bush, the hay (SQ.8)
        const high = H.ch.feet[1] - ch.feet[1] > S.highUp; // up on a roof, a tree: it seldom looks up
        const range = hid ? S.hideNear : def.notice * (f.seeMul || 1) * (H.stealth || 1) * (f.edgyT > 0 ? S.edgyEye : 1) * rain * cb.lightAt(H.ch.feet) * (H.ch.crouch ? def.crouchSeen ?? C.crouchSeen : 1) * (inHide ? S.hideStand : 1) * (high ? S.highSeen : 1);
        const off = Math.abs(angleTo(ch.yaw, yawH0));
        const inCone = off < C.cone * DEG;
        const close = !hid && dist < C.nearSeen * (H.ch.crouch ? 0.6 : 1) && off < (C.behind - 5) * DEG; // at its side it feels you, not behind
        const seen = (close || (inCone && dist < range)) && canSee(f, H);
        const smelt = def.smell && dist < def.smell && canSee(f, H);
        if (smelt) { f.sus += dt * C.susUp * 2.5; f.heard = [...H.ch.feet]; } else if (seen) {
          f.sus += dt * C.susUp * (1 + 3 * Math.max(0, 1 - dist / Math.max(range, 1))) * (close ? 3 : 1);
          f.heard = [...H.ch.feet];
        } else f.sus = Math.max(f.mind === 'check' || f.mind === 'search' ? C.suspect : 0, f.sus - dt * C.susDown);
        if (f.sus >= C.suspect && !f.suspected) { f.suspected = true; emit('suspect', { by: f.id }); }
        if (f.sus < C.suspect * 0.5) f.suspected = false;
        if (f.sus >= 1) { f.aware = true; f.spottedT = 0; f.cool = Math.max(f.cool, 0.5 + f.rand() * 0.5); emit('spotted', { by: f.id }); say(f, 'spotted'); }
      }
      // sure: it shouts; if it is still on its feet after a moment, the alarm goes up
      if (f.aware && !cb.alarm) {
        f.spottedT += dt;
        if (def.bark && !f.barked) { f.barked = true; f.barkT = 0; emit('bark', { by: f.id, wild: !!f.dayWatch }); }
        if (f.spottedT > (def.bark ? 0.3 : C.alarmAfter)) { if (f.dayWatch) alertNear(f); else raiseAlarm(f); }
      }
      if (!f.aware) { f.barked = false; f.toldNear = false; }
      if (!f.aware) noticeClues(f);
    } else if (!f.aware && def.notice && heroUp && dist < def.notice && canSee(f, H)) {
      // noticing: in range and in sight; a foe that notices wakes those near it
      f.aware = true; f.cool = Math.max(f.cool, 0.4 + f.rand() * 0.6);
      for (const g of foes) if (g !== f && !g.aware && alive(g) && g.def.notice && !g.watch && flatDist(f, g) < 10) { g.aware = true; g.cool = 0.6 + g.rand(); }
    }
    if (f.aware) {
      f.unseen = canSee(f, H) ? 0 : f.unseen + dt;
      if (f.unseen === 0) f.heard = [...H.ch.feet];
      // lost: an alarmed guard keeps looking much longer; then it goes to where it saw the hero last
      // A blow is remembered: shot from afar it comes that far. A beast of the field keeps to its country (leash).
      const cross = time - (f.struckT ?? -99) < 8;
      const far = def.leash ? homeD > def.leash || (heroFromHome > def.leash * 1.3) : !f.watch && heroFromHome > Math.max((def.notice || 10) * 2, cross ? 40 : 0);
      if (far && def.leash) { f.aware = false; f.sus = 0; f.tired = 5; f.mind = 'calm'; f.prey = null; }
      else if (!heroUp || far || f.unseen > (cb.alarm ? 14 : cross ? 9 : 5)) {
        f.aware = false;
        if (f.watch && heroUp) { f.sus = 0.7; f.lookT = 0; f.longSearch = true; f.mind = 'look'; setMind(f, 'check', 'lost'); }
      }
    }

    const yawH = Math.atan2(toHero[0], toHero[1]);

    if (f.act) {
      // a swing tracks the hero through most of its windup, then commits
      const a = f.act;
      const yawT = f.prey && a.target === f.prey ? yawTo(ch.feet, a.target.ch.feet) : yawH;
      if (a.kind === 'swing' && !a.directed && swingPhase(a).phase === 'windup' && swingPhase(a).u < 0.7) a.yaw += clamp(angleTo(a.yaw, yawT), -4 * dt, 4 * dt);
      if (a.kind === 'shoot' && !a.fired) a.yaw += clamp(angleTo(a.yaw, yawT), -5 * dt, 5 * dt);
      // a combo goes on into its next blow
      if (a.kind === 'swing' && !a.directed && swingPhase(a).phase === 'recover' && def.attacks && a.step + 1 < def.attacks.length && !a.chained) {
        a.chained = true; startSwing(f, slow(def.attacks[a.step + 1]), a.step + 1, yawH, H);
      }
      return actIntent(f) || { move: [0, 0] };
    }
    if (def.rooted || def.still || (!def.speed && !def.attacks)) return { move: [0, 0] }; // still: a stage's (stage.js): stands and takes it
    // a module's walk (mods/line.js, SG.1: a way to walk to a kept thing): it says where, or null to fight as usual;
    // where it says it walks by the map, as any walker (behave.js goTo)
    if (f.steer) {
      const feet = ch.feet;
      const it = f.steer(f, dt, (dir, extra) => behave.goTo(f, [feet[0] + dir[0], feet[1], feet[2] + dir[1]], extra, dt), dist);
      if (it?.slash!=null && def.attacks?.length && f.cool<=0) {
        startSwing(f,slow(def.attacks[0]),0,it.slash,null);
        f.act.directed=true;
        const [lo,hi]=def.cooldown || [1,1];
        f.cool=lo+f.rand()*(hi-lo);
        return actIntent(f);
      }
      if (it?.engage) {
        // A defending companion can tie up a soldier, but only a real
        // combat swing (same wind-up, arc, reach, cover) can hurt it.
        const t=it.engage, yaw=yawTo(ch.feet,t.ch.feet);
        if (f.cool<=0 && Math.cos(ch.yaw-yaw)>.65) {
          startSwing(f,slow(def.attacks[0]),0,yaw,t);
          f.cool=def.cooldown[0]+f.rand()*(def.cooldown[1]-def.cooldown[0]);
          return actIntent(f);
        }
        return {move:[0,0],face:yaw};
      }
      if (it) return it;
    }
    // what it does now: its behaviour (behave.js), a few states written as data
    f.homeD = homeD;
    const prey = f.aware ? preyOf(f) : H;
    if (prey !== H) {
      const to = [prey.ch.feet[0] - ch.feet[0], prey.ch.feet[2] - ch.feet[2]];
      return behave.think(f, { toHero: to, dist: hyp(to[0], to[1]), yawH: Math.atan2(to[0], to[1]), heroUp: true, prey }, dt);
    }
    return behave.think(f, { toHero, dist, yawH, heroUp, prey: H }, dt);
  }

  /**
   * Where a foe walks (a direction), made safe and kept from the others: it does not step off a drop or into
   * water (safeAhead), and the bodies near it push it aside so a crowd spreads instead of pressing into one
   * (behave.js BEHAVE.crowd).
   */
  function goDir(f, dir, extra = {}) {
    const l = hyp(dir[0], dir[1]);
    if (l < 1e-3) return { move: [0, 0], ...extra };
    let d = [dir[0] / l, dir[1] / l];
    const B = BEHAVE; let px = 0; let pz = 0;
    for (const g of f.agent?.used ? [] : foes) { // (one of a crowd is steered apart by it: behave.js)
      if (g === f || g.gone || !alive(g) || g.ch.overBodies !== f.ch.overBodies) continue;
      const dx = f.ch.feet[0] - g.ch.feet[0]; const dz = f.ch.feet[2] - g.ch.feet[2];
      const gap = f.ch.T.radius + g.ch.T.radius + B.crowd; const dd = hyp(dx, dz);
      if (dd >= gap || dd < 1e-3 || Math.abs(f.ch.feet[1] - g.ch.feet[1]) > 1.5) continue;
      const k = (1 - dd / gap) * B.push; px += dx / dd * k; pz += dz / dd * k;
    }
    if (px || pz) {
      // never pushed back the way it came: only aside, and on
      const along = px * d[0] + pz * d[1];
      if (along < 0) { px -= along * d[0]; pz -= along * d[1]; }
      const nx = d[0] + px; const nz = d[1] + pz; const nl = hyp(nx, nz);
      if (nl > 1e-3) d = [nx / nl, nz / nl];
    }
    return { move: safeAhead(f, d) ? d : [0, 0], speedCap: f.def.speed, ...extra };
  }

  /** One standing pressed against others steps aside, slowly, till there is room (behave.js BEHAVE.crowd). */
  function makeRoom(f) {
    let px = 0; let pz = 0;
    for (const g of foes) {
      if (g === f || g.gone || !alive(g) || g.ch.overBodies !== f.ch.overBodies) continue;
      const dx = f.ch.feet[0] - g.ch.feet[0]; const dz = f.ch.feet[2] - g.ch.feet[2]; const dd = hyp(dx, dz);
      const gap = f.ch.T.radius + g.ch.T.radius + BEHAVE.crowd * 0.8;
      if (dd >= gap || Math.abs(f.ch.feet[1] - g.ch.feet[1]) > 1.5) continue;
      if (dd < 1e-3) { px += Math.sin(f.rand() * 6.3); pz += Math.cos(f.rand() * 6.3); continue; }
      px += dx / dd * (1 - dd / gap); pz += dz / dd * (1 - dd / gap);
    }
    const l = hyp(px, pz);
    if (l < 0.05) return {};
    const d = [px / l, pz / l];
    return safeAhead(f, d) ? { move: d, speedCap: Math.min(f.def.speed, 1.2) } : {};
  }

  // what anything that walks does (behave.js): its states, as data; the fight tells it what it can do
  const navHub = navs(phys);
  const behave = createBehave({
    atOnce: (f) => (level.turns && H.viewYaw != null && Math.abs(angleTo(H.viewYaw, yawTo(H.ch.feet, f.ch.feet))) > TURN.behind * DEG ? 1 : 2), // how many may strike at a time, this one with them
    H, foes, emit, alive, canSee, flatDist, startSwing, slow, actIntent, swingPhase, rage, go: goDir, nav: navHub,
    mind: (f, dt, go, homeD, goTo) => mindThink(f, dt, go, homeD, goTo),
    showStates: false, now: () => time, // (the stage reads doingOf instead: cb.minds)
    bodyOf: (f) => ({ radius: f.ch.T.radius, height: f.ch.T.height, stepUp: f.ch.T.stepUp ?? 0.35, maxSlope: f.ch.T.maxSlope ?? 46 }),
  });
  cb.order = (ids, at) => behave.order(ids, at, cb.allies);
  cb.nav = navHub; cb.phys = phys; // (what puts things down asks them: place.js)
  cb.clearLine = clearLine;
  cb.shieldFaces = shieldFaces;
  // Reserve identities only. A following ally gets a non-blocking sensor on arrival.
  cb.addAlly = ({ id, type, hp, speed }) => {
    const kind = foeKind(type, level);
    if (!kind || fighters.some((g) => g.id === id)) throw new Error(`伙伴编号重复或种类不存在：${id} / ${type}`);
    const def = { ...kind, hp, speed, critter: false, rooted: false, still: false, rage: null, phases: null };
    const ch = createCharacter(phys, { pos: level.spawn, tune: colliderOf(def, bodiesOf(level.bodies)), dormant:true, sensor:true });
    if (hasProp({ def }, 'flies')) ch.overBodies = true;
    const f = makeFighter({ id, type, side: 'ally', ch, def, home: [...level.spawn], homeYaw: 0, n: fighters.length, behave: 'soldier' });
    sleep(f); cb.allies.push(f);
    return f;
  };

  // ------------------------------------------------------------ arrows

  let throws = 0;
  // A world object (e.g. portable cover) can also intercept a shot. The
  // caller owns its lifetime and any game-specific effect at the impact.
  let serial = 0;
  const obstacles = cb.projectileTargets = new Set();
  cb.launch = ({ from, origin, pivot, target, point, spec, accepts, impact }) => {
    const c = target?.ch;
    const end = point || [c.feet[0], c.feet[1] + (c.T.hover || 0) + c.T.height*.6, c.feet[2]];
    // An arrow loosed by hand (free) leaves along the line it was pointed: its fall is the archer's to judge.
    const vel = shotVelocity(origin,end,spec.speed,spec.free ? 0 : spec.grav,point ? null : c.vel);
    const ar = { id:++serial, aimed:!!(from.wpn?.aim || from.wpn?.cast), pos:[...origin], vel, t:0, from, spec, accepts, impact, stuck:-1 };
    // Check the short distance between the hand/axle and the tip too.
    // Pushing a long bow through a wall must never bypass its collision.
    if (pivot) {
      const d=origin.map((x,i)=>x-pivot[i]), len=Math.hypot(...d);
      const wall=len>.001 && shotRay(from)(pivot,d.map(x=>x/len),len,from.ch?.collider);
      if (wall) { ar.pos=wall.point; ar.stuck=0; }
    }
    arrows.push(ar);
    emit('shoot', { by:from.id, projectile:ar.id, to:target?.id, ball:from === H && !spec.grav && !spec.orb, elem:spec.elem, orb:spec.orb, at:ar.pos,
      direction:[...ar.vel], pierce:!!spec.pierce });
    if (ar.stuck>=0) {
      if (spec.thrown) dropThrown(ar,ar.pos);
      emit('arrowStuck',{ projectile:ar.id, by:from.id, at:ar.pos, elem:spec.elem, orb:!!spec.orb });
      if (spec.splash) burst(ar);
    }
    return ar;
  };

  function fire(f, s, at = f === H ? null : H, point = null) {
    const yaw = f.act?.yaw ?? f.ch.yaw;
    const o = [f.ch.feet[0] + Math.sin(yaw)*.4, f.ch.feet[1] + f.ch.T.height*.8, f.ch.feet[2] + Math.cos(yaw)*.4];
    const target = at && alive(at) ? at : null;
    // An empty reticle aims at the point under it. On a body, the bow
    // compensates for motion measured at release. A later turn can evade.
    if (target && s.lead) point = null;
    if (!point && !target) point = [o[0]+Math.sin(yaw)*20, o[1], o[2]+Math.cos(yaw)*20];
    // What the bow is dipped in, or the staff is set to (field.js).
    if (f === H) s = cb.infuse?.(s) || s;
    cb.launch({ from:f, origin:o, pivot:[f.ch.feet[0],o[1],f.ch.feet[2]], target, point, spec:s });
  }

  // The hero's own shots carry what is worn (modifiers.js: rangedMul, elementMul) and the element's edge.
  const shotOf = (s, strong = 1) => {
    const k = (H.rangedMul || 1) * (s.elem ? (H.elementMul || 1) * strong : 1);
    return k === 1 ? s : { ...s, dmg: s.dmg * k };
  };
  // A bolt that bursts: those close to where it ended, but for the one it struck.
  function burst(ar, but = null) {
    const { r, dmg } = ar.spec.splash, at = but ? but.ch.feet : ar.pos;
    for (const g of fighters) {
      if (g === but || !validTarget(g, ar) || g.obscured || Math.abs(g.ch.feet[1] - at[1]) > 2.4) continue;
      if (hyp(g.ch.feet[0] - at[0], g.ch.feet[2] - at[2]) > r + g.ch.T.radius) continue;
      land(ar.from, g, shotOf({ ...ar.spec, dmg, knock: 1.5 }, ar.spec.elem && cb.matchup?.(ar.spec.elem, g) || 1), at, { arrow: true });
    }
  }

  const validTarget = (g,ar) => alive(g) && !g.dormant && !friendly(g,ar.from)
    && !ar.passed?.has(g) && (!ar.accepts || ar.accepts(g));
  function arrowLands(ar,g,from) {
    let result;
    if (ar.impact) result = ar.impact(g,from,ar);
    // The ward stops ordinary shots independently of their appearance.
    // A hurled weapon still lands as a physical weapon and can be recovered.
    else if (g.arrowWard && !ar.spec.thrown) {
      result = 'block';
      emit('bounced',{ by:ar.from.id, to:g.id, ward:g.arrowWard, text:g.arrowWard+' · 用近战破除' });
    } else {
      const strong = ar.spec.elem && cb.matchup?.(ar.spec.elem, g) || 1;
      if (strong > 1) emit('counter', { by: ar.from.id, to: g.id, elem: ar.spec.elem, orb: !!ar.spec.orb });
      result = land(ar.from,g,ar.from === H ? shotOf(ar.spec, strong) : ar.spec,from,{arrow:true});
    }
    if (ar.spec.splash && result !== 'dodge') burst(ar, g);
    if (result !== 'dodge') {
      emit('arrowHit',{ projectile:ar.id, by:ar.from.id, to:g.id, at:ar.pos, result, elem:ar.spec.elem, orb:!!ar.spec.orb });
      if (ar.spec.thrown) dropThrown(ar,g.ch.feet);
    }
    return result;
  }

  const dropThrown = (ar, at) => { if (!ar.dropped) { ar.dropped = true;
    // never past the edge of the map, where nobody can go and fetch it
    // out of what it struck and down to the floor below, where a hand can reach it
    const p = [...at], b = level.bounds, l = Math.hypot(...ar.vel) || 1;
    if (ar.stuck >= 0) for (const i of [0, 2]) p[i] -= ar.vel[i] / l * .5;
    const under = phys.ray([p[0], p[1] + .4, p[2]], [0, -1, 0], 30, ar.from.ch.collider);
    if (under) p[1] = under.point[1] + .05;
    if (b) { p[0] = clamp(p[0], b[0], b[1]); p[2] = clamp(p[2], b[2], b[3]); if (p[0] <= b[0] || p[0] >= b[1] || p[2] <= b[2] || p[2] >= b[3]) p[1] = level.groundAt(p[0], p[2]) + .1; }
    emit('thrownLanded', { ...ar.spec.thrown, at: p }); } };
  // A tower stands above the walls and looses over them. A shot from the hand has to clear them, as a raider's has.
  const allRay = phys.ray.bind(phys), overRay = (p, d, len, but) => phys.ray(p, d, len, but, phys.overWalls);
  const handRay = (p, d, len, but) => phys.ray(p, d, len, but, phys.throughGates);
  const shotRay = (from) => from.side === 'foe' || !phys.overWalls ? allRay : from.side === 'world' ? overRay : handRay;
  function stepArrows(heroDt, foeDt = heroDt) {
    for (const ar of arrows) {
      const dt = ar.from.side === 'foe' ? foeDt : heroDt;
      ar.t += dt;
      if (ar.stuck >= 0) { ar.stuck += dt; continue; }
      advance(ar,dt,shotRay(ar.from),obstacles,fighters,validTarget,arrowLands);
      if (ar.stuck >= 0) {
        if (ar.spec.thrown) dropThrown(ar,ar.pos);
        emit('arrowStuck',{ projectile:ar.id, by:ar.from.id, at:ar.pos, elem:ar.spec.elem, orb:!!ar.spec.orb });
        if (ar.spec.splash) burst(ar);
      } else if (ar.t > (ar.spec.orb ? 1.1 : ar.spec.free || ar.spec.thrown ? 6 : 2.5)) {
        ar.done = true;
        if (ar.spec.thrown) dropThrown(ar,ar.from.ch.feet);
      }
    }
    for (let i = arrows.length - 1; i >= 0; i--) if (arrows[i].done || arrows[i].stuck > (arrows[i].spec.stay || 1.5)) arrows.splice(i, 1);
  }

  // ------------------------------------------------------------ the storm (样板关 SP.17)

  // a boss with a bolt (the black-sail captain's last phase): every few seconds a ring on the ground where the
  // hero stands, and after a moment lightning there: whoever is inside is struck (its own men too), a roll dodges it
  /** One of ours (or a wild one) throws its body: v m/s along yaw for secs, hop up; through: past the bodies in its way. */
  cb.rush = (f, { yaw, v, secs, hop = 0, through = false }) => {
    f.ch.passBodies = through;
    f.act = { kind: 'rush', t: 0, dur: secs, yaw, v, through };
    if (hop && !f.ch.overBodies && f.ch.mode === 'ground') { f.ch.vel[1] = hop; f.ch.mode = 'air'; }
    return f.act;
  };
  /**
   * A stone thrown high: nothing between stops it, and the ground under where it comes down shows it all the way
   * (cb.marks), so whoever stands there can get out. Our own men are not hurt by our own; land(at) says what else it breaks.
   */
  cb.lob = ({ from, origin, at, secs, r, blow = {}, land: down, look = 'stone', color = null, strike = null }) => {
    const m = { at: [...at], r, t: secs, by: from, blow: { ...blow, delay: secs }, spare: true, ours: from.side !== 'foe', land: down, strike,
      stone: { color, origin: [...origin], top: Math.max(4, hyp(at[0] - origin[0], at[2] - origin[2]) * .34), look } };
    cb.marks.push(m);
    emit('lob', { by: from.id, at: m.at, from: m.stone.origin, r, ours: m.ours });
    return m;
  };
  const canCast = (f) => alive(f) && !f.gone && !f.dormant && !f.asleep && !(f.dazed > 0) && !(f.freeze > 0) && !['stagger', 'parried', 'down', 'yanked'].includes(f.act?.kind);
  // What the strong ones do beside their blows: the ground struck around them (around), or something thrown where a
  // body stands (thrown). Shown on the ground first. The one who does it stands still for it, and a blow that makes it reel ends it.
  function stepSkill(f, b, dt) {
    if (f.casting) { if (f.casting.t <= 0 || !cb.marks.includes(f.casting)) f.casting = null; else return; }
    if (!canCast(f) || f.pet || f.pilot) return;
    f.boltT = (f.boltT ?? b.every[0] * (.35 + .3 * f.rand())) - dt;
    if (f.boltT > 0 || f.act) return;
    const p = f.ch.feet, reach = b.within ?? b.r;
    const prey = [H, ...cb.allies].filter((t) => alive(t) && !t.gone && !t.dormant && !friendly(t, f) && Math.abs(t.ch.feet[1] - p[1]) < 3 && (f.aware || f.lane || t !== H) && hyp(t.ch.feet[0] - p[0], t.ch.feet[2] - p[2]) < reach && !t.obscured)
      .sort((a, c) => flatDist(f, a) - flatDist(f, c))[0];
    if (!prey && !(b.around && cb.worksNear?.(p, b.r))) return;
    f.boltT = b.every[0] + f.rand() * (b.every[1] - b.every[0]);
    const at = b.around ? [...p] : [...prey.ch.feet];
    const m = b.thrown ? cb.lob({ from: f, origin: [p[0], p[1] + f.ch.T.height, p[2]], at, secs: b.delay, r: b.r, blow: b, look: b.thrown })
      : { at, r: b.r, t: b.delay, by: f, blow: b, spare: true };
    if (!b.thrown) { cb.marks.push(m); f.casting = m; f.raisedAt = time; f.castFor = b.delay; }
    if (b.works) m.land = (where) => cb.onQuake?.(where, b.r, b.works, f);
    emit('boltMark', { by: f.id, at, r: b.r, skill: b.name });
  }
  function stepBolts(dt) {
    for (const f of foes) {
      const b = f.def.bolt;
      if (b?.around || b?.thrown) { stepSkill(f, b, dt); continue; }
      if (!b || !alive(f) || f.dormant || !f.aware || !alive(H)) continue;
      if (b.interruptible && (f.gone || f.obscured || f.asleep || f.dazed>0)) continue;
      if (f.boltT == null) f.boltT = b.every[0] * 0.5;
      f.boltT -= dt;
      if (f.boltT <= 0) {
        f.boltT = b.every[0] + f.rand() * (b.every[1] - b.every[0]);
        const at = [...H.ch.feet];
        cb.marks.push({ at, r: b.r, t: b.delay, by: f, blow: b });
        emit('boltMark', { by: f.id, at, r: b.r });
      }
    }
    for (const m of cb.marks) {
      if (m.by.casting === m ? !canCast(m.by) : m.blow.interruptible && !m.stone && (m.by.dazed>0 || m.by.gone || !alive(m.by))) {
        m.t=0; emit('boltCancelled',{by:m.by.id}); continue;
      }
      m.t -= dt;
      if (m.t > 0) continue;
      const hits = [];
      if (m.strike) m.strike(m.at);
      else for (const g of fighters) {
        if (g === m.by || !alive(g) || g.dormant || m.spare && friendly(g, m.by)) continue;
        if (hyp(g.ch.feet[0] - m.at[0], g.ch.feet[2] - m.at[2]) > m.r + g.ch.T.radius || Math.abs(g.ch.feet[1] - m.at[1]) > 2.5) continue;
        const r = land(m.by, g, m.blow, m.at, { arrow: true });
        if (r !== 'dodge' && r !== 'none') hits.push(g.id);
      }
      m.landed = true; m.land?.(m.at, hits);
      emit(m.spare ? m.stone ? 'lobLand' : 'quake' : 'bolt', { by: m.by.id, at: m.at, r: m.r, hits, ...(m.spare ? { ours: !!m.ours } : {}) });
    }
    cb.marks = cb.marks.filter((m) => m.t > 0);
  }

  /**
   * The hero's lightning (mods/powers.js): every foe standing within r m (on about the same level) is struck from
   * the sky: shields are no help, and it is a stagger for most. Returns the ids struck.
   */
  /**
   * A blow from outside the fight (SG.1: a module's things, a tower's bolt, a fire, a ball of snow breaking): it lands
   * like a shot from `from` on a foe (by id) or the hero ('hero'); `by` names it in the events. What land() says.
   * A foe's shield stops it at the front, as it stops any shot.
   */
  cb.strike = (id, blow, from, by = 'world') => {
    const t = id === 'hero' ? H : fighters.find((f) => f.id === id);
    if (!t || !alive(t) || t.dormant) return 'none';
    if (t.side === 'foe') t.asleep = false;
    return land({ id: by, side: 'world', dmgMul: 1 }, t, { knock: 0, poise: 0, ...blow }, from, { arrow: true });
  };

  cb.thunder = (r = C.thunderR, blow = C.thunder, at = H.ch.feet, conducts = null) => {
    const hits = [];
    for (const f of foes) {
      if (!alive(f) || f.dormant || f.obscured || Math.abs(f.ch.feet[1] - at[1]) > 5) continue;
      if (hyp(f.ch.feet[0] - at[0], f.ch.feet[2] - at[2]) > r && !conducts?.(f)) continue;
      if (hasProp(f, 'shield')) f.shieldT = Math.max(f.shieldT, C.shieldDown);
      f.asleep = false; f.aware = true;
      const res = land(H, f, { ...blow, poise: blow.poise }, [f.ch.feet[0], f.ch.feet[1], f.ch.feet[2] + 0.01], { arrow: true });
      if (res !== 'none') hits.push(f.id);
      if (f.act?.kind !== 'down' && !f.def.boss && !f.def.fixed) { f.act = { kind: 'stagger', t: 0, dur: C.staggerTime, knock: null }; f.guard = false; }
    }
    cb.flash = Math.max(cb.flash, C.flashTime);
    emit('thunder', { by: H.id, at: [...at], hits });
    return hits;
  };

  /**
   * A wave over a deck (mods/storm.js): every fighter standing where inside(feet) holds is thrown along dir
   * (unit [x, z]) and reels, unless it is the hero crouching (braced) or too big to move (a boss, the monster).
   */
  cb.wave = (inside, dir, power = 7) => {
    const out = [];
    for (const f of fighters) {
      if (!alive(f) || f.dormant || !inside(f.ch.feet)) continue;
      if (f === H && H.ch.crouch) { emit('braced', { to: H.id }); continue; }
      if (f.def.boss || f.def.fixed || f.def.rooted || f.def.steadfast) continue;
      if (f === H && H.act?.kind === 'roll') continue;
      f.act = { kind: 'stagger', t: 0, dur: C.staggerTime * 1.2, knock: [dir[0] * power, dir[1] * power] }; f.guard = false;
      emit('swept', { to: f.id }); out.push(f.id);
    }
    return out;
  };

  // ------------------------------------------------------------ respawn

  function respawnAll() {
    const r = cb.respawnAt;
    H.ch.teleport(r.at, r.yaw);
    Object.assign(H, { hp: H.hpMax, stamina: H.staminaMax, act: null, guard: false, freeze: 0, armed: false, calmT: 0, embers: 0 });
    // a felled foe stays felled (the rooms the hero cleared stay cleared); those standing go home, healed; one a module
    // is walking somewhere (f.steer: mods/line.js) keeps coming, the hero's fall does not stop an attack (SG.1)
    for (const f of foes) if ((!felled(f) || f.dormant) && !(f.steer && !f.dormant)) resetFoe(f);
    cb.alarm = false; cb.marks = [];
    arrows.length = 0; cb.lock = null; lockMissUntil = 0;
    emit('respawn', { to: H.id });
  }
  const felled = (f) => f.gone || (f.act?.kind === 'down' && !f.def.rooted && !f.def.still && !f.def.rises);
  function resetFoe(f) {
    if (!f.wake || f.ch.hasBody) {
      f.ch.collider.setEnabled(true);
      f.ch.teleport(f.home, f.homeYaw);
    }
    Object.assign(f, { hp: f.hpMax, recoverAt: 0, reactionLock: 0, grit: 0, gritted: null, flinches: 0, prey: null, struckT: -99, tired: 0, poise: f.poiseMax, act: null, freeze: 0, aware: false, gone: false, cool: 0, retreat: 0, sus: 0, heard: null, mind: 'calm', mindT: 0, edgyT: 0, say: null, longSearch: false, suspected: false, pi: 0, spottedT: 0, phaseN: 0, def: f.base, dormant: false, asleep: !!f.rests, shieldT: 0, dazed: 0, wakeHp: 0, body: false, toldNear: false });
    f.raged = true; rage(f, false);
    if (f.wake) sleep(f);
  }

  // ------------------------------------------------------------ tick

  const atRest = (f) => f.ch.grounded && time > 1 && !f.aware && !f.act && !(f.freeze > 0) && !(f.dazed > 0) && !(f.slowT > 0) && f.hp === f.hpMax
    && flatDist(f, H) > C.farOut && cb.allies.every((a) => a.gone || flatDist(f, a) > C.farOut);
  cb.step = (input, dt) => {
    time += dt; events.length = 0;
    // the foes' time (the hourglass, mods/powers.js, slows it): their acts, brains, bodies and shots
    const fdt = dt * cb.foeTime;
    const dtOf = (f) => (f.side === 'foe' ? fdt : dt);
    if (cb.flash > 0) cb.flash = Math.max(0, cb.flash - dt);
    const frozen = new Map(fighters.map((f) => [f, f.freeze > 0]));
    for (const f of fighters) {
      if (f.reactionLock > 0) f.reactionLock = Math.max(0, f.reactionLock - dtOf(f));
      if (frozen.get(f)) f.freeze = Math.max(0, f.freeze - dtOf(f));
      else if (!f.gone) tickAct(f, dtOf(f));
    }
    // the hero
    const load = H.ch.carrySpeed;
    const body = H.gone ? {} : heroThink(load ? {...input, sprint:false, jump:false, jumpPressed:false, rollPressed:false,
      attack:false, attackPressed:false, guard:false} : input, dt);
    if (load) body.speedCap = Math.min(body.speedCap ?? Infinity,load);
    if(!H.gone)H.ch.step(body, dt);
    // what the guards hear of it (sense.js): its steps, by how it moves; a landing, by how far it fell
    cb.heroLoud = Math.max(0, cb.heroLoud - dt * 10);
    underfoot(); cb.hidden = !!H.ch.crouch && hideAt(H.ch.feet);
    const under = S.surface[cb.surface] ?? 1;
    hearAt(H.ch.feet, bodyLoud(H.ch, S) * (H.ch.mode === 'ground' || H.ch.mode === 'slide' ? under : 1), { steady: dt, hero: true });
    if (H.ch.grounded && !heroAir.ground && heroAir.t > 0.25) hearAt(H.ch.feet, landLoud(H.ch.fell, S) * under, { hero: true });
    heroAir.t = H.ch.grounded ? 0 : heroAir.t + dt; heroAir.ground = H.ch.grounded;
    // drowned (controller.js): back where it comes back after being knocked down, as then
    if (H.ch.drowned) { emit('drown', { to: H.id }); respawnAll(); }
    // the foes
    behave.begin(fdt);
    for (const f of foes) {
      if (f.gone) continue;
      // An open day has forty of these about, in packs. One nobody is near
      // stands as it is: only the pack at hand costs anything.
      if (f.site && atRest(f)) { f.ch.anim.speed = 0; continue; }
      let it = frozen.get(f) ? { move: [0, 0], drive: { vel: [0, 0] } } : foeThink(f, fdt);
      if (!f.lane && f.slowT > 0) {
        f.slowT -= fdt; it.speedCap = (it.speedCap ?? f.def.speed) * f.slowBy;
        if (f.slowT <= 0) f.slowBy = 1;
      }
      if (!it.drive && !f.act && !(it.move?.[0] || it.move?.[1]) && f.def.speed && !f.def.rooted && !f.def.still) it = { ...it, ...makeRoom(f) };
      f.ch.step({ move: [0, 0], ...it }, fdt);
    }
    for (const f of cb.allies) {
      if (f.gone || f.awaitRescue) continue;
      const dx = H.ch.feet[0] - f.ch.feet[0]; const dz = H.ch.feet[2] - f.ch.feet[2];
      const it = frozen.get(f) ? { drive: { vel: [0, 0] } }
        : actIntent(f) || behave.think(f, { toHero: [dx, dz], dist: hyp(dx, dz), yawH: Math.atan2(dx, dz), heroUp: alive(H) }, dt);
      if (f.slowT > 0) {
        f.slowT -= dt; it.speedCap = (it.speedCap ?? f.def.speed) * f.slowBy;
        if (f.slowT <= 0) f.slowBy = 1;
      }
      f.ch.step({ move: [0, 0], ...it }, dt);
    }
    stepBolts(fdt);
    // blows land on the bodies where they now are
    for (const f of fighters) {
      const a = f.act;
      if (f.gone || frozen.get(f) || a?.kind !== 'swing') continue;
      const blow = cutOf(a); if (!blow) continue;
      if (blow.cut && a.cut !== blow.cut) {
        a.held = new Set(a.hit); // pushed a little by the cut before, they are still in reach of this one
        for (const id of a.hit) if (!String(id).startsWith('mech:')) a.hit.delete(id); // (a switch or a wall is struck once)
        emit(blow.quake ? 'crack' : 'swing', { by: f.id, step: a.step, heavy: a.heavy, again: true, ...(blow.quake ? { at: [...f.ch.feet], yaw: a.yaw, r: blow.reach, arc: a.spec.arc } : {}) });
      }
      a.cut = blow.cut;
      const wp = f === H ? H.wpn : WEAPON;
      const reach = blow.reach ?? wp.reach; const arc = blow.arc ?? wp.arc;
      const line = a.spec.form === 'thrust' ? C.thrustWidth : 0;
      // a gun's blow is its ball: it flies once, then the gun reloads
      if (a.spec.shot) { if (!a.fired) { a.fired = true; fire(f, a.spec.shot, a.target, a.aimAt); f.reloadT = (wp.reload || 0) + a.spec.recover; } continue; }
      for (const g of fighters) {
        if (friendly(g, f) || a.hit.has(g.id) || g.gone) continue;
        if (!inReach(f, g, reach + (a.held?.has(g.id) ? .5 : 0), arc, a.spec.air ? 2.2 : 1.2, line) || !clearLine(f, g)) continue;
        if (blow.round != null && !cameRound(blow.round, blow.u, angleTo(a.yaw, yawTo(f.ch.feet, g.ch.feet)), Math.asin(Math.min(1, g.ch.T.radius / Math.max(.1, flatDist(f, g)))), blow.back)) continue;
        a.hit.add(g.id);
        if (land(f, g, blow, f.ch.feet) === 'parry') break;
      }
      // the hero's blows land on the level too: switches, breakable walls (mechs.js)
      if (f === H && cb.strikables) {
        for (const s of cb.strikables()) {
          const key = `mech:${s.id}`;
          if (a.hit.has(key)) continue;
          const q = s.point(f.ch.feet);
          if (!reachesPoint(f, q, reach, arc, a.spec.air ? 2.2 : 1.2, line) || !clearTo(f, q, s.id)) continue;
          a.hit.add(key);
          f.freeze = Math.max(f.freeze, C.hitstop);
          s.hit({ heavy: a.heavy, by: f.id });
          emit('strike', { by: f.id, to: s.id });
        }
      }
    }
    // kept for the last cut, and it never came to them (broken off, or out of its reach by then)
    for (const g of foes) if (g.doom) {
      const s = g.doom.spec, last = s.cuts.at(-1);
      if (g.hp > 0 && !g.gone && H.act === g.doom && H.act.t < s.windup + last.at + last.span) continue;
      g.doom = null; if (g.hp > 0 && !g.gone) land(H, g, { ...s, dmg: g.hp / (H.dmgMul || 1), poise: 0, lift: 0 }, H.ch.feet);
    }
    stepArrows(dt, fdt);
    // what the guards hear of the fight (sense.js): blows, blocks, shots, a body falling; a takedown hardly
    const L = S.loud;
    const feetOf = (id) => fighters.find((x) => x.id === id)?.ch.feet;
    const quiet = new Set(events.filter((e) => e.type === 'takedown').map((e) => e.to));
    for (const e of [...events]) {
      const byHero = e.by === 'hero';
      // a blow swung from a crouch is the sneak attack: silent (SB.5: by day the swing turned the guard before it landed)
      if (e.type === 'swing' && byHero) { if (!H.ch.crouch) hearAt(H.ch.feet, L.swing, { hero: true }); }
      else if (e.type === 'hit') hearAt(e.at || feetOf(e.to), quiet.has(e.to) ? L.takedown : L.hit, { hero: byHero });
      else if (e.type === 'block' || e.type === 'parry' || e.type === 'shieldBlock') hearAt(feetOf(e.to) || feetOf(e.by), L.block, { hero: true });
      else if (e.type === 'shoot' && e.ball) hearAt(feetOf(e.by), L.shot, { hero: byHero });
      else if (e.type === 'down' && e.to !== 'hero') hearAt(feetOf(e.to), L.body);
    }
    // the alarm dies down: every guard has given up the search (lost the hero long enough) for a few seconds
    if (cb.alarm) {
      calmT = foes.some((f) => f.watch && alive(f) && f.aware) ? 0 : calmT + dt;
      if (calmT > C.calmAfter) { cb.alarm = false; for (const f of foes) if (f.watch && alive(f) && !f.aware) f.sus = Math.min(f.sus, 0.5); emit('calm', {}); }
    }
    // stamina and poise come back
    for (const f of fighters) {
      f.spentT += dt; f.poiseT += dt; if (f.shieldT > 0) f.shieldT -= dt;
      if (f.reloadT > 0) f.reloadT = Math.max(0, f.reloadT - dt);
      if (f.staminaMax && f.spentT > C.rest && !f.act) f.stamina = Math.min(f.staminaMax, f.stamina + C.regen * (f.guard ? 0.4 : 1) * dt);
      if (level.turns && f.side === 'foe') {
        if (f.poiseT > TURN.footing.wait) f.poise = Math.min(f.poiseMax, f.poise + f.poiseMax / TURN.footing.over * dt);
        // it holds till its blow is over, or something stops it
        if (f.grit > 0) { f.grit -= dt; if (f.act?.kind === 'swing') f.gritted = f.act; else if (f.gritted || ['stagger', 'parried', 'down'].includes(f.act?.kind)) f.grit = 0; if (f.grit <= 0) { f.grit = f.flinches = 0; f.gritted = null; } }
      } else if (f.poiseT > 2 && f.poise < f.poiseMax) f.poise = f.poiseMax;
      f.barkT = (f.barkT ?? 9) + dt;
      syncPose(f);
    }
  };

  // The first render may come before the first physics step. Only copy state
  // here, so previewing a scene never spends a tick or wakes a reserve.
  function syncPose(f) {
    const anim = f.ch.anim;
    anim.fight = fightAnim(f);
    anim.freeze = f.freeze > 0;
    anim.armed = f.armed && !f.ch.carrySpeed; anim.slung = !!f.slung;
    anim.mind = f.mind; anim.asleep = !!f.asleep; anim.barkT = f.barkT ?? 9;
  }
  cb.syncPoses = () => fighters.forEach(syncPose);

  /**
   * The blows that are coming at the hero (chains.js TURN): [{ id, yaw: where from, till: s before it lands, u: 0..1 of the way,
   * now: a turn begun now would meet it, a roll go through it }]. Only in a level fought that way.
   */
  cb.incoming = () => (!level.turns || !alive(H) ? [] : foes.filter((f) => {
    const b = f.act; if (b?.kind !== 'swing' || b.spec.shot || !alive(f) || f.dormant || f.gone || b.hit.has(H.id) || b.t > b.spec.windup + b.spec.active) return false;
    return flatDist(f, H) - H.ch.T.radius < (b.spec.reach ?? WEAPON.reach) + (b.spec.lunge || 0) * 0.3 && Math.abs(angleTo(b.yaw, yawTo(f.ch.feet, H.ch.feet))) < 75 * DEG;
  }).map((f) => { const b = f.act, till = b.spec.windup - b.t; return { id: f.id, yaw: yawTo(H.ch.feet, f.ch.feet), till, u: clamp(b.t / b.spec.windup, 0, 1), now: till < TURN.clash }; }));

  function fightAnim(f) {
    const a = f.act;
    if (f.gone) return f.body ? { pose: 'down', u: 1 } : { pose: 'gone' };
    if (f.ch.carrySpeed && !a) return null;
    if (f.asleep && !a) return { pose: 'down', u: 1 }; // slumped where it stood
    // reloading a gun (SR.2): the reload clip, standing or with 对准 still held (it comes back up after)
    if (f === H && f.reloadT > 0 && f.wpn.reload && !f.wpn.casts && !f.wpn.draw && f.reloadT <= f.wpn.reload && (!a || a.kind === 'aim')) return { pose: 'reload', form: H.wpn.combo[0].form, u: 1 - f.reloadT / f.wpn.reload };
    if (!a) {
      if (f.guard) return { pose: 'guard', t: f.guardT, board: !!f.shield };
      // ready for a fight: a foe that has noticed the hero, or the hero with one about
      return (f.side === 'hero' ? f.armed && (cb.lock || foes.some((g) => g.aware && alive(g))) : f.aware) ? { pose: 'ready' } : null;
    }
    switch (a.kind) {
      case 'swing': {
        const { phase, u } = swingPhase(a); const s = a.spec;
        // drawing (0..1): the first half of the windup, where the hand goes back for the blade
        const drawing = s.draw && phase === 'windup' && a.t < s.windup * 0.5 ? Math.max(0.001, a.t / (s.windup * 0.5)) : 0;
        return { pose: a.heavy ? 'heavy' : 'swing', swing: s.swing, planted: !!a.planted, strafe: !!a.strafe, form: s.form, pitch: a.pitch != null ? a.pitch * 180 / Math.PI : s.pitch, ...(f === H && s.form === 'thrust' && !s.air ? { deep: deepOf(s) } : {}), lift: !!s.lift, aimed: !!a.aimAt, phase, u, step: a.step, air: !!s.air, dash: !!s.dash, drawing, anim: s.anim, animFrom: s.animFrom, animAt: s.animAt, animTo: s.animTo, track: s.track, w: [s.windup, s.active, s.recover] };
      }
      case 'aim': return { pose: 'aim', form: H.wpn.combo[0].form, k: clamp(a.t / C.aimRaise, 0, 1), draw: H.wpn.draw ? clamp((a.draw || 0) / H.wpn.draw, 0, 1) : 0, pitch: (a.pitch || 0) * 180 / Math.PI };
      case 'hurl': return { pose: 'swing', form: 'throw', phase: a.t < a.dur * .3 ? 'active' : 'recover', u: a.t < a.dur * .3 ? a.t / (a.dur * .3) : (a.t / a.dur - .3) / .7, step: 0, w: [0, a.dur * .3, a.dur * .7] };
      case 'charge': return { pose: 'charge', k: clamp((a.t - C.chargeMin) / (C.chargeMax - C.chargeMin), 0, 1), form: f !== H ? undefined : a.up ? 'throw' : a.spec?.form, anim: a.spec?.anim, animFrom: a.spec?.animFrom, pitch: (a.pitch || 0) * 180 / Math.PI };
      case 'roll': return { pose: 'roll', u: a.t / C.rollTime };
      case 'rush': return { pose: 'swing', form: 'slash', phase: a.v > 0 ? 'active' : a.v ? 'recover' : 'windup', u: clamp(a.t / a.dur, 0, 1), step: 0, w: [a.dur, a.dur, a.dur] };
      case 'shoot': {
        const s = a.spec;
        if (s.form !== 'pistol') return { pose: 'draw', u: a.fired ? 1 : a.t / s.windup, fired: a.fired };
        // a pistol (SR.2): raised and aimed through the windup, the shot clip, then the reload clip
        if (!a.fired) return { pose: 'aim', form: s.form, k: clamp(a.t / 0.35, 0, 1), pitch: 0 };
        const since = a.t - s.windup; const W = [0.02, 0.05, 0.45];
        if (since < 0.52) return { pose: 'swing', form: s.form, phase: since < 0.02 ? 'windup' : since < 0.07 ? 'active' : 'recover', u: since < 0.02 ? since / 0.02 : since < 0.07 ? (since - 0.02) / 0.05 : (since - 0.07) / 0.45, w: W, pitch: 0 };
        return { pose: 'reload', form: s.form, u: clamp((since - 0.52) / Math.max(0.1, s.recover - 0.52), 0, 1) };
      }
      // dir: where the blow came from, against the facing (0 ahead, + to the left)
      default: return { pose: a.kind, board: !!f.shield, u: a.dur ? a.t / a.dur : a.t, dir: f.hitFrom == null ? null : angleTo(f.ch.yaw, f.hitFrom) };
    }
  }

  /** The hero's fight in numbers, for the panel and the tests. */
  const blowName = (a) => (a.spec.name || (a.heavy ? '重击' : `第 ${a.step + 1} 击`)) + (a.spec.draw ? '（拔刀）' : '');
  cb.readout = () => ({
    hp: H.hp, hpMax: H.hpMax, stamina: H.stamina, staminaMax: H.staminaMax, weapon: H.wpnId, weaponName: H.wpn.name, reload: H.reloadT, reloadMax: H.wpn.reload || 0,
    aiming: sighting() || raised(), raised: raised(), draw: H.act?.kind === 'aim' && H.wpn.draw ? clamp((H.act.draw || 0) / H.wpn.draw, 0, 1) : null, aimOn: H.act?.kind === 'aim' ? H.act.line?.on?.id ?? H.act.line?.mark ?? null : null, aimWall: H.act?.kind === 'aim' && !!H.act.line?.wall,
    act: H.act?.kind === 'swing' ? `${blowName(H.act)} · ${{ windup: '前摇', active: '出手', recover: '收招' }[swingPhase(H.act).phase]}` : '',
    lock: cb.lock ? cb.lock.id : null, armed: H.armed, ...(turning(level, H.wpn) ? { embers: H.embers } : {}),
    ...(time < lockMissUntil && !cb.lock ? { lockMiss: true } : {}),
  });

  /** Foes back home, healed; revive: the felled ones too (the level as it starts). */
  /** Whether the foe with this id is down for good (a condition's { down: [...] }, rules.js). */
  cb.isDown = (id) => { const f = foes.find((x) => x.id === id); return !!f && !f.dormant && felled(f); };
  cb.resetFoes = (revive = true) => { for (const f of foes) if (revive || !felled(f) || f.dormant) resetFoe(f); if (revive) clues.length = 0; arrows.length = 0; cb.alarm = false; };
  /** The guards, for the screen: the most suspicious one's suspicion (0..1, 1: seen), whether the alarm is up. */
  cb.watchOut = () => {
    let sus = 0; let seen = false;
    for (const f of foes) if (f.watch && alive(f)) { if (f.aware) seen = true; sus = Math.max(sus, f.aware ? 1 : f.sus); }
    return { sus, seen, alarm: cb.alarm };
  };
  /**
   * The guards' minds, for the screen (sense.js): where each one's head is, how unsure it is (0..1), sure
   * or not, its mind, and what it said lately. Only those on watch, on their feet, within `near` m of the hero.
   */
  // (on the behaviour's stage, every foe, and over each what it is doing now: behave.js)
  const showing = level.stage?.part === 'behave';
  const backOpen = (f) => f.watch && !f.aware && !f.def.boss && alive(H) && !H.wpn.aim && !H.wpn.cast && flatDist(f, H) < H.wpn.reach + f.ch.T.radius && canSee(f, H) &&
    Math.abs(angleTo(f.ch.yaw, yawTo(f.ch.feet, H.ch.feet))) > C.behind * DEG;
  cb.minds = (near = 30) => foes.filter((f) => (f.watch || showing) && alive(f) && !f.dormant && hyp(f.ch.feet[0] - H.ch.feet[0], f.ch.feet[2] - H.ch.feet[2]) < near).map((f) => ({
    id: f.id, at: [f.ch.feet[0], f.ch.feet[1] + f.ch.T.height + 0.45, f.ch.feet[2]], sus: f.aware ? 1 : f.sus, aware: f.aware,
    asleep: !!f.asleep, mind: f.aware ? 'alert' : f.mind, open: backOpen(f), say: showing ? doingOf(f) : f.say && time - f.say.t < S.sayFor ? f.say.text : '',
  }));
  // the hero back at the last checkpoint with everything reset, as after falling down (a module: drowning)
  cb.respawn = () => respawnAll();
  H.ch.onDrown = () => {}; // the step above brings it back

  return cb;
}
