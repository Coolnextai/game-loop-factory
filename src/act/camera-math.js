// Time in seconds, rate in inverse seconds. No controller or mutable state.
export function damp(value, goal, rate, dt) {
  return value + (goal - value) * (1 - Math.exp(-rate * dt));
}

// Keep the accumulated angle continuous across the +/-pi seam.
export function dampAngle(value, goal, rate, dt) {
  const delta = goal - value;
  return value + damp(0, Math.atan2(Math.sin(delta), Math.cos(delta)), rate, dt);
}

// World Y is up. Offsets are [right, up, forward] in any horizontal
// reference frame. The eye and the point of interest are independent.
// The world can correct either one after seeing the proposed composition.
export function frameCamera({ anchor, forward, eye, aim = [0, 0, 0], resolve }) {
  const length = Math.hypot(forward[0], forward[1]);
  if (!Number.isFinite(length) || length === 0) throw new RangeError('镜头前向需要非零的水平向量');
  // Preserve a unit basis shared with the caller's other spatial queries.
  // Renormalizing sin/cos by a rounded hypot can change a rasterized edge.
  const scale = Math.abs(length - 1) <= 2 * Number.EPSILON ? 1 : length;
  const x = forward[0] / scale, z = forward[1] / scale;
  const world = ([right, up, along]) => [
    anchor[0] + x * along - z * right,
    anchor[1] + up,
    anchor[2] + z * along + x * right,
  ];
  const pos = world(eye), look = world(aim);
  const correction = resolve?.({ pos, look });
  return { pos: correction?.pos ?? pos, look: correction?.look ?? look };
}
