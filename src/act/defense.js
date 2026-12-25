// A paused inspection of the camp. No spending, spawning, or advancing a wave here.
// Cut the route at the point where walkers stop to bite the beacon. The lines
// describe the announced roads, not a promise of hits on moving targets.
import { footOf, withChange, stationDef } from './place.js';

function interval(a, b, x, z, r) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const len2 = dx * dx + dz * dz;
  if (!len2) return null;
  const t = ((x - a[0]) * dx + (z - a[1]) * dz) / len2;
  const d2 = (x - a[0] - t * dx) ** 2 + (z - a[1] - t * dz) ** 2;
  if (d2 >= r * r) return null;
  const half = Math.sqrt((r * r - d2) / len2);
  const lo = Math.max(t - half, 0), hi = Math.min(t + half, 1);
  return lo < hi ? [lo, hi] : null;
}
const along = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

export function coveredRoads(lanes, [gx, , gz], stop, [x, , z], r) {
  const roads = [];
  for (const lane of lanes) {
    const segments = [];
    const path = [...lane.path, [gx, gz]];
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      const end = interval(a, b, gx, gz, stop);
      const cut = interval(a, b, x, z, r);
      const hi = cut && Math.min(cut[1], end?.[0] ?? 1);
      if (cut && cut[0] < hi) segments.push([along(a, b, cut[0]), along(a, b, hi)]);
      if (end) break;
    }
    if (segments.length) roads.push({ name: lane.name || lane.id, segments });
  }
  return roads;
}

export function fortMark(d) {
  if (d.contract) return 'bow';
  if(d.spikes || d.edge)return 'wall';
  if (d.shoots?.lob) return 'pierce';
  if (d.shoots) return d.shoots.pierce ? 'pierce' : 'bolt';
  return d.slows ? 'frost' : d.fire ? 'fire' : 'wall';
}
function effect(d, prev) {
  const delta = (a, b) => a != null && a !== b ? a + ' → ' + b : b;
  const s = d.shoots, old = prev?.shoots;
  if (s?.lob) return `${delta(old?.dmg, s.dmg)} 点范围伤害 · ${s.min} 米外才够得着 · 先砸敌人的投石机`;
  if (s) return `${delta(old?.dmg, s.dmg)} 点${s.pierce ? '穿甲' : '伤害'} · ${delta(old?.every, s.every)} 秒一发`;
  if(d.edge)return `耐久 ${delta(prev?.hp, d.hp)} · ${d.gate ? '自己人能过，敌人得啃开' : '点两下拉一道，自家的箭能越过'}`;
  if(d.drum)return '夜里走近擂鼓：弩塔加速，伙伴一起出击';
  if(d.bed)return '靠近互动 · 睡一觉全恢复';
  if(d.nurse)return '每 '+d.nurse.every+' 秒治疗最虚弱的队员';
  if(d.spikes)return '踩中受伤 · 减速并中断冲锋';
  if (d.slows) return `地面移速降至 ${Math.round(d.slows.by * 100)}% · 持续 ${d.slows.secs} 秒`+(d.prime==='ice'?' · 冻结水洼':'');
  if (d.fire) return `每秒 ${delta(prev?.fire?.dps, d.fire.dps)} 点灼烧 · 可破棘盾`+(d.prime==='fire'?' · 点燃油迹':'');
  if (d.blocks) return `耐久 ${delta(prev?.hp, d.hp)} · ${d.way === 'around' ? '迫使地面敌人绕行' : '挡住地面敌人'}`;
  return d.about || '';
}
const radius = d => d.spikes ? 0 : d.nurse?.r || d.shoots?.r || d.slows?.r || d.fire?.r || d.range || 0;

// Each row describes an outcome. Its buttons still address the original
// ordered actions, including the material alternative and keyboard bindings.
export function inspectPost({ site, actions, builds, units, placer, gold, bag, stock, lanes, guard, stop, incoming, posts, supplyPlace, tooFar, arrange }) {
  const t = site.thing, at = t?.at || site.place.at;
  const rows = [];
  const plan = { at, rows, gold, incoming, arrange: arrange && !t?.def.edge, turn: placer.cell ? 90 : 45, yaw:t?.yaw ?? site.place?.yaw ?? 0, turned:site.turned, ground: !t, confirm: !!site.confirm,
    title: t ? t.def.name : site.place.name,
    post: t && posts.find(p => p.id === t.spot)?.name,
    health: t ? `${t.lv + 1} 级 · 耐久 ${Math.ceil(t.hp)}/${t.hpMax}` : '' };
  const row = (d, prev, unit = false) => {
    const r = radius(d);
    const result = { name: d.name, span:d.span, edge:!!d.edge, parts: d.parts, model: unit ? d.model : null, r, prev: prev && radius(prev), foot: footOf(d), mark: unit ? 'paw' : fortMark(d),
      effect: unit ? d.about : effect(d, prev), pay: [],
      roads: r ? coveredRoads(lanes, guard.at, stop, at, r) : [] };
    return result;
  };
  function price(i, cost, item, n = 1) {
    const have = item && bag.count(item);
    const missing = item && have < n;
    const short = Math.max(0, cost - gold);
    const label = item && bag.def(item).name;
    const source = missing && supplyPlace?.(item);
    return { i, cost, item: label, n, have,
      reason: [missing && ('缺' + label + (source ? ' · 可去' + source : '')), short && ('差 ' + short + ' 金')].filter(Boolean).join(' · ') };
  }
  if (!t) {
    for (const [i, d] of [...builds, ...units].entries()) {
      const unit = i >= builds.length;
      const r = row(d, null, unit);
      const p = price(i, d.cost || 0, d.contract);
      if (d.edge) { r.pay.push({ ...p, each: !d.gate }); rows.push(r); continue; } // (it is laid along lines, not in this square)
      const check = placer.can(unit ? stationDef(d) : d, site.place, { pay: false });
      if (!check.ok) p.reason = check.why[0];
      else if(!unit && tooFar?.(d,site.place))p.reason=tooFar(d,site.place);
      r.pay.push(p);
      rows.push(r);
    }
  } else {
    plan.current = row(t.def);
    const ways = placer.waysOf(t);
    plan.fork = ways.length > 1;
    if (stock && ways.length) plan.material = { name: bag.def(stock.item).name, count: bag.count(stock.item) };
    for (const [i, o] of actions.entries()) {
      if (o.do === 'remove') { plan.remove = { i, back: o.back }; continue; }
      const r = rows[o.way] ??= row(withChange(t.def, ways[o.way]), t.def);
      if (o.row?.length > 1) r.effect += ' · 整道 ' + o.row.length + ' 段';
      const p = o.material ? price(i, 0, stock.item, stock.n) : price(i, o.cost);
      if (o.material && p.reason) plan.material.reason = p.reason;
      r.pay.push(p);
    }
  }
  return plan;
}
