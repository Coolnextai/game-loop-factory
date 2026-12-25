// Individual records travel with a game. The map owns bodies, positions, current HP and orders.
// A wild piece's id is permanent within that game, its type selects a species in pets.kinds.
import { checkEncounters } from './pet-config.js';
import { TASKS, orderOf } from './jobs.js';
import { WAYS } from './ways.js';

export const PETS = { sight: 12, cost: 25, xpStep: 4, power: 0.25, advantage: 2, rest: 8, gift: 0 };
const TRAIT_KEYS = ['hp', 'dmg', 'speed', 'every', 'xp', 'work', 'feed', 'night', 'day', 'carry', 'patrol'];
const id = (s) => typeof s === 'string' && /^[\w-]+$/.test(s) && !Object.hasOwn(Object.prototype, s);
const words = (s) => typeof s === 'string' && !!s.trim();
const count = (n) => Number.isSafeInteger(n) && n >= 0;
const positive = (n) => Number.isFinite(n) && n > 0;
const list = (xs) => Array.isArray(xs) ? xs : [];

// Where a companion of a camp lives (pets.home): with the hero, on the rounds, at a bench, in its nest.
export const DUTIES = ['carry', 'patrol', 'work', 'rest'];

/**
 * What an individual was born with. The same animal always rolls the same, so a reload cannot reroll it.
 * cfg.traits: { <id>: { name, about, tone: 'good' | 'mixed' | 'bad', hp?, dmg?, speed?, every?, xp?, work?, feed?,
 * night?, day?, carry?, patrol?: multipliers }; the last four are of the blow, while that holds }.
 */
