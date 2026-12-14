// Playtest agents (part of the evaluator; frozen during a loop run).
// They only read the generic observation contract (logic.observe), so the same
// agents work for any grid game that implements it.
//
//   idle      — never presses anything. "Standing still must lose."
//   weak      — slow reactions, ignores drones, sometimes wanders. Stand-in for a
//               casual player.
//   reference — plans around drones and uses dash to escape. Stand-in for a
//               skilled player.

const DX = [0, 0, 1, 0, -1];
const DY = [0, -1, 0, 1, 0];
const OPPOSITE = [0, 3, 4, 1, 2];

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function open(o, x, y) {
  return x >= 0 && y >= 0 && x < o.w && y < o.h && o.walls[y * o.w + x] === 0;
}

function nearestTileOfPos(pos) {
  return [Math.round(pos[0] / 1000), Math.round(pos[1] / 1000)];
}

function goalTiles(o) {
  if (o.collected >= o.required) return [o.goal.tile];
  return o.targets.map((t) => t.tile);
}

// Dijkstra from `from`; cost(tile) = 1 + danger[tile]. Returns first-step dir
// toward the cheapest goal, or 0.
function planStep(o, from, goals, danger) {
  const n = o.w * o.h;
  const dist = new Float64Array(n).fill(Infinity);
  const firstDir = new Int8Array(n);
  const start = from[1] * o.w + from[0];
  dist[start] = 0;
  const heap = [[0, start]];
  const push = (item) => {
    heap.push(item);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]];
        i = m;
      }
    }
    return top;
  };
  const goalSet = new Set(goals.map(([x, y]) => y * o.w + x));
  if (goalSet.has(start)) return 0;
  while (heap.length) {
    const [d, idx] = pop();
    if (d > dist[idx]) continue;
    if (goalSet.has(idx)) return firstDir[idx];
    const x = idx % o.w;
    const y = (idx - x) / o.w;
    for (let k = 1; k <= 4; k++) {
      const nx = x + DX[k];
      const ny = y + DY[k];
      if (!open(o, nx, ny)) continue;
      const nidx = ny * o.w + nx;
      const nd = d + 1 + (danger ? danger[nidx] : 0);
      if (nd < dist[nidx]) {
        dist[nidx] = nd;
        firstDir[nidx] = idx === start ? k : firstDir[idx];
        push([nd, nidx]);
      }
    }
  }
  return 0;
}

function dangerMap(o) {
  const danger = new Float64Array(o.w * o.h);
  for (const e of o.enemies) {
    if (!e.active) continue;
    const [ex, ey] = nearestTileOfPos(e.pos);
    // flood 3 steps from the enemy, penalty falls off with distance
    const seen = new Map([[ey * o.w + ex, 0]]);
    const queue = [[ex, ey, 0]];
    while (queue.length) {
      const [x, y, d] = queue.shift();
      const pen = [40, 18, 6, 2][d];
      danger[y * o.w + x] += pen;
      if (d === 3) continue;
      for (let k = 1; k <= 4; k++) {
        const nx = x + DX[k];
        const ny = y + DY[k];
        const key = ny * o.w + nx;
        if (!open(o, nx, ny) || seen.has(key)) continue;
        seen.set(key, d + 1);
        queue.push([nx, ny, d + 1]);
      }
    }
  }
  return danger;
}

function manhattan(a, b) {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
}

function dashLanding(o, from, dir) {
  let [x, y] = from;
  for (let i = 0; i < o.player.dashTiles; i++) {
    if (!open(o, x + DX[dir], y + DY[dir])) break;
    x += DX[dir];
    y += DY[dir];
  }
  return [x, y];
}

function createIdle() {
  return { act: () => ({ dir: 0 }) };
}

function createWeak(seed) {
  const r = rng(seed ^ 0x5eed);
  let dir = 0;
  let nextDecision = 0;
  return {
    act(o) {
      if (o.tick >= nextDecision) {
        nextDecision = o.tick + 9; // ~0.3 s reaction time
        const from = o.player.dir ? o.player.next : o.player.tile;
        if (r() < 0.3) {
          const options = [1, 2, 3, 4].filter((k) => open(o, from[0] + DX[k], from[1] + DY[k]));
          dir = options.length ? options[Math.floor(r() * options.length)] : 0;
        } else {
          dir = planStep(o, from, goalTiles(o), null);
        }
        // panic when a drone is very close: half the time turn around
        const me = o.player.pos;
        const close = o.enemies.some((e) => e.active && Math.abs(e.pos[0] - me[0]) + Math.abs(e.pos[1] - me[1]) < 1200);
        if (close && o.player.dir && r() < 0.5) dir = OPPOSITE[o.player.dir];
      }
      return { dir, dash: false };
    },
  };
}

function createReference() {
  return {
    act(o) {
      const from = o.player.dir ? o.player.next : o.player.tile;
      const danger = dangerMap(o);
      let dir = planStep(o, from, goalTiles(o), danger);
      let dash = false;
      const me = o.player.pos;
      const threat = o.enemies
        .filter((e) => e.active)
        .map((e) => ({ e, d: Math.abs(e.pos[0] - me[0]) + Math.abs(e.pos[1] - me[1]) }))
        .sort((a, b) => a.d - b.d)[0];
      if (threat && threat.d < 1400 && o.player.dashReady && o.player.invuln === 0) {
        const here = nearestTileOfPos(me);
        const enemyTile = nearestTileOfPos(threat.e.pos);
        let best = 0;
        let bestScore = -Infinity;
        for (let k = 1; k <= 4; k++) {
          const land = dashLanding(o, here, k);
          if (land[0] === here[0] && land[1] === here[1]) continue;
          const score = manhattan(land, enemyTile) * 10 - danger[land[1] * o.w + land[0]] + (k === dir ? 5 : 0);
          if (score > bestScore) { bestScore = score; best = k; }
        }
        if (best) { dir = best; dash = true; }
      }
      return { dir, dash };
    },
  };
}

export function createAgent(tier, seed) {
  if (tier === 'idle') return createIdle();
  if (tier === 'weak') return createWeak(seed);
  if (tier === 'reference') return createReference(seed);
  throw new Error(`unknown agent tier: ${tier}`);
}

export const AGENT_TIERS = ['idle', 'weak', 'reference'];
