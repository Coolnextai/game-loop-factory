import * as T from 'three'
import { V, up, unit, put, scalar, shader, addBlend, clamp, smooth } from './math.js'

function shape() {
  const profile = [
    [-0.59, 0],
    [-0.578, 0.066],
    [-0.549, 0.133],
    [-0.492, 0.192],
    [-0.423, 0.227],
    [-0.329, 0.246],
    [-0.206, 0.235],
    [-0.067, 0.205],
    [0.078, 0.16],
    [0.256, 0.095],
    [0.432, 0.03],
    [0.548, 0.007],
    [0.59, 0],
  ]
  const curve = new T.SplineCurve(profile.map(([y, r]) => new T.Vector2(r, y)))
  const cross = curve.getPoints(76)
  const g = new T.LatheGeometry(cross, 96)
  // Close the seam on the lathed drop.
  g.computeVertexNormals()
  const n = g.getAttribute('normal')
  for (let j = 0; j < cross.length; j++) {
    const i = n.count - cross.length + j
    const v = V().fromBufferAttribute(n, i).add(V().fromBufferAttribute(n, j)).normalize()
    n.setXYZ(i, ...v)
    n.setXYZ(j, ...v)
  }
  return g
}
const probeVS = `
 varying vec3 eye;
 varying vec3 at;
 varying vec3 dir;
 varying vec3 model;
 void main(){
   vec4 w=modelMatrix*vec4(position,1.);
   at=w.xyz;
   eye=cameraPosition-at;
   dir=mat3(modelMatrix)*normal;
   model=position;
   gl_Position=projectionMatrix*viewMatrix*w;
 }`
const probeFS = `
uniform samplerCube surroundings;
uniform vec3 sun;
uniform vec3 jCenter;
varying vec3 eye;
varying vec3 at;
varying vec3 dir;
varying vec3 model;
void main(){
  vec3 n=normalize(dir);
  vec3 v=normalize(eye);
  vec3 R=reflect(-v,n);
  float f=pow(1.-max(0.,dot(v,n)),3.);
  vec3 mirror=textureCube(surroundings,R).rgb;
  vec3 polish=mix(vec3(.001,.004,.01),vec3(.085,.135,.183),smoothstep(-.075,.28,R.y));
  vec3 a=vec3(.41,.63,.98);
  float line=abs(R.y+.03+.18*R.x-.09*R.z);
  vec3 glimmer=vec3(.37,.52,.74)*exp(-line*16.)+vec3(.86,.95,1.)*exp(-line*190.);
  glimmer+=vec3(.6,.91,1.3)*pow(max(dot(R,normalize(vec3(.52,-.76,.24))),0.),100.);
  float gl=clamp(dot(R,sun),0.,1.);
  glimmer+=vec3(1.,.89,.8)*(pow(gl,15.)*.66+pow(gl,260.)*5.);
  vec3 c=mirror*2.15+polish*vec3(.54,.73,.94)+glimmer;
  c+=vec3(.21,.44,.77)*pow(max(0.,R.y),4.);
  c+=vec3(.26,.41,.62)*pow(max(0.,-R.y),5.);
  c+=vec3(.4,.61,.78)*exp(-abs(line-.068)*128.)*.28;
  c+=f*vec3(.58,.77,.93);
  c+=.071*pow(max(0.,dot(-n,sun)),2.)*a;
  gl_FragColor=vec4(c,1.);
}`
export class Probe {
  constructor(scene, sky, hdr) {
    this.scene = scene
    const tex = new T.WebGLCubeRenderTarget(256, {
      type: hdr ? T.HalfFloatType : T.UnsignedByteType,
      generateMipmaps: false,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
    })
    this.eye = new T.CubeCamera(0.075, 2250, tex)
    this.sky = sky
    this.mesh = put(
      scene,
      new T.Mesh(shape(), shader(probeVS, probeFS, { ...sky, surroundings: scalar(tex.texture) })),
      1,
    )
    this.lastCapture = -100
    this.prev = V(1000, 1000, 1000)
    this.dir = V()
  }
  set(center, axis, len) {
    this.mesh.position.copy(center)
    this.mesh.scale.setScalar(len)
    this.mesh.quaternion.setFromUnitVectors(up, this.dir.copy(axis).normalize())
    this.mesh.visible = len > 0.0001
  }
  capture(renderer, camera, t, level) {
    const m = this.mesh
    if (!m.visible) return
    const ratio = m.scale.x / Math.max(0.002, m.position.distanceTo(camera.position))
    if (
      t >= this.lastCapture &&
      this.lastCapture >= 0 &&
      ((ratio < 0.056 && t - this.lastCapture < 4) ||
        (t - this.lastCapture < (level === 0 ? 0.32 : ratio > 0.12 ? 0.111 : 0.154) &&
          this.prev.distanceTo(m.position) < 1))
    )
      return
    this.lastCapture = t
    this.prev.copy(m.position)
    const h = this.sky.height.value
    this.sky.height.value = 275
    m.visible = false
    this.eye.position.copy(m.position)
    renderer.autoClear = true
    this.eye.update(renderer, this.scene)
    renderer.autoClear = false
    m.visible = true
    this.sky.height.value = h
  }
}
