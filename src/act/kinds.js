// Character kinds (样板关 SQ.10; the user, 12-14: "现在的人物的碰撞箱做好了吗，到时候如果要改各种不同的人物模型和动作，
// 我们怎么增加这些东西?"). The same contract as the props (props.js), for things that move and act:
//
//   kind        a body in data: what it collides with (an upright cylinder: radius, height, crouching height, in
//               metres at scale 1), the skeleton it is drawn on (humanoid: the animation library's 23 bones;
//               quadruped: four legs, drawn by quadruped.js), its sockets (where things hang: the right and left
//               hand, the back, the hip; a dog's mouth), and its slot in the asset list (assets/manifest.json,
//               "char:<kind>")
//   role        what it does in play, as a list of states, each with the clip that shows it: a clip of the
//               animation library, or a placeholder (`proc`: a pose made in code, marked so in the debug view);
//               a role's blows come from its fight data (combat.js) with their wind-up, active and recovery
//               times, and the clip each one plays. Play reads the states and the times; a drawing only shows them
//
// Swapping in a real character: a model file and a line in the asset list (charmodel.js; docs/22 SQ.10):
//   "char:dog": { "model": "assets/dog.glb", "clips": { "trot": "Walk", "chase": "Run", "sniff": "Sniff", … } }
// The colliders, the sockets, the states and the timings stay; a state the model has no clip for keeps its
// placeholder (the debug view says which).

export const SKELETONS = {
  // the animation library's skeleton (rig.js); a socket is a bone and an offset on it (bone space)
  humanoid: {
    lib: 'ual',
    sockets: {
      hand_r: { bone: 'hand_r', at: [0, 0.085, 0] }, // the grip, along the thumb
      hand_l: { bone: 'hand_l', at: [0, 0.085, 0] },
      back: { bone: 'spine_03', at: [0, 0.05, -0.17] }, // across the back, the hilt over the right shoulder
      hip: { bone: 'pelvis', at: [0.18, 0, 0] },
      head: { bone: 'Head', at: [0, 0.12, 0] },
    },
  },
  // the procedural dog (quadruped.js): its parts are named joints
  quadruped: {
    lib: null,
    sockets: {
      mouth: { bone: 'jaw', at: [0, 0, 0.12] },
      back: { bone: 'body', at: [0, 0.16, 0] },
      head: { bone: 'head', at: [0, 0.12, 0] },
    },
  },
};

export const CHARS = {
  // a grown man: the hero, the guards, the townsfolk (a foe's scale makes it bigger or smaller)
  man: { name: '人', skeleton: 'humanoid', body: { radius: 0.3, height: 1.8, crouch: 1.1 } },
  // a dog: long and low. The body is still an upright cylinder (what a character controller moves), as wide as
  // the dog is long, as high as its back
  dog: { name: '狗', skeleton: 'quadruped', body: { radius: 0.34, height: 0.66, crouch: 0.48 }, length: 0.95 },
};

// a placeholder: a pose made in code, until a clip comes (why: what it stands in for)
const proc = (why) => ({ proc: why });

export const ROLES = {
  hero: {
    kind: 'man',
    states: {
      idle: 'Idle_Loop', walk: 'Walk_Loop', run: 'Jog_Fwd_Loop', sprint: 'Sprint_Loop', crouch: 'Crouch_Idle_Loop', crouchWalk: 'Crouch_Fwd_Loop',
      jump: 'Jump_Start', fall: 'Jump_Loop', land: 'Jump_Land', landHard: 'NinjaJump_Land', roll: 'Roll', swim: 'Swim_Fwd_Loop', tread: 'Swim_Idle_Loop',
      vault: 'ClimbUp_1m', push: 'Push_Loop', guard: 'Sword_Block', hurt: 'Hit_Chest', down: 'Hit_Knockback', ready: 'Sword_Idle',
      hang: proc('挂在边上'), shimmy: proc('沿边横移'), climb: proc('攀墙'), climbUp: proc('翻上去'), throw: proc('扔'), aim: proc('瞄准'),
    },
  },
  guard: {
    kind: 'man',
    states: {
      patrol: 'Walk_Loop', idle: 'Idle_Loop', suspicious: proc('停下转头看'), investigate: 'Walk_Loop', search: proc('四下张望'),
      chase: 'Jog_Fwd_Loop', ready: 'Sword_Idle', attack: 'Sword_Attack', guard: 'Sword_Block', hit: 'Hit_Chest', stagger: 'Idle_Shield_Break', down: 'Hit_Knockback',
      asleep: proc('靠着打盹'), shoot: proc('举枪/拉弓'),
    },
  },
  dog: {
    kind: 'dog',
    states: {
      idle: proc('站着摇尾巴'), patrol: proc('小跑'), suspicious: proc('竖耳、抬头'), sniff: proc('低头嗅'), investigate: proc('边嗅边走'),
      search: proc('四下嗅'), bark: proc('抬头叫'), chase: proc('奔跑'), ready: proc('压低身子低吼'), lunge: proc('扑咬'),
      hit: proc('被打退缩'), down: proc('侧躺'), rest: proc('趴着睡'),
    },
  },
  townsfolk: {
    kind: 'man',
    states: {
      idle: 'Idle_Loop', walk: 'Walk_Loop', run: 'Jog_Fwd_Loop', work: proc('弯腰干活'), sit: proc('坐着'), talk: proc('说话的手势'),
      look: proc('转头看你'),
    },
  },
};

