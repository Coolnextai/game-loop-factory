// The design tab: what the model designed for this game (its design.json), and what the
// automated checks measured on the built game. Everything the model wrote goes in as text.
const KEYS = { a: 'Space', b: 'J', x: 'K', y: 'L' };

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}
const str = (v) => (typeof v === 'string' ? v.trim() : '');
const list = (v) => (Array.isArray(v) ? v.filter(Boolean) : []);

function section(root, title, ...nodes) {
  const items = nodes.filter(Boolean);
  if (!items.length) return;
  const s = el('section', 'dsec');
  s.append(el('h3', null, title), ...items);
  root.append(s);
}
const para = (text, cls) => (str(text) ? el('p', cls, str(text)) : null);
// a list of { head, body } lines
function lines(items) {
  const rows = items.filter((r) => r && (str(r.head) || str(r.body)));
  if (!rows.length) return null;
  const ul = el('ul', 'dlist');
  for (const r of rows) {
    const li = el('li');
    if (str(r.head)) li.append(el('b', null, r.head));
    if (str(r.tag)) li.append(el('span', 'dtag', r.tag));
    if (str(r.body)) li.append(el('span', null, (str(r.head) ? '：' : '') + r.body));
    ul.append(li);
  }
  return ul;
}
// "a: hold (tap ...)" -> "按住 Space（tap ...）"
function inputText(input) {
  const m = /^\s*([abxy])\s*:\s*(.*)$/i.exec(str(input));
  if (!m) return str(input);
  const key = KEYS[m[1].toLowerCase()];
  const how = m[2].replace(/^hold\b/i, '按住').replace(/^press\b/i, '按').replace(/^tap\b/i, '点按').replace(/\bin the air\b/i, '在空中').replace(/\bnear\b/i, '靠近');
  return `${key} · ${how}`;
}

/** Fills root with the design: the openworld and adventure3d shapes, whichever fields exist. */
export function renderDesign(root, d) {
  root.replaceChildren();
  if (!d || typeof d !== 'object') return false;
  section(root, '一句话', para(d.pitch, 'lead'), para(d.fantasy && `你是：${d.fantasy}`));
  section(root, '这个世界和我们的世界哪里不一样', para(d.premise));
  section(root, '跑遍全图的系统', lines(list(d.core).map((c) => ({ head: c.name || c.id, body: c.rule }))));
  section(root, '动作', lines(list(d.verbs).map((v) => ({ head: v.name || v.id, tag: inputText(v.input), body: v.does }))));
  section(root, '组合', lines(list(d.combos).map((c) => ({ head: c.name, body: c.how }))));
  section(root, '资源', lines(list(d.resources).map((r) => ({ head: r.name || r.id, tag: r.max != null ? `最多 ${r.max}` : '', body: r.regen }))));
  section(root, '群落', lines(list(d.biomes || d.regions).map((b) => ({ head: b.name || b.id, body: [b.feel, b.terrain].map(str).filter(Boolean).join('；') }))));
  section(root, '地方', lines(list(d.sites).map((s) => ({ head: s.name || s.id, tag: s.count ? `${s.count} 处` : '', body: s.holds || s.looks }))));
  section(root, '住在这里的', lines(list(d.inhabitants || d.actors).map((a) => ({ head: a.name || a.id, tag: a.hostile ? '敌对' : '', body: a.routine || a.does }))));
  section(root, '世界自己会发生的事', lines(list(d.events).map((e) => ({ head: e.name || e.id, tag: str(e.every), body: e.what }))));
  section(root, '能找到的东西', lines(list(d.finds).map((f) => ({ head: f.name || f.id, body: [f.gives, f.where && `在${f.where}`].map(str).filter(Boolean).join('；') }))));
  if (d.goal && typeof d.goal === 'object') {
    section(root, '远处的目标', para(d.goal.label, 'lead'), lines(list(d.goal.approaches).map((a) => ({ body: typeof a === 'string' ? a : JSON.stringify(a) }))));
  }
  section(root, '失败', para(d.failure));
  section(root, '换皮检查：换个题材还成立吗', para(d.reskin));
  section(root, '和别的游戏不同在哪', para(d.distinct));
  return root.childElementCount > 0;
}

