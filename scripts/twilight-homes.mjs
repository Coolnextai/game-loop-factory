// The houses on the ridge west of the fire, and the smith who comes to one of them. No road of a raid comes from that
// side (they come from the north, the east, and two from the south and north-east), and the ridge lies outside the
// twelve-metre frame the walls are laid on. So a village grows there and the yard stays free to fight in.
const part=(shape,at,size,color,turn,role)=>({shape,at,size,color,...(turn?{turn}:{}),...(role?{role}:{})});
const block=(x,y,z,w,h,d,c,turn,role)=>part('box',[x,y,z],[w,h,d],c,turn,role);
const log=(x,y,z,w,h,c,turn)=>part('cyl',[x,y,z],[w,h],c,turn);
const stone='#5a7080', dark='#3d4a5c', bark='#6b3d36', wood='#a0623c', pale='#c88850', roof='#b34a3c', deep='#8d3632', plaster='#ecd2a0', brass='#ffc05f', moss='#5f8f56', glass='#456a86', glow='#ffe08a', iron='#2f3a4a', rim='#92b4bf';
export const PLOT=[5.2,2.3,2.9];

// The house takes the left of the plot, an open shed the right.
const base=()=>[block(0,-.42,0,5.2,1.1,2.9,dark),block(0,.17,0,5.1,.1,2.8,stone)];
function house() {
  const p=[...base(),block(-.85,1.2,-.05,3.2,2.05,2.5,plaster)];
  for(const x of [-2.42,.72])for(const z of [-1.28,1.18])p.push(block(x,1.2,z,.2,2.1,.2,bark));
  for(const z of [-1.31,1.21])p.push(block(-.85,2.2,z,3.4,.2,.16,bark),block(-.85,.34,z,3.4,.2,.14,bark));
  // A steep roof in two leaves, its ridge along the house.
  for(const s of [-1,1])for(let i=0;i<4;i++)p.push(block(-.85,2.42+i*.33,s*(1.42-i*.38)-.05,3.9,.17,.56,i%2?deep:roof,[s*41,0,0]));
  p.push(block(-.85,3.67,-.05,4,.2,.26,brass));
  for(const x of [-2.42,.72])for(let i=0;i<4;i++)p.push(block(x,2.36+i*.3,-.05,.14,.32,2.2-i*.54,plaster));
  // Door, step, windows, and the chimney.
  p.push(block(-.35,1.02,1.24,.86,1.62,.12,bark),block(-.35,1,1.31,.66,1.42,.06,wood),block(-.12,1,1.36,.08,.1,.06,brass),block(-.35,.2,1.56,1.1,.14,.42,stone));
  for(const x of [-1.7])p.push(block(x,1.36,1.24,.82,.76,.1,bark),block(x,1.36,1.3,.62,.56,.04,glass),block(x,1.36,1.33,.07,.56,.03,bark),block(x,.9,1.36,.9,.14,.2,moss));
  p.push(block(-2,2.9,-.75,.58,2.2,.58,stone),block(-2,4.05,-.75,.74,.18,.74,dark));
  // The end wall and the back: a window each, a beam across, wood stacked under one.
  p.push(block(-2.47,2.2,-.05,.14,.2,2.5,bark),block(-2.47,.34,-.05,.14,.2,2.5,bark),block(-2.47,1.36,-.05,.1,.8,.92,bark),block(-2.53,1.36,-.05,.05,.6,.72,glass),block(-2.56,1.36,-.05,.04,.6,.07,bark),block(-2.58,.9,-.05,.2,.14,1,moss),block(-2.47,3,-.05,.08,.42,.42,bark));
  p.push(block(-1.55,1.36,-1.33,.82,.76,.1,bark),block(-1.55,1.36,-1.39,.62,.56,.04,glass),block(-1.55,1.36,-1.42,.07,.56,.03,bark));
  for(let i=0;i<6;i++)p.push(log(-.25+(i%3)*.27-(i>2?-.13:0),.42+(i>2?.23:0),-1.52,.25,.44,i%2?pale:wood,[90,0,0]));
  // The shed: a lean roof on two posts.
  for(const z of [-1.2,1.2])p.push(log(2.45,1.1,z,.18,2.1,bark));
  p.push(block(1.62,2.2,0,2.05,.14,2.9,pale,[0,0,-9]),block(1.62,2.3,0,1.9,.08,2.7,roof,[0,0,-9]));
  return p;
}
function ruin() {
  return [...base(),
    block(-2.32,.92,-.1,.24,1.5,2.3,plaster),block(-1.2,.72,-1.26,2.3,1.1,.22,plaster),block(.35,.5,-1.26,.8,.66,.22,plaster),
    block(-1.72,.6,1.2,1.2,.85,.2,plaster),block(.55,1.1,1.18,.24,1.95,.24,bark),block(-2.42,1.1,-1.28,.22,1.95,.22,bark),block(.72,.9,-1.28,.22,1.5,.22,bark),
    block(-.5,.75,.1,3.1,.2,.2,bark,[0,24,17]),block(-.2,.42,-.35,2.6,.18,.2,wood,[0,-31,6]),
    block(-2,1.2,-.75,.62,2.1,.62,stone),block(-1.94,2.22,-.7,.46,.22,.5,dark,[0,12,0]),
    block(.2,.36,.7,.9,.3,.7,stone,[0,33,0]),block(-1.1,.32,.5,.7,.24,.6,dark,[0,-20,0]),
    log(2.42,.72,-1.18,.18,1.2,bark),block(1.75,.42,.35,1.9,.1,1.5,deep,[14,12,-6]),block(1.5,.32,-.7,1.2,.2,.5,wood,[0,-18,0]),
    block(-1.7,1.06,1.21,1,.1,.26,moss),block(-1.2,1.3,-1.27,1.6,.1,.28,moss),block(1.9,.52,.55,.8,.1,.6,moss,[14,12,-6])];
}
const lit=[block(-1.7,1.36,1.34,.6,.54,.05,glow),block(-1.7,1.36,1.37,.06,.54,.04,bark),block(-.35,1.98,1.36,.26,.3,.2,glow)];
// The smith's own: a hearth under the shed, the anvil before it, a rack, a sign.
const smithy=[
  block(1.75,.62,-.72,1.3,.86,1,stone),block(1.75,1.1,-.72,1.42,.14,1.12,dark),block(1.75,1.16,-.7,.9,.1,.66,'#ff8a3c'),part('cone',[1.75,1.42,-.7],[.56,.62],'#ffb347',null,'flame'),
  block(1.75,2.5,-.85,.7,1.5,.6,stone),block(1.75,3.3,-.85,.86,.16,.76,dark),
  log(1.55,.44,.62,.5,.5,bark),block(1.55,.78,.62,.3,.2,.26,iron),block(1.55,.97,.62,.86,.2,.36,iron),block(1.06,.98,.62,.3,.12,.2,rim),block(1.55,1.08,.62,.7,.03,.28,rim),
  block(2.42,1.1,0,.1,.1,1.9,wood),block(2.36,1.02,-.4,.05,.9,.12,rim),block(2.36,1,0,.05,.8,.2,iron),block(2.36,1.04,.42,.05,.7,.1,brass),
  block(.98,2.02,1.3,.7,.5,.08,bark),block(.98,2.06,1.36,.42,.16,.05,rim),block(.98,1.92,1.36,.1,.22,.05,wood)];
