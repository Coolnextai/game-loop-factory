// Translate a free region graph into an ordinary first map. Only gameplay
// recipes and engine primitives are shared with the parameterised examples.
import { planEncounters, planInvasion, linkTactics } from './gameplay-plan.js';
import { placeGraph } from './graph-place.js';
import { firstMap, TRIAL_NIGHTS } from './first-layout.js';
import { fillTable } from './spawns.js';
import { fauna, species, defenceData } from './world-design.js';
import { landmark } from './world-sites.js';
import { distance, point, readGraph, requirePlan, segmentGap } from './region-graph.js';
import { GRAPH_VERSION, ELEMENTS } from './graph-brief.js';
import { roomFor } from './kits/catalog.js';
import { applyKits } from './kits/index.js';

const round = p => p.map(n=>+n.toFixed(2));
const extent = z => Array.isArray(z.r) ? Math.max(...z.r) : z.r;
const lengths = (z,r) => z.r instanceof Array ? {size:z.r.map(n=>2*(n+r-z.radius))} : {r};
const angle = (a,b) => Math.atan2(b[0]-a[0],b[1]-a[1]);
const radial = ([x,z],a,r) => round([x+r*Math.sin(a),z+r*Math.cos(a)]);
const side = (p,d) => p[0]>d[0]+5 ? '西' : p[0]<d[0]-5 ? '东' : p[1]>d[1] ? '北' : '南';
function regionRandom(seed,name) {
  let key=seed;
  for (const ch of name) key=Math.imul(key^ch.codePointAt(0),16777619);
  return ()=>((key=(Math.imul(key,1664525)+1013904223)>>>0)/4294967296);
}

// Face the goal on entry. Pick an open camera corridor within its region,
// preferring the opposite side of the first destination.
function opening({start,guard,habitats,zones,edges}) {
  const next=habitats[0]?.home || edges.find(e=>e.a===start || e.b===start)?.a;
  const forward = next && next!==start ? angle(start.at,next.at) : 0;
  const candidates=Array.from({length:16},(_,i)=>i*Math.PI/8);
  const d=guard?.cover==='beacon'?17:guard?9:4;
  const score = a => {
    const at=radial(start.at,a,-d);
    const clear=Math.min(10,...zones.filter(z=>z!==start).map(z=>distance(at,z.at)));
    return clear+Math.cos(a-forward)*2+Math.cos(a)*.8;
  };
  const yaw=candidates.sort((a,b)=>score(b)-score(a))[0];
  return {spawn:radial(start.at,yaw,-d),yaw:yaw*180/Math.PI};
}

function actors(plan,layout,spawn) {
  const {guard,raids,start,habitats,sea,zones}=layout, g=plan.graph;
  const size=[0,1].map(i=>2*Math.ceil(Math.max(roomFor(plan.kits).half??0,Math.abs(spawn[i])+12,
    ...zones.map(z=>Math.abs(z.at[i])+Math.max(extent(z)+6,18)))));
  const data={
    title:plan.title,plays:plan.plays,spawn,startGold:g.startGold??(guard?35:18),
    parts:{worldStyle:sea?'coast':'valley',artStyle:'cel',feedback:'on',...plan.parts},
    terrain:{size,sky:sea?'#99daf6':'#afdded',tint:'#fff4da',grass:sea?'#69bca3':'#8fb870',rock:'#777388',path:'#d3ae80',hills:[]},
    partial:plan.partial??[],cannot:plan.cannot??[],
  };
  if(habitats.length) {
    data.partners=habitats.map(({name,home,element},i)=>{
      const n=ELEMENTS.indexOf(element), p=species({home:home.name,at:home.at},n,fauna);
      p.name=name;
      const beats=habitats[(i+1)%habitats.length].element;
      for(const skill of p.skills) skill.beats=beats;
      return p;
    });
    data.pets={tracking:'habitat',orders:'field',welcome:'choose',sight:12,cost:22,gift:9,xpStep:4,power:.25,advantage:2,rest:8,
      ...(!guard?{goal:habitats.length}:{})};
  }
  if (plan.tactics && habitats.length) planEncounters(plan.tactics,data);
  if (!guard) return data;
  const roads=raids.map(line=>({name:line[0].name,path:line.slice(0,-1).map(z=>z.at)}));
  const posts=[];
  const lanes=raids.flatMap(line=>line.slice(1).map((z,i)=>[line[i].at,z.at]));
  const busy=[spawn,...zones.map(z=>z.at)];
  for (const line of raids) {
    const direction=angle(start.at,line.at(-2).at);
    for(const d of [1,-1]) {
      const candidates=[.62,.89,1.22,.4,1.57,2.1,2.5].flatMap(a=>[6.5,8.4,5].map(r=>radial(start.at,direction+d*a,r)));
      const at=candidates.find(p=>busy.every(q=>distance(q,p)>=2.7)&&lanes.every(([a,b])=>segmentGap(p,a,b)>2.5));
      if (!at) continue;
      busy.push(at);
      posts.push({name:side(at,start.at)+'哨 '+(posts.length+1),at});
    }
  }
  requirePlan(posts.length>=2,'守点周边没有空余阵位，请分散来路');
  const settings={landform:sea?'coast':null,landmark:guard.cover==='beacon'?'beacon':'fire'};
  const defence=defenceData(settings,{roads,posts,hub:guard.at});
  defence.guard.name=guard.name;
  if (g.enemies) defence.enemies.forEach((e,i)=>{e.name=g.enemies[i];});
  const [a,b]=defence.enemies.map(e=>e.name);
  const count=g.waves??3;
  defence.waves=Array.from({length:count},(_,i)=>({
    budget:[4,5,7,8][i],kinds:i?[b,a]:[a],
    from:i===count-1?roads.map(r=>r.name):[roads[i%roads.length].name],
  }));
  if (plan.tactics) planInvasion(plan.tactics,defence);
  Object.assign(data,defence);
  return data;
}

