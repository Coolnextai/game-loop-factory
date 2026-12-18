// Individual records travel with a game. The map owns bodies, positions, current HP and orders.
// A wild piece's id is permanent within that game, its type selects a species in pets.kinds.
import { checkEncounters } from './pet-config.js';

export const PETS = { sight: 12, cost: 25, xpStep: 4, power: 0.25, advantage: 2, rest: 8, gift: 0 };
const id = (s) => typeof s === 'string' && /^[\w-]+$/.test(s) && !Object.hasOwn(Object.prototype, s);
const words = (s) => typeof s === 'string' && !!s.trim();
const count = (n) => Number.isSafeInteger(n) && n >= 0;
const positive = (n) => Number.isFinite(n) && n > 0;
const list = (xs) => Array.isArray(xs) ? xs : [];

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
    roster.push({ id: p.id, type: p.type, xp: count(p.xp) ? p.xp : 0, training: count(p.training) ? p.training : 0, learned, ...(skill ? { skill } : {}) });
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
  const kinds = cfg.kinds || {};
  const data = { ...PETS, ...cfg };
  if (!Object.keys(kinds).length || Array.isArray(kinds)) bad.push('图鉴要写有哪些种类（pets.kinds）');
  if (!count(data.cost) || !data.cost || !count(data.xpStep) || !data.xpStep || !count(data.gift)) bad.push('培养费和升级经验要写正整数，初次入队奖励不能为负');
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

// A move can be changed without changing the actor. Both armies use the same matchup.
export function petStats(d, record, cfg) {
  const lv = 1 + record.training + Math.floor(record.xp / cfg.xpStep);
  const boost = 1 + (lv - 1) * cfg.power;
  const skill = d.skills.find((s) => s.id === record.skill) || d.skills[0];
  return { lv, hp: Math.round(d.hp * boost), dmg: skill.dmg * boost, skill };
}

export function skillWords(s, power = s.dmg) {
  return [`${+power.toFixed(2)} 伤害 · ${s.r} 米 · ${s.every} 秒一次`, s.beats ? `克${s.beats}` : '', s.pierce ? '穿甲' : '', s.splash ? `波及 ${s.splash} 米` : '',
    s.slow ? `减速 ${Math.round(100 * (1 - s.slow.by))}%，持续 ${s.slow.secs} 秒` : ''].filter(Boolean).join(' · ');
}