const pct = (x) => `${Math.round(x * 1000) / 10}%`;
/** The automated checks' numbers on the built game, in words. */
export function renderChecks(root, c, d) {
  const verbName = Object.fromEntries(list(d?.verbs).map((v) => [v.id, v.name || v.id]));
  if (!c || typeof c !== 'object') return;
  const rows = [];
  const w = c.world;
  if (w) rows.push({ head: '世界', body: [w.sizeM && `${w.sizeM[0]} × ${w.sizeM[1]} 米`, w.landHa && `陆地 ${w.landHa} 公顷`, w.biomes && `${w.biomes} 个群落`, w.objects && `${w.objects} 个物件（${w.kinds} 种）`, w.places && `${w.places} 个地方`, w.landmarks && `${w.landmarks} 个地标`].filter(Boolean).join(' · ') });
  const r = c.reach;
  if (Array.isArray(r)) {
    // a small adventure world: the objectives every route check reached
    const label = Object.fromEntries(list(d?.objectives).map((o) => [o.id, o.label || o.id]));
    rows.push({ head: '走得到', body: r.length ? `${r.length} 个目标都有路：${r.map((id) => label[id] || id).join('、')}` : '无' });
  } else if (r) rows.push({ head: '走得到', body: [r.landShare != null && `陆地 ${pct(r.landShare)}`, r.places && `地方 ${r.places}`, r.directions && `${r.directions} 个方向`, r.goal === false ? '远处目标：分析认为走不到（规则造的路不算）' : r.goal === true ? '远处目标走得到' : ''].filter(Boolean).join(' · ') });
  if (c.density) rows.push({ head: '地方的密度', body: `随便站在哪，到最近的地方：中位 ${c.density.medianM} 米，九成在 ${c.density.p90M} 米内` });
  if (c.horizon) rows.push({ head: '地平线', body: `${pct(c.horizon.share)} 的位置看得见至少一个地标` });
  if (c.alive) rows.push({ head: '放着不动 5 分钟', body: `${c.alive.eventTypes} 种世界事件，${c.alive.entitiesMoved} 个东西在动` });
  if (c.seeker?.seconds) rows.push({ head: '找目标的机器人', body: `玩 ${Math.round(c.seeker.seconds / 60)} 分钟，完成 ${c.seeker.objectivesDone} 个目标` });
  if (Array.isArray(c.wanderer)) rows.push({ head: '漫游者', body: `两个只朝看得见的地方走的机器人，各找到 ${c.wanderer.join('、')} 个地方` });
  const sw = c.straight;
  if (sw && sw.tried != null) rows.push({ head: '朝地标直走', body: `从出生点朝最近的 ${sw.tried} 个地标直走（推墙、卡住就跳），走到 ${sw.reached} 个${sw.goal ? `；朝远处目标直走${sw.goal.reached ? `走到了（${sw.goal.seconds} 秒）` : `走不到，停在离出生点 ${sw.goal.walkedM} 米处（要绕路或用这个世界的动作）`}` : ''}` });
  const m = c.movement;
  if (m) rows.push({ head: '移动（探针实测）', body: [m.speed && `速度 ${m.speed} 米/秒`, m.climb != null && `能爬上 ${m.climb} 米`, m.gap && m.gap['0'] != null && `平地跳过 ${m.gap['0']} 米宽的沟`, m.swim ? '会游泳' : '不会游泳'].filter(Boolean).join(' · ') });
  // the hero kit (openworld/2): foes, a one-on-one fight, foes within reach, weapons
  const FOE = { brute: '莽汉', skirmisher: '游击', archer: '射手', beast: '野兽' };
  const WEAPON = { fist: '拳', blade: '刀', spear: '矛', staff: '杖', heavy: '锤', bow: '弓' };
  if (c.foes) rows.push({ head: '敌人', body: `${c.foes.count} 个，${list(c.foes.types).map((t) => FOE[t] || t).join('、')}` });
  const f = c.fight;
  if (f) {
    const plain = f.downAfterS != null ? `${f.downAfterS} 秒打倒` : f.knockedDown ? '被它打倒了' : '一分钟没打倒';
    const sk = f.skilled;
    const skilled = sk ? `；会格挡的测试玩家${sk.downAfterS != null ? ` ${sk.downAfterS} 秒打倒` : sk.knockedDown ? '被打倒' : '一分钟没打倒'}，弹开 ${sk.parries} 次、重击 ${sk.heavyBlows} 次、挨了 ${sk.hitsTaken} 下` : '';
    rows.push({ head: '一对一', body: `离出生点最近的${f.target}：只会翻滚和砍的测试玩家${plain}${f.unwarnedHits ? `，有 ${f.unwarnedHits} 下没有前摇` : ''}${skilled}` });
  }
  if (c.foeReach) rows.push({ head: '敌人够得着', body: c.foeReach.unreachable ? `${c.foeReach.foes} 个里有 ${c.foeReach.unreachable} 个站在主角到不了一刀之内的地方` : `${c.foeReach.foes} 个都在主角走得到、爬得上的地方` });
  if (c.gear) rows.push({ head: '兵器', body: `开局带的、地上的、敌人掉的一共 ${c.gear.weapons} 件，${list(c.gear.types).map((t) => WEAPON[t] || t).join('、')}；地上放着 ${c.gear.loot} 件东西` });
  if (Array.isArray(c.verbs)) rows.push({ head: '玩的时候用到的动作', body: c.verbs.map((v) => verbName[v] || v).join('、') || '无' });
  if (c.perf != null) rows.push({ head: '速度', body: `每帧规则耗时（95%）${c.perf} 毫秒` });
  if (c.browser != null) rows.push({ head: '浏览器检查', body: c.browser ? '通过' : '没做' });
  section(root, '自动检查量到的（构建后在沙箱里跑出来的数）', lines(rows));
}
