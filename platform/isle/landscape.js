import * as T from 'three';
import { batch, group, shape, rod } from '../walk/models.js';
import { random, land, pathDistance, forest, river, width, coast, height, span } from './island.js';
import { solid } from './figures.js';
import { obscures } from './sight.js';
import { clamp } from './catalog.js';
import { portLight } from './port/guide.js';

const { PI, sin, cos, abs }=Math;
const nightScape = {
  mill: [0x2589d0,0x96e3fc,0xfff1c5,0x84cfff,0xffffec, 0x4e8ab5,0xb0e0e8],
  trail:[0x4386bb,0xffcba3,0xffe9b7,0x96bfff,0xffe0ae, 0x866a92,0xffdcae],
  watch:[0x284ba1,0xf9a283,0xffda98,0x9cb5ff,0xffc97e, 0x4b5590,0xf9b795],
  night:[0x091745,0x374991,0x8fbed8,0x5486cc,0x93c6ff, 0x182a4d,0x39547a],
};
function sky(world) {
  const sphere = new T.SphereGeometry(240,40,28);
  const uniforms={sunDir:{value:new T.Vector3(-.44,.45,-.80).normalize()},dark:{value:0}};
  for(const k of ['zenith','horizon','shine'])uniforms[k]={value:new T.Color()};
  const dome=new T.Mesh(sphere,new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms,
    vertexShader:`varying vec3 ray;
      void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader:`varying vec3 ray;
      uniform vec3 zenith,horizon,shine,sunDir;
      uniform float dark;
      void main() {
        vec3 n=normalize(ray);
        float a=clamp(dot(n,sunDir),0.,1.);
        vec3 c=mix(horizon,zenith,smoothstep(0.,.74,n.y));
        c=mix(c,shine,clamp(.44*pow(a,9.)+.5*pow(a,128.)+smoothstep(.9982,.99855,a),0.,1.));
        float speck=fract(sin(dot(floor(180.*n),vec3(39.421,98.17,32.94)))*38472.177);
        c+=dark*vec3(.55)*smoothstep(.9991,1.,speck);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  }));
  dome.renderOrder=-5;world.add(dome);
  const ambient=new T.HemisphereLight(0xfff9e5,0xb8a197,1.64);
  const sun=new T.DirectionalLight(0xffffed,2.04);
  sun.castShadow=true;
  Object.assign(sun.shadow.camera,{near:.6,far:141,left:-26,right:26,top:26,bottom:-26});
  sun.shadow.mapSize.set(1536,1536);
  sun.shadow.bias=-.00035;sun.shadow.normalBias=.042;sun.shadow.radius=2;
  world.add(ambient,sun,sun.target);
  const rim=new T.DirectionalLight(0xabddff,.53);
  rim.position.set(8,6,5);world.add(rim);
  world.fog=new T.FogExp2(0xd9edf0,.0123);
  const clouds=group(world), rng=random(9321);
  for(let i=0;i<52;i++){
    const angle=rng()*PI*2,r=66+rng()*66,x=sin(angle)*r,z=cos(angle)*r, y=r*(.122+rng()*.34);
    for(let k=-2;k<3;k++){
      const h=k===0?3+rng()*3:1+rng()*3;
      shape(clouds,'rock',0xfffceb,x+cos(angle)*k*5,y+h/3,z-sin(angle)*k*5,8.2,h,5,.02,-angle,.05);
    }
  }
  batch(clouds,false);
  const horizon=group(world);
  for(let i=0;i<65;i++){
    const a=i*2.4,r=94+rng()*42,h=6+32*rng()**2;
    const x=sin(a)*r,z=cos(a)*r;
    shape(horizon,'rock',0x507e91,x,0,z,11+rng()*12,h,15,.07,rng()*3,.12);
    shape(horizon,'rock',0x5c9986,x,h*.61,z,10,h*.395,10,.07,rng()*3,.12);
    if(h>29)shape(horizon,'skirt',0xb5e2de,x-3,h*.89,z+1,6,4,6,.02,rng()*3,.22);
  }
  batch(horizon,false);
  let current;
  return (g,camera,dt,home)=>{
    const id=g.s.port?(home?'watch':portLight(g.s)):g.s.night?'night':g.s.activeTrip;
    const night=id==='night', target=g.hero;
    if(id!==current){
      current=id;
      const [top,haze,light,skyFill,sunlight,bottom,mist]=nightScape[id];
      uniforms.zenith.value.setHex(top);uniforms.horizon.value.setHex(haze);uniforms.shine.value.setHex(light);
      ambient.color.setHex(skyFill).lerp(new T.Color(0xfffff9),night?.015:.59);
      ambient.groundColor.setHex(bottom).lerp(new T.Color(0xffae6d),night?.15:.43);
      sun.color.setHex(sunlight);sun.intensity=night?1.4:2.18;
      ambient.intensity=night?1.35:1.99;
      rim.intensity=night?.19:.59;
      world.fog.color.setHex(mist);
      world.fog.density=night?.021:id==='trail'?.014:.0116;
      uniforms.dark.value=Number(night);
      uniforms.sunDir.value.set(-.44,id==='mill'?.52:id==='trail'?.31:id==='watch'?.215:.412,-.83).normalize();
      clouds.visible=!night;
    }
    sun.position.set(target.x-32,61,target.z-24);
    sun.target.position.set(target.x,0,target.z);
    clouds.rotation.y+=.0029*dt;
    dome.position.copy(camera.position);
    if(home)world.fog.density=.0104;
    else world.fog.density=night?.021:id==='trail'?.014:.0116;
  };
}

