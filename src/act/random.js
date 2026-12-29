// Keep the original 32-bit scenery sequence. Each caller owns its stream.
// Optional bounds scale the same draw without advancing another stream.
export function seededRange(seed) {
  let state = seed >>> 0;
  return (from = 0, to = 1) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return from + (to - from) * (state / 4294967296);
  };
}
