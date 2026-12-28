// Whitebox mechanisms: doors, keys, switches, pressure plates, crates,
// breakable walls, checkpoints and the goal. They are data in the level
// (level.js); here they get colliders and rules. No rendering, no randomness:
// the same inputs open the same doors in Node and in the browser.
//
// step(dt), after the hero and the fight have moved:
//   keys are picked up by walking into them; a door with a key opens when the
//   hero comes near it holding that key, and stays open; a door with `by`
//   opens while every switch and plate it names is on (switches stay on, a
//   plate is on while the hero or a crate stands on it) and closes again when
//   one goes off, once its doorway is clear; doors sink into the floor.
//   A crate is pushed by walking into it on the same floor: after a moment it
//   slides along the axis it is pushed on, at a walk, while the way is clear;
//   past an edge it tips off and falls. A crate pushed onto a plate stops on
//   its middle and stays there until the stick lets go and pushes again. When
//   the hero comes back after a fall the crates go back where they started.
//   A checkpoint is where the hero comes back; the goal is the end (with when: a condition, rules.js,
//   only once it holds: a boss's room is { down: [its foes] }).
// Blows land through strikables() (combat.js): a switch turns on, a breakable
// wall loses hp (a heavy blow counts 2) and is gone at 0.
//
// events (this step): pickup, unlock, open, close, switch, press, release,
// break, crack, tough (a powder-only wall struck), checkpoint, goal; each { type, id, name? }.
import { checkCond, test, envOf } from './rules.js';
export const MECH = {
  pushSpeed: 1.3, pushDelay: 0.25, // m/s a crate slides; how long the hero leans on it first
  doorSpeed: 7, // m/s into the floor and back
  keyReach: 0.9, doorReach: 2.4, // m from the hero's middle: to a key; to a door's face, holding its key
  touch: 0.12, // m between the hero's body and a crate that counts as touching it
  gravity: 20,
};

const NAMES = { key: '钥匙', door: '门', switch: '开关', plate: '压板', crate: '箱子', breakable: '可破坏的墙', checkpoint: '存档点', goal: '终点' };
const hyp = (x, z) => Math.sqrt(x * x + z * z);

/** The point of a (yawed) box footprint nearest to p, at the box's base height. */
function nearestOn(at, half, yaw, p) {
  const c = Math.cos(yaw); const s = Math.sin(yaw);
  const dx = p[0] - at[0]; const dz = p[2] - at[2];
  // into the box's frame (level.js turns local (x, z) by yaw: x' = x c + z s, z' = -x s + z c)
  const lx = dx * c - dz * s; const lz = dx * s + dz * c;
  const qx = Math.max(-half[0], Math.min(half[0], lx)); const qz = Math.max(-half[2], Math.min(half[2], lz));
  return [at[0] + qx * c + qz * s, at[1], at[2] - qx * s + qz * c];
}

/** The hero leaning on a crate: the axis it would go along (unit [x, 0, z]) or null. */
export function pushedBy(m, ch, M = MECH) {
  if (ch.mode !== 'ground' || !ch.grounded || !ch.wish || ch.crouch) return null;
  if (Math.abs(m.pos[1] - ch.feet[1]) > 0.3) return null; // not on the same floor
  const q = nearestOn(m.pos, m.half, 0, ch.feet);
  if (hyp(q[0] - ch.feet[0], q[2] - ch.feet[2]) > ch.T.radius + M.touch) return null;
  // the face the hero is at: the axis it sticks out of the crate along most
  const dx = ch.feet[0] - m.pos[0]; const dz = ch.feet[2] - m.pos[2];
  const ax = Math.abs(dx) - m.half[0] > Math.abs(dz) - m.half[2] ? [-Math.sign(dx), 0, 0] : [0, 0, -Math.sign(dz)];
  return ch.wish[0] * ax[0] + ch.wish[2] * ax[2] > 0.7 ? ax : null;
}

