// The author chooses the experiences, extent and landform. No existing map,
// asset placement, demo ID or title participates in the layout.
import { seededRange } from './random.js';
import { PIERCE_COST } from './tactics-rules.js';
import { PLAYS } from './plays.js';
import { firstMap } from './first-layout.js';
import { furnishWorld, landmark } from './world-sites.js';
import { LAND, needsOf } from './world-options.js';

export const WORLD_PROMPT = '新建世界可用紧凑格式 {"title":"…","plays":["pets","td"],"world":{"landform":"valley","seed":42,"pace":"long","habitats":4,"approaches":2,"cycle":"watch","landmark":"fire"},"parts":{"artStyle":"cel"},"partial":[],"cannot":[]}。landform 可用 valley 河谷、coast 狭长海堤、ridge 高地。pace 选 short 或 long，seed 是 1 到 999999 的整数。捉宠才写 habitats（2 到 5）；塔防才写 approaches（1 到 3）、cycle（watch 开战入夜或 day）、landmark（fire 篝火或 beacon 灯塔）。局部坐标与具体数值自定义用原详细格式，两种格式不混用。切勿用已有地图代替要求的新建世界。';
const choices = (v,list,k) => {
  if (!list.includes(v)) throw new Error(k+' 可选 '+list.join('、'));
  return v;
};
function count(n,min,max,k) {
  if (!Number.isInteger(n) || n<min || n>max) throw new Error(k+' 需要 '+min+' 至 '+max+' 的整数');
  return n;
}
function known(x,keys) {
  if (!x || typeof x!=='object' || Array.isArray(x)) throw new Error('需要世界设计对象');
  for (const k of Object.keys(x)) if (!keys.includes(k)) throw new Error('无法保留字段 '+k+'，请检查世界格式');
}
export function worldRequest(input) {
  known(input,['title','plays','world','parts','partial','cannot']);
  const {title,plays,world:w} = input;
  if (!Array.isArray(plays) || !plays.length || new Set(plays).size!==plays.length ||
      plays.some(p=>!Object.hasOwn(PLAYS,p) || !PLAYS[p].world)) throw new Error('请指定已支持的玩法');
  const needs = needsOf(plays);
  const hunt = needs.has('habitats'), defence = needs.has('guard');
  known(w,['landform','seed','pace',...(hunt?['habitats']:[]),...(defence?['approaches','cycle','landmark']:[])]);
  const landform = choices(w.landform,Object.keys(LAND),'地形');
  return {title, plays: [...plays], world:{
    landform, seed:count(w.seed??1,1,999999,'种子'), pace:choices(w.pace??(hunt?'long':'short'),['short','long'],'路程'),
    ...(hunt?{habitats:count(w.habitats??4,2,5,'栖息地')}:{}),
    ...(defence?{approaches:count(w.approaches??2,1,3,'来路'),cycle:choices(w.cycle??'watch',['watch','day'],'昼夜'),
      landmark:choices(w.landmark??(landform==='coast'?'beacon':'fire'),['beacon','fire'],'守点')}:{}),
  }};
}
// The axes are those of the whitebox: +z forward (north), +x left (west).
// A return trip has its own path. Attacks use the southern flank or the
// two ends of a causeway. Keep the fields around the junction clear.
function regions(w,rnd) {
  const sea = w.landform==='coast', river = w.landform==='valley';
  const hunt = !!w.habitats, defence = !!w.approaches;
  const reach = (w.pace==='long'?32:river && hunt?24:21) + Math.floor(rnd()*4);
  const laneLength = Math.round(reach*(hunt ? .82 : 1.12));
  const span = Math.max(reach, laneLength);
  const size = sea ? [2*Math.max(span+18,43),hunt?60:46]
    : [2*(span+14), 2*Math.max(hunt?reach+15:25,defence?laneLength+14:24)];
  const hub = [0,0], spawn = !defence ? [0,-9] : w.landmark==='beacon' ? [0,-18] : [2,-9];
  const roads = [], posts = [], trails = [], habitats = [];
  const supplies = [];
  const trail = (name,...path)=>trails.push({name,path});
  const bridge = river && hunt ? Math.max(16,Math.round(reach*.51)) : 0;
  if (hunt) {
    const sites = sea ? [
      ['潮池',[6,6]],['西岬松林',[reach,8]],['东岸晶洞',[-reach,9]],
      ['北滩',[0,14]],['南礁',[-10,-14]]
    ] : [
      ['营地北草坡',[5,7]],['西侧红杉林',[reach,5]],['东边紫晶矿场',[-reach,6]],
      [river?'过桥 · 北岭雪线':'高台背面',[2,reach+1]],['西南石林',[reach,-12]]
    ];
    for (const [i,[home,point]] of sites.slice(0,w.habitats).entries()) {
      const at = [point[0]+Math.floor(rnd()*3)-1,point[1]];
      const way = [hub];
      if (i===3 && river) way.push([0,bridge-5],[0,bridge+5]);
      else if (i===1 || i===2) {
        const side = Math.sign(at[0]);
        // Branch past the houses. With shorter trips the river must still
        // leave a dry strip for both the road and the resource at the end.
        if (!sea) way.push([side*5,7]);
        way.push([side*Math.round(reach*.63),sea?5:7+Math.floor(rnd()*2)]);
      } else if (i>0) way.push([Math.round(at[0]*.54),at[1]+Math.round(rnd()*4)-2]);
      way.push(at); trail(home,...way);
      habitats.push({at,home,zone:(sea?['tide','woods','ore','beach','reef']:['meadow','woods','ore','summit','rocks'])[i]});
      if (i>0) supplies.push([at[0]+(at[0]>0?-4:4),at[1]+(i===4?-4:i===3?1:4)]);
    }
    if (bridge && w.habitats<4) {
      trail('河谷补给',hub,[0,bridge-5],[0,bridge+5],[0,reach]);
      supplies.push([0,reach]);
    }
  }
  if (defence) {
    const names = sea?['西堤','东栈桥','南引桥']:river?['西峡口','东古道','南隘口']:['左侧山道','右侧山道','石阶'];
    for(let i=0;i<w.approaches;i++) {
      const d = i===0?1:-1;
      const offset = Math.round(rnd()*4);
      const path = i===2 ? [[0,sea?-17:-laneLength],[0,-10]]
        : sea ? [[d*laneLength,-1],[d*15,-3+offset],[d*7,0]]
        : river ? [[d*(14+offset),-laneLength],[d*(16+offset),-15],[d*9,-7]]
        : [[d*laneLength,-14-offset],[d*13,-15],[d*9,-5]];
      roads.push({name:names[i],path});
      const positions = i===2 ? [[-4,-11],[4,-13]] : sea ? [[d*5,-4],[d*12,4],[d*16,-5]]
        : [[d*5,-4],[d*10,-3],[d*12,-12]];
      for (const [j,at] of positions.entries()) posts.push({at,name:names[i]+['内哨','侧翼','前哨'][j]});
    }
    if (!hunt) supplies.push([5,6],[-5,6]);
  }
  return {hub,spawn,size,reach,bridge,roads,posts,trails,habitats,supplies};
}