const bellows=[block(.98,.62,-.75,.56,.5,.7,wood,[0,0,12]),block(.98,.94,-.75,.6,.1,.74,brass,[0,0,12]),block(.98,.3,-.75,.6,.1,.74,bark),log(1.3,.6,-.75,.14,.5,dark,[0,0,90])];
const anvil=[block(1.55,1.12,.62,.92,.12,.42,'#8b7bff'),block(1.06,1.1,.62,.34,.14,.24,'#8b7bff'),block(1.55,1.2,.62,.5,.05,.2,'#d6f3ff'),block(1.55,.5,.62,.62,.16,.62,brass)];

export function homes(s) {
  const plots=[[-17,-3.1,0],[-23.2,-3.1,0],[-20,3.1,180]].map(([x,z,yaw],i)=>({id:'homestead-'+i,at:[x,z],yaw:yaw*Math.PI/180}));
  for(const [i,p] of plots.entries())
    s.pieces.push({kind:'box',id:p.id,at:[p.at[0],0,p.at[1]],size:[...PLOT],yaw:i===2?180:0,ground:true,color:'#a08a70'});
  const word=(name,about,fight,from)=>({name,about,fight,...(from?{from}:{})});
  s.homes={
    name:'山脊上的旧屋', cost:{gold:26,item:'amber',n:1}, plots, ruin:ruin(), house:house(), lit,
    people:[{id:'smith',name:'铁匠',attire:'smith',wants:{item:'amber',n:2},road:[-33,0],spot:[1.55,2.05],
      say:'找他打铁，升武器品质、改词条',about:'能给武器升品质、改词条',trade:'forge',parts:smithy,top:3,
      grows:[
        {name:'添风箱',about:'亮区宽两成，能打到曜日',gold:34,n:2,bellows:1.2,top:5,parts:bellows},
        {name:'换星铁砧',about:'每次能挡住一次失手，能打到天工',gold:60,n:4,anvil:true,top:6,parts:anvil}]}],
    forge:{
      item:'amber', safe:3,
      grades:[['凡铁',1,'#9aa7b4'],['精锻',1.07,'#d5e2ea'],['淬火',1.15,'#7fd0ff'],['星纹',1.24,'#a795ff'],['雷纹',1.34,'#ffe066'],['曜日',1.46,'#ff9a4a'],['天工',1.6,'#7dffd8']]
        .map(([name,power,color])=>({name,power,color})),
      steps:[[2,.17,1.15,8,1],[2,.145,1.08,12,1],[3,.125,1,18,2],[3,.105,.95,26,2],[3,.09,.88,36,3],[3,.08,.8,50,4]]
        .map(([need,zone,secs,gold,n])=>({need,zone,secs,gold,n})),
      word:{gold:10,n:1,zone:.11,secs:1},
      words:{
        keen:word('锋利','伤害 +10%',{dmgMul:'x1.1'}),
        light:word('轻巧','体力上限 +12',{staminaMax:'+12'}),
        guard:word('护身','生命上限 +6',{hpMax:'+6'}),
        hush:word('敛息','敌人晚两成才看见你',{stealth:'x0.8'}),
        heavy:word('沉铁','伤害 +18%，体力上限 -8',{dmgMul:'x1.18',staminaMax:'+-8'},'mill'),
        stab:word('破隙','背刺大怪伤害 +40%',{ambush:'x1.4'},'mill'),
        breath:word('长息','体力上限 +24',{staminaMax:'+24'},'apothecary'),
        blood:word('活血','生命上限 +12',{hpMax:'+12'},'apothecary'),
        rune:word('导灵','元素伤害 +25%',{elementMul:'x1.25'},'scribe'),
        thrift:word('省力','法杖少耗两成体力',{castCost:'x0.8'},'scribe'),
        kin:word('同心','伙伴伤害 +15%',{petMul:'x1.15'},'garden'),
        lead:word('领队','巡逻名额 +1',{patrols:'+1'},'den'),
      },
    },
  };
}
