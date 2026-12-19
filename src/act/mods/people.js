// Gameplay module: people and words. A person stands somewhere and says a few
// lines when the hero comes up and presses talk (F); at the end of the first
// talk it may hand something over (a key the doors know, or the hook); and it
// remembers one thing the hero has done anywhere in the level (a wall broken,
// a foe felled, a door opened, a key picked up, the goal...): from then on it
// says so. A sign (a stele, a note, a relic) is read by walking up to it and
// facing it: its text shows while the hero stands there. Both are spots in the
// level (level.js):
//   { kind: 'person', id, name, at, yaw?, say: [lines], then?: [lines],
//     give?: { item, name }, remember?: { on: 'type:id' | 'type', say: [lines] },
//     news?: [{ when: a condition, say: [lines] }] }   (what it says as the world changes: the first that holds)
//   { kind: 'sign', id, name?, at, yaw?, size?, text }
// A person with routine (样板关 SQ.9: the town alive) goes round its day, a loop of stops:
//   routine: [{ at: [x, z], do?: 'stand' | 'work' | 'sit' | 'talk', for?: s, yaw?: deg, run?: true, carry?: true }]
// (carry: it walks to that stop with something in its arms)
// it walks (or runs) to each stop, does there what the stop says for a while (work: bent over the nets, the
// washing, the crates), then goes on; when the hero comes up it stops and turns to it, and talks where it is.
// One with quests or a shop keeps its stops close by its place, so it is found where the town says it is.
// A person with shop: { stock: [{ item, n }], buy?: 1, sell?: 0.5 } is a merchant: each talk with it
// ends in its shop (shop.js: buying and selling; the page opens the shop panel, panel.js); what it
// stocks must be items of the level.
// remember.on names an event of the base: a mechanism's (break:wallId, open:doorId, unlock:doorId,
// pickup:keyId, switch:switchId, press:plateId, checkpoint:id, goal), the fight's (down:foeId: a
// foe felled), or the bare type (goal, drown).
//
// What a talk says: the first time, `say`; once it has seen the thing it remembers, its `say` too (once,
// after the first time's lines if both are due); after that, `then` (or `say` again). The talk goes a line
// a press; past the last line it ends and counts (the gift, the remark); walking off ends it uncounted.
//
// Focus (SR.3, docs/26 §2, after the exemplar game): the weapon away, 对准 held (intent.lock) on a person in front
// within focus m, the screen lists what can be done to it, read off what it has (no person written for): a shop:
// 买, 卖; bounties: 问活; anyone: 说话, 打招呼; out of talking reach (and on its rounds): only 叫住 (it stops and
// turns). F (talkPressed) does the one picked; a flick or the wheel (intent.optMove: -1 / 1) moves the pick; a
// phone taps one (intent.optPick: the option shown). Let go of 对准 and the list goes; a talk it opened goes on. F with no
// focus works as it always did (the nearest in reach: its talk, then its shop or bounties).
// step(dt, intent), after the hero, the fight and the mechanisms; intent.talkPressed.
// events (this step): { type: 'talk', id, name } { type: 'give', id, item, text }
//   { type: 'remember', id, on } { type: 'read', id, name } (the first time a sign is read)
//   { type: 'shop', id, name, mode? } (a talk with a merchant ends, or 买 / 卖 picked: mode 'buy' / 'sell')
//   { type: 'greet', id, text } (打招呼: it nods and says so) { type: 'call', id } (叫住)
//   { type: 'quests', id, name, quests } (a talk with a person with quests: [bounty ids] ends: its bounties, quests.js)
import { test as holds, envOf } from '../rules.js';
import { createShop } from '../shop.js';
import { greetingDistance, notices, turnToward } from '../attention.js';

