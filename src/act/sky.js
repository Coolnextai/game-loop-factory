// The sky of the lighting layer (light.js). Clouds are drawn once, on the card, into two pictures when the layer starts,
// and every pixel of sky afterwards only looks a few things up, from the front to the back, and stops at the first that hides the rest:
//   ring   heaped clouds standing on the ridge, all the way round. Built from round puffs, each lit like a ball, small ones
//          sitting on larger ones. R how far inside the near clouds, G how lit, B how lit from the side, A inside the far ones
//   sheet  long streets of high cloud, seen in perspective. R how thick, G thin wisps
// "How far inside" and not "cloud or no cloud": an edge cut from a distance stays sharp however far it is enlarged.
// Every number that differs between drawings or hours is a colour from lighting.js or lkFlat. No drawing is named here.
import * as T from 'three';
import { air } from './light-surface.js';

const TURN = Math.PI * 2, HIGH = .62; // the ring reaches this high (sine of the angle)
// Where the towers stand, and how big. The sun comes up at 2.78 and goes down at .52 (heavens.js): it has open sky there.
const TOWERS = [[1.12, .28], [1.98, .36], [3.42, 1], [4.12, .3], [4.86, .85], [5.75, .45], [6.2, .2]];
const lcg = s => () => (s = s * 48271 % 2147483647) / 2147483647;

/** Round puffs: [turn, height, radius, how far in front, height in its own cloud]. near: towers with sky between them; else a low wall. */
export function puffs(near, seed = near ? 5 : 11) {
  const r = lcg(seed * 7919), out = [];
  const put = (a, y, R, z, up) => { if (y + R > -.02) out.push([a, y, R, z, up]); };
  // Small puffs grow on the upper side of larger ones, and stand a little behind them.
  const grow = (a, y, R, z, base, tall, deep) => {
    put(a, y, R, z, (y - base) / tall); if (!deep) return;
    const n = deep > 1 ? 7 : 5;
    for (let i = 0; i < n; i++) {
      const t = (-.12 + 1.24 * (i + .15 + .7 * r()) / n) * Math.PI, k = .34 + .24 * r();
      grow(a + Math.cos(t) * R * .86, y + Math.sin(t) * R * .8, R * k, z + .02 + .05 * r(), base, tall, deep - 1);
    }
  };
  if (near) {
    for (const [at, big] of TOWERS) {
      const wide = .2 + .3 * big, tall = .08 + .27 * big, base = -.05 + .02 * r();
      for (let i = 0; i < 11; i++) {
        const x = (i + .5) / 11 * 2 - 1 + (r() - .5) * .12, hill = Math.pow(Math.max(0, 1 - Math.abs(x) ** 1.7), .8), R = tall * (.2 + .2 * r()) * (.55 + .6 * hill);
        for (let k = 0, y = base; k < 4 && y < base + tall * hill; k++, y += R * (.8 + .4 * r())) grow(at + x * wide + (r() - .5) * R, y, R * (1 - .13 * k), .35 * (y - base) / tall + .1 * r(), base, tall, 2);
      }
    }
  } else for (let i = 0; i < 90; i++) {
    const a = i / 90 * TURN, high = .012 + .02 * (Math.sin(a * 3 + 1) + Math.sin(a * 7 + 2.4) * .6 + 1), R = .02 + .018 * r();
    for (let y = -.02; y < high; y += R * .9) grow(a + (r() - .5) * .05, y, R, .3 * y + .1 * r(), -.02, .13, 1);
  }
  return out;
}

