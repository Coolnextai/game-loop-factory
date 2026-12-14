// Rule improver: adaptive coordinate search over unlocked params. Needs no
// model and no key, so the whole loop runs offline. It sees only the public
// report (via the loop) and its own accept/reject history.
//   * accepted  -> keep the same param and direction, double the step (max 4x);
//   * rejected but the loss went down (not yet significant) -> push further in
//                  the same direction with a doubled step (max 8x): a single
//                  small step often cannot clear the judge's significance bar;
//   * rejected  -> try the other direction; both failed -> halve the step and
//                  move on; at 1x in both directions -> park the param until
//                  something else is accepted.

export function createRuleImprover({ schema, locks }) {
  const locked = new Set(locks.params || []);
  const keys = Object.keys(schema.params).filter((k) => !locked.has(k));
  const st = Object.fromEntries(keys.map((k) => [k, { dir: 1, mult: 2, triedOther: false, parked: false }]));
  let cursor = 0;
  let last = null; // { key, dir }

  function nextKey() {
    for (let i = 0; i < keys.length; i++) {
      const k = keys[(cursor + i) % keys.length];
      if (!st[k].parked) { cursor = (cursor + i) % keys.length; return k; }
    }
    return null;
  }

  function advanceCursor() { cursor = (cursor + 1) % keys.length; }

  return {
    name: 'rule',
    feedback({ accepted, lossBefore, lossAfter }) {
      if (!last) return;
      const s = st[last.key];
      const promising = typeof lossAfter === 'number' && typeof lossBefore === 'number' && lossAfter < lossBefore - 1e-9;
      if (accepted) {
        s.mult = Math.min(4, s.mult * 2);
        s.triedOther = false;
        for (const k of keys) st[k].parked = false; // landscape moved; retry parked params
      } else if (promising && s.mult < 8) {
        s.mult *= 2;
      } else if (!s.triedOther) {
        s.dir = -s.dir;
        s.triedOther = true;
      } else {
        s.triedOther = false;
        s.dir = -s.dir;
        if (s.mult === 1) s.parked = true;
        s.mult = Math.max(1, Math.floor(s.mult / 2));
        advanceCursor();
      }
      last = null;
    },
    async propose({ params }) {
      for (let attempts = 0; attempts < keys.length * 6; attempts++) {
        const key = nextKey();
        if (!key) return null; // every param parked: converged
        const spec = schema.params[key];
        const s = st[key];
        const target = Math.max(spec.min, Math.min(spec.max, params[key] + s.dir * spec.step * s.mult));
        if (target === params[key]) {
          // at a bound in this direction: count as a failed try without evaluating
          last = { key, dir: s.dir };
          this.feedback({ accepted: false });
          continue;
        }
        last = { key, dir: s.dir };
        return {
          changes: { [key]: target },
          rationale: `coordinate search: ${key} ${s.dir > 0 ? '+' : '-'}${spec.step * s.mult}`,
          predictions: [],
          worker: 'rule',
          usage: null,
        };
      }
      return null;
    },
  };
}
