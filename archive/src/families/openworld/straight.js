// Straight walks: a newcomer sees a landmark and walks straight at it. Reachability only asks
// whether some route exists; this asks whether the obvious one works. From the spawn, a walker
// heads for each of the nearest landmarks in a straight line, pushing into walls (the hero kit
// climbs what the rules let it climb), jumping when stuck, turning back from nothing. It reports
// how many it got to and where it stopped on the others. A measure for the report, not a gate:
// a ridge in the way is fine when the world shows a way round it. At the far goal the walker also
// presses E a few times: a goal done that way (doneS) is no goal for an hour in the world.

const r1 = (v) => Math.round(v * 10) / 10;

/**
 * @param {object} logic   the game module
 * @param {object} job     { params, world } (world: the blueprint spec)
 * @param {object} world   loadWorld() result
 * @param {object} [o]
 * @param {number} [o.count]       landmarks to try, nearest first (default 6)
 * @param {number} [o.minM]        skip landmarks closer than this (default 40)
 * @param {number} [o.maxM]        skip landmarks farther than this (default 600)
 * @param {number} [o.arriveM]     arrived within this of the landmark's footprint (default 25)
 * @param {number} [o.slack]       time allowed: slack x the straight-line time at the probe's speed (default 2)
 * @param {number} [o.speed]       the walker's speed (m/s) as the probe measured it (default 5)
 * @returns {{ tried: number, reached: number, goal: object|null, walks: object[], ticks: number }}
 *   tried/reached count landmarks; goal is the walk to the far goal (also in walks), if any
 */
export function straightWalks(logic, job, world, { count = 6, minM = 40, maxM = 600, arriveM = 25, slack = 2, speed = 5 } = {}) {
  const s0 = logic.init(job.params, job.world, 11);
  const o0 = logic.observe(s0);
  const start = o0.player.pos;
  const marks = (world.landmarks || [])
    .map((l) => ({ l, d: Math.hypot(l.pos[0] - start[0], l.pos[2] - start[2]) }))
    .filter((x) => x.d >= minM && x.d <= maxM)
    .sort((a, b) => a.d - b.d)
    .slice(0, count);
  // the far goal, if the game shows where it is: the first thing a newcomer walks at
  const g = o0.goal;
  if (g && Array.isArray(g.pos) && g.pos.every(Number.isFinite)) {
    const d = Math.hypot(g.pos[0] - start[0], g.pos[2] - start[2]);
    marks.push({ l: { id: '__goal', name: `远处目标：${g.label || ''}`, pos: g.pos, radius: 0, goal: true }, d });
  }
  const walks = [];
  let ticks = 0;
  for (const { l, d } of marks) {
    const s = JSON.parse(JSON.stringify(s0));
    const reach = arriveM + (l.radius || Math.max(l.size?.[0] || 0, l.size?.[2] || 0) / 2 || 0);
    const limit = Math.round(Math.max(20, (d / Math.max(1, speed)) * slack) * 30);
    let last = start; let still = 0; let stuckAt = null; let arrived = -1; let p = start; let doneT = null;
    let t = 0;
    for (; t < limit; t++) {
      const o = logic.observe(s);
      p = o.player.pos;
      if (l.goal && (o.goal?.done || logic.status(s) === 'won')) { doneT = t; arrived = t; break; }
      const dx = l.pos[0] - p[0]; const dz = l.pos[2] - p[2];
      const left = Math.hypot(dx, dz);
      if (left <= reach) { arrived = t; break; }
      if (logic.status(s) !== 'running' || o.player.hp <= 0) break;
      if (Math.hypot(p[0] - last[0], p[2] - last[2]) < 0.03) still++; else { still = 0; stuckAt = null; }
      last = p;
      if (still === 60) stuckAt = [r1(p[0]), r1(p[1]), r1(p[2])];
      const act = { move: [dx / left, dz / left] };
      // a person jumps at what stops them, every second or so
      if (still > 8 && t % 30 < 2) act.a = true;
      logic.step(s, act);
      ticks++;
    }
    // at the far goal, the newcomer walks up to it and presses E a few times: is that all it takes?
    if (l.goal && arrived >= 0 && doneT === null) {
      for (t = arrived; t < arrived + 30 * 12; t++) {
        const o = logic.observe(s);
        if (o.goal?.done || logic.status(s) === 'won') { doneT = t; break; }
        if (logic.status(s) !== 'running' || o.player.hp <= 0) break;
        const q = o.player.pos; const dx = l.pos[0] - q[0]; const dz = l.pos[2] - q[2]; const left = Math.hypot(dx, dz);
        const act = left > 2.5 ? { move: [dx / left, dz / left] } : {};
        if (t % 15 === 0) act.use = true;
        logic.step(s, act);
        ticks++;
      }
    }
    const gone = Math.hypot(p[0] - start[0], p[2] - start[2]);
    walks.push({
      name: l.name || l.id, ...(l.goal ? { goal: true } : {}), distM: Math.round(d), reached: arrived >= 0, seconds: arrived >= 0 ? r1(arrived / 30) : null,
      stoppedAt: arrived >= 0 ? null : (stuckAt || [r1(p[0]), r1(p[1]), r1(p[2])]), walkedM: Math.round(gone),
      ...(l.goal ? { doneS: doneT === null ? null : r1(doneT / 30) } : {}),
    });
  }
  const lm = walks.filter((w) => !w.goal);
  const goal = walks.find((w) => w.goal) || null;
  return { tried: lm.length, reached: lm.filter((w) => w.reached).length, goal, walks, ticks };
}
