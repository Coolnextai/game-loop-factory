// What a camp makes for itself: a garden, a mill, an apothecary, a scribe, and a den that lets more companions stay.
// Placed like any other device, by the player. What they make and ask for are the items of kits/arms.js.
const timber='#814331',bark='#502e30',brass='#ffc05f',linen='#fff1be',slate='#45566b';
export function workshop(id,name,color,cost,about,recipes,fill) {
  const parts=[];
  const part=(shape,color,at,size,roll=0,tilt=0)=>parts.push({shape,color,at,size,turn:[tilt,0,roll]});
  const box=(c,x,y,z,w,h,d,roll,tilt)=>part('box',c,[x,y,z],[w,h,d],roll,tilt);
  const pot=(c,x,y,z,d,h)=>part('cyl',c,[x,y,z],[d,h]);
  const bud=(c,x,y,z,d)=>part('ball',c,[x,y,z],[d]);
  const spike=(c,x,y,z,w,h,r)=>part('cone',c,[x,y,z],[w,h],r);
  box(slate,0,.14,0,2.36,.28,1.94);
  for(let i=-3;i<=3;i++)box(i%2?timber:'#b26d41',i*.33,.32,0,.318,.12,1.94);
  for(const x of [-1,1]){
    box(bark,x,1.13,-.65,.16,1.68,.16);
    box(brass,x,1.76,-.65,.189,.12,.189);
    box(timber,x*.84,1.54,-.64,.09,.56,.11,x*42);
  }
  box(timber,0,1.88,-.65,2.28,.17,.17);
  fill({box,pot,bud,spike});
  const first=parts.slice();
  box(bark,-.99,2.32,-.66,.085,1.08,.085);
  box(color,-.62,2.55,-.66,.72,.43,.064);
  box(brass,-.61,2.55,-.66,.21,.21,.082,45);
  bud(brass,-.99,2.88,-.66,.155);
  for(const x of [-1,1])box(brass,x*.87,.24,.99,.17,.24,.065);
  return {id,name,about,cost,recipes,parts:first,foot:1.18,span:[2.36,1.94],blocks:1.16,way:'around',solid:1.85,hp:125,
    upgrades:[{name:'精制'+name,cost:14,about:'每班多产一份，耐久提高到 185',hp:185,parts}]};
}

/** Four benches, the orders of the day, and what hands and companions mend. */
export function industry(s) {
  const job=(make,fee,...need)=>({make,fee,need});
  const food=['berry',2],ore=['amber',2],med=['tonic',2];
  const order=(name,gold,...need)=>({name,gold,need});
  s.line.camp={shifts:4,radius:21,builds:[
    workshop('garden','星莓圃','#2da770',10,'种星莓。喂伙伴、炼药或卖给商队。',[job(food,1)],({box,bud,spike})=>{
      for(let i=-3;i<=3;i++){
        box(i%2?'#28977d':linen,i*.34,1.94,-.38,.34,.105,.86,0,13);
        box(i%2?'#28977d':linen,i*.34,1.79,.038,.34,.24,.06);
      }
      for(const z of [-.35,.47]){
        box(timber,0,.53,z,1.86,.28,.57);
        box('#c8875e',0,.65,z,1.96,.1,.64);
        for(let i=-2;i<=2;i++){
          bud(i%2?'#64b441':'#24765a',i*.36,.84,z,.49);
          spike('#92ce58',i*.36-.07,1.04,z,.26,.43,25);
          bud('#ff4959',i*.36+.06,.98,z+.16,.195);
        }
      }
    }),
    workshop('mill','选矿场','#36acce',13,'筛出琥珀晶。升级设施或委托制卷。',[job(ore,2)],({box,spike,pot,bud})=>{
      for(let i=0;i<6;i++)box('#aa6649',-.36,1.28,-.27,.12,1.63,.14,i*30);
      for(let i=0;i<12;i++){
        const a=i*Math.PI/6;
        box(i%2?slate:'#7192a2',-.36+Math.sin(a)*.73,1.28+Math.cos(a)*.73,-.27,.4,.22,.36,i*30);
      }
      bud(brass,-.36,1.28,-.06,.35);
      for(let i=-1;i<=1;i++)spike(i?brass:'#ff8740',.56+i*.225,1.02,.14,.45,i?.97:1.57,-i*19);
      pot(slate,.55,.55,.14,1,.38);
      for(const i of [-1,1])box(slate,i*.28,.5,.68,.09,.21,.6);
      box(timber,0,.62,.72,.94,.27,.46);
      for(const i of [-1,0,1])bud(brass,i*.255,.83,.69,.32);
    }),
    workshop('apothecary','熬药坊','#ce5239',12,'两份星莓熬一批药。带在身上能回血。',[job(med,0,food)],({box,pot,bud,spike})=>{
      box(timber,0,1.22,-.62,1.94,.08,.51);
      for(const i of [-1,0,1]){
        const x=i*.54;
        bud(i===0?'#8ae9bd':'#df6464',x,1.43,-.49,.36);
        pot(brass,x,1.636,-.49,.19,.14);
      }
      box('#98453a',.78,1.25,-.33,.4,1.92,.42);
      box(slate,.78,2.19,-.33,.53,.17,.51);
      pot(slate,-.12,.49,.26,1.43,.32);
      for(const i of [-1,0,1])spike(i?brass:'#f76737',i*.23-.12,.84,.5,.36,.72,-i*20);
      bud('#334654',-.12,1.09,.26,1.07);
      pot('#c37446',-.12,1.41,.26,1.13,.15);
      pot('#f58545',-.12,1.5,.26,.91,.06);
      box(timber,-.53,1.57,.27,.084,.83,.084,27);
    }),
    workshop('scribe','书契所','#9660ce',16,'用晶石和金币订购卷轴，或做一根法杖。',[
      job(['fire-scroll',3],4,['amber',1]),job(['ice-scroll',3],4,['amber',1]),
      job(['thunder-scroll',3],6,ore),job(['water-scroll',4],2,['amber',1]),
      job(['staff',1],10,['amber',3]),job(['ranger',1],8,med)
    ],({box,pot,bud,spike})=>{
      for(const x of [-.53,.53])box('#744795',x,2.03,-.21,1.35,.15,1.53,x*-32);
      box(brass,0,2.23,-.21,.17,.17,1.64);
      for(const x of [-.95,.95]){
        box('#643561',x,1.14,.37,.13,1.51,.13);
        bud('#92e9ff',x,1.57,.53,.31);
        spike(brass,x,1.78,.53,.41,.21);
      }
      box(timber,0,.69,.35,1.74,.61,.75);
      box(brass,0,1,.35,1.86,.1,.83);
      box(linen,-.22,1.07,.36,.75,.08,.57);
      for(const x of [.36,.59])pot(linen,x,1.26,.29,.21,.49);
      box('#80dfed',0,1.66,-.37,.35,.35,.095,45);
    }),
  ],market:[
    [order('驿站口粮',9,food),order('北坡修路',12,ore),order('巡林队补给',23,med,food)],
    [order('行军药箱',15,med),order('矿队晚餐',18,ore,food),order('山口警戒',21,['ice-scroll',2],ore)],
    [order('镇门修缮',22,['amber',4]),order('守军换药',18,med,food),order('烽火急件',25,['fire-scroll',2],med)],
  ],grants:[
    {name:'补给材料',items:[{item:'berry',n:10},{item:'amber',n:10},{item:'tonic',n:3},{item:'ranger',n:1}]},
    {name:'卷轴各加 5 张',items:Object.values(s.field.scrolls).map(item=>({item,n:5}))},
  ]};
  const support={
    garden:{to:'ally',items:['berry'],radius:16,threshold:.6,fraction:.45},
    mill:{to:'fort',items:['amber'],radius:16,threshold:.6,fraction:.4},
    apothecary:{to:'hero',items:['tonic'],radius:16,threshold:.5},
    scribe:{to:'shot',items:Object.values(s.field.scrolls),radius:16},
  };
  for(const b of s.line.camp.builds)b.support=support[b.id];
  s.line.camp.repair={item:'amber',fraction:.4,cooldown:2};
  // By hand: how much of it a second, in peace and in a raid; a companion's paws. m: how far the hands reach.
  s.line.camp.mend={hero:.14,war:.06,pet:.04,reach:2.2};
}

