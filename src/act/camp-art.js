// Local scenery for the watch. Decorations read the real sockets, rooms,
// elevations and cleared nights. A single vertex-colour batch per landmark.
import * as T from 'three';
import { frontierArt } from './frontier-art.js';
import { baked, coarse } from './crown.js';
import { rampart, batteryCourt, prop, festivalLine, caravanTent, fireCourt, gateCord, cabinTrim } from './hearth.js';
import { revetment } from './watch-fight.js';
import { craft } from './finery.js';
import { createThing, geometryOf } from './made.js';

// One fixed batch and a turret rotating around a common axle. Off-centre
// bow tips must turn with the stock. Flames keep their individual joints.
export function watchTower(parts, shared = null, fort = null) {
  const result=createThing(parts.filter(p=>p.role==='flame'));
  // What is lifted (a gate's leaf) moves as one piece too.
  for(const role of [undefined,'aim','lift','throw']) {
    const aim=role==='aim';
    const group=parts.filter(p=>p.role!=='flame' && (role ? p.role===role : p.role!=='aim' && p.role!=='lift' && p.role!=='throw'));
    if(!group.length) continue;
    const c=craft(), {part,finish}=c;
    if(fort && !role)revetment(c,fort);
    for(const p of group){
      const g=geometryOf(p);
      if(p.off)g.translate(...p.off);
      if(p.turn)g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...p.turn.map(n=>n*Math.PI/180))));
      part(g,p.color || '#9a8a7a',...p.at,1,1,1);
    }
    const mat=shared || new T.MeshLambertMaterial({vertexColors:true});
    const piece=new T.Mesh(finish(),mat);
    result.mats.push(mat);
    result.root.add(piece);
    if(aim)result.aims.push(piece);
    if(role==='lift')(result.lifts ??= []).push(piece);
    if(role==='throw')(result.arms ??= []).push(piece);
  }
  return result;
}

const timber='#703d38', wood='#a65938', peach='#da884f', brass='#efa648', honey='#ffda78';
const iron='#313445', slate='#40516a', moss='#4b7a58', cloth='#b73941', blue='#137b77', ivory='#ffe8b8';
const pair=[-1,1];
function tools(){
  const c=craft();
  function pillar(col,x,y,z,r,h,top=1,angle=0,tilt=0){
    c.part(new T.CylinderGeometry(top,1,1,7),col,x,y,z,r,h,r,angle,tilt);
  }
  function lamp(x,y,z,s){
    pillar(honey,x,y,z,s*.77,1.67*s);
    for(const k of pair){
      pillar(iron,x,y+s*k*.83,z,s,.26*s);
      pillar(brass,x,y+s*k*.71,z,s,.19*s);
      c.box(wood,x+k*s*.76,y,z,s*.136,1.49*s,.143*s);
    }
    pillar(wood,x,y+s*1.212,z,s, .63*s, .1);
  }
  function cask(x,y,z,s){
    pillar(wood,x,y+s*.53,z,.414*s,s);
    pillar(peach,x,y+s*1.04,z,.362*s,.04*s);
    for(const i of [.129,.858]) pillar(iron,x,y+s*i,z,.441*s,s*.101);
  }
  return {...c,pillar,lamp,cask};
}

export function harvest(form, spent=false, left=5) {
  if(form==='gold')return lode(spent ? 0 : left);
  const {pillar,petal,gem,finish}=tools();
  const berry=form==='berry';
  for(let i=0;i<7;i++){
    const a=i*.898, x=Math.sin(a),z=Math.cos(a);
    petal(berry?(i%2?blue:moss):i%2?slate:iron,x*.251,.087,z*.251,.51,.385,.53);
    if(berry) {
      pillar(wood,x*.16,.357,z*.158,.03,.68,1,-x*.48,z*.5);
      petal(i%2?'#80ba35':'#278753',x*.285,.44,z*.275,.43,.38,.37,-x*.43);
      if(!spent) petal(i%2?'#eb323e':'#fa6c3c',x*.381,.539+(i%3)*.091,z*.356,.184,.217,.188);
      if(!spent) gem(ivory,x*.411,.603+(i%3)*.091,z*.397,.043,.059,.043);
      petal('#acce49',x*.152,.676,z*.149,.24,.339,.14,-x*.91,z*.9);
    } else {
      if(spent)continue;
      const h=.42+i%4*.085;
      pillar(i%2?'#ff9540':'#d5722d',x*.232,h*.6,z*.232,.115,h,.961,-x*.44,z*.45);
      pillar(honey,x*.39,h*1.194,z*.39,.116,.221,0,-x*.44,z*.45);
    }
  }
  if (!berry && !spent) {
    pillar('#f99832',0,.487,0,.192,.889,.76);
    pillar('#fff3a2',0,1.04,0,.149,.22,0);
  }
  if(!spent) gem('#ffffcf',0,berry?1.026:1.398,0,.113,.238,.114);
  return finish();
}

