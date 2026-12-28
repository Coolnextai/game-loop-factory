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

const NAMES=['初燃','山外来信','长夜尽头'];
const both=list=>list.length<3?list.join('与'):list.slice(0,-1).join('、')+'与'+list.at(-1);
/** Three nights to a round, written from the level's own roads. The first is the raid the plan asked for; the second
 *  comes by the roads not used yet (or the same ones turned about); the last by all of them, with the king if there is
 *  one. at: the place held. kinds: { light, high, heavy, king }. */
export function nights(s, {at, kinds, chart}) {
  const w=s.waves.watch ||= {}, gates=s.pieces.filter(p=>p.kind==='spawner'), name=id=>gates.find(g=>g.id===id)?.name||'';
  const ids=gates.map(g=>g.id), wave=(from,kind,budget,boss)=>({from,kinds:[kind].flat().filter(Boolean),budget,...(boss?{boss}:{})});
  // "From every side" on the first night means the roads its other waves have shown: two of them at most to learn on.
  const all=row=>!row.from||row.from.length===ids.length, shown=[...new Set(s.waves.table.filter(r=>!all(r)).flatMap(r=>r.from))];
  const learn=ids.length>2?(shown.length?shown:ids.slice(0,2)):ids;
  const levy=[5,6,8], first=s.waves.table.map((row,i)=>({...row,from:all(row)?[...learn]:row.from,budget:Math.max(row.budget,levy[i]??8)}));
  const used=[...new Set(first.flatMap(r=>r.from))], fresh=ids.filter(id=>!used.includes(id)), second=fresh.length?fresh:[...used].reverse();
  const heavy=kinds.heavy||kinds.light, high=kinds.high||kinds.light, light=kinds.light||high;
  const last=[wave(used,light,8),wave(second,heavy,8),wave(ids,[light,high],10,kinds.king)];
  const boss=kinds.king&&s.foeKinds[kinds.king].name, back=boss&&s.foeKinds[kinds.king].rage?.arrowWard;
  Object.assign(w,{regroup:true,focus:[...at],...(chart?{chart}:{}),chapters:[
    {name:NAMES[0],brief:'先守'+both(used.map(name))+(first.length>1?'，最后一波最密':'')+' · 拉道木墙留个门，塔放墙后',
      end:name(used[0])+'守住了。下一夜留意'+both(second.map(name))+'。',table:first},
    {name:NAMES[1],brief:both(second.map(name))+' · 墙外铺陷阱，弩塔守门，伏击破门斧手',
      end:boss?'斥候带回消息，'+boss+'率领最后一支军阵逼近。它的'+(back||'护盾')+'会弹开重弩。'+name(ids[0])+'铺火油，或带伙伴上前破盾。':'下一夜，各路一起来。',
      table:[wave([second[0]],heavy,7),wave([second.at(-1)],high,7),wave(second,[heavy,high],9)]},
    {name:NAMES[2],closing:'三夜守住 · 路重新通了',returnTo:'重回'+s.waves.name,brief:'各路齐来'+(boss?' · '+name(ids[0])+'布火油破'+(back||'盾'):''),
      end:(boss?boss+'倒下了。':'这一轮守住了。')+'带上战利品，修整阵地，准备迎接新一轮夜袭。',table:last}],
    places:[[s.line.guard.name||'守点',...at,'入夜前回到这里']]});
  // Nights after the story keep the closing night's force; the usual growth goes on from there.
  s.waves.table=structuredClone(last);
  s.waves.manual=true;
  s.harder.watchOnly=true;s.harder.cap=5;
  return {used,second};
}
