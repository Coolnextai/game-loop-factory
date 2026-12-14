// Helpers for worlds with many moving things: a spatial hash to find what is
// near, and an activity radius so far-away things sleep. Nothing here is kept
// in the state; build a grid when a tick needs one (it is cheap for hundreds).

/**
 * A spatial hash over items that have .pos ([x, y, z]); cell is the bucket size in meters.
 * grid.near(pos, r, filter?) -> items within r on the ground plane, nearest first.
 */
export function gridOf(items, cell = 16) {
  const buckets = new Map();
  const key = (gx, gz) => `${gx},${gz}`;
  for (const it of items) {
    const k = key(Math.floor(it.pos[0] / cell), Math.floor(it.pos[2] / cell));
    let b = buckets.get(k);
    if (!b) { b = []; buckets.set(k, b); }
    b.push(it);
  }
  return {
    near(pos, r, filter = null) {
      const out = [];
      const gx0 = Math.floor((pos[0] - r) / cell); const gx1 = Math.floor((pos[0] + r) / cell);
      const gz0 = Math.floor((pos[2] - r) / cell); const gz1 = Math.floor((pos[2] + r) / cell);
      for (let gz = gz0; gz <= gz1; gz++) {
        for (let gx = gx0; gx <= gx1; gx++) {
          for (const it of buckets.get(key(gx, gz)) || []) {
            const d = Math.hypot(it.pos[0] - pos[0], it.pos[2] - pos[2]);
            if (d <= r && (!filter || filter(it))) out.push([d, it]);
          }
        }
      }
      return out.sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    },
  };
}

/**
 * True if a thing at `pos` should be simulated this tick: always within `radius` of the player,
 * and every `every` ticks beyond it (pass the thing's index so sleepers wake on different ticks).
 */
export function awake(pos, playerPos, radius, tick, every = 15, index = 0) {
  if (Math.hypot(pos[0] - playerPos[0], pos[2] - playerPos[2]) <= radius) return true;
  return (tick + index) % every === 0;
}
