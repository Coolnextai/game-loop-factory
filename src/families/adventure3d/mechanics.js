// The mechanics library: HOW to build kinds of mechanics well on this engine.
// The principle library (principles.js) says what a good system is for; this
// says how a mechanic of a given kind is put together, tested and tuned, so
// the rules a model writes work the first time and their self-tests test the
// right thing.
//
// It is a reference, not a menu. A design invents its own verbs and systems
// from the principles; for a verb or system it already has, it may cite the
// entry that describes how that kind of mechanic works. The code stage then
// gets the cited entries in full. Entries are named by what they do (being
// carried by a summoned helper), never by a feature of an existing game.
//
// Written for this engine: 30 ticks per second, metres, gravity 24 m/s^2 by
// default, deterministic rules (E.rand only), plain-JSON state. Starting
// values come from common practice in the genre and are starting points, not
// measured truths; the pitfalls include what went wrong in real generated
// games here (docs/08).
//
// Each entry:
//   id, name (Chinese, for people), kind (movement | combat | foes | world | puzzle | frame)
//   for      one line: the kind of verb or system it is the how for (shown to the design)
//   state    what the rules keep in state
//   steps    what happens each tick or on each event, in order
//   tests    self-tests that pin the mechanic down (ticks and metres); write them
//            from positions the test computes, not guesses
//   params   [name, low, start, high, unit, what lower / higher does]
//   world    what the world must provide for it (given to the world stage)
//   pitfalls what goes wrong

