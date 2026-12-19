// Gameplay: hold the line (SG.1, the first game made with it: 《雪夜驿站》). Something the hero keeps (a fire,
// a well, a gate) stands at the end of the ways in; foes come down those ways at it; the hero puts things
// on the places beside the ways with gold and fights too. Nothing here names a game: what is kept, the ways,
// the places and what can be put on them are the level's data (level.line, posts in the pieces), and every
// rule reads a property, not a kind:
//   - any foe given a way (a piece's lane) walks it to the kept thing once it is up, and turns on the hero
//     only when the hero is close (turn m); at the end it gnaws the kept thing (its gnaw per second)
//   - any thing put that blocks stops every foe that walks (not one that flies) and is gnawed by it; one that blocks
//     by being walked round (way: 'around') is on the map instead, and they go round it
//   - any thing put that shoots looses at the nearest foe up within its reach, every so often; a foe with a
//     shield (combat.js) stops what comes at its front, so where a thing stands matters
//   - any thing put with fire is a fire (react.js, SB.1): the reaction table burns what fears fire near it and
//     draws what seeks fire from farther off (a moth to a flame: one that seeks and fears it comes and burns);
//     nothing here says what a fire does
//   - a foe that flies (its property) goes over what blocks, and what shoots only along the ground (shoots.ground) misses it
//   - a foe that is plated (its plate) loses that much of each shot from a thing put, unless the shot pierces
//     (shoots.pierce); one shot no harder than the plate bounces off. The hero's blows are not stopped by it (SB.5b, T6)
//   - a foe that is hidden is not seen by a thing put, unless one that reveals (reveals: m) stands that close, or the
//     hero is within LINE.see of it
//   - any foe that grows grows as it goes; one that bursts breaks on the first thing it runs into (the kept
//     thing, a thing put, the hero) and hits it as hard as it is big
//   - any foe with worth pays it when the hero or a thing put brings it down (not when it bursts itself)
//   - the kept thing's health gone: the night is lost and played again from its start, with the gold it began with
//   - things are put, made better and taken away by place.js (SB.4): on the posts, or anywhere when the line
//     says free; one that is walked round (way: 'around') may not cut a lane from its start to the kept thing
//   level.line: { guard: { name, at: [x, z], hp, r?, parts? }, lanes: [{ id, name?, path: [[x, z], ...] }],
//                 builds: [{ id, name, cost, hp, parts?, shoots?: { r, every, dmg, pierce?, ground?, knock? }, fire?: { r, dps, lure? },
//                            blocks?: r, slows?: { r, by: share of speed, secs }, reveals?: r,
//                            way?, foot?, upgrades?: [{ cost, name?, ...changes }] }  (place.js)],
//                 free?: things go anywhere too (snapped), lose?: text }
//   { kind: 'post', id, at, name? }   a place to put a thing on: F there picks what (the game waits)
//   foe kind: { flies?, seeks?: 'fire', fears?: 'fire', grows?: per m, growMax?, bursts?: dmg, gnaw?: per s, worth? }
import { test as holds } from '../rules.js';
import { createReact, activeFoe as up } from '../react.js';
import { createPlacer, checkPlaceable, PLACE } from '../place.js';

export const LINE = { reach: 2.2, turn: 3.5, gnaw: 1, tick: 0.5, guardR: 2.5, growMax: 2.2, burstR: 1.2, see: 6, lose: '守的东西没了。这一夜重来' };
const hyp = (x, z) => Math.sqrt(x * x + z * z);
const PROPS = ['shoots', 'fire', 'blocks', 'slows'];