// A boulder split by gold. Each blow takes a nugget off, so what is left to
// earn is read off the rock itself. Broad and low: a crystal it is not.
function lode(left) {
  const {pillar,petal,gem,finish}=tools();
  for(let i=0;i<6;i++){
    const a=i*1.047+.3,x=Math.sin(a),z=Math.cos(a);
    petal(i%2?slate:iron,x*.62,.24+(i%3)*.08,z*.62,.9,.74,.84);
  }
  petal(iron,0,.62,0,1.16,1.18,1.08);petal(slate,.15,1.02,-.05,.72,.66,.68);
  for(let i=0;i<Math.min(left,6);i++){
    const a=i*2.4+.5,x=Math.sin(a),z=Math.cos(a),y=.5+(i%3)*.33,r=.74-(i%3)*.12;
    petal(i%2?'#ffb01f':'#ffd23f',x*r,y,z*r,.56,.48,.53);
    gem('#fff6b5',x*(r+.22),y+.14,z*(r+.22),.11,.17,.11);
  }
  if(left)pillar('#ffc52e',.02,1.38,-.03,.17,.42,.6,.2,.15);
  return finish();
}

function coach(canopy=cloth){
  const c=tools(), {part,box,pillar,lamp,cask,gem,finish}=c;
  prop(c,'log_stack',-.38,.8,-.386,.542,0,[wood,ivory]);
  pillar(timber,0,3.594,-1.24,.061,2.128);
  pillar(brass,0,4.518,-1.24,.119,.118);
  gem(honey,0,4.711,-1.24,.208,.451,.215);
  box(canopy,0,3.748,-.574,.066,1.046,1.229);
  box(brass,0,3.748,-.034,.081,1.053,.062);
  gem(honey,0,3.748,-.574,.103,.734,.67);
  gem(canopy,0,3.748,-.574,.114,.497,.431);
  box(iron,0,.617,0,1.78,.343,3.12);
  for(const side of pair){
    for(const z of [-1.04,1.04]){
      const x=side*.957;
      part(new T.TorusGeometry(.5,.082,5,14).rotateY(Math.PI/2),timber,x,.55,z,1,1,1);
      for(let i=0;i<6;i++) box(wood,x,.55,z,.076,.99,.064,0,i*.5236);
      part(new T.CylinderGeometry(.133,.133,.275,8).rotateZ(Math.PI/2),brass,x,.55,z,1,1,1);
    }
    for(const z of [-1.431,0,1.431]){
      box(timber,side*.805,1.435,z,.134,1.927,.124);
      box(brass,side*.805,1.964,z,.155,.115,.165);
    }
    for(let i=0;i<4;i++)box(i%2?peach:wood,side*.819,.815+i*.166,0,.099,.15,3);
    for(const y of [.735,1.395,2.263]) box(timber,side*.844,y,0,.149,.103,3.102);
    lamp(side*.779,1.742,1.573,.215);
    box(wood,side*.56,.612,1.851,.135,.111,.846);
  }
  for(let i=0;i<9;i++){
    const z=(i-4)*.374;
    for(const side of pair){
      box(i%2?ivory:canopy,side*.48,2.437,z,1.15,.148,.376,-side*.381);
      box(i%2?ivory:canopy,side*.995,2.143,z,.067,.271,.378);
      gem(i%2?ivory:canopy,side*.995,2.02,z,.069,.31,.377);
    }
  }
  pillar(brass,0,2.672,0,.085,3.427,1,0,Math.PI*.5);
  cask(-.409,.78,1.045,.872);
  for(const z of [-1.04,-.33,.236,1.086])box(z>0?blue:wood,.248,1.043,z,.724,.508,.604);
  cask(1.45,-.08,-.94,1.145);
  return finish();
}

function sign(clr,count=0){
  const {pillar,box,lamp,gem,finish}=tools();
  pillar(iron,0,.118,0,.398,1.123,.769);
  pillar(wood,0,1.836,0,.147,3.316,.827);
  for(const y of [.58,.86,2.81,3.368])pillar(brass,0,y,0,.169,.116);
  pillar(brass,0,3.729,0,.199,.472,0);
  box(timber,-.127,3.203,0,2.043,.132,.142);
  box(wood,.255,2.933,0,.809,.132,.093,.79);
  lamp(.694,2.74,0,.236);
  box(clr,-.642,2.535,0,.752,1.315,.088);
  box(brass,-.641,1.996,0,.751,.061,.095);
  gem(clr,-.642,1.871,0,.749,.748,.089);
  gem(honey,-.642,2.634,0,.482,.73,.123);
  gem(clr,-.642,2.634,0,.27,.425,.128);
  for(let i=0;i<count;i++)gem(ivory,(i-1)*.181-.642,2.182,0,.119,.154,.129);
  return finish();
}

function pass(i,beam){
  const {box,pillar,lamp,gem,finish}=tools();
  const colour=[cloth,blue,'#4652a6','#59853d'][i%4];
  if(!beam)for(const k of pair) {
    const x=3.54*k;
    for(let j=0;j<6;j++)
      box(j%2?slate:iron,x,j*.688-.69,0,1.469-.104*j,.663,1.522-.102*j);
    box(wood,x,3.689,0,.711,3.131,.723);
    for(const y of [2.246,3.955,4.925])box(brass,x,y,0,.841,.182,.884);
    box(colour,4.04*k,2.979,.481,.884,2.615,.093);
    gem(ivory,4.04*k,3.494,.49,.712,.894,.151);
    lamp(x,3.611,.764,.463);
    pillar(iron,x,5.682,0,.633,1.682,.014);
  }
  if(!beam)return finish();
  for(const k of pair)box(timber,2.779*k,3.981,0,.285,2.506,.32,-k*.882);
  box(wood,0,4.783,0,10.32,.559,.774);
  box(brass,0,4.607,0,10.51,.087,.848);
  box(colour,0,4.671,.673,2.393,1.189,.205);
  for(let j=0;j<=i;j++)gem(honey,(j-i/2)*.488,4.683,.836,.372,.766,.162);
  if(i===2)box(slate,0,5.284,0,10.31,.323,.964);
  if(i===3)for(let j=-6;j<=6;j++)gem(moss,j*.706,5.361,.452,1.43,1.14+Math.cos(j),1.354);
  return finish();
}