export const MECHANICS = [
  // ---------------------------------------------------------------- movement
  {
    id: 'jump-and-land',
    name: '起跳与落点',
    kind: 'movement',
    for: 'any jump, hop, vault or leap: committing to an arc and landing where you meant to',
    state: 'grounded flag, ticks since leaving the ground, buffered jump tick, air-control fraction, jumps or air actions left',
    steps: [
      'Accept a jump while grounded or within the grace ticks after walking off an edge (coyote time).',
      'A jump pressed a few ticks before landing is buffered and fires on the landing tick.',
      'Releasing the button while still rising cuts the upward speed (variable height); falling uses a stronger gravity than rising so jumps feel crisp.',
      'In the air the player keeps most of the run speed but steers with reduced control; air actions refill on landing.',
    ],
    tests: [
      'Walk off a ledge and press jump 2 ticks later: the jump still fires (grace).',
      'Press jump 3 ticks before touching the ground: the jump fires on the landing tick, once.',
      'Two presses of the air action in one jump use it once; after landing it is available again.',
      'No test of how far or how high: the movement probe measures the real jump by playing, and the checks compare it with the world.',
    ],
    params: [
      ['jump grace after the edge', 0, 3, 5, 'ticks', 'stricter edges / more forgiving'],
      ['jump buffer before landing', 0, 3, 6, 'ticks', 'needs exact timing / can fire jumps you did not mean'],
      ['air control', 0.4, 0.65, 1, 'of ground acceleration', 'committed arcs / floaty steering'],
      ['fall gravity multiplier', 1, 1.6, 2.2, 'x rising gravity', 'floaty / snappy'],
    ],
    world: 'Gaps on required routes no wider than the measured jump; landing spots at least 2 m deep.',
    pitfalls: [
      'The engine body already has a step height; a "vault" that only sets vertical speed may not clear a ledge the design promises. The movement probe will report the real height; declare what the rules really do.',
      'Self-tests that measured jump distance or ledge height with hand-computed geometry failed again and again in real runs (a 3.5 m dash test failed three fixes in a row) while the probe measured fine. Leave the numbers to the probe.',
    ],
  },
  {
    id: 'climb-and-vault',
    name: '攀爬与翻越',
    kind: 'movement',
    for: 'getting onto ledges and up walls: auto-vault low things, pull up onto mid ones, climb high ones while a budget lasts',
    state: 'climbing flag, the surface being climbed, climb budget (stamina or similar), grab cooldown',
    steps: [
      'Each tick while moving, probe about 1 m ahead at feet, waist and above head heights (E.topAt and solid objects).',
      'An obstacle up to about knee height is stepped over; up to about 2 m is pulled up onto in a short move; higher than that starts climbing if the surface allows it.',
      'Climbing moves along the surface at a slow speed and drains the budget; at zero the player lets go and falls.',
      'At the top edge the player pulls up onto the surface; a jump while climbing kicks off a short distance to another surface.',
    ],
    tests: [
      'Climbing for 30 ticks spends the stated budget (set the climbing state directly against a tall wall in a tiny world).',
      'With the budget set to 0 the player lets go and does not climb; on the ground it recovers after the delay.',
      'No test of how high the player gets: the movement probe measures it.',
    ],
    params: [
      ['climb speed', 0.8, 1.2, 2.5, 'm/s', 'slow, deliberate / fast'],
      ['climb budget', 5, 10, 20, 's of climbing', 'short climbs only / any wall'],
      ['pull-up height', 1.2, 2, 2.4, 'm', 'more climbing / more flowing'],
      ['budget recovery delay', 0.5, 1, 2, 's', 'quick / punishing'],
    ],
    world: 'Mark what can be climbed (a material or object kind) and say it in the design; climbable walls on required routes must be shorter than the climb budget allows, or have ledges to rest on.',
    pitfalls: [
      'Declared climb heights must match what the rules do: the movement probe measures the real climb height and the world is built for the declared one.',
    ],
  },
  {
    id: 'tether-and-swing',
    name: '拉索与摆荡',
    kind: 'movement',
    for: 'a line to an anchor (rope, chain, vine, hook) that pulls the player or lets them swing across',
    state: 'anchor point, rope length, tethered flag, swing velocity, cooldown',
    steps: [
      'On the button, pick the best anchor within reach (distance and facing; nearest wins ties by id) with nothing solid in between.',
      'While tethered: either reel in toward the anchor at a set speed, or swing as a pendulum (keep the body at rope length from the anchor; gravity along the arc).',
      'On release keep the current velocity: a release near the bottom of the swing carries the player forward.',
      'Detaching ends on landing, on hitting a wall, or after a maximum time.',
    ],
    tests: [
      'An anchor within reach in front is taken (tethered flag set, verb event emitted); an anchor beyond reach is not; an anchor behind a wall is not.',
      'While tethered the distance to the anchor never exceeds the rope length.',
      'Released at rest under the anchor, the player drops straight down (no free distance).',
    ],
    params: [
      ['anchor reach', 8, 15, 30, 'm', 'anchors must be dense / long lines'],
      ['reel speed', 8, 14, 22, 'm/s', 'slow, readable / fast'],
      ['swing release boost', 1, 1.15, 1.4, 'x speed', 'physical / generous'],
    ],
    world: 'Anchors along the route no farther apart than reach + release distance (measure it); an anchor above the start of every swing gap. A link using this verb must span no more than the measured swing.',
    pitfalls: [
      'A world placed an anchor 18 m from the take-off for a swing that carries 8-14 m; the link probe failed and the code was blamed. Keep link spans inside the swing range.',
    ],
  },
  {
    id: 'slow-descent',
    name: '空中减速下降',
    kind: 'movement',
    for: 'anything that turns height into distance: wings, cloth, a sail, a leaf, an updraft ride',
    state: 'descending flag, budget it draws on, lift zones the player is in',
    steps: [
      'Only in the air and falling (or already descending): holding the button caps the fall speed and keeps forward speed.',
      'Distance per height (glide ratio) is the main number: the promised glide is horizontal metres per metre dropped.',
      'Lift zones (wind, heat, vents) add upward speed while descending inside them; leaving the zone ends the lift, not the descent.',
      'Landing, entering water or the budget running out ends it.',
    ],
    tests: [
      'Holding on the ground does nothing; holding while rising does not start it unless the design says so.',
      'While descending the fall speed never exceeds the cap; with the budget at 0 the descent ends.',
      'Descending inside a lift zone gains height; the test steers to the zone centre so the player does not drift out.',
    ],
    params: [
      ['glide ratio', 2, 4, 8, 'm forward per m dropped', 'short hops / crosses the map'],
      ['fall speed cap', 1, 2.5, 4, 'm/s', 'hangs in the air / drops quickly'],
      ['lift', 4, 8, 14, 'm/s up inside a lift zone', 'barely rises / shoots up'],
    ],
    world: 'Launch heights and landing spots that fit the glide ratio; lift zones big enough (at least 4 m across) that a descending player stays inside.',
    pitfalls: [
      'In the hand-written example the descent ended as soon as the player rose, so an updraft could never lift anyone; the link probe caught it.',
    ],
  },
  {
    id: 'summoned-helper',
    name: '召唤坐骑或载具',
    kind: 'movement',
    for: 'a mount, boat, cart or creature that is called, then carries the player faster or across what feet cannot cross',
    state: 'helper position and mode (away, coming, waiting, ridden), call cooldown, riding flag, helper budget',
    steps: [
      'Calling: if the helper is far, it comes toward the player and arrives within a few seconds (or appears at the nearest open spot); calling in a tight space fails with a visible reason.',
      'Getting on is automatic on contact or one press near it, and takes under a second; getting off is one press.',
      'Riding replaces the player movement numbers (faster, maybe swims, cannot climb or fit through doors).',
      'Sprinting on the helper spends its budget; at zero it falls back to its normal speed.',
    ],
    tests: [
      'Call from 40 m away: within 150 ticks the helper is within 2 m of the player.',
      'A rule-made route using it works with ONE input pattern from the start: press the call button and keep walking toward the destination (auto-mount on contact, or the helper carries the player directly). The link probe only presses the verb button and walks; it does not walk to the helper first.',
      'Riding cannot enter a 1.5 m wide gap that the player on foot can.',
    ],
    params: [
      ['arrival time', 2, 4, 8, 's', 'instant / believable'],
      ['ride speed', 8, 12, 18, 'm/s', 'slightly faster / crosses the map'],
      ['sprint budget', 4, 8, 15, 's', 'short bursts / long rides'],
    ],
    world: 'Open ground at least 4 m wide along riding routes; doors and narrow spots where the player must get off on purpose.',
    pitfalls: [
      'A knight game had a call-the-horse route that needed walking to the horse first: the probe could not ride it and the world had to change. Make the helper come to the player.',
    ],
  },

  // ---------------------------------------------------------------- combat
  {
    id: 'telegraph-and-timing',
    name: '前摇、有效、收招',
    kind: 'combat',
    for: 'any attack or action with a timing window: strikes, blocks, parries, enemy attacks the player must read',
    state: 'per action: phase (windup, active, recovery), phase start tick, targets already hit this swing',
    steps: [
      'Every attack runs windup, then active ticks (when it hits), then recovery (when it can be punished).',
      'Hits are checked only during active ticks, once per target per swing.',
      'A defensive action works only if its window overlaps the incoming active ticks.',
      'Enemy windups are long enough to read and are shown (an event the shell can display).',
    ],
    tests: [
      'An enemy attack with windup 9 and active 3 ticks: a block at tick 9 (active start) succeeds, at tick 8 fails, at tick 11 succeeds, at 12 fails.',
      'One swing that overlaps a target for all its active ticks hits it once.',
      'A missed heavy attack cannot start another action before its recovery ends.',
    ],
    params: [
      ['enemy windup', 6, 9, 20, 'ticks', 'reflex test / easy to read'],
      ['defence window', 1, 3, 5, 'ticks', 'expert timing / forgiving'],
      ['recovery after a miss', 6, 12, 20, 'ticks', 'mashing works / misses are punished'],
      ['input buffer', 0, 3, 6, 'ticks', 'exact / may fire unwanted actions'],
    ],
    world: '',
    pitfalls: [
      'Windups under about 9 ticks (0.3 s) cannot be reacted to; they become memorisation.',
      'Emit an event at windup start (for example "telegraph") so the shell can show it; an attack without a sign is unfair.',
    ],
  },
  {
    id: 'stamina-and-dodge',
    name: '共用体力与闪避',
    kind: 'combat',
    for: 'one budget shared by attacking, dodging, sprinting or climbing; a dodge with untouchable ticks',
    state: 'budget and maximum, ticks since last spend, exhausted flag, dodge tick, buffered input',
    steps: [
      'An action may start whenever the budget is above zero and may take it to zero; at zero the player is exhausted and recovery waits longer.',
      'A dodge ignores hits during its middle ticks (not the first one or two, so dodging too early still fails).',
      'Input pressed during an action is buffered and fires at the first tick the action can be cancelled; old buffered input is dropped.',
      'The budget recovers after a delay without spending.',
    ],
    tests: [
      'A hit landing on dodge tick 3 does no damage; on tick 10 it does.',
      'With budget 5 a dodge still happens and leaves 0; for the next 45 ticks the budget does not rise.',
      'An attack pressed on dodge tick 8 with cancel tick 13 starts on tick 13.',
    ],
    params: [
      ['budget', 60, 100, 150, 'points', 'few actions / many'],
      ['dodge cost', 10, 20, 30, 'points', 'dodge freely / dodge with care'],
      ['untouchable ticks', 4, 6, 8, 'ticks', 'precise / generous'],
      ['recovery', 30, 45, 60, 'points/s', 'slow / quick'],
    ],
    world: '',
    pitfalls: ['Show the budget in observe() so the HUD can draw it; a hidden budget feels like random failure.'],
  },
  {
    id: 'poise-and-stagger',
    name: '韧性与硬直',
    kind: 'combat',
    for: 'enemies (or the player) that flinch, then break open after enough pressure; heavy hits that matter for more than damage',
    state: 'poise and maximum, ticks since last hit, armoured-action flag, staggered-until tick',
    steps: [
      'Each hit removes poise as well as health; during an armoured action a light hit removes poise but does not interrupt.',
      'At zero poise the target is staggered for a while and open to a strong follow-up; poise refills when the stagger starts.',
      'Poise recovers after some ticks without being hit; a hit restarts the delay.',
    ],
    tests: [
      'Poise 30 and light hits of 10: the third hit staggers; a hit during the stagger does not stagger again.',
      'Hit, wait 59 ticks, hit: no recovery happened between (delay 60).',
    ],
    params: [
      ['enemy poise', 20, 30, 50, 'points', 'staggers often / tanky'],
      ['stagger', 20, 30, 45, 'ticks', 'brief / long opening'],
      ['recovery delay', 30, 60, 120, 'ticks', 'pressure must be constant / forgiving'],
    ],
    world: '',
    pitfalls: [],
  },
  {
    id: 'damage-and-defense',
    name: '伤害与减伤',
    kind: 'combat',
    for: 'a damage rule that stays readable: how much a hit takes off, what reduces it, how many hits a foe or the player takes',
    state: 'health, shield or armour, damage multipliers, chain depth of on-hit effects',
    steps: [
      'Decide hits-to-defeat first (for example 3 light hits for a small foe, the player survives 4 to 6 hits) and derive damage from it.',
      'Reduction as a fraction that saturates (defence / (defence + K)), capped; never below 1 damage.',
      'Shields absorb before health. Effects triggered by a hit do not trigger further hits (depth 1).',
    ],
    tests: [
      'A small foe dies to exactly the designed number of light hits.',
      'An on-hit effect that heals or damages does not recurse.',
    ],
    params: [
      ['player hits to defeat', 3, 5, 8, 'hits', 'tense / forgiving'],
      ['small foe hits to defeat', 1, 3, 5, 'hits', 'mowing / grinding'],
      ['reduction cap', 0.6, 0.75, 0.85, 'fraction', ''],
    ],
    world: '',
    pitfalls: ['Integer health and integer damage keep state hashes stable.'],
  },
  {
    id: 'cooldown-and-charge',
    name: '冷却与充能',
    kind: 'combat',
    for: 'actions limited by time or charges instead of (or as well as) a shared budget',
    state: 'per action: ticks until ready, charges and maximum, charge refill tick',
    steps: [
      'Pressing a not-ready action does nothing to the state but emits a "not ready" event.',
      'Charges refill one at a time; using the last charge starts the refill if it was not running.',
      'Big actions can charge from doing things (hits landed, objectives touched) rather than time.',
    ],
    tests: [
      'Cooldown 90 ticks: pressed at tick 0 and 89 fires once; at 90 fires again.',
      'Two charges used back to back; the first returns after one refill period.',
    ],
    params: [
      ['cooldown', 30, 90, 300, 'ticks', 'spammable / a decision'],
      ['charges', 1, 2, 3, '', ''],
    ],
    world: '',
    pitfalls: ['Count with ticks, never with fractions of seconds that accumulate rounding.'],
  },
  {
    id: 'aim-and-throw',
    name: '投掷、瞄准与落点',
    kind: 'combat',
    for: 'throwing, shooting or casting at things: picking the target and flying there',
    state: 'projectiles (position, velocity, owner, ticks left), current soft target',
    steps: [
      'Pick a soft target: the best candidate inside a cone in front of the player within range (angle first, then distance, ties by id); none means straight ahead.',
      'Launch with a fixed speed toward the target (or a ballistic arc that lands on it); step the projectile each tick and test the segment from last to new position against solids and targets.',
      'Resolve the first contact only; remove the projectile.',
    ],
    tests: [
      'The test places the target at a computed spot 6 m straight in front of the player (use the player yaw), with nothing else moving the player, and the throw hits within 30 ticks.',
      'A target 3 m behind the player is not picked.',
      'The same throw from the same state lands at the same place twice.',
    ],
    params: [
      ['range', 8, 15, 30, 'm', 'close / long'],
      ['assist cone', 10, 25, 45, 'degrees half-angle', 'precise / forgiving'],
      ['projectile speed', 10, 18, 30, 'm/s', 'leads needed / near instant'],
    ],
    world: 'Targets the design means to be hit from afar need a standing spot within range and a clear line.',
    pitfalls: [
      'A self-test threw from where wind had pushed the player and missed by 2.7 m; the rule was fine, the test was not. Compute positions in tests and keep the player still.',
    ],
  },
  {
    id: 'hit-weight',
    name: '受击分量感',
    kind: 'combat',
    for: 'making hits read as light or heavy: brief freezes, knockback, flashes',
    state: 'per body: freeze ticks left; event list',
    steps: [
      'On a hit, freeze the attacker and the target (not the world) for a few ticks by hit weight; several hits in one tick take the largest freeze, not the sum.',
      'Knockback scales with weight; emit a hit event with the weight so the shell can shake or flash.',
    ],
    tests: ['One sweep hitting three foes freezes the attacker for the largest single freeze.'],
    params: [
      ['light freeze', 1, 2, 3, 'ticks', ''],
      ['heavy freeze', 2, 3, 5, 'ticks', ''],
      ['knockback', 1, 3, 6, 'm', ''],
    ],
    world: '',
    pitfalls: ['Freezes count in ticks of the rules; never pause the whole step.'],
  },

  // ---------------------------------------------------------------- foes
  {
    id: 'senses-and-alert',
    name: '感知与警觉',
    kind: 'foes',
    for: 'watchers that see and hear: guards, beasts, sentries; anything the player sneaks past or is noticed by',
    state: 'per watcher: state (calm, suspicious, searching, hostile), alert 0..100, last known player position, facing, patrol index',
    steps: [
      'Update senses every few ticks: sight needs range, a view cone and a clear line (E.lineOfSight); it raises alert faster up close and slower when crouched or in shade.',
      'Noise events (with a loudness and position) raise alert by loudness falling with distance.',
      'Thresholds move calm to suspicious to hostile; a sign event on every change.',
      'Losing the player: search the last known position for a while, then suspicious, then calm. Never jump from hostile straight to calm.',
      'Nearby watchers share the last known position after a short delay.',
    ],
    tests: [
      'A watcher facing the player 8 m away with a full wall between: alert does not rise in 60 ticks.',
      'Same without the wall: alert passes the suspicious threshold within 30 ticks.',
      'After losing the player, the watcher reaches the last known position and returns to calm only through searching.',
    ],
    params: [
      ['sight range', 10, 18, 30, 'm', 'easy to sneak / tense'],
      ['view cone', 60, 90, 120, 'degrees full', ''],
      ['time seen before hostile', 15, 24, 45, 'ticks', 'unforgiving / readable'],
      ['search time', 150, 300, 600, 'ticks', ''],
      ['share radius', 5, 15, 30, 'm', ''],
    ],
    world: 'Cover (solid, at least 1.8 m tall) along sneaking routes; patrols with turn points so there are windows to cross.',
    pitfalls: ['The player must be able to see the state: put each watcher\'s state and alert in observe().'],
  },
  {
    id: 'attack-turns',
    name: '群敌轮流进攻',
    kind: 'foes',
    for: 'groups of foes that take turns attacking so fights stay readable',
    state: 'attack tokens free, which foe holds one, per-foe cooldown',
    steps: [
      'A foe that wants to attack asks for a token; without one it circles at a distance or threatens.',
      'Tokens return when the attack ends, the foe is staggered or defeated; a short cooldown follows.',
    ],
    tests: ['Five foes around the player with 2 tokens: never more than 2 in an attack phase on any tick over 300 ticks.'],
    params: [
      ['melee tokens', 1, 2, 4, '', 'one at a time / overwhelming'],
      ['cooldown after an attack', 15, 45, 90, 'ticks', ''],
    ],
    world: '',
    pitfalls: [],
  },
  {
    id: 'phased-boss',
    name: '分阶段的强敌',
    kind: 'foes',
    for: 'one strong foe that tests what the game taught, in phases',
    state: 'health, phase, move pool with cooldowns and range conditions, last move and repeat count',
    steps: [
      'Choose moves by range and cooldown with E.rand weights; never the same move more than twice in a row.',
      'Crossing a health threshold switches phase after the current move ends, once; the switch is shown.',
      'Each phase adds one new move and recombines the old ones; windups of big moves are longer.',
    ],
    tests: ['At 60% health the phase changes after the current move ends, exactly once.', 'No move repeats three times in 600 ticks of a scripted fight.'],
    params: [
      ['moves per phase', 3, 4, 6, '', ''],
      ['big move windup', 12, 15, 24, 'ticks', ''],
    ],
    world: 'An arena with room to dodge (at least 12 m across), no cheap safe spot.',
    pitfalls: ['A strong foe that the bot can beat by standing still is not a test; random play must not win.'],
  },
  {
    id: 'encounter-mix',
    name: '遭遇编排',
    kind: 'foes',
    for: 'deciding which foes meet the player together, and when',
    state: 'per encounter: budget, roles of foes (fodder, tank, ranged, support), waves left',
    steps: [
      'Each encounter has a budget; foes cost by role; mix roles so the player must choose whom to deal with first.',
      'Waves: the next starts when few of the current remain; cap tanks alive at once.',
    ],
    tests: ['An encounter never spends more than its budget; at most the cap of tanks alive on any tick.'],
    params: [['encounter budget', 5, 10, 20, 'points', '']],
    world: 'Encounter spots placed away from the spawn and from each other.',
    pitfalls: [],
  },

  // ---------------------------------------------------------------- world
  {
    id: 'world-heat',
    name: '世界被惹恼的程度',
    kind: 'world',
    for: 'a world that reacts to how loud or unlawful the player is: attention, alarm, anger of a place, the volcano waking',
    state: 'heat level, witnesses, last known position, ticks since last seen, decay',
    steps: [
      'Acts add heat by severity only if someone or something perceives them (a witness, noise in range); unseen acts add nothing or little.',
      'Heat tiers change the world: more watchers, wider searches, harder routes, or a timer running faster.',
      'Heat falls when the player stays unseen (or does quiet acts the design names); show the tier and its change.',
      'A tier is crossed once per rise: crossing triggers its effect once, staying above does not re-trigger.',
    ],
    tests: [
      'An act with no witness in range leaves heat unchanged.',
      'Heat at 3 plus an act of 2 reaches tier 5 and triggers its effect once; the next tick at 5 does not trigger again.',
      'Unseen for the cooling time, heat drops a tier.',
    ],
    params: [
      ['cooling time per tier', 150, 300, 600, 'ticks', ''],
      ['witness range', 10, 20, 35, 'm', ''],
    ],
    world: 'Places to hide or go quiet; witnesses placed where the loud acts happen.',
    pitfalls: ['A design claiming player-sets-the-heat must make both raising and lowering real in the rules.'],
  },
  {
    id: 'group-standing',
    name: '对各方的立场',
    kind: 'world',
    for: 'groups whose attitude to the player changes with what the player does for or against them',
    state: 'standing per group, relation between groups, unlocked things',
    steps: [
      'Acts change standing with the affected group; rival groups move the other way by a fraction.',
      'Crossing thresholds opens or closes things (a gate, a trade, safe passage) and changes how members act.',
    ],
    tests: ['Helping A by 100 lowers rival B by 50; neutral C is unchanged.', 'Below the hostile threshold, B members attack on sight.'],
    params: [['rival fraction', 0.25, 0.5, 1, '', '']],
    world: 'Each group has a place the player can enter or be kept out of.',
    pitfalls: [],
  },
  {
    id: 'daily-routines',
    name: '人物的日程',
    kind: 'world',
    for: 'people or creatures who follow a routine, so finding, following or avoiding them is a matter of timing',
    state: 'world clock in ticks, per actor: routine (time span -> place, activity), current step, interrupted-until tick',
    steps: [
      'A short day (a few minutes) is divided into spans; each actor walks to the place of the current span and does its activity.',
      'When interrupted (talked to, alarmed), react, then return to the routine after a while.',
      'Far from the player, an actor may simply be placed where the routine says.',
    ],
    tests: ['At the tick of the evening span the actor is within 3 m of its evening place (run the clock forward).', 'After an interruption the actor resumes its routine within the stated ticks.'],
    params: [
      ['day length', 2, 4, 8, 'minutes', 'busy / slow'],
      ['resume after interruption', 150, 300, 900, 'ticks', ''],
    ],
    world: 'Each routine place exists as an object or region, reachable on foot by the actor.',
    pitfalls: ['A routine the player cannot see is invisible: show where people are in observe() or with signs.'],
  },
  {
    id: 'landmarks-and-discovery',
    name: '地标与发现',
    kind: 'world',
    for: 'finding the way by what you can see; places that count as found when reached',
    state: 'landmarks and discovery radius, discovered set',
    steps: [
      'Every region has one tall landmark seen from afar; objectives sit near or point toward landmarks.',
      'A place is discovered once, when the player first comes within its radius; seeing it from afar does not count.',
    ],
    tests: ['Reaching a place by two different routes records one discovery.'],
    params: [['discovery radius', 5, 10, 20, 'm', '']],
    world: 'One landmark at least 8 m tall per region, visible from the spawn or the region entrance.',
    pitfalls: [],
  },
  {
    id: 'ability-gates',
    name: '能力门与回访',
    kind: 'world',
    for: 'places seen early and reached later with a new ability or tool, giving reasons to return',
    state: 'abilities held, gates seen',
    steps: [
      'Show the obstacle before the ability that passes it, near a route the player will pass again.',
      'The new ability is tried once safely right after it is gained.',
      'unlockAll() grants every ability so the checks can measure the full movement.',
    ],
    tests: ['Before the ability the gated ledge cannot be reached; after granting it, the same input reaches it.'],
    params: [['abilities', 1, 2, 4, '', '']],
    world: 'Gates near the start or on a hub route; at least one required objective reachable without any unlock.',
    pitfalls: ['Declare movement.unlocked to match what unlockAll really gives; the checks measure it.'],
  },
  {
    id: 'element-spread',
    name: '元素与状态传播',
    kind: 'world',
    for: 'fire, water, cold, lightning, heat, wetness: states on things and terrain that react with each other and spread',
    state: 'per thing or cell: element state and strength, material tags (burns, conducts, melts), spread timers, reaction cooldowns',
    steps: [
      'Applying an element looks up a small reaction table against the current state (wet + spark -> shock everyone in the water; fire + burnable -> burning; cold + water -> walkable ice).',
      'Spread on a fixed interval to neighbours with a matching tag; weather (rain) can forbid some states.',
      'States decay over time; one reaction per thing has a cooldown so it does not fire every tick.',
    ],
    tests: [
      'Fire on a burnable patch spreads to the next cell after the interval and not before.',
      'In rain, fire cannot start.',
      'The same reaction on the same thing fires once within its cooldown.',
    ],
    params: [
      ['state duration', 120, 240, 450, 'ticks', ''],
      ['spread interval', 8, 15, 30, 'ticks', 'races / slow creep'],
      ['reaction cooldown', 8, 15, 30, 'ticks', ''],
    ],
    world: 'Materials tagged with what they do (burns, conducts, melts) and placed where reactions matter.',
    pitfalls: ['Keep the cell grid coarse (the world cell size) and the state arrays plain.'],
  },
  {
    id: 'breakable-and-collapse',
    name: '可破坏与坍塌',
    kind: 'world',
    for: 'walls, props and structures the player breaks to open routes or drop things on foes',
    state: 'per breakable: durability, what supports it, broken flag',
    steps: [
      'Hits reduce durability; at zero the thing breaks (stops being solid, emits an event).',
      'Things supported by a broken thing fall after a short delay; what falls can hurt or form a new bridge.',
    ],
    tests: ['A wall of durability 3 breaks on the third strong hit, not the second.', 'Breaking the support drops the platform above within the delay.'],
    params: [['collapse delay', 0, 15, 60, 'ticks', '']],
    world: 'Breakables visibly different (material or colour); a broken route must not be the only way to an objective unless the breaking verb is available from the start.',
    pitfalls: ['Never remove world objects from the spec; keep a broken flag in state and let the rules ignore broken things.'],
  },
  {
    id: 'companion',
    name: '同伴与指令',
    kind: 'world',
    for: 'a companion who follows, helps and takes simple orders',
    state: 'companion position, order (follow, wait, act on target), order target',
    steps: [
      'Follow at a set distance, never blocking the player for more than a second (step aside).',
      'An order starts within a second and, when done, returns to following.',
      'The companion never wins or solves the main objectives alone.',
    ],
    tests: ['Following keeps a distance of 2 to 6 m over a 300-tick walk.', 'An order to act starts within 30 ticks.'],
    params: [['follow distance', 2, 4, 6, 'm', '']],
    world: '',
    pitfalls: [],
  },
  {
    id: 'needs-over-time',
    name: '随时间消耗的需求',
    kind: 'world',
    for: 'warmth, food, air, light, water: something that runs down and must be refilled at places in the world',
    state: 'each need and maximum, drain per tick by conditions, refill spots',
    steps: [
      'Drain per tick, faster in harsh conditions (cold, deep water, darkness).',
      'Refill at places or with items; warn at a low fraction.',
      'At zero: a clear cost (damage, return to the last safe spot, losing carried things), not instant failure unless the design says so.',
    ],
    tests: ['From full, the need empties in the designed time under the harsh condition and not before.', 'A refill spot restores it.'],
    params: [
      ['time from full to empty', 45, 90, 240, 's', 'pressing / background'],
      ['warning at', 0.15, 0.25, 0.35, 'fraction', ''],
    ],
    world: 'Refill spots no farther apart than the need lasts at walking speed (with margin).',
    pitfalls: [],
  },
  {
    id: 'search-by-signs',
    name: '按迹象搜寻',
    kind: 'world',
    for: 'finding something hidden from indirect signs that get clearer up close: tracks, warmth, sound, a pull',
    state: 'true location, signs gathered, candidate area',
    steps: [
      'A sense verb gives a sign that depends on the true location (direction or warmer/colder), with noise from E.rand only if the design wants it.',
      'Signs narrow the candidates; confirming needs being close.',
    ],
    tests: ['Using the sense 30 m away and 10 m away gives a stronger sign at 10 m.', 'The true location is never excluded by the signs.'],
    params: [['confirm distance', 1, 2, 4, 'm', '']],
    world: 'Hidden things in places reachable on foot.',
    pitfalls: [],
  },
  {
    id: 'combine-and-make',
    name: '组合物品与制作',
    kind: 'puzzle',
    for: 'using an item on a thing, or putting materials together to make a tool that opens new places',
    state: 'inventory (counts), recipe or use rules, made tools',
    steps: [
      'An attempt checks every requirement first, then commits all changes at once (spend, grant, change the world).',
      'A wrong attempt changes nothing and says why.',
      'Make it easy to know a recipe exists before the materials are gone.',
    ],
    tests: ['Using the key on the wrong door keeps the key and changes nothing.', 'A recipe needing two of A does not work with one A.'],
    params: [['recipes', 1, 3, 6, '', '']],
    world: 'Materials for required tools placed on the way, more than needed.',
    pitfalls: [],
  },
  {
    id: 'push-and-place',
    name: '推动与站位',
    kind: 'puzzle',
    for: 'blocks, crates, statues or carts the player pushes into place',
    state: 'positions of movable things, targets covered',
    steps: [
      'A push moves the thing one step only if the space behind it is free; the player moves with it.',
      'A thing pushed into a corner may be stuck: give a reset (a lever, a respawn) so the game never locks.',
    ],
    tests: ['Pushing against a wall moves neither the player nor the block.', 'The reset returns the block to its start.'],
    params: [['push step', 1, 2, 2, 'm', '']],
    world: 'Push puzzles on flat ground with clear targets.',
    pitfalls: ['A puzzle that can lock the game fails the play checks for objectives that become unreachable.'],
  },
  {
    id: 'cause-chain',
    name: '机关因果链',
    kind: 'puzzle',
    for: 'triggering one thing that sets off the next: weights, levers, flows, falling things, rising water',
    state: 'triggers and what each one sets off, fired set',
    steps: [
      'Queue triggers when they happen and resolve them in a stable order (by id).',
      'One-shot mechanisms lock once done.',
    ],
    tests: ['Two triggers of the same lever in one tick fire it once.', 'The chain ends in the same state whatever order the player set it up in.'],
    params: [],
    world: 'The chain is visible end to end from somewhere.',
    pitfalls: [],
  },
  {
    id: 'clues-and-deduction',
    name: '线索与推理',
    kind: 'puzzle',
    for: 'finding out what happened or who did it from things in the world',
    state: 'facts, clues found (and in what order), conclusions unlocked',
    steps: [
      'Each fact can be learned from at least two clues; the order of finding them does not matter.',
      'A conclusion unlocks when its clues are found, and may open a route or a talk.',
    ],
    tests: ['Finding the two clues in either order unlocks the same fact.'],
    params: [['clues per fact', 1, 2, 3, '', '']],
    world: 'Clue objects in places along normal routes, within 2 m of where the player stands.',
    pitfalls: [],
  },

  // ---------------------------------------------------------------- frame
  {
    id: 'checkpoints-and-loss',
    name: '检查点与失败代价',
    kind: 'frame',
    for: 'what happens when the player falls, drowns or is beaten, and where they come back',
    state: 'last checkpoint, carried things at risk, dropped things and where',
    steps: [
      'Touching a checkpoint sets it; failing returns the player there within a few seconds.',
      'The cost is clear and recoverable (drop carried things where you failed; get them back by returning), unless the design wants harsher.',
      'Falling into the void or a hazard counts as a failure with the same rule, never a stuck state.',
    ],
    tests: ['Failing returns the player to the last checkpoint and drops carried things at the failure spot.', 'Falling below the world brings the player back on solid ground.'],
    params: [
      ['back in play after failing', 30, 60, 150, 'ticks', ''],
      ['checkpoint spacing', 45, 90, 180, 's of travel', ''],
    ],
    world: 'Checkpoints every one to two minutes of travel, never on the far side of the hazard they cover.',
    pitfalls: ['Respawning inside water or a solid object makes the bots stuck: pick dry ground with E.topAt.'],
  },
  {
    id: 'teach-by-doing',
    name: '先做后说的引导',
    kind: 'frame',
    for: 'teaching each verb safely before it is needed',
    state: 'verbs used at least once, hint shown count',
    steps: [
      'Each verb first matters in a safe spot near where it is gained.',
      'A hint appears only after the player is stuck for a while, and stops once the verb is used.',
    ],
    tests: ['A hint for an already used verb never appears.'],
    params: [['hint delay', 300, 600, 1200, 'ticks', '']],
    world: 'A safe spot for the first use of each verb near the spawn or the unlock.',
    pitfalls: [],
  },
];

