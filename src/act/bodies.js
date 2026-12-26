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
// The man moves by his table: figure.js plays the clip the table names for each thing (SU.7), and a game may
// swap one (camp.bodies: { man: { states: { idle: 'Clip' } } }, the studio's 配置 page; level.js and trip.js
// carry it, view.js hands it to the figure). The table is checked against ual.json, so a clip the pack does not
// have is refused before a game keeps it, and what is missing is in the data and not in someone's head.
// No three.js here: the fight (combat.js) and the bots read this list in node; view.js draws from it.

/** What a four-legged body can show (quad.js draws each by code). */
export const QUAD_STATES = ['idle', 'walk', 'run', 'alert', 'sniff', 'bark', 'pounce', 'hurt', 'lie', 'down'];

// A body made of parts (SG.1: "不是底座，要创造底座没有的东西"): a game that wants a creature the base has no
// frame for (a ball of snow, a moth, a crab) says what it is made of in its own data, and made.js draws and
// moves it. Nothing here names one creature: the parts are plain shapes, the way it moves is one of a few,
// and a part's role says what moves it.
//   { name, frame: 'made', move: 'roll'|'fly'|'scuttle', hover? (fly: how high, m), aloft? (fly: arrows hit it up there), collider: { radius, height, crouch },
//     parts: [{ shape: 'box'|'ball'|'cyl'|'cone', size: [w,h,d] | [d] | [d,h], at: [x,y,z] (its joint, over the feet),
//               off?: [x,y,z] (the shape from its joint), turn?: [x,y,z] degrees, color?, role?: 'wing'|'leg'|'keep'|'weapon' }] }
// roll: the whole body turns over as it goes (a 'keep' part does not: a face that stays in front);
// fly: it hangs `hover` m up and bobs, its 'wing' parts beat; scuttle: its 'leg' parts step in turns, left and
// right out of step. Every made body also lunges at a blow, is thrown back by one, and falls over when down.
export const MADE_STATES = ['idle', 'move', 'attack', 'hurt', 'down'];
/** The kinds of soldier soldier.js can draw. */
export const ARMY = ['standard', 'pavise', 'lancer', 'engine', 'shooter', 'sapper', 'mortar', 'king'];
export const MOVES = { roll: '滚着走', fly: '扑着翅膀飞', scuttle: '多条腿爬' };
export const SHAPES = { box: 3, ball: 1, cyl: 2, cone: 2 }; // how many numbers its size has

// every clip the figure plays for a body, by what it is doing (figure.js reads the table, SU.7): the moves of
// a weapon (its blows, the pistol's aim) are the weapon's (combat.js WEAPONS, moves.js), not here
export const FRAMES = {
  biped: ['idle', 'walk', 'jog', 'run', 'crouch', 'crouchWalk', 'jumpStart', 'jump', 'land', 'landHard', 'roll', 'climb', 'swim', 'tread',
    'push', 'slide', 'hurt', 'stagger', 'down', 'guard', 'ready', 'swing', 'sit', 'sitTalk', 'talk', 'nod', 'shake', 'work', 'carry'],
  quad: QUAD_STATES,
  made: MADE_STATES,
  soldier: MADE_STATES, // one of the army's, on the man's bones with its own gear (soldier.js): { frame: 'soldier', soldier: 'pavise', collider }
};

/** The states in plain words, for the studio (the base page, the 配置 page). */
export const STATE_NAMES = {
  idle: '站着', walk: '走', jog: '小跑', run: '跑', crouch: '蹲着', crouchWalk: '蹲着走', jumpStart: '起跳', jump: '在空中', land: '落地',
  landHard: '重重落地', roll: '翻滚', climb: '翻上去', swim: '游泳', tread: '踩水', push: '推东西', slide: '滑铲', hurt: '受击', stagger: '失去平衡',
  down: '倒地', guard: '格挡', ready: '拔刀站着', swing: '挥砍', sit: '坐下', sitTalk: '坐着说话', talk: '说话', nod: '点头', shake: '摇头',
  work: '干活', carry: '搬东西', alert: '警觉', sniff: '嗅', bark: '叫', pounce: '扑', lie: '趴下',
  move: '走动', attack: '出手',
};

