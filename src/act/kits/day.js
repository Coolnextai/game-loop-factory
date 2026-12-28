// The day: how long the light lasts, when the night's waves come, what the sky does, and how a night grows harder. The
// chapters (which road, who, how many) are the level's own: nights() writes them from its roads (kits/index.js).
export function clock(w) {
  w.dusk=420;
  // A wave every so many seconds of the night, beaten or not: three, and the
  // last has the longest to be fought in.
  w.mercy={cut:.2,most:.4};
  w.clock={day:480,night:120,rest:14,every:36,radius:22,calm:{rate:60,heal:1}};
  // What each day looks like, repeating. Looks only (heavens.js).
  w.skies=[{day:'clear',night:'aurora'},{day:'shower',night:'stars'},{day:'mist',night:'aurora'},
    {day:'clouds',night:'clouds'},{day:'clear',night:'stars'}];
}
/** Later nights bring drilled troops, not only more of them. */
export function drills(s) {
  s.harder.watchOnly=true;
  s.harder.cap=5;
  s.harder.drills=[
    {at:1,name:'重甲前锋',hint:'盾卫更难打断，绕后攻击',types:['pavise'],poise:3},
    {at:2,name:'破城纵队',hint:'弩车抗打断，斧手拆墙更快',types:['engine'],poise:3},
    {at:2,types:['sapper'],gnaw:2},
    {at:3,name:'老兵援军',hint:'骑兵冲锋更稳，旗手更耐打',types:['lancer','standard'],poise:2,hp:4}
  ];
}
/** The first night teaches one answer at a time: small columns, slow blows. */
export const FIRST=[
  [['pavise','sapper'],[],['standard','sapper']],
  [[],['lancer','shooter','sapper'],['pavise','shooter']],
];
export const opening=(table,lanes)=>({
  drill:{hp:-4,brace:12,dmgMul:.5},
  table:table.map((wave,i)=>({...wave,budget:[2,3,4][i] ?? 4})),
  columns:Object.fromEntries(lanes.map((id,i)=>[id,structuredClone(FIRST[i%FIRST.length])])),
});