// Coordinates follow the actual deck including its slope. Leave an open
// span along both sides where players can step onto the bank.
function ropeBridge(planks,base) {
  const {box,pillar,lamp,part,finish}=tools();
  const anchor=(p,s,h)=>new T.Vector3(p.at[0]-base[0]+s*p.half[0]*Math.cos(p.yaw),
    p.at[1]-base[1]+2*p.half[1]+h,p.at[2]-base[2]-s*p.half[0]*Math.sin(p.yaw));
  const strand=(a,b,r,col)=>{
    const delta=b.clone().sub(a),len=delta.length();
    if(!len)return;
    const q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());
    const p=a.clone().lerp(b,.5);
    part(new T.CylinderGeometry(r,r,len,6).applyQuaternion(q),col,p.x,p.y,p.z,1,1,1);
  };
  for(const [i,p] of planks.entries()){
    const pos=anchor(p,0,0);
    const yaw=new T.Matrix4().makeRotationY(p.yaw);
    const dx=planks[Math.min(planks.length-1,i+1)],prev=planks[Math.max(0,i-1)];
    const pitch=-Math.atan2(dx.at[1]-prev.at[1], Math.hypot(dx.at[0]-prev.at[0],dx.at[2]-prev.at[2]));
    const plank=new T.BoxGeometry(p.half[0]*2,.107,p.half[2]*2+.026).rotateX(pitch).applyMatrix4(yaw);
    part(plank,[wood,'#b76642','#b86a40','#9c5035'][i%4],pos.x,pos.y-.027,pos.z,1,1,1);
    for(const s of pair){
      const top=anchor(p,s*.867,.04);
      pillar(iron,top.x,top.y,top.z,.044,.023);
    }
  }
  for(const s of pair) {
    let prev;
    for(const [i,plank] of planks.entries()){
      const end=!i || i===planks.length-1;
      const pos=anchor(plank,s,0);
      if(i)strand(anchor(planks[i-1],s,-.12),anchor(plank,s,-.12),.136,timber);
      if(i%3 && !end)continue;
      const {x,y,z}=pos;
      pillar(timber,x,y+.21,z,.135,1.75);
      pillar(peach,x,y+1.09,z,.134,.048);
      for(const h of [.13,.87,.95])pillar(h===.13?iron:brass,x,y+h,z,.153,.057);
      if(end) {
        pillar(timber,x,y+1.41,z,.106,.826);
        lamp(x,y+1.99,z,.228);
        box(blue,x,y+1.48,z,.45,.36,.065);
      }
      if(prev){
        const a=anchor(prev,s,.907),b=anchor(plank,s,.907);
        let last=a;
        for(let j=1;j<=5;j++){
          const p=a.clone().lerp(b,j/5);
          p.y-=Math.sin(Math.PI*j/5)*.221;
          strand(last,p,.041,'#dc9957');last=p;
        }
      }
      prev=plank;
    }
  }
  return finish();
}


// Broken bands of inlaid stone on the summit. Project every vertex
// onto the snow so the crest follows the slope without a raised lip.
function sunSeal(level,x,y,z){
  const {part,finish}=craft();
  function arc(a,b,col,start=0,length=Math.PI*2){
    const g=new T.RingGeometry(a,b,Math.ceil(12*length),1,start,length).rotateX(-Math.PI/2);
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const h=level.groundAt(x+p.getX(i),z+p.getZ(i));
      p.setY(i,(h??y)-y+.046);
    }
    part(g,col,0,0,0,1,1,1);
  }
  arc(1.49,1.62,brass);
  arc(3.67,3.77,blue);
  for(let i=0;i<16;i++){
    const a=i*Math.PI/8;
    if(i!==9 && i!==14)arc(3.04,3.57,i%2?slate:iron,a,.357);
    arc(1.77,i%2?2.22:2.91,i%2?slate:brass,a+.124,.117);
  }
  return finish();
}

