// SU.32. Three independent stays on one island. The cause of each trip
// changes, but the pockets, residents, landmarks and clock always agree.
import { itemTable } from '../../src/act/items.js';
import { portTrip, prices } from './port/book.js';

export const journeys = {
  mill: { name: '风车醒来', theme: '采集 · 远行', subtitle: '停转的风车', area: '晴岚谷', color: '#ffc464',
    tease: '去西林伐木，过溪寻找蓝晶。把行李交给伙伴，或背着它翻过山。',
    intro: '营地的风车停了。找来 4 根松木和 4 块蓝晶，让风重新吹进谷里。', reward: '渡风披肩' },
  trail: { name: '林深见鹿', theme: '寻踪 · 结伴', subtitle: '跟着足迹去', area: '琥珀林', color: '#ffd89b',
    tease: '沿鹿蹄印潜行，在林间结识一位新朋友。它知道山顶石门的秘密。',
    intro: '西边有发亮的蹄印。用蜜果和星角鹿交朋友，带它去北峰找风铃种。', reward: '风铃树' },
  watch: { name: '雾灯之夜', theme: '准备 · 守灯', subtitle: '海岸的微光', area: '暮潮湾', color: '#8ce2ec',
    tease: '从海岸带回灯芯。让伙伴守在岔口，还是召回并肩迎战？',
    intro: '去东南海岸的沉船，或往北上山找灯芯。准备好以后，回营地点亮信号灯。', reward: '守夜徽章' },
};

export const trips = { harbor:portTrip, ...journeys };

