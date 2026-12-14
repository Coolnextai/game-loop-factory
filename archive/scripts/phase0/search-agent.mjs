// Phase 0b spike: a generic "look ahead, then choose" playtest agent.
// Needs nothing game-specific: it copies the live state, re-seeds the copy's
// RNG (state.rng, the contract's PRNG field) so it cannot foresee the game's
// random choices, tries each action for `every` ticks, continues with a plain
// walk-to-the-next-objective policy for `horizon` ticks, and scores the result
// from observe() only (won / lost / collected / hp / path distance to the next
// objective). The best-scoring action is held until the next decision.
//
// Configurations measured in phase 0 (docs/06 section 10):
//   v0  {}                                   pure simulation; the rollout walks to the next objective
//   v3  { continuation: 'reference', weights: { margin: 500, chased: 800 } }
//       the rollout (and the default move) is the existing reference policy, which reads
//       observe() only; another move must score 500 better; -800 per chasing enemy at the end

const DX = [0, 0, 1, 0, -1];
const DY = [0, -1, 0, 1, 0];

// multi-source BFS from the current objectives over the observation's walls
function objectiveField(o) {
  const n = o.w * o.h;
  const dist = new Int32Array(n).fill(-1);
  const q = new Int32Array(n);
  let head = 0;
  let tail = 0;
  const goals = o.collected >= o.required || !o.targets.length ? [o.goal.tile] : o.targets.map((t) => t.tile);
  for (const [x, y] of goals) {
    const i = y * o.w + x;
    if (i >= 0 && i < n && dist[i] === -1) { dist[i] = 0; q[tail++] = i; }
  }
  while (head < tail) {
    const i = q[head++];
    const x = i % o.w;
    const y = (i - x) / o.w;
    for (let k = 1; k <= 4; k++) {
      const nx = x + DX[k];
      const ny = y + DY[k];
      if (nx < 0 || ny < 0 || nx >= o.w || ny >= o.h) continue;
      const j = ny * o.w + nx;
      if (dist[j] !== -1 || o.walls[j]) continue;
      dist[j] = dist[i] + 1;
      q[tail++] = j;
    }
  }
  return dist;
}

function fieldAt(o, field, tile) {
  const v = field[tile[1] * o.w + tile[0]];
  return v < 0 ? o.w + o.h : v;
}

function greedyDir(o, field) {
  const [x, y] = o.player.dir ? o.player.next : o.player.tile;
  let best = 0;
  let bestV = fieldAt(o, field, [x, y]);
  for (let k = 1; k <= 4; k++) {
    const nx = x + DX[k];
    const ny = y + DY[k];
    if (nx < 0 || ny < 0 || nx >= o.w || ny >= o.h || o.walls[ny * o.w + nx]) continue;
    const v = field[ny * o.w + nx];
    if (v >= 0 && v < bestV) { bestV = v; best = k; }
  }
  return best;
}

export const WEIGHTS = { win: 1e6, lose: -1e6, collected: 2000, hp: 1500, tile: 40, goalOpen: 1000, safe: 0, safeCap: 40, safeChasers: 1, chased: 0, margin: 0 };

function bfsFrom(o, sources) {
  const n = o.w * o.h;
  const dist = new Int32Array(n).fill(-1);
  const q = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (const [x, y] of sources) {
    const i = y * o.w + x;
    if (i >= 0 && i < n && dist[i] === -1) { dist[i] = 0; q[tail++] = i; }
  }
  while (head < tail) {
    const i = q[head++];
    const x = i % o.w;
    const y = (i - x) / o.w;
    for (let k = 1; k <= 4; k++) {
      const nx = x + DX[k];
      const ny = y + DY[k];
      if (nx < 0 || ny < 0 || nx >= o.w || ny >= o.h) continue;
      const j = ny * o.w + nx;
      if (dist[j] !== -1 || o.walls[j]) continue;
      dist[j] = dist[i] + 1;
      q[tail++] = j;
    }
  }
  return dist;
}

// "Room to escape": tiles the player reaches strictly before any active enemy.
function safeArea(o, cap, chasersOnly) {
  const enemies = (o.enemies || []).filter((e) => e.active && (!chasersOnly || e.chasing)).map((e) => [Math.round(e.pos[0] / 1000), Math.round(e.pos[1] / 1000)]);
  if (!enemies.length) return cap;
  const me = bfsFrom(o, [[Math.round(o.player.pos[0] / 1000), Math.round(o.player.pos[1] / 1000)]]);
  const them = bfsFrom(o, enemies);
  let n = 0;
  for (let i = 0; i < me.length && n < cap; i++) if (me[i] >= 0 && (them[i] < 0 || me[i] < them[i])) n++;
  return n;
}

