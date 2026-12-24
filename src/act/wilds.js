// What the field holds by day: a few places, each worth the walk for one plain
// reason, and what is in them today. Data in a level, read by mods/wilds.js
// (who is left, what is paid) and mapview.js (where they are).
//
//   wilds: {
//     sites: [{ id, name, kind, at: [x, z], purse?, about?, since?, turn? }]
//       kind: 'gold' veins to chip | 'camp' raiders with a purse | 'hunt' a pack | 'bounty' one big one | 'gather' ore, fruit
//     front?: { share, most, purse, ease?, at: { <lane id>: [x, z] }, names? }
//       tonight's army sends part of itself ahead by day: each one beaten there is one fewer tonight
//   }
//     foe?: { pack, front, <kind>: {...} }  how those met in the field differ from their kind (combat.js): how far they
//       see (notice), how far from home they follow (leash), a leap, a shot. All of them keep watch: a cone to stay out
//       of, ears, a back to come up behind
//   a foe or pickup piece with site: '<id>' belongs to that place (it is over when nothing of it is left)
//   since: n          from the n-th cycle on (0: the first)
//   turn: { of, on }  on one day in `of` (a place that moves about)
//
// Nothing here knows a game's names: a lane is a lane, a pack is a pack.

export const SITE_KINDS = ['gold', 'camp', 'hunt', 'bounty', 'gather'];

/** Is this piece or place there today? */
export const onDay = (p, cycle, day) => !(p.since > cycle) && (!p.turn || day % p.turn.of === p.turn.on);

export function checkWilds(w, pieces = [], lanes = []) {
  const bad = [], ids = new Set();
  if (!Array.isArray(w.sites)) return ['野外去处（sites）要写成列表'];
  for (const s of w.sites) {
    if (!s?.id || ids.has(s.id)) bad.push('去处要有自己的编号：' + (s?.id || '缺'));
    ids.add(s?.id);
    if (!s?.name || !SITE_KINDS.includes(s.kind)) bad.push((s?.id || '去处') + '：要有名字和种类（' + SITE_KINDS.join('、') + '）');
    if (!Array.isArray(s?.at) || s.at.length !== 2 || !s.at.every(Number.isFinite)) bad.push((s?.id || '去处') + '：位置写成 [x, z]');
    if (s?.purse != null && !(s.purse >= 0)) bad.push(s.id + '：清完的赏金不能小于 0');
    if (s?.turn && !(Number.isInteger(s.turn.of) && s.turn.of > 0 && Number.isInteger(s.turn.on) && s.turn.on >= 0 && s.turn.on < s.turn.of)) bad.push(s.id + '：轮换写成 { of, on }');
  }
  for (const [k, d] of Object.entries(w.foe || {})) for (const n of ['notice', 'leash', 'speed']) if (d?.[n] != null && !(d[n] > 0)) bad.push('野外的怪 ' + k + '：' + n + ' 要大于 0');
  for (const p of pieces) if (p.site != null && !ids.has(p.site)) bad.push((p.id || p.kind) + '：没有叫 ' + p.site + ' 的去处');
  if (w.front) {
    const { share, most, at } = w.front;
    if (!(share > 0 && share < 1) || !(Number.isInteger(most) && most > 0)) bad.push('先遣营要有比例（share，0 到 1 之间）和人数上限（most）');
    for (const [lane, p] of Object.entries(at || {})) {
      if (!lanes.includes(lane)) bad.push('先遣营：没有叫 ' + lane + ' 的路线');
      if (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite)) bad.push('先遣营 ' + lane + '：位置写成 [x, z]');
    }
  }
  return bad;
}

/**
 * Who of tonight's army waits by the road today. pool: the wave table's foes (spawns.js). Never the boss, never the
 * last one of a wave on a road, so a clean day makes the night lighter and never empty.
 * Returns { sites, pieces }: a camp for each road that is marched on tonight.
 */
export function vanguard(front, pool, lanes) {
  const sites = [], pieces = [];
  for (const lane of lanes) {
    const at = front.at?.[lane.id];
    if (!at) continue;
    const left = new Map();
    const troops = pool.filter((f) => f.lane === lane.id && !f.boss && !f.wake);
    for (const f of troops) left.set(f.wave, (left.get(f.wave) || 0) + 1);
    const want = Math.min(front.most, Math.max(2, Math.round(troops.length * front.share)));
    // Turn about between the waves, those that fight hand to hand first.
    const queue = troops.filter((f) => !front.behind?.includes(f.type));
    const sent = [];
    while (sent.length < want) {
      const f = queue.filter((g) => !sent.includes(g) && left.get(g.wave) > 1)
        .sort((a, b) => left.get(b.wave) - left.get(a.wave))[0];
      if (!f) break;
      sent.push(f); left.set(f.wave, left.get(f.wave) - 1);
    }
    if (!sent.length) continue;
    const id = 'front-' + lane.id;
    sites.push({ id, name: lane.name + '敌营', kind: 'camp', at: [...at], purse: front.purse || 0, lane: lane.id, front: true });
    // Outward: the road runs on to the thing kept, they face it in a loose ring.
    const home = lane.path.at(-1), yaw = Math.atan2(home[0] - at[0], home[1] - at[1]) * 180 / Math.PI;
    sent.forEach((f, i) => {
      const a = i * 2.4, r = i ? 2.3 + i * .35 : 0;
      pieces.push({ kind: 'foe', id: 'van-' + f.id, type: f.type, at: [at[0] + Math.cos(a) * r, 0, at[1] + Math.sin(a) * r], ground: true,
        yaw, front: true, site: id, stands: f.id,
        // Resting by the road, not storming the line: front.ease of their blows by night.
        drill: { ...f.drill, dmgMul: (f.drill?.dmgMul ?? 1) * (front.ease ?? 1) } });
    });
  }
  return { sites, pieces };
}