export const fauna = [
  ['绒灯狐','火','roll','ball','#e87a34','#ffde79','星火','灼尾','fighter'],
  ['林风鸮','风','fly','cone','#21876e','#c9ee78','叶刃','风暴','wanderer'],
  ['晶背螯','岩','scuttle','box','#8360bc','#69e6ef','石针','棱光','fighter'],
  ['霜翎','冰','fly','ball','#6ba7df','#e6fbff','霜羽','冻雨','critter'],
  ['赤角犀','雷','scuttle','box','#944639','#fae252','雷鸣','落雷','fighter'],
];
// The shore has its own encounter pool. A fast retreating species has a
// shorter reach than a pursuing one, so it cannot kite indefinitely at
// the exact distance at which the partner stops to attack.
const shoreFauna = [
  ['灯芯貂','火','roll','ball','#db813e','#ffdf7a','烛火','跳焰','fighter'],
  ['海风雀','风','fly','cone','#3392c8','#dfefee','疾羽','涡流','wanderer'],
  ['礁石龟','岩','scuttle','box','#4d7856','#9bccd8','岩片','回旋','fighter'],
  ['浮冰鲛','冰','fly','cone','#538dd3','#dedfff','寒潮','冰棱','critter'],
  ['电光鳗','雷','roll','cyl','#a07541','#fbe565','雷珠','闪电','fighter'],
];
export function species({home,at},i,pool) {
  const [name,element,move,shape,color,accent,basic,skill,behave] = pool[i];
  const beats = i%2?'火':'风';
  return {name,element,move,shape,color,accent,at,home,behave,resting:false,
    wildSpeed:i===3?3:3.6,notice:5,dazed:5,wakeHpPct:100,
    hp:24+i*3,speed:6,foeHp:5+i,worth:6,plate:0,
    skills:[{name:basic,dmg:2,every:.9,r:[12,6,9,7,10][i],color,beats},
      {name:skill,dmg:4,every:1,r:12,color:accent,beats,cost:24+i*2,splash:4,
        ...(i%2 ? {slow:40,seconds:2} : {pierce:true})}]};
}
export function defenceData(w,r) {
  const sea = w.landform==='coast', beacon = w.landmark==='beacon';
  const a = sea?'潮壳蟹':'青铜甲兽', b=sea?'逐浪鸥':'夜巡翼';
  const ways = r.roads.map(p=>p.name);
  return {
    guard:{name:beacon?'引航灯塔':'营火台',at:r.hub,hp:62,shape:'cyl',color:'#f59b39'},
    roads:r.roads, posts:r.posts, free:!sea,
    tower:{name:sea?'潮弩':'松木连弩', shape:'cyl',color:sea?'#358a9a':'#b75234',cost:30,hp:22,dmg:4,every:.82,r:12,
      upgrade:{name:'穿甲重弩',cost:PIERCE_COST,dmg:7,pierce:true}},
    wall:{name:'拒马',color:'#895744',way:'around',hp:22,cost:18},
    enemies:[
      {name:a,move:'scuttle',shape:'box',color:sea?'#c74736':'#337271',accent:'#f4bf51',foeHp:6,worth:5,plate:0},
      {name:b,move:'fly',shape:'cone',color:'#6656ad',accent:'#91ddfd',foeHp:5,worth:6,plate:0}],
    waves:[{budget:4,kinds:[a],from:[ways[0]]},{budget:5,kinds:[b,a],from:ways.slice(-1)},
      {budget:7,kinds:[a,b],from:ways}],
    gap:6, gold:45,harder:{hp:.18,dmg:.1,more:.08,carry:.5},
    growth:{heroHp:8,towerDmg:2,heroName:'守望者之心',towerName:'精钢弦',boon:'磨锋',boonCost:25},
  };
}

