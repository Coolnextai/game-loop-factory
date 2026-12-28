// What a work can actually offer, independent of the generator's self-report.
// These findings never assign a fun score or adjust the author's game.
import { allExperiences, nextWords, selectedExperiences } from './plays.js';
import { SPOT_KINDS } from './level.js';
import { BEHAVE } from './behave.js';
import { PETS } from './crew.js';
import { BUTTONS } from './actions.js';

const result = (status, fact, basis = '配置') => ({ status, fact, basis });
const missing = (fact) => result('unknown', fact, '未实测');
const pieces = (s) => s.pieces || [];
const wild = (s) => pieces(s).filter((p) => p.pet);
const survival = (rows) => rows.filter((r) => r.held).length;
const full = (rows, hp) => rows.findIndex((r) => !r.held || r.guard < hp);
const run = '试跑';
const comparison = '同版对照';

function explore(s) {
  const area = pieces(s).find((p) => p.kind === 'terrain')?.size;
  // Only count declared points of interaction. A spawner, a post on the
  // defence line and a hill do not in themselves offer another activity.
  const stops = pieces(s).filter((p) => SPOT_KINDS.has(p.kind) && !['post', 'spawner'].includes(p.kind) && p.phase !== 'night');
  const activities = stops.filter((p) => p.kind !== 'sign');
  const places = area ? area.join(' × ') + ' 米，' : '';
  if (!wild(s).length) return result('gap', '这张地图没有可寻找的野生伙伴。');
  const report = !stops.length ? '没找到其他可交互地点。'
    : !activities.length ? '只找到路牌。' : '另有 ' + activities.length + ' 处可能的活动，尚未验证是否值得绕路。';
  return result(activities.length ? 'observed' : 'risk', places + wild(s).length + ' 只野生伙伴。除布防和出兵点外，' + report);
}

// The first nearby interaction and the scripted retry are different events.
// A chosen instant start is valid. Only the requested pursuit needs a decision.
function approach(s, { visit }) {
  const o = visit?.opening;
  if (!o) return missing('待从出生点核对第一次接触。');
  if (o.direct) return result('risk', '开场原地按一次互动就收下了' + (visit.contact?.name || o.id)
    + '。另找清醒目标不能证明这一次经历了接近和反应。', run);
  const a = o.attempt;
  if (!a?.joinedAt) return missing('首次接近未完成，不能判断收服过程。');
  return result(a.asleep || !a.movement ? 'risk' : 'observed', '先遇见' + a.name + '，接近至入队期间目标累计移动 '
    + a.movement + ' 米，' + (a.asleep ? '起初在睡觉。' : '起初清醒。') + '路线预知位置。', run);
}

function petContact(s, { visit }) {
  const c = visit?.contact;
  if (!c) return missing('待从近处对入队的那一只下令。');
  const ok = c.prompt && c.label === c.name && c.opened === c.id && c.title?.includes(c.name);
  return result(ok ? 'observed' : 'gap', ok ? '走近' + c.name + '，看到「' + c.prompt + '」，互动打开同一个体的详情。'
    : '入队后未能从身边的提示打开对应个体。', run);
}

function waitHere(s, { visit }) {
  if (!visit?.contact) return missing('待入队后试原地等候。');
  const w = visit.wait;
  if (!w || w.id !== visit.contact.id || !w.waiting || w.post) return result('gap', '未能让这只伙伴在塔位以外原地等候。', run);
  const fact = '人宠相距 ' + w.separation + ' 米，伙伴偏移 ' + w.drift + ' 米。';
  if (!w.recalled || !w.returned) return result('gap', fact + '未能通过伙伴页召回同一只。', run);
  if (w.drift > BEHAVE.near) return result('gap', fact + '已离开等候位置。', run);
  if (!(w.separation > BEHAVE.followNear)) return missing(fact + '未走出交互范围。');
  return result('observed', fact + '召回后它回到身边。', run);
}

function petFight(s, { visit }) {
  const f = visit?.fight;
  if (!f) return missing('还未遇到下一个清醒目标。');
  const h = f.hit;
  if (f.id !== visit.contact?.id || h?.by !== 'ally:' + f.id || h.to !== f.opponent || !(h.dmg > 0))
    return missing('这条路线没有记录到该伙伴对目标造成的实际伤害。');
  return result('observed', visit.contact.name + '用 ' + h.skill + ' 命中另一只野生伙伴，实伤 ' + +h.dmg.toFixed(2) + '。', run);
}

