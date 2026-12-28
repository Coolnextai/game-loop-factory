// Rebuild the independent SU.59 playtest from the previous wish.
// No branches on the name of this work exist in the runtime.
import fs from 'node:fs';
import { publishRoutes } from './bake-nav.mjs';
import { twilight } from './twilight.mjs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildGraph } from '../src/act/graph-build.js';
import { marketSquare, resources } from '../src/act/outpost.js';
import { goods, spoils } from '../src/act/kits/arms.js';
import { keep } from '../src/act/kits/partners.js';
import { armoury } from '../src/act/kits/stations.js';
import { ORIGINAL } from '../platform/src/entries.js';
import { workFile } from '../platform/src/works.js';

const read = name => JSON.parse(fs.readFileSync(new URL('../'+name, import.meta.url)));
const shape = (shape, at, size, color, extra={}) => ({ shape, at, size, color, ...extra });
const trim = '#ffcc6c', iron = '#394461', oak = '#9e4f32';
function masks(bodies) {
  for(const [key,b] of Object.entries(bodies)) {
    if(key==='carapace') continue;
    const enemy = key === 'kind5' || key === 'kind6';
    const accent = key==='kind5'?'#fa5931':key==='kind6'?'#6ed9ff':b.parts[0].color;
    const mark = b.move === 'roll' ? {role:'keep'} : {};
    if (enemy) {
      b.parts[0].shape = 'ball';
      b.parts[0].size = [.88];
      b.parts[0].color = key==='kind5'?'#9d2d2d':'#47357a';
      b.parts.push(shape('cyl',[0,.795,0],[.8,.088],trim,mark),
        shape('cone',[0,.909,0],[.74,.325],iron,mark),shape('ball',[0,.58,.498],[.19],accent,mark));
    }
    for(const s of [-1,1]) {
      b.parts.push(shape('cone',[s*.27,.87,.13],[.224,.422],enemy?trim:accent,{ ...mark,turn:[-13,0,-s*23] }));
      if(enemy) b.parts.push(shape('box',[s*.14,.64,.5],[.298,.094,.1],iron,{ ...mark,turn:[0,0,s*17] }),
        shape('cone',[s*.21,.343,.47],[.091,.18],'#fffadb',{ ...mark,turn:[180,0,0] }),
        shape('cone',[s*.34,.69,-.23],[.29,.49],accent,{ ...mark,turn:[-42,0,-s*27] }));
    }
  }
}
export function daybreak() {
  const plan=read('docs/data/gameplay/dusk.json').input;
  const g=plan.graph;
  g.branches[0][5]=39;g.branches[1][5]=42;g.branches[2][5]=39;
  g.branches[3][5]=39;
  g.branches.push(['远峰遗迹','rock','晶矿','path','南',33,12,9],['白果林','grove','林地','path','北',33,13,7],['黑石滩','rock','暮光营地','path','西南',26,9,1],['旧驿道','grass','暮光营地','path','西北',31,11,2]);
  g.paths.push(['远峰遗迹','河谷草坡'],['雪岭','林地'],['白果林','雪岭']);
  g.entrances=[['北关','camp','暮光营地','北',46,11,3],['西峡','rock','暮光营地','西',52,11,3],['断桥哨','rock','黑石滩','南',36,11,4],['林中关口','grove','旧驿道','北',35,11,5]];
  g.supplies.push(['远峰遗迹',29],['白果林',25]);
  plan.tactics.sorties=[[1,1,6],[2,2,5],[0,1,9]];
  const s=buildGraph(plan).camp;
  const gallery=read('src/act/levels/oasis.json');
  const plated={...s.foeKinds.kind5,name:'岩甲兽',body:'carapace',hp:20,worth:9,speed:3.4,plate:4,
    assault:'重甲',element:'岩',gnaw:4,poise:6,armor:true,fears:'fire'};
  s.bodies.carapace=structuredClone(gallery.bodies.scorpion);
  s.bodies.carapace.name='岩甲兽';
  s.foeKinds.shell=plated;
  s.foeKinds.monarch={...gallery.foeKinds.scorpking,body:'carapace',name:'铁棘王',hp:74,scale:1.68,
    shield:false,poise:12,steadfast:true,plate:4,gnaw:6,speed:2.6,
    rage:{...gallery.foeKinds.scorpking.rage,speed:4.2,text:'铁棘王加速冲阵 · 用重弩穿甲或贴身迎战'}};
  Object.assign(s.foeKinds.kind5,{poise:3,hp:11});
  Object.assign(s.foeKinds.kind6,{poise:4,hp:14,fears:'fire'});
  const gates=s.pieces.filter(p=>p.kind==='spawner').map(p=>p.id);
  s.waves.table=[
    {budget:6,kinds:['kind5'],from:[gates[0],gates[1]]},
    {budget:6,kinds:['shell'],from:gates.slice(2)},
    {budget:8,kinds:['kind5','kind6'],from:gates,boss:'monarch'},
  ];
  s.waves.gap=9;
  s.waves.watch.dusk=85;
  Object.assign(s,{name:'daybreak',title:'暮光营地 · 晨市',chat:false,
    about:'车夫就在营火旁。进镇补给、招募或野外采集，回营布防。开战后守三波。'});
  s.start={gold:74,equip:{weapon:'camp-blade'}};
  goods(s);
  spoils(s);
  keep(s);
  armoury(s);
  for (const [i,[x,z]] of [[0,12],[12,0],[16,-12],[11,14],[3.2,18],[14,4]].entries())
    s.pieces.push({kind:'post', id:'watch-'+i,name:['北关','西峡','断桥','林哨','北关','西峡'][i],at:[x,0,z],ground:true});
  s.pieces.push(...marketSquare({id:'grove',name:'杉木镇',center:[106,0,0],stop:[6.68,0,4.28],cost:8,shops:[
    {name:'猎人行会',owner:'岚 · 招募与补给',attire:'ranger',color:'#357d70',say:'雇佣林卫后，回营选个空位派他驻守。',
      goods:[['ranger',3],['tonic',5],['berry',4],['amber',3]]},
    {name:'灵兽屋',owner:'弥 · 伙伴领养',attire:'keeper',color:'#ad4c56',say:'它们会跟你一起守营。野外遇到的同类也能一起收服。',
      adopt:[{type:'kind1',id:'sprig',cost:18,about:'减速并克制火系'},{type:'kind3',id:'agate',cost:24,about:'可另学穿甲招式'}]},
    {name:'赤铜工坊',owner:'铎 · 武器与护甲',attire:'smith',color:'#405779',say:'在背包里换上新买的装备。',
      goods:[['axe',1],['vest',1],['seal',1]]}
  ]}),...resources([
    {key:'fruit',item:'berry',form:'berry',at:[[-5,-6],[-7,-8],[-12,-13],[-19,-19],[-23,-23],[-17,17],[-20,20],[-27,27],[-40,47],[-44,53],[-47,61]]},
    {key:'rock',item:'amber',form:'ore',at:[[2,-11],[3,-13],[2,-15],[-1,-21],[-2,-23],[0,-32],[0,-49],[0,-56],[0,-65],[-50,-6],[-53,-3],[-54,-1]]}
  ]));
  // A reason to step inside the older cabins too.
  for(const [i,p] of s.pieces.filter(p=>p.kind==='house'&&p.id.startsWith('area-')).entries()) {
    // The original third cabin faced downhill with a two-metre threshold.
    if (p.id === 'area-9-0') p.at = [-13, 0, 38];
    p.name=i%2?'猎人小屋':'前线补给所';
    s.pieces.push({kind:'chest',id:p.id+'-provisions',name:'储物箱',at:[p.at[0],.16,p.at[2]],ground:true,yaw:(p.yaw||0)+180,
      drops:[{item:i%2?'berry':'amber',n:2},{item:'tonic'}]});
  }
  // The two long branches have their own opponents, rewards and shortcuts.
  for (const [i,[x,z,item]] of [[0,-69,'axe'],[-48,61,'vest']].entries()) {
    s.pieces.push({kind:'foe',id:'keeper-'+i,type:'shell',at:[x,0,z],ground:true,watch:true,loot:'hoard-'+i});
    s.loot.push({id:'hoard-'+i,entries:[{item,w:1}]});
  }
  masks(s.bodies);
  return s;
}
// Independent authored reference. Only this script knows marketSquare's piece keys.
export function workshop() {
  const s = daybreak();
  s.name = 'workshop';
  s.title = '暮光营地 · 杉木镇工坊';
  s.looks = { ...s.looks, vest:{trim:'copper'}, cutlass:{trim:'copper'} };
  s.presentation.stalls = [];
  s.presentation.boundaries = s.pieces.filter(b=>b.kind==='box' && /^grove-(rail|end)/.test(b.id)).map(b=>b.id);
  for (const p of s.pieces.filter(p => p.kind === 'person' && (p.shop || p.adopt))) {
    const room = p.id.replace(/-npc$/, '');
    const house = s.pieces.find(b => b.kind === 'house' && b.id === room);
    if (!house) continue;
    // Billboard letters swivel with the viewer. Keep the far edge clear of the signboard.
    const sign = s.pieces.find(b => b.kind === 'label' && b.text === house.name && b.at[0] === house.at[0]);
    if (sign) sign.at[2] = house.at[2] - house.size[1] / 2 - 1.58;
    p.counterRoom = room;
    if (p.attire === 'smith') p.fitting = true;
    const covers = s.pieces.filter(b => b.kind === 'box' && b.id.includes(room + '-stock')).map(b => b.id);
    s.presentation.stalls.push({ person:p.id, room, covers });
  }
  return s;
}

