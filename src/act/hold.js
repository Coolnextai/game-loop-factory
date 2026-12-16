// Can a defence hold (plan SB.5, merged from SB.4; docs/28 §4.3): a night played for real, headless — the things put
// where a plan says, when it says (later if the gold is not there yet), the foes coming as the waves say, the hero
// standing off or fighting by the kept thing — and the answer: held, or lost, and in which wave. The solver
// (unlock.js) says a game can be gone through if each wave is held; this says whether a defence does hold it.
// Any game with a line to hold and waves (mods/line.js, mods/waves.js), not one game's: the kept thing, the places to
// put things and the waves are read from the level.
//
//   proveHold(R, spec, { phase?, at?, meta?, plan: [{ t?, what, at?: [x, y, z] | post?: id }], fight?, secs? })
//     -> { held, lost, wave, of, guard, put, t, said, meta }
//   meta: what the run starts with (a later round: world.js nextRun); the answer's meta is what it ended with
//   plan: what to put; at: open ground (the line must be free) or post: a post's id; t: not before (s)
//   fight: the hero fights what comes close to the kept thing (else he stands where he is and only things put hold it)
import { makeScene, run } from './sim.js';

export const HOLD = { near: 9, reach: 1.8, home: 1.5, step: 1, secs: 600 };

/** A player that puts things down by a plan and, if fight, stands by the kept thing and fights what comes close. */
export function defender(sc, plan = [], { fight = false } = {}) {
  const L = sc.mods.find((m) => m.id === 'line');
  const g = sc.level.line?.guard?.at || [0, 0];
  const todo = plan.map((p) => ({ ...p })); let i = 0;
  return (t) => {
    while (i < todo.length && (todo[i].t || 0) <= t) {
      const p = todo[i];
      const ok = p.post ? L.build(p.post, p.what) : L.buildAt(p.at, p.what);
      if (!ok) { if (/还差/.test(L.events.at(-1)?.text || '')) break; p.skipped = L.events.at(-1)?.text || '摆不下'; } // short of gold: later; else said, skipped
      i++;
    }
    if (!fight) return {};
    const H = sc.ch.feet;
    const near = sc.cb.foes.filter((f) => !f.dormant && f.hp > 0).map((f) => [f, Math.hypot(f.ch.feet[0] - H[0], f.ch.feet[2] - H[2])]).sort((a, b) => a[1] - b[1])[0];
    if (near && near[1] < HOLD.near) {
      const f = near[0]; const d = [f.ch.feet[0] - H[0], f.ch.feet[2] - H[2]]; const l = Math.hypot(...d) || 1;
      return { move: near[1] > HOLD.reach ? [d[0] / l, d[1] / l] : [0, 0], attack: Math.floor(t * 4) % 2 === 0, camYaw: Math.atan2(d[0], d[1]) };
    }
    // back by the kept thing, where the ways in end (the mean of the lanes' last points; else the kept thing)
    const ends = (sc.level.line?.lanes || []).map((l) => l.path?.at(-1)).filter(Boolean);
    const stand = ends.length ? [0, 1].map((k) => ends.reduce((n, e) => n + e[k], 0) / ends.length) : g;
    const home = [stand[0] - H[0], stand[1] - H[2]]; const hl = Math.hypot(...home);
    return { move: hl > HOLD.home ? [home[0] / hl, home[1] / hl] : [0, 0] };
  };
}

/** A night played headless with a defence: held, or lost and in which wave (see the top). */
export function proveHold(R, spec, { phase, at, meta, plan = [], fight = false, secs = HOLD.secs } = {}) {
  const sc = makeScene(R, spec, { combat: true, ...(phase ? { phase } : {}), ...(at ? { at } : {}), ...(meta ? { meta } : {}) });
  const L = sc.mods.find((m) => m.id === 'line'); const W = sc.mods.find((m) => m.id === 'waves');
  if (!L || !W) throw new Error('要有守的东西（line）和波次（waves）才能证明守不守得住');
  const input = defender(sc, plan, { fight });
  const said = [];
  let t = 0; let lost = false;
  for (; t < secs; t += HOLD.step) {
    const tr = run(sc, HOLD.step, (s) => input(t + s));
    for (const s of tr) for (const e of s.mods || []) if (e.text && (e.type === 'held' || e.type === 'wave' || e.type === 'waves-start' || e.type === 'boss-come')) said.push(e.text);
    if (L.readout().lost || L.next?.()) { lost = true; break; }
    if (W.readout().held) break;
  }
  const r = W.readout();
  return { held: !!r.held, lost, wave: r.wave, of: r.of, guard: L.readout().guard.hp, put: L.readout().put.length, t, said, meta: sc.world.meta() };
}