export const PEOPLE = {
  reach: 2.4, // m between the hero's middle and a person's: close enough to talk
  leave: 4, // m: walking that far off ends a talk
  readReach: 2.6, // m to a sign
  readFace: 0.35, // the hero faces a sign: cos of the angle between its facing and the way to the sign
  turn: 5, // rad/s a person turns to face the hero near it, and back
  body: [0.6, 1.8, 0.6], sign: [1, 1.6, 0.3], // m: what stands in the way
  walk: 1.3, run: 3.2, // m/s on its rounds
  stay: 6, // s at a stop that does not say
  heed: greetingDistance, // m: automatic attention. A conversation or a deliberate call can reach farther.
  focus: 9, // m: how far 对准 picks a person (SR.3)
  focusArc: 0.82, // the person in front: cos of the angle off the view's way
  optReach: 3.4, // m: this near, the full list; further, only 叫住
  held: 6, // s a called person waits, facing the hero
  greet: ['你好。'], // what a person says to 打招呼 with no greet of its own
};
const hyp = (x, z) => Math.sqrt(x * x + z * z);

export function createPeople({ phys, level, hero, combat = null, mechs = null, world = null, tune = {} }) {
  const P = { ...PEOPLE, ...tune };
  const people = level.spots.filter((s) => s.kind === 'person').map((s) => ({ ...s, at: [...s.at], start: [...s.at], home: s.yaw, face: s.yaw, talked: false, seen: false, remarked: false, ri: 0, rt: 0, doing: 'stand', speed: 0 }));
  const groundY = (p, x, z) => (p.ground ? (level.groundAt?.(x, z) ?? p.start[1]) : p.start[1]);
  const signs = level.spots.filter((s) => s.kind === 'sign').map((s) => ({ ...s, name: s.name || '碑文', size: s.size || P.sign, read: false }));
  for (const p of people) {
    if (p.quests !== undefined) {
      if (!Array.isArray(p.quests)) throw new Error(`person ${p.id}: quests is a list of bounty ids`);
      for (const q of p.quests) if (!world?.quests.has(q)) throw new Error(`person ${p.id}: no bounty ${q}`);
    }
    if (p.shop) {
      const st = p.shop.stock;
      if (!Array.isArray(st) || !st.length) throw new Error(`person ${p.id}: a shop needs stock: [{ item, n }]`);
      for (const x of st) if (!world?.items.has(x.item)) throw new Error(`person ${p.id}: the shop stocks ${x.item}, no item of the level`);
      for (const k of ['buy', 'sell']) if (p.shop[k] !== undefined && !(p.shop[k] > 0)) throw new Error(`person ${p.id}: shop.${k} must be above 0`);
    }
    if (p.give && !mechs) throw new Error(`person ${p.id}: gives ${p.give.item}, but the scene has no mechanisms to hold it`);
    if (p.routine && (!Array.isArray(p.routine) || p.routine.some((r) => !Array.isArray(r.at) || r.at.length !== 2))) throw new Error(`person ${p.id}: a routine is a list of stops { at: [x, z] }`);
    p.col = phys.addBox({ tag: 'person', id: p.id, nohook: true }, p.at, [P.body[0] / 2, P.body[1] / 2, P.body[2] / 2], p.yaw);
  }
  const half = [P.body[0] / 2, P.body[1] / 2, P.body[2] / 2];
  /** A person on its rounds: to the next stop, then what the stop says for its time; the hero near, it stops. */
  function round(p, dt, busy) {
    const r = p.routine; p.speed = 0; p.carry = false;
    if (busy) { p.doing = p.doing === 'sit' ? 'sit' : 'stand'; return; }
    const stop = r[p.ri % r.length];
    const dx = stop.at[0] - p.at[0]; const dz = stop.at[1] - p.at[2]; const d = hyp(dx, dz);
    if (d > 0.12) {
      const v = stop.run ? P.run : P.walk; const s = Math.min(d, v * dt);
      p.at[0] += (dx / d) * s; p.at[2] += (dz / d) * s; p.at[1] = groundY(p, p.at[0], p.at[2]);
      p.home = Math.atan2(dx, dz); p.doing = 'walk'; p.speed = v; p.carry = !!stop.carry;
      phys.placeBox(p.col, p.at, half);
      return;
    }
    p.doing = stop.do || 'stand';
    if (stop.yaw !== undefined) p.home = stop.yaw * Math.PI / 180;
    p.rt += dt;
    if (p.rt >= (stop.for ?? P.stay)) { p.rt = 0; p.ri = (p.ri + 1) % r.length; }
  }
  const shops = new Map(people.filter((p) => p.shop).map((p) => [p.id, createShop({ person: p, world, keep: !!level.keep })]));
  for (const s of signs) phys.addBox({ tag: 'sign', id: s.id, nohook: true }, s.at, [s.size[0] / 2, s.size[1] / 2, s.size[2] / 2], s.yaw);
  const events = [];
  let open = null; // { kind, id, name, lines, i }
  const byId = new Map([...people, ...signs].map((x) => [x.id, x]));

  const mid = () => [hero.feet[0], hero.feet[1] + hero.T.height / 2, hero.feet[2]];
  const dist = (x) => { const m = mid(); return Math.abs(m[1] - (x.at[1] + 0.9)) > 1.6 ? Infinity : hyp(x.at[0] - m[0], x.at[2] - m[2]); };
  // Only a clear approach can attract attention or start a conversation.
  // The person's own box stops the ray at the far end of an unobstructed line.
  function visible(p) {
    if (!phys.ray) return true;
    const eye = [hero.feet[0], hero.feet[1] + hero.T.height * 0.8, hero.feet[2]];
    const delta = [p.at[0] - eye[0], p.at[1] + 1.4 - eye[1], p.at[2] - eye[2]];
    const length = Math.hypot(...delta);
    if (length < 0.01) return true;
    const hit = phys.ray(eye, delta.map((v) => v / length), length, hero.collider);
    return !hit || (hit.tag === 'person' && hit.id === p.id);
  }
  const nearest = (list, reach, ok = visible) => {
    let best = null; let bd = reach;
    for (const x of list) { const d = dist(x); if (d <= bd && ok(x)) { best = x; bd = d; } }
    return best;
  };
  // the hero faces it: its facing (yaw 0 is +z) against the way to it
  const faces = (x) => {
    const dx = x.at[0] - hero.feet[0]; const dz = x.at[2] - hero.feet[2]; const l = hyp(dx, dz) || 1;
    return (Math.sin(hero.yaw) * dx + Math.cos(hero.yaw) * dz) / l >= P.readFace;
  };
  // the things done this step, as remember.on names them
  function done() {
    const out = [];
    for (const e of mechs?.events || []) { out.push(e.type); if (e.id) out.push(`${e.type}:${e.id}`); }
    for (const e of combat?.events || []) if (e.type === 'down' && e.to !== 'hero') { out.push('down'); out.push(`down:${e.to}`); }
    return out;
  }
  // news (样板关 SP.12): what a townsperson says changes with the world ({ when: a condition, say }: the
  // first that holds), after the first time's own lines: the raids, the wanted level, what was built
  const env = envOf({ world, combat });
  function linesFor(p) {
    const out = [];
    const news = p.news?.find((x) => holds(x.when, env));
    if (news) return [...(p.talked ? [] : p.say), ...news.say];
    if (!p.talked) out.push(...p.say);
    if (p.seen && !p.remarked) out.push(...p.remember.say);
    if (!out.length) out.push(...(p.then || p.say));
    return out;
  }
  function finish(p, quiet = false) {
    if (!p.talked) {
      p.talked = true;
      if (p.give) { mechs.give(p.give.item); events.push({ type: 'give', id: p.id, item: p.give.item, text: `${p.name}给了你${p.give.name || p.give.item}` }); }
    }
    if (p.seen) p.remarked = true;
    if (quiet) return; // opened from the focus list: 买 / 问活 are there on their own
    if (p.shop) events.push({ type: 'shop', id: p.id, name: p.name });
    else if (p.quests?.length) events.push({ type: 'quests', id: p.id, name: p.name, quests: [...p.quests] });
  }

  // ---- focus (SR.3)
  let focus = null; // { id, pick }
  // the weapon away and a person in front, 对准 is for the person: the fight locks no foe then
  if (combat) combat.lockBlock = (yaw) => !!focus || (unarmed() && !!pickFocus(yaw ?? hero.yaw));
  /** What can be done to a person now, from what it has: [{ id, name }]. */
  function optionsOf(p) {
    if (dist(p) > P.optReach) return p.routine && !(p.held > 0) ? [{ id: 'call', name: '叫住' }] : [];
    const out = [];
    if (p.shop) out.push({ id: 'buy', name: '买' }, { id: 'sell', name: '卖' });
    if (p.quests?.length) out.push({ id: 'quests', name: '问活' });
    if (p.say?.length || p.news?.length) out.push({ id: 'talk', name: '说话' });
    out.push({ id: 'greet', name: '打招呼' });
    // Only offer neighbours that could be addressed here. Cycle in scene
    // order, so slight changes in distance cannot reshuffle the choices.
    const close = people.filter(q => dist(q) <= P.optReach && visible(q));
    if (close.length > 1) {
      const next = close[(close.indexOf(p) + 1) % close.length];
      out.push({ id: 'next', to: next.id, name: `换人 · ${next.name}` });
    }
    return out;
  }
  const unarmed = () => !combat?.hero?.armed;
  /** The person 对准 would pick now: in front of the view (yaw) within focus m, the nearest to the middle. */
  function pickFocus(yaw) {
    let best = null; let bs = -Infinity;
    for (const p of people) {
      const dx = p.at[0] - hero.feet[0]; const dz = p.at[2] - hero.feet[2]; const d = hyp(dx, dz);
      if (d > P.focus || dist(p) === Infinity || !visible(p)) continue;
      const c = d < 0.01 ? 1 : (Math.sin(yaw) * dx + Math.cos(yaw) * dz) / d;
      if (c < P.focusArc && d > P.reach) continue;
      const sc = c - d * 0.03;
      if (sc > bs) { bs = sc; best = p; }
    }
    return best;
  }
  function choose(p, opt) {
    focus.pick = 0;
    if (opt.id === 'next') {
      focus.id = opt.to;
      events.push({ type: 'focus', id: opt.to });
      return;
    }
    if (opt.id === 'call') { p.held = P.held; events.push({ type: 'call', id: p.id }); return; }
    if (opt.id === 'greet') {
      const g = p.greet || P.greet; const text = g[(p.greeted = (p.greeted || 0) + 1) % g.length];
      open = { kind: 'person', id: p.id, name: p.name, lines: [text], i: 0, quiet: true, greet: true };
      p.reply = { kind: 'nod', t: 0 };
      events.push({ type: 'greet', id: p.id, text });
      return;
    }
    if (opt.id === 'talk') { open = { kind: 'person', id: p.id, name: p.name, lines: linesFor(p), i: 0, quiet: true }; events.push({ type: 'talk', id: p.id, name: p.name }); return; }
    if (opt.id === 'buy' || opt.id === 'sell') { events.push({ type: 'shop', id: p.id, name: p.name, mode: opt.id }); return; }
    if (opt.id === 'quests') events.push({ type: 'quests', id: p.id, name: p.name, quests: [...p.quests] });
  }
  /** The focus this step: who, and the list with its pick (for the screen and the tests), or null. */
  function focusOut() {
    if (!focus) return null;
    const p = byId.get(focus.id); const options = optionsOf(p).map(o => ({ ...o, person: p.id }));
    return { id: p.id, name: p.name, options, pick: Math.min(focus.pick, Math.max(0, options.length - 1)), far: dist(p) > P.optReach };
  }

  /** For the tests and the HUD: who is in reach, the talk or sign open now, what has happened. */
  function readout() {
    const near = open ? null : nearest(people, P.reach);
    return {
      near: near ? { id: near.id, name: near.name } : null,
      focus: focusOut(),
      open: open ? { kind: open.kind, id: open.id, name: open.name, line: open.lines[open.i], i: open.i, n: open.lines.length } : null,
      talked: people.filter((p) => p.talked).map((p) => p.id),
      where: Object.fromEntries(people.filter((p) => p.routine).map((p) => [p.id, { at: [...p.at], doing: p.doing }])),
      seen: people.filter((p) => p.seen).map((p) => p.id),
      read: signs.filter((s) => s.read).map((s) => s.id),
    };
  }

  return {
    events, readout,
    // Same outcome as walking away, including when a gift is still pending.
    dismiss() {
      if (open?.kind !== 'person') return false;
      open = null; focus = null;
      return true;
    },
    /** A merchant's shop by the person's id (shop.js), or null. */
    shop: (id) => shops.get(id) || null,
    /** What the person would say if talked to now (its news first, as the world stands). */
    lines: (id) => { const p = people.find((q) => q.id === id); return p ? linesFor(p) : []; },
    /** How near the hero is to whom F would talk to (0 while a talk is open), Infinity: no one (mods/index.js). */
    reach() { if (focus || open?.kind === 'person') return 0; const p = nearest(people, P.reach); return p ? dist(p) : Infinity; },
    /** 对准 now picks a person, not a foe (combat asks: the weapon away and someone in front). */
    focusing: (yaw) => !!focus || (unarmed() && !!pickFocus(yaw ?? hero.yaw)),
    spot() { const p = open?.kind === 'person' ? byId.get(open.id) : focus ? byId.get(focus.id) : nearest(people, P.reach); return p ? { at: p.at, h: 2.68 * (p.scale || 1), name: p.name } : null; },
    /** F's word for the touch button: 继续 in a talk (its last line: 买卖 with a merchant), else 买卖 by a merchant, 说话 by anyone. */
    act() {
      if (focus && !(open?.kind === 'person')) { const f = focusOut(); return f.options[f.pick]?.name || null; }
      if (open?.kind === 'person') {
        if (open.i < open.lines.length - 1) return '继续';
        const p = byId.get(open.id);
        if (!open.quiet && p.shop) return '买卖';
        if (!open.quiet && p.quests?.length) return '看悬赏';
        if (!p.talked && p.give) return '收下';
        return '说完';
      }
      const p = nearest(people, P.reach);
      return p ? (p.shop ? '买卖' : '说话') : null;
    },
    step(dt, intent = {}) {
      events.length = 0;
      const did = done();
      for (const p of people) {
        if (p.remember && !p.seen && did.includes(p.remember.on)) { p.seen = true; events.push({ type: 'remember', id: p.id, on: p.remember.on }); }
      }
      // focus (SR.3): 对准 held with the weapon away picks a person in front; its list, F does the pick
      if (intent.lock && unarmed()) {
        if (!focus) { const p = pickFocus(intent.camYaw ?? hero.yaw); if (p) { focus = { id: p.id, pick: 0 }; events.push({ type: 'focus', id: p.id }); } }
        else if (hyp(byId.get(focus.id).at[0] - hero.feet[0], byId.get(focus.id).at[2] - hero.feet[2]) > P.focus + 1 || !visible(byId.get(focus.id))) focus = null;
      } else focus = null;
      if (focus && open?.kind !== 'person') {
        const p = byId.get(focus.id); const opts = optionsOf(p);
        if (intent.optMove && opts.length) focus.pick = (Math.min(focus.pick, opts.length - 1) + intent.optMove + opts.length) % opts.length;
        // A routine may have moved while a tap was in flight. 'Call' and
        // 'Buy' can both occupy row zero. Revalidate even the next neighbour.
        // A simulation may still select a row in the current step by index.
        const pick = intent.optPick ?? (intent.talkPressed ? Math.min(focus.pick, opts.length - 1) : -1);
        const opt = typeof pick === 'number' ? opts[pick]
          : pick.person === p.id && opts.find(o => o.id === pick.id && o.to === pick.to);
        if (opt) choose(p, opt);
        if (intent.talkPressed) intent = { ...intent, talkPressed: false };
      }
      for (const p of people) { if (p.held > 0) p.held -= dt; if (p.reply) { p.reply.t += dt; if (p.reply.t > 1.6) p.reply = null; } }
      // a talk: a press opens it with the nearest person in reach, the next press goes a line on
      if (open?.kind === 'person') {
        const p = byId.get(open.id);
        if (dist(p) > P.leave || !visible(p)) open = null;
        else if (intent.talkPressed) { open.i++; if (open.i >= open.lines.length) { if (!open.greet) finish(p, open.quiet); open = null; } }
        else if (open?.greet && (open.t = (open.t || 0) + dt) > 2.5) open = null; // a greeting fades by itself
      } else if (intent.talkPressed) {
        const p = nearest(people, P.reach);
        if (p) { open = { kind: 'person', id: p.id, name: p.name, lines: linesFor(p), i: 0 }; events.push({ type: 'talk', id: p.id, name: p.name }); }
      }
      // a sign reads itself while the hero stands at it facing it (a talk comes first)
      if (open?.kind !== 'person') {
        const s = nearest(signs, P.readReach, faces);
        if (s && open?.id !== s.id) {
          open = { kind: 'sign', id: s.id, name: s.name, lines: [s.text], i: 0 };
          if (!s.read) { s.read = true; events.push({ type: 'read', id: s.id, name: s.name }); }
        } else if (!s) open = null;
      }
      // The same decision pauses a routine and turns its actor. Selecting
      // someone across the square does neither until the player calls out.
      for (const p of people) {
        const d = dist(p);
        const addressed = open?.id === p.id || p.held > 0;
        const clear = (addressed || d <= P.heed + 0.45) && visible(p);
        const looking = notices(p, dt, clear ? d : Infinity, P.heed, clear && addressed);
        if (p.routine?.length) round(p, dt, looking);
        const want = !looking ? p.home : d < 0.08 ? p.face : Math.atan2(hero.feet[0] - p.at[0], hero.feet[2] - p.at[2]);
        p.face = turnToward(p.face, want, P.turn * dt);
      }
    },
    reset() {
      events.length = 0; open = null; focus = null;
      for (const p of people) {
        Object.assign(p, { held: 0, looking: false, nearTime: 0, reply: null, at: [...p.start], home: p.yaw, face: p.yaw, talked: false, seen: false, remarked: false, ri: 0, rt: 0, doing: 'stand', speed: 0 });
        phys.placeBox(p.col, p.at, half);
      }
      for (const s of signs) s.read = false;
      if (!level.keep) for (const sh of shops.values()) sh.reset();
    },
    text() {
      const r = readout();
      if (r.open?.kind === 'person') return `人物：和${r.open.name}说话（${r.open.i + 1}/${r.open.n}）`;
      if (r.near) return `人物：${r.near.name}在旁边，可以说话`;
      return null;
    },
    /** What the view draws: the people (a figure, facing) and the signs (a slab). */
    shapes() {
      return [
        ...people.map((p) => ({ id: p.id, type: 'person', at: p.at, yaw: p.face, talking: open?.id === p.id, reply: p.reply?.kind || null, focused: focus?.id === p.id, doing: p.doing, speed: p.speed, carry: !!p.carry, ...(p.routine ? { name: p.name } : {}) })),
        ...signs.map((s) => ({ id: s.id, type: 'sign', at: s.at, yaw: s.yaw, size: s.size, reading: open?.id === s.id })),
      ];
    },
  };
}

