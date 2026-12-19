// The public forecast, encounters, map and outcome all read the same voyage.
// Departure is a separate save. The earlier three trips keep their own rules.
export const portTrip = {
  name:'灯港守夜', theme:'筑塔 · 守港', area:'风车港', color:'#ffbf62',
  intro:'你是风车港的守灯人。守住两路夜兽，让雾中的船队看见回家的路。',
};
export const portName=portTrip.area;
export const sides=['west','east'];
export const sideName={west:'西',east:'东'};
export const ships=[
  {name:'白鹭号',sail:'grain',freight:'粮食',caller:'灶上的米只够今晚。雾里那艘粮船，得靠我们的灯进港。',arrived:'粮船进港！禾婶开锅了，铺里有了热汤和蓝晶。',reward:'粮船补货 · 浓汤入库',gift:'soup',gold:10},
  {name:'砾金号',sail:'iron',freight:'精铁',caller:'粮仓有了底。阿砧还在等铁船，明早要给两座弩台换上钢轮。',arrived:'铁船带回钢轮，三级弩台可以开工了。',reward:'精铁到货 · 解锁三级弩台',gift:'ore',gold:13},
  {name:'归燕号',sail:'family',freight:'归乡的家人',caller:'港外那艘客船上，是出海避雾的家人。让他们再看见家的灯。',arrived:'三艘船都回来了。两岸挂起了迎归灯，航路重新开通。',reward:'家人团聚 · 开放远航',gift:'star',gold:16},
];
export const voyage=n=>ships[n-1]||{
  sail:'trade',name:['潮音号','青螺号','晚风号'][(n-4)%3],freight:['药草','蓝晶','星砂'][(n-4)%3],
  caller:'航路还在。商队带来新货，夜兽也学会了分头包抄。看准哪边先出投石兽。',
  arrived:'商队顺利靠港。仓库收到了随船货物。',reward:'商船补货',gift:['soup','ore','star'][(n-4)%3],gold:16,
};
export const daylight=day=>day===1?300:240;
export const portInfo={
  wick:'信号灯在入夜时点亮，引导雾中的船。夜兽从东西两路袭来。',
  ore:'西崖和水晶坡有矿，麦叔也卖。可打造弩机、升级弩台、做护衣或修风车。',
  wood:'砍黄绳松或找麦叔。能做弩机、木障和护衣，还可修风车、架桥或加固灯座。',
  seed:'星角鹿唤醒的种子。回铁匠铺请阿砧备好树架，种下风铃树。',
  star:'野外拾取或击退雾狼能得到。可做挂饰，钢轮到港后也能用于三级弩台。',
};
export function hour(p){
  const time=Math.max(0,Math.ceil(p.remaining));
  return Math.floor(time/60)+'∶'+String(time%60).padStart(2,'0');
}

