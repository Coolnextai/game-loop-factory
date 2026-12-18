// An authored answer for trying the full creation path without an account.
// Use the same format in the prompt. A new answer starts with no map or inherited edits.
export const FIRST_LEVEL = 'original';
export const FIRST_WISH = '在晚霞下的红岩台地守一口铜钟。捉滚动的电兽，用跳电打穿成群的甲虫，去北边石柱间找会飞的火鸟。可以随地放塔，也能摆路障。';
export const FIRST_EXAMPLE = {
  title: '赤岩暮钟',
  terrain: { size: [48, 44], sky: '#f7ad84', tint: '#ffe9c8', grass: '#ce7851', rock: '#8c4645', path: '#ffca78',
    hills: [
      { at: [-8, 2], size: [10, 8], h: 4 }, { at: [-5, 15], size: [6, 9], h: 5 },
      { at: [11, 16], size: [5, 8], h: 6 }, { at: [-18, -11], size: [8, 12], h: 4 },
      { at: [19, 3], size: [6, 14], h: 5 }, { at: [0, -18], size: [16, 6], h: 3 },
    ] },
  guard: { name: '暮钟', at: [10, -9], hp: 46, shape: 'cone', color: '#ffa741' },
  roads: [{ name: '燕尾弯', path: [[-15, 10], [-1, 10], [1, -4]] }, { name: '落日坡', path: [[-13, -16], [-6, -8]] }],
  posts: [{ name: '钟前', at: [4, -7] }, { name: '分水岭', at: [-1, -6] }, { name: '红石哨', at: [4, 5] }, { name: '斜坡', at: [-6, -10] }],
  free: true, startGold: 90,
  tower: { name: '流火铳', shape: 'cyl', color: '#3096a9', cost: 30, hp: 14, dmg: 3, every: 0.8, r: 11,
    upgrade: { name: '贯日铳', cost: 22, dmg: 6, pierce: true } },
  wall: { name: '铜栅', color: '#82404c', way: 'around', hp: 20, cost: 16 },
  partners: [
    { name: '电栗', move: 'roll', shape: 'ball', color: '#ffba1a', accent: '#47f6ff', at: [6, -3], home: '暮钟旁', element: '雷',
      hp: 27, speed: 6, foeHp: 4, worth: 5, plate: 0,
      skills: [{ name: '小电弧', dmg: 2, every: 0.7, r: 9, beats: '铁', color: '#ffe430' },
        { name: '跳电', cost: 30, dmg: 4, every: 0.8, r: 12, beats: '铁', color: '#33ffff', splash: 6, pierce: true }] },
    { name: '熔羽', move: 'fly', shape: 'cone', color: '#f94d38', accent: '#ffe98a', at: [4, 16], home: '北边两根石柱之间', element: '火',
      hp: 22, speed: 7, foeHp: 3, worth: 6, plate: 0,
      skills: [{ name: '烛星', dmg: 2, every: 1, r: 8, beats: '雷', color: '#ff722d' },
        { name: '余烬', cost: 26, dmg: 3, every: 0.7, r: 10, color: '#ff5736', slow: 50, seconds: 2, splash: 4 }] },
    { name: '矿甲虫', move: 'scuttle', shape: 'box', color: '#544368', accent: '#cb85ff', at: [-15, -4], home: '东边山脚', element: '铁',
      hp: 32, speed: 4, foeHp: 5, worth: 7, plate: 0.4,
      skills: [{ name: '矿针', dmg: 1, every: 1.2, r: 6, beats: '火', color: '#c26fff' },
        { name: '裂地', cost: 35, dmg: 6, every: 1, r: 9, color: '#dc99ff', splash: 3 }] },
  ],
  pets: { cost: 25, gift: 10, xpStep: 4, power: 0.25, advantage: 2, rest: 8 },
  waves: [{ budget: 4, kinds: ['矿甲虫'], from: ['燕尾弯'] }, { budget: 6, kinds: ['矿甲虫', '熔羽'], from: ['落日坡', '燕尾弯'] }],
  gap: 4, gold: 50, harder: { hp: 0.2, dmg: 0.1, more: 0.08, carry: 0.5 },
  growth: { heroHp: 10, towerDmg: 2, heroName: '铜钟护体', towerName: '淬火', boon: '雷刃', boonCost: 25 },
  partial: [], cannot: [],
};

// The same bodies in two different journeys. These are ordinary authoring
// inputs: no runtime presets, and no example data in a newly generated work.
const { terrain, startGold, pets, partners } = FIRST_EXAMPLE;
const collection = { plays: ['pets'], startGold, partial: [], cannot: [] };
const ring = {
  ...collection, title: '晚霞练习场',
  terrain: { ...terrain, size: [32, 32], hills: [] },
  pets: { ...pets, tracking: 'exact', welcome: 'choose', sight: 18, goal: 2 },
  partners: partners.map((p, i) => ({ ...p, home: ['入口', '北场', '东场'][i], at: [[0, -6], [4, 7], [-8, 1]][i],
    resting: !i, behave: ['fighter', 'coward', 'fighter'][i], wildSpeed: 4, notice: 5, dazed: 6 })),
};
const ridge = {
  ...collection, title: '风脊寻踪', spawn: [0, -65],
  terrain: { ...terrain, size: [164, 188], sky: '#a5d2e1', tint: '#ffe8c4', grass: '#6b9760', rock: '#766454',
    hills: [{ at: [0, -21], size: [16, 45], h: 6 }, { at: [-20, 24], size: [23, 10], h: 4 },
      { at: [53, -16], size: [14, 25], h: 7 }, { at: [-48, 49], size: [22, 12], h: 9 },
      { at: [30, 34], size: [25, 15], h: 6 }] },
  pets: { ...pets, tracking: 'habitat', welcome: 'choose', sight: 13, goal: 3 },
  partners: partners.map((p, i) => ({ ...p, home: ['长脊西北角', '东侧两台之间', '西崖脚下'][i],
    at: [[19, 17], [-34, 39], [39, -18]][i], resting: false, behave: ['wanderer', 'fighter', 'critter'][i],
    wildSpeed: 4, notice: 5, dazed: 3 })),
};
const { guard, roads, posts, free, tower, wall, waves, gap, gold, harder, growth } = FIRST_EXAMPLE;
const towerOnly = {
  title: '燕尾关', plays: ['td'], terrain, startGold, guard, roads, posts, free, tower, wall, waves, gap, gold, harder, growth,
  enemies: partners.map(({ name, move, shape, color, accent, foeHp, worth, plate }) => ({ name, move, shape, color, accent, foeHp, worth, plate })),
};
export const FIRST_STARTERS = [
  { text: FIRST_WISH, data: FIRST_EXAMPLE },
  { text: '小场地快捉，开局就有一只。选一招带它去对付第二只。', data: ring },
  { text: '去野外找三种伙伴。只给方向，接近时有的会逃，有的会反击。', data: ridge },
  { text: '只守铜钟。看清两条来路，自己拦截，或花钱补塔。', data: towerOnly },
];
