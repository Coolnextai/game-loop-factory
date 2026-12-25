// The fire court lives on the existing hearth, coach and cabin sockets.
// No private colliders, light sources, loading tasks or materials per prop.
import * as T from 'three';
import { craft } from './finery.js';
import { props } from './hearth-props.js';

const bronze='#b46a3d', gold='#ffbc55', black='#34273b', oak='#804037', jade='#12605d', cream='#ffe8a2';
const pair=[-1,1], tau=Math.PI*2;

// Flat normals are computed once by craft.finish, after the whole site is baked.
export function prop(c,key,x,y,z,h,yaw=0,palette=[]) {
  const [swatches,xyz,faces]=props[key];
  const colors=swatches.map((v,i)=>new T.Color(palette[i] || v));
  const positions=[], rgb=[];
  for(let i=0;i<faces.length;i+=4){
    const {r,g,b}=colors[faces[i]];
    for(let j=1;j<=3;j++){
      const k=faces[i+j]*3;
      positions.push(xyz[k],xyz[k+1],xyz[k+2]); rgb.push(r,g,b);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geo.scale(h/1000,h/1000,h/1000).rotateY(yaw).translate(x,y,z);
  c.append(geo);
}

export function fireCourt(level,x,y,z){
  const c=craft();
  const stones=['#9a7060','#926454','#a77a68','#885b51','#9d7266'];
  function arc(a,b,r,R,h,color){
    const p=(t,d)=>{
      const u=d*Math.sin(t),v=d*Math.cos(t);
      return [u,(level.groundAt(x+u,z+v)??y)-y+h,v];
    };
    const A=p(a,r), B=p(b,r), C=p(b,R), D=p(a,R);
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute([...A,...C,...B,...A,...D,...C],3));
    c.part(g,color,0,0,0,1,1,1);
  }
  // Short wedges follow the terrain. Brass rays continue the flame motif
  // out to the footpath without raising the walkable ground.
  for(let i=0;i<48;i++){
    const a=i*tau/48,b=(i+1)*tau/48;
    arc(a,b,1.54,3.61,.018,'#503847');
    arc(a+.004,b-.004,1.68,2.11,.037,i%3?'#43505a':jade);
    arc(a,b,2.12,2.18,.044,bronze);
    arc(a+.003,b-.003,2.21,3.18,.038,stones[i%5]);
    arc(a,b,3.2,3.27,.045,i%3?bronze:gold);
    arc(a+.004,b-.004,3.28,3.61,.034,i%2?'#63606a':'#505362');
    if(i%3===0)arc(a-.014,a+.014,1.79,i%6?2.56:3.09,.056,gold);
    const outer=i%6?4.133:4.663;
    arc(a+.009,b-.009,3.63,outer,.028,stones[(i+3)%5]);
    if(i%2===0)arc(a+.018,b-.018,outer+.031,outer+.288,.024,'#856053');
    if(i%6===0)arc(a+.016,b-.016,4.261,4.327,.049,gold);
  }
  for(let i=0;i<8;i++){
    const a=i*tau/8+tau/16, u=Math.sin(a), v=Math.cos(a);
    const rib=craft();
    rib.box(bronze,0,.522,1.253,.415,.521,.15);
    rib.box(jade,0,.514,1.331,.328,.412,.065);
    rib.gem(gold,0,.522,1.385,.232,.36,.083);
    rib.box(oak,0,.971,1.03,.771,.23,.229,.117);
    if(i%2===0){
      rib.part(new T.CylinderGeometry(.48,1,1,6),black,0,1.101,1.353,.135,1.42,.135);
      rib.box(gold,0,1.565,1.353,.216,.133,.216);
      rib.gem(gold,0,1.893,1.353,.311,.62,.311);
    }
    c.append(rib.finish().rotateY(a));
    c.gem(cream,u*1.932,.07,v*1.932,.183,.045,.183);
  }
  return c.finish();
}

export function gateCord(span,nights){
  const c=craft(), n=14, w=span/n;
  const drop=t=>3.29-.54*(1-t*t);
  for(let i=0;i<n;i++){
    const x=(i+.5)*w-span/2, y0=drop(2*i/n-1),y1=drop(2*(i+1)/n-1);
    const y=(y0+y1)*.5;
    c.box(black,x,y,0,w+.018,.038,.044,Math.atan2(y1-y0,w));
    if(i%2===0)continue;
    const long=i===7;
    const color=long?'#c3353d':i%4===1?jade:bronze;
    c.box(color,x,y-.104,0,.42,.214,.047);
    c.gem(color,x,y-.212,0,.423,long ? .66:.401,.051);
    if(long || Math.abs(i-7)<=nights*2)c.gem(cream,x,y-.19,0,.18,.241,.081);
  }
  return c.finish();
}

export function cabinTrim(i){
  const c=craft(), tiles=i%2?['#296972','#195661','#458789','#21737a']:['#bd4234','#94302f','#dc623e','#a0352f'];
  prop(c,'chimney',-1.68,2.396,.89,2.964,0,['#673d40','#884741','#ffbf83','#b5674b']);
  if(i<2)lanternLoft(c,i);
  else prop(c,'banner-red',1.16,3.766,.175,1.55,Math.PI/2);
  for(const k of pair){
    const x=k*2.345;
    c.box(oak,x,1.592,-2.189,.228,3.184,.23);
    c.box(gold,x,2.612,-2.201,.284,.122,.29);
    c.box(black,x,2.734,-2.279,.334,.119,.519);
    prop(c,'lantern',x,1.284,-2.422,1.501,0,
      [bronze,oak,black,oak,black,gold,gold,gold,cream,cream,bronze,cream,gold]);
    c.box(oak,x,3.105,-2.103,.382,.418,.398);
    prop(c,'tower-hexagon-roof',x,3.226,-2.112,.952,0,[oak,bronze,oak,bronze,...tiles]);
    c.gem(gold,x,4.161,-2.11,.139,.359,.139);
  }
  return c.finish();
}

export function signalLamp(){
  const c=craft();
  for(const [r,t,y,h,color] of [[.76,.65,.55,.132,black],[.68,.68,.664,.09,gold],
    [.59,.39,.834,.318,jade],[.44,.51,.991,.074,bronze],[.48,.56,1.047,.055,gold]]){
    c.part(new T.CylinderGeometry(t,r,h,8),color,0,y,0,1,1,1);
  }
  for(let i=0;i<6;i++){
    const a=i*tau/6, x=.422*Math.sin(a),z=.422*Math.cos(a);
    c.box(black,x,1.307,z,.056,.585,.056);
    c.gem(gold,x,1.631,z,.131,.311,.131);
  }
  return c.finish();
}

// Six-sided tongues, with their bases pinned to the fuel. Bend the tips
// independently, so the whole fire never breathes as one expanding cone.
export function hearthFire(){
  const sections=5, sides=6, count=13;
  const geo=new T.BufferGeometry(), idx=[], rgb=[];
  const offset=Array.from({length:sides},(_,k)=>[Math.sin(k*tau/sides),Math.cos(k*tau/sides)]);
  const pos=new T.BufferAttribute(new Float32Array(count*sections*sides*3),3).setUsage(T.DynamicDrawUsage);
  for(let j=0;j<count;j++)for(let r=0;r<sections;r++){
    const shade=new T.Color((j%2
      ? ['#ff952d','#fff6ab','#ffbd39','#ff6b13','#e12b12']
      : ['#fff3a0','#fffdd7','#ffea55','#ff9c24','#ff5012'])[r]);
    for(let k=0;k<sides;k++){
      const a=sides*(sections*j+r)+k, b=k===sides-1?a+1-sides:a+1;
      if(r)idx.push(a-sides,b-sides,a,b-sides,b,a);
      rgb.push(shade.r,shade.g,shade.b);
    }
  }
  geo.setIndex(idx);
  geo.setAttribute('position',pos);
  geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geo.boundingSphere=new T.Sphere(new T.Vector3(0,2,0),1.93);
  const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true}));
  const width=[.83,1,.77,.39,0], levels=[0,.18,.45,.71,1];
  function step(t,hp){
    let i=0;
    for(let j=0;j<count;j++){
      const a=j*tau/(count-1), radial=j===0?0:j%2 ? .548:.887;
      const x=Math.sin(a)*radial, z=Math.cos(a)*radial;
      const phase=t*6.25+j*3.734;
      const height=(j===0?1.956:j%2?1.33:.733)*(.73+.27*hp)*(1+.18*Math.sin(phase)+.09*Math.sin(phase*1.71));
      for(let r=0;r<sections;r++){
        const h=levels[r], w=width[r]*(j===0 ? .643:j%2 ? .443:.259);
        const u=x*(1-.47*h)+h*(.12+.21*Math.sin(phase-r*1.17));
        const v=z*(1-.47*h)+h*.19*Math.cos(phase-r*1.17);
        for(let k=0;k<sides;k++,i++)pos.setXYZ(i,u+w*offset[k][0],1.015+h*height,v+w*offset[k][1]);
      }
    }
    pos.needsUpdate=true;
  }
  step(0,1);
  return {mesh,step};
}