/** What is wrong with a level's line: [] when nothing (level.js build, the studio's check). */
export function checkLine(line, posts = []) {
  const bad = [];
  if (!line.guard?.at || !(line.guard.hp > 0) || !line.guard.name) bad.push('守的东西要写名字、在哪、多少血');
  if (!line.lanes?.length) bad.push('至少要有一条路');
  const ids = new Set();
  for (const l of line.lanes || []) {
    if (!l.id || ids.has(l.id)) bad.push(`路线要有不重复的编号：${l.id || '缺少编号'}`);
    ids.add(l.id);
    if (!Array.isArray(l.path) || !l.path.length || l.path.some((p) => !Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite))) bad.push(`路 ${l.id} 要写经过哪些点`);
  }
  for (const b of line.builds || []) {
    bad.push(...checkPlaceable(b, '能摆的东西 '));
    if (!PROPS.some((k) => b[k]) && !b.reveals) bad.push(`${b.name || b.id}：会射（shoots）、带火（fire）、挡路（blocks）、减速（slows）、照出躲着的（reveals）至少要有一样`);
  }
  if ((line.builds || []).length && !posts.length && !line.free) bad.push('有能摆的东西，但没有布防位（kind: post），也没写随处能摆（free）');
  return bad;
}

export function createLine({ level, hero, combat, world, react = null, tune = {} }) {
  if (!combat) throw new Error('holding the line needs the fight');
  const own = !react; // made alone (a test): its own reactions, stepped here
  react ||= createReact({ level, combat, world, hero });
  const L = level.line;
  const N = { ...LINE, ...Object.fromEntries(Object.keys(LINE).filter((k) => L[k] != null).map((k) => [k, L[k]])), ...tune };
  const gy = (x, z) => level.groundAt?.(x, z) ?? 0;
  const guard = { ...L.guard, at: [L.guard.at[0], gy(L.guard.at[0], L.guard.at[1]), L.guard.at[1]], hp: L.guard.hp, hpMax: L.guard.hp, hitT: 0 };
  const lanes = new Map((L.lanes || []).map((l) => [l.id, l]));
  const builds = new Map((L.builds || []).map((b) => [b.id, b]));
  const posts = level.spots.filter((s) => s.kind === 'post');
  const events = [];
  const gold0 = world ? world.state.wallet.gold : 0;
  let lost = null; let picking = null; let clock = 0; // the place whose choice is open ({ place } or { thing })
  const C = combat;
  // what is put, and where (place.js): the posts, and anywhere when the line is free; the lanes are the ways kept open
  const body = { radius: hero.T.radius, height: hero.T.height, stepUp: hero.T.stepUp ?? 0.35, maxSlope: hero.T.maxSlope ?? 46 };
  const purse = {
    gold: () => world?.state.wallet.gold ?? 0,
    spend: (g, on, use) => { if (!world) return; world.state.wallet.gold -= g; world.emit('spent', { gold: g, on, use }); },
    earn: (g, on) => { if (!world) return; world.state.wallet.gold += g; world.emit('earned', { gold: g, by: on }); },
  };
  const placer = createPlacer({
    map: C.nav ? C.nav.for(body) : null, hub: C.nav || null, phys: C.phys || null, purse, spots: posts, free: !!L.free,
    keep: [{ at: guard.at, r: guard.r ?? LINE.guardR, name: guard.name || '守的东西' }], // nothing on the kept thing itself
    routes: () => (L.lanes || []).filter((l) => l.path?.length).map((l) => ({ from: [l.path[0][0], gy(l.path[0][0], l.path[0][1]), l.path[0][1]], to: guard.at, name: l.name || null })),
  });
  const put = () => [...placer.things.values()].filter((t) => !t.unit && t.hp > 0);
  let sources = []; let waves;
  const finished = () => !!lost || !!(level.plays?.includes('td') && waves?.held);
  const available = () => sources.flatMap((m) => m.deployables());

  // the foes with a way: they walk it (combat.js foeThink asks f.steer first)
  const walkers = [];
  for (const f of C.foes) {
    const entry = level.foes.find((x) => x.id === f.id);
    if (!entry?.lane) continue;
    const lane = lanes.get(entry.lane);
    if (!lane) throw new Error(`${f.id}：没有叫 ${entry.lane} 的路`);
    const mouth = entry.from && level.spots?.find((p) => p.kind === 'spawner' && p.id === entry.from);
    const [start] = lane.path;
    const atStart = mouth && start && hyp(mouth.at[0] - start[0], mouth.at[2] - start[1]) < 1.2;
    Object.assign(f, { lane, li: 0, mouth: atStart ? mouth.at : null, grow: 1, walked: 0, gnawT: 0, lastAt: null });
    f.steer = (ff, dt, go, heroDist) => { const it = steer(ff, dt, go, heroDist); ff.steerOut = it; return it; };
    walkers.push(f);
  }

  function blockerAhead(f) {
    if (react.has(f, 'flies')) return null;
    for (const b of put()) if (b.def.blocks && b.def.way !== 'around' && hyp(b.at[0] - f.ch.feet[0], b.at[2] - f.ch.feet[2]) < b.def.blocks + 0.4) return b; // (one walked round is on the map: place.js)
    return null;
  }

  function steer(f, dt, go, heroDist) {
    f.home = [...f.ch.feet]; // never walks back: where it is now is home (combat.js's lost-the-hero rule)
    const feet = f.ch.feet;
    // fire first, for one that seeks it
    {
      const fire = react.lure(f, 'fire');
      if (fire) {
        const to = [fire.at[0] - feet[0], fire.at[2] - feet[2]];
        return hyp(...to) < 0.8 ? { move: [0, 0], face: Math.atan2(to[0], to[1]) } : go(to, { speedCap: speedOf(f) });
      }
    }
    // the hero close: a fight, as any foe fights (null: combat.js goes on as usual)
    if (heroDist < N.turn && C.hero.hp > 0 && !f.def.bursts) { f.aware = true; return null; }
    // a thing put in the way: it stops and gnaws
    const b = blockerAhead(f);
    if (b) return { move: [0, 0], face: Math.atan2(b.at[0] - feet[0], b.at[2] - feet[2]), gnaw: b };
    // the kept thing reached: it gnaws that
    const toG = [guard.at[0] - feet[0], guard.at[2] - feet[2]];
    if (hyp(...toG) < (guard.r || N.guardR) + 0.5) return { move: [0, 0], face: Math.atan2(toG[0], toG[1]), gnaw: guard };
    // the way: the next point, then the kept thing
    const path = f.lane.path;
    // A wave spreads across its entrance. On a steep slope the outer bodies can
    // slide below that first marker before they gather. Once past its plane and
    // close to the mouth, keep going downhill instead of climbing back to spawn.
    if (!f.li && f.mouth && f.mouth[1] - feet[1] > f.ch.T.stepUp) {
      const [x, z] = path[0]; const [nx, nz] = path[1] || [guard.at[0], guard.at[2]];
      const dx = feet[0] - x; const dz = feet[2] - z;
      if (hyp(dx, dz) < 2.4 && dx * (nx - x) + dz * (nz - z) > 0) f.li++;
    }
    while (f.li < path.length && hyp(path[f.li][0] - feet[0], path[f.li][1] - feet[2]) < 1.2) f.li++;
    const to = f.li < path.length ? [path[f.li][0] - feet[0], path[f.li][1] - feet[2]] : toG;
    return go(to, { speedCap: speedOf(f) });
  }
  // slowed by a thing put (slows: { r, by, secs }, T7): the share of its speed, for as long as it lasts
  const speedOf = (f) => f.def.speed * (f.slowT > 0 ? (f.slowBy ?? 1) : 1);

  const hurtThing = (t, dmg, by) => {
    t.hp = Math.max(0, t.hp - dmg); t.hitT = 0.2;
    if (t === guard) { if (t.hp <= 0 && !lost) lose(); return; }
    if (t.hp <= 0) { events.push({ type: 'broken', id: t.id, text: `${t.def.name}被${by}毁了` }); t.fire?.off(); placer.drop(t.id); }
  };

  function lose() {
    lost = { why: 'lost', say: L.lose || N.lose, gold: purse.gold() };
    if (world) world.state.wallet.gold = gold0; // the night again, with the gold it began with
    events.push({ type: 'lost', text: lost.say });
  }

  function stepWalker(f, dt) {
    if (f.slowT > 0) { f.slowT -= dt; if (f.slowT <= 0) f.slowBy = 1; }
    if (!up(f)) return;
    const feet = f.ch.feet;
    // it grows as it goes
    if (f.def.grows) {
      if (f.lastAt) f.walked += hyp(feet[0] - f.lastAt[0], feet[2] - f.lastAt[2]);
      f.grow = Math.min(f.def.growMax || N.growMax, 1 + f.def.grows * f.walked);
    }
    f.lastAt = [...feet];
    // it bursts on the first thing it runs into
    if (f.def.bursts) {
      const R = N.burstR * f.grow;
      const near = (at, r = 0) => hyp(at[0] - feet[0], at[2] - feet[2]) < R + r;
      const hit = near(guard.at, guard.r || N.guardR) ? guard : put().find((b) => near(b.at, b.def.blocks || 0.6)) || null;
      const heroHit = C.hero.hp > 0 && near(C.hero.ch.feet, 0.3);
      if (hit || heroHit) {
        const dmg = Math.round(f.def.bursts * f.grow * 10) / 10;
        if (heroHit) C.strike('hero', { dmg, knock: 6, poise: 4 }, feet, f.id);
        else hurtThing(hit, dmg, f.def.name || '');
        f.burst = true;
        C.strike(f.id, { dmg: f.hp + 99 }, feet, f.id);
        events.push({ type: 'burst', by: f.id, dmg, text: '' });
        return;
      }
    }
    // gnawing what it stands at
    const it = f.steerOut;
    if (it?.gnaw) {
      f.gnawT += dt;
      if (f.gnawT >= 1) { f.gnawT = 0; hurtThing(it.gnaw, (f.def.gnaw ?? N.gnaw) * (f.dmgMul || 1), f.def.name); }
    } else f.gnawT = 0;
  }

  // what a thing put can see and hit (T6): not one hidden (unless revealed), not one that flies from the ground
  const near = (a, f, r) => hyp(f.ch.feet[0] - a[0], f.ch.feet[2] - a[2]) < r;
  const seen = (f) => !react.has(f, 'hidden') || (C.hero.hp > 0 && near(C.hero.ch.feet, f, N.see)) || put().some((o) => o.def.reveals && near(o.at, f, o.def.reveals));
  const canHit = (D, f) => !f.pet && seen(f) && !(D.shoots?.ground && react.has(f, 'flies'));
  /** How hard a shot lands on a foe (T6): a plated one loses its plate of each, unless the shot pierces. */
  const shotDmg = (S, f) => (react.has(f, 'plated') && !S.pierce ? Math.max(0, S.dmg - (f.def.plate || 0)) : S.dmg);

  function stepBuild(b, dt) {
    b.hitT = Math.max(0, b.hitT - dt); b.shotT = Math.max(0, (b.shotT || 0) - dt);
    const D = b.def;
    if (D.slows) for (const f of walkers) if (up(f) && !react.has(f, 'flies') && near(b.at, f, D.slows.r)) { f.slowT = D.slows.secs ?? 1; f.slowBy = Math.min(f.slowBy ?? 1, D.slows.by); f.touchedAt = clock; }
    if (D.shoots) {
      b.cool -= dt;
      if (b.cool <= 0) {
        const t = C.foes.filter((f) => up(f) && canHit(D, f) && hyp(f.ch.feet[0] - b.at[0], f.ch.feet[2] - b.at[2]) < D.shoots.r)
          .sort((p, q) => hyp(p.ch.feet[0] - b.at[0], p.ch.feet[2] - b.at[2]) - hyp(q.ch.feet[0] - b.at[0], q.ch.feet[2] - b.at[2]))[0];
        if (t) {
          b.cool = D.shoots.every; b.aim = Math.atan2(t.ch.feet[0] - b.at[0], t.ch.feet[2] - b.at[2]);
          b.shot = [...t.ch.feet]; b.shotT = 0.15;
          const dmg = shotDmg(D.shoots, t);
          t.touchedAt = clock; // touched by a thing put (mods/grow.js: the hero finishing it pays more)
          if (dmg <= 0) events.push({ type: 'bounced', by: b.id, to: t.id, text: '' }); // the plate held (T6)
          else { const res = C.strike(t.id, { dmg, knock: D.shoots.knock ?? 2, poise: 1 }, [b.at[0], b.at[1] + 1, b.at[2]], b.id); events.push({ type: 'shot', by: b.id, to: t.id, dmg, res }); }
        }
      }
    }
  }

  const nearPost = () => {
    let best = null; let d0 = N.reach;
    for (const p of posts) { const d = hyp(p.at[0] - hero.feet[0], p.at[2] - hero.feet[2]); if (d < d0) { d0 = d; best = p; } }
    return best;
  };
  const wallet = () => purse.gold();
  const placeOf = (p) => ({ at: [...p.at], spot: p.id, name: p.name || '布防位' });
  // F at a post, a post or a piece of ground pointed at from above (modes.js): an empty place opens what to put; a
  // thing there opens what can be done with it (made better, taken away)
  const open = (place) => {
    if (!place || finished()) return;
    const t = place.spot ? placer.onSpot(place.spot) : null;
    picking = t ? { thing: t } : { place };
  };
  const offer = () => [...builds.values()].filter((b) => !b.when || holds(b.when, { state: world?.state }));  // when: a rule (rules.js), e.g. from a later round on (when: { stat: 'cycle', n })
  function send(place, unit) {
    if (finished() || !place || !unit) return false;
    const r = placer.station(unit, place);
    if (!r.ok) { events.push({ type: 'cannot', text: r.why[0] }); return false; }
    events.push({ type: 'station', id: unit.id, text: `${unit.name}驻守${place.name}，可以随时召回` });
    return true;
  }
  const lightUp = (t) => { t.fire?.off(); t.fire = t.def.fire ? react.source({ id: t.id, on: 'fire', at: t.at, r: t.def.fire.r, far: t.def.fire.lure || t.def.fire.r * 3, dps: t.def.fire.dps, by: t.id }) : null; };
  function putAt(place, b) {
    if (finished()) return null;
    if (!offer().includes(b)) { events.push({ type: 'cannot', text: `${b.name}现在还不能摆` }); return null; } // a later round's thing (when)
    const r = placer.put(b, place);
    if (!r.ok) { events.push({ type: r.why[0]?.includes('金') ? 'poor' : 'cannot', text: r.why[0] }); return null; }
    const t = Object.assign(r.thing, { cool: 0, hitT: 0, aim: 0, shot: null, shotT: 0 });
    lightUp(t); // a thing with fire is a fire on the reaction table for as long as it stands
    events.push({ type: 'put', id: t.id, text: `摆好了${b.name}` });
    return t;
  }

  return {
    events, seen, shotDmg,
    // The opening notice and the persistent control describe the same places
    // as targets() and ground(). An occupied post no longer has a ring.
    pointHint() {
      if (finished()) return '';
      if (L.free && (offer().length || available().length)) return '点空地布防';
      if (posts.some(p => !placer.onSpot(p.id)) && (offer().length || available().length)) return '点金圈布防';
      return placer.things.size ? '点已有防御查看' : '';
    },
    phaseHint(phase, mode) {
      if (phase !== 'prep') return '';
      const where = mode === 'top' ? this.pointHint()
        : posts.length && (offer().length || available().length) ? '走近金圈布防' : '';
      return [`塔防 · 守住${guard.name || '据点'}`, where].filter(Boolean).join('　');
    },
    get lost() { return !!lost; },
    join(mods) { sources = mods.filter((m) => m.deployables); waves = mods.find((m) => m.id === 'waves'); },
    station(id, dest) {
      const p = posts.find((q) => q.id === dest);
      const place = p ? placeOf(p) : Array.isArray(dest) && L.free ? placer.whereFor(dest, 0) : null;
      return send(place, available().find((u) => u.id === id));
    },
    step(dt, intent = {}) {
      events.length = 0;
      if (lost) { picking = null; return; }
      clock += dt;
      guard.hitT = Math.max(0, guard.hitT - dt);
      // pay for what the hero or a thing put brought down
      for (const f of C.foes) {
        if (!f.def.worth || f.paid || f.burst || f.dormant || f.gone || f.hp > 0 || !world) continue;
        f.paid = true; world.state.wallet.gold += f.def.worth; world.emit('earned', { gold: f.def.worth, by: f.id });
      }
      // The last tower shot can have landed at the end of the previous step.
      // Pay for it once before closing the line on victory.
      if (finished()) { picking = null; return; }
      for (const f of walkers) stepWalker(f, dt);
      for (const b of put()) stepBuild(b, dt);
      if (own) react.step(dt);
      if (intent.talkPressed && !picking) { const p = nearPost(); if (p) open(placeOf(p)); }
    },
    /** The posts and the things put anywhere, to be pointed at from above (modes.js): each says what pointing does. */
    targets() {
      if (finished()) return [];
      const out = posts.map((p) => { const t = placer.onSpot(p.id); return { id: p.id, at: p.at, name: p.name || '布防位', word: t ? t.def.name : '布防' }; });
      for (const t of placer.things.values()) if (!t.spot) out.push({ id: t.id, at: t.at, name: t.def.name, word: t.def.name });
      return out;
    },
    /** Pointed at from above: what F at it does (what to put, or what to do with the thing there). */
    point(id) {
      if (finished() || picking) return;
      const p = posts.find((q) => q.id === id); if (p) return open(placeOf(p));
      const t = placer.things.get(id); if (t) picking = { thing: t };
    },
    // where things go anywhere (line.free): the ground itself is pointed at too (modes.js groundTargetOf)
    ...(L.free ? {
      /** A piece of ground under the pointer, from above: where a thing would stand, and can one (why not). */
      ground(at) {
        if (finished()) return null;
        const place = placer.whereFor(at, 0);
        const c = placer.can({ name: '', cost: 0 }, place, { pay: false });
        return { at: place?.at || at, ok: c.ok, word: c.ok ? '在这里摆' : c.why[0], r: PLACE.foot + PLACE.gap };
      },
      /** That ground pointed at: what to put there opens. */
      pointGround(at) { if (!lost && !picking) { const place = placer.whereFor(at, 0); if (place) open(place); } },
    } : {}),
    /** A choice open (the game waits): { title, options: [{ name, text }] } or null (main.js, hud.js). */
    choice() {
      if (!picking) return null;
      if (picking.thing) {
        const t = picking.thing;
        if (t.unit) return { title: `${t.unit.name}正在驻守`, options: [{ name: '召回', text: '回到身边战斗，这里可以重新布防' }], skip: '继续驻守' };
        return { title: `${t.def.name}（${t.lv + 1} 级，血 ${Math.ceil(t.hp)}/${t.hpMax}）：做什么（有 ${wallet()} 金）`,
          options: placer.menu(t.id).map((o) => ({ name: o.cost ? `${o.name}　${o.cost} 金` : `${o.name}　退 ${o.back} 金`, text: o.do === 'upgrade' ? `${o.fork ? '选了就定了，另一条路不能再走。' : ''}${o.about}` : '' })), skip: '先不动' };
      }
      return { title: `${picking.place.name}：摆什么（有 ${wallet()} 金）`, options: [
        ...offer().map((b) => ({ name: `${b.name}　${b.cost} 金`, text: b.about || '' })),
        ...available().map((u) => ({ name: `派${u.name}驻守`, text: u.about })),
      ], skip: '先不摆' };
    },
    choose(i) {
      const pk = picking; picking = null; if (!pk || finished()) return;
      if (pk.thing) {
        const t = pk.thing; const o = placer.menu(t.id)[i]; if (!o) return;
        if (t.unit) { t.unit.recall(); events.push({ type: 'recall', id: t.unit.id, text: `${t.unit.name}回到身边` }); return; }
        if (o.do === 'upgrade') {
          const r = placer.upgrade(t.id, o.way || 0);
          if (!r.ok) { events.push({ type: 'poor', text: r.why[0] }); return; }
          lightUp(t); events.push({ type: 'upgraded', id: t.id, lv: t.lv, way: o.fork ? t.way : null, text: `${t.def.name}升到 ${t.lv + 1} 级` });
        } else { t.fire?.off(); const back = placer.remove(t.id); events.push({ type: 'removed', id: t.id, text: `拆了${t.def.name}，退回 ${back} 金` }); }
        return;
      }
      const options = offer(); const b = options[i];
      if (b) putAt(pk.place, b); else send(pk.place, available()[i - options.length]);
    },
    cancel() { picking = null; },
    /** Put a thing on a post at once (the tests, the headless player): true when it stood. */
    build(postId, buildId) { const p = posts.find((q) => q.id === postId); const b = builds.get(buildId); return !!(p && b && putAt(placeOf(p), b)); },
    /** Put a thing on a piece of ground at once (free lines): the thing, or null (what was wrong is in events). */
    buildAt(at, buildId) { const b = builds.get(buildId); const place = placer.whereFor(at, 0); return b && place ? putAt(place, b) : null; },
    /** Make a thing better, take it away (the tests, the headless player). */
    upgrade(id, way = 0) { const t = placer.things.get(id); if (!t) return false; const i = placer.menu(id).findIndex((o) => o.do === 'upgrade' && (o.way || 0) === way); if (i < 0) return false; const lv = t.lv; picking = { thing: t }; this.choose(i); return t.lv > lv; },
    remove(id) { const t = placer.things.get(id); if (!t || t.unit || finished()) return false; picking = { thing: t }; this.choose(placer.menu(id).findIndex((o) => o.do === 'remove')); return true; },
    placer,
    reach() { const p = !finished() && nearPost(); return p ? hyp(p.at[0] - hero.feet[0], p.at[2] - hero.feet[2]) : Infinity; },
    act() { const p = nearPost(); return p && !placer.onSpot(p.id) ? '布防' : '看看'; },
    spot() { const p = nearPost(); return p ? { at: p.at, h: 1.2 } : null; },
    next() { return lost; },
    reset() {},
    shapes() {
      const out = [{ id: 'guard', type: 'parts', at: guard.at, parts: guard.parts || DEFAULT_GUARD, hp: guard.hp, hpMax: guard.hpMax, hit: guard.hitT > 0, lit: true }];
      for (const p of posts) if (!placer.onSpot(p.id)) out.push({ id: `post:${p.id}`, type: 'post', at: p.at });
      for (const t of put()) out.push({ id: t.id, type: 'parts', at: t.at, parts: t.def.parts || DEFAULT_PUT[PROPS.find((k) => t.def[k])], hp: t.hp, hpMax: t.hpMax, hit: t.hitT > 0, aim: t.aim, lit: !!t.def.fire, shot: t.shotT > 0 ? t.shot : null });
      return out;
    },
    readout() { return { guard: { hp: guard.hp, hpMax: guard.hpMax }, put: put().map((b) => ({ id: b.id, kind: b.base.id, lv: b.lv, way: b.way ?? null, hp: b.hp, at: b.at })), lost: !!lost, picking: picking ? (picking.thing?.id || picking.place.spot || 'ground') : null, walkers: walkers.map((f) => ({ id: f.id, up: up(f), li: f.li, grow: f.grow })) }; },
    text() { return lost ? '' : `${guard.name}：${Math.ceil(guard.hp)}/${guard.hpMax}`; },
    // the thing kept, on the player's status line: red when it is near out
    chips() { return lost ? [] : [{ id: 'guard', text: `${guard.name} ${Math.ceil(guard.hp)}/${guard.hpMax}`, tone: guard.hp < guard.hpMax * 0.35 ? 'alert' : guard.hp < guard.hpMax * 0.7 ? 'warn' : null }]; },
  };
}