const flat = 'varying vec2 u; void main(){ u=uv; gl_Position=vec4(position.xy,0.,1.); }';
/** Draws the two pictures. small: a phone's. */
export function drawSky(renderer, small = false) {
  const W = 4096, H = 512, S = small ? 512 : 1024, eye = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), own = [];
  const plain = { depthBuffer: false, magFilter: T.LinearFilter, minFilter: T.LinearFilter }, rt = (w, h, o) => { const t = new T.WebGLRenderTarget(w, h, { ...plain, ...o }); own.push(t); return t; };
  const mesh = (list, material) => {
    const geo = new T.InstancedBufferGeometry(), rows = []; // what stands across the seam is drawn on both sides of it
    for (const [a, ...p] of list) for (const k of [-1, 0, 1]) { const x = (a % TURN + TURN) % TURN + k * TURN; if (x > -.6 && x < TURN + .6) rows.push(x, ...p.slice(0, 2), p[2], p[3]); }
    geo.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); geo.setIndex([0, 1, 2, 0, 2, 3]);
    const all = new T.InstancedInterleavedBuffer(new Float32Array(rows), 5); geo.setAttribute('puff', new T.InterleavedBufferAttribute(all, 3, 0)); geo.setAttribute('stand', new T.InterleavedBufferAttribute(all, 2, 3)); geo.instanceCount = rows.length / 5;
    const m = new T.Mesh(geo, material); m.frustumCulled = false; own.push(geo, material); return m;
  };
  const vertexShader = `attribute vec3 puff; attribute vec2 stand; varying vec2 q; varying vec3 k; uniform float room;
    void main(){ float R=puff.z+room; q=position.xy*R; k=vec3(puff.z,stand); vec2 at=(puff.xy+q)/vec2(${TURN.toFixed(6)},${HIGH}); gl_Position=vec4(at*2.-1.,0.,1.); }`;
  const draw = (target, things, clear) => {
    const s = new T.Scene(); s.add(...things); const was = renderer.getClearColor(new T.Color()), alpha = renderer.getClearAlpha(); renderer.setClearColor(clear, 1);
    renderer.setRenderTarget(target); renderer.clear(); renderer.render(s, eye); renderer.setClearColor(was, alpha);
  };
  const before = renderer.getRenderTarget(), auto = renderer.autoClear; renderer.autoClear = false;
  const near = puffs(true), far = puffs(false);
  // How far inside, measured from the nearest rim of any puff.
  const reach = channel => new T.ShaderMaterial({ uniforms: { room: { value: .05 } }, vertexShader, depthTest: false, depthWrite: false, transparent: true, blending: T.CustomBlending, blendEquation: T.MaxEquation, blendSrc: T.OneFactor, blendDst: T.OneFactor,
    fragmentShader: `varying vec2 q; varying vec3 k; void main(){ float f=clamp(.5+(k.x-length(q))*10.,0.,1.); gl_FragColor=vec4(${channel ? '0.,f' : 'f,0.'},0.,1.); }` });
  const inside = rt(W, H); draw(inside, [mesh(near, reach(0)), mesh(far, reach(1))], 0);
  // Each puff as a ball, the nearer one in front.
  const ball = new T.ShaderMaterial({ uniforms: { room: { value: .004 } }, vertexShader, depthTest: true, depthWrite: true,
    fragmentShader: `varying vec2 q; varying vec3 k; void main(){ vec2 v=q/k.x; float r=length(v); if(r>1.+.004/k.x) discard; v/=max(1.,r); vec3 n=vec3(v,sqrt(max(0.,1.-dot(v,v))));
      gl_FragColor=vec4(clamp(.06+.52*max(0.,dot(n,vec3(0.,.86,.5)))+.42*clamp(k.z,0.,1.),0.,1.),n.x*.5+.5,0.,1.); gl_FragDepth=clamp(.5+k.y*.4-n.z*k.x*.5,0.,1.); }` });
  // A big ball turns so slowly from light to dark that 256 steps show along the edge of a tone.
  const deep = small ? {} : { type: T.HalfFloatType }, lit = rt(W, H, { depthBuffer: true, ...deep }); draw(lit, [mesh(near, ball)], new T.Color(.5, .5, .5));
  const keep = { magFilter: T.LinearFilter, minFilter: T.LinearMipmapLinearFilter, generateMipmaps: true, depthBuffer: false };
  // The ring is seen at one size over the whole screen (lkFine): no pixel ever stands between two of its copies.
  const ring = new T.WebGLRenderTarget(W, H, { ...keep, ...deep, minFilter: T.LinearMipmapNearestFilter, wrapS: T.RepeatWrapping }), sheet = new T.WebGLRenderTarget(S, S, { ...keep, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping });
  const page = (target, uniforms, fragmentShader) => { const geo = new T.PlaneGeometry(2, 2), m = new T.ShaderMaterial({ uniforms, vertexShader: flat, fragmentShader, depthTest: false, depthWrite: false }), q = new T.Mesh(geo, m); q.frustumCulled = false; own.push(geo, m); draw(target, [q], 0); };
  page(ring, { a: { value: inside.texture }, b: { value: lit.texture } }, `varying vec2 u; uniform sampler2D a,b; void main(){ vec2 f=texture2D(a,u).rg, l=vec2(0.); float w=0.;
    // Where one ball meets the next a hair of light is left over: brushed out here, once, so that the edges between tones stay clean.
    for(int y=-4;y<=4;y++) for(int x=-4;x<=4;x++){ float k=exp(-float(x*x+y*y)*.11); l+=texture2D(b,u+vec2(x,y)*1.5/vec2(${W}.,${H}.)).rg*k; w+=k; } gl_FragColor=vec4(f.x,l/w,f.y); }`);
  page(sheet, {}, `varying vec2 u;
    float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
    float n(vec2 p,float w,float s){ vec2 i=floor(p),f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.); // repeats every w cells
      return mix(mix(hash(mod(i,w)+s),hash(mod(i+vec2(1,0),w)+s),f.x),mix(hash(mod(i+vec2(0,1),w)+s),hash(mod(i+1.,w)+s),f.x),f.y); }
    float fbm(vec2 p,float w,float s){ float v=0.,a=.5; for(int i=0;i<6;i++){ v+=a*n(p*w,w,s); w*=2.; a*=.5; s+=17.; } return v/.984; }
    void main(){
      // Streets: longer one way than the other, and bent by a slower noise so that no two run alike.
      vec2 bend=vec2(fbm(u,3.,3.),fbm(u,3.,71.))-.5; vec2 p=u+bend*.3; float body=fbm(p,7.,29.), more=fbm(p+bend*.2,15.,53.);
      vec2 long_=vec2(u.x*2.+bend.x*.9,u.y+bend.y*.35); float wisp=0.,a=.5,w=6.; for(int i=0;i<5;i++){ wisp+=a*n(vec2(long_.x*w*.5,long_.y*w*3.),w*3.,91.+float(i)*13.); w*=2.; a*=.5; }
      gl_FragColor=vec4(clamp((body*.66+more*.34-.5)*2.+.5,0.,1.),wisp,0.,1.); }`);
  renderer.setRenderTarget(before); renderer.autoClear = auto; for (const o of own) o.dispose();
  return { ring, sheet, dispose() { ring.dispose(); sheet.dispose(); } };
}

