// Movement probe: what can this game's player physically do, measured by
// playing its rules in small test worlds. It knows no verb names: it tries
// button patterns (tap, hold, tap-then-hold, double tap, one button then
// another) while running, keeps the patterns that move the player
// differently, and measures with them:
//   speed   m/s on flat ground
//   climb   the highest ledge the player gets onto (m)
//   gap     the widest pit crossed (m), for drops of 0, 4 and 10 m
//   swim    whether 14 m of water can be crossed
// The reachability check (reach.js) turns this into "which objectives can be
// reached from the spawn". Abilities a game unlocks later are not measured:
// the probe sees the player as the game starts.
const BUTTONS = ['a', 'b', 'x', 'y'];

/** Button patterns: at(t) -> buttons held t ticks after the pattern starts. */
export function patterns() {
  const list = [{ name: 'run', at: () => ({}) }];
  for (const k of BUTTONS) {
    list.push({ name: `tap ${k}`, at: (t) => (t < 2 ? { [k]: true } : {}) });
    list.push({ name: `hold ${k}`, at: () => ({ [k]: true }) });
    list.push({ name: `tap ${k}, hold ${k} from t8`, at: (t) => (t < 2 || t >= 8 ? { [k]: true } : {}) });
    list.push({ name: `double ${k}`, at: (t) => (t < 2 || (t >= 10 && t < 12) ? { [k]: true } : {}) });
    for (const j of BUTTONS) {
      if (j === k) continue;
      list.push({ name: `hold ${k}, tap ${j} at t10`, at: (t) => ({ [k]: true, ...(t >= 10 && t < 12 ? { [j]: true } : {}) }) });
    }
  }
  return list;
}

function spec(extra) {
  return {
    size: [48, 16], cell: 1, quantize: 0,
    base: { height: 1, material: 'ground' }, materials: { ground: { color: '#888888' } },
    objects: [], regions: [], ...extra,
  };
}

/**
 * Run along +x from the spawn; the pattern starts after `runup` ticks.
 * Returns true once success(obs), false on fail(obs), the end of the game or the tick limit.
 */
function run(logic, params, sp, pat, { runup = 10, after = 75, success = () => false, fail = () => false, trace } = {}) {
  const s = logic.init(params, sp, 1);
  for (let t = 0; t < runup + after; t++) {
    const held = t >= runup ? pat.at(t - runup) : {};
    logic.step(s, { move: [1, 0], ...held });
    const o = logic.observe(s);
    if (trace) trace(o, t - runup);
    if (success(o)) return true;
    if (fail(o) || o.status !== 'running') return false;
  }
  return false;
}

/**
 * @param {object} logic   the game module
 * @param {object} params
 * @param {object} [o]
 * @param {number} [o.gravity]  the game world's gravity (probe worlds use the same)
 * @param {number} [o.budgetMs]
 */