// Residents have a workplace, not a menu index. Positions in this table also
// anchor the model, collision, map, action prompt, and the path finder.
export const townsfolk=[
  {id:'pilot',name:'阿汐',role:'引航员',x:-3.39,z:30.91,color:0x3180b1,action:'问阿汐 · 守灯',text:'她看守信号灯，知道哪路先来。备好防线可以提前入夜。'},
  {id:'smith',name:'阿砧',role:'铁匠',x:-7.55,z:24.04,color:0xb45632,action:'找阿砧打造',text:'用仓库和随身材料打造弩机、木障和护具。修风车可每天得到松木。'},
  {id:'vendor',name:'麦叔',role:'杂货商',x:6.85,z:24.44,color:0x238575,action:'和麦叔买卖',text:'买蓝晶和补给，卖掉多余的材料。守住航路后补货更足。'},
  {id:'cook',name:'禾婶',role:'厨娘',x:11.83,z:28.1,color:0xb95670,action:'帮禾婶备餐',text:'每天收一份食材。把饭送上岗，守卫就能给灯座加一层护板。'},
].map(row=>({...row,kind:'resident'}));
export const facilities=[
  {id:'bench',kind:'forge',name:'铁匠铺',action:'使用锻造台',x:-5.83,z:24.6,text:'木材和蓝晶做成弩机，带去路口安装。与两只仓箱共用材料。'},
  {id:'locker',kind:'vault',name:'营地仓箱',action:'打开仓箱',x:5.88,z:31.24,text:'帐篷的两只箱子相通。小岚运回的材料会放在这里，铁匠铺能直接用。'},
  {id:'lockerEast',kind:'vault',name:'营地仓箱',action:'打开仓箱',x:8.02,z:28.88,text:'与旁边的仓箱相通，存入材料能减轻负重。'},
];
export const stations=[...townsfolk,...facilities];
export const station=id=>stations.find(t=>t.id===id);
export const buildings=[
  {id:'inn',kind:'house',x:12.1,z:32.74,r:2.16,angle:-.35},
  {id:'loft',kind:'house',x:-12.68,z:32.13,r:2.3,angle:1.04},
  {id:'shed',kind:'house',x:-12.88,z:22.18,r:1.88,angle:2.13},
  {id:'market',kind:'stall',x:7.18,z:22.44,r:1.32,angle:Math.PI},
  {id:'hearth',kind:'oven',x:12.85,z:26.68,r:.92,angle:-2.55},
  {id:'bench',kind:'forge',x:station('bench').x,z:station('bench').z,r:.83,angle:.56},
];
// Boat pose and solid hull are coupled so the player can wade around the
// ship in all three states. Do not leave an invisible hull at the quay.
function berth(drift){
  const x=21.42+.23*drift,z=31.54+drift,angle=drift?.29:-.18;
  const hull=[-3,-1.5,0,1.5,3].map(offset=>({
    kind:'hull',x:x+Math.sin(angle)*offset,z:z+Math.cos(angle)*offset,r:Math.abs(offset)===3?1.32:1.7,
  }));
  return {x,z,angle,hull};
}
export const berths={local:berth(6.26),docked:berth(0),late:berth(10)};
export const errands=[
  {need:{fish:2},meal:'银鳞鱼粥',why:'守夜的孩子们想喝热粥。溪边有鱼，仓箱里的也算。'},
  {need:{berry:4},meal:'蜜果饼',why:'东岗换了班，想吃点甜的。出镇的路边就有红果。'},
  {need:{nut:3},meal:'霜栗饭',why:'今晚得熬到很晚。我想给两路守卫蒸一锅栗子饭。'},
];
export const errand=day=>errands[(day-1)%errands.length];
export const bounty=5,extraShield=36;
export const startGold=8;
export const travelKit={wood:2,ore:1,wick:1};
export const rates=p=>({buy:p.supply==='late'?1.25:1,sell:.5});
export const prices={ore:6,wood:4,berry:2,nut:4,fish:4,soup:10,star:10,kit:18,fence:10};
export function cargo(p){
  const base={ore:1,wood:2,fish:1,berry:2,nut:1};
  if(p.supply==='late')return {wood:1,berry:2,nut:1};
  return p.supply==='docked'?{...base,ore:4,wood:5,fish:3,soup:2,star:1}:base;
}
export function supplyLeft(s,id){
  const offer=s.port.stock?.vendor;
  return (offer?.period===s.days?offer.left:cargo(s.port))[id]||0;
}
export function offered(s,id){
  return supplyLeft(s,id)>0&&s.wallet.gold>=Math.round(prices[id]*rates(s.port).buy);
}
export const equipment={
  kit:{name:'打造弩机',gift:'kit',need:{wood:1,ore:2},again:true,info:'拿到岔口安装。常驻一座自动射击的弩台，优先拦截投石兽。'},
  fence:{name:'扎束木障',gift:'fence',need:{wood:2},again:true,info:'带到路口竖起。减速经过的夜兽并削弱投石，天亮后拆除。'},
};
export const towerCost=[null,{kit:1},{wood:2,ore:2},{star:1,ore:3}];
export const towerRange=11;
export const towerStats=[
  null,{damage:14,delay:1.06},{damage:19,delay:.99},{damage:26,delay:.93},
];
export const patrols=[
  {x:-35,z:30,name:'西崖雾狼'},{x:37,z:7,name:'守矿雾狼'},
  {x:45,z:-20,name:'晶坡雾狼'},{x:-26,z:-7,name:'林间雾狼'},
  {x:40,z:33,name:'海岸雾狼'},{x:1,z:-44,name:'山脊雾狼'},
];
