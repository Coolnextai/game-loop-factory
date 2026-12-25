// A new day where one stands. The day's level, bodies and rules are made anew every morning (main.js startWatch); what
// the player sees goes on: the hero, the companions and the neighbours are where they were, as they were, and the
// camera with them. The new one is made while the old is still being played, a part to a frame.
//
// A module that has someone of its own standing about says how they go over: carry(before), before being the same
// module of the day that ends.

export const DAWN = { patient: 8, sight: 34 }; // s it waits at most for the hero to be still and the beaten to be off; m within which they would be seen to vanish

const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** Nothing under way that a change of world would cut short: a blow, a leap, a swim, a raider still in sight. */
export function settled({ ch, cb, line }, waited = 0) {
  if (waited > DAWN.patient) return true;
  const H = cb.hero;
  if (H.hp > 0 && !H.gone && (H.act || ch.mode !== 'ground' || ch.grounded === false)) return false;
  return !line?.threats?.some((f) => flat(f.ch.feet, ch.feet) < DAWN.sight);
}

/** Puts everybody of the day before where they were in the new one. Returns whether the hero could be. */
export function carryOver(before, after) {
  const place = (from, to) => {
    const p = [...from.feet];
    if (after.phys?.bodyBlocked?.([p[0], p[1] + .04, p[2]], to.T.radius, to.T.height, to.collider)) return false;
    const vel = [...from.vel];
    to.teleport(p, from.yaw);
    to.vel = vel;
    return true;
  };
  const was = before.cb.hero, now = after.cb.hero;
  const kept = was.hp > 0 && place(before.ch, after.ch);
  if (was.hp > 0) {
    now.hp = Math.min(now.hpMax, was.hp);
    now.stamina = Math.min(now.staminaMax, was.stamina);
    now.poise = Math.min(now.poiseMax, was.poise);
    now.armed = was.armed;
  }
  for (const a of after.cb.allies) {
    const b = before.cb.allies.find((f) => f.id === a.id);
    if (!b || a.gone || b.gone || !(a.hp > 0) || !(b.hp > 0)) continue;
    place(b.ch, a.ch);
    a.hp = Math.min(a.hpMax, b.hp);
  }
  for (const m of after.mods) m.carry?.(before.mods.find((o) => o.id === m.id));
  return kept;
}
