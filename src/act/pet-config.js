// A move is edited by stable ids. Labels, array order and map-local variations
// never decide which species or which learned skill an edit will change.
const species = (ctx) => Object.entries(ctx.levels).flatMap(([lv, s]) =>
  Object.entries(s.pets?.kinds || {}).map(([type, obj]) => ({
    id: `${lv}|${type}`, lv, obj, name: `${ctx.label(lv)}·${s.foeKinds?.[type]?.name || type}`,
  })));
const moves = (ctx) => species(ctx).flatMap((e) => e.obj.skills.map((obj, i) => ({
  id: `${e.id}|${obj.id}`, lv: e.lv, name: e.name + '·' + obj.name, obj, first: i === 0,
})));
export const PET_COMPONENTS = [
  { id: 'species', name: '伙伴种类', store: { entries: species },
    about: '按地图和种类改。出战血量和速度只改伙伴。属性也作用于同种来敌。换属性时可以一起改克制它的招式。', fields: [
      { k: 'home', name: '图鉴里的栖息地', type: 'text', max: 32, about: '只改提示，不移动实际位置' },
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
      { k: 'pierce', name: '穿甲', type: 'choice', options: [{ id: 'yes', name: '穿甲', value: true }, { id: 'no', name: '普通', value: false }],
        get: (e) => e.now.pierce ? 'yes' : 'no', set(e, v) { e.obj.pierce = v === 'yes'; } },
      { k: 'color', name: '招式特效', type: 'color', get: (e) => e.now.color || '#7ceaff' },
    ] },
];
