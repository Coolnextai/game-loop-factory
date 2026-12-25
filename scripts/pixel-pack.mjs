// Original joint-local pixel costumes. The unit is a visible texel. Each row
// shares a single mesh with the other rows attached to that bone, including toes.
export function pixelKit({ block, finish }, retro) {
  const ink='#21182f', plum='#542446', sky='#60f5f9', gold='#ffb331', sun='#ffec91', snow='#fffee5';
  const shade=retro?'#412561':'#16365b', mid=retro?'#6057c8':'#006e7e', coat=retro?'#4a9af2':'#09b699';
  const hi=retro?'#98ecff':'#85ffc4', red='#ed3438', rust='#aa3a26', wood='#783b35', skin='#ffac6d';
  const tile=(c,x,y,z,w,h,d)=>block(c,x/40,y/40,z/40,w/40,h/40,d/40);
  const sides=[-1,1];
  tile(ink,0,4,0,15,11,13);
  tile(wood,0,4,-1,16,9,14);
  tile(skin,0,3.5,6,13,8,3);
  tile('#ffda90',0,3.8,7.5,11,6,.3);
  tile(skin,0,0,6,10,2,2);
  for (const s of sides) {
    tile(ink,s*3,4,8,2,3,1);
    tile(snow,s*3.5,5,8.6,1,1,.3);
    tile('#fb6d59',s*5,2.1,8,2,1,.7);
    tile(plum,s*7,3,5,2,5,5);
    for(let i=0;i<3;i++)tile(i%2?plum:wood,s*(1+2*i),2+i%2,-7,2,6,3);
  }
  if (retro) {
    // A winged cobalt hood with a split gold rim and a crescent stitched on the back.
    tile(shade,0,6,-2,18,14,14);
    tile(mid,0,8,-2,18,11,15);
    tile(coat,0,12,-1,16,6,15);
    tile(hi,0,15,-1,12,1,11);
    tile(mid,0,9,7,16,4,3);
    tile(sun,0,7.5,8,16,1.5,2);
    tile(ink,0,9,9,5,5,1);tile(gold,0,9,10,3,3,1);tile(sun,0,10,11,1,1,1);
    for (const s of sides) {
      tile(coat,s*8,4,6,3,9,5);tile(gold,s*8,1,6,3.1,2,5.2);
      tile(sun,s*9,5,4,2,4,6);
      for(let i=0;i<3;i++) {
        tile(i===2?sun:gold,s*(9+i*1.45),8+i*2,2-3*i,2.3,5,6);
        tile('#ffa42d',s*(9+i*1.45),8+i*2,-4-i*1.7,2.4,5.25,6);
        tile(snow,s*(10+i*1.35),10+i*2,-3-i*2,1.4,3,7);
      }
      tile(coat,6*s,9,-9.4,2,6,1);
    }
    for(const [x,y,w] of [[0,12,5],[-2,11,4],[-3,10,3],[-3,8,3],[-3,6,3],[-2,5,4],[0,4,5],[2,5,3]])
      tile(sun,x,y,-10.6,w,1.99,1.6);
    tile(hi,2,9,-10.6,2,2,1.6);
  } else {
    // Feathered hat, stepped brim, dark undercut. Readable when seen from high above.
    for(const [y,w,d,c,x] of [[7,22,18,ink,0],[8,23,18,mid,0],[9,18,16,gold,0],
      [10,17,16,sun,0],[11,16,15,coat,0],[13,13,12,mid,1],[15,9,9,coat,2],[16,6,7,hi,3]]) {
      tile(c,x,y,0,w,y===11||y===13||y===15?2:1,d);
    }
    for (const s of sides) {
      tile(ink,2,9,s*9,5,5,1);
      tile(gold,2,9,s*9.5,3,3,1);tile(sun,2,10,s*10,1,1,1);
    }
    for(let j=0;j<6;j++)tile(j<2?gold:snow,5+j,12+j,-3,2,3,2);
  }
  finish('Head');
  tile(ink,0,1,0,6,7,6);tile(plum,0,0,0,18,5,15);
  tile(red,0,.5,-.25,19,3,15);tile('#ff7641',0,2,-.5,17,1,15);
  for(let j=0;j<5;j++)tile(j===4?gold:j%2?red:'#fa5035',7+j,-1-j,-8-j,4,3,2.1);
  finish('neck_01');
  tile(mid,0,-3,0,16,13,11);tile(coat,0,-3,4,15,12,5);
  tile(ink,0,-4,7,2,11,1);tile(gold,0,-2,7.5,4,3,1);
  if (retro) {
    tile('#811842',0,-6,-7,16,18,3);
    tile(red,0,-6,-9,14,16,2);tile(gold,0,-13,-10,16,2,1);
    for(let i=-3;i<=3;i++)tile(sun,0,-5+i,-10,1+2*(3-Math.abs(i)),1,1);
    tile('#e74542',0,-5,-11,2,2,1);
  } else {
    tile(ink,0,-5,-8,14,14,6);tile(wood,0,-5,-9,12,13,6);
    tile('#c65522',0,-5,-12,12,9,1);tile('#ef8e26',0,-2,-13,12,4,1);
    tile(gold,0,-5,-13,3,3,1);
    for(const s of sides)tile(gold,5*s,-5,-12.6,1,11,1);
    tile(sun,0,1,-9,16,3,5);for(const s of sides)tile(plum,4*s,1,-9,2,3.5,5.5);
  }
  finish('spine_03');
  tile(shade,0,-1,0,14,13,11);tile(coat,0,-4,0,16,6,13);tile(gold,0,-7,0,16,1,13);
  tile(wood,0,-.7,0,17,2.8,13);tile(gold,0,-1,7,4,3,2);finish('spine_01');
  tile(ink,0,0,1,14,8,10);finish('pelvis');
  for(const s of sides){
    const side=s===1?'l':'r';
    tile(ink,5*s,0,0,14,6,7);tile(mid,4*s,0,0,10,9,9);
    tile(gold,7*s,0,0,2,10,10);tile(hi,3*s,4,0,5,2,7);finish('upperarm_'+side);
    tile(wood,5*s,0,0,11,5,6);tile(shade,6*s,0,0,6,7,7);
    tile(gold,9*s,0,0,2,7,7);finish('lowerarm_'+side);
    tile(ink,2*s,0,0,6,5,5);tile(rust,2*s,0,0,4,6,5);finish('hand_'+side);
    tile('#372854',0,-7,0,7,18,7);tile(mid,0,-13,0,7,3,8);finish('thigh_'+side);
    tile(ink,0,-8,0,7,17,7);tile(wood,0,-9,0,7,13,8);
    for(const y of [-5,-12])tile(y===-5?gold:rust,0,y,0,8,2,9);
    finish('calf_'+side);
    tile(ink,0,-2,1,8,5,10);tile(rust,0,-1,2,8,4,8);finish('foot_'+side);
    tile(ink,0,.5,2,8,3,5);tile(wood,0,1.5,2,8,2,5);finish('ball_'+side);
  }
  // Measured from the real grip. The tip ends exactly at the action rig's edge.
  block(plum,0,0,0,.057,.18,.065);block(gold,0,.1,0,.26,.055,.096);
  block(ink,0,.52,0,.088,.8,.118);block(sky,0,.53,0,.096,.81,.103);
  block(snow,0,.56,.037,.1,.847,.033);
  block(sky,0,.978,0,.058,.084,.052);block(gold,0,-.094,0,.085,.055,.085);
  finish('pixelBlade');
  if(!retro) return;
  pixelVillage({block,finish});
}