export function rollTraits(cfg, who, tier = 0) {
  const all = Object.keys(cfg.traits || {});
  if (!all.length) return [];
  let h = 2166136261;
  for (const c of who) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const next = () => { h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
  const n = 1 + (next() < 0.4 + tier * 0.15 ? 1 : 0) + (next() < 0.12 + tier * 0.12 ? 1 : 0);
  const out = [];
  while (out.length < Math.min(n, all.length)) {
    const left = all.filter((k) => !out.includes(k));
    // The rarer the animal, the seldomer it has only a flaw.
    const weigh = (k) => cfg.traits[k].tone === 'bad' ? 1 / (1 + tier) : 1;
    let at = next() * left.reduce((sum, k) => sum + weigh(k), 0);
    out.push(left.find((k) => (at -= weigh(k)) < 0) || left.at(-1));
  }
  return out;
}

// Only data crosses a checkpoint. Never carry a station, a target or the current map's collider.
export function cleanCrew(raw, kinds = null) {
  const known = (k) => id(k) && (!kinds || Object.hasOwn(kinds, k));
  const seen = new Set(list(raw?.seen).filter(known));
  const roster = []; const ids = new Set();
  for (const p of list(raw?.roster)) {
    if (!id(p?.id) || !known(p.type) || ids.has(p.id)) continue;
    const moves = kinds?.[p.type]?.skills;
    const learned = [...new Set(list(p.learned).filter((k) => id(k) && (!moves || moves.some((s) => s.id === k))))];
    const skill = id(p.skill) && (learned.includes(p.skill) || !moves || moves[0].id === p.skill) ? p.skill : moves?.[0]?.id;
    seen.add(p.type); ids.add(p.id);
    roster.push({ id: p.id, type: p.type, xp: count(p.xp) ? p.xp : 0, training: count(p.training) ? p.training : 0, learned, ...(skill ? { skill } : {}),
      ...(p.life===0 && !p.stored && Array.isArray(p.fallen) && p.fallen.length===3 &&
        p.fallen.every(n=>Number.isFinite(n) && Math.abs(n)<10000) ? {fallen:[...p.fallen]} : {}),
      ...(p.stored===true ? {stored:true} : {}),
      ...(DUTIES.includes(p.duty) ? {duty:p.duty} : {}),
      ...(list(p.traits).length ? {traits:[...new Set(p.traits.filter(id))].slice(0,3)} : {}),
      ...(count(p.washes) && p.washes ? {washes:p.washes} : {}),...(count(p.dull) && p.dull ? {dull:p.dull} : {}),
      ...(count(p.offer?.i) && id(p.offer.now) && p.offer.i<list(p.traits).length ? {offer:{i:p.offer.i,now:p.offer.now}} : {}),
      ...(count(p.day) ? {day:p.day} : {}),
      ...(id(p.job) ? {job:p.job} : {}),
      ...(list(p.tasks).length ? {tasks:orderOf(p.tasks,TASKS)} : {}),
      ...(count(p.star) && p.star ? {star:Math.min(3,p.star)} : {}),
      ...(Number.isFinite(p.life) && p.life>=0 ? {life:p.life} : {}),
      ...(Number.isFinite(p.recover) && p.recover>0 ? {recover:p.recover} : {}),
      ...(count(p.vigor) && p.vigor ? { vigor: p.vigor } : {}),
      ...(count(p.fang) && p.fang ? { fang: p.fang } : {}),
      ...(/^#[0-9a-f]{6}$/i.test(p.dye) ? { dye: p.dye } : {}) });
  }
  // Keep the result of this night for a reopened results screen. No targets,
  // stations or enemy ids can cross into another scene.
  const results = list(raw?.results).filter((e) => ids.has(e?.id) && count(e.hits) && count(e.assists))
    .map(({ id, hits, assists }) => ({ id, hits, assists }));
  return { seen: [...seen], roster, ...(results.length ? { results } : {}) };
}

export function checkPets(spec) {
  const cfg = spec.pets;
  const wild = list(spec.pieces).filter((p) => p?.pet);
  if (!cfg) return spec.plays?.includes('pets') || wild.length ? ['缺少伙伴图鉴 pets'] : [];
  const bad = checkEncounters(cfg, wild);
  if(cfg.assist && ![cfg.assist.range,cfg.assist.secs].every(positive))
    bad.push('同行协攻的追击距离和持续时间应为正数');
  if (cfg.collectOnly!=null && typeof cfg.collectOnly!=='boolean') bad.push('collectOnly 应为开关');
  const kinds = cfg.kinds || {};
  const data = { ...PETS, ...cfg };
  if(cfg.care && ![cfg.care.restRate,cfg.care.feed,cfg.care.revive].every(n=>positive(n)&&n<=1))
    bad.push('伙伴休整、喂食和倒地恢复比例应在 0 和 1 之间');
  if(cfg.capture){
    const {tiers}=cfg.capture;
    if(!list(tiers).length || tiers.some(t=>!words(t?.name)||!count(t.hits)||t.hits<1||
      t.hits>8||!positive(t.period)||!positive(t.width)||t.width>.5))
      bad.push('收服需要品质名、1 到 8 次命中、节奏周期和有效区间');
    if(Object.values(kinds).some(d=>!count(d?.tier)||!tiers?.[d.tier]))bad.push('伙伴品质与收服难度不对应');
  }
  if (!Object.keys(kinds).length || Array.isArray(kinds)) bad.push('图鉴要写有哪些种类（pets.kinds）');
  if (cfg.home) {
    const h = cfg.home;
    if (![h.beds, h.most, h.patrol, h.patrolMost, h.guard].every(positive) || !positive(h.star) || !list(h.rounds).length || !h.rounds.every((p) => list(p).length === 2 && p.every(Number.isFinite)))
      bad.push('营地伙伴要写住处（beds、most）、巡逻上限（patrol、patrolMost）、看守半径（guard）、合并加成（star）和巡逻点（rounds）');
  }
  for (const [k, t] of Object.entries(cfg.traits || {})) {
    if (!id(k) || !words(t?.name) || !words(t?.about) || !['good', 'mixed', 'bad'].includes(t?.tone)) bad.push(`词条 ${k} 要有名字、说明和好坏`);
    for (const [n, v] of Object.entries(t || {})) if (!['name', 'about', 'tone'].includes(n) && !(TRAIT_KEYS.includes(n) && positive(v))) bad.push(`词条 ${k} 的 ${n} 不认识或不是正数`);
  }
  if (!count(data.cost) || !data.cost || !count(data.xpStep) || !data.xpStep || !count(data.gift)) bad.push('培养费和升级经验要写正整数，初次入队奖励不能为负');
  if (cfg.growth) {
    const g = cfg.growth;
    if (![g.first, g.lesson, g.base, g.most, g.feeds].every((n) => count(n) && n > 0) || !count(g.more) || g.most < g.base || ![g.dmg, g.hp, g.work, g.feed].every(positive))
      bad.push('伙伴成长（growth）要写第一级的经验、每级多要的、一次培养抵多少、等级上限和每级加成');
  }
  if (![data.power, data.rest, data.sight, data.advantage].every(positive)) bad.push('成长、休息时间、观察距离和属性倍率要大于零');
  for (const [key, d] of Object.entries(kinds)) {
    const who = spec.foeKinds?.[key];
    if (!id(key) || !who?.name || !words(d?.home) || !words(d?.element)) bad.push(`${key} 要有对应的生物、栖息地和属性`);
    if (!count(d?.hp) || !d.hp || !positive(d?.speed) || !list(d?.skills).length) bad.push(`${key} 要有正整数出战血量、速度和招式`);
    const moves = new Set();
    for (const [i, s] of list(d?.skills).entries()) {
      if (!id(s?.id) || moves.has(s.id) || !words(s?.name) || ![s?.dmg, s?.r, s?.every].every(positive)) bad.push(`${key} 的招式要有唯一编号、名字、伤害、射程和出招间隔`);
      moves.add(s?.id);
      if (!count(s?.cost ?? 0) || (i === 0 ? !!s?.cost : !s?.cost)) bad.push(`${key} 第一招入队就会，后面的招式写学习费用`);
      if (s?.splash != null && !positive(s.splash)) bad.push(`${key} 的范围必须大于零`);
      if (s?.beats != null && !words(s.beats)) bad.push(`${key} 要写克制的属性名`);
      if (s?.way != null && !Object.hasOwn(WAYS, s.way)) bad.push(`${key} 的打法只有 ${Object.keys(WAYS).join('、')}`);
      if (s?.taught != null && (typeof s.taught !== 'boolean' || i === 0)) bad.push(`${key} 的 taught 写 true：只有驯兽师会教，第一招不能写`);
      if (s?.pierce != null && typeof s.pierce !== 'boolean') bad.push(`${key} 的穿甲要写开或关`);
      if (s?.slow != null && !(positive(s.slow.by) && s.slow.by < 1 && positive(s.slow.secs))) bad.push(`${key} 的减速要写速度比例和持续秒数`);
      if (s?.color != null && !/^#[\da-f]{6}$/i.test(s.color)) bad.push(`${key} 的招式颜色用六位色值`);
    }
  }
  const ids = new Set(['hero', ...list(spec.pieces).filter((p) => p?.kind === 'foe' && !p.pet).map((p) => p.id)]);
  for (const p of wild) {
    if (p.kind !== 'foe' || !id(p.id) || ids.has(p.id) || ids.has('ally:' + p.id) || !Object.hasOwn(kinds, p.type)) bad.push(`野生伙伴 ${p.id || p.type} 要有唯一编号并列在图鉴里`);
    if (p.catch || p.wave || p.wake || p.lane) bad.push(`${p.id} 不能同时交悬赏、编入进攻波次或等候唤醒`);
    if (list(spec.foeKinds?.[p.type]?.notProps).includes('catchable')) bad.push(`${p.id} 已经去掉能捉的性质`);
    ids.add(p.id);
  }
  if (spec.plays?.includes('pets') && !spec.plays.includes('td')) {
    const n = cfg.goal ?? 1;
    if (!count(n) || !n || n > new Set(wild.map((p) => p.type)).size) bad.push('图鉴目标要在本地区捉得到');
  }
  return bad;
}

/**
 * How far an individual has come: { lv, into, step, top, full }. Without cfg.growth every xpStep foes is a level, for
 * ever. With it a level costs more than the last (first, then more by each), a lesson paid for is worth so many foes
 * (lesson), and nobody goes past the top: base, and one more for every night held, up to most.
 *   growth: { first, more, lesson, base, most, dmg, hp, work, feeds, feed }
 */
export function petLevel(record, cfg, nights = 0) {
  const g = cfg.growth;
  if (!g) return { lv: 1 + record.training + Math.floor(record.xp / cfg.xpStep), into: record.xp % cfg.xpStep, step: cfg.xpStep, top: Infinity, full: false };
  const top = Math.min(g.most, g.base + nights);
  let lv = 1, into = record.xp + record.training * g.lesson, step = g.first;
  while (lv < top && into >= step) { into -= step; lv++; step += g.more; }
  const full = lv >= top;
  return { lv, into: full ? Math.min(into, step) : into, step, top, full };
}

// A move can be changed without changing the actor. Both armies use the same matchup.
// now: { night, duty }: some of what it was born with counts only then.
export function petStats(d, record, cfg, now = {}) {
  const { lv } = petLevel(record, cfg, now.nights), g = cfg.growth;
  const skill = d.skills.find((s) => s.id === record.skill) || d.skills[0];
  const traits = list(record.traits).map((k) => cfg.traits?.[k]).filter(Boolean);
  const of = (...keys) => traits.reduce((n, t) => keys.reduce((m, k) => m * (t[k] ?? 1), n), 1);
  const star = 1 + (record.star || 0) * (cfg.home?.star ?? 0);
  const grown = (by) => (1 + (lv - 1) * by) * star;
  // What it was fed: with growth a share of what it is, a few times at most. Without, so much more each time.
  const fed = (n) => g ? 1 + Math.min(g.feeds, n || 0) * g.feed : 1;
  const when = [...(now.night == null ? [] : [now.night ? 'night' : 'day']), ...(now.duty === 'carry' || now.duty === 'patrol' ? [now.duty] : [])];
  return { lv, hp: Math.round(d.hp * grown(g?.hp ?? cfg.power) * fed(record.vigor) * of('hp')) + (g ? 0 : (record.vigor || 0) * 8),
    dmg: (skill.dmg * grown(g?.dmg ?? cfg.power) * fed(record.fang) + (g ? 0 : record.fang || 0)) * of('dmg', ...when), skill, traits,
    every: skill.every * of('every'), speed: d.speed * of('speed'), work: of('work') * (1 + (lv - 1) * (g?.work ?? 0.1)), xp: of('xp'), feed: of('feed') };
}

export const contactWords={ice:'冻结水洼',thunder:'水面导雷',fire:'点燃油迹'};

export function skillWords(s, power = s.dmg, { current = false } = {}) {
  const dmg = +power.toFixed(2);
  const damage = current ? `当前伤害 ${dmg}` : `${dmg} 伤害`;
  return [s.way ? `${WAYS[s.way].name}：${WAYS[s.way].about}` : '', `${damage} · ${s.r} 米 · ${s.every} 秒一次`, s.beats ? `克${s.beats}` : '', s.pierce ? '穿甲' : '', s.splash ? `波及 ${s.splash} 米` : '',
    contactWords[s.contact], s.slow ? `减速 ${Math.round(100 * (1 - s.slow.by))}%，持续 ${s.slow.secs} 秒` : ''].filter(Boolean).join(' · ');
}
