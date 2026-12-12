// Plays a dungeon's plan (dungeon.js) in the headless scene (sim.js), with the
// same inputs a player gives: walking, pushing, striking, jumping, climbing, talking.
// It is the physical proof of what the solver worked out on paper: the
// openings are wide enough, the ledges climbable, the gaps jumpable, the
// crates pushable onto their plates and up against their ledges.
//
// Routes inside a room go through fixed points: the room's middle, and for
// each opening a point 2 m in front of it (P) and one beside that (Q), kept
// clear by the builder.
import { run, DT } from './sim.js';

const hyp = (x, z) => Math.hypot(x, z);

export function playPlan(sc, geo, plan, { log = () => {} } = {}) {
  const off = geo.at;
  const W = (p) => [p[0] + off[0], p[1] + off[1], p[2] + off[2]];
  const ch = sc.ch; const mx = sc.mx;
  let t = 0;
  const step = (input, secs = DT) => { const tr = run(sc, secs, () => input); t += secs; return tr; };

  /** Heads straight for (x, z) until within tol; false if it does not get there in max s. */
  function walkTo(p, { tol = 0.25, max = 12, sprint = false } = {}) {
    for (let s = 0; s < max; s += DT) {
      const dx = p[0] - ch.feet[0]; const dz = p[2] - ch.feet[2]; const l = hyp(dx, dz);
      if (l < tol) return true;
      const k = sprint ? 1 : Math.min(1, l / 0.6);
      step({ move: [dx / l * k, dz / l * k], sprint });
    }
    return false;
  }
  function face(dir) {
    const yaw = Math.atan2(dir[0], dir[2]);
    for (let s = 0; s < 1.5; s += DT) {
      if (Math.abs(Math.atan2(Math.sin(ch.yaw - yaw), Math.cos(ch.yaw - yaw))) < 0.05) break;
      step({ move: [dir[0] * 0.2, dir[2] * 0.2] });
    }
    step({}, 0.25);
  }
  /** Until the feet are on the ground again (after a drop, a jump), then a moment more. */
  const land = (max = 3) => { for (let s = 0; s < max && ch.mode !== 'ground'; s += DT) step({}); step({}, 0.2); };
  const strike = () => { step({ attack: true }, 0.08); step({}, 0.85); };
  const room = (id) => geo.rooms[id];
  const mid = (id) => W(room(id).c);
  const link = (i) => geo.links.find((g) => g.i === i);
  const O = (g, id) => W([g.O[0], room(id).floor, g.O[2]]);
  const P = (g, id, d = 2) => { const o = O(g, id); const n = g.n[id]; return [o[0] + n[0] * d, o[1], o[2] + n[2] * d]; };
  const Q = (g, id) => { const p = P(g, id); return [p[0] - g.t[0] * 2.8, p[1], p[2] - g.t[2] * 2.8]; };
  const depth = (g, id) => { const o = O(g, id); const n = g.n[id]; return (ch.feet[0] - o[0]) * n[0] + (ch.feet[2] - o[2]) * n[2]; };
  const inRoom = (id) => {
    const b = room(id).b; const f = ch.feet;
    return f[0] > b.x0 + off[0] && f[0] < b.x1 + off[0] && f[2] > b.z0 + off[2] && f[2] < b.z1 + off[2] && Math.abs(f[1] - (room(id).floor + off[1])) < 0.4;
  };
  const pitSide = (g, id) => (g.via === 'gap' || (g.via === 'hook' && !(g.h > 0.01))) && g.a === id;

  /** Into the opening's lane from this room's middle. */
  function toLane(g, id) {
    if (pitSide(g, id)) return walkTo(mid(id));
    return walkTo(Q(g, id)) && walkTo(P(g, id));
  }
  /** From the lane on this side back to the room's middle. */
  function fromLane(g, id) {
    if (pitSide(g, id)) return walkTo(mid(id));
    return walkTo(Q(g, id)) && walkTo(mid(id));
  }

  function go(s) {
    const g = link(s.link); const from = s.from; const to = s.to;
    const n = g.n[from]; const toward = [-n[0], 0, -n[2]];
    if (!toLane(g, from)) return false;
    if (g.via === 'gap') {
      const w = g.width;
      if (pitSide(g, from)) {
        // a run-up from behind the pit, a jump at its edge
        const R = P(g, from, w + 3.2);
        if (!walkTo(R)) return false;
        face(toward);
        for (let s2 = 0; s2 < 4 && depth(g, from) > -0.5; s2 += DT) step({ move: [toward[0], toward[2]], sprint: true, jump: depth(g, from) < w + 0.3 && depth(g, from) > w - 0.1 });
      } else {
        face(toward);
        for (let s2 = 0; s2 < 4 && depth(g, from) > -(w + 0.8); s2 += DT) step({ move: [toward[0], toward[2]], sprint: true, jump: depth(g, from) < 0.3 && depth(g, from) > -0.1 });
      }
      step({}, 0.6);
      return inRoom(to) && fromLane(g, to);
    }
    const up = g.h > 0.01 && to === g.high;
    if (g.via === 'hook' && (up || !(g.h > 0.01))) {
      // from in front of the pit (or the wall), looking across: a tap of the hook at the far edge's face
      const from0 = pitSide(g, from) ? P(g, from, g.width + 1.5) : P(g, from, 2.5);
      if (!walkTo(from0)) return false;
      face(toward);
      const aimAt = g.aim[from];
      step({ hook: true, aimAt }, 0.05); step({ aimAt }, 0.2);
      for (let s2 = 0; s2 < 4 && (ch.mode === 'pull' || ch.mode === 'air'); s2 += DT) step({});
      step({}, 0.3);
      return inRoom(to) && fromLane(g, to);
    }
    if (up && g.via === 'ledge') {
      face(toward);
      for (let s2 = 0; s2 < 3 && !inRoom(to); s2 += DT) step({ move: [toward[0], toward[2]], jump: depth(g, from) < 0.9 && ch.mode === 'ground' });
      step({}, 0.3);
      return inRoom(to) && fromLane(g, to);
    }
    if (up && g.via === 'crateLedge') {
      // onto the crate against the face, then up the face
      face(toward);
      const crateTop = room(from).floor + off[1] + 1.15;
      for (let s2 = 0; s2 < 5 && !inRoom(to); s2 += DT) {
        const onCrate = ch.feet[1] > crateTop && ch.mode === 'ground';
        step({ move: [toward[0], toward[2]], jump: (depth(g, from) < 1.85 && ch.mode === 'ground' && ch.feet[1] < crateTop) || onCrate });
      }
      step({}, 0.3);
      return inRoom(to) && fromLane(g, to);
    }
    // through the opening: walking, or walking off the edge down to the lower floor (the point
    // past the opening can be passed in the air, so it lands first)
    if (!walkTo(P(g, to), { max: 10 })) return false;
    land();
    return inRoom(to) && fromLane(g, to);
  }

  const acts = {
    go,
    take(s) { const it = geo.items[s.id]; return walkTo(W(it.at)) && (step({}, 0.1), mx.keys.has(s.id)) && walkTo(mid(s.room)); },
    // up to the person (from the room's middle side), then talk a line a press until it has handed it over
    talk(s) {
      const p = W(geo.items[s.id].at); const c = mid(s.room);
      const d = [c[0] - p[0], 0, c[2] - p[2]]; const l = hyp(d[0], d[2]) || 1;
      if (!walkTo([p[0] + d[0] / l * 1.4, p[1], p[2] + d[2] / l * 1.4], { tol: 0.2 })) return false;
      for (let k = 0; k < 12 && !mx.keys.has(s.id); k++) { step({ talk: true }); step({}, 0.15); }
      return mx.keys.has(s.id) && walkTo(c);
    },
    strike(s) {
      const it = W(geo.items[s.id].at); const c = mid(s.room);
      const d = [c[0] - it[0], 0, c[2] - it[2]]; const l = hyp(d[0], d[2]) || 1;
      if (!walkTo([it[0] + d[0] / l * 1.0, it[1], it[2] + d[2] / l * 1.0], { tol: 0.15 })) return false;
      face([-d[0] / l, 0, -d[2] / l]); strike();
      return mx.byId.get(s.id).on && walkTo(c);
    },
    plate(s) {
      const g = link(s.link); const m = mx.byId.get(g.crate); const pl = W(g.plateAt);
      const d = [pl[0] - m.pos[0], 0, pl[2] - m.pos[2]]; const l = hyp(d[0], d[2]); const u = [d[0] / l, 0, d[2] / l];
      if (!walkTo([m.pos[0] - u[0] * 1.1, 0, m.pos[2] - u[2] * 1.1], { tol: 0.12 })) return false;
      face(u);
      for (let s2 = 0; s2 < 8 && !mx.byId.get(g.plate).down; s2 += DT) step({ move: [u[0], u[2]] });
      step({}, 0.4);
      return mx.byId.get(g.plate).down && walkTo(mid(s.room));
    },
    crate(s) {
      const g = link(s.link); const m = mx.byId.get(g.crate); const n = g.n[s.room];
      if (!walkTo([m.pos[0] + n[0] * 1.15, 0, m.pos[2] + n[2] * 1.15], { tol: 0.12 })) return false;
      face([-n[0], 0, -n[2]]);
      const o = O(g, s.room);
      const at = () => (m.pos[0] - o[0]) * n[0] + (m.pos[2] - o[2]) * n[2];
      for (let s2 = 0; s2 < 8 && at() > 0.62; s2 += DT) step({ move: [-n[0], -n[2]] });
      step({}, 0.3);
      return at() <= 0.62 && walkTo(P(g, s.room));
    },
    break(s) {
      const g = link(s.link); const n = g.n[s.room];
      if (!toLane(g, s.room)) return false;
      for (let s2 = 0; s2 < 2 && depth(g, s.room) > 1.1; s2 += DT) step({ move: [-n[0] * 0.5, -n[2] * 0.5] });
      face([-n[0], 0, -n[2]]);
      for (let k = 0; k < 6 && !mx.byId.get(g.wall).broken; k++) strike();
      return mx.byId.get(g.wall).broken && fromLane(g, s.room);
    },
  };

  const steps = [];
  for (const s of plan) {
    const t0 = t;
    const ok = !!acts[s.do](s);
    steps.push({ ...s, ok, t: +(t - t0).toFixed(2) });
    log(`${s.do} ${s.id ?? s.link ?? ''} ${s.from ? `${s.from}->${s.to}` : s.room}: ${ok ? 'ok' : 'FAILED'} (${(t - t0).toFixed(1)} s)`);
    if (!ok) return { ok: false, steps, time: t, at: [...ch.feet] };
  }
  return { ok: mx.readout().goal, steps, time: t, at: [...ch.feet] };
}
