// The principle library: what makes good action-adventure games work,
// distilled from games that do it well. These are principles, never features:
// a generated game must not copy a glider, a wanted level or a mission list,
// it must invent its own system that follows the principles.
//
// Each principle has
//   id, name (Chinese, for people), statement (English, for the model),
//   from     where the idea is seen working (abstract; names a system, not a feature to copy)
//   avoid    what copying instead of learning looks like
//   check    how the tool tests it: 'design' (from design.json, mechanical),
//            'play' (from bot play traces), or 'later' (needs people or assets)
// The design stage must say which principles a game follows and how; the
// checks in checks.js test the ones marked design / play.

export const PRINCIPLES = [
  // --- verbs and movement
  {
    id: 'few-verbs-many-uses',
    name: '动作少，每个多用',
    statement: 'Give the player few verbs (3 to 6). Every verb has at least two uses in different contexts: moving through the world, fighting, and changing the world. A verb with one use is decoration.',
    from: 'Nintendo action-adventures: a small move set where the same move crosses a gap, hits an enemy and solves a puzzle.',
    avoid: 'A long list of single-purpose abilities, one per situation.',
    check: { level: 'design', how: 'each verb lists uses in at least 2 contexts' },
  },
  {
    id: 'combos-not-buttons',
    name: '高级动作从组合里长出来',
    statement: 'Expert moves come from combining basic inputs, verbs and the world (timing, momentum, terrain), not from extra buttons. Name at least one such combination and make it work in the rules.',
    from: 'Games where a jump during another action, or an item used on a slope, becomes a new move that nobody had to teach.',
    avoid: 'Adding a button for every advanced move.',
    check: { level: 'design', how: 'design.combos has at least one entry built only from existing verbs' },
  },
  {
    id: 'shared-budget',
    name: '共用一份预算',
    statement: 'Make at least two verbs draw on one shared, visible resource, so moving and fighting compete and the player makes choices.',
    from: 'Stamina shared by climbing, sprinting and gliding; ammunition shared by traversal tools and weapons.',
    avoid: 'Every verb free and unlimited; or one resource per verb.',
    check: { level: 'design', how: 'a resource is spent by 2 or more verbs' },
  },
  {
    id: 'traversal-is-play',
    name: '移动本身好玩',
    statement: 'Getting from A to B asks for skill or choices (momentum, timing, height, routes, risk), not just holding a direction.',
    from: 'Games where height is an asset to spend, slopes and momentum matter, and a route is a plan.',
    avoid: 'Flat ground and a faster walk.',
    check: { level: 'design', how: 'a traversal verb with a cost, a limit or a skill element' },
  },
  {
    id: 'commit-and-telegraph',
    name: '出手有代价，敌人有预兆',
    statement: 'Attacks commit the attacker for a moment; enemies show a readable wind-up before they hurt. Fights are read and answered, not button mashing.',
    from: 'Melee games with wind-ups, recovery frames and dodges that answer a tell.',
    avoid: 'Instant unavoidable damage; attacks that can be cancelled at any time.',
    check: { level: 'design', how: 'every hostile actor has a telegraph before its attack' },
  },

  // --- world and systems
  {
    id: 'one-rulebook',
    name: '一套规则管所有人',
    statement: 'The same rules apply to the player, enemies and objects: what pushes the player pushes an enemy, what burns a crate burns a creature.',
    from: 'Physics and element systems that do not ask who is standing in the fire.',
    avoid: 'Special cases: enemies immune to the hazards the player suffers, scripted-only interactions.',
    check: { level: 'design', how: 'at least one interaction applies to the player and to an actor' },
  },
  {
    id: 'verbs-meet-materials',
    name: '动作碰上材质会变',
    statement: 'Verbs interact with materials and elements of the world and produce outcomes the player can predict and combine. Write the interaction table.',
    from: 'Worlds where grass burns, metal conducts, water carries, wind pushes.',
    avoid: 'A world that is only scenery and collision.',
    check: { level: 'design', how: 'at least 3 verb x material/actor interactions, involving at least 2 verbs' },
  },
  {
    id: 'living-world',
    name: '世界自己在活',
    statement: 'Some actors follow routines and goals of their own whether or not the player is watching; the player walks into a world that is already happening.',
    from: 'Open worlds whose inhabitants travel, work, fight each other and react to what they see.',
    avoid: 'Enemies that stand still until the player comes near.',
    check: { level: 'design', how: 'at least one actor has a routine independent of the player' },
  },
  {
    id: 'player-sets-the-heat',
    name: '风险的旋钮在玩家手里',
    statement: 'The player\'s own actions raise or lower how strongly the world responds, and the player can choose to calm things down or push further.',
    from: 'Crime and stealth sandboxes where noise and violence escalate the response, and hiding lowers it.',
    avoid: 'Difficulty that only rises with time; a copied wanted-star meter.',
    check: { level: 'design', how: 'worldResponse names what raises it and what lowers it' },
  },
  {
    id: 'enemies-use-the-world',
    name: '敌人也活在规则里',
    statement: 'Enemies can be beaten with the world (pushed off, trapped, lured into hazards), not only by damage numbers.',
    from: 'Games where a ledge, a river or a rolling rock is a weapon.',
    avoid: 'Hit points as the only way to win a fight.',
    check: { level: 'design', how: 'an interaction defeats or disables an actor through the world' },
  },

  // --- exploration and structure
  {
    id: 'landmarks-pull',
    name: '地标牵引',
    statement: 'Tall or striking landmarks are visible from far away and give the player reasons to go there; the next goal is something you can see.',
    from: 'Open worlds built around towers, peaks and skylines seen from every start.',
    avoid: 'A map you need to open to know where to go.',
    check: { level: 'design', how: 'each region has a landmark; the world spec has tall objects' },
  },
  {
    id: 'abilities-open-the-map',
    name: '新能力打开地图',
    statement: 'Gaining an ability or tool changes what parts of the world can be reached or how; old places read differently afterwards.',
    from: 'Exploration games whose map is a lock-and-key graph of abilities.',
    avoid: 'Abilities that only add damage.',
    check: { level: 'design', how: 'a progression step gates a region' },
  },
  {
    id: 'more-than-one-way',
    name: '不止一条路',
    statement: 'Important objectives can be reached or solved in more than one way using different verbs.',
    from: 'Sandboxes where a fort can be climbed, sneaked, burned or driven through.',
    avoid: 'One lock, one key, one route.',
    check: { level: 'design', how: 'at least one objective lists 2 approaches' },
  },
  {
    id: 'teach-then-test',
    name: '先教后考',
    statement: 'Each verb is first met in a safe place where it obviously works, then tested under pressure, then combined with others.',
    from: 'Level design that introduces, develops, twists and then concludes each idea.',
    avoid: 'The first use of a verb being a deadly test.',
    check: { level: 'play', how: 'bots use every verb before the last objective' },
  },
  {
    id: 'cheap-failure',
    name: '失败代价低',
    statement: 'Falling, drowning or losing a fight costs a little and sends the player back near where it happened, so trying risky moves is worth it.',
    from: 'Games with nearby checkpoints and quick retries.',
    avoid: 'Losing all progress; long walks back.',
    check: { level: 'play', how: 'after a fall or defeat the player is back within a few seconds' },
  },
  {
    id: 'change-of-scale',
    name: '换个尺度',
    statement: 'At some point the player moves at a different scale or in a different mode (riding, sailing, flying, a vehicle) that changes which verbs matter and how big the world feels.',
    from: 'Open worlds where a mount, boat or car changes distances and the move set.',
    avoid: 'A vehicle that is only a faster walk.',
    check: { level: 'design', how: 'optional: a mode or vehicle with its own verbs' },
  },
  {
    id: 'clear-goal-open-route',
    name: '目标清楚，路线开放',
    statement: 'The player always knows what they are trying to do next, but chooses the order and the route.',
    from: 'Open worlds with a few named goals and free order.',
    avoid: 'A hidden goal; a corridor of steps in a fixed order.',
    check: { level: 'design', how: 'goal and objectives are named; at least 2 objectives are available at once' },
  },

  // --- feel (needs assets and people; listed so designs aim for it)
  {
    id: 'feedback-channels',
    name: '反馈多通道',
    statement: 'Every main verb answers on several channels (movement, sound, camera, effect, numbers) so it feels strong.',
    from: 'Hit-stop, shake, particles and sound on every hit.',
    avoid: 'Silent numbers changing.',
    check: { level: 'later', how: 'needs the asset and sound pipeline' },
  },
];

export const PRINCIPLE_IDS = new Set(PRINCIPLES.map((p) => p.id));

/** The principles as text for a prompt. */
export function principlesText() {
  return PRINCIPLES.map((p) => `- ${p.id}: ${p.statement} (Seen in: ${p.from} Not: ${p.avoid})`).join('\n');
}
