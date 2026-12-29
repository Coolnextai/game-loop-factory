// Even-odd fill in one coordinate space. A ray to +x counts each crossing
// once, including the lower y endpoint and excluding the upper one.
// A closing point is optional. No DOM, drawing or physics state required.
const px = p => Array.isArray(p) ? p[0] : p?.x;
const py = p => Array.isArray(p) ? p[1] : p?.y;

export function pointInPolygon(vertices, point, y) {
  if (!Array.isArray(vertices) || vertices.length < 3) return false;
  const x = typeof point === 'number' ? point : px(point);
  if (typeof point !== 'number') y = py(point);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;

  let ax = px(vertices.at(-1)), ay = py(vertices.at(-1)), inside = false;
  for (const vertex of vertices) {
    const bx = px(vertex), by = py(vertex);
    if (!Number.isFinite(bx) || !Number.isFinite(by)) return false;
    if ((ay > y) !== (by > y) && x < bx + (ax - bx) * (y - by) / (ay - by)) {
      inside = !inside;
    }
    ax = bx;
    ay = by;
  }
  return inside;
}
