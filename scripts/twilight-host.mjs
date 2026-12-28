// Roads, terraces and gun stations of the valley the army marches through (the army itself: src/act/kits/army.js).
import { troops, warfare } from '../src/act/kits/army.js';
export function host(s) {
  warfare(s);
  const army=s.line.squad;
  troops(s);
  const terrain=s.pieces.find(p=>p.kind==='terrain').features;
  const level=(x,z,h,w,d)=>terrain.push({type:'flat',at:[x,z],h,size:[w,d],edge:3.8});
  const road=(from,to,w)=>terrain.push({type:'road',from,to,w,edge:2.9});
  // A narrow downhill cut with a shoulder on each side. The long approach
  // lets a crew set up outside camp, but within flanking distance of a spur.
  level(-6,21,3.65,7,8); level(20,-7,3.6,8,7);
  level(2,31,2.5,9,9);level(32,1,3.1,10,9);
  level(18,-28,2.45,10,10);level(22,31,2.7,9,9);
  const lines=[[[2,31],[0,17]],[[32,1],[24,0]],[[18,-28],[16,-18]],[[22,31],[21,22]]];
  for(const [i,l] of s.line.lanes.entries()){
    const path=l.path=[l.path[0],...lines[i],l.path.at(-1)];
    for(let j=1;j<path.length;j++)road(path[j-1],path[j],j===1?6.2:5.6);
  }
  for(const [p,q] of [[[-6,21],[-4,12]],[[-6,21],[2,31]],[[20,-7],[11,-4]],[[20,-7],[24,0]],[[20,-7],[16,-18]]])
    road(p,q,3.9);
  // Open a clear approach to each emplacement. Retain the rest of the grove.
  for(const [id,x,z] of [['area-0-4',25,-5],['area-0-7',-10,19],['area-7-4',25,-11],['area-7-8',24,-10]]) {
    const p=s.pieces.find(p=>p.id===id);
    if(p)p.at=[x,p.at[1],z];
  }
  // Short, physical parapets protect shooters while leaving the open roads
  // and the gap at each signal clear. The art reads the same sizes and yaw.
  const walls=s.presentation.trails.ramparts=[];
  for(const [x,z,yaw,w,h] of [
    [-8.47,21.82,90,3.35,1.06],[-6,24.27,0,3.35,.89],[-3.93,23.45,44,1.62,.83],
    [21.22,-4.58,0,3.42,.97],[23.32,-6.99,90,3.32,.88],[21.89,-9.28,-12,2.7,1.08],
    [-5.24,14.37,20,3.1,1.19],[5.33,14.26,-23,3.15,1.08],
    [14.97,-6.21,116,3.1,1.13],[6.21,-10.44,12,3.35,1.16],
    [-6.12,-10.57,-15,3.22,1.08]
  ]){
    const id='rampart-'+walls.length;
    walls.push(id);
    s.pieces.push({id,kind:'box',color:'#5b4851',ground:true,at:[x,-.36,z],yaw,size:[w,h+.36,.72]});
  }
  const heavy=s.line.builds.find(b=>b.id==='ballista');
  const iron='#3a3b50', gold='#ffb752', box=(at,size,color)=>({shape:'box',at,size,color});
  const {nodes,links}=s.waves.watch.trails;
  nodes.batteryTurn=[17.6,-2.35];
  links.push(['ember','batteryTurn'],['batteryTurn','spur-post'],['lane','north-ridge-post']);
  army.redoubts=[];
  for(const [id,name,at,seat] of [['north-ridge','北坡',[-6,22],[-5.2,19.85]],['spur','断桥',[21,-7],[18.82,-6.3]]]){
    const post=id+'-post';
    nodes[post]=seat;
    s.pieces.push({id:post,name:name+'炮台 · 站人或驻宠开火',kind:'post',ground:true,at:[seat[0],0,seat[1]]});
    s.waves.watch.places.push([name+'炮台',...seat,'靠近或驻宠开火 · 每夜修复']);
    const parts=structuredClone(heavy.parts);
    for(const sign of [-1,1]){
      parts.push(box([sign*.77,1,0],[.13,2,.16],iron),box([sign*.77,1.04,0],[.26,.88,.21],'#137c80'),
        box([sign*.77,1.56,0],[.27,.08,.23],gold));
    }
    army.redoubts.push({id,name:name+'炮台',at,post,radius:3.25,hp:30,solid:1.56,foot:.91,parts,
      shoots:{...heavy.shoots,speed:30,grav:22,r:29,dmg:6,every:2.15,pierce:true}});
  }
}
