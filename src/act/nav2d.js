// Flat coordinates, circular bodies and movable obstacles. Reuse the tiled
// Recast map in nav.js without requiring a 3D world, physics or metre units.
import {createNav, navProfile, NAV, trianglesOf} from './nav.js';

const point = p => Number.isFinite(p?.x) && Number.isFinite(p?.y);

export function createNav2D({bounds, radius, obstacles = []}) {
  if (!Array.isArray(bounds) || bounds.length !== 4 || !bounds.every(Number.isFinite) ||
      !Number.isFinite(radius) || radius <= 0) throw Error('需要 [左, 上, 右, 下] 边界和正半径');
  const [x0, y0, x1, y1] = bounds, w = x1 - x0, h = y1 - y0;
  if (!Number.isFinite(w + h) || Math.min(w, h) <= 2 * radius) throw Error('边界内没有活动空间');

  // Centre the mesh for float precision. Round 2.5 cells up to three for a
  // half-cell margin. 50×50 tiles with six layers fit Detour's 14 tile bits.
  const unit = Math.max(radius / 2.5, Math.max(w, h) / (NAV.tile * 50)) / NAV.cs;
  const cx = x0 + w / 2, cy = y0 + h / 2;
  const at = p => [(p.x - cx) / unit, 0, (p.y - cy) / unit];
  const xy = ([x, , z]) => ({x: cx + x * unit, y: cy + z * unit});
  const level = {solids: [{shape: 'box', at: [0, -.5, 0], half: [w / unit / 2, .5, h / unit / 2]}]};
  const {size} = navProfile({radius: Math.max(NAV.cs, radius / unit), height: 1.8, stepUp: .3, maxSlope: 40});
  const discs = new Map();
  let mesh, disposed = false;
  function active() { if (disposed) throw Error('寻路已释放'); }
  function remove(key) {
    active();
    if (!discs.delete(key)) return false;
    mesh?.take(key);
    return true;
  }
  function put(key, p) {
    active();
    if (!point(p) || !Number.isFinite(p.r) || p.r < 0) throw Error('障碍需提供 {x,y,r}，半径不能为负');
    if (!discs.has(key) && discs.size >= NAV.obstacles) throw Error('超出导航障碍数量上限');
    remove(key);
    discs.set(key, {x: p.x, y: p.y, r: p.r});
    mesh?.put(key, {at: at(p), r: p.r / unit});
  }
  if (!Array.isArray(obstacles) && !(obstacles instanceof Map)) throw Error('障碍需为数组或 Map');
  for (const [key, p] of obstacles.entries()) put(key, p);

  const inside = p => point(p) && p.x >= x0 + radius && p.y >= y0 + radius &&
    p.x <= x1 - radius && p.y <= y1 - radius;
  // Tiles are approximate. Validate the actual segment, including both ends,
  // against the original geometry before giving it to a caller.
  function clear(a, b) {
    active();
    if (!inside(a) || !inside(b)) return false;
    const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
    for (const p of discs.values()) {
      const x = p.x - a.x, y = p.y - a.y;
      const t = len2 ? Math.max(0, Math.min(1, (x * dx + y * dy) / len2)) : 0;
      if ((x - t * dx) ** 2 + (y - t * dy) ** 2 < (p.r + radius) ** 2) return false;
    }
    return true;
  }
  function trace(from, goal) {
    if (!mesh) {
      // Keep sub-cell detail around discs. Longer chords in a coarse
      // contour can cross the very margin the original geometry requires.
      mesh = createNav(trianglesOf(level), level, {...size, maxSimplificationError: .75});
      for (const [k, p] of discs) mesh.put(k, {at: at(p), r: p.r / unit});
    }
    return mesh.path(at(from), at(goal));
  }
  function safe(from, nodes) {
    return nodes.every((p, i) => clear(i ? nodes[i - 1] : from, p));
  }
  // Excludes the start, includes the exact destination. Never return a
  // partial path or silently substitute a point near an unreachable goal.
  function path(from, to) {
    if (!clear(from, from) || !clear(to, to)) return null;
    if (from.x === to.x && from.y === to.y) return [];
    const goal = {x: to.x, y: to.y};
    if (clear(from, goal)) return [goal];
    const route = trace(from, goal);
    if (!route?.points.length) return null;
    const nodes = route.points.slice(1, -1).map(xy).concat(goal);
    if (route.reached && safe(from, nodes)) return nodes;
    // The mesh can snap either end. Keep its extra corners only if both
    // connectors pass the same continuous check, including the exact goal.
    const joined = route.points.map(xy).concat(goal).filter((p, i, points) => {
      const previous = i ? points[i - 1] : from;
      return p.x !== previous.x || p.y !== previous.y;
    });
    return safe(from, joined) ? joined : null;
  }
  // The centre can be occupied. Stop within the caller's range, without
  // removing the target or silently accepting an out-of-range partial path.
  function pathWithin(from, center, range) {
    active();
    if (!Number.isFinite(range) || range < 0) throw Error('范围须是非负有限数');
    if (range === 0) return path(from, center);
    if (!point(center) || !clear(from, from)) return null;
    const dx = from.x - center.x, dy = from.y - center.y, d = Math.hypot(dx, dy);
    if (d <= range) return [];
    if (!Number.isFinite(d) || d - range > Math.hypot(w, h)) return null;
    const within = p => Math.hypot(p.x - center.x, p.y - center.y) <= range;
    // Leave one cell of slack where possible. Also allow a narrow rim or
    // exact contact. Never assume the point facing the start is accessible.
    const aim = (x, y) => {
      const p = {x: center.x + x, y: center.y + y};
      return within(p) ? path(from, p) : null;
    };
    const inset = Math.max(0, range - NAV.cs * unit);
    const direct = aim(dx / d * inset, dy / d * inset);
    if (direct) return direct;
    const nodes = trace(from, center)?.points.slice(1).map(xy);
    if (nodes?.length && within(nodes.at(-1)) && safe(from, nodes)) return nodes;
    // Allow for rounding on the rim. A blocked front may still be
    // approachable from the sides or back. Try exact contact last.
    const r = range * (1 - Math.sqrt(Number.EPSILON));
    const x = dx / d * r, y = dy / d * r;
    return aim(x, y) || aim(-y, x) || aim(y, -x) || aim(-x, -y) ||
      aim(dx / d * range, dy / d * range);
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    mesh?.dispose();
    discs.clear();
  }
  return {path, pathWithin, clear, put, remove, dispose};
}
