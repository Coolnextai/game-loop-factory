import * as THREE from 'three'
import { V, unit, lightDir, noise, tau, scalar, put, shader, addMesh, addBlend } from './math.js'

// The same distant sky is used in the camera and in the specular reflection of the probe.
// All sky vectors live in inertial space. No panoramic plate is attached to the camera.
export const skyGLSL = `
uniform sampler2D jove;
uniform sampler2D stars;
uniform vec3 sun;
uniform vec3 jCenter;
uniform float clock;
uniform float eclipse;
const float INVTAU=.15915494309;
vec2 sphereUV(vec3 n) {
 return vec2(atan(n.z,n.x)*INVTAU+.5,asin(clamp(n.y,-1.,1.))*(2.*INVTAU)+.5);
}
mat2 rotate2(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
vec3 galaxy(vec3 rd) {
 vec3 v=rd;
 v.xy=rotate2(-.43)*v.xy;
 v.yz=rotate2(.013)*v.yz;
 vec3 tex=texture2D(stars,sphereUV(v)+vec2(.203,0.)).rgb;
 vec3 nebula=max(exp2(5.7*tex)-1.,0.)/34.;
 vec3 space=vec3(.00065,.0013,.0035)+nebula*vec3(.042,.082,.151);
 space+=.008*pow(max(0.,dot(rd,vec3(-.66,.12,-.74))),10.)*vec3(.15,.48,1.);
 return space;
}
vec3 jupiter(vec3 rd,vec3 space) {
 vec3 pc=jCenter;
 float fd=dot(rd,pc);
 if(fd<.0) return space;
 float radius=.432;
 vec3 delta=fd*rd-pc;
 float d=length(delta)/radius;
 vec3 rimdir=normalize(delta+vec3(.0000001));
 vec3 key=normalize(vec3(-.90,.35,-.54-eclipse*.91));
 float amount=max(0.,dot(key,rimdir));
 vec3 limb=mix(vec3(.07,.35,.87),vec3(1.4,.64,.26),amount*amount);
 vec3 outer=limb*(.025*exp(-abs(d-1.)*10.)+.19*exp(-abs(d-1.)*85.)+.44*exp(-abs(d-1.)*460.))*(.13+amount);
 if(d>1.018)return space+outer;
 float scalarZ=sqrt(max(0.,1.-d*d));
 vec3 n=normalize(delta/radius-scalarZ*rd);
 vec3 spin=n;
 spin.xy=rotate2(.29)*spin.xy;
 spin.yz=rotate2(.23)*spin.yz;
 vec2 co=sphereUV(spin)+vec2(.165+clock*.00021,0.);
 vec3 surface=texture2D(jove,co).rgb;
 vec3 coarse=texture2D(jove,co+vec2(.003,.0002),3.).rgb;
 surface=clamp(surface+(surface-coarse)*.5,.005,1.);
 surface=pow(surface,vec3(2.2));
 float mu=dot(n,key);
 float light=smoothstep(-.13,.19,mu)*pow(max(0.,mu+.115),.58);
 vec3 lit=surface*vec3(.78,.59,.445)*light;
 lit+=vec3(.0006,.00155,.0035)+vec3(.001,.005,.016)*surface;
 lit+=vec3(.018,.072,.19)*pow(d,6.)*(.11+light);
 lit+=limb*pow(max(0.,1.-scalarZ),5.)*(.09+light);
 return mix(lit,space,smoothstep(.9995,1.001,d))+outer;
}
float sunAngle(vec3 rd){return length(rd-normalize(vec3(-.014,.178,-1.)));}
vec3 sky(vec3 rd) {
 vec3 col=jupiter(rd,galaxy(rd));
 float angle=sunAngle(rd);
 float glow= .023/(1.+angle*angle*39.) + .079/(.002+angle*angle*230.);
 col+=vec3(1.,.67,.4)*glow;
 return col*(1.-.33*eclipse);
}
`
export async function makeSky(scene, root) {
  async function load(src) {
    const map = await new THREE.TextureLoader().loadAsync(src)
    map.wrapS = THREE.RepeatWrapping
    map.anisotropy = 4
    return map
  }
  const [jove, stars] = await Promise.all([
    load(root.querySelector('#gas').src),
    load(root.querySelector('#gal').src),
  ])
  const uniforms = {
    jove: scalar(jove),
    stars: scalar(stars),
    sun: scalar(lightDir),
    jCenter: scalar(unit(0.435, 0.055, -1)),
    clock: scalar(0),
    height: scalar(1),
    starScale: scalar(1),
    eclipse: scalar(0),
  }
  addMesh(
    scene,
    new THREE.PlaneGeometry(2, 2),
    shader(
      `
 varying vec3 dir;
 void main(){
   gl_Position=vec4(position.xy,1.,1.);
   dir=vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.) * mat3(viewMatrix);
 }`,
      skyGLSL +
        `
 varying vec3 dir;
 void main(){gl_FragColor=vec4(sky(normalize(dir)),1.);}
 `,
      uniforms,
      { depthWrite: false, depthTest: false },
    ),
    -20,
  )
  const rand = noise(23058),
    n = 24600,
    geo = new THREE.BufferGeometry()
  const dir = new Float32Array(n * 3),
    glint = new Float32Array(n * 3)
  const p = V()
  for (let i = 0; i < n; i++) {
    p.set(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1)
    if (p.lengthSq() > 1 || p.lengthSq() < 1e-5) {
      i--
      continue
    }
    p.normalize().toArray(dir, i * 3)
    glint[i * 3] = 0.07 + rand() * 0.3 + Math.pow(rand(), 18) * 1.8
    glint[i * 3 + 1] = rand()
    glint[i * 3 + 2] = rand() * tau
  }
  geo.setAttribute('position', new THREE.BufferAttribute(dir, 3))
  geo.setAttribute('params', new THREE.BufferAttribute(glint, 3))
  const star = new THREE.Points(
    geo,
    shader(
      `
 attribute vec3 params;
 varying vec3 c;
 uniform float height;
 uniform float clock;
 uniform vec3 jCenter;
 uniform float starScale;
 void main(){
   vec3 v=mat3(viewMatrix)*position;
   gl_Position=projectionMatrix*vec4(v*1600.,1.);
   float sz=params.x;
   float m=1.-smoothstep(.899,.902,dot(jCenter,position));
   c=sz*sz*mix(vec3(.39,.62,1.),vec3(1.,.84,.74),params.y)*m*starScale;
   gl_PointSize=max(1.,(1.4+1.35*sz)*height*.0012);
 }`,
      `
 varying vec3 c;
 void main(){
   vec2 p=2.*gl_PointCoord-1.;
   gl_FragColor=vec4(c*pow(max(0.,1.-dot(p,p)),3.),1.);
 }
 `,
      uniforms,
      { ...addBlend, depthTest: true },
    ),
  )
  put(scene, star, -10)
  return uniforms
}
