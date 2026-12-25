// A move is edited by stable ids. Labels, array order and map-local variations
// never decide which species or which learned skill an edit will change.
import { BEHAVES } from './behave.js';
import { FIELD } from './field-config.js';
import { dirWord } from './spawns.js';
import { WAYS } from './ways.js';

// Local behaviour belongs to the placed individual, never its allies or waves.
const wild = (ctx) => Object.entries(ctx.levels).flatMap(([lv, s]) =>
  (s.pieces || []).filter((p) => p.pet).map((obj) => {
    const def = s.foeKinds?.[obj.type] || ctx.camp.foeKinds?.[obj.type] || {};
    return { id: lv + '|' + obj.id, lv, obj, def, name: ctx.label(lv) + '·' + (def.name || obj.type) };
  }));
const yesNo = [{ id: 'yes', name: '睡着', value: true }, { id: 'no', name: '清醒', value: false }];
export const TRAIL = [
  { k: 'orders', name: '伙伴指挥', type: 'choice', options: [
    { id: 'basic', name: '原有跟随与攻击' }, { id: 'menu', name: '伙伴页可留在原地、召回' },
    { id: 'field', name: '走近也能当面下令，可留在原地、召回' },
  ], get: (e) => e.now?.orders ?? 'basic' },
  { k: 'tracking', name: '野外线索', type: 'choice', options: [
    { id: 'exact', name: '给出精确位置，可直接指挥' }, { id: 'habitat', name: '只给栖息地方向，靠近并看见才显示位置' },
  ], get: (e) => e.now?.tracking ?? 'exact' },
  { k: 'welcome', name: '入队时', type: 'choice', options: [
    { id: 'brief', name: '提示能力，继续行动' }, { id: 'choose', name: '查看能力并选择下一步，守夜交战时只提示' },
  ], get: (e) => e.now?.welcome ?? 'brief' },
];
export const WILD_BEHAVES = ['fighter', 'critter', 'coward', 'wanderer'].map((id) => ({ id, name: BEHAVES[id].about }));
const encounter = { id: 'wild', name: '野生个体', store: { entries: wild },
  about: '只改地图里的这一只，保留同种来敌和入队后的表现。睡着可以直接捉，清醒要先打晕。调整坐标时同时核对图鉴里写的栖息地。',
  note({ lv, obj }, ctx) {
    const from = ctx.levels[lv].spawn;
    if (!from || !obj.at) return '';
    const dx = obj.at[0] - from[0]; const dz = obj.at[2] - from[2];
    return `当前栖息地在出发点的${dirWord(from, obj.at)}，直线约 ${Math.round(Math.hypot(dx, dz))} 米。改位置后重新核对`;
  },
  fields: [
    { k: 'behave', name: '野外行为', type: 'choice', options: WILD_BEHAVES,
      get: (e) => e.obj.behave ?? e.def.behave ?? 'fighter' },
    { k: 'resting', name: '起初是否睡着', type: 'choice', options: yesNo,
      get: (e) => e.obj.resting ? 'yes' : 'no', set(e, v) { e.obj.resting = v === 'yes'; } },
    { k: 'wildSpeed', name: '跑动速度', type: 'number', min: 0.5, max: 16, step: 0.1, unit: ' 米/秒',
      get: (e) => e.obj.wildSpeed ?? e.def.speed ?? 4 },
    { k: 'notice', name: '警戒距离', type: 'number', min: 1, max: 40, step: 1, unit: ' 米',
      about: '会迎战的在这个范围内警觉，会躲避的在这个范围内逃跑',
      get(e) {
        const b = e.obj.behave ?? e.def.behave;
        return e.obj.notice ?? (b === 'critter' || b === 'wanderer' ? e.def.flee ?? (b === 'wanderer' ? 5 : 7) : e.def.notice ?? 3);
      } },
    { k: 'dazed', name: '昏迷时间', type: 'number', min: 0.5, max: 30, step: 0.5, unit: ' 秒',
      about: '在醒来前走近按捉住', get: (e) => e.obj.dazed ?? e.def.dazed ?? 5 },
    { k: 'wakeHpPct', name: '错过收服醒来时的最低生命比例', type: 'number', min: 0, max: 100, step: 1, unit: '%',
      about: '只在耗尽生命、打晕后生效。0 沿用原有余血，100 醒来时回满。', get: (e) => e.obj.wakeHpPct ?? 0 },
    ...['x', 'z'].map((k, i) => ({ k, name: '栖息地 ' + k.toUpperCase(), type: 'number', min: -FIELD.max / 2, max: FIELD.max / 2, unit: ' 米',
      get: (e) => e.obj.at[i * 2], set(e, v, ctx) {
        e.obj.at[i * 2] = v;
        ctx.added.critters.push({ lv: e.lv, id: e.obj.id });
      } })),
  ] };