function capture(s, { journey, retry }) {
  const target = (retry || journey)?.timeline?.find((e) => e.retry?.seconds != null);
  if (!target) return missing('还没测到失手后再次打晕需要的代价。');
  const r = target.retry;
  const setup = target.firstDazedAt == null ? '' : '开局 ' + target.firstDazedAt + ' 秒首次打晕，故意错过收服。';
  return result(r.hits === 1 ? 'risk' : 'observed', setup + target.name + '醒来时剩 ' + r.hp + ' 血，距人 ' + r.distance
    + ' 米。立即追赶，' + r.hits + ' 次命中，' + r.seconds + ' 秒后再次打晕。', run);
}

function inventory(s, { journey }) {
  const m = journey?.management;
  if (!m) return s.items?.length ? missing('已定义物品，随身管理入口还需实测。') : result('gap', '物品目录为空，这一关没有人物背包。');
  const held = m.weapon && !m.equipped ? '战斗用' + m.weapon + '，装备栏中没有这件武器。' : '';
  return result(m.hasBag && m.action === 'bag' && !held ? 'observed' : 'gap',
    BUTTONS.bag.show + ' 键' + (m.label ? '打开' + m.label : '没有操作') + '。' + (m.hasBag ? '' : '没有人物背包。') + held, run);
}

// Check the same title, about and button text that the choice HUD renders.
// Look for the player's actual information, not the existence of a menu.
function profile(s, { journey }) {
  const m = journey?.management;
  if (!journey?.caught || !m) return missing('待入队后关闭提示，再从伙伴入口查看。');
  const d = m.detail;
  if (!d) return result('gap', '入队后，从伙伴入口没能重新打开这只伙伴的资料。', run);
  const fields = [['生命', /\d+\s*\/\s*\d+\s*血|生命\s*\d/], ['经验', /经验\s*\d/],
    ['当前伤害', /当前伤害\s*\d/], ['出手间隔', /秒一次|间隔\s*\d/]];
  const absent = []; const buried = new Map();
  for (const [name, pattern] of fields) {
    if (pattern.test(d.title + ' ' + d.about)) continue;
    const action = d.options?.find((o) => pattern.test(o.text) && !/^(学会|换用)/.test(o.name));
    if (!action) absent.push(name);
    else buried.set(action.name, [...(buried.get(action.name) || []), name]);
  }
  const facts = [...buried].map(([button, names]) => names.join('、') + '在「' + button + '」的说明里');
  if (absent.length) facts.push('未找到当前' + absent.join('、'));
  return result(facts.length ? 'gap' : 'observed', facts.length ? '重开资料，' + facts.join('，') + '。' : '重开后可以直接查看生命、经验、伤害和出手间隔。', run);
}

function practiceResult(camp, rows, effect, fight) {
  const lines = [];
  let changed = false;
  for (const alone of [true, false]) {
    const find = (choice) => rows.find((r) => r.partnerOnly === alone && r.choice === choice);
    const keep = find('keep'), paid = find('train'), learn = find('learn');
    const same = (r) => r && !r.stop && r.joined && Number.isFinite(r.seconds) && r.seconds > 0
      && Number.isInteger(r.hits) && r.hits > 0 && r.id === fight?.id
      && r.opponent === fight?.opponent && r.target === r.opponent && r.gold === keep?.gold;
    const hit = (r) => r.hit?.by === 'ally:' + r.id && r.hit.to === r.target && r.hit.skill === r.skill && r.hit.dmg > 0;
    if (![keep, paid].every(same) || (alone && ![keep, paid].every(hit)))
      return missing(effect + '未完成同一只伙伴、同一目标的留钱与培养对照。');
    if (keep.spent !== 0 || paid.spent !== (camp.pets.cost ?? PETS.cost) || !(paid.lv > keep.lv) || paid.skill !== keep.skill)
      return result('gap', effect + '培养的支出、等级或原有招式与对照不符。', comparison);
    changed ||= paid.hits !== keep.hits || paid.seconds !== keep.seconds || paid.heroHp !== keep.heroHp;
    const show = (r) => r.hits + ' 击、' + r.seconds + ' 秒';
    const other = !learn ? '' : same(learn) && learn.spent > 0 && learn.skill !== keep.skill && (!alone || hit(learn))
      ? '，花 ' + learn.spent + ' 金学' + learn.move + '后 ' + show(learn) : '，学招未完成同场对照';
    lines.push((alone ? '人物不出手' : '人物也攻击') + '，对付' + keep.name + '，留钱 ' + show(keep)
      + '，培养 ' + show(paid) + other + '。');
  }
  return result(changed ? 'observed' : 'risk', effect + '从入队后出发到打晕下一只，计入路程。' + lines.join(''), comparison);
}