function writeSample(target, s, version) {
  // A portable work is an independent creation. Only the standalone URL uses
  // a named level, so its progress cannot collide with a studio import.
  const file = workFile({ name: s.title, base: ORIGINAL.id },
    { camp: { ...s, name: ORIGINAL.level }, dungeons: {} }, version);
  if (file.why) throw new Error(file.why);
  fs.mkdirSync(path.join(target, 'act/levels'), { recursive: true });
  fs.writeFileSync(path.join(target, 'act/levels', s.name + '.json'), JSON.stringify(s));
  fs.writeFileSync(path.join(target, s.name + '.glf.json'), file.body);
  const dir = path.join(target, 'act'), fileBuild = path.join(dir, 'build.json');
  if (s.presentation?.trails?.frontier && fs.existsSync(fileBuild)) {
    const build = JSON.parse(fs.readFileSync(fileBuild));
    (build.routes ??= {})[s.name] = publishRoutes(dir,s);
    fs.writeFileSync(fileBuild, JSON.stringify(build,null,2)+'\n');
  }
}
export function writeDaybreak(target) {
  writeSample(target, daybreak(), 'SU.59');
  writeSample(target, workshop(), 'SU.60');
  writeSample(target, twilight(workshop()), 'SU.61');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) writeDaybreak(process.argv[2]);