export function designWorld(input) {
  const request = worldRequest(input), w = request.world, rnd=seededRange(w.seed);
  const r = regions(w,rnd), sea = w.landform==='coast';
  const data = {
    title:request.title,plays:request.plays,spawn:r.spawn,startGold:w.approaches?35:18,
    parts:{worldStyle:sea?'coast':'valley',artStyle:'cel',feedback:'on',...input.parts},
    terrain:{size:r.size,sky:sea?'#a7e4fa':'#fcd69c',tint:'#fff5d7',grass:sea?'#8bbf99':'#90b768',rock:'#817b8e',path:'#ddb887',hills:[]},
    ...(w.habitats?{partners:r.habitats.map((site,i)=>species(site,i,sea?shoreFauna:fauna)),
      pets:{tracking:'habitat',welcome:'choose',orders:'field',sight:12,cost:22,gift:9,xpStep:4,power:.25,advantage:2,rest:8,
        ...(!w.approaches?{goal:w.habitats}:{})}}:{}),
    ...(w.approaches?defenceData(w,r):{}),
    partial:input.partial??[],cannot:input.cannot??[],
  };
  const camp = firstMap(data);
  if (camp.line) {
    camp.line.guard.parts=landmark(w.landmark);
    if (w.cycle==='watch') camp.waves.watch={dusk:35};
    const types = Object.values(camp.foeKinds).filter(f=>data.enemies.some(e=>e.name===f.name));
    types.forEach((f,i)=>{ f.element=i%2?'火':'风'; });
  }
  furnishWorld(camp,w,r,rnd);
  const wild=camp.pieces.filter(p=>p.pet);
  const habitats=r.habitats.map(({zone,home},i)=>({zone,home,actor:wild[i].id}));
  camp.worldPlan={version:1, request, habitats, trails:r.trails, supplies:r.supplies, bridge:r.bridge};
  return {camp,data};
}