function training(s, { baseline, trained, journey, retry, practice, visit }) {
  if (!s.pets || !wild(s).length) return result('gap', '没有可以带走并培养的对象。');
  const test = (retry || journey)?.management?.training;
  let effect = '';
  if (test) {
    const { available, before, after } = test;
    if (!available || !after) return result('gap', '没能从伙伴资料里完成一次培养。', run);
    if (after.lv > before.lv) {
      if (['hpMax', 'dmg', 'every'].every((k) => before[k] === after[k]))
        return result('gap', '等级升了，生命上限、伤害和出手间隔都没变。', run);
      effect = '试花 ' + (before.gold - after.gold) + ' 金，生命上限 ' + before.hpMax + '→' + after.hpMax
        + '，伤害 ' + +before.dmg.toFixed(2) + '→' + +after.dmg.toFixed(2) + '。';
    }
  }
  const unit = baseline?.at(-1)?.pet;
  const paid = trained?.at(-1)?.pet;
  if (unit && paid?.id === unit.id && paid.training && baseline.every((r) => r.pet?.training === 0 && !r.pet.learned.length)) {
    const spent = trained.reduce((n, r) => n + (r.spent.pets || 0), 0);
    const same = survival(baseline) === survival(trained);
    const diff = baseline.filter((r, i) => trained[i] && r.guard !== trained[i].guard).map((r) => r.night);
    const effects = diff.length ? '第 ' + diff.join('、') + ' 夜守点余血有差别。' : '共同打过的夜晚，守点余血相同。';
    return result(same && unit.lv > 1 ? 'risk' : 'observed', effect + unit.name + '只靠出战，守住 '
      + survival(baseline) + ' 夜，末次 ' + unit.lv + ' 级。另一路累计花 ' + spent + ' 金培养，守住 '
      + survival(trained) + ' 夜，末次 ' + paid.lv + ' 级。' + effects, comparison);
  }
  if (!effect) return missing('待对照主动培养和只带着出战。');
  if (practice) return practiceResult(s, practice, effect, visit?.fight);
  return result('risk', effect + '出战也能升级，还要比较不花这笔钱会怎样。', run);
}

function together(s, { towers, baseline }) {
  if (s.parts?.defences === false) {
    const first = baseline?.[0];
    if (!first?.pet?.post || !first.pet.hits) return missing('已关防御设施，待核对伙伴驻守和实际命中。');
    return result('observed', first.pet.name + '首夜驻守，命中 ' + first.pet.hits + ' 次。', run);
  }
  if (!towers?.length || !baseline?.length || !baseline[0].pet) return missing('还没对照只建塔和带伙伴驻守。');
  return result(survival(towers) === survival(baseline) ? 'risk' : 'observed', '主角不出手。只用塔守住 ' + survival(towers)
    + ' 夜，换一个位置给伙伴守住 ' + survival(baseline) + ' 夜。两种安排的收入和花费会不同。', comparison);
}

function defence(s, { towers, baseline }) {
  const lanes = s.line?.lanes?.length || 0;
  if (!s.line?.guard || !lanes) return result('gap', '缺守点或进攻路线。');
  if (s.parts?.defences === false) {
    if (s.line.builds?.length || baseline?.some(r => r.put || r.spent?.build || r.spent?.upgrade))
      return result('gap', '已关防御设施，仍有可建造的设施或花费。');
    const fact = lanes + ' 条来路，已关防御设施。';
    return baseline?.length ? result('observed', fact + '首夜守点剩 ' + baseline[0].guard + '/' + s.line.guard.hp + ' 血。', run)
      : missing(fact + '待实际守夜。');
  }
  if (!towers?.length) return missing(lanes + ' 条来路。还要试主角不出手，单靠建塔能守多久。');
  const r = towers[0];
  return result(r.held && r.guard === s.line.guard.hp ? 'risk' : 'observed',
    '主角原地不打，只建塔和升塔。首夜' + (r.held ? '守住' : '未守住') + '，守点剩 ' + r.guard + '/' + s.line.guard.hp + ' 血。', run);
}

