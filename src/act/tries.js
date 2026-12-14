// The gameplays to try one at a time (SC.9): each opens the sample level (or the test field) so that one
// gameplay is right there to play, on a save of its own (the sample's own save is never touched).
//   { id, name, text, mod, level, view?, start?, said?, changes? }
//   mod      the module it is (mods/index.js MODS): on in that level as it opens (test/act-tries.test.js)
//   view     where the hero stands when it opens (the level's views)
//   start    over the level's own start (world.js startMeta): gold, flags, stats; stats.raid: 1 opens at night
//   changes  a gameplay the sample does not have yet but one sentence adds (守城, 捉精灵): that sentence's
//            changes (remake.js apply, the same the chat makes), checked like the chat's: still finishable,
//            what was added reached. said: the sentence.
// The home page (platform/app.js) lists them; the page (main.js) opens act/?level=<level>&try=<id>.
export const TRIES = [
  { id: 'raid', name: '夜袭', mod: 'raid', level: 'harbor', start: { stats: { raid: 1 } },
    text: '天黑了，你在仓库区外面。躲开守卫、撬箱子、偷账本，天亮前回到撤离小船上；被发现就打或者跑，倒下要丢一半。' },
  { id: 'waves', name: '守城', mod: 'waves', level: 'harbor', view: 'square', start: { stats: { raid: 1 } }, said: '夜里改成守城',
    changes: [
      { op: 'kind', id: 'raider', base: 'brute', name: '夜袭头目', hp: 30, dmg: 1.5, scale: 1.3, color: '#7a2b2b' },
      { op: 'waves', level: 'harbor', place: '镇子广场', phase: 'night', waves: [['skirmisher', 'skirmisher'], ['skirmisher', 'brute', 'dog'], ['raider', 'skirmisher']], gold: 80 },
    ],
    text: '夜里守住镇子广场：三波海盗一波比一波凶，最后一波带着头目。一句"夜里改成守城"加出来的。' },
  { id: 'catch', name: '捉精灵', mod: 'catch', level: 'harbor', view: 'light', said: '加个捉精灵',
    changes: [{ op: 'critters', id: 'sprite', name: '海精灵', level: 'harbor', places: ['灯塔', '镇子广场', '码头'], phase: 'day', n: 3, color: '#7fd6ff', bounty: { who: 'keeper', n: 3, gold: 60 } }],
    text: '镇上有三只会跑的海精灵：追上去打晕，按 F 收进背包，交给独眼老板娘换赏金。一句"加个捉精灵"加出来的。' },
  { id: 'town', name: '投资建房', mod: 'town', level: 'harbor', view: 'square', start: { gold: 300, flags: { 'hook-pull': true }, stats: { raids: 1 } },
    text: '兜里有 300 金。广场边上的空地按 F 投钱：铁匠铺、北码头、瞭望塔，盖起来就一直在，还会多出新东西。' },
  { id: 'shop', name: '悬赏和商店', mod: 'things', level: 'harbor', view: 'square', start: { gold: 60 },
    text: '广场的告示板接悬赏，杂货商老周那里买卖；打来的东西卖钱，钱买装备。' },
  { id: 'cards', name: '选卡', mod: 'cards', level: 'gym', view: 'cards',
    text: '站到选卡台前按 F，三张卡选一张：卡改的是底座的数，跳得更高、跑得更快、打得更重，马上就能试。' },
  { id: 'rogue', name: '肉鸽地牢', mod: 'cards', level: 'rogue-1',
    text: '清完一个房间，这间的选卡台亮起来，三选一越打越强；尽头的首领半血会发怒，打倒它才能离开。' },
];

/** The try by id, or null. */
export const tryOf = (id) => TRIES.find((t) => t.id === id) || null;

/** What a try's save starts as: the level's start (meta: world.js startMeta) with the try's start over it. */
export function tryMeta(t, meta) {
  const s = t.start || {};
  if (s.gold != null) meta.wallet.gold = s.gold;
  Object.assign(meta.flags, s.flags || {});
  Object.assign(meta.stats, s.stats || {});
  return meta;
}
