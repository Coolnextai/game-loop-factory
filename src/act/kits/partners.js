// Companions as something raised over many days: harder catches, wounds that heal, a home, levels, traits. Their bodies
// and moves are in kits/creatures.js. at: where they live.
export function keep(s) {
  Object.assign(s.pets,{food:{item:'berry',n:2},dyes:[
    {name:'珊瑚红',color:'#f45745'},{name:'潮汐蓝',color:'#459af2'},{name:'蜜糖黄',color:'#ffba30'}]});
}
/** Tiers of catch, and care. */
export function catching(s) {
  // A harder catch requires a tighter window and more consecutive strikes.
  s.pets.capture={tiers:[
    {name:'普通',hits:1,width:.40,period:2.65},
    {name:'稀有',hits:2,width:.34,period:2.45},
    {name:'珍奇',hits:3,width:.29,period:2.25}
  ]};
  s.pets.care={restRate:.035,feed:.4,revive:.35};
}
/** Where the ones that follow stand, and how long they help. */
export function following(s) {
  // Right and forward offsets within speaking range. Explicit stay, post
  // and chase orders take priority.
  s.pets.assist={range:48,secs:11};
  s.pets.formation=[[1.53,-.18],[-1.53,-.18],[1.09,-1.26],[-1.09,-1.26],[1.28,.99],[-1.28,.99]];
}
/** tiers: { kind: 0 common | 1 rare | 2 prized }. */
export function rarity(s, tiers) {
  for(const [key,tier] of Object.entries(tiers))
    s.pets.kinds[key].tier=tier;
}
/** Levels, a home to rest and work and stand guard in, and what each one is like. */
export function raising(s, at=[0,0]) {
  s.pets.care.rescue=true;
  // One goes with you. The rest live here: a few walk the rounds, some work
  // at a bench, the others sleep. Nests built make room for more of each.
  // A companion is a hand, not the army. Each level asks more than the last and gives a little; the top follows the
  // nights held. An older save's lessons and fights are read by the same table.
  s.pets.growth={first:4,more:3,lesson:5,base:5,most:15,dmg:.06,hp:.09,work:.05,feeds:5,feed:.04};
  s.pets.home={at:[...at],beds:6,most:14,patrol:2,patrolMost:5,guard:19,star:.1,
    rounds:[[0,11],[8,8],[11,0],[8,-8],[0,-11],[-8,-8],[-11,0],[-8,8]].map(([x,z])=>[x+at[0],z+at[1]])};
  s.pets.traits={
    fierce:{name:'猛攻',about:'伤害 +20%',tone:'good',dmg:1.2},
    tough:{name:'厚皮',about:'生命 +30%',tone:'good',hp:1.3},
    swift:{name:'疾风',about:'跑得快，出招快一成',tone:'good',speed:1.2,every:.9},
    keen:{name:'好学',about:'经验翻倍',tone:'good',xp:2},
    busy:{name:'工作狂',about:'干活快一半',tone:'good',work:1.5},
    lone:{name:'独行',about:'随身时伤害 +25%，巡逻时 -10%',tone:'mixed',carry:1.25,patrol:.9},
    warden:{name:'守家',about:'巡逻时伤害 +35%，随身时 -10%',tone:'mixed',patrol:1.35,carry:.9},
    owl:{name:'夜猫子',about:'夜里伤害 +30%，白天 -15%',tone:'mixed',night:1.3,day:.85},
    stout:{name:'慢性子',about:'生命 +25%，出招慢两成',tone:'mixed',hp:1.25,every:1.2},
    timid:{name:'胆小',about:'伤害 -15%，跑得快',tone:'bad',dmg:.85,speed:1.15},
    lazy:{name:'偷懒',about:'干活慢三成，喂食多回一半',tone:'bad',work:.7,feed:1.5},
  };
}