// Dress the existing crowns and boulders inside their silhouettes. In the
// northern forest lanterns are fixed to trunks, away from the walkable path.
function regionDetail(index,p,seed) {
  const {pillar,box,lamp,gem,petal,finish}=tools();
  const [w,h,d]=p.size;
  if(index===3){
    // The original rock is the plinth. Keep its footprint and wrap
    // the broken stonework around it, with a shared sun motif.
    const t=h*(seed%3===0?3.39:seed%3===1?2.41:1.74);
    const col=seed%2?'#544765':'#50587b',rim='#ad95a0';
    box(col,0,h-.17,0,w+.09,.36,d+.11);
    box(iron,0,h+.09,0,w*.92,.21,d*.94);
    box(brass,0,h+.211,0,w*.87,.05,d*.89);
    pillar(col,0,(t+h)/2,0,.78,t-h,.84);
    for(const y of [h+.334,t-.33,t]) {
      pillar(y===t?rim:iron,0,y,0,.839,.18);
      pillar(y===t?slate:brass,0,y-.132,0,.749,.071);
    }
    for(const sign of pair){
      box(brass,0,(h+t)/2,sign*.672,.054,t-h-.43,.045);
      gem('#74fff4',0,(h+t)/2,sign*.652,.373,.724,.235);
      box(rim,.247*sign,t+.179,.051*sign,.483,sign>0?.31:.61,.797,sign*.211);
      for(const side of pair) {
        const x=side*(w/2-.114),z=sign*(d/2-.127);
        box(slate,x,.76,z,.307,1.96,.301);
        box(brass,x,h-.36,z,.327,.073,.327);
      }
      if(sign===1 && seed%3===0){
        // Ragged pennant under a projecting bronze crossbar.
        box(brass,1,t-.27,0,2.29,.102,.103);
        box(cloth,1.417,t-1.049,0,.899,1.49,.064);
        for(const k of pair){
          box(honey,1.417,t-.964,k*.039,.31,.31,.04,.785);
          box(wood,1.417+k*.421,t-1.098,0,.054,1.61,.093);
          box(cloth,1.417+k*.236,t-1.816,0,.319,.361,.056,.785);
        }
      }
    }
  } else if(index===2) {
    if(p.kind==='tree'){
      for(let i=0;i<3;i++){
        const wide=w*(.596-i*.095);
        pillar(i===2?'#d6f5ff':'#abd9ed',0,h*(.692+i*.144),0,wide,h*.393,.01);
        pillar('#5694aa',0,h*(.651+i*.144),0,wide*.984,h*.32,.015);
      }
    }else{
      petal('#cef2fa',0,h*.862,0,w*.826,h*.391,d*.86);
      for(let j=0;j<5;j++)gem(j%2?'#96e7fb':'#d6fcfb',Math.sin(j)*w*.302,h*.69,Math.cos(j)*d*.363,.171,.784,.159);
    }
  } else if(index===1){
    const angle=seed*2.4;
    const x=Math.sin(angle),z=Math.cos(angle);
    const y=h*.478+.331;
    pillar(wood,.46*x,y,.46*z,.058,.967,1,-x, z);
    pillar(brass,.75*x,y-.21,.75*z,.036,.54);
    lamp(.75*x,y-.54,.75*z,.183);
    for(let i=0;i<4;i++)gem(i%2?'#9dbdec':'#bbc9f5',.237*Math.cos(i*1.57),.42,.222*Math.sin(i*1.57),.245,.441,.281);
  } else {
    // Hang each cluster just below the broadleaf crown. The middle of
    // the canopy is completely opaque from a walking player's eye level.
    const white=index===4;
    for(let i=0;i<6;i++){
      const a=seed+i*Math.PI/3;
      const x=Math.sin(a)*w*.345,z=Math.cos(a)*d*.345;
      const y=Math.max(2.87,h*(.411+i%3*.037));
      pillar(timber,x,y+.13,z,.031,.942);
      if(white)gem(i%2?'#c7e8ba':'#e0f1d2',x,y+.42,z,w*.38,.84,d*.327);
      for(const s of pair){
        const px=x+.144*s*Math.cos(a),pz=z-.144*s*Math.sin(a);
        gem(white?(s>0?'#fffad7':'#ffcc65'):'#ec3846',px,y-.31+.082*s,pz,.354,.47,.354);
        gem(white?blue:moss,px,y-.09,pz,.41,.166,.284,.33*s);
      }
    }
  }
  return finish();
}


function hut(i){
  const {box,cask,lamp,gem,pillar,finish}=tools();
  const shade=[cloth,blue,'#354d87','#579156'][i] || blue;
  // Stonework continues below the flat threshold where a bank slopes
  // down behind a cabin. Its footprint stays on the existing foundation.
  for(const s of pair){
    for(let row=0;row<4;row++) {
      const y=-.109-row*.428;
      for(let j=-2;j<=2;j++){
        const x=j*1.064, col=[slate,'#685868','#796579'][(j+row+2)%3];
        box(col,x,y,s*2.2,1.045,.407,.114);
        if(j!==2)box(col,s*2.7,y,x+.532,.111,.407,1.045);
      }
    }
    box(timber,s*2.7,.089,0,.121,.113,4.43);
  }
  // Keep the walk to the usable provisions clear from the door.
  box(shade,0,.169,-.422,1.87,.019,2.57);
  for(const side of pair) {
    box(brass,side*.835,.18,-.419,.044,.011,2.51);
    box(timber,side*1.89,.97,1.574,.135,1.82,.343);
    box(wood,side*1.938,.662,-1.223,.517,1.29,.82);
    box(timber,side*1.945,1.371,-1.223,.533,.091,.84);
    lamp(side*1.887,1.819,-1.214,.244);
    box(wood,side*1.79,1.995,-2.13,.109,.322,.449);
    lamp(side*1.79,1.547,-2.309,.224);
  }
  // Distinguish the bow rack and the apothecary on approach as well
  // as from the chest. Fit everything outside the entrance.
  if(i===2){
    for(let k=-2;k<=2;k++){
      const x=k*.585,y=.27;
      box(timber,x,y+1,1.582,.055,1.96,.06);
      gem(slate,x,y+2.1,1.582,.19,.41,.241);
      for(const s of pair)box(s>0?ivory:cloth,x+s*.046,.58,1.582,.074,.32,.033,s*.29);
    }
    for(const y of [.34,1.41])box(wood,0,y,1.51,3.65,.153,.257);
    gem('#2c436c',0,1.31,1.21,1.35,1.72,.39);
    gem(brass,0,1.31,1.15,.92,1.284,.425);
    gem('#35486e',0,1.31,1.065,.66,.891,.346);
  }
  if(i===3){
    for(const k of [-2,-1,0,1,2]){
      const x=k*.667;
      pillar(wood,x,2.31,1.55,.021,1.043);
      for(const s of pair)gem(s>0?moss:'#84c963',x+.061*s,1.812,1.55,.217,.48,.256,s*.345);
      gem('#c54468',x,1.575,1.55,.141,.233,.123);
    }
  }
  for(let j=0;j<(i===2?0:i===3?2:3);j++){
    const y=.425+j*.551;
    box(wood,0,y,1.55,3.696,.087,.498);
    for(let k=-4;k<=4;k++) {
      const x=k*.385;
      if((k+j+i)%3) {
        const c=[blue,'#cb3646','#7257c2'][Math.abs(k+j+i)%3];
        pillar(c,x,y+.19,1.542,.124,.266,.83);
        pillar(brass,x,y+.341,1.542,.067,.081);
      } else gem(honey,x,y+.232,1.48,.268,.42,.245);
    }
  }
  cask(-1.683,.094,.114,1.132);
  cask(1.756,.094,.441,.846);
  return finish();
}

