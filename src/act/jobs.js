// What comes first. Everybody in a camp game has a short list of things to do, in the order they matter to them: the
// first one there is anything to do about is what they do, and when something higher up comes up they drop the rest.
// One rule for all sides:
//   a raider     what it goes for (AIMS), by the plan of its wave: level.line.squad.plans
//   a companion  what it sees to at home (TASKS), in an order the player sets, kept with the individual (record.tasks)
//   a neighbour  indoors while a raid is on, whoever comes to the door, then its own work (CHORES, mods/homes.js)
// Data and pure functions; whoever uses them does the walking.

export const AIMS = {
  guns: { name: '箭塔', is: (t) => !!t.def?.shoots },
  walls: { name: '墙和门', is: (t) => !!(t.def?.edge || t.def?.gate || t.def?.cover) },
  works: { name: '别的工事', is: (t) => !!t.def && !t.def.shoots },
  people: { name: '人和伙伴', is: (t) => !!t.ch },
  fire: { name: '营火', is: (t, heart) => t === heart },
};
export const TASKS = { fight: '迎敌', heal: '养伤', haul: '捡战利品', mend: '修工事' };
export const CHORES = ['shelter', 'serve', 'mend', 'work'];

/** The first of the list there is something to do about: can(id) says so (and may begin it). */
export const firstOf = (order, can) => order.find((id) => can(id)) ?? null;

/** A whole list out of a kept or broken one: what it names, then what it left out, as it stands in all. */
export function orderOf(kept, all) {
  const known = Object.keys(all), named = [...new Set(Array.isArray(kept) ? kept : [])].filter((id) => known.includes(id));
  return [...named, ...known.filter((id) => !named.includes(id))];
}
export const toFront = (order, id) => [id, ...order.filter((o) => o !== id)];

/** The plan wave n of this night goes by, or null. They take turns, so no two waves running want the same thing. */
export function planOf(plans, cycle = 0, n = 0) {
  return plans?.length ? plans[(Math.max(0, cycle) + Math.max(0, n)) % plans.length] : null;
}
/** Its list for one soldier, by what kind of soldier it is. */
export const aimsOf = (plan, role) => plan ? plan.by?.[role] || plan.first : null;
/** How early a thing stands in the list (0: first), or its length when it is not in it at all. */
export function rankIn(aims, t, heart = null) {
  if (!aims) return 0;
  // A gate that shoots is a tower; the fire is only ever the fire.
  const i = aims.findIndex((id) => id === 'fire' ? t === heart : t !== heart && AIMS[id]?.is(t, heart));
  return i < 0 ? aims.length : i;
}

export function checkPlans(plans) {
  const bad = [], ids = new Set();
  if (plans == null) return bad;
  if (!Array.isArray(plans) || !plans.length) return ['部队的打法（plans）要写成列表'];
  const list = (a, where) => { if (!Array.isArray(a) || !a.length || a.some((id) => !Object.hasOwn(AIMS, id)) || new Set(a).size !== a.length) bad.push(where + '：先后顺序只能从 ' + Object.keys(AIMS).join('、') + ' 里排，不重复'); };
  for (const p of plans) {
    if (!p?.id || !p.name || ids.has(p.id)) { bad.push('每种打法要有自己的编号和名字'); continue; }
    ids.add(p.id);
    list(p.first, '打法 ' + p.name);
    for (const [role, a] of Object.entries(p.by || {})) list(a, '打法 ' + p.name + ' 的 ' + role);
  }
  return bad;
}
