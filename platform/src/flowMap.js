// Where the canvas's nodes sit and how the wires between them run (from Playfold 6.0's flowMap, playfold/src/
// pipeline/flowMap.ts, a folder since deleted; in git history): the same 1362 × 628 board, our own nodes. The flow is ours (docs/24): a wish, the
// design skeleton it hangs on, the gameplay modules and the data, the checks and the solver's proof, the
// whitebox to play, and you playing it; what you say then goes back to the modules and the data (the dashed wire).

export const initial = {
  wish: { x: 0, y: 0, w: 243, h: 150 },
  skeleton: { x: 0, y: 184, w: 243, h: 175 },
  play: { x: 281, y: 0, w: 296, h: 359 },
  data: { x: 0, y: 402, w: 577, h: 226 },
  build: { x: 618, y: 0, w: 410, h: 359 },
  trial: { x: 1070, y: 0, w: 292, h: 359 },
  checks: { x: 618, y: 402, w: 744, h: 226 },
};
// the order on a phone, one under another
export const cards = ['wish', 'skeleton', 'play', 'data', 'checks', 'build', 'trial'];
export const initialSize = { w: 1362, h: 628 };

// [from, to, from's side, to's side, where along from's side, where along to's]
const links = [
  ['wish', 'skeleton', 'b', 't', 0.5, 0.5],
  ['skeleton', 'play', 'r', 'l', 0.5, 0.62],
  ['skeleton', 'data', 'b', 't', 0.5, 0.21],
  ['play', 'build', 'r', 'l', 0.45, 0.45],
  ['data', 'checks', 'r', 'l', 0.5, 0.5],
  ['checks', 'build', 't', 'b', 0.3, 0.3],
  ['build', 'trial', 'r', 'l', 0.5, 0.5],
  ['trial', 'play', 'b', 'b', 0.5, 0.55, 'back'],
];

const point = (r, side, where) => {
  if (side === 'b' || side === 't') return { x: r.x + r.w * where, y: r.y + (side === 'b' ? r.h : 0) };
  return { x: r.x + (side === 'r' ? r.w : 0), y: r.y + r.h * where };
};
const pair = (p) => `${p.x} ${p.y}`;

function link(rects, [from, to, first, last, f, t, back]) {
  const start = point(rects[from], first, f);
  const end = point(rects[to], last, t);
  const h = Math.max(16, Math.abs(end.x - start.x) * 0.53);
  const k = back ? 22 : Math.max(15, Math.abs(end.y - start.y) * 0.56);
  const handle = (p, side) => ({ x: p.x + (side === 'l' ? -h : side === 'r' ? h : 0), y: p.y + (side === 't' ? -k : side === 'b' ? k : 0) });
  const d = back
    ? `M ${pair(start)} C ${pair({ x: start.x, y: start.y + k })} ${pair({ x: end.x, y: end.y + k })} ${pair(end)}`
    : `M ${pair(start)} C ${pair(handle(start, first))} ${pair(handle(end, last))} ${pair(end)}`;
  const arrow = back ? `M ${end.x - 5} ${end.y + 12} l5 -6 5 6` : undefined;
  return { from, to, start, end, d, arrow };
}

export const broadWires = (rects) => links.map((l) => link(rects, l));

/** On a phone the nodes stand one under another: a line down the left edge joins each to the next. */
export function narrowWires(rects) {
  const out = [];
  for (let i = 0; i + 1 < cards.length; i++) {
    const a = rects[cards[i]]; const b = rects[cards[i + 1]];
    const start = { x: 7, y: a.y + a.h - 18 }; const end = { x: 7, y: b.y + 18 };
    out.push({ from: cards[i], to: cards[i + 1], start, end, d: `M ${pair(start)} L ${pair(end)}` });
  }
  return out;
}
