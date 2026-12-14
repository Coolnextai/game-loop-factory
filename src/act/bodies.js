// The body list (plan SC.6, docs/23 §3.5): what shape a kind of foe, townsperson or animal has, as data. A new
// species is a new entry here, not new code: its frame (two legs or four), its size at scale 1, its
// collider, and a table from each thing it can do to how that is shown. A kind (combat.js FOES, a level's
// foeKinds, a mod's `kind`) says `body: 'dog'`; with none it is a man. Its `scale` is then a size against
// its own body, so a dog at scale 1 is a dog and a cat is not a small man.
//
// The table's values:
//   'Clip_Name'              a clip in anim/ual.json (the free pack the man moves with)
//   'proc'                   made by code (quad.js: the four-legged whitebox needs no clips)
//   { standin, want }        nothing for it yet: `standin` is shown meanwhile, `want` says what is missing
//                            (the page docs/23 §5 lists them; new clips wait for the user's call on licences)
// `model: null` means the whitebox (boxes) is drawn; a model comes with the same asset call.
//
// The man still moves the way figure.js always moved him; his table is the list of what the pack has and
// lacks, checked against ual.json by the tests, so the lack is in the data and not in someone's head.
// No three.js here: the fight (combat.js) and the bots read this list in node; view.js draws from it.

/** What a four-legged body can show (quad.js draws each by code). */
export const QUAD_STATES = ['idle', 'walk', 'run', 'alert', 'sniff', 'bark', 'pounce', 'hurt', 'lie', 'down'];

export const FRAMES = {
  biped: ['idle', 'walk', 'jog', 'run', 'crouch', 'crouchWalk', 'jump', 'land', 'roll', 'climb', 'swim', 'hurt', 'down', 'guard', 'swing', 'sit', 'talk', 'carry'],
  quad: QUAD_STATES,
};

export const BODIES = {
  man: {
    name: '人', frame: 'biped', model: null,
    collider: { radius: 0.3, height: 1.8, crouch: 1.1 },
    states: {
      idle: 'Idle_Loop', walk: 'Walk_Loop', jog: 'Jog_Fwd_Loop', run: 'Sprint_Loop',
      crouch: 'Crouch_Idle_Loop', crouchWalk: 'Crouch_Fwd_Loop', jump: 'Jump_Loop', land: 'Jump_Land',
      roll: 'Roll', climb: 'ClimbUp_1m', swim: 'Swim_Fwd_Loop', hurt: 'Hit_Chest', down: 'Hit_Knockback',
      guard: 'Sword_Block', swing: 'Sword_Regular_A',
      sit: { standin: 'Crouch_Idle_Loop', want: '坐下（镇上的人坐着歇、守卫坐着打盹）' },
      talk: { standin: 'Idle_Loop', want: '说话的手势（镇上的人聊天、喊话）' },
      carry: { standin: 'Walk_Loop', want: '抱着、扛着东西走（搬货、偷东西往外运）' },
    },
  },
  dog: {
    name: '狗', frame: 'quad', model: null,
    size: { shoulder: 0.5, length: 0.8, width: 0.26 },
    // the collider is the one the dog always had (a man's at 0.6): its eyes see over what they saw over
    // before. A real dog's eyes are lower (about 0.5 m); lowering them changes where a crouching hero can
    // hide from it, so that waits for a playtest (SC.6 note).
    collider: { radius: 0.18, height: 1.08, crouch: 0.66 },
    states: Object.fromEntries(QUAD_STATES.map((s) => [s, 'proc'])),
  },
};

/** The body of a kind (a FOES entry or a level's kind laid over one): its `body`, or the man. */
export function bodyOf(def = {}, list = BODIES) {
  const b = list[def.body || 'man'];
  if (!b) throw new Error(`unknown body ${def.body}`);
  return b;
}

/** The collider of a kind: its body's, times its scale (combat.js makes the character with it). */
export function colliderOf(def = {}, list = BODIES) {
  const c = bodyOf(def, list).collider; const sc = def.scale || 1;
  return { radius: c.radius * sc, height: c.height * sc, crouchHeight: c.crouch * sc };
}

/**
 * What is wrong with a body list: [] when nothing. `clips` (the names in anim/ual.json) checks that every
 * clip a table names is there. Every frame's states need a line; numbers must be positive.
 */
export function checkBodies(list = BODIES, clips = null) {
  const bad = [];
  for (const [id, b] of Object.entries(list)) {
    const need = FRAMES[b.frame];
    if (!need) { bad.push(`${id}：没有这种骨架 ${b.frame}`); continue; }
    if (!b.name) bad.push(`${id}：没写名字`);
    for (const k of ['radius', 'height', 'crouch']) if (!(b.collider?.[k] > 0)) bad.push(`${id}：碰撞体 ${k} 要是正数`);
    if (b.frame === 'quad') for (const k of ['shoulder', 'length']) if (!(b.size?.[k] > 0)) bad.push(`${id}：四条腿的要写 size.${k}`);
    for (const s of need) {
      const v = b.states?.[s];
      if (v == null) { bad.push(`${id}：${s} 没写怎么显示`); continue; }
      if (v === 'proc') { if (b.frame !== 'quad') bad.push(`${id}：${s} 写了程序动作，但两条腿的只认动作片段`); continue; }
      const name = typeof v === 'string' ? v : v.standin;
      if (typeof v === 'object' && !v.want) bad.push(`${id}：${s} 是替身，要写缺什么（want）`);
      if (clips && name && !clips.includes(name)) bad.push(`${id}：${s} 用的片段 ${name} 不在动作包里`);
    }
    for (const s of Object.keys(b.states || {})) if (!need.includes(s)) bad.push(`${id}：${s} 不是 ${b.frame} 能做的事`);
  }
  return bad;
}

/** What each body still lacks, for docs/23 §5 and the tests: [{ body, state, standin, want }]. */
export function wantsOf(list = BODIES) {
  const out = [];
  for (const [id, b] of Object.entries(list)) {
    if (b.model == null) out.push({ body: id, state: null, standin: '白盒', want: `${b.name}的模型` });
    for (const [s, v] of Object.entries(b.states || {})) if (typeof v === 'object') out.push({ body: id, state: s, standin: v.standin, want: v.want });
  }
  return out;
}