// what a thing looks like when the game says nothing (plain parts; a game says its own: parts)
const DEFAULT_GUARD = [{ shape: 'cyl', size: [1.6, 0.5], at: [0, 0.25, 0], color: '#6d6a66' }, { shape: 'cone', size: [1, 1.2], at: [0, 1.1, 0], color: '#ff9a3c', role: 'flame' }];
const DEFAULT_PUT = {
  shoots: [{ shape: 'box', size: [0.8, 1.4, 0.8], at: [0, 0.7, 0], color: '#7a5a3a' }, { shape: 'box', size: [0.2, 0.2, 1.1], at: [0, 1.55, 0], color: '#3a2c22', role: 'aim' }],
  fire: [{ shape: 'cyl', size: [0.9, 0.7], at: [0, 0.35, 0], color: '#4a4440' }, { shape: 'cone', size: [0.6, 0.8], at: [0, 1.1, 0], color: '#ff8a2a', role: 'flame' }],
  blocks: [{ shape: 'box', size: [2.6, 1.1, 0.25], at: [0, 0.55, 0], color: '#8a6a44' }],
  slows: [{ shape: 'cyl', size: [1.8, 0.08], at: [0, 0.04, 0], color: '#5b4a3a' }, { shape: 'box', size: [1.4, 0.1, 0.1], at: [0, 0.12, 0], color: '#2b2b2b' }],
};

