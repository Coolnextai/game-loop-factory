// What the wild companions and the raiders look like and how they are built, by element and by gait. Any level's
// species wear these: nothing here knows a name or a place.
const amber='#ffb843', bone='#fff0c6', seam='#392946', pine='#12695a', scale='#3b5661';
const sides=[-1,1];
const part=(shape,at,size,color,turn,role,off)=>({shape,at,size,color,
  ...(turn?{turn}:{}),...(role?{role}:{}),...(off?{off}:{})});
const ball=(x,y,z,d,c,role)=>part('ball',[x,y,z],[d],c,null,role);
const horn=(x,y,z,w,h,c,pitch=0,roll=0,role)=>part('cone',[x,y,z],[w,h],c,[pitch,0,roll],role);
const block=(x,y,z,w,h,d,c,pitch=0,roll=0,role)=>part('box',[x,y,z],[w,h,d],c,[pitch,0,roll],role);
const drum=(x,y,z,w,h,c)=>part('cyl',[x,y,z],[w,h],c);
const KEY={'风':'wind','冰':'ice','岩':'rock','雷':'thunder','火':'flame'};

// One body for each element a companion can have. Whitebox anatomy, movement and
// the primary dye swatch travel with exported drafts.
function anatomy() {
  const b={}, set=(id,familiar,...parts)=>{b[id]={familiar,parts};};
  const leaf='#239773',stag='#50378a',rock='#c66b37',fox='#75bdec';
  const leg=(x,y,z,w,h,c)=>part('cyl',[x,y,z],[w,h],c,[0,0,0],'leg',[0,-h/2,0]);
  const wing=(s,x,y,z,w,h,d,c,a)=>part('box',[s*x,y,z],[w,h,d],c,[0,0,s*a],'wing',[s*w/2,0,0]);
  set('wind','sprout',ball(0,.53,0,.738,leaf),ball(0,.429,.159,.493,bone),
    horn(0,.54,.423,.135,.209,amber,178),ball(0,.879,.129,.201,'#ed4755'));
  set('ice','hart',ball(0,.539,-.213,.472,stag),ball(0,.549,.11,.43,stag),
    block(0,.802,.244,.21,.601,.222,stag,23),ball(0,1.08,.381,.362,'#f1e8ff'),
    ball(0,.968,.57,.183,'#f1e8ff'),ball(0,.965,.635,.084,seam),ball(0,1.214,.517,.075,amber));
  set('rock','cairn',drum(0,.587,0,.921,.568,rock),drum(0,.941,0,.721,.163,seam),
    horn(0,1.083,0,.42,.349,amber),block(0,.65,.41,.558,.18,.142,seam),ball(0,.42,.405,.14,amber));
  set('thunder','vixen',ball(0,.53,-.12,.684,fox),ball(0,.649,.239,.606,'#f2f9ff'),
    ball(0,.54,.469,.267,bone),ball(0,.568,.608,.088,seam),drum(0,.396,.203,.436,.058,pine),ball(0,.394,.436,.106,amber));
  for(const s of sides){
    b.wind.parts.push(ball(s*.167,.61,.261,.367,bone),ball(s*.167,.619,.373,.185,seam),ball(s*.149,.65,.449,.061,bone),
      horn(s*.194,.881,-.067,.22,.488,'#89d360',-27,-s*39),ball(s*.107,.193,.032,.122,amber),
      wing(s,.301,.57,0,.613,.138,.285,'#92ce58',27),wing(s,.32,.515,-.129,.54,.11,.182,leaf,9));
    b.ice.parts.push(ball(s*.124,1.093,.498,.094,seam),horn(s*.221,1.175,.342,.133,.376,stag,0,-s*57),
      block(s*.188,1.315,.273,.069,.423,.069,amber,-16,-s*23),
      block(s*.307,1.4,.266,.049,.259,.059,amber,0,-s*56),ball(s*.399,1.476,.268,.077,'#8efff0'),
      wing(s,.165,.676,-.217,.173,.12,1.071,'#b995fd',22),
      leg(s*.126,.477,.206,.096,.44,seam),leg(s*.126,.477,-.291,.096,.44,seam));
    b.rock.parts.push(block(s*.134,.655,.484,.083,.128,.058,amber,0,-s*14),
      block(s*.506,.519,.063,.392,.504,.399,seam),block(s*.501,.355,.166,.461,.249,.46,rock),
      horn(s*.541,.874,.026,.351,.447,amber,0,-s*28),leg(s*.194,.319,.061,.289,.287,seam));
    b.thunder.parts.push(ball(s*.155,.685,.484,.109,seam),ball(s*.141,.704,.528,.048,bone),
      horn(s*.215,.921,.213,.312,.487,fox,0,-s*19),horn(.195*s,.968,.254,.127,.3,'#ef96ac',0,-s*18),
      horn(s*.16,.616,-.582,.313,.746,fox,-132,s*17),horn(s*.214,.851,-.794,.267,.32,bone,-47,-s*20),
      leg(s*.175,.366,-.24,.158,.34,fox),leg(s*.175,.366,.23,.158,.34,fox));
  }
  return b;
}