function canopy(i) {
  const {box,gem,pillar,finish}=tools(), shade=[cloth,blue,'#354d87','#579156'][i] || blue;
  if(i>=2){
    const x=i===2?1.98:-1.98;
    box(timber,x,2.65,-2.48,.142,.136,1.02);
    pillar(brass,x,2.26,-2.888,.034,.824);
    box(brass,x,1.897,-2.89,.824,.951,.116);
    box(shade,x,1.897,-2.89,.735,.863,.127);
    if(i===2){
      box(ivory,x,1.856,-2.974,.066,.579,.054,-.624);
      gem(honey,x+.15,2.098,-2.976,.266,.251,.145,-.624);
      box(wood,x-.145,1.688,-2.97,.203,.136,.059,-.624);
    }else{
      box(ivory,x,1.897,-2.977,.539,.146,.049);
      box(ivory,x,1.897,-2.977,.143,.568,.052);
    }
  }
  for(let j=-3;j<=3;j++){
    const col=j%2?ivory:shade;
    box(col,j*.43,2.611,-2.259,.431,.132,.849,0,-.33);
    gem(col,j*.43,2.419,-2.639,.434,.49,.103);
  }
  return finish();
}

function vein(height){
  const {pillar,gem,finish}=tools();
  const dark='#564573', violet='#995bd9', light='#ddacff';
  pillar(violet,0,height*.443,0,.652,height*.911,.848);
  pillar(light,0,height-.111,0,.551,.443,.02);
  for(let i=0;i<11;i++){
    const t=i*.571, x=Math.sin(t),z=Math.cos(t);
    const h=.46+i%4*.315;
    gem(i%2?dark:slate,x*.641,.058,z*.635,1.339,.814+i%3*.212,1.375);
    pillar(i%3===2?'#4390bf':violet,x*.701,h*.556,z*.745,.231,h,.713,-x*.321,z*.348);
    pillar(i%3===2?'#adf8ff':light,x*.894,h*1.043+.095,z*.95,.17,.354,0,-x*.321,z*.348);
  }
  return finish();
}

// One map-wide instanced tree used to submit every crown twice, including
// trees behind the camera in the small moving shadow pass. Give both passes
// independent, tight bounds. Nothing here selects a different tree or LOD.
function cell(cells,x,z,width) {
  const key=Math.floor(x/width)+','+Math.floor(z/width);
  let group=cells.get(key);
  if(!group) cells.set(key,group=[]);
  return group;
}

export function districtProps(entry) {
  const zones=[];
  const matrix=new T.Matrix4(),color=new T.Color();
  for(const batch of entry.batches?.values() || []){
    const source=batch.group;
    if(!source.isInstancedMesh || source.count<10)continue;
    const g=source.geometry;
    const tris=(g.index?.count || g.attributes.position.count)/3;
    if(tris*source.count<12000)continue;
    const cells=new Map();
    for(let i=0;i<source.count;i++){
      source.getMatrixAt(i,matrix);
      cell(cells,matrix.elements[12],matrix.elements[14],tris>1000?19:32).push(i);
    }
    if(cells.size===1)continue;
    const district=new T.Group();
    function build(ids) {
      const part=new T.InstancedMesh(g,source.material,ids.length);
      part.castShadow=source.castShadow;
      part.receiveShadow=source.receiveShadow;
      ids.forEach((i,j)=>{
        source.getMatrixAt(i,matrix);
        part.setMatrixAt(j,matrix);
        if(source.instanceColor){
          source.getColorAt(i,color);
          part.setColorAt(j,color);
        }
      });
      part.computeBoundingSphere();
      district.add(part);
      return part;
    }
    for(const ids of cells.values()){
      if(!entry.stream) {build(ids);continue;}
      // Keep only transforms for a distant grove. Its first GPU buffer is
      // allocated on approach. Cells share their immutable source geometry.
      if(!g.boundingSphere)g.computeBoundingSphere();
      const bounds=new T.Sphere(), instance=new T.Sphere();
      for(const i of ids) {
        source.getMatrixAt(i,matrix);
        bounds.union(instance.copy(g.boundingSphere).applyMatrix4(matrix));
      }
      zones.push({bounds,build:()=>build(ids),part:null});
    }
    // replaceSlot still swaps the whole layer if a custom model arrives.
    entry.root.remove(source);
    source.dispose();
    entry.root.add(district);
    batch.group=district;
  }
  if(!zones.length)return;
  entry.districts=(eye,enter,exit=enter)=>{
    for(const zone of zones) {
      const {center,radius}=zone.bounds;
      const d=Math.hypot(eye.x-center.x,eye.z-center.z)-radius;
      if(!zone.part && d<enter)zone.part=zone.build();
      else if(zone.part && d>=exit) {
        zone.part.removeFromParent();
        zone.part.dispose();
        zone.part=null;
      }
    }
  };
  entry.zoneCount=()=>[zones.filter(z=>z.part).length,zones.length];
}