export const BODIES = {
  man: {
    name: '人', frame: 'biped', model: null,
    collider: { radius: 0.3, height: 1.8, crouch: 1.1 },
    states: {
      idle: 'Idle_Loop', walk: 'Walk_Loop', jog: 'Jog_Fwd_Loop', run: 'Sprint_Loop',
      crouch: 'Crouch_Idle_Loop', crouchWalk: 'Crouch_Fwd_Loop', jumpStart: 'Jump_Start', jump: 'Jump_Loop', land: 'Jump_Land',
      landHard: 'NinjaJump_Land', roll: 'Roll', climb: 'ClimbUp_1m', swim: 'Swim_Fwd_Loop', tread: 'Swim_Idle_Loop',
      push: 'Push_Loop', slide: 'Slide_Loop', hurt: 'Hit_Chest', stagger: 'Idle_Shield_Break', down: 'Hit_Knockback',
      guard: 'Sword_Block', ready: 'Sword_Idle', swing: 'Sword_Regular_A',
      sit: 'Sitting_Idle_Loop', sitTalk: 'Sitting_Talking_Loop', talk: 'Idle_Talking_Loop', nod: 'Yes', shake: 'Idle_No_Loop',
      work: 'Fixing_Kneeling', carry: 'Walk_Carry_Loop',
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
  const b = bodyOf(def, list), c = b.collider, sc = def.scale || 1;
  // one that flies is seen `hover` m up: arrows and aim go there (T.hover). It still walks the ground's ways, so the body
  // that is pushed and finds a path is as it was: making that taller changed who could hold a night.
  // Only for a body that says so (`aloft`): the older games were balanced, and their proofs recorded, without it.
  const up = b.move === 'fly' && b.aloft ? b.hover || 0 : 0;
  return { radius: c.radius * sc, height: c.height * sc, crouchHeight: c.crouch * sc, ...(up ? { hover: up * sc } : {}) };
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
    if (b.frame === 'made') bad.push(...checkMade(id, b));
    if (b.frame === 'soldier' && !ARMY.includes(b.soldier)) bad.push(`${id}：没有这种兵 ${b.soldier}（只有 ${ARMY.join('、')}）`);
    for (const s of need) {
      const v = b.states?.[s];
      if (v == null) { bad.push(`${id}：${s} 没写怎么显示`); continue; }
      if (v === 'proc') { if (b.frame === 'biped') bad.push(`${id}：${s} 写了程序动作，但两条腿的只认动作片段`); continue; }
      const name = typeof v === 'string' ? v : v.standin;
      if (typeof v === 'object' && !v.want) bad.push(`${id}：${s} 是替身，要写缺什么（want）`);
      if (clips && name && !clips.includes(name)) bad.push(`${id}：${s} 用的片段 ${name} 不在动作包里`);
    }
    for (const s of Object.keys(b.states || {})) if (!need.includes(s)) bad.push(`${id}：${s} 不是 ${b.frame} 能做的事`);
  }
  return bad;
}

/** What is wrong with a body made of parts: [] when nothing. */
function checkMade(id, b) {
  const bad = [];
  if (!MOVES[b.move]) bad.push(`${id}：动法 ${b.move} 不认识（只有 ${Object.keys(MOVES).join('、')}）`);
  if (b.move === 'fly' && !(b.hover > 0)) bad.push(`${id}：会飞的要写飞多高（hover）`);
  if (!Array.isArray(b.parts) || !b.parts.length) { bad.push(`${id}：没写由哪些零件拼成（parts）`); return bad; }
  if (b.parts.length > 40) bad.push(`${id}：零件太多（${b.parts.length} 块，最多 40）`);
  b.parts.forEach((p, i) => {
    const n = SHAPES[p.shape];
    if (!n) { bad.push(`${id}：第 ${i + 1} 块的形状 ${p.shape} 不认识（box、ball、cyl、cone）`); return; }
    if (!Array.isArray(p.size) || p.size.length !== n || !p.size.every((v) => v > 0 && v < 20)) bad.push(`${id}：第 ${i + 1} 块 ${p.shape} 的大小要 ${n} 个正数`);
    if (!Array.isArray(p.at) || p.at.length !== 3 || !p.at.every(Number.isFinite)) bad.push(`${id}：第 ${i + 1} 块要写在哪（at: [x,y,z]）`);
    if (p.role && !['wing', 'leg', 'keep', 'weapon'].includes(p.role)) bad.push(`${id}：第 ${i + 1} 块的 role ${p.role} 不认识（wing、leg、keep、weapon）`);
  });
  if (b.move === 'fly' && !b.parts.some((p) => p.role === 'wing')) bad.push(`${id}：会飞的要有翅膀（role: 'wing'）`);
  if (b.move === 'scuttle' && !b.parts.some((p) => p.role === 'leg')) bad.push(`${id}：爬的要有腿（role: 'leg'）`);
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

/**
 * The body table as a game has it: the base's, with the game's own clips over each body's (camp.bodies,
 * SU.7). Shared by the figure (view.js), the check and the studio.
 */
export function bodiesOf(own = null, list = BODIES) {
  if (!own) return list;
  const out = { ...list };
  for (const [id, b] of Object.entries(own)) {
    if (list[id]) out[id] = { ...list[id], states: { ...list[id].states, ...(b.states || {}) } };
    else if (b.frame === 'made' || b.frame === 'soldier') out[id] = madeBody(b); // a body the game made itself (SG.1)
  }
  return out;
}

/** A game's own body of parts as the list holds it: drawn by code (every state 'proc'), the whitebox. */
export function madeBody(b) {
  return { model: null, ...b, states: Object.fromEntries(MADE_STATES.map((s) => [s, 'proc'])) };
}

// What of a body a game can set (the studio, SU.7; config.js): which clip shows each thing a two-legged body does,
// one of the pack's clips (a field of type clip: the studio plays it on a figure as it is picked). A four-legged
// body is drawn by code and has nothing to swap. The clip names come from the pack (anim/names.js, ctx.clips).
const clipName = (v) => (typeof v === 'string' ? v : v?.standin);
// what people get to swap themselves (SU.13): the three every player sees all the time; the rest is the AI's
const PEOPLE_STATES = ['idle', 'walk', 'run'];
export const CONFIG = {
  id: 'body', name: '人物的动作', base: 'bodies', defaults: BODIES,
  about: '每种人物做每件事时放哪段动作片段，主角、敌人、游戏里的人都照这张表动；四条腿的是程序画的，没有片段可换。',
  store: { kinds: 'bodies', all: true, plain: true },
  note: (e) => `${{ quad: '四条腿', made: '零件拼的', soldier: '兵' }[e.base.frame] || '两条腿'}${e.base.model ? '' : '，白模'}`,
  fields: FRAMES.biped.filter((k) => k !== 'swing').map((k) => ({
    k, name: STATE_NAMES[k] || k, type: 'clip', people: PEOPLE_STATES.includes(k), about: '这件事放的片段',
    if: (e) => e.base.frame === 'biped' && e.base.states[k] !== 'proc',
    get: (e) => clipName(e.obj.states?.[k] ?? e.base.states[k]),
    set: (e, v) => { const b = e.write(); b.states = { ...(b.states || {}), [k]: v }; },
    standin: (e) => (typeof e.base.states[k] === 'object' && !e.obj.states?.[k] ? e.base.states[k].want : null),
  })),
  check: (ctx) => checkBodies(bodiesOf(ctx.camp.bodies), ctx.clips).map((x) => `人物的动作：${x}`),
};