export const MOD = {
  id: 'line', name: '守线',
  hang: { loop: 'run', verbs: ['fight', 'build'], moves: ['gold', 'held'], choice: '钱花在哪个布防位、摆什么', cost: '摆了这个就买不了那个；摆的东西会被啃坏', answer: '各种敌人各有各的走法：会飞的越过栅栏、扑火的被火引走、带盾的正面挡箭' },
  // from above (modes.js): its posts are pointed at; what of the level they need to work on a stage
  point: { kinds: ['post'], level: ['line'] },
  part: { group: 'play', stage: 'watch', needs: ['fight'], about: '守住一样东西：敌人沿路冲过来，在布防位上花钱摆东西挡、射、烧，自己也上去打',
    show: { all: true, live: true, onMap: (s) => !!s.line,
      layout: (s) => ({ hold: s.waves?.at || s.line.guard.at, points: [s.line.guard.at, ...s.line.lanes.flatMap((l) => l.path)] }),
      mine: (p) => p.kind === 'post' || p.kind === 'spawner' || (p.kind === 'foe' && (p.lane || p.wave)),
      fields: (s) => ({ line: s.line, ...(s.waves ? { waves: s.waves } : {}) }) } },
  off: (spec) => { const { line, ...out } = spec; return { ...out, pieces: (spec.pieces || []).filter((p) => p.kind !== 'post').map((p) => (p.lane ? { ...p, lane: undefined } : p)) }; },
  uses: (level) => !!level.line,
  create: (ctx) => createLine(ctx),
  config: {
    about: '守线的手感：敌人离主角多近转过来打主角、雪团这类越滚越大的最大能到几倍、东西能摆在哪。', defaults: LINE, store: { levelKey: 'line' },
    fields: [
      { k: 'turn', name: '多近转身打人', type: 'number', min: 1, max: 10, step: 0.5, unit: ' 米' },
      { k: 'growMax', name: '最多长到', type: 'number', min: 1, max: 4, step: 0.1, unit: ' 倍' },
      // where things can be put (place.js, SB.4): only on the posts, or on open ground too (the view from above points at it)
      { k: 'free', name: '能摆在哪', type: 'choice', about: '只能摆在布防位上，还是空地上也能摆（从上面看点地面就能摆；会堵死路的不让摆）',
        options: [{ id: 'posts', name: '只在布防位' }, { id: 'free', name: '空地也能摆' }],
        get: (e) => (e.now.free ? 'free' : 'posts'), set: (e, v) => { const l = e.write(); if (v === 'free') l.free = true; else delete l.free; } },
    ],
  },
};