const gear = (id, name, slot, mass, info, stats) => ({ id, name, kind: 'gear', slot, mass, info, ...stats });
const food = (id, name, mass, hp, info) => ({ id, name, kind: 'consumable', stack: 99, mass, hp, info, use: [{ heal: hp }] });
const goods = (id, name, mass, info, kind = 'material') => ({ id, name, kind, stack: 99, mass, info });
export const items = itemTable([
  gear('blade', '护林短刃', 'weapon', 0, '短而轻。连按或按住攻击，自动迎向近处的夜兽。', { attack: 20 }),
  gear('axe', '伐木斧', 'weapon', 0, '营地的旧斧。对着缠有黄绳的松树使用。', { attack: 13, tool: 'wood' }),
  gear('pick', '铜尖镐', 'weapon', 0, '能凿开蓝色晶簇。镐尖磨损，作战时不如短刃。', { attack: 10, tool: 'ore' }),
  gear('cape', '赤霞短篷', 'body', 0, '防身短篷。抵御夜兽的扑击，也能留住些体力。', { endurance: 10, armor: 4 }),
  gear('sail', '渡风披肩', 'body', 0, '用旧风帆改成的轻披肩。适合穿过山谷和追随动物。', { endurance: 42, haste: .16 }),
  gear('coat', '松鳞护衣', 'body', 0, '层叠松鳞挡住重击，适合在灯前迎敌。', { armor: 10 }),
  gear('bell', '苔铃', 'charm', 0, '细软的绒苔裹住脚步。野兽更难察觉你靠近。', { quiet: .36 }),
  gear('pack', '行商搭扣', 'charm', 0, '收束背带。伙伴不在身边也能多负担 7 斤。', { carry: 7 }),
  gear('medal', '守夜徽章', 'charm', 0, '雾灯的火光留在金属里。下次战斗，每次命中多 7 点伤害。', { attack: 7 }),
  food('berry', '蜜果', .3, 22, '恢复生命和体力。星角鹿喜欢它。可在温顺的野兽面前放下。'),
  food('nut', '霜栗', .4, 30, '香气浓的山栗。抱石獾喜欢它。也能喂给身边的伙伴。'),
  food('fish', '银鳞鱼', .5, 36, '浅滩捡来的小鱼。灯尾狐很难抗拒它。'),
  food('soup', '野炊浓汤', .6, 65, '营火煮成。恢复大量生命，立刻回满体力。能喂醒倒下的伙伴。'),
  goods('wood', '松木', 1.8, '黄绳松树、漂流木都能取材。修理风车、架桥或给雾灯加固。'),
  goods('ore', '蓝晶', 2.8, '水晶坡盛产的矿石。修风车、制护衣，也能点亮守夜的弩台。'),
  goods('wick', '长明灯芯', 0, '在营地燃起雾灯后，山丘两侧的夜兽会循光而来。可重复使用。', 'quest'),
  goods('seed', '风铃种', 0, '被鹿角的铃声唤醒。带回营地种下，树会留在那里。', 'quest'),
  goods('star', '星砂', .2, '散落岛上的小小星芒。在营地可做成苔铃或行商搭扣。'),
  goods('kit', '弩机', 2.1, '到岔口装成常驻弩台。会自动射击经过的夜兽，优先拦截投石兽。'),
  goods('fence', '木障', 1.5, '在一侧岔口铺设，减速并削弱投石，守过一夜就会损毁。'),
].map(item=>prices[item.id]?{...item,value:prices[item.id]}:item));
export const tools = ['blade', 'axe', 'pick'];
export const slots = { weapon: '手持', body: '衣装', charm: '挂饰' };
export const types = { gear: '装备', consumable: '食物', material: '材料', quest: '信物' };
export const species = {
  pup: { name: '雾奔犬', nick: '小岚', tone: '#84debe', hp: 66, power: 10, speed: 5.4, load: 11, range: 2, interval: .93,
    gift: '驮运', info: '在身边能分担 11 斤。可以把采到的材料送回营地，再回来找你。', home: '从远方与你一同来到岛上。' },
  hart: { name: '星角鹿', nick: '星禾', tone: '#fbc990', hp: 72, power: 10, speed: 6.4, load: 4, range: 2.5, interval: .85,
    gift: '踏风', info: '与你并行时，奔跑少耗一半体力。它的鹿角能唤醒石门里的种子。', home: '西林深处，白桦与红叶之间。', bait: 'berry', alert: 5.4, flee: 6, pace: 1.32, beat: .97 },
  fox: { name: '灯尾狐', nick: '烛儿', tone: '#ff9976', hp: 52, power: 13, speed: 6.1, load: 3, range: 7.5, interval: .8,
    gift: '远望', info: '向较远的夜兽放出火点。能从岔口照应另一条路上的来敌。', home: '海边的红帆，常有它的脚印。', bait: 'fish', alert: 5.8, flee: 7, pace: 1.72, beat: 1.16 },
  mole: { name: '抱石獾', nick: '小砾', tone: '#b2c8ff', hp: 100, power: 14, speed: 4.5, load: 8, range: 2.1, interval: 1.35,
    gift: '寻矿', info: '在身边时，每处矿脉能多收一块蓝晶。身强体壮，适合守住路口。', home: '东边的晶洞里喜欢吃栗子的客人。', bait: 'nut', alert: 4.2, flee: 4, pace: .9, beat: .8 },
};
export const recipes = {
  mill: { name: '修好风车', need: { wood: 4, ore: 4 }, gift: 'sail', info: '风车重新转动，裁下一块备用风帆做成渡风披肩。' },
  tree: { name: '种下风铃树', need: { seed: 1 }, info: '风铃树会长在营地。再休息时，伙伴也能获得经验。' },
  forge: { name: '缝制松鳞护衣', need: { wood: 2, ore: 2 }, gift: 'coat', info: '穿上时，每次受击少受 10 点伤害。' },
  buckle: { name: '做行商搭扣', need: { star: 2, wood: 1 }, gift: 'pack', info: '挂在身上，随身负重上限增加 7 斤。' },
  charm: { name: '编苔铃', need: { star: 1, nut: 1 }, gift: 'bell', info: '缩短野兽觉察脚步的距离。' },
  soup: { name: '烹饪浓汤', need: { berry: 1, fish: 1 }, gift: 'soup', info: '恢复 65 生命和全部体力。' },
  fort: { name: '加固灯座', need: { wood: 2 }, info: '灯的生命上限永久提高 50。' },
};
export const arms = { west: { x: -10, z: 16, name: '西岔口' }, east: { x: 10, z: 16, name: '东岔口' } };
export const camp = { x: 0, z: 29 };
export const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const yawTo = (a, b) => Math.atan2(b.x - a.x, a.z - b.z);
export const forward = (yaw) => [Math.sin(yaw), -Math.cos(yaw)];
export const dir8 = (yaw) => ['北','东北','东','东南','南','西南','西','西北'][(Math.round(yaw * 4 / Math.PI) % 8 + 8) % 8];
export function levelOf(p) {
  const stats = species[p.id], level = Math.min(12, 1 + Math.floor(Math.sqrt(p.xp / 6)));
  const next = level === 12 ? null : level * level * 6;
  return { ...stats, level, next, hpMax: stats.hp + (level - 1) * 8, damage: stats.power + (level - 1) * 3 };
}
export const labelCost = (cost) => Object.entries(cost).map(([id, n]) => items.get(id).name + ' × ' + n).join('、');
