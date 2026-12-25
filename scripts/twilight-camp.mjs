// The camp as a place to build: squares of three metres. What works stands in a
// square, what keeps out stands on the lines between them, so a camp is laid out
// in rows whatever order it was bought in. From the outside in: things to slow a
// raid, the wall with its gate, the yard, the fire. The camp grows a little by
// itself, far less than a walk outside brings home.
import {workshop} from './twilight-industry.mjs';

const part=(shape,at,size,color,turn,role)=>({shape,at,size,color,...(turn?{turn}:{}),...(role?{role}:{})});
const block=(x,y,z,w,h,d,c,roll=0,role)=>part('box',[x,y,z],[w,h,d],c,roll?[0,0,roll]:null,role);
const log=(x,y,z,w,h,c)=>part('cyl',[x,y,z],[w,h],c);
const tip=(x,y,z,w,h,c)=>part('cone',[x,y,z],[w,h],c);
const bark='#6b3d36', wood='#a0623c', pale='#c88850', rope='#e8bb6c', iron='#3d4a5c', slate='#5a7080', rim='#92b4bf', brass='#ffc05f';
export const CELL=3, FRAME=12;

function palisade() {
  const p=[];
  for(let i=0;i<7;i++){
    const x=(i-3)*.43, h=1.82+[.1,-.07,.13,-.02,.09,-.11,.05][i];
    p.push(log(x,h/2-.45,0,.42,h+.9,i%2?wood:'#8d5138'),tip(x,h+.19,0,.42,.38,pale));
  }
  for(const y of [.55,1.38])p.push(block(0,y,-.24,3,.17,.11,bark),block(0,y,.24,3,.17,.11,bark));
  for(const x of [-1.5,1.5])p.push(log(x,.72,0,.5,3.34,bark),tip(x,2.57,0,.52,.36,rope));
  return p;
}
function rampart() {
  const p=[block(0,.18,0,3,1.72,.62,slate),block(0,1.33,0,3,.58,.54,iron)];
  for(let i=0;i<4;i++)p.push(block((i-1.5)*.75,1.86,0,.42,.5,.56,i%2?slate:'#6b8391'));
  for(let i=0;i<5;i++)p.push(block((i-2)*.6,.42+(i%2)*.44,.3,.42,.3,.08,rim),block((i-2)*.6,.42+(i%2)*.44,-.3,.42,.3,.08,rim));
  for(const x of [-1.5,1.5])p.push(block(x,.82,0,.6,3.4,.78,iron),block(x,2.6,0,.72,.18,.88,brass));
  return p;
}
// The leaf is lifted, so it needs no room to swing on either side.
function gate(strong) {
  const post=strong?iron:bark, leaf=strong?slate:wood, band=strong?brass:rope, p=[];
  for(const x of [-1.38,1.38])p.push(block(x,1.1,0,.42,4.1,.62,post),block(x,3.22,0,.56,.2,.76,band));
  p.push(block(0,2.92,0,3.1,.34,.5,post),block(0,3.2,0,.92,.42,.16,band),block(0,2.5,0,2.4,.09,.34,band));
  for(let i=0;i<5;i++)p.push(block((i-2)*.46,1.07,0,.4,2.2,.2,i%2?leaf:strong?'#6b8391':'#8d5138',0,'lift'));
  for(const y of [.42,1.72])p.push(block(0,y,0,2.36,.17,.3,band,0,'lift'));
  return p;
}

// What shoots stands on a timber deck behind the wall, so it looks and looses over the stakes (2.75 m). The whole of it
// goes up: the drum, the arms, the mouth the bolt leaves by. deck: how high; cover against what is thrown goes up with it.
function tower(h, w) {
  const p=[], n=w/2-.12, low=n+.13;
  for(const x of [-1,1])for(const z of [-1,1]){
    p.push(part('box',[x*(n+low)/2,h/2,z*(n+low)/2],[.2,h+.12,.2],bark,[-z*.13/h*57,0,x*.13/h*57]),block(x*low,.07,z*low,.34,.16,.34,slate));
  }
  const slope=Math.atan2(h*.62,w)*57.3, span=Math.hypot(h*.62,w)*.94;
  for(const s of [-1,1]){
    p.push(part('box',[0,h*.48,s*(n+.1)],[span,.1,.08],pale,[0,0,s*slope]),part('box',[s*(n+.1),h*.48,0],[.08,.1,span],pale,[s*slope,0,0]));
    p.push(block(0,h-.14,s*n,w+.1,.15,.14,wood),block(s*n,h-.14,0,.14,.15,w+.1,wood));
  }
  for(let i=-2;i<=2;i++)p.push(block(i*(w+.24)/5,h-.03,0,(w+.24)/5-.03,.1,w+.24,i%2?wood:pale));
  // The way up, at the back.
  for(const x of [-.2,.2])p.push(block(x,h/2,-(low+.13),.07,h,.07,rope));
  for(let i=1;i<h/.3;i++)p.push(block(0,i*.3,-(low+.13),.42,.055,.06,rope));
  return p;
}
function perch(b, h, w) {
  const up=(p)=>({...p,at:[p.at[0],p.at[1]+h,p.at[2]]}), mouth=(d)=>{ if(d.shoots?.muzzle)d.shoots={...d.shoots,muzzle:[d.shoots.muzzle[0],d.shoots.muzzle[1]+h,d.shoots.muzzle[2]]}; };
  for(const d of [b,...(b.upgrades||[]).flatMap(u=>u.pick||[u])]){ if(d.parts)d.parts=[...tower(h,w),...d.parts.map(up)]; mouth(d); }
  b.deck=h; b.solid+=h;
}