function terrain(s,layout,seed) {
  const {zones,edges,sea,start,guard}=layout;
  const t=s.pieces.find(p=>p.kind==='terrain'), [width,depth]=t.size;
  t.seed=seed;
  const f=t.features=[];
  const water=(at,size,id)=>{
    f.push({type:'dig',at,size,h:-2,edge:1.5});
    s.pieces.push({kind:'water',id,at:[at[0],-2.6,at[1]],size:[size[0],2.22,size[1]]});
  };
  if(sea) water([0,0],[width+4,depth+4],'sea');
  else {
    // A varying skyline follows the extent of this plan.
    // Keep the entire rim clear of planned regions, enemy queues and roads.
    const rnd=regionRandom(seed,'rim');
    for(const axis of [0,1]) for(const sign of [-1,1]) {
      const span=t.size[axis]/2;
      for(let pos=-span;pos<span;pos+=11+rnd()*8) {
        const at=[pos,sign*(t.size[1-axis]/2+2)];
        if(axis) at.reverse();
        const h=3+rnd()*8;
        f.push({type:'plateau',at,r:11+rnd()*4,h,edge:10,wobble:.12});
      }
    }
    t.noise={amp:.6,scale:8};
  }
  for(const z of zones) {
    const space=Math.min(...zones.filter(q=>q!==z).map(q=>distance(q.at,z.at)));
    const r=sea?Math.min(z.radius,space*.43):z.radius;
    const h=z.h;
    f.push({type:'plateau',at:z.at,...lengths(z,r+(sea?0:3)),h,edge:sea?2:4.5,wobble:sea ? .08 : .16});
    const paved=['camp','beacon','harbor','ruins'].includes(z.cover);
    f.push({type:'flat',at:z.at,...lengths(z,Math.min(r-1,paved?6:4)),h,edge:1,...(paved?{paint:'stone'}:{})});
  }
  // A dry map can have as many independent crossings as the design needs.
  for(const [i,{a,b,bridge}] of edges.entries()) if (!sea && bridge) {
    const w=Math.min(9,distance(a.at,b.at)*.33);
    const size=Math.abs(a.at[0]-b.at[0])>Math.abs(a.at[1]-b.at[1])?[w,24]:[24,w];
    water(point(a.at,b.at,.5),size,'channel-'+i);
  }
  const snow=zones.filter(z=>z.cover==='snow');
  if (snow.length) t.snowLine=Math.max(1,Math.min(...snow.map(z=>z.h))-.9);
  const landing=at=>f.push({type:'flat',at,size:[6,6],h:start.h,edge:1});
  landing([s.spawn[0],s.spawn[2]]);
  if (guard) {
    for(const p of s.pieces.filter(p=>p.kind==='post')) landing([p.at[0],p.at[2]]);
    for(const line of layout.raids) {
      const gate=line[0];
      f.push({type:'flat',at:gate.at,size:[24,6],h:gate.h,edge:1});
    }
  }
  const road=(from,to,w)=>f.push({type:'road',from,to,w,edge:1.2});
  road([s.spawn[0],s.spawn[2]],start.at,4);
  for(const p of s.pieces.filter(p=>p.kind==='post')) road(start.at,[p.at[0],p.at[2]],2.6);
  for(const {a,b,raid,bridge} of edges) road(a.at,b.at,raid?5.5:bridge?4.5:3.6);
}