export const MOD = {
  id: 'people', name: '人物与文字',
  // the part it is in a game (parts.js, SU.18): which group, where it is looked at, and, off, the game without it
  // where it hangs on a game's skeleton (design.js HANG, SC.14): which loop, which line, which sorts of resource it moves, the moment's verbs
  hang: { loop: 'long', moves: ['flags'], choice: '找谁、接谁的活、先办哪件事', cost: '跑腿要花时间' },
  part: { group: 'world', stage: 'look', about: '游戏里的人：说话、给东西、发悬赏、做买卖、按时辰走动；告示和碑文' },
  off: (spec) => ({ ...spec, pieces: (spec.pieces || []).filter((p) => p.kind !== 'person' && p.kind !== 'sign') }),
  uses: (level) => level.spots.some((s) => s.kind === 'person' || s.kind === 'sign'),
  create: (ctx) => createPeople(ctx),
  // what a game can set of it (config.js; read as tune over PEOPLE)
  config: {
    about: '游戏里的人走路、跑起来多快，你走多近他们会停下来看你，离多远能说上话。', defaults: PEOPLE,
    fields: [
      { k: 'walk', name: '走路', type: 'number', min: 0.4, max: 3, step: 0.1, unit: ' 米/秒' },
      { k: 'run', name: '跑', type: 'number', min: 1, max: 6, step: 0.1, unit: ' 米/秒' },
      { k: 'heed', name: '走多近会看你', type: 'number', min: 0, max: 12, step: 0.5, unit: ' 米' },
      { k: 'reach', name: '多近能说话', type: 'number', min: 1.2, max: 4, step: 0.1, unit: ' 米' },
    ],
  },
};