export function caravanTent(i){
  const c=craft(), shade=i?'#157c78':'#c44236';
  prop(c,'tent_detailedClosed',0,-.074,0,2.598,0,[shade,i?'#409c89':'#ff9356',i?'#173e4c':'#832830']);
  for(const side of pair){
    const z=side*1.413;
    c.box(oak,0,1.351,z,.115,2.723,.116);
    c.gem(gold,0,2.821,z,.22,.473,.23);
    for(const end of pair){
      c.box(cream,end*.931,1.293,z,.097,3.115,.132,end*.646);
      c.box(bronze,end*1.624,.191,z,.115,.511,.163,end*.27);
    }
    c.gem(gold,0,1.338,z*1.064,.707,1.191,.123);
    c.gem(shade,0,1.339,z*1.095,.433,.826,.091);
    c.gem(cream,0,1.338,z*1.133,.21,.401,.048);
  }
  c.box(oak,0,2.528,0,.145,.137,3.194);
  prop(c,'log_stack',1.556,0,0,.68);
  return c.finish();
}

function lanternLoft(c,i){
  const x=1.005,z=.17;
  const trim=i?['#98352f','#ac412a','#d85637','#c84631']:['#207876','#17565f','#48a290','#318981'];
  const roof=[oak,bronze,oak,bronze,...trim];
  // Ridge posts continue through the eaves. The whole lantern room goes
  // away with its own roof on entry, including both sides of the gallery.
  c.part(new T.CylinderGeometry(1.04,1.112,1.616,6),oak,x,4.276,z,1,1,1);
  prop(c,'tower-hexagon-top-wood',x,4.396,z,1.465,0,[oak,'#7f3e30',bronze,'#a54d35','#a8543e']);
  c.part(new T.CylinderGeometry(.747,.821,1.258,6),cream,x,5.884,z,1,1,1);
  for(let k=0;k<6;k++){
    const a=k*tau/6;
    for(const r of [.827,1.075]){
      const u=x+Math.cos(a)*r,v=z+Math.sin(a)*r;
      c.box(oak,u,5.918,v,.13,1.565,.135);
      c.box(gold,u,6.313,v,.18,.145,.187);
    }
  }
  prop(c,'tower-hexagon-roof',x,6.375,z,2.68,0,roof);
  c.gem(gold,x,8.945,z,.294,.929,.294);
  c.box(oak,x,9.531,z,.064,1.935,.068);
  prop(c,'banner-red',x+.524,8.738,z,1.741,Math.PI/2);
}