// Imported works bypass both authoring forms. Validate the local overrides
// against their declarations without rejecting custom behaviour machines.
export function checkEncounters(cfg, wild) {
  const bad = [];
  for (const f of TRAIL) if (Object.hasOwn(cfg, f.k) && !f.options.some((o) => o.id === cfg[f.k])) bad.push(f.name + '选项无效');
  for (const p of wild) {
    if (Object.hasOwn(p, 'resting') && typeof p.resting !== 'boolean') bad.push(p.id + ' 的 resting 要写 true 或 false');
    for (const f of encounter.fields) if (f.type === 'number' && !f.set && Object.hasOwn(p, f.k)) {
      const value = p[f.k];
      if (!Number.isFinite(value) || value < f.min || value > f.max) bad.push(p.id + ' 的' + f.name + '应在 ' + f.min + '～' + f.max + ' 之间');
    }
  }
  return bad;
}
const species = (ctx) => Object.entries(ctx.levels).flatMap(([lv, s]) =>
  Object.entries(s.pets?.kinds || {}).map(([type, obj]) => ({
    id: `${lv}|${type}`, lv, obj, name: `${ctx.label(lv)}·${s.foeKinds?.[type]?.name || type}`,
  })));
const moves = (ctx) => species(ctx).flatMap((e) => e.obj.skills.map((obj, i) => ({
  id: `${e.id}|${obj.id}`, lv: e.lv, name: e.name + '·' + obj.name, obj, first: i === 0,
})));
export const PET_COMPONENTS = [
  encounter,
  { id: 'species', name: '伙伴种类', store: { entries: species },
    about: '按地图和种类改。出战血量和速度只改伙伴。属性也作用于同种来敌。换属性时可以一起改克制它的招式。', fields: [
      { k: 'home', name: '图鉴里的栖息地', type: 'text', max: 32, about: '只改提示，不移动实际位置。用实际地标和地形，不要猜方位或编造地图上没有的景物。游戏会按玩家位置另报实时方向' },
      { k: 'element', name: '属性', type: 'text', max: 12 },
      { k: 'hp', name: '初始出战血量', type: 'number', min: 1, max: 9999, int: true },
      { k: 'speed', name: '移动速度', type: 'number', min: 0.5, max: 16, step: 0.1, unit: ' 米/秒' },
    ] },
  { id: 'skill', name: '伙伴招式', store: { entries: moves },
    about: '每条对应一张图的一种伙伴的一招。改整局时每张图各改一次。第一招双方共用，学会的招式仅供我方。技能、伤害、范围和特效马上在战斗中生效。',
    note: (e) => e.first ? '天生，双方都会用' : '可以在图鉴学会和切换', fields: [
      { k: 'name', name: '招式名', type: 'text' },
      { k: 'cost', name: '学习费用', type: 'number', min: 1, max: 9999, int: true, unit: ' 金', if: (e) => !e.first },
      { k: 'dmg', name: '基础伤害', type: 'number', min: 0.1, max: 9999, step: 0.1 },
      { k: 'every', name: '出招间隔', type: 'number', min: 0.05, max: 60, step: 0.05, unit: ' 秒' },
      { k: 'r', name: '射程', type: 'number', min: 0.1, max: 150, step: 0.1, unit: ' 米' },
      { k: 'beats', name: '克制属性', type: 'text', max: 12, about: '填对方的属性名，填无取消',
        get: (e) => e.now.beats || '无', set(e, v) { if (v === '无') delete e.obj.beats; else e.obj.beats = v; } },
      { k: 'splash', name: '波及半径', type: 'number', min: 0, max: 100, step: 0.1, unit: ' 米', about: '0 只打一个',
        get: (e) => e.now.splash || 0, set(e, v) { if (!v) delete e.obj.splash; else e.obj.splash = v; } },
      { k: 'slow', name: '减速幅度', type: 'number', min: 0, max: 99, unit: '%', int: true,
        get: (e) => Math.round((1 - (e.now.slow?.by ?? 1)) * 100),
        set(e, v) { if (!v) delete e.obj.slow; else e.obj.slow = { by: (100 - v) / 100, secs: e.now.slow?.secs || 2 }; } },
      { k: 'seconds', name: '减速时间', type: 'number', min: 0.1, max: 60, step: 0.1, unit: ' 秒',
        if: (e) => !!e.now.slow, get: (e) => e.now.slow.secs, set(e, v) { e.obj.slow.secs = v; } },
      { k: 'way', name: '打法', type: 'choice', options: [{ id: 'none', name: '一闪即中', value: null }, ...Object.entries(WAYS).map(([id, w]) => ({ id, name: w.name, value: id }))],
        about: '怎么打出去：扑、撞、砸、抛、喷、连锁、环绕、回旋、天降、地刺', get: (e) => e.now.way || 'none', set(e, v) { if (!v || v === 'none') delete e.obj.way; else e.obj.way = v; } },
      { k: 'pierce', name: '穿甲', type: 'choice', options: [{ id: 'yes', name: '穿甲', value: true }, { id: 'no', name: '普通', value: false }],
        get: (e) => e.now.pierce ? 'yes' : 'no', set(e, v) { e.obj.pierce = v === 'yes'; } },
      { k: 'color', name: '招式特效', type: 'color', get: (e) => e.now.color || '#7ceaff' },
    ] },
];
