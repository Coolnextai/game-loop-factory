// The kits put on a planned map (SU.62). A plan says which (kits/catalog.js); each finds its own ground (kits/site.js)
// and adds its part to the level's data. The camp that was made by hand and a game made from one sentence are put
// together by the same functions, so what is improved in one is had by the other.
import { wholeKits } from './catalog.js';
import { siteOf, polar, heading, distance } from './site.js';
import { HANDS, armoury, fieldworks, footings, fortifications, hearth, ruins } from './stations.js';
import { CELL, FRAME, ramparts } from './ramparts.js';
import { emblems, goods, hero, sets, spoils, weapons } from './arms.js';
import { SCROLLS, CARGO, powers, primes, scrolls } from './elements.js';
import { catching, following, keep, raising, rarity } from './partners.js';
import { companions, invaders, moves } from './creatures.js';
import { elites, seasoned, temper, troops, warfare } from './army.js';
import { clock, drills, nights, opening } from './day.js';
import { benches, industry, selfMade } from './workshops.js';
import { PLOT, village } from './village.js';
import { bites, roam } from './outdoors.js';

// How a companion behaves in the wild, told to whoever goes looking for it.
const HINTS={
  游走:p=>`在${p}游走，受惊就跑。等它折返，再慢慢靠近。`,
  伏击:p=>`常在${p}伏击。留意头顶的警觉提示，锁定后再贴近。`,
  蓄爆:p=>`出没在${p}。看到蓄力先离开脚下的爆裂范围。`,
  追击:p=>`在${p}见人就追。先找一块空地，别让石头挡住退路。`,
  熟睡:p=>`在${p}睡着。蹲下慢慢靠近，别吵醒它。`,
};

const PUT={
  gear({s,raiders}) {
    goods(s);emblems(s);spoils(s,raiders);
    s.start={...s.start,equip:{weapon:'camp-blade'}};
    weapons(s);hero(s);
    s.looks={...s.looks,vest:{trim:'copper'},cutlass:{trim:'copper'}};
  },
  defences({s,site}) {
    site.yard();
    s.pieces=s.pieces.filter(p=>p.kind!=='post');
    armoury(s);footings(s);fortifications(s);hearth(s);ruins(s);fieldworks(s);ramparts(s);
    // The squares to build on come with the camp's plan; a bench is one more thing that can stand in one.
    s.line.camp ||= {shifts:0,radius:21,builds:[],market:[],grants:[],...structuredClone(HANDS)};
    Object.assign(s.line.camp,{cell:CELL,frame:FRAME});
    s.line.lose='营火熄灭 · 明晚休战，采晶重建';
    s.modes={...s.modes,assist:true,battle:true};
  },
  elements({s,site}) {
    scrolls(s);
    // Each crate in a square of its own, off every road a raid comes by.
    const {home}=site, put=[], start=[s.spawn[0],s.spawn[2]];
    const squares=[];
    for(const d of [7.5,13.5])for(let a=-d;a<=d;a+=3)for(const p of [[a,d],[a,-d],[d,a],[-d,a]])squares.push([p[0]+home[0],p[1]+home[1]]);
    for(const [id,name,want,what] of CARGO){
      const goal=[want[0]+home[0],want[1]+home[1]];
      const at=squares.filter(p=>site.off(p,site.marches)>3.4&&distance(p,start)>3&&put.every(q=>distance(p,q.at)>5.5))
        .sort((a,b)=>distance(a,goal)-distance(b,goal))[0];
      if(at)put.push({id,name,at,...what});
    }
    s.field=powers(put);
    primes(s);
  },
  bonds({s,site,layout}) {
    keep(s);catching(s);following(s);
    const kinds=s.pets.kinds, of=type=>s.foeKinds[type];
    rarity(s,Object.fromEntries(Object.keys(kinds).map(t=>[t,of(t).hp<20?0:of(t).hp<36?1:2])));
    companions(s.bodies,kinds);
    raising(s,site.home);
    primes(s);moves(kinds);
    s.pets.fieldNotes=Object.fromEntries(Object.entries(kinds).map(([t,k])=>[t,(HINTS[of(t).reaction]||HINTS.伏击)(k.home)]));
    // Whatever does not run and does not sleep stands its ground when it is found.
    bites(s,Object.keys(kinds).filter(t=>!['游走','熟睡'].includes(of(t).reaction)).map(t=>[t,of(t).reaction==='追击'?12:10,2]));
  },
  army({s,site,raiders,as}) {
    elites(s,{of:raiders[0],front:site.lanes[0].name});
    temper(s,as);
    invaders(s.bodies,{roll:as.roll,fly:as.fly,title:s.foeKinds.monarch.name});
    s.line.squad={range:11.7,interval:2.2,damage:4};
    warfare(s);troops(s);seasoned(s);
    as.heavy='shell';
  },
  nights({s,site,on,as,raiders}) {
    const [w,d]=site.field.size;
    const {used}=nights(s,{at:site.home,chart:[site.field.at[0],site.field.at[2],Math.max(w,d)],
      kinds:{light:raiders[0],high:raiders[1],...(on.has('army')?{heavy:as.heavy,king:'monarch'}:{})}});
    const watch=s.waves.watch;
    clock(watch);
    if(on.has('army')){
      drills(s);
      watch.clock.opening=opening(watch.chapters[0].table,site.lanes.filter(l=>used.includes('gate-'+l.id)).map(l=>l.id));
    }
  },
  workshops({s,on}) {
    const {cell,frame}=s.line.camp;
    industry(s);selfMade(s);
    Object.assign(s.line.camp,{cell,frame});
    benches(s);
    if(!s.pets)s.line.camp.builds=s.line.camp.builds.filter(b=>b.id!=='den');
  },
  village({s,site,why}) {
    const row=site.row(PLOT);
    if(row)village(s,{plots:row.plots,road:row.road,name:'路边的旧屋'});
    else why.push('旧屋没有空地可放，这一版先不放');
  },
  outdoors({s,site,as}) {
    s.sense={...s.sense,watchDay:true};
    for(const p of s.pieces)if(p.kind==='foe')p.watch=false;
    site.tools={polar,heading,distance};
    const {tents,where}=roam(s,site,as);
    s.presentation.trails.tents=tents;
    const say=(id,use,list)=>{s.items.find(i=>i.id===id).text=use+(list.length?list.join('、')+'或':'')+'击退夜袭获得。';};
    say('amber','3 枚可替代一次防御升级的金币。',where.ore);
    say('berry','2 枚可在宠物背包强体或磨牙。',where.fruit);
  },
};

