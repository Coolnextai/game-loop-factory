// Where foes come from and when (plan SB.4, docs/28 §4.3 “生成和导演”): any game with waves says them as a table
// — each wave's budget, which kinds it may be made of, from which spawn points — and the director makes them,
// tells the player what comes next and from where, and keeps the pace: a wave on (the peak), then a lull before
// the next (the relax), longer when the hero is hurt, as Left 4 Dead's director builds up, peaks and relaxes
// (Valve, Michael Booth 2009; its Director Scripts: how long a peak lasts at most, how long a relax at least).
// No public library does this; it is a table and a small loop, ours (docs/28 §4.3).
//
// The foes of a wave are made when the level is built, asleep, and woken when it comes (a pool: the view makes the
// foes' bodies once, at the start; nothing is made in the middle of a fight). A level can still place each foe of
// each wave by hand (wave: n); the table is the other way of saying the same, from which the pool is filled.
//
//   pieces: { kind: 'spawner', id, at, name?, lane?, ground? }   a place foes come in (lane: the way they walk, mods/line.js;
//     ground: its height over the ground there, and so are its foes')
//   waves.table: [{ budget, kinds: [kind ids], from?: [spawner ids], spare? }]   (else: the foes placed with wave: n)
//     spare: more budget, spent on foes that come only if the hero has it easy (the director's "more when it is easy")
//     boss?: a kind id: a boss comes with this wave, over its budget (an encounter, docs/28 §1: its omen — said in the
//       lull before, a warning when it comes — and its phases are its kind's: rage, phases; mods/waves.js)
//   foe kind: threat?: how much of a budget one takes (else 1)
//
// Pure functions over the level's data (level.js fills the pool; mods/waves.js keeps the pace and says what comes).

export const SPAWN = {
  spread: 1.8, // m between foes coming in at one spawn point
  hurt: 0.5, // the hero under this share of the hero's health: the lull before the next wave is longer
  lull: 1.6, // by this much
  easy: 0.8, // the hero over this share of the hero's health when a wave is told: its spare foes come too (a wave's spare)
  seed: 7, // the table's picks are the same every time (the solver, the replays)
};

const rng = (seed) => {
  const next = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  next.copy = () => rng(seed);
  return next;
};
export const threatOf = (kind) => (kind?.threat > 0 ? kind.threat : 1);

/**
 * What is wrong with a wave table: [] when nothing. spawners: the spawn point pieces; known(id): is there such a kind
 * of foe (left out: the fight says it when it makes them); kindOf(id): its def (for threat).
 */
export function checkTable(table, spawners, { known = null, kindOf = () => null } = {}) {
  const bad = [];
  if (!Array.isArray(table) || !table.length) return ['波次表（waves.table）至少要有一波'];
  if (!spawners.length) bad.push('有波次表，但关卡里没有刷怪点（kind: spawner）');
  if (spawners.some((s) => !s.id)) bad.push('刷怪点要有 id');
  const ids = spawners.map((s) => s.id);
  if (new Set(ids).size !== ids.length) bad.push('刷怪点的编号不能重复');
  table.forEach((w, i) => {
    const n = `第 ${i + 1} 波`;
    if (!Number.isFinite(w?.budget) || !(w.budget > 0)) bad.push(`${n}：预算（budget）要大于 0`);
    if (w?.spare != null && !(Number.isFinite(w.spare) && w.spare >= 0)) bad.push(`${n}：轻松时多来的预算（spare）不能小于 0`);
    if (!Array.isArray(w?.kinds) || !w.kinds.length) { bad.push(`${n}：要写由哪些种类的敌人组成（kinds）`); return; }
    if (w.from != null && !Array.isArray(w.from)) { bad.push(`${n}：刷怪点（from）要写成列表`); return; }
    for (const k of w?.kinds || []) if (known && !known(k)) bad.push(`${n}：没有叫 ${k} 的敌人种类`);
    for (const s of w?.from || []) if (!ids.includes(s)) bad.push(`${n}：没有叫 ${s} 的刷怪点`);
    if (w?.boss != null && (typeof w.boss !== 'string' || (known && !known(w.boss)))) bad.push(`${n}：首领（boss）要写一个有的敌人种类，没有叫 ${w.boss} 的`);
    if (w?.budget > 0 && w?.kinds?.length) {
      const least = Math.min(...w.kinds.map((k) => threatOf(kindOf(k))));
      if (least > w.budget) bad.push(`${n}：预算 ${w.budget} 连一个最便宜的敌人（${least}）都不够`);
    }
  });
  return bad;
}

