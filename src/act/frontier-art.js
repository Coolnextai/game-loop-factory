// Original field landmarks for Twilight. One static batch per site plus a
// separate axle on the mill. Collision and walking surfaces belong to the level.
import * as T from 'three';
import { craft } from './finery.js';
const dark='#393045',slate='#45506a',jade='#166f70',mint='#61b8a4',red='#aa3c34',orange='#e27839';
const pine='#613a33',wood='#a65d3b',sand='#e6b778',linen='#fff1c8',gold='#ffc553',sky='#82d9e9';
const both=[-1,1];
function build(kind) {
  const {box,gem,petal,part,finish}=craft();
  const drum=(c,x,y,z,r,h,tip=1,n=12)=>part(new T.CylinderGeometry(tip,1,1,n),c,x,y,z,r,h,r);
  function lantern(x,y,z){
    drum(gold,x,y,z,.21,.48);
    drum(dark,x,y+.31,z,.32,.22,.22);drum(pine,x,y-.27,z,.27,.12);
    for(const s of both)box(wood,x+s*.2,y,z,.04,.55,.06);
  }
  function flag(x,y,z,c){
    drum(dark,x,y,z,.065,2.8);gem(gold,x,y+1.54,z,.3,.55,.3);
    for(let i=0;i<6;i++)box(c,x+i*.235+.16,y+.88-.025*i,z+Math.sin(i*1.3)*.11,.3,1-i*.119,.076);
    box(sand,x+.31,y+.89,z+.13,.109,1,.06);
  }
  if(kind==='mill') {
    drum(wood,0,1.47,0,3.55,3.16,.852);
    drum(linen,0,5.36,0,3.099,5.21,.774);
    for(const [y,r] of [[.5,3.61],[3.64,3.12],[7.4,2.58]])drum(pine,0,y,0,r,.29);
    drum(jade,0,8.95,0,3.34,3.19,.19);
    drum(mint,0,8.13,0,3.03,.2,.92);drum(sand,0,10.65,0,.58,.38,.25);
    flag(0,11,0,red);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6,x=Math.sin(a),z=Math.cos(a);
      drum(wood,x*2.73,5.44,z*2.73,.125,3.8);
      if(i%3===0){box(dark,x*2.89,5.55,z*2.89,.89,1.37,.89);box(gold,x*2.96,5.55,z*2.96,.81,1.15,.81);}
    }
    // Cloth stall beside the actual trader, open toward the trail.
    for(const s of both)box(pine,-4.4+s*2,1.47,-1.9,.16,3.4,.16);
    for(let i=0;i<9;i++){
      const x=-6.4+.5*i,c=i%2?linen:red;
      box(c,x,3.02,-2.91,.52,.12,2.71,0,.16);
      box(c,x,2.67,-4.22,.51,.45,.11);gem(c,x,2.4,-4.22,.69,.39,.14);
    }
    for (const x of [-6.35,-2.42])lantern(x,2,-4.1);
    for(let i=0;i<12;i++) {
      const x=4.1+i%3*1.2,z=(i%4)*1.1-4;
      box(i%2?orange:sand,x,.43,z,1.08,.84,1.02);
      for(const s of both)box(wood,x+s*.32,.45,z,.068,.89,1.05);
    }
  } else if(kind==='wheel') {
    for(let i=0;i<4;i++){
      const a=Math.PI*.5*i+.38,c=Math.cos(a),s=Math.sin(a);
      const blade=(col,u,v,z,w,h,d)=>box(col,c*u-s*v,s*u+c*v,z,w,h,d,a);
      blade(pine,2.79,0,0,5.98,.2,.26);
      blade(linen,3.67,.65,.016,3.92,1.19,.106);
      blade(red,5.31,.65,-.01,.48,1.22,.17);
      for(let k=0;k<6;k++)blade(wood,1.75+.77*k,.63,-.065,.089,1.37,.18);
      blade(pine,3.67,1.26,-.02,4.02,.083,.18);
    }
    petal(dark,0,0,.45,1.37,1.37,2);petal(gold,0,0,-.55,.57,.57,.39);
  } else if(kind==='ford'){
    for(let i=0;i<38;i++){
      const z=i*.68-12.58;
      box(i%4===1?wood:i%3===1?'#c98153':'#b16d46',0,.045,z,4.86+.13*Math.cos(i),.145,.656);
      for(const s of both)box(dark,s*1.97,.13,z,.077,.064,.091);
    }
    for(const s of both) {
      box(pine,s*1.98,-.24,0,.37,.49,26);
      for(let i=0;i<=8;i++) {
        const z=-12.8+3.2*i;
        drum(pine,s*2.31,-.68,z,.162,3.86);
        drum(sand,s*2.31,1.11,z,.19,.17);
        if(i%2===0)lantern(s*2.31,1.64,z);
        if(i===8)continue;
        for(const q of both)box(wood,s*2.31,.89,z+1.6+q*.8,.089,.087,1.68,0,-q*.18);
      }
    }
  } else if(kind==='port'){
    // A fishing cutter on the near bank, with paired ribs and a split sail.
    const x=8.97,z=-13.18;
    for(let i=-5;i<=5;i++){
      const width=2.9-.082*i*i,y=-1.78+.017*i*i;
      box(wood,x,y,z+i*.75,width,.88,.79);
      for(const s of both)box(pine,x+s*width*.46,y+.52,z+i*.75,.17,.62,.84);
    }
    drum(pine,x,1.25,z,.104,5.91);
    for(let i=0;i<9;i++)box(i===2||i===7?jade:linen,x+Math.sin(i*.38)*.49,3.58-i*.49,z-.202*i,.17,.53,.53+.422*i);
    flag(x,3.81,z,red);
    for(let i=0;i<14;i++)box(i%2?pine:wood,6.3,.048,-4.93-i*.48,2.83,.123,.459);
    for(const s of both)for(const k of [0,1,2]){
      drum(pine,6.3+s*1.31,-.91,-11.06+k*2.99,.126,2.73);
      drum(sand,6.3+s*1.31,.327,-11.06+k*2.99,.144,.156);
    }
    for(let i=0;i<5;i++) {
      const a=i*1.04;
      drum(wood,5+Math.sin(a),.52,1.1+Math.cos(a)*1.8,.49,1.1,.93);
      for(const h of [.2,.86])drum(dark,5+Math.sin(a),h,1.1+Math.cos(a)*1.8,.505,.105);
    }
    for(let i=0;i<56;i++){
      const x=(i%2?-1:1)*(3.6+Math.abs(Math.cos(i*.81))*4.6);
      const z=-8.7+Math.sin(i*9)*1.36;
      drum(i%3?jade:'#78833c',x,-1,z,.063,2.35+Math.cos(i*.3)*.49,.01,5);
    }
  } else if(kind==='lantern') {
    // A hollow lighthouse: the brazier is accessible under the four legs.
    for(const x of both)for(const z of both) {
      drum(slate,x*2.53,1.79,z*2.53,.57,3.79,.76,8);
      drum(sand,x*2.53,3.44,z*2.53,.79,.48,.82);
      lantern(x*2.51,2.19,z*2.53+z*.57);
    }
    drum(dark,0,3.99,0,4.55,.65,.89);
    drum(linen,0,9.16,0,3.41,9.9,.59);
    for(let i=0;i<3;i++)drum(red,0,5.79+i*3,0,3.28-i*.417,1.2,.965);
    drum(dark,0,14,0,3.13,.53); drum(gold,0,15.31,0,1.9,2.2);
    drum(jade,0,17.27,0,2.84,2.23,.12);
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4,x=Math.cos(a),z=Math.sin(a);
      drum(pine,2.08*x,15.14,2.08*z,.131,2.56);
      drum(dark,2.89*x,14.49,2.89*z,.08,1.19);
    }
    flag(0,18.84,0,jade);
  } else if(kind==='stars'){
    for(let i=0;i<8;i++){
      const a=Math.PI*(i+.5)/4,x=Math.sin(a),z=Math.cos(a),h=5.1+Math.sin(i)*1.1;
      drum(slate,x*5.53,h/2,z*5.53,.57,h,.56,6);
      drum(gold,x*5.53,h,z*5.53,.516,.276,.81,6);
      gem(sky,x*5.53,h+.8,z*5.53,.8,1.5,.8);
    }
    for(const q of [-.67,.67,0]){
      part(new T.TorusGeometry(4.2,.138,6,44),q?gold:jade,0,7.65,0,1,1,1,q,q*1.32);
    }
    gem(sky,0,7.65,0,2.55,4.51,2.55);
    gem(linen,0,7.65,0,1.95,5.72,1.95);
  } else if(kind==='citadel'){
    for(const s of both){
      for(const z of [-1.71,1.71])for(let k=0;k<5;k++)box(k%2?wood:orange,s*(3.22+k*.89),4.65,z,.5,.8,.34);
      // Break up the exposed faces with baked brick courses, timber
      // braces and a light stone coping. Keep the walkway clear.
      for(const z of both) {
        for(let i=0;i<5;i++){
          const x=s*(3.22+i*.89);
          box(sand,x,5.052,z*1.71,.61,.116,.454);
          box(pine,x,4.43,z*1.71,.524,.15,.363);
        }
        for(let iy=0;iy<6;iy++)for(let ix=0;ix<4;ix++) {
          const x=s*(3.275+ix*1.15),y=.32+iy*.597;
          box((ix+iy)%3===1?'#b55b42':'#aa503b',x,y,z*1.707,1.113,.55,.052);
        }
      }
      for(let i=0;i<5;i++)box(i%2?'#bc764e':'#af613d',s*(3.184+i*.916),4.35,0,.894,.057,3.33);
      box(pine,s*5,4.02,0,4.79,.36,3.66);
      box(sand,s*5,1.23,0,4.64,.18,3.56);
      box(red,s*4.57,2.54,1.87,1.24,2.7,.12);gem(gold,s*4.57,2.58,1.98,.85,1.22,.17);
      lantern(s*2.9,2.5,1.97);
      drum(slate,s*6,4.74,-11,2.23,.68,.87,8);
      drum(red,s*6,6.18,-11,2.12,2.44,.11,8);
      drum(sand,s*6,5.04,-11,2.03,.133,.98,8);
      drum(gold,s*6,7.37,-11,.313,.27,.76,8);
      for(const side of both) {
        for(const face of [true,false]) {
          const x=s*6+(face?0:side*1.32),z=-11+(face?side*1.32:0);
          box(pine,x,3.53,z,face?.69:.103,1.02,face?.103:.69);
          box(gold,x,3.56,z,face?.383:.141,.68,face?.141:.383);
          box(pine,x,3.58,z,face?.45:.157,.07,face?.157:.45);
        }
        for(const k of both) box(sand,s*6+side*1.24,2.24,-11+k*1.24,.182,4.46,.182);
      }
      flag(s*6,7.65,-11,red);
    }
    for(let i=-2;i<=2;i++) {
      box(sand,i,4.12,0,.955,.47,3.36);
      for(const side of both){
        box(pine,i,4.377,side*1.39,.975,.061,.18);
        box(gold,i,4.421,side*1.39,.124,.05,.124);
      }
    }
    for(let i=0;i<15;i++){
      const x=13.68-i*.44,y=(i+1)*.29;
      box(i%2?sand:'#edc687',x+.05,y,0,.426,.067,2.01);
      for(const s of both)box(pine,x+.07,y-.092,s*.97,.432,.187,.12);
    }
    for(const s of both)lantern(13.95,1.52,s*1.38);
    for(const s of both)box(pine,13.95,.58,s*1.38,.14,1.26,.14);
    for(const s of both){
      for(const z of [-1.7,1.7]){
        box(wood,s*1.68,4.02,z,2.42,.54,.19);
        for(let i=0;i<4;i++)box(sand,s*(2.53-.24*i),3.37+i*.16,z,.27,.42,.29);
      }
      for(let i=0;i<4;i++)box(wood,s*6,1.14+i*.87,-11,2.75,.22,2.75);
    }
    gem(gold,0,4.02,1.69,1.01,1.22,.36);
  } else if(kind==='pines') {
    for(const s of both){
      for(let i=0;i<4;i++){
        const x=s*(5.3+i*.58),z=-5.8+i*3.72;
        drum(pine,x,1.36,z,.294,3.62);
        for(let j=0;j<3;j++)drum(jade,x,2.37+j*1.47,z,2.5-.39*j,3.72,.04,7);
        for(let j=0;j<3;j++)drum(linen,x,2.95+j*1.47,z,1.94-.39*j,2.77,.03,7);
      }
      box(pine,s*3,1.89,4.51,.37,3.88,.37);
      lantern(s*2.48,2.43,4.51);
    }
    box(red,0,3.79,4.51,7.49,.32,.49);
    box(pine,0,4.14,4.51,8.26,.41,.67);
    box(linen,0,4.39,4.51,8.26,.17,.69);
    box(sand,0,3.09,4.51,1.33,1.28,.16);
    gem(jade,0,3.06,4.64,.97,1.25,.17);
  }
  return finish();
}

export function frontierArt(art,level,site) {
  for(const [kind,[x,z]] of Object.entries(art)){
    const h=level.groundAt(x,z);
    site([x,h,z],0,kind==='lantern'||kind==='mill'?84:68,()=>build(kind),kind==='mill'?3:0);
    if(kind==='mill')site([x,h+7.34,z-3.11],0,84,()=>build('wheel'),3,null,.48);
  }
}