export function probeMovement(logic, params, { gravity = 24, budgetMs = 12000 } = {}) {
  const t0 = Date.now();
  const left = () => budgetMs - (Date.now() - t0);
  const result = { speed: 0, climb: 0, climbBy: null, gap: {}, gapBy: {}, swim: false, distinct: [], problems: [], ms: 0 };

  // 1. what each pattern does on flat ground; keep one pattern per distinct trajectory
  const flat = spec({ gravity, size: [96, 16], spawn: [4, 8] });
  const seen = new Map();
  try {
    for (const pat of patterns()) {
      let peak = 1; let x0 = null; let air = 0; const sig = [];
      run(logic, params, flat, pat, {
        trace: (o, t) => {
          if (t === 0) x0 = o.player.pos[0];
          if (t < 0) return;
          peak = Math.max(peak, o.player.pos[1]);
          if (!o.player.onGround) air++;
          if (t % 5 === 0) sig.push(o.player.pos.map((v) => Math.round(v * 10)).join(','));
        },
      });
      const key = sig.join(';');
      if (!seen.has(key)) seen.set(key, { pat, rise: peak - 1, air });
      if (pat.name === 'run') {
        const s = logic.init(params, flat, 1);
        for (let t = 0; t < 15; t++) logic.step(s, { move: [1, 0] });
        const a = logic.observe(s).player.pos[0];
        for (let t = 0; t < 30; t++) logic.step(s, { move: [1, 0] });
        result.speed = Math.round((logic.observe(s).player.pos[0] - a) * 100) / 100; // 30 ticks = 1 s
      }
    }
  } catch (e) {
    result.problems.push(`the rules crash in a flat test world with no objects: ${e.message}`);
    result.ms = Date.now() - t0;
    return result;
  }
  const distinct = [...seen.values()];
  result.distinct = distinct.map((d) => ({ pattern: d.pat.name, rise: Math.round(d.rise * 100) / 100, airTicks: d.air }));
  const byRise = distinct.filter((d) => d.rise > 0.05).sort((a, b) => b.rise - a.rise).map((d) => d.pat);
  const byAir = distinct.slice().sort((a, b) => b.air - a.air).map((d) => d.pat);
  const leads = [0.5, 1.2, 2.2, 3.5];

  const tryAll = (pats, make, edge, success, fail, after = 75) => {
    for (const pat of pats) {
      for (const lead of leads) {
        if (left() <= 0) return null;
        // spawn so that the pattern starts `lead` meters before the edge after a 10-tick run-up
        const sp = make(edge - lead - result.speed / 3);
        if (run(logic, params, sp, pat, { success, fail, after })) return pat.name;
      }
    }
    return null;
  };

  // 2. climb: binary search the ledge height above the ground
  let lo = 0; let hi = 16;
  for (let i = 0; i < 7 && left() > 0 && byRise.length; i++) {
    const h = (lo + hi) / 2;
    const by = tryAll(byRise, (x) => spec({ gravity, spawn: [x, 8], ops: [{ op: 'rect', min: [24, 0], max: [48, 16], height: 1 + h }] }), 24,
      (o) => o.player.pos[0] >= 24.3 && o.player.pos[1] >= 1 + h - 0.05 && o.player.onGround, () => false);
    if (by) { lo = h; result.climbBy = by; } else hi = h;
  }
  // without any jump the player still walks up small steps
  if (!result.climbBy) {
    const step = [0.25, 0.5, 0.75, 1].filter((h) => run(logic, params, spec({ gravity, spawn: [20, 8], ops: [{ op: 'rect', min: [24, 0], max: [48, 16], height: 1 + h }] }), { at: () => ({}) },
      { runup: 0, after: 45, success: (o) => o.player.pos[0] >= 24.3 && o.player.pos[1] >= 1 + h - 0.05 }));
    lo = step.length ? step[step.length - 1] : 0;
  }
  result.climb = Math.round(lo * 100) / 100;

  // 3. gaps: a pit between two platforms, the far one `drop` meters lower
  for (const drop of [0, 4, 10]) {
    let glo = 0; let ghi = 64; let by = null;
    for (let i = 0; i < 7 && left() > 0; i++) {
      const g = (glo + ghi) / 2;
      const edge = 24;
      const r = tryAll(byAir, (x) => spec({
        gravity, size: [100, 16], spawn: [x, 8], base: { height: -40, material: 'ground' },
        ops: [
          { op: 'rect', min: [0, 0], max: [edge - 0.5, 16], height: 1 + drop },
          { op: 'rect', min: [edge + g + 0.5, 0], max: [100, 16], height: 1 },
        ],
      }), edge,
      (o) => o.player.pos[0] >= edge + g + 0.8 && o.player.onGround && o.player.pos[1] > 0.9,
      (o) => o.player.pos[1] < -3, 90 + 30 * drop);
      if (r) { glo = g; by = r; } else ghi = g;
    }
    result.gap[drop] = Math.round(glo * 100) / 100;
    result.gapBy[drop] = by;
  }

  // 4. water: 14 m of it between two shores
  if (left() > 0) {
    const sp = spec({ gravity, size: [64, 16], spawn: [16, 8], waterLevel: 0.5, ops: [{ op: 'rect', min: [20, 0], max: [34, 16], height: -2 }] });
    result.swim = byAir.slice(0, 4).concat([{ name: 'run', at: () => ({}) }]).some((pat) => run(logic, params, sp, pat, {
      runup: 0, after: 240, success: (o) => o.player.pos[0] >= 35 && o.player.onGround,
    }));
  }
  result.ms = Date.now() - t0;
  if (left() <= 0) result.problems.push(`movement probe ran out of time after ${result.ms} ms (rules too slow?)`);
  return result;
}