/** Which pieces the drawing dresses as what: its own knowledge is of shapes, never of a level. */
function marks(s,{zones,start}) {
  const of=(...covers)=>zones.map((z,i)=>({z,i})).filter(({z})=>covers.includes(z.cover)&&z!==start)
    .map(({i})=>s.pieces.filter(p=>p.id?.startsWith('area-'+i+'-')).map(p=>p.id));
  const groves=of('grove'), snow=of('snow').flat(), trees=new Set(s.pieces.filter(p=>p.kind==='tree').map(p=>p.id));
  const field=s.pieces.find(p=>p.kind==='terrain'), pines=zones.find(z=>z.cover==='snow')||zones.find(z=>z!==start);
  const home=start.at, out=pines?heading(home,pines.at):0;
  s.presentation={stalls:[],boundaries:[],...s.presentation,trails:{
    snowTrees:snow.filter(id=>trees.has(id)),
    bridge:s.pieces.filter(p=>p.id?.startsWith('plank-')).map(p=>p.id),
    groves:[of('grass').flat(),groves[0]||[],snow,of('rock','ruins').flat(),groves.slice(1).flat()],
    crystals:of('ore').flat().filter(id=>s.presentation.pieces?.[id]==='crystal'),
    passages:s.pieces.filter(p=>p.kind==='spawner').map(p=>p.id),
    cabins:[],signals:[],structures:[],ramparts:[],tents:[],
    ...s.presentation?.trails,
    frontier:pines?{pines:polar(pines.at,out,Math.min(pines.radius+2,field.size[0]/2-Math.hypot(...pines.at)-6))}:{},
  }};
}

function deep(v,say) {
  if(typeof v==='string')return say(v);
  if(Array.isArray(v))return v.map(x=>deep(x,say));
  if(v&&typeof v==='object')for(const k of Object.keys(v))v[k]=deep(v[k],say);
  return v;
}
// What is said of a companion, in a game that has none.
const ALONE=[['挥剑、伙伴或火油','挥剑或火油'],['火油、伙伴或挥剑','火油或挥剑'],['或带伙伴上前破盾','或上前挥剑破盾'],['最虚弱的主角或伙伴','受伤的主角'],
  ['，受伤和养伤的伙伴也都好了',''],['同行伙伴追击目标。',''],['喂伙伴、',''],[' · 驯兽',''],['，巡逻的伙伴一起出击最要紧的敌人',''],
  [/，?派.系伙伴来(干活|照看)会快些/g,''],['2 枚可在宠物背包强体或磨牙。','']];
