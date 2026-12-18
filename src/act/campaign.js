// One game may have both gates (walk there and back) and later maps (begin a new run).
// Keep the existing save shape: the first map is camp and all other specs live in dungeons, keyed by file id.
export const levelsOf = (name, game) => ({ [name]: game.camp, ...game.dungeons });
export const gatesOf = (s) => (s.pieces || []).filter((p) => p.kind === 'gate' && p.to).map((p) => p.to);
export const levelId = (id) => typeof id === 'string' && /^[\w-]+$/.test(id) && !Object.hasOwn(Object.prototype, id);

/** The first playable night of each campaign map, for picking a preview and explaining what a map edit covers. */
export function campaignNights(name, game) {
  const levels = levelsOf(name, game);
  const result = [];
  const seen = new Set();
  for (let id = name, start = 1; levels[id] && !seen.has(id);) {
    seen.add(id);
    const spec = levels[id];
    const next = spec.grow?.next;
    const after = next && Math.max(start, next.at);
    result.push({ id, name: spec.title || spec.name || id, start, ...(next ? { end: after } : {}) });
    if (!next) break;
    start = after + 1;
    id = next.to;
  }
  return result;
}

/** Old edited games may contain only gates. Use their own data first and load only missing destinations. */
export async function gameOf(name, load, saved = null) {
  const camp = saved?.camp || await load(name);
  const dungeons = { ...saved?.dungeons };
  const seen = new Set([name]);
  const todo = [camp];
  while (todo.length) {
    const s = todo.pop();
    const refs = gatesOf(s);
    if (s.grow?.next) refs.push(s.grow.next.to);
    for (const id of refs) {
      if (seen.has(id)) continue;
      seen.add(id);
      if (!levelId(id)) throw new Error(`关卡编号不对：${id}`);
      try {
        const d = dungeons[id] || await load(id);
        if (!d) throw new Error('关卡不存在');
        dungeons[id] = d; todo.push(d);
      } catch (e) { throw new Error(`${s.title || s.name} 去不了 ${id}：${e.message}`); }
    }
  }
  return { camp, dungeons };
}

/** The map at the start of a night. Counts are global, one transition at most per win. */
export async function runMap(first, won, load) {
  let id = first; let passed = 0;
  const seen = new Set();
  while (passed < won) {
    if (seen.has(id)) throw new Error('换图形成循环：' + id);
    seen.add(id);
    const n = (await load(id)).grow?.next;
    if (!n || n.at > won) break;
    passed = Math.max(passed + 1, n.at);
    id = n.to;
  }
  return id;
}

export function checkLinks(levels) {
  const bad = new Set();
  const exists = (to) => levelId(to) && Object.hasOwn(levels, to) && levels[to];
  for (const [id, s] of Object.entries(levels)) {
    for (const to of gatesOf(s)) if (!exists(to)) bad.add(`${id} 的门通往不存在的关卡 ${to}`);
    const visited = new Set([id]);
    let from = id;
    while (levels[from]?.grow?.next) {
      const { to } = levels[from].grow.next;
      if (!exists(to)) { bad.add(`${from} 换图找不到下一关 ${to}`); break; }
      if (visited.has(to)) { bad.add(`换图形成循环：${[...visited, to].join(' → ')}`); break; }
      visited.add(to);
      from = to;
    }
    // Tree upgrades may target equipment introduced on a later map.
    const builds = new Set([...visited].flatMap((k) => (levels[k].line?.builds || []).map((b) => b.id)));
    for (const node of s.grow?.tree || []) for (const k of Object.keys(node.builds || {})) {
      if (k !== '*' && !builds.has(k)) bad.add(`${id} 的强化「${node.name}」找不到设施 ${k}`);
    }
    const next = levels[s.grow?.next?.to];
    if (next && s.pets) {
      for (const [type, d] of Object.entries(s.pets.kinds || {})) {
        const into = next.pets?.kinds?.[type];
        if (!into) { bad.add(`${id} 换图后缺少伙伴 ${type}`); continue; }
        const skills = new Set((into.skills || []).map((m) => m.id));
        for (const sk of d.skills || []) if (!skills.has(sk.id)) bad.add(`${id} 换图后 ${type} 学过的 ${sk.id} 会丢失`);
      }
      const origins = new Map((s.pieces || []).filter((p) => p.pet).map((p) => [p.id, p.type]));
      for (const p of next.pieces || []) if (p.pet && origins.has(p.id) && origins.get(p.id) !== p.type) bad.add(`${id} 换图后 ${p.id} 指向不同的伙伴`);
    }
    if (next && s.grow?.tree) {
      const ids = new Set((next.grow?.tree || []).map((n) => n.id));
      for (const node of s.grow.tree) if (!ids.has(node.id)) bad.add(`${id} 换图后不能继承强化 ${node.id}`);
    }
  }
  return [...bad];
}