export const MECHANIC_IDS = new Set(MECHANICS.map((m) => m.id));

/** One line per mechanic for the design stage: what kinds of mechanic the library knows how to build. */
export function mechanicsIndexText() {
  return MECHANICS.map((m) => `- ${m.id} (${m.kind}): ${m.for}`).join('\n');
}

/** Full text of the cited mechanics, for the code stage. */
export function mechanicsText(ids) {
  const out = [];
  for (const id of ids || []) {
    const m = MECHANICS.find((x) => x.id === id);
    if (!m) continue;
    out.push([
      `### ${m.id}: ${m.for}`,
      `State: ${m.state}`,
      'Steps:', ...m.steps.map((s) => `- ${s}`),
      'Self-tests that pin it down:', ...m.tests.map((s) => `- ${s}`),
      ...(m.params.length ? ['Parameters (low / start / high):', ...m.params.map(([n, lo, st, hi, u, eff]) => `- ${n}: ${lo} / ${st} / ${hi} ${u}${eff ? ` (${eff})` : ''}`)] : []),
      ...(m.world ? [`The world provides: ${m.world}`] : []),
      ...(m.pitfalls.length ? ['Pitfalls:', ...m.pitfalls.map((s) => `- ${s}`)] : []),
    ].join('\n'));
  }
  return out.join('\n\n');
}

/** What the cited mechanics need from the world, for the world stage. */
export function mechanicsWorldText(ids) {
  return MECHANICS.filter((m) => (ids || []).includes(m.id) && m.world).map((m) => `- ${m.id}: ${m.world}`).join('\n');
}