const block=(x,y,z,w,h,d,c)=>({shape:'box',at:[x,y,z],size:[w,h,d],color:c}), wood='#a0623c', pale='#c88850';
const part=(shape,at,size,color)=>({shape,at,size,color});
/** They ripen on their own, a little; the den is the fifth. A companion of the right element makes one faster. */
export function benches(s) {
  const plan=s.line.camp;
  const hand=(element)=>{const type=Object.keys(s.pets?.kinds||{}).find(k=>s.pets.kinds[k].element===element);return type?s.foeKinds[type].name:element+'系伙伴';};
  const bench=id=>plan.builds.find(b=>b.id===id);
  // It ripens on its own. No coin turns straight into berries or ore any more.
  Object.assign(bench('garden'),{about:`自己长星莓，长得慢，存满就停。派${hand('风')}来照看会快些。`,recipes:[],
    grows:{item:'berry',every:110,cap:3,element:'风',ware:[block(0,.12,0,.4,.24,.4,wood),block(0,.25,0,.44,.05,.44,pale),
      part('ball',[-.08,.32,.06],[.2],'#e8485c'),part('ball',[.1,.33,-.03],[.2],'#f36a6a'),part('ball',[0,.4,.02],[.17],'#ff8f86')]}});
  Object.assign(bench('garden').upgrades[0],{about:'长得更快，能多存两颗，耐久提高到 185',done:'扩建完成 · 长得更快',grows:{every:80,cap:5}});
  Object.assign(bench('mill'),{about:`慢慢筛出琥珀晶，存满就停，派${hand('岩')}来干活会快些。也锻造弯刀、软甲和坠饰。`,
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
}

/** With no shop to go to, the orders come from the camp itself and the mill forges what is worn. */
export function selfMade(s) {
  const line=s.line;
  // Recover all gear paths even on a day with no raiders and no shops.
  const works=line.camp.builds;
  line.camp.market[0][0].name='守夜口粮';
  line.camp.market[2][0].name='关门修缮';
  works.find(b=>b.id==='garden').about='种星莓，喂伙伴、炼药或交付订单。';
  const craft=(id,ore,fee)=>({make:[id,1],need:[['amber',ore]],fee});
  works.find(b=>b.id==='mill').recipes.push(craft('axe',2,9),craft('vest',3,12),craft('seal',4,14),craft('iron-shield',5,12),craft('long-spear',4,10));
  works.find(b=>b.id==='mill').about='筛出琥珀晶，锻造弯刀、长枪、软甲、坠饰或铁边盾。';
}