// Use the terrain's original triangles and shared vertex, normal and colour
// buffers. Splitting by triangle centre keeps both edges of every seam intact.
export function districtGround(geometry,material) {
  const cells=new Map(),pos=geometry.attributes.position,ix=geometry.index;
  const v=new T.Vector3(),root=new T.Group();
  for(let i=0;i<ix.count;i+=3){
    const a=ix.getX(i),b=ix.getX(i+1),c=ix.getX(i+2);
    const x=(pos.getX(a)+pos.getX(b)+pos.getX(c))/3;
    const z=(pos.getZ(a)+pos.getZ(b)+pos.getZ(c))/3;
    cell(cells,x,z,32).push(a,b,c);
  }
  for(const ids of cells.values()){
    const tile=new T.BufferGeometry(),bounds=new T.Box3();
    for(const [name,attr] of Object.entries(geometry.attributes))tile.setAttribute(name,attr);
    tile.setIndex(ids);
    // computeBoundingSphere on a shared position attribute would bound the entire world.
    for(const i of ids)bounds.expandByPoint(v.fromBufferAttribute(pos,i));
    tile.boundingBox=bounds;
    tile.boundingSphere=bounds.getBoundingSphere(new T.Sphere());
    root.add(new T.Mesh(tile,material));
  }
  return root;
}