// One additive radial fan per fire. Depth testing keeps the glow behind
// the hero and scenery. The falloff is baked, so no bloom pass is needed.
export function fireGlow(){
  const positions=[],colors=[];
  function rim(i,r,power){
    const a=i*tau/24;
    positions.push(Math.cos(a)*r,Math.sin(a)*r,0);
    colors.push(power,power*.297,power*.039);
  }
  for(let i=0;i<24;i++){
    rim(i,0,1);rim(i,.46,.298);rim(i+1,.46,.298);
    rim(i,.46,.298);rim(i,1,0);rim(i+1,1,0);
    rim(i,.46,.298);rim(i+1,1,0);rim(i+1,.46,.298);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  return new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,transparent:true,
    blending:T.AdditiveBlending,depthWrite:false,opacity:.36,fog:false}));
}

// A single span from the real wagon mast to the outer marker. Leave the
// central camp and its tactical camera clear of overhead decoration.
export function festivalLine(span,delta){
  const c=craft(), n=24, step=span/n;
  const height=t=>4.514+(delta-1.27)*t-2.259*t*(1-t);
  for(let i=0;i<n;i++){
    const x=step*(i+.5), y=height(i/n), h=height((i+1)/n);
    c.box(black,x,(y+h)/2,0,Math.hypot(step,y-h)+.012,.034,.037,Math.atan2(h-y,step));
    if(i%6===3){
      c.box(oak,x,y-.149,0,.033,.306,.031);
      c.part(new T.CylinderGeometry(.161,.172,.331,8),cream,x,y-.37,0,1,1,1);
      for(const k of pair)c.part(new T.CylinderGeometry(.19,.19,.049,8),bronze,x,y-.37+.166*k,0,1,1,1);
      c.gem('#d5482e',x,y-.637,0,.102,.239,.109);
    }else if(i%2===1){
      const color=i%4===1?jade:'#bf3936';
      c.box(color,x,y-.135,0,.429,.267,.052);
      c.gem(color,x,y-.264,0,.423,.421,.05);
      c.gem(gold,x,y-.18,0,.136,.205,.079);
    }
  }
  return c.finish();
}