function ground(world){
  const seed=random(91331),seg=204;
  const mesh=new T.PlaneGeometry(164,164,seg,seg).rotateX(-PI*.5);
  const pos=mesh.attributes.position, colors=[],col=new T.Color(),sand=new T.Color(0xf5cd86);
  const track=new T.Color(0xe1b368), clay=new T.Color(0xc0975a),green=new T.Color(0x599955);
  const moss=new T.Color(0xb5d858),stone=new T.Color(0x738c8d), orange=new T.Color(0xdda138);
  for(let k=0;k<pos.count;k++){
    const x=pos.getX(k), z=pos.getZ(k), y=land(x,z);
    const noise=sin(.31*x+.17*z)+cos(.42*z-.15*x)+.52*sin(1.1*z-.71*x);
    const warm=clamp((-x-16)/13,0,1)*clamp((-z+8)/19,0,1);
    const trail=pathDistance(x,z)+noise*.157;
    const high=clamp((y-6.3)*.59,0,1);
    col.copy(green).lerp(moss,clamp(.37+noise*.18+seed()*.16,.02,1))
      .lerp(orange,warm*(.61+.135*noise)).lerp(stone,high);
    col.lerp(sand,clamp((1.06-y)*1.93+.12*noise,0,1));
    col.lerp(clay, clamp((1.96-trail)*1.64,0,1)*clamp(y*2,0,1));
    col.lerp(track,clamp((1.63-trail)*1.96,0,1)*clamp(y*2,0,1));
    if(y<0)col.lerp(new T.Color(0x48a597),clamp(-y*3,0,1));
    col.multiplyScalar(.9+.19*seed());
    colors.push(col.r,col.g,col.b);
    pos.setY(k,y);
  }
  mesh.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  mesh.computeVertexNormals();
  const ground=new T.Mesh(mesh,new T.MeshLambertMaterial({vertexColors:true, flatShading:true}));
  ground.receiveShadow=true;world.add(ground);
  const water=new T.Mesh(new T.PlaneGeometry(340,340).rotateX(-PI/2),new T.MeshPhongMaterial({
    color:0x27b2ba,specular:0x99efff,transparent:true,opacity:.79, shininess:12,
  }));
  water.receiveShadow=true;world.add(water);
  const ripples=group(world);
  for(let j=0;j<930;j++){
    const z=(seed()-.5)*177, x=j<360?river(z)+(seed()-.5)*2*width(z):(seed()-.5)*189;
    if(land(x,z)>.13)continue;
    shape(ripples,'box',j%5?0x7ae5df:0xffffff,x,.031+seed()*.018,z,.14+seed()*1.38,.018,.02+seed()*.11,0,.17*seed());
  }
  batch(ripples,false);
  return t=>{ripples.position.x=.21*sin(t*.74);ripples.position.y=.016*sin(t*2);};
}

