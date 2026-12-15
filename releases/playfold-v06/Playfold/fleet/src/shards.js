import * as T from 'three'
import { V, noise, put, shader, clamp } from './math.js'

const vertex = `
 attribute vec4 grain;
 varying vec3 local;
 varying vec3 surface;
 varying vec3 world;
 varying vec3 objectP;
 varying vec4 material;
 void main(){
    vec4 at=instanceMatrix*vec4(position,1.);
    surface=normalize(mat3(instanceMatrix)*normal);
    material=grain;
    local=position;
    objectP=normal;
    world=at.xyz;
    gl_Position=projectionMatrix*viewMatrix*at;
 }`
const fragment = `
 varying vec3 local;
 varying vec3 surface;
 varying vec3 world;
 varying vec3 objectP;
 varying vec4 material;
 uniform vec3 flashes[5];
 uniform float flashEnergy[5];
 uniform float clock;
 float chisel(vec3 x){
   x=fract(x*.1031);
   x+=dot(x,x.yzx+33.33);
   return fract((x.x+x.y)*x.z);
 }
 float blocks(vec3 p) {
    vec3 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    vec3 t=vec3(1.,0.,0.);
    return mix(mix(mix(chisel(i),chisel(i+t.xyy),f.x),mix(chisel(i+t.yxy),chisel(i+t.xxy),f.x),f.y),
        mix(mix(chisel(i+t.yyx),chisel(i+t.xyx),f.x),mix(chisel(i+t.yxx),chisel(i+1.),f.x),f.y),f.z);
 }
 void main(){
    vec3 v=normalize(cameraPosition-world);
    vec3 d=normalize(vec3(-.78,.56,.21));
    vec3 p=local*2.87+material.x;
    float rough=blocks(p*3.91);
    float charred=blocks(p*1.31);
    float crack=blocks(p*12.46+rough*.9);
    float wear=charred*.46+rough*.32+crack*.22;
    vec3 n=normalize(surface+.24*vec3(rough-.5,crack-.5,charred-.5));
    float fres=pow(1.-abs(dot(n,v)),3.);
    float day=clamp(dot(n,d),0.,1.);
    float gloss=max(0.,dot(n,normalize(d+v)));
    vec3 metal=vec3(.21,.225,.25);
    float grit=clamp(1.5*wear-.16,.08,1.);
    float hot=material.y;
    float panel=0.;
    if(material.z>.5){
      vec2 uv=abs(objectP.z)>.6?local.xy:abs(objectP.x)>.6?local.zy:local.xz;
      vec2 grid=fract(uv*vec2(5.,3.)+material.x);
      panel=smoothstep(.026,.047,min(grid.x,grid.y));
      metal=mix(metal,vec3(.57,.53,.47),panel*step(.3,charred));
      if(fract(uv.x*1.69)>.7)metal*=vec3(1.29,.47,.15);
      grit*=.47+.73*panel;
    }
    vec3 c=(metal*(day*vec3(1.42,1.1,.74)+vec3(.036,.072,.127)*(.58+.4*n.y))+pow(gloss,16.)*.18)*grit;
    c+=fres*vec3(.091,.164,.25)*(.5+.45*n.y);
    c+=vec3(.085,.24,.46)*max(0.,dot(n,vec3(.81,-.09,-.41)))*grit*.81;
    for(int k=0;k<5;k++) {
      vec3 delta=flashes[k]-world;
      float diffuse=max(.03,dot(n,normalize(delta)));
      c+=grit*vec3(1.,.32,.038)*diffuse*flashEnergy[k]/(1.+dot(delta,delta));
    }
    if(hot>.01) {
      float coal=abs(charred-.53+.33*(crack-.5));
      c+=vec3(2.15,.33,.018)*exp(-100.*coal)*hot*(.9+.34*sin(clock*6.+material.x+local.y));
      c+=vec3(.26,.036,.003)*pow(wear,2.)*hot;
    }
    c+=vec3(.65,.093,.012)*material.w*(fres*.67+.31);
    gl_FragColor=vec4(c,1.);
 }`
function cut(idx) {
  const g =
    idx === 3
      ? new T.BoxGeometry(1.75, 0.7, 1.47, 5, 2, 4)
      : new T.IcosahedronGeometry(1, idx === 0 ? 2 : idx === 1 ? 3 : 1)
  const pos = g.attributes.position
  const p = V()
  for (let j = 0; j < pos.count; j++) {
    p.fromBufferAttribute(pos, j)
    const { x, y, z } = p
    const amt =
      Math.sin(11.41 * x - 2.33 * y + idx) * Math.cos(13.57 * z + y) * 0.09 +
      0.059 * Math.cos(z * 9.48 + x * 3.7) +
      0.12 * Math.sin(3.41 * y - z * 3.1 + idx)
    if (idx === 3) {
      p.y += 0.34 * amt
      p.z += 0.19 * Math.abs(x)
      p.x *= 0.97 + 0.1 * amt
    } else {
      p.multiplyScalar(1 + amt)
      p.y *= idx === 1 ? 0.78 : 0.92
      p.z *= 0.91
      if (idx === 2) {
        p.y *= 0.9
        p.x *= 1.13
      }
    }
    pos.setXYZ(j, p.x, p.y, p.z)
  }
  g.computeVertexNormals()
  return g
}
export class Shards {
  constructor(u) {
    this.u = u
    this.batches = []
    this.mat = new T.Matrix4()
    this.scale = V()
    this.q = new T.Quaternion()
    this.euler = new T.Euler()
    const surface = shader(vertex, fragment, u.u)
    for (let k = 0; k < 4; k++) {
      const geo = cut(k)
      const data = new T.InstancedBufferAttribute(new Float32Array(4 * 380), 4)
      data.setUsage(T.DynamicDrawUsage)
      geo.setAttribute('grain', data)
      const m = put(u.scene, new T.InstancedMesh(geo, surface, 380))
      m.instanceMatrix.setUsage(T.DynamicDrawUsage)
      m.count = 0
      this.batches.push(m)
    }
    this.hide()
  }
  hide() {
    for (const m of this.batches) {
      m.visible = false
      m.count = 0
    }
  }
  put(idx, place, size, time, seed, heat = 0, danger = 0) {
    const m = this.batches[idx]
    if (m.count >= 380 || !this.u.lights.visible(place, size * 1.48)) return
    const q = this.q.setFromEuler(
      this.euler.set(time + seed, time * 0.61 - seed * 2.65, time * 0.8 + seed * 2.7),
    )
    this.mat.compose(place, q, this.scale.setScalar(size))
    m.setMatrixAt(m.count, this.mat)
    m.geometry.attributes.grain.setXYZW(m.count, seed, heat, idx === 3 ? 1 : 0, danger)
    m.count++
  }
  end() {
    for (const m of this.batches) {
      if (!m.count) continue
      m.visible = true
      for (const a of [m.instanceMatrix, m.geometry.attributes.grain]) {
        a.clearUpdateRanges()
        a.addUpdateRange(0, m.count * a.itemSize)
        a.needsUpdate = true
      }
    }
  }
}