// Limestone splays and timber braces follow the solid's exact footprint.
// The blockwork extends below the terrain on the downhill side.
export function rampart(wall){
  const c=craft(), [x,y,z]=wall.half, h=2*y, n=Math.ceil(2*x/.92);
  const palette=['#645763','#846b62','#736064','#625660'];
  for(let j=0;j<3;j++) for(let i=0;i<n;i++){
    const w=2*x/n;
    c.box(palette[(j*3+i)%4],-x+(i+.5)*w,(j+.5)*h/3-.094,0,w-.022,h/3-.024,2*z*(1.05-j*.058));
  }
  c.box(black,0,h-.125,0,x*2+.044,.112,z*2.15);
  c.box(oak,0,h-.044,0,x*2+.056,.115,z*2.09);
  for(const sign of pair) {
    for(const s of pair){
      const p=s*(x-.136);
      c.box('#573239',p,h*.493,sign*z,.205,h,.143);
      c.box(bronze,p,h*.739,sign*(z+.028),.251,.139,.159);
      c.gem(gold,p,h*.742,sign*(z+.108),.095,.093,.064);
    }
    c.box(bronze,0,h-.104,sign*z,x*1.91,.07,.062);
    if(x>1){
      c.box(jade,0,h-.409,sign*z,.54,.77,.117);
      c.gem(gold,0,h-.406,sign*(z+.071),.301,.408,.052);
      c.gem(cream,0,h-.406,sign*(z+.096),.114,.21,.036);
    }
  }
  return c.finish();
}

// A timber platform inlaid flush to the graded ground. The player's
// feet, the station marks and the firing axle all keep their true height.
export function batteryCourt(level,x,y,z){
  const c=craft(),at=(a,r,h)=>{
    const u=Math.sin(a)*r, v=Math.cos(a)*r;
    return [u,(level.groundAt(x+u,z+v)??y)-y+h,v];
  };
  function face(a,b,r,R,h,color){
    const A=at(a,r,h),B=at(b,r,h),C=at(b,R,h),D=at(a,R,h);
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute([...A,...C,...B,...A,...D,...C],3));
    c.part(g,color,0,0,0,1,1,1);
  }
  for(let i=0;i<40;i++){
    const a=tau*i/40,b=a+tau/40;
    face(a,b,.44,2.39,.022,black);
    face(a,b,.74,1.17,.041,i%2?jade:'#234450');
    face(a,b,1.17,1.227,.052,gold);
    for(let j=0;j<3;j++)face(a+.005,b-.005,1.24+j*.28,1.50+j*.28,.041,
      ['#84463d','#aa6144','#955348'][(i+j)%3]);
    face(a,b,2.07,2.17,.049,i%5?bronze:gold);
    face(a+.004,b-.004,2.18,2.46,.046,i%3?'#495460':'#626372');
    if(i%5===0)face(a+.016,b-.016,1.43,1.974,.058,cream);
  }
  return c.finish();
}

// A lowered, grey pennant is an unmanned battery. Raise and illuminate
// both forked pennants on a crew change. No new world lights or labels.
export function crewSignal(parent) {
  const c=craft();
  for(const side of pair) {
    const x=.88*side;
    c.box(black,x,.918,0,.083,2.54,.083);
    c.gem(gold,x,2.217,0,.19,.369,.19);
    c.box(bronze,x,1.911,0,.608,.089,.103);
    c.box('#3abaa4',x,1.423,0,.532,.922,.052);
    for(const s of pair)c.gem('#3abaa4',x+.132*s,.983,0,.261,.501,.052);
    for(const s of pair)c.gem(cream,x,1.492,.043*s,.292,.459,.068);
  }
  const mat=new T.MeshLambertMaterial({vertexColors:true});
  const flag=new T.Mesh(c.finish(),mat);
  parent.add(flag);
  return (up,opacity)=>{
    flag.position.y=up?.79:.152;
    mat.color.setHex(up?0xffffff:0x837072);
    mat.emissive.setHex(up?0x0a674d:0);
    flag.visible=opacity>.5;
  };
}