export function camp(s) {
  const line=s.line, plan=line.camp;
  Object.assign(plan,{cell:CELL,frame:FRAME});
  // The loose rampart is what the wall is for now. Old camps keep theirs.
  line.builds.find(b=>b.id==='stonewall').retired=true;
  for(const [id,h,w] of [['turret',1.5,1.5],['ballista',1.3,1.62],['longbow',1.9,1.5]])perch(line.builds.find(b=>b.id===id),h,w);
  const edge={edge:true,span:[CELL,.5],blocks:.4};
  line.builds.unshift(
    {id:'palisade',name:'木墙',about:'立在格子边上，点两下拉一道。敌人要绕路或啃开。塔在台上，箭能越过。人站墙后要抬高了射，或开门',cost:5,hp:60,solid:2.3,...edge,way:'around',parts:palisade(),
      upgrades:[{name:'石墙',cost:9,hp:140,solid:2.15,about:'耐久 140',parts:rampart()}]},
    {id:'gate',name:'营门',about:'自己人走近就开，敌人得啃开。可以直接装在墙上',cost:12,hp:75,solid:3.1,...edge,gate:true,blocks:1.2,way:'chew',parts:gate(false),
      upgrades:[{name:'铁门',cost:18,hp:170,about:'耐久 170',parts:gate(true)}]});

  // Two things to command by night: a stone-thrower of our own, and a drum to send everyone out together.
  const at=(role,p)=>({...p,role});
  const sling=[block(0,.2,0,1.7,.24,.24,bark),...[-1,1].flatMap(x=>[at('aim',block(x*.62,.3,0,.24,.3,2.5,wood)),at('aim',part('box',[x*.62,1.12,-.42],[.17,1.9,.19],pale,[24,0,0])),
      at('aim',part('box',[x*.62,1.12,.42],[.17,1.9,.19],pale,[-24,0,0])),at('aim',block(x*.62,1.98,0,.3,.24,.34,iron)),at('aim',log(x*.78,.36,-.86,.62,.14,iron))]),
    at('aim',block(0,.42,-1,1.3,.2,.24,bark)),at('aim',block(0,.42,1,1.3,.2,.24,bark)),at('aim',block(0,1.98,0,1.5,.13,.13,brass)),
    at('throw',part('box',[0,1.5,-.95],[.17,.2,2.5],wood,[-23,0,0])),at('throw',block(0,1.02,-2.06,.62,.16,.6,iron)),at('throw',part('ball',[0,1.24,-2.06],[.46],'#8d8a86')),
    at('throw',block(0,2.1,.5,.92,.78,.62,slate)),at('throw',block(0,2.52,.5,1,.12,.7,brass))];
  const up=(o)=>({...o});
  line.builds.push(
    {id:'catapult',name:'投石机',about:'越过墙砸 34 米内的一片，9 米内够不着。先砸敌人的投石机，走得慢的躲不开',cost:42,hp:30,solid:1.3,foot:1.2,blocks:1.1,way:'around',arm:[2,0],
      shoots:{lob:true,r:34,min:9,every:7,dmg:8,splash:2.6,flight:1.9,pierce:true},parts:sling,
      upgrades:[up({name:'重型投石机',cost:34,hp:46,about:'砸得更重更快，溅得更开',shoots:{lob:true,r:36,min:9,every:5.8,dmg:12,splash:3.1,flight:1.9,pierce:true}})]},
    {id:'drum',name:'战鼓',about:'夜里走近擂响：弩塔 9 秒内快六成，巡逻的伙伴一起出击最要紧的敌人。歇 32 秒能再擂',cost:20,hp:24,solid:1.5,foot:.8,blocks:.8,way:'around',drum:true,
      parts:[...[-1,1].flatMap(x=>[part('box',[x*.52,.62,0],[.16,1.3,.18],bark,[0,0,x*12]),block(x*.5,.07,0,.3,.14,.9,wood)]),block(0,.55,0,1.1,.13,.14,wood),
        part('cyl',[0,1.24,0],[1.26,.86],'#b34a3c',[90,0,0]),part('cyl',[0,1.24,.45],[1.16,.07],'#fff1be',[90,0,0]),part('cyl',[0,1.24,-.45],[1.16,.07],'#fff1be',[90,0,0]),
        part('cyl',[0,1.24,.4],[1.34,.09],brass,[90,0,0]),part('cyl',[0,1.24,-.4],[1.34,.09],brass,[90,0,0]),part('box',[.5,.5,.42],[.07,.62,.07],pale,[0,0,24]),part('box',[.62,.5,.42],[.07,.62,.07],pale,[0,0,-16])]});

  const bench=id=>plan.builds.find(b=>b.id===id);
  // It ripens on its own. No coin turns straight into berries or ore any more.
  Object.assign(bench('garden'),{about:'自己长星莓，长得慢，存满就停。派草灵来照看会快些。',recipes:[],
    grows:{item:'berry',every:110,cap:3,element:'风',ware:[block(0,.12,0,.4,.24,.4,wood),block(0,.25,0,.44,.05,.44,pale),
      part('ball',[-.08,.32,.06],[.2],'#e8485c'),part('ball',[.1,.33,-.03],[.2],'#f36a6a'),part('ball',[0,.4,.02],[.17],'#ff8f86')]}});
  Object.assign(bench('garden').upgrades[0],{about:'长得更快，能多存两颗，耐久提高到 185',done:'扩建完成 · 长得更快',grows:{every:80,cap:5}});
  Object.assign(bench('mill'),{about:'慢慢筛出琥珀晶，存满就停，派岩兽来干活会快些。也锻造弯刀、软甲和坠饰。',
    recipes:bench('mill').recipes.filter(r=>r.make[0]!=='amber'),grows:{item:'amber',every:150,cap:3,element:'岩'}});
  Object.assign(bench('mill').upgrades[0],{about:'筛得更快，能多存两块，锻造多产一份，耐久提高到 185',done:'扩建完成 · 筛得更快',grows:{every:110,cap:5}});

  const den=workshop('den','兽栏','#c78a3a',18,'多出床位，才能多收伙伴，夜里也能多派一只巡逻。',[],({box,bud,spike,pot})=>{
    box('#8d5138',0,.72,-.42,1.9,.72,.12);
    for(const x of [-.92,.92])box('#8d5138',x,.62,.1,.11,.52,1.1);
    for(let i=-3;i<=3;i++)box(i%2?'#c78a3a':linen,i*.34,1.98,-.36,.34,.11,1,0,16);
    for(const [x,z] of [[-.46,.12],[.5,.18]]){pot('#d9a550',x,.46,z,.82,.2);bud('#f3d387',x,.56,z,.62);}
    pot('#5c3a37',0,.5,.74,.5,.26);bud('#ff4959',-.06,.66,.74,.17);bud('#ff6f59',.1,.64,.7,.15);
    spike(brass,0,2.4,-.66,.3,.42,0);
  });
  Object.assign(den,{beds:3,patrol:1,element:null,upgrades:[
    {name:'大兽栏',cost:22,hp:185,beds:6,patrol:2,about:'床位 +6，巡逻 +2，耐久 185',done:'扩建完成 · 床位多了',parts:den.upgrades[0].parts},
    {name:'兽营',cost:38,hp:240,beds:8,patrol:3,about:'床位 +8，巡逻 +3，耐久 240',done:'扩建完成 · 住得下一整营',parts:den.upgrades[0].parts}]});
  delete den.support;
  plan.builds.push(den);
  // Loose crates and stones start in a square of their own, off the lines.
  const loose={well:[7.5,7.5],lamp:[-7.5,7.5],cut:[4.5,14.2],quarry:[14,-4.5],hunter:[14.2,7.5],store:[-14.2,7.5]};
  for(const c of s.field.cargo)if(loose[c.id])c.at=loose[c.id];
  // No trunk stands in the outer line.
  for(const [id,x,z] of [['area-0-2',-6.4,-15.6],['area-0-5',-15.2,-7.4]]){
    const tree=s.pieces.find(p=>p.id===id);
    if(tree)Object.assign(tree,{at:[x,tree.at[1],z]});
  }
  // Raiders make for the gate. Axes go for whatever stands nearest.
  s.waves.watch.chapters[0].brief='先守北关，再守西峡，最后两路齐攻 · 拉道木墙留个门，塔放墙后';
  s.waves.watch.chapters[1].brief='断桥与林哨 · 墙外铺陷阱，弩塔守门，伏击破门斧手';
  return s;
}
const linen='#fff1be';