/** lkFine: how small the ring is seen, as a level of its picture. lkOrb: where the sun or the moon is really seen; the light itself never comes from so low (light.js). */
export const RING = 4096 / TURN; // pixels of the ring in one radian
export const skyShader = `varying vec3 p; uniform vec4 lkHeaven; uniform vec3 lkOrbCol,lkCloud,lkShadeCol; uniform float lkDisc,lkFlat,lkBits,lkFine; uniform sampler2D lkRing,lkSheet; ${air}
  float n1(vec2 q){ return texture2D(lkNoise,q).r; }
  // Flat tones or a soft ramp, whichever the drawing paints with. An edge between tones is one pixel wide.
  float tone(float v){ float t=v*3., w=clamp(fwidth(t)*1.5,.02,.5), f=floor(t), s=f+smoothstep(1.-w,1.,t-f); return mix(v,clamp(s/2.,0.,1.),lkFlat); }
  float cut(float v,float at,float soft){ float w=max(fwidth(v),.002); return smoothstep(-w-soft*(1.-lkFlat),w+soft*(1.-lkFlat),v-at); }
  // The level is worked out once for the whole picture (light.js): asked for here, it would jump where the turn starts again.
  vec4 around(float a,float y){ return texture2DLodEXT(lkRing,vec2(a,y),lkFine); }
  // Everything behind the towers. Worked out only where they leave it open.
  vec3 behind(vec3 d,float y,float s,float off,float low,vec3 day,vec3 shade,vec3 mist,float toward,float turn){
    float over=lkHeaven.y; vec3 c=lkSkyAt(d);
    // The sun, or the moon with its dark plains. Low over the ridge it is larger.
    float size=.043+.03*low*(1.-lkNight), w=fwidth(off), disc=(1.-smoothstep(size-w,size+w,off))*lkDisc;
    c+=lkGlow*(.3*exp(-off*7.)+.2*exp(-off*2.2)*(1.-lkNight))*(1.-.8*over)*lkDisc;
    if(lkNight>.05){
      vec2 g=d.xz/max(.2,d.y+.3)*46.; float h=fract(sin(dot(floor(g),vec2(12.98,78.23)))*43758.5);
      if(h>.93) c+=vec3(.8,.9,1.)*smoothstep(.05+.12*fract(h*77.),.02,length(fract(g)-.5))*lkNight*(.65+.35*sin(lkTime*2.+h*90.))*smoothstep(.015,.2,d.y)*(1.-disc);
      // Two hanging curtains with a sharp lower hem, on the nights the calendar gives them.
      if(lkHeaven.x>0.){ vec2 r=normalize(d.xz);
        for(int i=0;i<2;i++){ float k=float(i), v=d.y-(.085+.095*k+.034*sin(r.x*4.1+r.y*2.3+lkTime*.06+k*2.1)+.017*sin(r.x*9.-r.y*7.+lkTime*.11+k));
          if(v<-.004||v>.46)continue; vec2 q=r*(1.1+.4*k)+vec2(lkTime*.003,-lkTime*.0025);
          float rays=.35+.55*n1(q)+.4*n1(q*3.1), sweep=.4+.6*smoothstep(.3,.7,n1(r*.11+vec2(lkTime*.0008+k*.27,.3)));
          c+=mix(vec3(.1,.85,.4),vec3(.42,.22,.9),smoothstep(.03,.24,v))*smoothstep(-.004,.016,v)*exp(-max(0.,v)*(8.5-2.5*k))*rays*sweep*lkHeaven.x*lkNight*(.85-.25*k)*(1.-.8*over); } }
    }
    if(disc>0.){ vec3 side=normalize(vec3(lkOrb.z,0.,-lkOrb.x)); vec2 face=vec2(dot(d,side),d.y-lkOrb.y)/size;
      c=mix(c,lkOrbCol*(1.-(lkNight>0.?lkNight*.2*smoothstep(.5,.62,n1(face*.09+.31)):0.)),disc*(1.-.7*over)); }
    // High streets of cloud. They part a little around the sun.
    if(d.y>.03){
      vec2 q=mat2(.83,.56,-.56,.83)*d.xz/(y+.13)*.055+lkTime*.0009; float up=smoothstep(.03,.16,d.y), gap=.2*smoothstep(size*9.,size,off)*lkDisc;
      vec2 sh=texture2D(lkSheet,q).rg; float a=sh.r-gap, at=mix(.685,.38,over), body=cut(a,at,.1);
      c=mix(c,mix(c,day,.62),smoothstep(.56,.86,sh.g)*(1.-body)*up*.55*(1.-over)*(1.-.7*lkNight));
      if(body>0.){ float inner=texture2D(lkSheet,q+lkOrb.xz*.012).r, bright=clamp(.9+(a-inner)*3.4-(a-at)*.75,0.,1.), thin=(1.-cut(a,at+.018,.02))*body;
        c=mix(c,mix(shade,day,tone(bright))+lkGlow*thin*toward*.8,body*up*mix(.96,.72,lkNight)); }
    }
    // The low wall far off, nearly the colour of the air.
    if(d.y>-.02&&d.y<.2){ float f=around(turn+.008*sin(lkTime*.004),d.y/${HIGH}).a, wall=cut(f,.5-.05*over,.03);
      c=mix(c,mix(mix(shade,day,.35+.65*(1.-smoothstep(.0,.13,f-.5))),mist,.52+.4*smoothstep(.1,.0,d.y)),wall); }
    return c;
  }
  void main(){
    vec3 d=normalize(p-cameraPosition), c=vec3(0.); float y=max(0.,d.y), s=max(0.,dot(d,lkOrb)), over=lkHeaven.y, off=distance(d,lkOrb), low=1.-smoothstep(.02,.2,lkOrb.y);
    float s5=s*s; s5*=s5*s; vec3 mist=mix(lkFog,lkHorizon,.75)+lkGlow*.35*s5; float near=0.;
    if(d.y>-.02){
      // Cloud colours: what the sun is on, and what it is not. Towards the sun both warm, and a rim lights up; across from a low sun they cool.
      float toward=s5*(1.-lkNight*.6)*lkDisc, turn=atan(d.z,d.x)/${TURN.toFixed(6)}; vec3 shade=lkShadeCol+lkGlow*toward*.3;
      vec3 day=mix(lkCloud,lkShadeCol*1.12,low*(1.-lkNight)*.5*smoothstep(.35,-.8,dot(normalize(d.xz),normalize(lkOrb.xz))))*(1.-.3*over)+lkGlow*toward*.45;
      if(d.y<.5){ vec4 t=around(turn+.014*sin(lkTime*.003),d.y/${HIGH}); near=cut(t.r,.5-.1*over,.03);
        if(near>0.){ float lit=clamp(t.g+(t.b-.5)*dot(vec2(-d.z,d.x),lkOrb.xz)*.7,0.,1.), rim=(1.-cut(t.r,.545,.02))*near;
          c=mix(mix(shade,day,tone(lit))+lkGlow*rim*toward*1.1,mist,.82*smoothstep(.17,.0,d.y)+.06); } }
      if(near<1.) c=mix(behind(d,y,s,off,low,day,shade,mist,toward,turn),c,near);
    }
    c=mix(mist,c,smoothstep(-.02,.05,d.y));
    // Broken up here so a compact colour buffer never shows a band.
    gl_FragColor=vec4(c*(1.+(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)*lkBits),1.); }`;
