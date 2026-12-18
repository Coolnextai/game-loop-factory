// A target has one projected anchor. Its name, frame and fill travel together.
// Candidate positions are in CSS pixels, including at non-integer DPR.
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
export function overlaps(a, b, gap = 0) {
  return a.left < b.right + gap && a.right + gap > b.left && a.top < b.bottom + gap && a.bottom + gap > b.top;
}
export function placeTag(point, width, height, bounds, reserved) {
  if (point.z < -1 || point.z > 1 || point.x < 0 || point.x > bounds.w || point.y < -height || point.y > bounds.h) return null;
  const maxX = bounds.w - 8 - width, maxY = bounds.h - 8 - height;
  if (maxX < 8 || maxY < 8) return null;
  const x = clamp(point.x - width / 2, 8, maxX);
  const y = clamp(point.y - height - 4, 8, maxY);
  const candidates = [[x, y], [x, y - height - 12], [x, y + height + 12],
    [point.x + 15, y], [point.x - width - 15, y]];
  for (const r of reserved) candidates.push([x, r.bottom + 7], [x, r.top - 7 - height], [r.left - 7 - width, y], [r.right + 7, y]);
  const fits = candidates.map(([left, top]) => ({ left, top, right: left + width, bottom: top + height }))
    .filter((a) => a.left >= 8 && a.top >= 8 && a.right <= bounds.w - 8 && a.bottom <= bounds.h - 8
      && !reserved.some((b) => overlaps(a, b, 5)));
  const distance = (a) => Math.hypot(a.left - x, (a.top - y) * 1.2);
  const winner = fits.sort((a, b) => distance(a) - distance(b))[0];
  // Never teleport a label across the screen just to make it fit.
  return winner && distance(winner) < 145 ? winner : null;
}

// Counterexample only. view.js at 5a6b095 drew the back at the head, but
// moved the fill's origin 0.45 m along WORLD X, then faced both to the camera.
// These are exactly the two sprites' edges, before clipping by the viewport.
export function oldBar(project, actor, ratio) {
  const back = project(actor);
  const fill = project({ ...actor, x: actor.x - .45 });
  function rect(center, w, h, left) {
    const width = center.px * w, height = center.px * h;
    return { left: center.x - (left ? 0 : width / 2), top: center.y - height / 2, width, height };
  }
  return { back: rect(back, .94, .13, false), fill: rect(fill, Math.max(.001, .9 * ratio), .09, true) };
}