export function campArt(entry,level,art) {
  districtProps(entry);
  // The treeline shows a coarser copy of whatever tree this drawing grows. Culling still
  // uses each tile's original bounds for both camera and shadows.
  const tree=art.frontier && entry.kit?.broadleaf, forest=tree && entry.batches?.get(tree)?.group, far=entry.kit?.broadleaf_far;
  const distant=forest?.isGroup && (far?baked(far):coarse(baked(tree))).applyMatrix4(new T.Matrix4().copy(tree.matrixWorld||new T.Matrix4()).invert());
  const material=new T.MeshLambertMaterial({vertexColors:true});
  // The level stores the bottom of a solid at at[1], not its centre.
  const groups=[], solids=new Map(level.solids.map(s=>[s.id,s]));
  const daily=[];
  function site(at,angle,range,bake,clearance=0,awning=null,spin=0) {
    const s={at,angle,range,bake,clearance,awning,spin,mesh:null,idle:0};
    groups.push(s);
    return s;
  }
  if(art.frontier) {
    frontierArt(art.frontier,level,site);
    for(const id of art.ramparts||[]){
      const wall=solids.get(id);
      if(!wall)continue;
      entry.replacements?.add(wall);
      site(wall.at,wall.yaw,74,()=>rampart(wall));
    }
    for(const b of level.line?.squad?.redoubts || []){
      const [x,z]=b.at,y=level.groundAt(x,z)??0;
      site([x,y,z],0,67,()=>batteryCourt(level,x,y,z));
    }
    if(level.line?.guard){
      const [x,z]=level.line.guard.at, y=level.groundAt(x,z)??0;
      site([x,y,z],0,49,()=>fireCourt(level,x,y,z));
    }
    // Tie only pairs of facing posts on the same road.
    for(let i=0;i<art.signals?.length;i+=2){
      const [x,z]=art.signals[i], b=art.signals[i+1];
      if(!b || b[1]!==z) continue;
      const cord=site([(x+b[0])/2,level.groundAt(x,z)??0,z],0,46,()=>gateCord(Math.abs(b[0]-x),level.cycle));
      cord.overhead=true;
      daily.push(cord);
    }
  }
  const planks=(art.bridge || []).map(id=>level.ghosts?.find(p=>p.id===id)).filter(Boolean);
  if(planks.length>1) {
    const origin=planks[Math.floor(planks.length/2)].at;
    site(origin,0,80,()=>ropeBridge(planks,origin));
  }
  if(art.seal){
    const [x,z]=art.seal;
    const y=level.groundAt(x,z) ?? 0;
    site([x,y,z],0,46,()=>sunSeal(level,x,y,z));
  }
  const props=new Map((level.props || []).map(p=>[p.id,p]));
  for(const [index,ids] of (art.groves || []).entries()){
    // Canopy fruit disappears before the distant treeline. The broken
    // pillars each follow a real rock, so the skyline stays in one place.
    for(const [i,id] of ids.entries()){
      const p=props.get(id);
      if(!p) continue;
      site(p.at,i*.628,index===3?93:index===2?70:35,()=>regionDetail(index,p,i));
    }
  }
  for(const id of art.crystals || []){
    const p=solids.get(id);
    if(p?.shape!=='box')continue;
    entry.replacements.add(p);
    site(p.at,p.yaw,75,()=>vein(2*p.half[1]));
  }
  for(const [i,key] of (art.tents || []).entries()){
    const tent=solids.get(key);
    if(!tent)continue;
    entry.replacements.add(tent);
    site(tent.at,tent.yaw,66,()=>caravanTent(i),1.74);
  }
  for(const key of [art.freight,art.reunion]){
    const cart=solids.get(key);
    if(!cart) continue;
    entry.replacements.add(cart);
    site(cart.at,cart.yaw,68,()=>coach(key===art.reunion?blue:cloth));
    if(key===art.freight && art.signals?.length){
      const [x,y,z]=cart.at;
      const [tx,tz]=art.signals.at(-1);
      const dx=tx-x,dz=tz-(z-1.24);
      const span=Math.hypot(dx,dz), rise=(level.groundAt(tx,tz)??y)-y;
      site([x,y,z-1.24],Math.atan2(-dz,dx),46,()=>festivalLine(span,rise)).overhead=true;
    }
  }
  for(const [i,key] of (art.cabins || []).entries()){
    const r=level.rooms.find(r=>r.id===key);
    if(r){
      site(r.at,r.yaw*Math.PI/180,30,()=>hut(i));
      if(art.frontier)site(r.at,r.yaw*Math.PI/180,58,()=>cabinTrim(i),0,r.id);
      site(r.at,r.yaw*Math.PI/180,42,()=>canopy(i),0,r.id);
    }
  }
  for(const [i,id] of (art.passages || []).entries()){
    const gate=level.spots.find(p=>p.id===id);
    if(gate){
      const yaw=Math.atan2(-gate.at[0],-gate.at[2]);
      site(gate.at,yaw,83,()=>pass(i,false));
      const beam=site(gate.at,yaw,83,()=>pass(i,true));
      beam.overhead=beam.beam=true;
    }
  }
  for(const [i,[x,z,angle]] of (art.signals || []).entries()){
    daily.push(site([x,level.groundAt(x,z)??0,z],angle,54,()=>sign(i%2?cloth:blue,Math.min(level.cycle,3)),1.42));
  }
  // Keep the skyline. Small interiors drop out first. Hysteresis prevents
  // a camera at the edge of a district from repeatedly baking its meshes.
  const sparks=level.line?.guard && embers(entry,level);
  // A strand can cross the camera away from its midpoint. Check the whole
  // span against the camera-to-shoulder segment in the strand's own frame.
  const sight=new T.Ray(),hit=new T.Vector3();
  function hidesHero(s,eye,feet) {
    sight.origin.copy(eye);
    sight.direction.set(feet[0],feet[1]+(s.beam?2.6:1.2),feet[2]);
    const length=sight.direction.sub(eye).lengthSq();
    sight.direction.normalize();
    sight.applyMatrix4(s.inverse);
    const box=s.mesh.visible?s.bounds:s.margin;
    return box.containsPoint(sight.origin) ||
      (!!sight.intersectBox(box,hit) && sight.origin.distanceToSquared(hit)<length);
  }
  const town=level.spots.find(p=>p.ride?.returnFocus)?.ride;
  const update=(eye,dt,feet,top,reduced,room)=>{
    if(distant && forest.visible) for(const part of forest.children){
      const {center,radius}=part.boundingSphere, d=Math.hypot(eye.x-center.x,eye.z-center.z)-radius;
      if(d>26) part.geometry=distant;
      else if(d<21) part.geometry=tree.geometry;
    }
    if(sparks) sparks(eye,reduced ? 0 : dt);
    const away=town && Math.hypot(feet[0]-town.to[0],feet[2]-town.to[2])<town.mapRadius;
    const dx=feet[0]-eye.x, dz=feet[2]-eye.z;
    const length=dx*dx+dz*dz;
    for(const s of groups){
      const d=Math.hypot(eye.x-s.at[0],eye.z-s.at[2]);
      const near=!away && d<s.range+(s.mesh?.visible?5:0);
      if(near&&!s.mesh){
        const mesh=s.mesh=new T.Mesh(s.bake(),material);
        mesh.position.fromArray(s.at);
        mesh.rotation.y=s.angle || 0;
        if(s.overhead){
          mesh.updateMatrix();
          s.inverse=mesh.matrix.clone().invert();
          mesh.geometry.computeBoundingBox();
          s.bounds=mesh.geometry.boundingBox.clone().expandByScalar(s.beam?1.42:.42);
          s.margin=s.bounds.clone().expandByScalar(.21);
        }
        mesh.receiveShadow=true; mesh.castShadow=true;
        entry.root.add(mesh);
      }
      if(!s.mesh)continue;
      let blocked=near && s.overhead && (top?s.beam:hidesHero(s,eye,feet));
      if(near && s.clearance && !top && length>.01){
        const x=s.at[0]-eye.x,z=s.at[2]-eye.z;
        const t=(x*dx+z*dz)/length;
        blocked=t>0 && t<1 && Math.hypot(x-dx*t,z-dz*t)<s.clearance;
      }
      if(near && s.spin && !reduced) s.mesh.rotation.z += s.spin*dt;
      s.mesh.visible=near && !blocked && (!s.awning || s.awning!==room);
      if(near)s.idle=0;
      else if((s.idle+=dt)>15 && (away || d>s.range+12)){
        entry.root.remove(s.mesh);
        s.mesh.geometry.dispose();
        s.mesh=null;
      }
    }
  };
  update.dawn=(next,arrival)=>{
    level=next;
    for(const s of daily) if(s.mesh) {
      s.mesh.geometry.dispose();
      s.mesh.geometry=s.bake();
    }
    if(arrival){
      entry.replacements.add(arrival);
      site(arrival.at,arrival.yaw,68,()=>coach(blue));
    }
  };
  return update;
}