/** Dress every kind that can be won over, by its element. One without a body of its own keeps the one it came with. */
export function companions(bodies, kinds) {
  const looks=anatomy();
  for(const [id,k] of Object.entries(kinds)) {
    const look=looks[KEY[k.element]];
    if(look && bodies[id])Object.assign(bodies[id],structuredClone(look));
  }
}

/** Raiders by how they move: roll, fly, and one in plate with its king. */
export function invaders(b, {roll,fly,heavy='carapace',king:crown='crown',title='铁棘王'}) {
  // A furnace on wheels, a ray with beating fins, and a beetle with digging
  // claws. Plates leave the existing animated parts and feet clear.
  const fire='#ff5c28', dark='#27223e', glow='#7effeb';
  const wheel=[ball(0,.427,0,.861,'#953937'),drum(0,.43,0,.899,.162,amber)];
  const ray=[ball(0,.524,-.04,.73,'#41418b'),horn(0,.533,-.59,.39,.85,dark,-90),
    horn(0,.45,.46,.236,.337,amber,103)];
  const crab=[ball(0,.467,0,.885,scale),drum(0,.571,-.012,.98,.111,amber),ball(0,.68,-.071,.656,'#135760')];
  for(const s of sides){
    wheel.push(horn(s*.321,.854,.052,.236,.593,amber,0,-s*31,'keep'),
      block(s*.162,.603,.392,.368,.181,.152,dark,0,s*23,'keep'),
      ball(s*.162,.586,.473,.116,'#ffda4e','keep'),
      horn(s*.164,.303,.442,.148,.312,bone,170,0,'keep'));
    for(let i=0;i<3;i++) wheel.push(horn(s*.16,.774-i*.115,-.249-i*.146,.241,.57,fire,-38-i*17,-s*13,'keep'));
    ray.push(ball(s*.147,.574,.269,.118,glow),
      horn(s*.25,.763,.055,.219,.673,glow,-35,-s*23),
      block(s*.18,.689,.267,.36,.071,.108,dark,0,s*23));
    for(let i=0;i<4;i++) ray.push(part('box',[s*.22,.54,.093-i*.157],
      [1.037-i*.129,.091,.202],[glow,'#4554a6','#8273ec',dark][i],[0,s*11,s*(28-i*11)],'wing',[s*(.505-i*.061),0,0]));
    crab.push(ball(s*.481,.412,.394,.406,'#b74634'),horn(s*.55,.423,.7,.229,.597,bone,79,s*13),
      horn(s*.39,.385,.647,.142,.298,amber,116),ball(s*.164,.561,.397,.148,dark),
      ball(s*.164,.561,.447,.098,fire),horn(s*.312,.805,-.056,.231,.496,amber,-27,-s*23));
    for(let i=0;i<3;i++) crab.push(part('cyl',[s*.355,.434,.26-i*.246],[.179,.559],dark,[0,0,s*42],'leg',[0,-.212,0]));
  }
  wheel.push(ball(0,.412,.489,.154,fire,'keep'));
  if(b[roll])b[roll].parts=wheel;
  if(b[fly])b[fly].parts=ray;
  b[heavy].parts=crab;
  const king=structuredClone(crab);
  for(const s of sides) for(let i=0;i<3;i++) king.push(horn(s*(.116+i*.135),.988-i*.055,-.14,.168,.534,fire,-17,-s*(13+i*7)));
  king.push(ball(0,.985,.123,.235,amber),horn(0,.831,-.51,.281,.981,dark,-36),
    horn(0,1.29,-.536,.242,.59,fire,38),ball(0,.689,.388,.192,amber));
  b[crown]={...b[heavy],name:title,parts:king};
}