export function grove(g,type,pick=0) {
  const pine=type==='pine', gold=type==='maple', bell=type==='bell';
  if(type==='rock'){
    shape(g,'rock',0x647675,0,.364,0,.913,.686,.819,.2,pick,.18);
    shape(g,'rock',0x9daa67,0,.797,.054,.698,.305,.767,.087,pick,.181);
    shape(g,'rock',0x839988,-.566,.158,-.44,.5,.244,.481,.472,pick,.59);return;
  }
  const bark=pine?0x6c4030:gold?0x9e5834:0x664235;
  shape(g,'trunk',bark,0,1.49,0,.25,3.63,.24);
  for(let i=0;i<4;i++){
    const a=i*PI/2;
    rod(g,bark,[0,.725,0],[.527*sin(a),-.011,.527*cos(a)],.14,.06);
  }
  if(pine){
    const color=pick? [0x176353,0x1e836a,0x369860,0x73bc61]:[0x174e51,0x186954,0x26845d,0x53a852];
    for(let i=0;i<4;i++) {
      const r=1.79-i*.304;
      shape(g,'cone',color[i],.064*i,2.84+i*.905,0,r,2.641,r,0,.493*i,.051);
    }
    return;
  }
  const color=bell?[0x1fa4af,0x3bceb9,0xa9ffe7,0x9af9c4]:gold?
    (pick?[0xac3826,0xe75c23,0xf09126,0xffca3d]:[0xbd5125,0xf07d25,0xffb62a,0xffdc68]):
    [0x297953,0x51983e,0x82b842,0xbcdb52];
  for(let i=0;i<5;i++){
    const a=i*PI*.4, x=sin(a)*1.16,z=cos(a)*1.16, y=3.087+.52*sin(a*2);
    rod(g,bark,[0,1.534,0],[x,y,z],.153,.08);
    shape(g,'rock',color[i%2],x,y,z,1.38,1.245,1.45,.38,a,.24);
    shape(g,'rock',color[2],x+.27,y+.57,z,1.386,1.126,1.136,.38,a,.24);
    if(bell){
      rod(g,0xe6b738,[x*1.4,y,z*1.4],[x*1.4,y-1.65,z*1.4],.018);
      shape(g,'skirt',0xffce52,x*1.4,y-1.61,z*1.4,.197,.34,.197);
      shape(g,'gem',0xfff4a2,x*1.4,y-1.936,z*1.4,.089,.199,.089);
    }
  }
  shape(g,'rock',color[3],0,4.283,0,1.98,1.553,1.86,.081,.42,.243);
}
function trees(world) {
  const patches=new Map(), dim=new Map(), sample=new T.Group();
  for(const [i,p] of forest.entries()){
    const variant=p.kind==='rock'?0:i%2;
    const key=p.kind+variant;
    if(!patches.has(key))patches.set(key,[]);
    patches.get(key).push(p);
  }
  const placed=[];
  for(const [key,seeds] of patches) {
    const kind=seeds[0].kind;
    const ref=solid(sample,'grove-'+key,g=>grove(g,kind,Number(key.at(-1))));
    const group=new T.InstancedMesh(ref.geometry,ref.material,seeds.length);
    group.castShadow=group.receiveShadow=true;world.add(group);
    const mist=ref.material.clone();
    mist.transparent=true;mist.depthWrite=false;mist.opacity=.061;
    for(const [n,p] of seeds.entries()){
      const matrix=new T.Matrix4().makeRotationY(p.angle);
      matrix.scale(new T.Vector3(p.s,p.s,p.s));matrix.setPosition(p.x,land(p.x,p.z),p.z);
      group.setMatrixAt(n,matrix);
      if(kind!=='rock')placed.push({group,p,matrix,n,geometry:ref.geometry,mist});
    }
  }
  const hidden=new T.Matrix4().makeScale(0,0,0);
  return (g,eye)=>{
    for(const slot of placed){
      const {p,n,matrix,group}=slot;
      const fade=!g.menu&&Math.abs(p.x-eye.x)<28&&Math.abs(p.z-eye.z)<28&&obscures(g,eye,p);
      if(fade===dim.has(p))continue;
      if(fade){
        const ghost=new T.Mesh(slot.geometry,slot.mist);
        ghost.matrixAutoUpdate=false;ghost.matrix.copy(matrix);
        dim.set(p,ghost);world.add(ghost);group.setMatrixAt(n,hidden);
      }else{
        world.remove(dim.get(p));dim.delete(p);group.setMatrixAt(n,matrix);
      }
      group.instanceMatrix.needsUpdate=true;
    }
  };
}
function meadows(world){
  const seed=random(183582),verts=[],cols=[],col=new T.Color(),stones=group(world);
  const till=(x,y,z,dx,dz,w,h,c)=>{
    const side=seed()*PI, sx=w*cos(side),sz=w*sin(side);
    verts.push(x-sx,y,z-sz,x+sx,y,z+sz,x+dx,y+h,z+dz);
    col.setHex(c);
    const {r,g,b}=col;
    cols.push(r*.49,g*.49,b*.49,r*.54,g*.54,b*.54,r,g,b);
  };
  const flowers=[0xffebad,0xffcf25,0xe2bafe,0xff8754];
  for(let i=0;i<17500;i++){
    const x=seed()*146-73,z=seed()*146-73;
    const y=land(x,z);
    if(y<.34||coast(x,z)>68)continue;
    const d=pathDistance(x,z),warm=x<-15&&z<0;
    if(d<1.77){
      if(seed()<.08)shape(stones,'rock',seed()>.5?0xffdc93:0xbc924f,x,y,z,.152,.068,.094,0,seed()*3);
      continue;
    }
    if(y<.83||y>8)continue;
    const flower=sin(x*.75)*cos(.96*z)>.371&&seed()<.28;
    const size=(d<3?1.2:1)*(.094+seed()**1.7*.34);
    for(let k=0;k<5;k++){
      const rx=(seed()-.5)*.452,rz=(seed()-.5)*.393;
      till(x+rx,y-.045,z+rz,rx*.56+.114,rz*.49,size*.24,size*(1+seed()*.59),
        warm?(seed()>.4?0xffcc35:0xe87e14):seed()>.52?0xb5d73a:0x77c334);
    }
    if(flower) {
      const c=flowers[Math.floor(seed()*4)];
      for(let k=0;k<4;k++){
        const a=k*PI*.5;
        till(x+.131,y+size*1.04,z,sin(a)*.14,cos(a)*.14,.071,.087,c);
      }
      till(x+.131,y+size,z,0,0,.068,.115,0xffce2a);
    }
  }
  batch(stones,false);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(verts,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(cols,3));
  geometry.computeVertexNormals();
  const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  const clock={value:0};
  mat.onBeforeCompile=shader=>{
    shader.uniforms.wind=clock;
    shader.vertexShader='uniform float wind;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
       #include <begin_vertex>
       if(gl_VertexID%3==2)transformed.x+=.07*sin(wind*2.3+position.z+.59*position.x);`);
  };
  const field=new T.Mesh(geometry,mat);
  field.receiveShadow=true;
  world.add(field);
  return t=>{clock.value=t;};
}

export function bridges(world){
  const planks=span.map(z=>{
    const x=river(z), w=width(z)+3;
    const frame=group(world), joints=group(world);
    for(let j=-w;j<w;j+=.547){
      const a=x+j+.269;const y=height(a,z,true);
      shape(frame,'box',j%1>.42?0xb8693a:0xbd7b4a,a,y-.079,z,.522,.141,4.4,0,0,-.018*j);
      for(const side of [-1,1])shape(frame,'tube',0x623b26,a,y+.007,z+side*1.77,.034,.022,.034);
    }
    for(let i=0;i<=8;i++){
      const a=x-w+.43+(2*w-.86)*i/8;
      const y=height(a,z,true);
      for(const side of [-1,1]){
        const b=z+side*2.073;
        const root=i===0||i===8?joints:frame;
        shape(root,'tube',0x653322,a,y-.65,b,.135,2.89,.135);
        shape(root,'tube',0xffb62a,a,y+.693,b,.145,.12,.145);
        if(i>0){
          const p=a-(2*w-.86)/8;
          rod(frame,0x965326,[p,height(p,z,true)+.58,b],[a,y+.58,b],.059);
        }
      }
    }
    batch(frame);batch(joints);
    return frame;
  });
  return s=>{planks[0].visible=!!s.built.bridge;};
}

export function landscape(world){
  const daylight=sky(world),water=ground(world);
  const forestView=trees(world);
  const wind=meadows(world),bridge=bridges(world);
  return (g,camera,t,dt,home)=>{
    daylight(g,camera,dt,home);
    water(t);wind(t);bridge(g.s);forestView(g,camera.position);
  };
}