/**
 * A wave table made into foes (level.js, before the pieces are built): for each wave, kinds picked (seeded) until
 * the budget is spent, each at a spawn point of the wave's (round the points in turn), asleep till it comes.
 * kindOf(id) -> its def (for threat). Returns the foe pieces.
 */
export function fillTable(table, spawners, kindOf, seed = SPAWN.seed, { more = 1, draws = {} } = {}) {
  const r = rng(seed * 9973 + 1);
  const out = [];
  const spend = (row, random, put) => {
    for (const field of ['budget', 'spare']) {
      let left = more === 1 ? row[field] : Math.round(row[field] * more);
      for (let tries = 0; tries < 200 && left > 0; tries++) {
        const fits = row.kinds.filter((id) => threatOf(kindOf(id)) <= left);
        if (!fits.length) break;
        const id = fits[Math.floor(random() * fits.length)];
        left -= threatOf(kindOf(id));
        put?.(id, field === 'spare');
      }
    }
  };
  table.forEach((w, i) => {
    const from = (w.from?.length ? spawners.filter((s) => w.from.includes(s.id)) : spawners);
    let k = 0; const at = new Map();
    // Legacy tables use one stream. Fork it for an edited wave and advance the shared stream as before.
    const random = draws[i] ? r.copy() : r;
    if (draws[i]) spend(draws[i], r);
    spend(w, random, (id, spare) => {
      const s = from[k % from.length]; const m = at.get(s.id) || 0; at.set(s.id, m + 1);
      // in a row at the spawn point, across the way in
      const off = (m % 2 ? 1 : -1) * Math.ceil(m / 2) * SPAWN.spread;
      out.push({ kind: 'foe', id: `w${i + 1}-${id}-${k}`, type: id, at: [s.at[0] + off, s.at[1] ?? 0, s.at[2]], yaw: s.yaw ?? 0, wave: i + 1, watch: false,
        ...(spare ? { wake: `wave-${i + 1}-spare` } : {}), ...(s.lane ? { lane: s.lane } : {}), ...(s.ground ? { ground: true } : {}), from: s.id });
      k++;
    });
    // the boss: at the wave's first spawn point, in the row with the others
    if (w.boss) {
      const s = from[0]; const m = at.get(s.id) || 0; at.set(s.id, m + 1);
      const off = (m % 2 ? 1 : -1) * Math.ceil(m / 2) * SPAWN.spread;
      out.push({ kind: 'foe', id: `w${i + 1}-boss-${w.boss}`, type: w.boss, at: [s.at[0] + off, s.at[1] ?? 0, s.at[2]], yaw: s.yaw ?? 0, wave: i + 1, watch: false, boss: true,
        ...(s.lane ? { lane: s.lane } : {}), ...(s.ground ? { ground: true } : {}), from: s.id });
    }
  });
  return out;
}

const directions = ['北边', '东北', '东边', '东南', '南边', '西南', '西边', '西北'];
/** Which way one point is from another, in words (north is +z, east is -x: the map, guide.js).
 * A live hint can retain its previous direction up to 7.5° beyond a sector
 * boundary. One-off readings, e.g. a new wave's origin, are always exact. */
export function dirWord(from, to, previous) {
  const dx = to[0] - from[0]; const dz = to[2] - from[2];
  if (Math.hypot(dx, dz) < 4) return '近处';
  const a = (Math.atan2(-dx, dz) * 180) / Math.PI; // 0 north, 90 east
  const i = directions.indexOf(previous);
  if (i >= 0 && Math.abs((a - i * 45 + 540) % 360 - 180) <= 30) return previous;
  return directions[(Math.round(((a + 360) % 360) / 45)) % 8];
}

/**
 * What a wave is, for a person: "狼×3、头狼×1，从北边来". foes: [{ name, at, from? }], where: the place held ([x, y, z]);
 * from: the name of the spawn point it comes in at ("从东沙沟口来": a row at one point may straddle two sides)
 */
export function waveWords(foes, where) {
  const count = new Map();
  for (const f of foes) count.set(f.name, (count.get(f.name) || 0) + 1);
  const what = [...count].map(([n, c]) => (c > 1 ? `${n}×${c}` : n)).join('、');
  const dirs = [...new Set(foes.map((f) => f.from || dirWord(where, f.at)))];
  return dirs.length ? `${what}，从${dirs.join('、')}来` : what;
}