// How they fight (ways.js). Two moves each, and a third only the tamer teaches. A blow's worth over time stays near
// what the plan gave it: what changes is where they stand and whom it reaches. like: which of the two moves the plan
// wrote is carried on (its colour, what it beats, what it leaves behind).
const moveTables = () => {
  const cost = 24, slow = { by: .4, secs: 2.5 };
  return {
    wind: [
      { name: '叶刃·回旋', way: 'boomerang', r: 11, dmg: 2.2, every: 1.3, slow },
      { like: 1, name: '风暴·吐息', way: 'cone', r: 6, dmg: 4.2, every: 1.8, cost },
      { like: 1, name: '落叶环', way: 'orbit', r: 3, dmg: 6.5, every: 4, cost: 40, taught: true },
    ],
    ice: [
      { name: '霜棱·地刺', way: 'spikes', r: 9, dmg: 4.6, every: 1.6, pierce: true },
      { like: 1, name: '冻雨·天降', way: 'rain', r: 11, dmg: 6, every: 2.1, cost },
      { name: '霜角·冲撞', way: 'charge', r: 9, dmg: 6, every: 1.9, pierce: true, cost: 40, taught: true },
    ],
    rock: [
      { name: '抛岩·爆裂', way: 'lob', r: 12, dmg: 3.8, every: 1.9, splash: 2.6 },
      { like: 1, name: '震地·贯穿', way: 'slam', r: 5.5, dmg: 6, every: 1.8, splash: 3.2, pierce: true, cost },
      { name: '滚石·冲撞', way: 'charge', r: 10, dmg: 6.8, every: 2, cost: 40, taught: true },
    ],
    thunder: [
      { name: '雷爪·扑咬', way: 'pounce', r: 8, dmg: 2.2, every: 1.3, slow, color: '#f0b429' },
      { like: 1, name: '落雷·连锁', way: 'chain', r: 10, dmg: 4, every: 1.5, cost },
      { like: 1, name: '天雷·天降', way: 'rain', r: 12, dmg: 7, every: 2.2, cost: 40, taught: true },
    ],
    flame: [
      { name: '火舌·吐息', way: 'cone', r: 5.5, dmg: 3.4, every: 1.6 },
      { like: 1, name: '流火·抛投', way: 'lob', r: 11, dmg: 4.6, every: 2, splash: 2.6, cost },
      { like: 1, name: '焚身·冲撞', way: 'charge', r: 9, dmg: 6.4, every: 2, cost: 40, taught: true },
    ],
  };
};
export function moves(kinds) {
  const tables = moveTables();
  for (const k of Object.values(kinds)) {
    const list = tables[KEY[k.element]], old = k.skills;
    if (!list || !old?.length) continue;
    k.skills = list.map(({ like = 0, ...m }, i) => {
      const { id, name, r, dmg, every, cost, splash, pierce, slow, ...rest } = old[Math.min(like, old.length - 1)];
      return { ...rest, id: 'move' + (i + 1), ...m };
    });
  }
}