function populate(s,layout,seed) {
  const {start,guard,zones,edges,supplies,sea}=layout;
  const roles={}, pins=[...zones.map(z=>z.at),[s.spawn[0],s.spawn[2]]];
  const ways=edges.map(({a,b})=>[a.at,b.at]);
  ways.push([pins.at(-1),start.at]);
  for(const p of s.pieces.filter(p=>p.kind==='post')) pins.push([p.at[0],p.at[2]]);
  if(guard) {
    const gates=s.pieces.filter(p=>p.kind==='spawner');
    const more=1+(TRIAL_NIGHTS-1)*s.harder.more;
    for(const row of fillTable(s.waves.table,gates,()=>null,undefined,{more})) {
      const gate=gates.find(p=>p.id===row.from);
      ways.push([[row.at[0],row.at[2]],[gate.at[0],gate.at[2]]]);
    }
  }
  const clear=(at,gap)=>pins.every(p=>distance(at,p)>=gap) && ways.every(([a,b])=>segmentGap(at,a,b)>=gap);
  const put=(kind,id,[x,z],props={})=>s.pieces.push({kind,id,at:[x,0,z],ground:true,...props});
  const reserve=(at)=>pins.push(at);
  for (const [i,{a,b,bridge}] of edges.entries()) if(bridge) {
    const length=distance(a.at,b.at), yaw=angle(a.at,b.at)*180/Math.PI;
    const n=Math.min(23,Math.max(3,Math.floor(length*.58)));
    for(let j=0;j<n;j++) {
      const [x,z]=point(a.at,b.at,.5+((j+.5)/n-.5)*.58);
      put('box','plank-'+i+'-'+j,[x,z],{at:[x,.05,z],size:[4.2,.12,length*.58/n*.96],color:j%2?'#a46540':'#c18b5d',yaw,collide:false,surface:'wood'});
    }
  }
  for(const {home,gold} of supplies) {
    const options=Array.from({length:16},(_,i)=>radial(home.at,i*Math.PI/8,3.9));
    const at=options.find(q=>clear(q,2.4))||options.find(q=>clear(q,1.5));
    requirePlan(at,'补给点 '+home.name+' 太拥挤，请换区');
    reserve(at);
    put('chest','cache-'+zones.indexOf(home),at,{name:home.name+'补给',drops:[{gold}],yaw:angle(at,home.at)*180/Math.PI});
  }
  // Each region has its own deterministic scatter stream. Editing one
  // region cannot re-roll unrelated forests or change creature identities.
  for (const [i,z] of zones.entries()) {
    const rnd=regionRandom(seed,z.name);
    const hub=z===start;
    const count=({grove:17,rock:9,ore:11,camp:9,ruins:9,snow:8,harbor:8,beacon:7,grass:5})[z.cover];
    let k=0;
    for(let tries=0;tries<count*18 && k<count;tries++) {
      const a=rnd()*2*Math.PI,r=4+rnd()*Math.max(2,z.radius+(sea?-5:2));
      const at=radial(z.at,a,r);
      const id='area-'+i+'-'+k;
      const cabin=z.cover==='camp' && k<2;
      if(cabin && r<8) continue;
      if(!clear(at,cabin?6:z.cover==='grove'?5:4)) continue;
      if (sea && distance(at,z.at)>z.radius-1.8) continue;
      if(cabin) put('house',id,at,{size:[5,4,4],floors:1,yaw:a*180/Math.PI+180,color:'#ae6844'});
      // A hearth is a solid prop. Keep the spawn and all route junctions
      // clear, even when the start is an ordinary solo campsite.
      else if(hub && !guard && z.cover==='camp' && k===2) put('fire',id,at);
      else if(k<2 && hub) put('lantern',id,at);
      else if(z.cover==='ore') {
        put('box',id,at,{size:[1,1.8+rnd()*3.2,1],color:'#9064d9',yaw:45});
        roles[id]='crystal';
      } else if(z.cover==='harbor'||z.cover==='beacon') put(k%2?'crates':'barrels',id,at);
      else if(z.cover==='ruins') put('cyl',id,at,{r:.65,h:1.4+rnd()*3.6,color:'#ac997c'});
      else if(z.cover==='rock'||(z.cover==='snow'&&k%2)) put('rock',id,at,{yaw:rnd()*180});
      else put('tree',id,at,{h:z.cover==='grove'?6+rnd()*3:3+rnd()*2});
      reserve(at);
      k++;
    }
  }
  s.presentation={pieces:roles};
}

export function buildGraph(design) {
  const {plan,adjustments}=placeGraph(design);
  const layout=readGraph(plan), {guard,habitats}=layout;
  const {spawn,yaw}=opening(layout);
  const data=actors(plan,layout,spawn);
  const camp=firstMap(data), g=plan.graph;
  camp.spawnYaw=yaw;
  Object.assign(camp.views.start,{yaw,camYaw:yaw,name:layout.start.name});
  if (guard) {
    camp.line.guard.parts=landmark(guard.cover==='beacon'?'beacon':'fire');
    if (g.cycle==='watch') camp.waves.watch={dusk:35};
    const foes=Object.values(camp.foeKinds).filter(f=>data.enemies.some(e=>e.name===f.name));
    foes.forEach((f,i)=>{ f.element=habitats.length ? habitats[(i+1)%habitats.length].element : (i?'火':'风'); });
  }
  if (plan.tactics) linkTactics(plan.tactics,camp,layout);
  terrain(camp,layout,g.seed??1);
  populate(camp,layout,g.seed??1);
  const short=applyKits(camp,plan,layout);
  if(short.length)camp.partial=[...(camp.partial||[]),...short];
  camp.worldPlan={version:GRAPH_VERSION,request:structuredClone(plan),...(adjustments?{adjustments}:{})};
  return {camp,data};
}