function nextNight(s, { towers, nights, baseline }) {
  const rows = s.parts?.defences === false ? baseline : towers || nights;
  if (!s.line?.guard) return result('gap', '缺少守点。');
  const next = nextWords(s, 0, { unit: '夜' });
  const same = !s.grow?.next && !next.some((x) => /^(新敌人|能用上新的)/.test(x));
  const setup = same ? (next.length ? '第二夜预告为数值变化，' + next.join('，') + '。' : '未发现第二夜的新预告。') : '';
  if (!rows?.length || rows.length < 2 || !rows[0].held) return missing(setup + '待从首夜结算进入下一夜。');
  const n = full(rows, s.line.guard.hp);
  const count = n < 0 ? rows.length : n;
  const last = rows.at(-1);
  const where = s.parts?.defences === false ? '关闭设施后' : towers ? '只用塔和结算强化' : '工坊试守路线';
  return result(count > 0 && same ? 'risk' : 'observed', setup + where + '，'
    + (count ? '开头连续 ' + count + ' 夜守点满血' : '首夜守点受损')
    + (last.held ? '。' : '，第 ' + last.night + ' 夜未守住。'), run);
}

export const observations = { explore, approach, capture, petContact, waitHere, petFight, inventory, profile, training, together, defence, nextNight };

// Keep explicit requirements independent of what a model happened to emit.
// An author can still choose a compact game or an easy catch. A missing
// observation is never promoted to a success or a failed simulation.
export function reviewExperience(s, evidence = {}, { expected = [], before } = {}) {
  const selected = selectedExperiences(s);
  const ids = new Set(selected.map((m) => m.id));
  const items = selected.map(({ id, name, ask }) => {
    const item = { id, name, ask, expected: expected.includes(id) };
    // A diagnostic is never a reason to ask a paid provider to rewrite a work.
    // A failed probe remains unverified and blocks qualification.
    try { return { ...item, ...(observations[id]?.(s, evidence) || missing('尚无对应的检查。')) }; }
    catch { return { ...item, ...missing('这项检查未完成，需单独复核。') }; }
  });
  for (const id of new Set(expected)) if (!ids.has(id)) {
    const moment = allExperiences().find((e) => e.id === id);
    if (!moment) throw new Error('未知的玩家经历 ' + id);
    items.push({ id, name: moment.name, ask: moment.ask, expected: true, ...result('gap', '选定的经历没有接入这份作品。') });
  }
  const changes = [];
  if (s.invention) {
    for (const [i,r] of s.invention.rules.entries()) items.push({id:'action-'+i,name:r.name,
      ask:'在「'+r.at+'」试试'+r.on+'，看看下一步发生什么。',...missing((r.when?.length?'需要 '+r.when.join('、')+'。':'')+'效果 '+r.effects.join('、'))});
    if (before?.invention) {
      for (const r of before.invention.rules) if (!s.invention.rules.some(n=>n.name===r.name && n.at===r.at && n.on===r.on))
        changes.push('请核对「'+r.at+' · '+r.on+' · '+r.name+'」是否有意移除或改变触发方式。');
      if (JSON.stringify(before.invention.endings)!==JSON.stringify(s.invention.endings)) changes.push('这次修改改变了结局，请核对。');
    }
  }
  if (before) {
    const omitted = selectedExperiences(before).filter((m) => !ids.has(m.id));
    if (omitted.length) changes.push('修改后不再按「' + omitted.map((e) => e.name).join('、') + '」检查，请核对这是否是你的选择。');
    const old = before.line?.guard?.hp; const hp = s.line?.guard?.hp;
    if (old != null && hp != null && old !== hp) changes.push('守点生命从 ' + old + ' 改为 ' + hp + '。');
    if (before.start?.gold != null && s.start?.gold != null && before.start.gold !== s.start.gold)
      changes.push('开局金从 ' + before.start.gold + ' 改为 ' + s.start.gold + '。');
  }
  return { items, changes };
}
