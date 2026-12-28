// A planned map read as ground to live on: which way the raids come, where there is room for a row of houses, a hunting
// ground, a hill. The kits ask this for a place; nothing here knows a game or a name. The same plan gives the same
// ground every time (seeded), and what is found is taken, so two kits never stand in one spot.
import { distance, point, segmentGap } from '../region-graph.js';

const YARD = 17; // the camp's own ground: the walls' frame, to its corners
const PROPS = new Set(['tree', 'rock', 'house', 'lantern', 'chest', 'post', 'crates', 'barrels', 'cyl', 'fire']);
const round = (n) => +n.toFixed(2);
const bend = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
export const polar = ([x, z], a, r) => [round(x + Math.sin(a) * r), round(z + Math.cos(a) * r)];
export const heading = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]);

export function siteOf(s, layout, seed = 1) {
  const { start, zones, edges, raids } = layout, home = start.at;
  const field = s.pieces.find((p) => p.kind === 'terrain'), mouths = new Set(raids.map((l) => l[0]));
  const places = zones.filter((z) => z !== start && !mouths.has(z));
  const marches = raids.flatMap((l) => l.slice(1).map((z, i) => [l[i].at, z.at]));
  const ways = edges.map((e) => [e.a.at, e.b.at]), links = [], hills = [], grounds = [];
  const taken = zones.map((z) => ({ at: z.at, r: z === start ? YARD : mouths.has(z) ? 13 : z.radius }));
  taken.push(...s.pieces.filter((p) => p.kind === 'water').map((p) => ({ at: [p.at[0], p.at[2]], r: Math.max(p.size[0], p.size[2]) / 2 })));
  let key = Math.imul(seed, 2654435761) | 0;
  const rnd = () => ((key = (Math.imul(key, 1664525) + 1013904223) >>> 0) / 4294967296);
  const within = (p, edge) => [0, 1].every((i) => Math.abs(p[i] - field.at[i * 2]) < field.size[i] / 2 - edge);
  const off = (p, lines) => Math.min(Infinity, ...lines.map(([a, b]) => segmentGap(p, a, b)));

  /** Free ground of radius r. from, rings: how far out from where · best(p): the one to take · road: clear of every way by */
  function spot(r, { from = home, rings, best = () => 0, road = 2.5, edge = 14, hold = true } = {}) {
    let win = null, top = -Infinity;
    for (const d of rings) for (let i = 0; i < 40; i++) {
      const p = polar(from, i * Math.PI / 20, d);
      if (!within(p, edge) || taken.some((t) => distance(p, t.at) < t.r + r + 1) || off(p, [...ways, ...links]) < r + road) continue;
      const k = best(p) - d * 1e-3;
      if (k > top) { top = k; win = p; }
    }
    if (win && hold) taken.push({ at: win, r });
    return win;
  }
  /** As far as can be from every one of these: the map fills up evenly, in no direction twice. */
  const apart = (list) => (p) => Math.min(60, ...list.map((q) => distance(p, q)));
  /** A clearing of its own height, reached by a path from the nearest `n` places that does not cut through the camp. */
  function clearing(at, r, h, n = 1, w = 4.4) {
    grounds.push({ type: 'plateau', at, h, r: r + 2, edge: 4.5, wobble: 0.14 }, { type: 'flat', at, h, r: r * 0.6, edge: 2 });
    clear(at, r);
    zones.filter((z) => z !== start && segmentGap(home, z.at, at) > YARD)
      .sort((a, b) => distance(a.at, at) - distance(b.at, at)).slice(0, n)
      .forEach((z) => { links.push([z.at, at]); s.pieces = s.pieces.filter((p) => !PROPS.has(p.kind) || p.site || segmentGap([p.at[0], p.at[2]], z.at, at) > 3.2); grounds.push({ type: 'road', from: z.at, to: at, w, edge: 3.4 }); });
  }
  function clear(at, r) {
    s.pieces = s.pieces.filter((p) => !PROPS.has(p.kind) || p.site || distance([p.at[0], p.at[2]], at) > r);
  }
  /** Four houses facing one another over a lane, on the side no raid comes from: the lane leads away from home, or runs
   *  across the way there where another path is close behind. */
  const ROWS = [
    { plots: [[17, -3.1, 1], [23.2, -3.1, 1], [20, 3.1, 3], [26.2, 3.1, 3]], mid: [21.6, 0], road: [33, 0], size: [11.5, 18] },
    { plots: [[16, -4.1, 0], [16, 4.1, 0], [22.2, -4.1, 2], [22.2, 4.1, 2]], mid: [19.1, 0], road: [19.1, 15], size: [17, 11.5], through: true },
    { plots: [[16, -4.1, 0], [16, 4.1, 0], [22.2, -4.1, 2], [22.2, 4.1, 2]], mid: [19.1, 0], road: [19.1, -15], size: [17, 11.5], through: true },
  ];
  function row(plot) {
    let win = null, top = -Infinity;
    const reach = Math.hypot(plot[0], plot[2]) / 2;
    const out = ways.filter((w) => w.some((p) => distance(p, home) < 1)).map(([p, q]) => heading(home, distance(p, home) < 1 ? q : p));
    for (const [n, kind] of ROWS.entries()) for (let more = 0; more <= 14; more += 2) for (let i = 0; i < 32; i++) {
      const a = i * Math.PI / 16, [dx, dz] = [Math.sin(a), Math.cos(a)], side = [dz, -dx];
      const put = ([u, v]) => [round(home[0] + dx * (u + more) + side[0] * v), round(home[1] + dz * (u + more) + side[1] * v)];
      const at = kind.plots.map(put), road = put(kind.road);
      if (at.some((p) => !within(p, 16) || Math.max(Math.abs(p[0] - home[0]), Math.abs(p[1] - home[1])) < 15.5 || off(p, ways) < reach + 1.4 || off(p, marches) < 8
        || taken.some((t) => t.at !== home && distance(p, t.at) < t.r * 0.8 + reach)) || off(road, marches) < 5) continue;
      // Its lane is one of the ways out of the camp: not squeezed in beside another.
      const lane = Math.min(1, ...out.map((b) => bend(a, b)));
      const k = Math.min(14, ...at.map((p) => off(p, marches))) + lane * 25 - more * 0.5 - n * 0.1;
      if (k <= top) continue;
      top = k;
      win = { road, centre: put(kind.mid), turn: put([kind.mid[0], 0]), kind, angle: a,
        plots: at.map((p, j) => { const yaw = a + kind.plots[j][2] * Math.PI / 2; return { id: 'homestead-' + j, at: p, yaw: round(Math.atan2(Math.sin(yaw), Math.cos(yaw))) }; }) };
    }
    if (!win) return null;
    const lane = win.kind.through ? [[home, win.turn], [win.turn, win.road]] : [[home, win.road]];
    grounds.push({ type: 'flat', at: win.centre, size: win.kind.size, h: start.h, edge: 4.5, yaw: win.angle * 180 / Math.PI },
      ...lane.map(([from, to]) => ({ type: 'road', from, to, w: 3, edge: 2 })));
    links.push(...lane);
    clear(win.centre, 10.5);
    taken.push({ at: win.centre, r: 10.5 }, { at: win.road, r: 3 });
    return win;
  }
  /** One place to the next all the way round, so that a day outside is a round trip and not there and back. Never through
   *  the camp, a third place or the water. */
  function ring() {
    const list = zones.filter((z) => z !== start).sort((a, b) => heading(home, a.at) - heading(home, b.at));
    for (const [i, a] of list.entries()) {
      const b = list[(i + 1) % list.length], d = distance(a.at, b.at);
      if (a === b || d > 66 || segmentGap(home, a.at, b.at) < 24 || edges.some((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a))) continue;
      if (Math.abs(a.h - b.h) > d * 0.3 || taken.some((t) => ![home, a.at, b.at].includes(t.at) && segmentGap(t.at, a.at, b.at) < t.r * 0.7 + 3)) continue;
      links.push([a.at, b.at]);
      s.pieces = s.pieces.filter((p) => !PROPS.has(p.kind) || segmentGap([p.at[0], p.at[2]], a.at, b.at) > 3.6);
      grounds.push({ type: 'road', from: a.at, to: b.at, w: 4.8, edge: 3.4 });
    }
  }
  /** The camp's yard: level and empty, and hills rather than walls between the roads. */
  function yard() {
    clear(home, YARD);
    // A cabin here would stand in the way of the walls, and one at the mouth of a road in the way of the raid.
    s.pieces = s.pieces.filter((p) => p.kind !== 'house' || [start, ...mouths].every((z) => distance([p.at[0], p.at[2]], z.at) > z.radius + 8));
    grounds.push({ type: 'flat', at: home, size: [27, 27], h: start.h, edge: 4 });
    Object.assign(field, { repose: 36, asMade: [...home, YARD] });
    s.move = { ...s.move, maxSlope: 58, hillPace: 0.55 };
  }
  /** What is ahead reads as one place at a time: a wooded hill wherever nothing is, and along the rim. */
  function fill() {
    const all = [...ways, ...links];
    const tree = (x, z, i) => s.pieces.push({ kind: i ? 'tree' : 'rock', id: 'wood-' + s.pieces.length, at: [round(x), 0, round(z)], ground: true, ...(i ? { h: round(3.4 + rnd() * 4) } : { yaw: Math.round(rnd() * 360) }) });
    const stand = (at, r, n) => {
      for (let i = 0; i < n; i++) {
        const [x, z] = polar(at, rnd() * Math.PI * 2, 1 + Math.sqrt(rnd()) * r);
        if (within([x, z], 3) && off([x, z], all) > 3.9 && !taken.some((t) => distance([x, z], t.at) < t.r * 0.9)
          && !s.pieces.some((p) => PROPS.has(p.kind) && Math.abs(p.at[0] - x) < 2.4 && Math.abs(p.at[2] - z) < 2.4)) tree(x, z, rnd() < 0.82);
      }
    };
    const raise = (at, r) => { hills.push({ type: 'plateau', at, r: round(r), h: round(r * (0.75 + rnd() * 0.35)), edge: 5.5, wobble: 0.14 }); stand(at, r + 3, 4 + Math.round(r)); };
    const water = s.pieces.filter((p) => p.kind === 'water');
    if (layout.sea) return lay(); // between islands there is sea: what they wear is on them already
    s.pieces = s.pieces.filter((p) => !PROPS.has(p.kind) || !water.some((w) => [0, 2].every((i) => Math.abs(p.at[i] - w.at[i]) < w.size[i] / 2)));
    // One in every gap between two ways out of the camp: the next road is not seen until it is come to.
    const out = all.filter((w) => w.some((p) => distance(p, home) < 1)).map(([p, q]) => heading(home, distance(p, home) < 1 ? q : p)).sort((a, b) => a - b);
    for (const [i, a] of out.entries()) {
      const b = out[(i + 1) % out.length] + (i + 1 === out.length ? Math.PI * 2 : 0);
      for (const share of b - a > 1.7 ? [0.3, 0.7] : [0.5]) {
        let best = null, room = 0;
        for (let d = 22; d < 52; d += 2) {
          const at = polar(home, a + (b - a) * share, d), k = Math.min(7.5, off(at, all) - 3.4, ...taken.map((t) => distance(at, t.at) - t.r - 1), ...hills.map((q) => distance(at, q.at) - q.r - 1));
          if (within(at, 8) && k > room + 0.2) { room = k; best = at; }
        }
        if (best && room >= 3) raise(best, room);
      }
    }
    // Big ones first, then small ones in what gaps are left: no steeper than can be walked over (repose).
    for (const [tries, big, small, gap] of [[220, 8.5, 5.5, 4], [420, 5.4, 3.6, 2.6]]) for (let i = 0; i < tries && hills.length < 44; i++) {
      const at = [0, 1].map((k) => round(field.at[k * 2] + (rnd() - 0.5) * (field.size[k] - 14))), r = small + rnd() * (big - small);
      if (off(at, all) < r + gap || taken.some((t) => distance(at, t.at) < t.r + r + 2) || hills.some((q) => distance(at, q.at) < r + q.r + 1)) continue;
      raise(at, r);
    }
    for (const axis of [0, 1]) for (const sign of [-1, 1]) for (let t = -0.46; t < 0.5; t += 0.09) {
      const at = [0, 0]; at[axis] = field.at[axis * 2] + field.size[axis] * t; at[1 - axis] = field.at[(1 - axis) * 2] + sign * (field.size[1 - axis] / 2 - 7);
      stand(at, 6, 4);
    }
    lay();
  }
  /** The hills under everything, then what the kits have levelled, then their roads, and the plan's own roads on top. */
  function lay() {
    const f = field.features, first = Math.max(0, f.findIndex((q) => q.type === 'road'));
    const road = (q) => q.type === 'road';
    field.features = [...hills, ...f.slice(0, first), ...grounds.filter((q) => !road(q)), ...grounds.filter(road), ...f.slice(first)];
  }
  return { home, start, places, mouths, marches, ways, field, taken, spot, clearing, clear, row, ring, yard, fill, apart, off, within, rnd,
    lanes: s.line?.lanes || [], mouthOf: (i) => raids[i]?.[0] };
}
export { distance, point };
