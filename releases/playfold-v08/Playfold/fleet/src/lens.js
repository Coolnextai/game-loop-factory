import * as T from 'three'
import { clamp, scalar, shader } from './math.js'

// Linear-light bloom. A budgeted mip pyramid avoids full-screen blur at native device resolution.
const vertex = `varying vec2 uv0;
void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}`
const base = `varying vec2 uv0;
uniform sampler2D a;
uniform sampler2D b;
uniform vec2 px;
uniform float power;
`
function stage(source, extra = {}) {
  return shader(
    vertex,
    base + source,
    { a: scalar(null), b: scalar(null), px: scalar(new T.Vector2()), power: scalar(1), ...extra },
    { depthWrite: false, depthTest: false },
  )
}
const filter = `
vec3 sample4(vec2 offset){
 vec3 c=texture2D(a,uv0+offset).rgb;
 c+=texture2D(a,uv0-offset).rgb;
 vec2 f=offset*vec2(1.,-1.);
 c+=texture2D(a,uv0+f).rgb;
 c+=texture2D(a,uv0-f).rgb;
 return c*.25;
}
void main(){
 vec3 c=sample4(px*.64);
 c=(c*4.+texture2D(a,uv0).rgb)*.2;
 if(power>.5){
   float level=max(c.r,max(c.g,c.b));
   c*=smoothstep(.16,1.1,level);
 }
 gl_FragColor=vec4(min(c,vec3(5.)),1.);
}
`
const fuse = `
void main(){
 vec2 o=px*.95;
 vec3 c=texture2D(a,uv0).rgb*4.;
 c+=texture2D(a,uv0+vec2(o.x,0.)).rgb*2.;
 c+=texture2D(a,uv0-vec2(o.x,0.)).rgb*2.;
 c+=texture2D(a,uv0+vec2(0.,o.y)).rgb*2.;
 c+=texture2D(a,uv0-vec2(0.,o.y)).rgb*2.;
 c+=texture2D(a,uv0+o).rgb;
 c+=texture2D(a,uv0-o).rgb;
 c+=texture2D(a,uv0+o*vec2(-1.,1.)).rgb;
 c+=texture2D(a,uv0-o*vec2(-1.,1.)).rgb;
 gl_FragColor=vec4(c*(.86/16.)+texture2D(b,uv0).rgb,1.);
}
`
const final = `
uniform float t;
uniform vec2 flare;
uniform float glare;
uniform float fringe;
uniform float menu;
uniform float flash;
uniform float low;
vec3 film(vec3 c) {
 c=clamp(c,vec3(.0),vec3(30.));
 return clamp((c*(2.51*c+.028))/(c*(2.43*c+.59)+.14),0.,1.);
}
void main(){
 vec2 p=uv0-.5;
 float l=dot(p,p);
 vec2 warp=fringe*p*l*px*3.2;
 vec2 st=uv0;
 vec3 c=texture2D(a,st).rgb;
 c.r=texture2D(a,st+warp).r;
 c.b=texture2D(a,st-warp).b;
 vec3 haze=texture2D(b,st).rgb;
 c+=power*haze;
 c*=1.14-.77*l;
 vec2 d=(st-flare)*vec2(px.y/px.x,1.);
 vec2 h=flare-.5;
 float streak=exp(-abs(d.y)*760.)*exp(-abs(d.x)*5.)*.45+exp(-abs(d.y)*154.)*exp(-abs(d.x)*8.)*.058;
 float ghost=exp(-length((p+.63*h)*vec2(1.65,1.))*45.);
 ghost+=max(0.,1.-abs(length((p+1.18*h)*vec2(1.65,1.))-.069)*84.)*.21;
 c+=glare*(vec3(1.,.79,.55)*streak+vec3(.02,.049,.078)*ghost);
 c+=flash*vec3(.72,.83,1.);
 c=film(c);
 c=pow(c,vec3(1./2.2));
 c+=vec3(.006,.01,.018)*(1.-c);
 c=mix(c,c*vec3(.52,.78,1.)+vec3(0.,.035,.09),low);
 float g=fract(52.982*fract(dot(gl_FragCoord.xy+mod(t,20.),vec2(.0671,.00584))));
 c+=(g-.5)*.018;
 gl_FragColor=vec4(c,1.);
}
`
export class Optics {
  constructor(canvas) {
    const r = (this.r = new T.WebGLRenderer({
      canvas,
      alpha: false,
      antialias: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    }))
    // Keep CPU-only renderers on a small buffer. Only the local performance hint is retained.
    const gl = r.getContext(),
      debug = gl.getExtension('WEBGL_debug_renderer_info')
    this.software =
      !!debug &&
      /swiftshader|llvmpipe|software rasterizer/i.test(gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) || '')
    r.autoClear = false
    r.info.autoReset = false
    this.hdr = r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float')
    this.scene = new T.Scene()
    this.ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    this.filter = stage(filter)
    this.fuse = stage(fuse)
    this.final = stage(final, {
      t: scalar(0),
      flare: scalar(new T.Vector2(-1, -1)),
      glare: scalar(0),
      fringe: scalar(1),
      menu: scalar(0),
      flash: scalar(0),
      low: scalar(0),
    })
    this.surface = new T.Mesh(new T.PlaneGeometry(2, 2), this.final)
    this.surface.frustumCulled = false
    this.scene.add(this.surface)
    this.targets = []
    this.frame = 0
  }
  destroy() {
    for (const target of this.targets) target.dispose()
    for (const m of [this.fuse, this.final, this.filter]) m.dispose()
    this.surface.geometry.dispose()
    this.r.dispose()
  }
  target(w, h, depth = false, samples = 0) {
    const b = new T.WebGLRenderTarget(Math.max(Math.floor(w), 1), Math.max(Math.floor(h), 1), {
      type: this.hdr ? T.HalfFloatType : T.UnsignedByteType,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
      generateMipmaps: false,
      depthBuffer: depth,
      stencilBuffer: false,
      samples,
    })
    this.targets.push(b)
    return b
  }
  resize(width, height, level = 2, scale = 1) {
    const maxPixels = this.software && level === 0 ? 344000 : [930000, 1850000, 3520000][level]
    const s =
      Math.min(devicePixelRatio, level === 0 ? 1 : 1.8, Math.sqrt(maxPixels / (width * height))) * scale
    const w = (this.width = Math.max(2, Math.round((width * s) / 2) * 2))
    const h = (this.height = Math.max(2, Math.round((height * s) / 2) * 2))
    if (this.buffer && this.buffer.width === w && this.buffer.height === h && this.level === level) return
    this.level = level
    this.r.setSize(w, h, false)
    for (const item of this.targets) item.dispose()
    this.targets.length = 0
    this.buffer = this.target(w, h, true, level === 2 ? Math.min(4, this.r.capabilities.maxSamples) : 0)
    const n = level === 0 ? 4 : 5
    this.down = Array.from({ length: n }, (_, i) => this.target(w / (2 << i), h / (2 << i)))
    this.up = this.down.slice(0, -1).map(x => this.target(x.width, x.height))
  }
  pass(material, a, b, out, power) {
    const u = material.uniforms
    u.a.value = a.texture
    u.b.value = b?.texture || null
    u.px.value.set(1 / a.width, 1 / a.height)
    u.power.value = power
    this.surface.material = material
    this.r.setRenderTarget(out)
    this.r.render(this.scene, this.ortho)
  }
  draw(scene, camera, t, opts) {
    const r = this.r
    r.info.reset()
    r.setRenderTarget(this.buffer)
    r.clear()
    r.render(scene, camera)
    let a = this.buffer
    for (const x of this.down) {
      this.pass(this.filter, a, null, x, a === this.buffer ? 1 : 0)
      a = x
    }
    for (let i = this.up.length - 1; i >= 0; i--) {
      this.pass(this.fuse, a, this.down[i], this.up[i], 0)
      a = this.up[i]
    }
    const u = this.final.uniforms
    u.t.value = t
    u.flash.value = opts.flash || 0
    u.low.value = opts.low || 0
    u.fringe.value = opts.reduced ? 0 : 1
    u.flare.value.copy(opts.flare)
    u.glare.value = opts.glare
    this.pass(this.final, this.buffer, a, null, this.hdr ? 0.183 : 0.34)
    this.frame++
  }
}