/** The kind a foe is drawn and moves as: its own `char`, a dog if it barks, else a man. */
export const kindOfFoe = (def) => def.char || (def.bark ? 'dog' : 'man');
/** The role a foe plays: a dog's or a guard's. */
export const roleOfFoe = (def) => def.role || (kindOfFoe(def) === 'dog' ? 'dog' : 'guard');

/** The controller's body (controller.js tune) for a kind at a scale. */
export function bodyOf(kind, scale = 1) {
  const k = CHARS[kind];
  if (!k) throw new Error(`unknown character kind ${kind}`);
  return { radius: k.body.radius * scale, height: k.body.height * scale, crouchHeight: k.body.crouch * scale };
}

/** A role's clip for a state: { clip } | { proc } | null (no such state). */
export function clipOf(role, state) {
  const s = ROLES[role]?.states[state];
  if (s == null) return null;
  return typeof s === 'string' ? { clip: s } : s;
}

/**
 * The animation spec of a role, as play reads it: each state with its clip or placeholder, and each blow of the
 * fighter (a foe's def, or the hero's weapon) with its wind-up, active and recovery times and its clip.
 * lib: the animation library (clips.js), to say whether a named clip is there.
 */
export function animSpec(role, fight = null, lib = null) {
  const R = ROLES[role];
  if (!R) throw new Error(`unknown role ${role}`);
  const has = (c) => !lib || !!lib.clips[c];
  const quad = CHARS[R.kind].skeleton !== 'humanoid';
  const states = Object.entries(R.states).map(([state, s]) => {
    const c = typeof s === 'string' ? s : null;
    return { state, clip: c && has(c) ? c : null, placeholder: !c || !has(c), why: typeof s === 'string' ? (has(c) ? '' : `没有动作 ${c}`) : s.proc };
  });
  const blows = [];
  const add = (name, b) => blows.push({ name, windup: b.windup, active: b.active ?? 0, recover: b.recover, clip: !quad && b.anim && has(b.anim) ? b.anim : null, placeholder: quad || !b.anim || !has(b.anim) });
  if (fight?.attacks) fight.attacks.forEach((b, i) => add(`attack${i + 1}`, b));
  if (fight?.shot) add('shot', fight.shot);
  if (fight?.combo) fight.combo.forEach((b, i) => add(`combo${i + 1}`, b));
  for (const k of ['heavy', 'dash', 'air']) if (fight?.[k]) add(k, fight[k]);
  return { role, kind: R.kind, skeleton: CHARS[R.kind].skeleton, states, blows };
}

/**
 * What a fighter is doing now, as a state of its role (the debug view's tag, and which clip a model plays):
 * from its act (a blow, a hit, down), its mind (look, check, search: sense.js), its speed and whether it is aware.
 */
export function stateOf(f, role = roleOfFoe(f.def || {})) {
  const a = f.act; const sp = f.ch?.anim?.speed || 0; const dog = role === 'dog';
  if (f.gone || a?.kind === 'down') return 'down';
  if (f.asleep && !a) return dog ? 'rest' : 'asleep';
  if (a?.kind === 'swing') return dog ? 'lunge' : 'attack';
  if (a?.kind === 'shoot') return 'shoot';
  if (a?.kind === 'hurt') return 'hit';
  if (a?.kind === 'stagger' || a?.kind === 'parried') return dog ? 'hit' : 'stagger';
  if (f.guard) return dog ? 'ready' : 'guard';
  if (f.aware) {
    if (dog && f.barkT > 0) return 'bark';
    return sp > 0.5 ? 'chase' : 'ready';
  }
  if (f.mind === 'look') return 'suspicious';
  if (f.mind === 'check') return dog ? (sp > 0.3 ? 'investigate' : 'sniff') : 'investigate';
  if (f.mind === 'search') return dog ? (sp > 0.3 ? 'investigate' : 'sniff') : 'search';
  return sp > 0.3 ? 'patrol' : 'idle';
}

/** Every foe kind (combat.js FOES) with its character kind and role (for the checks). */
export const foeRoles = (FOES) => Object.entries(FOES).map(([type, def]) => ({ type, kind: kindOfFoe(def), role: roleOfFoe(def) }));