/** Nothing is left pointing at what is not there, whichever kits were put on. */
function tidy(s,on) {
  const drop=bad=>{ // a piece of gear goes with its set and with what earns it
    const sets=new Set(s.items.filter(bad).map(i=>i.set?.id).filter(Boolean));
    s.items=s.items.filter(i=>!bad(i)&&!sets.has(i.set?.id));
    s.quests=s.quests?.filter(q=>!sets.has(q.set));
  };
  if(!on.has('elements')){
    drop(i=>i.id==='staff'||i.fight?.elementMul||i.set?.fight?.elementMul);
    // Told in blows that can still be struck.
    for(const q of s.quests||[])if(q.goal?.count==='feat:counter-bow'){q.goal={count:'feat:shot',n:12};q.text='用弓打倒敌人';}
  }
  // Where a thing is had from is said by the outdoors, which knows (roam); without it, from the raids.
  if(!on.has('outdoors'))for(const i of s.items)if(i.text)i.text=i.text.replace(/[^。]*夜袭获得。/,on.has('nights')?'击退夜袭获得。':'');
  if(!s.pets){
    const theirs=x=>x&&(x.petMul||x.patrols);
    drop(i=>theirs(i.fight)||theirs(i.set?.fight));
    if(s.homes){
      s.homes.people=s.homes.people.filter(p=>p.trade!=='tame');
      s.homes.brew={...s.homes.brew,soups:s.homes.brew.soups.filter(b=>!theirs(b.fight))};
      s.homes.forge.words=Object.fromEntries(Object.entries(s.homes.forge.words).filter(([,w])=>!theirs(w.fight)));
    }
    const say=t=>ALONE.reduce((t,[a,b])=>t.replaceAll(a,b),t);
    for(const k of Object.keys(s))if(k!=='pieces')s[k]=deep(s[k],say);
  }
  const items=new Set(s.items.map(i=>i.id)), kinds=new Set(Object.keys(s.foeKinds));
  s.foeLoot=Object.fromEntries(Object.entries(s.foeLoot||{}).filter(([k])=>kinds.has(k)));
  s.loot=(s.loot||[]).filter(l=>l.entries.every(e=>items.has(e.item)));
  s.progression=[...new Set(s.progression)];
}

// What a kit has to have left in a level to have been put on at all.
const HAS={
  gear:s=>s.items?.some(i=>i.fight?.weapon==='bow')&&s.quests?.length,
  elements:s=>s.field?.cargo?.length,
  bonds:s=>s.pets?.home&&s.pets.traits&&Object.values(s.pets.kinds).every(k=>k.skills.length>2),
  defences:s=>s.line?.builds.some(b=>b.gate)&&s.line.guard.upkeep,
  army:s=>s.line?.lanes.every(l=>s.line.squad.columns[l.id]?.length)&&s.foeKinds.monarch,
  nights:s=>s.waves?.watch?.clock&&s.waves.watch.chapters?.length===3,
  workshops:s=>s.line?.camp?.builds.some(b=>b.recipes?.length),
  village:s=>s.homes?.plots.length,
  outdoors:s=>s.wilds?.sites.length&&s.wilds.sites.every(w=>s.pieces.some(p=>p.site===w.id)),
};
/** The kits a plan asked for that are not in the level made from it, by name. */
export const missingKits=(s,plan)=>wholeKits(plan.kits||[]).filter(k=>!HAS[k.id](s)).map(k=>k.name);

const DAY={outdoors:'白天出门采集打猎',bonds:'收服伙伴',defences:'在家周围自由设防',nights:'天黑前回来守夜'};
/** plan.kits put on a level that buildGraph has just made. Returns what could not be done, in words. */
export function applyKits(s,plan,layout) {
  const list=wholeKits(plan.kits||[]), on=new Set(list.map(k=>k.id)), why=[];
  if(list.length) {
    const raiders=Object.keys(s.foeKinds).filter(k=>!s.pets?.kinds[k]);
    const moving=m=>raiders.find(k=>s.bodies[s.foeKinds[k].body]?.move===m);
    const as={roll:moving('roll')||raiders[0],fly:moving('fly')||raiders[1],heavy:null};
    s.presentation ||= {};s.presentation.trails ||= {};
    const c={s,plan,layout,on,why,raiders,as,site:siteOf(s,layout,plan.graph.seed??1)};
    // The order the parts need one another in: what is carried, what is built, what it is made of, who fights, when.
    for(const id of ['gear','defences','elements','bonds','army','nights','workshops','village','outdoors'])if(on.has(id))PUT[id](c);
    if(on.has('gear'))sets(s);
    for(const b of Object.values(s.bodies))if(b.move==='fly')b.aloft=true; // struck where it is seen (bodies.js)
    c.site.fill();
    marks(s,layout);
    if(on.has('gear'))tidy(s,on);
    s.about=Object.keys(DAY).filter(id=>on.has(id)).map(id=>DAY[id]).join('，')+'。';
  }
  if(plan.words?.length) {
    const map=new Map(plan.words), any=new RegExp([...map.keys()].sort((a,b)=>b.length-a.length).map(w=>w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|'),'g');
    const say=t=>t.replace(any,w=>map.get(w));
    for(const k of Object.keys(s))if(k!=='pieces')s[k]=deep(s[k],say);
    for(const p of s.pieces)if(p.name)p.name=say(p.name);
  }
  return why;
}