export function createMechs(phys, level, { hero, combat = null, world = null, tune = {} } = {}) {
  const M = { ...MECH, ...tune };
  const list = level.mechs.map((m) => ({ ...m, name: m.name || NAMES[m.kind] }));
  const byId = new Map(list.map((m) => [m.id, m]));
  const foeIds = combat ? new Set(combat.foes.map((f) => f.id)) : undefined;
  for (const m of list) if (m.when) { const bad = checkCond(m.when, { foes: foeIds, items: world && new Set(world.items.keys()) }, `${m.kind} ${m.id}`); if (bad.length) throw new Error(bad.join('; ')); }
  const env = envOf({ world, combat });
  const keys = new Set();
  // what people hand over (mods/people.js): a door may want one of these as its key
  const gifts = new Map((level.gives || []).map((g) => [g.item, g.name]));
  const events = [];
  let pending = []; // what blows did during the fight's step, reported with this step's events
  const emit = (type, m, more = {}) => events.push({ type, id: m.id, name: m.name, ...more });
  const respawnAt = combat ? null : { at: [...level.spawn], yaw: level.spawnYaw };
  // drowned (controller.js) with no fight to bring it back: back at the last checkpoint or the start
  if (!combat) hero.onDrown = () => { hero.teleport(respawnAt.at, respawnAt.yaw); pending.push({ type: 'drown', text: '淹没了' }); };

  for (const m of list) {
    if (m.by) for (const id of m.by) if (!byId.has(id)) throw new Error(`door ${m.id}: no switch or plate called ${id}`);
    if (m.key && byId.get(m.key)?.kind !== 'key' && !gifts.has(m.key)) throw new Error(`door ${m.id}: no key called ${m.key}`);
    const half = m.size && m.kind !== 'plate' ? [m.size[0] / 2, m.size[1] / 2, m.size[2] / 2] : null;
    if (m.kind === 'door') {
      m.half = half; m.drop = 0; m.forced = false; m.unlocked = false; m.isOpen = false;
      m.collider = phys.addBox({ tag: 'door', id: m.id, nohook: !!m.nohook }, m.at, half, m.yaw);
    } else if (m.kind === 'crate') {
      m.half = half; m.home = [...m.at]; m.pos = [...m.at]; m.vy = 0; m.pushT = 0; m.tip = null; m.settled = null;
      m.collider = phys.addBox({ tag: 'crate', id: m.id, nohook: !!m.nohook }, m.at, half, 0);
    } else if (m.kind === 'breakable') {
      m.half = half; m.hpMax = m.hp ?? 3; m.hp = m.hpMax; m.broken = false;
      m.collider = phys.addBox({ tag: 'breakable', id: m.id, nohook: !!m.nohook }, m.at, half, m.yaw);
    } else if (m.kind === 'switch') {
      m.half = [0.15, 0.65, 0.15]; m.on = false;
      m.collider = phys.addBox({ tag: 'switch', id: m.id, nohook: !!m.nohook }, m.at, m.half, m.yaw);
    } else if (m.kind === 'plate') {
      m.half = [m.size[0] / 2, 0.03, m.size[1] / 2]; m.down = false;
    } else m.done = false; // key (taken), checkpoint (reached), goal (reached)
  }
  const isOn = (id) => { const m = byId.get(id); return m.kind === 'switch' ? m.on : m.down; };

  // ---------------------------------------------------------------- crates

  /** Is a crate's box free of everything but itself at bottom-centre p? */
  function crateFree(m, p) {
    return phys.overlaps([p[0], p[1] + 0.04, p[2]], [m.half[0] - 0.02, m.half[1] - 0.04, m.half[2] - 0.02], 0, m.collider).length === 0;
  }
  /** What holds a crate up: how many of its middle and four corners stand on something, and the gap below. */
  function support(m, reach) {
    const pts = [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    let n = 0; let mid = false; let gap = reach;
    pts.forEach(([sx, sz], i) => {
      const o = [m.pos[0] + sx * (m.half[0] - 0.02), m.pos[1] + 0.05, m.pos[2] + sz * (m.half[2] - 0.02)];
      const h = phys.ray(o, [0, -1, 0], reach + 0.05, m.collider);
      const d = h ? h.dist - 0.05 : Infinity;
      if (d <= 0.03) { n++; if (i === 0) mid = true; }
      gap = Math.min(gap, d);
    });
    return { n, mid, gap };
  }
  function moveCrate(m, d) {
    const to = [m.pos[0] + d[0], m.pos[1], m.pos[2] + d[2]];
    if (!crateFree(m, to)) return false;
    m.pos = to; phys.placeBox(m.collider, to, m.half);
    return true;
  }
  function stepCrate(m, dt) {
    const s = support(m, 0.6);
    if (s.n === 0) {
      // falling
      m.vy -= M.gravity * dt; m.tip = null;
      const drop = Math.min(-m.vy * dt, s.gap);
      m.pos = [m.pos[0], m.pos[1] - drop, m.pos[2]];
      if (drop >= s.gap - 1e-4) m.vy = 0; // landed
      if (m.pos[1] < level.killY) { m.pos = [...m.home]; m.vy = 0; }
      phys.placeBox(m.collider, m.pos, m.half);
      return;
    }
    m.vy = 0;
    if (!s.mid && m.tip) { moveCrate(m, m.tip.map((v) => v * M.pushSpeed * dt)); return; } // tipping off an edge
    m.tip = null;
    // settled on a plate: it stays until the stick lets go or turns away
    if (m.settled && (!hero.wish || hero.wish[0] * m.settled[0] + hero.wish[2] * m.settled[2] < 0.5)) m.settled = null;
    const ax = pushedBy(m, hero, M);
    if (!ax) { m.pushT = 0; m.stuck = false; return; }
    hero.pushing = m.id;
    // the body is kept straight behind a crate that gives (not one settled on a plate or against a wall)
    if (!m.settled && !m.stuck) hero.pushAxis = ax;
    m.pushT += dt;
    if (m.pushT < M.pushDelay || m.settled) return;
    let d = M.pushSpeed * dt;
    // reaching a plate's middle along the push: it stops there
    for (const p of list) {
      if (p.kind !== 'plate' || Math.abs(p.at[1] - m.pos[1]) > 0.3) continue;
      const along = (p.at[0] - m.pos[0]) * ax[0] + (p.at[2] - m.pos[2]) * ax[2];
      const side = Math.abs((p.at[0] - m.pos[0]) * ax[2] - (p.at[2] - m.pos[2]) * ax[0]);
      if (along > 1e-4 && along <= d && side < (ax[0] ? p.half[2] : p.half[0])) { d = along; m.settled = ax; }
    }
    m.stuck = !moveCrate(m, ax.map((v) => v * d));
    if (!m.stuck && !support(m, 0.6).mid) m.tip = ax;
  }

  // ---------------------------------------------------------------- the way (nav.js)
  // any door shut or wall standing is, to every map, a thing put down: the ways go round it; opened or broken,
  // the ways go through (and shut or mended again, round once more)
  const nav = combat?.nav || null;
  function shutWays() {
    if (!nav) return;
    for (const m of list) {
      if (m.kind !== 'door' && m.kind !== 'breakable') continue;
      const shut = m.collider.isEnabled();
      if (shut === m.navShut) continue;
      m.navShut = shut;
      if (shut) nav.block(`mech:${m.id}`, m.at, 0, { half: m.half, yaw: m.yaw || 0 }); else nav.unblock(`mech:${m.id}`);
    }
  }
  shutWays();

  // ---------------------------------------------------------------- doors

  function stepDoor(m, dt) {
    if (m.key && !m.unlocked && keys.has(m.key)) {
      const q = nearestOn(m.at, m.half, m.yaw, hero.feet);
      if (hyp(q[0] - hero.feet[0], q[2] - hero.feet[2]) < hero.T.radius + M.doorReach && Math.abs(hero.feet[1] - m.at[1]) < 1.5) {
        m.unlocked = true; emit('unlock', m, { key: m.key });
      }
    }
    const want = m.forced || (!m.locked && (!m.key || m.unlocked) && (!m.by || m.by.every(isOn)));
    const h = m.half[1] * 2;
    if (want && m.drop < h) {
      if (m.drop === 0) emit('open', m);
      m.drop = Math.min(h, m.drop + M.doorSpeed * dt);
    } else if (!want && m.drop > 0) {
      // close only once the doorway is clear of bodies and crates
      const way = phys.overlaps([m.at[0], m.at[1] + 0.05, m.at[2]], [m.half[0] - 0.05, m.half[1] - 0.05, m.half[2] + 0.1], m.yaw, m.collider);
      if (way.some((o) => o.body || o.tag === 'crate')) return;
      if (m.drop >= h) { m.collider.setEnabled(true); emit('close', m); }
      m.drop = Math.max(0, m.drop - M.doorSpeed * dt);
    }
    const open = m.drop >= h - 1e-6;
    if (open !== !m.collider.isEnabled()) m.collider.setEnabled(!open);
    // a door left open is something a guard notices (combat.js clue, SQ.8)
    if (open && !m.isOpen) combat?.clue?.({ id: `door:${m.id}`, at: [m.at[0], m.at[1] - m.half[1], m.at[2]], kind: 'door' });
    m.isOpen = open;
    phys.placeBox(m.collider, [m.at[0], m.at[1] - m.drop, m.at[2]], m.half);
  }

  // ---------------------------------------------------------------- step

  const near = (m, r, up = 1.5) => hyp(m.at[0] - hero.feet[0], m.at[2] - hero.feet[2]) < r && hero.feet[1] - m.at[1] > -1 && hero.feet[1] - m.at[1] < up;

  const mx = {
    M, list, byId, keys, events,
    get respawnAt() { return combat ? combat.respawnAt : respawnAt; },

    step(dt) {
      events.length = 0; events.push(...pending); pending = [];
      hero.pushing = null; hero.pushAxis = null;
      if (combat?.events.some((e) => e.type === 'respawn' && e.to === 'hero')) mx.resetCrates();
      for (const m of list) {
        if (m.kind === 'key' && !m.done && near(m, M.keyReach + hero.T.radius, 2)) { m.done = true; keys.add(m.id); emit('pickup', m); }
        if (m.kind === 'checkpoint' && near(m, 1.1) && !m.done) {
          for (const o of list) if (o.kind === 'checkpoint') o.done = false;
          m.done = true;
          const r = { at: [...m.at], yaw: (m.yaw || 0) };
          if (combat) combat.respawnAt = r; else Object.assign(respawnAt, r);
          emit('checkpoint', m);
        }
        if (m.kind === 'goal' && !m.done) {
          // a goal with a condition (a boss's room: its foes down) is reached only once it holds
          if (near(m, 1.3) && (!m.when || test(m.when, env))) { m.done = true; emit('goal', m); }
          else if (near(m, 1.3) && !m.told) {
            m.told = true;
            const first = (m.when.down || []).map((id) => combat?.foes.find((f) => f.id === id)).find((f) => f && !combat.isDown(f.id));
            emit('goalLocked', { ...m, text: first ? `打倒${first.name}才能离开` : m.lockedText || '现在还不能离开' });
          }
          else if (!near(m, 3)) m.told = false;
        }
        if (m.kind === 'crate') stepCrate(m, dt);
      }
      // plates, after the crates have moved
      for (const m of list) {
        if (m.kind !== 'plate') continue;
        const inside = (p, pad) => Math.abs(p[0] - m.at[0]) < m.half[0] + pad && Math.abs(p[2] - m.at[2]) < m.half[2] + pad;
        const by = (hero.grounded && Math.abs(hero.feet[1] - m.at[1]) < 0.3 && inside(hero.feet, 0.1))
          || list.some((c) => c.kind === 'crate' && Math.abs(c.pos[1] - m.at[1]) < 0.3 && inside(c.pos, 0));
        if (by !== m.down) { m.down = by; emit(by ? 'press' : 'release', m); }
      }
      for (const m of list) if (m.kind === 'door') stepDoor(m, dt);
      shutWays();
    },

    /** What blows can land on (combat.js): switches and unbroken walls; point(p): the spot nearest p. */
    strikables() {
      const out = [];
      for (const m of list) {
        if (m.kind === 'switch') out.push({ id: m.id, point: () => [...m.at], hit: () => { if (!m.on) { m.on = true; pending.push({ type: 'switch', id: m.id, name: m.name }); } } });
        if (m.kind === 'breakable' && !m.broken) {
          out.push({
            id: m.id, point: (p) => nearestOn(m.at, m.half, m.yaw, p),
            hit: ({ heavy }) => {
              // a wall that only powder breaks (样板关 SP.16, mods/tricks.js): a blade does nothing to it
              if (m.bomb) { pending.push({ type: 'tough', id: m.id, name: m.name, text: `${m.name}砍不动，要炸药` }); return; }
              m.hp -= heavy ? 2 : 1;
              if (m.hp > 0) { pending.push({ type: 'crack', id: m.id, name: m.name, hp: m.hp }); return; }
              m.broken = true; m.collider.setEnabled(false);
              pending.push({ type: 'break', id: m.id, name: m.name });
            },
          });
        }
      }
      return out;
    },

    /** A powder keg goes off at a breakable wall (mods/tricks.js): it is gone. false if there is none standing. */
    blast(id) {
      const m = byId.get(id);
      if (m?.kind !== 'breakable' || m.broken) return false;
      m.hp = 0; m.broken = true; m.collider.setEnabled(false);
      pending.push({ type: 'break', id: m.id, name: m.name, boom: true });
      return true;
    },
    /** The crates back where they started (where that is clear). */
    resetCrates() {
      for (const m of list) {
        if (m.kind !== 'crate' || (m.pos[0] === m.home[0] && m.pos[1] === m.home[1] && m.pos[2] === m.home[2])) continue;
        if (!crateFree(m, m.home)) continue;
        m.pos = [...m.home]; m.vy = 0; m.tip = null; m.pushT = 0; m.settled = null; phys.placeBox(m.collider, m.pos, m.half);
      }
    },

    /** Everything as the level has it: doors shut, keys back, switches off, walls whole, crates home. */
    reset() {
      keys.clear(); events.length = 0; pending = [];
      for (const m of list) {
        if (m.kind === 'door') { m.drop = 0; m.forced = false; m.unlocked = false; m.isOpen = false; m.collider.setEnabled(true); phys.placeBox(m.collider, m.at, m.half); }
        if (m.kind === 'crate') { m.pos = [...m.home]; m.vy = 0; m.tip = null; m.pushT = 0; m.settled = null; phys.placeBox(m.collider, m.pos, m.half); }
        if (m.kind === 'breakable') { m.hp = m.hpMax; m.broken = false; m.collider.setEnabled(true); }
        if (m.kind === 'switch') m.on = false;
        if (m.kind === 'plate') m.down = false;
        if ('done' in m) m.done = false;
      }
      shutWays();
      if (combat) combat.respawnAt = { at: [...level.spawn], yaw: level.spawnYaw };
      else Object.assign(respawnAt, { at: [...level.spawn], yaw: level.spawnYaw });
    },

    /** For the HUD and the tests. */
    /** Something handed over (mods/people.js): held like a key picked up. */
    give(id) { keys.add(id); },

    readout: () => ({
      keys: [...keys].map((id) => byId.get(id)?.name ?? gifts.get(id) ?? id),
      goal: list.some((m) => m.kind === 'goal' && m.done),
    }),
  };
  return mx;
}

export { nearestOn };