// The colour and silhouette of a loose drop distinguish it from a growing
// deposit. Only the prop revolves. Its little pool of light stays put.
export function spoils(kind){
  const {box,gem,pillar,petal,finish}=tools();
  // A low cut-stone glint sits at the foot of the object. It shares
  // the pickup's instance and cannot survive collection on its own.
  pillar('#6e4139',0,-.231,0,.284,.037);
  pillar(honey,0,-.206,0,.266,.019);
  pillar('#6d4636',0,-.194,0,.207,.012);
  if(kind==='gear'){
    box(ivory,0,.11,0,.105,.459,.078,.66);
    gem(honey,-.191,.37,0,.126,.237,.104,.653);
    box(timber,.216,-.19,0,.078,.247,.091,.654);
    box(brass,.125,-.069,0,.4,.071,.115,.654);
  } else if(kind==='consumable'){
    pillar(cloth,0,0,0,.172,.248,.947);
    pillar(ivory,0,.138,0,.153,.094,.56);
    pillar(timber,0,.215,0,.075,.099);
    box(honey,0,.01,.16,.174,.047,.011);
    box(honey,0,.01,.16,.047,.174,.011);
  } else {
    petal('#bd7136',0,-.022,0,.348,.322,.35);
    pillar(brass,0,.098,0,.102,.049);
    pillar('#8b4425',0,.155,0,.086,.064,1.43);
    for(const s of pair)gem(honey,0,-.021,s*.167,.14,.177,.033);
    gem(ivory,0,.276,0,.063,.159,.063);
  }
  return finish();
}
function embers(entry,level){
  const [x,z]=level.line.guard.at;
  const n=36,pos=new Float32Array(n*3);
  const attr=new T.BufferAttribute(pos,3);
  const geo=new T.BufferGeometry().setAttribute('position',attr);
  const motes=new T.Points(geo,new T.PointsMaterial({size:.052,color:'#ffbe51',transparent:true,depthWrite:false,blending:T.AdditiveBlending}));
  motes.position.set(x,level.groundAt(x,z)??0,z);
  geo.boundingSphere=new T.Sphere(new T.Vector3(0,2.55,0),2.7);
  entry.root.add(motes);
  let t=0;
  return (eye,dt)=>{
    motes.visible=Math.hypot(eye.x-x,eye.z-z)<29;
    if(dt<=0)motes.visible=false;
    if(!motes.visible)return;
    t+=dt;
    for(let i=0;i<n;i++){
      const a=(i*.7623+t*(.45+i%6*.034))%1;
      const r=.388+.504*a;
      attr.setXYZ(i,Math.cos(i*2+t+a)*r,1.264+3.067*a,Math.sin(i*5-t*1.21+a)*r);
    }
    attr.needsUpdate=true;
  };
}

// A ring of shield plates, open at the top and between the plates, keeps
// the king's silhouette visible. A real break opens it out and drops it.
export function arrowWard(scene, height) {
  const {part,gem,finish}=tools();
  const dark='#285068', edge='#ffd27a', glow='#81f9fc';
  for(let i=0;i<8;i++) {
    const a=i*Math.PI/4, x=Math.sin(a), z=Math.cos(a);
    const tile=(col,y,w,h,r)=>part(new T.BoxGeometry(w,h,.065).rotateY(a),col,x*r,y,z*r,1,1,1);
    tile(dark,0,.57,.62,1.08);
    tile(edge,.31,.61,.07,1.08);
    tile(edge,-.31,.61,.07,1.08);
    tile(glow,.2,.58,.04,1.13);
    gem(edge,x*1.14,0,z*1.14,.285,.418,.285);
    gem(glow,x*1.20,0,z*1.20,.2,.29,.2);
  }
  const mat=new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity:.93,depthWrite:false});
  const mesh=new T.Mesh(finish(),mat);
  mesh.visible=false;
  scene.add(mesh);
  let wasUp=false, release=0;
  return (root,active,dt,reduced)=>{
    if(active) release=0;
    else if(wasUp && !reduced) release=.32;
    wasUp=active;
    release=Math.max(0,release-dt);
    mesh.visible=root.visible && (active || release>0);
    if(!mesh.visible)return;
    const t=active?0:1-release/.32;
    const r=height*.76;
    mesh.position.copy(root.position);
    mesh.position.y+=height*(.5-.22*t*t);
    if(!reduced)mesh.rotation.y+=dt*.85;
    mesh.scale.set(r*(1+t*.6),r*(1-t*.6),r*(1+t*.6));
    mat.opacity=.93*(1-t);
  };
}
