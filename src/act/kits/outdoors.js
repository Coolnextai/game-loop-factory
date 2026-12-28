// What there is to do by day outside the walls (wilds.js): seams to chip, fruit to pick, packs, a poachers' camp, a big
// one with a price on it, and tonight's army waiting by its roads. The level says where (kits/site.js); how each fights
// out here is the same anywhere.
//
// How each fights out here. They see well ahead and hear a run, follow a good way, answer a blow together, and each
// closes in by its own trick: a step aside beats a leap, a wall or a roll beats a shot, a back is open.
const MANNERS=()=>({
    pack:{voice:'beast',notice:15,hear:1.1,smell:0,leash:32,call:9,graze:[4,8],crouchSeen:.42},
    front:{notice:16,leash:26,smell:0,graze:[5,9],crouchSeen:.42},
    kind5:{cooldown:[1.2,2.1],
      attacks:[{dmg:2,knock:3,poise:1,windup:.34,active:.12,recover:.45,lunge:4,reach:1.9,arc:100,swing:'r2l',anim:'Sword_Regular_A'}],
      pounce:{from:2.8,to:6.6,dmg:3,knock:5,poise:2,windup:.6,active:.3,recover:.7,lunge:11,reach:1.7,arc:90,swing:'down',anim:'Sword_Attack'}},
    kind6:{cooldown:[1.8,2.8],keep:7,kite:true,
      shot:{dmg:3,knock:4,poise:1,windup:.75,recover:.5,speed:16,grav:0,r:14,turns:2,look:'gust'},
      attacks:[{dmg:2,knock:4,poise:1,windup:.36,active:.12,recover:.5,lunge:3,reach:2,arc:110,swing:'l2r',anim:'Sword_Regular_B'}]},
    shell:{speed:3.8,cooldown:[1.8,2.8],
      attacks:[{dmg:4,knock:7,poise:4,windup:.66,active:.16,recover:.8,lunge:2.4,reach:2.5,arc:130,swing:'down',anim:'Sword_Attack'}],
      pounce:{from:3.6,to:9,dmg:4,knock:9,poise:5,windup:.9,active:.5,recover:1,lunge:12,reach:1.9,arc:80,swing:'down',anim:'Sword_Attack'}},
    elder:{notice:18,leash:26,backstab:24,cooldown:[1.6,2.5],
      // It rears and drives the ground up all round it: shown first, and a roll gets out.
      bolt:{name:'震地',around:true,every:[6,9],within:4.6,r:4.8,delay:1.2,dmg:9,knock:10,poise:6},
      attacks:[{dmg:6,knock:9,poise:5,windup:.76,active:.18,recover:.85,lunge:2.6,reach:3.4,arc:140,swing:'down',anim:'Sword_Attack'}],
      pounce:{from:4.4,to:11,dmg:7,knock:11,poise:6,windup:1,active:.62,recover:1.2,lunge:12.5,reach:2.5,arc:80,swing:'down',anim:'Sword_Attack'}},
    poacher:{voice:'guard',notice:18,keep:9,leash:26},
    sapper:{voice:'guard'},
  });
/** as: { roll, fly, heavy } the level's own kinds that fight that way (a kind left out has no manner of its own). */
export function manners({roll='kind5',fly='kind6',heavy='shell'}={}) {
  const as={kind5:roll,kind6:fly,shell:heavy}, out={};
  for(const [k,m] of Object.entries(MANNERS()))if(!(k in as))out[k]=m;else if(as[k])out[as[k]]=m;
  return out;
}
/** Each one beaten there by day is one fewer of tonight's. at: { lane: [x, z] }. */
export const vanguard=(at)=>({share:.36,most:4,purse:8,ease:.27,behind:['engine','shooter','mortar'],at});

/** Those that can be won over and stand their ground fight with the element they will fight for you with. */
export function bites(s, fierce) {
  const bite={dmg:2,knock:3,poise:1,windup:.36,active:.12,recover:.5,lunge:3.4,reach:1.9,arc:100,swing:'r2l',anim:'Sword_Regular_A'};
  for(const [id,notice,dmg] of fierce){
    Object.assign(s.foeKinds[id],{voice:'beast',keep:4.5,cooldown:[1.3,2.1],attacks:[bite],
      shot:{dmg,knock:3,poise:1,windup:.7,recover:.5,speed:15,grav:0,r:12,look:id}});
    s.pieces.find(p=>p.id==='wild-'+id).notice=notice;
  }
}
export function poacher(s) {
  s.foeKinds.poacher={ base:'archer', name:'盗猎弓手', hp:6, speed:2.2, notice:13, keep:6,
    look:{ weapon:'bow', color:'#ac533f' }, cooldown:[1.35,1.8],
    shot:{ dmg:2, knock:3, poise:1, windup:.95, recover:.6, speed:16, grav:17, bolt:true } };
}
/** One worth planning for. */
export function elder(s, of='shell') {
  s.foeKinds.elder={...structuredClone(s.foeKinds[of]),name:'铁背老兽',hp:68,scale:1.45,speed:3.1,poise:11,notice:7,worth:26};
}

/** What puts things down out there. Every patch moves a little each day, a pack keeps to its ground and walks it. */
export function planter(s) {
  const put=p=>s.pieces.push({ground:true,...p,at:[p.at[0],0,p.at[1]]});
  const vein=(id,site,x,z,extra)=>put({kind:'pickup',id,site,name:'金脉',form:'gold',gather:'凿金',gold:2,hits:4,last:2,restock:'period',patch:2.4,at:[x,z],...extra});
  const node=(form,item,n,gather)=>(id,site,x,z,patch=3)=>put({kind:'pickup',id,...(site?{site}:{}),item,n,form,gather,restock:'period',patch,at:[x,z]});
  const pack=(site,type,worth,places,extra={})=>places.forEach(([x,z],i)=>{
    const a=i*2.1+x*.3,r=2.6,turn=k=>[x+Math.cos(a+k)*r,z+Math.sin(a+k)*r];
    // A pack is met alone and in the open, by a hero of the first day too.
    put({kind:'foe',id:site+'-'+type+'-'+i,site,type,worth,drill:{dmgMul:.25},yaw:(i*77)%360,at:[x,z],patrol:[turn(0),turn(2.1),turn(4.2)],...extra});
  });
  const ore=node('ore','amber',3,'采矿'), fruit=node('berry','berry',3,'采摘');
  return {put,vein,ore,fruit,pack};
}