function pixelVillage({block,finish}) {
  const bark='#633046', blue='#15315b', teal='#0e7179', gold='#ffb42a', cream='#fff2b1';
  const sides=[-1,1];
  block(bark,0,1.24,0,.205,2.48,.205);
  for(const y of [.2,.41,2.04,2.38])block(y===.2?blue:gold,0,y,0,.29,.12,.29);
  finish('post');
  for(const [y,w,h,c] of [[-.05,.82,.12,blue],[.05,.68,.13,gold],[.46,.71,.77,'#ff6e2b'],[.46,.73,.47,cream],[.89,1.14,.12,blue],[1,.92,.12,teal],[1.12,.58,.14,blue],[1.26,.23,.18,gold]])
    block(c,0,y,0,w,h,w);
  for(const s of sides)for(const t of sides)block(bark,s*.337,.42,t*.337,.111,.84,.111);
  finish('lantern');
  block('#db782e',0,.32,0,1,.64,1);
  for(const s of sides)block(blue,.37*s,.32,0,.13,.65,1.073);
  for(const y of [.065,.6])block(gold,0,y,0,1.055,.081,1.08);
  for(const s of sides){
    block(blue,0,.46,s*.559,.235,.274,.068);
    block(cream,0,.46,s*.594,.139,.152,.03);
  }
  finish('trunk');
  for(let i=0;i<3;i++){
    block('#d95024',0,i*.14+.07,.5,1,.14,1-i*.18);
    for(const s of sides)block(gold,.372*s,i*.14+.07,.5,.102,.143,1.06-i*.18);
  }
  finish('lid');
  block(bark,0,0,0,6.95,.23,4.95);
  for(let i=0;i<7;i++){
    const z=(7-i)*.37;
    block(i%2?blue:teal,0,.2+i*.25,0,7.19,.268,z*2);
    for(const s of sides)block(i%2?gold:bark,3.57*s,.19+i*.25,0,.16,.27,z*2+.06);
    for(let j=-4;j<=4;j++)for(const s of sides)block(i%2?'#4fa5ac':'#3db9a9',j*.77,.236+i*.25,z*s,.23,.106,.051);
  }
  block(gold,0,1.87,0,7.42,.2,.28);
  block(bark,-1.75,1.84,1,.64,1.84,.64);
  block('#aa3d32',-1.75,2.67,1,.88,.27,.84);
  finish('eaves');
  block('#ffdc8e',0,0,0,2,4,.35);
  for (const s of sides) {
    block(bark,s*.92,0,0,.16,4,.44);
    block(bark,0,s*1.65,0,2,.26,.43);
    block(blue,0,.1,s*.19,1.25,1.68,.21);
    for(const j of sides)for(const k of sides)block(k<0?gold:cream,j*.287,.1+k*.377,s*.298,.395,.612,.043);
    block(teal,0,1,s*.35,1.41,.27,.51);
    block(bark,0,-.76,s*.289,1.45,.13,.3);
  }
  finish('panel');
  for(const s of sides)for(const t of sides){
    block(cream,.62*s,.073,.45*t,.115,.051,.31);
    block(gold,.45*s,.074,.62*t,.308,.049,.111);
  }
  finish('pad');
  block(blue,0,.14,0,1.48,.3,1.48);
  block(gold,0,.295,0,1.52,.082,1.52);
  for(const s of sides)for(const t of sides){
    block(teal,.55*s,.42,.55*t,.33,.31,.33);
    block(cream,.55*s,.59,.55*t,.34,.075,.34);
  }
  finish('bastion');
  for(const s of sides)for(const t of sides){
    block(blue,1.06*s,.26,1.06*t,.67,.57,.67);
    block(gold,1.06*s,.58,1.06*t,.72,.11,.72);
    block(teal,1.06*s,.8,1.06*t,.34,.42,.34);
    block('#ffe261',1.06*s,1.1,1.06*t,.23,.31,.23);
    block(blue,.55*s,.19,1.29*t,.91,.37,.34);
    block(blue,1.29*s,.19,.55*t,.34,.37,.91);
  }
  finish('brazier');
}
