// Sound and a guard's mind (样板关 SQ.2, docs/22 §13: the perception and sound layers). A base module:
// every game made on the whitebox gets it, its numbers are data (a level's `sense` is laid over SENSE).
//
// Sound is gameplay: whatever the hero does makes a sound that carries so far (crouch-walking hardly
// at all, a sprint far, the grappling hook not at all), and a guard on watch hears it if it is within
// that reach times the guard's ears, less through a wall. What it hears makes it unsure, not sure:
// the louder and closer, the more unsure. A guard's mind then goes, as in the stealth of Zelda (Breath of
// the Wild's Bokoblins, Tears of the Kingdom's camps) and of Metal Gear:
//   calm   – at its post or on its rounds
//   look   – a "?" over its head: it stops and turns its head to the sound; a faint one it soon lets go
//   check  – unsure enough: "谁在那儿？", it walks over to the spot, slowly
//   search – at the spot it looks about for a while (longer after it has seen the hero)
//   back   – nothing: "大概是老鼠吧", back to its post or rounds, edgy for a while (hears and sees more)
// Sure (its "?" full, a red "!") is combat.js's `aware`, as before. What it says on each change is in
// `lines`, a man's or a dog's, and a foe kind can bring its own (its def.lines).

export const SENSE = {
  // how far each sound carries (m) for a guard with ordinary ears; 0: no sound at all
  loud: {
    crouch: 0.6, walk: 3.5, run: 7, sprint: 12, slide: 6, swim: 5, climb: 2, air: 0, pull: 0, hang: 0, mantle: 1,
    land: 4, landPerM: 1.8, landMax: 14, // landing: this much, and more the farther the fall
    chest: 7, door: 6, swing: 2, hit: 10, block: 9, shot: 30, takedown: 1.5, body: 3,
  },
  // the speeds (m/s) the steps change at: slower than walkTop is a walk, than runTop a run, else a sprint
  walkTop: 2.9, runTop: 6.6, still: 0.3,
  wall: 0.55, // through a wall a sound carries this much as far
  rise: 0.6, // steady footsteps in earshot: suspicion up this much a second at full strength
  look: 2.4, // s it looks toward a sound it is not sure enough of, then lets it go
  checkAt: 0.55, // this unsure, it goes to look
  checkSpeed: 0.45, // of its own speed, walking over to look
  search: 6, searchLost: 11, // s it looks about at the spot; after it had seen the hero and lost it
  sweep: 1.5, // rad either way it turns its head while it searches
  edgy: 10, edgyEar: 1.35, edgyEye: 1.2, // after a search: this long it hears and sees more
  sayFor: 2.4, // s a line stays over its head
  lines: {
    guard: {
      look: ['嗯？', '什么声音？', '……？'],
      check: ['谁在那儿？', '过去看看。', '有人吗？'],
      search: ['出来吧……', '我知道你在这儿。', '躲哪儿去了？'],
      back: ['大概是老鼠吧。', '奇怪……', '听错了吧。'],
      spotted: ['在那儿！', '有人！', '站住！'],
      lost: ['跑哪去了？', '给我找！'],
    },
    dog: {
      look: ['呜？'], check: ['嗅嗅……'], search: ['嗅嗅……', '呜……'], back: ['呜……'], spotted: ['汪汪！'], lost: ['汪？'],
    },
  },
};

/** SENSE with a level's `sense` laid over it (its `loud` and `lines` key by key). */
export function senseOf(level = {}, tune = {}) {
  const own = { ...(level.sense || {}), ...tune };
  return { ...SENSE, ...own, loud: { ...SENSE.loud, ...(own.loud || {}) }, lines: { ...SENSE.lines, ...(own.lines || {}) } };
}

/** How far the hero's body is heard this moment (m): by what it is doing and how fast. */
export function bodyLoud(ch, S = SENSE) {
  const L = S.loud;
  const sp = Math.hypot(ch.vel[0], ch.vel[2]);
  const mode = ch.mode;
  if (mode === 'pull' || mode === 'hang' || mode === 'air') return L[mode] ?? 0;
  if (mode === 'mantle') return L.mantle;
  if (mode === 'climb') return Math.hypot(ch.vel[1], sp) > S.still ? L.climb : 0;
  if (mode === 'swim') return sp > S.still ? L.swim : 0;
  if (sp < S.still) return 0;
  if (ch.powerSlide) return L.slide;
  if (ch.crouch) return L.crouch * Math.min(1, 0.5 + sp / 3.6);
  if (sp < S.walkTop) return L.walk;
  if (sp < S.runTop) return L.run;
  return L.sprint;
}

/** How far a landing is heard (m), after a fall of `fell` m. */
export const landLoud = (fell, S = SENSE) => Math.min(S.loud.landMax, S.loud.land + S.loud.landPerM * Math.max(0, fell - 0.6));

/**
 * How well a sound that carries r m is heard d m off by ears `ear` (1: a man's), through a wall or not:
 * 0 not at all, up to 1 right beside it.
 */
export function strength(d, r, ear = 1, wall = false, S = SENSE) {
  const reach = r * ear * (wall ? S.wall : 1);
  return reach > 0 && d < reach ? 1 - d / reach : 0;
}

/** A line for a mind (look, check, …) in a voice (guard, dog), or a foe's own; '' if none. */
export function lineFor(def, state, rand = Math.random, S = SENSE) {
  const own = def.lines?.[state];
  const set = own || S.lines[def.voice || (def.bark ? 'dog' : 'guard')]?.[state];
  return set?.length ? set[Math.floor(rand() * set.length) % set.length] : '';
}