function score(o, field, ticks, w) {
  const progress = o.collected * w.collected + (o.collected >= o.required ? w.goalOpen : 0);
  if (o.status === 'won') return w.win - ticks;
  if (o.status === 'lost') return w.lose + progress + ticks; // later losses are less bad
  return progress + o.player.hp * w.hp - fieldAt(o, field, o.player.dir ? o.player.next : o.player.tile) * w.tile
    + (w.safe ? safeArea(o, w.safeCap, w.safeChasers) * w.safe : 0)
    - (w.chased ? (o.enemies || []).filter((e) => e.active && e.chasing).length * w.chased : 0);
}

function rollout(logic, s, opt, every, horizon, w, makePolicy) {
  const policy = makePolicy ? makePolicy() : null;
  let o = logic.observe(s);
  let field = objectiveField(o);
  let collected = o.collected;
  let goalOpen = o.collected >= o.required;
  let lastTile = -1;
  let dir = 0;
  let t = 0;
  for (; t < every + horizon && logic.status(s) === 'running'; t++) {
    let a;
    if (t === 0) a = opt;
    else if (t < every) a = { dir: opt.dir, dash: false };
    else if (policy) a = policy.act(o);
    else {
      const tileKey = o.player.tile[1] * o.w + o.player.tile[0] + (o.player.dir ? 100000 * o.player.dir : 0);
      if (tileKey !== lastTile) { lastTile = tileKey; dir = greedyDir(o, field); }
      a = { dir, dash: false };
    }
    logic.step(s, a);
    o = logic.observe(s);
    if (o.collected !== collected || (o.collected >= o.required) !== goalOpen) {
      collected = o.collected;
      goalOpen = o.collected >= o.required;
      field = objectiveField(o);
    }
  }
  return score(o, field, t, w);
}

function mix32(x) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}

export function createSearchAgent(logic, { every = 6, horizon = 36, rollouts = 2, seed = 1, weights = {}, continuation = null } = {}) {
  const w = { ...WEIGHTS, ...weights };
  let plan = { dir: 0, dash: false };
  const live = continuation ? continuation() : null; // the policy we follow between decisions when it wins
  let until = -1;
  let decisions = 0;
  return {
    stats: { decisions: 0, steps: 0 },
    act(o, state) {
      if (o.status !== 'running') return { dir: 0 };
      if (o.tick < until) return plan === 'policy' ? { ...live.act(o), dash: false } : { dir: plan.dir, dash: false };
      const field = objectiveField(o);
      const g = greedyDir(o, field);
      // the default move goes first and wins ties: the continuation policy's
      // own choice when there is one, else plain progress toward the objective
      const fallback = live ? live.act(o) : { dir: g, dash: false };
      const def = { dir: fallback.dir | 0, dash: !!fallback.dash && o.player.dashReady };
      const dirs = [g, ...[0, 1, 2, 3, 4].filter((d) => d !== g)];
      const options = [def];
      for (const d of dirs) if (d !== def.dir || def.dash) options.push({ dir: d, dash: false });
      if (o.player.dashReady) for (const d of dirs) if (d !== def.dir || !def.dash) options.push({ dir: d, dash: true });
      // the same re-seeded futures for every option (fair comparison)
      const seeds = Array.from({ length: rollouts }, (_, r) => mix32(seed * 7919 + decisions * 104729 + r * 31 + 1));
      decisions++;
      let best = options[0];
      let bestScore = -Infinity;
      for (const opt of options) {
        let total = 0;
        for (const rs of seeds) {
          const s = structuredClone(state);
          if (typeof s.rng === 'number') s.rng = rs;
          total += rollout(logic, s, opt, every, horizon, w, continuation);
        }
        this.stats.steps += rollouts * (every + horizon);
        // another move must beat the default by a margin, not by rollout noise
        if (total > bestScore + (best === options[0] ? w.margin * rollouts : 0)) { bestScore = total; best = opt; }
      }
      this.stats.decisions = decisions;
      // the default won: keep following the policy tick by tick until the next decision
      plan = live && best === options[0] ? 'policy' : best;
      until = o.tick + every;
      return { dir: best.dir, dash: best.dash };
    },
  };
}
