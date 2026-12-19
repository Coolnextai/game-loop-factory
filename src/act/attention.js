// A glance is not a summons. The actor owns its attention, including the
// release margin, so pausing the simulation pauses the response as well.
export const greetingDistance = 2;
export function notices(actor, dt, distance, radius = greetingDistance, addressed = false) {
  const inRange = radius > 0 && distance <= radius + (actor.looking ? 0.45 : 0);
  actor.nearTime = inRange ? Math.min(0.12, (actor.nearTime || 0) + dt) : 0;
  actor.looking = addressed || (inRange && (actor.looking || actor.nearTime >= 0.12));
  return actor.looking;
}

// Keep the angular distance continuous through +/- pi. Small target noise
// when someone is almost still must not rock the whole body back and forth.
export function turnToward(from, to, step) {
  const gap = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  if (Math.abs(gap) < 0.025) return from;
  return from + Math.sign(gap) * Math.min(step, Math.abs(gap));
}
