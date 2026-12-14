// Structural probe: static checks on level + params, no candidate code runs.
// "Can it be finished at all?" — reachability and a rough time feasibility.
//
// Grid-level convention shared by all grid templates: '#' wall, 'S' spawn
// (exactly one), 'E' exit (exactly one), 'c' collectible; every other glyph
// is walkable. Which params hold "how many to collect", "player speed" and
// "time limit" is set per template in eval.config.json:
//   "structure": { "requiredParam": "cells_required", "speedParam": "player_speed", "timeLimitParam": "time_limit_s" }
const DEFAULT_NAMES = { requiredParam: 'cells_required', speedParam: 'player_speed', timeLimitParam: 'time_limit_s' };
const TICK_RATE = 30;

const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];

function parse(level) {
  const rows = level.grid;
  const h = rows.length;
  const w = rows[0]?.length ?? 0;
  const out = { w, h, ragged: rows.some((r) => r.length !== w), spawn: [], exit: [], cells: [], drones: [], walls: [] };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = rows[y][x];
      out.walls.push(ch === '#' ? 1 : 0);
      if (ch === 'S') out.spawn.push([x, y]);
      if (ch === 'E') out.exit.push([x, y]);
      if (ch === 'c') out.cells.push([x, y]);
      if (ch === 'D') out.drones.push([x, y]);
    }
  }
  return out;
}

function bfs(lv, from) {
  const dist = new Array(lv.w * lv.h).fill(-1);
  const q = [from];
  dist[from[1] * lv.w + from[0]] = 0;
  while (q.length) {
    const [x, y] = q.shift();
    for (let k = 0; k < 4; k++) {
      const nx = x + DX[k];
      const ny = y + DY[k];
      if (nx < 0 || ny < 0 || nx >= lv.w || ny >= lv.h) continue;
      const i = ny * lv.w + nx;
      if (lv.walls[i] || dist[i] !== -1) continue;
      dist[i] = dist[y * lv.w + x] + 1;
      q.push([nx, ny]);
    }
  }
  return dist;
}

export function probeStructure(level, params, names = {}) {
  const n = { ...DEFAULT_NAMES, ...names };
  const lv = parse(level);
  const problems = [];
  if (lv.ragged) problems.push('grid rows have different lengths');
  if (lv.spawn.length !== 1) problems.push(`expected 1 spawn, found ${lv.spawn.length}`);
  if (lv.exit.length !== 1) problems.push(`expected 1 exit, found ${lv.exit.length}`);
  for (const k of [n.requiredParam, n.speedParam, n.timeLimitParam]) {
    if (!Number.isFinite(params[k])) problems.push(`param ${k} missing (set eval.config.json "structure" to this template's names)`);
  }
  if (problems.length) {
    return { allReachable: false, problems, unreachable: [], cellsAvailable: 0 };
  }
  const d = bfs(lv, lv.spawn[0]);
  const at = ([x, y]) => d[y * lv.w + x];
  const unreachable = [...lv.cells, ...lv.exit].filter((p) => at(p) < 0).map((p) => p.join(','));
  const reachableCells = lv.cells.filter((p) => at(p) >= 0);
  const required = Math.min(params[n.requiredParam], lv.cells.length);
  if (reachableCells.length < required) problems.push(`only ${reachableCells.length} reachable cells, ${required} required`);

  // greedy nearest-neighbour tour: spawn -> required cells -> exit (an upper-ish bound)
  let pos = lv.spawn[0];
  let tiles = 0;
  const left = reachableCells.slice();
  for (let i = 0; i < required && left.length; i++) {
    const dd = bfs(lv, pos);
    left.sort((a, b) => dd[a[1] * lv.w + a[0]] - dd[b[1] * lv.w + b[0]]);
    const next = left.shift();
    tiles += dd[next[1] * lv.w + next[0]];
    pos = next;
  }
  tiles += bfs(lv, pos)[lv.exit[0][1] * lv.w + lv.exit[0][0]];
  const ticksPerTile = 1000 / params[n.speedParam];
  const tourTicks = Math.round(tiles * ticksPerTile);
  const limitTicks = params[n.timeLimitParam] * TICK_RATE;
  return {
    allReachable: unreachable.length === 0 && problems.length === 0,
    unreachable,
    problems,
    cellsAvailable: reachableCells.length,
    required,
    tourTiles: tiles,
    tourTicks,
    tourTimeRatio: tourTicks / limitTicks,
  };
}
