// Draws the running scene in a finish (finishes.js). It replaces how surfaces,
// light, air and the final picture are drawn. Rules, colliders, skeleton,
// sockets and camera are read, never written, and release() undoes everything.
//
// One linear HDR scene pass (MSAA), half-size contact shade, a short bloom
// chain, quarter-size light shafts, then one resolve that also grades.
import * as T from 'three';
import { adopt, air, ledger, noiseTexture, relight, unlit } from './finish-surface.js';
import { finishField } from './finish-field.js';

const LIGHTS = { lkSunCol: 'sun', lkSky: 'sky', lkBounce: 'bounce', lkZenith: 'zenith', lkHorizon: 'horizon', lkFog: 'fog', lkGlow: 'glow' };
// Sizes and counts only. The same shaders and the same numbers of the finish run on both.
export const TIERS = {
  phone: { size: 1180, msaa: 2, blades: [[9000, 7], [9000, 15]], cards: 130, leaf: .4, leafShade: false, fir: [4, 10], shadow: 1024, span: 20, ao: 6, rays: 12, mips: 4, map: 384, packed: true, shadeEvery: 2 },
  desk: { size: 1920, msaa: 4, blades: [[22000, 8], [34000, 26]], cards: 230, leaf: .32, leafShade: true, fir: [6, 14], shadow: 2048, span: 30, ao: 10, rays: 24, mips: 5, map: 512, packed: false, shadeEvery: 1 },
};
// A slow device gives up pixels first, then shafts, then contact shade and part of the grass.
const STEPS = [[1, 1, 1, 1], [.84, 1, 1, 1], [.72, 0, 1, .75], [.62, 0, 0, .5]];
const lerp = T.MathUtils.lerp, clamp = T.MathUtils.clamp, smooth = T.MathUtils.smoothstep;

/** Only a run of slow frames counts, one hitch does not, and it never climbs back by itself. */
export function pacer(last = STEPS.length - 1) {
  let slow = 0, warm = 0;
  return { step: 0, tick(dt) {
    if (dt <= 0 || dt > .25 || (warm += dt) < 6) return this.step;
    slow = clamp(slow + (dt > 1 / 42 ? dt : -dt * 2), 0, 3);
    if (slow > 2 && this.step < last) { this.step++; slow = 0; warm = 3; }
    return this.step;
  } };
}

const skyShader = `varying vec3 p; uniform vec4 lkHeaven; uniform float lkDisc; ${air}
  float n1(vec2 q){ return texture2D(lkNoise,q).r; }
  void main(){
    vec3 d=normalize(p-cameraPosition), c=lkSkyAt(d); float s=max(0.,dot(d,lkSun)), up=smoothstep(.015,.2,d.y);
    vec2 w=mat2(.83,.56,-.56,.83)*d.xz/max(.09,d.y+.12)*.1+.13+lkTime*.0011;
    float a=n1(w)*.62+n1(w*2.7+.3)*.27+n1(w*7.1)*.13, over=lkHeaven.y;
    float dens=smoothstep(.47-.2*over,.66-.12*over,a);
    vec2 t=w+lkSun.xz*.022; float bright=clamp(.62+(a-n1(t)*.62-n1(t*2.7+.3)*.27-.065)*3.2,0.,1.3)*(1.-.35*over);
    vec3 cl=mix(lkSky*.85+lkFog*.3,lkSunCol*.36+lkSky*.5,bright)+lkGlow*pow(s,6.)*.5;
    c=mix(c,cl,dens*up*mix(.92,.6,lkNight));
    float veil=1.-dens*.85, edge=mix(.9994,.9991,lkNight); c+=lkSunCol*smoothstep(edge,edge+.0003,s)*mix(4.5,2.2,lkNight)*veil*lkDisc;
    if(lkNight>.05){
      vec2 g=d.xz/max(.2,d.y+.3)*46.; float h=fract(sin(dot(floor(g),vec2(12.98,78.23)))*43758.5);
      c+=vec3(.8,.9,1.)*smoothstep(.13,.02,length(fract(g)-.5))*step(.95,h)*lkNight*(.6+.4*sin(lkTime*2.+h*90.))*up*(1.-dens);
      // Two hanging curtains with a sharp lower hem, on the nights the calendar gives them.
      if(lkHeaven.x>0.){ vec2 r=normalize(d.xz);
        for(int i=0;i<2;i++){ float k=float(i), y=d.y-(.085+.095*k+.034*sin(r.x*4.1+r.y*2.3+lkTime*.06+k*2.1)+.017*sin(r.x*9.-r.y*7.+lkTime*.11+k));
          if(y<-.004||y>.46)continue; vec2 q=r*(1.1+.4*k)+vec2(lkTime*.003,-lkTime*.0025);
          float rays=.35+.55*n1(q)+.4*n1(q*3.1), sweep=.4+.6*smoothstep(.3,.7,n1(r*.11+vec2(lkTime*.0008+k*.27,.3)));
          c+=mix(vec3(.1,.85,.4),vec3(.42,.22,.9),smoothstep(.03,.24,y))*smoothstep(-.004,.016,y)*exp(-max(0.,y)*(8.5-2.5*k))*rays*sweep*lkHeaven.x*lkNight*(.85-.25*k)*(1.-.8*over); } }
    }
    c=mix(mix(lkFog,lkHorizon,.75)+lkGlow*.5*pow(s,5.),c,smoothstep(-.02,.13,d.y));
    // Broken up here so a compact colour buffer never shows a band.
    gl_FragColor=vec4(c*(1.+(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)*.035),1.); }`;

const lens = {
  ao: tier => `vec3 pos(vec2 p){float z=lin(p);return vec3((p*2.-1.)*proj*z,z);}
    void main(){ vec3 c=pos(u); if(c.z>40.){gl_FragColor=vec4(1.);return;}
      vec3 dx=pos(u+vec2(px.x,0.))-c,dx2=c-pos(u-vec2(px.x,0.)),dy=pos(u+vec2(0.,px.y))-c,dy2=c-pos(u-vec2(0.,px.y));
      if(abs(dx2.z)<abs(dx.z))dx=dx2; if(abs(dy2.z)<abs(dy.z))dy=dy2; vec3 n=normalize(cross(dy,dx)); if(n.z>0.)n=-n;
      float h=hash()*6.283,o=0.; const float N=${tier.ao}.;
      for(float i=0.;i<N;i++){ float a=h+i*2.39996,r=(i+.5)/N; vec2 s=clamp(vec2(cos(a),sin(a))*r*.62/(c.z*proj),-.16,.16); vec3 v=pos(u+s)-c; float l=length(v);
        o+=max(0.,dot(v/max(l,.001),n)-.13-c.z*.003)*(1.-smoothstep(.35,1.2,l)); }
      gl_FragColor=vec4(vec3(clamp(1.-o*2.1/N,0.,1.)),1.); }`,
  first: () => `void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 o=vec2(i%2==0?-1.:1.,i<2?-1.:1.); vec3 s=min(texture2D(src,u+o*px).rgb,vec3(12.)); float l=max(s.r,max(s.g,s.b)); c+=s*smoothstep(.95,1.9,l)/(1.+l*.25); } gl_FragColor=vec4(c*.25,1.); }`,
  down: () => `void main(){ vec2 q=vec2(px.x,-px.y); gl_FragColor=vec4((texture2D(src,u).rgb*4.+texture2D(src,u+px).rgb+texture2D(src,u-px).rgb+texture2D(src,u+q).rgb+texture2D(src,u-q).rgb)/8.,1.); }`,
  up: () => `void main(){ vec3 c=(texture2D(src,u+vec2(px.x,0.)).rgb+texture2D(src,u-vec2(px.x,0.)).rgb+texture2D(src,u+vec2(0.,px.y)).rgb+texture2D(src,u-vec2(0.,px.y)).rgb)*.17+(texture2D(src,u+px*.7).rgb+texture2D(src,u-px*.7).rgb)*.16; gl_FragColor=vec4(c*.95+texture2D(add,u).rgb,1.); }`,
  ray: tier => `void main(){ vec2 d=at.xy-u; float h=hash(),w=1.,s=0.; vec3 c=vec3(0.); const float N=${tier.rays}.;
      for(float i=0.;i<N;i++){ vec2 p=u+d*(i+h)/N*.92; c+=min(texture2D(src,p).rgb,vec3(3.))*step(.99999,texture2D(dep,p).x)*w; s+=w; w*=.955; }
      gl_FragColor=vec4(c/s*exp(-length(d*vec2(proj.x/proj.y,1.))*1.5)*at.z,1.); }`,
  // AgX keeps bright colours from clipping to pure hues; the rest is the finish's own grade.
  end: () => `vec3 curve(vec3 v){ v=mat3(.842479062,.0423282422,.0423756945,.0784335999,.878468636,.0784336,.0792237451,.0791661459,.879142973)*v;
      v=(clamp(log2(max(v,1e-10)),-12.47393,4.026069)+12.47393)/16.5; vec3 x2=v*v,x4=x2*x2;
      return 15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232; }
    vec3 back(vec3 v){ return mat3(1.19687900512,-.0528968517574,-.0529716355144,-.0980208811401,1.15190312990,-.0980434501171,-.0990297440797,-.0989611768448,1.15107367264)*v; }
    void main(){ vec3 c=texture2D(src,u).rgb;
      vec3 near=(texture2D(src,u+vec2(raw.x,0.)).rgb+texture2D(src,u-vec2(raw.x,0.)).rgb+texture2D(src,u+vec2(0.,raw.y)).rgb+texture2D(src,u-vec2(0.,raw.y)).rgb)*.25;
      c=max(vec3(0.),c+clamp((c-near)*.28,-.12,.12));
      float z=lin(u),s=0.,w=0.; for(int i=0;i<4;i++){ vec2 p=u+(vec2(i%2,i/2)-.5)*px*2.; float q=1./(.02+abs(lin(p)-z)); s+=texture2D(ao,p).r*q; w+=q; }
      float a=mix(1.,s/w,k.x*(1.-smoothstep(16.,38.,z))); c*=mix(vec3(a),vec3(1.),(1.-a)*tint*.5);
      c+=texture2D(blm,u).rgb*k.y*.42;
      if(k.z>0.) c+=(texture2D(ray,u+px*vec2(2.,1.)).rgb+texture2D(ray,u+px*vec2(-1.,2.)).rgb+texture2D(ray,u-px*vec2(2.,1.)).rgb+texture2D(ray,u+px*vec2(1.,-2.)).rgb)*.2*k.z;
      c*=g.w*(1.-g.z*smoothstep(.25,1.05,length((u-.5)*vec2(1.12,1.25))*1.25));
      c=pow(max(vec3(0.),curve(c*1.32)),vec3(1.22)); float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,g.x*1.34);
      c=(c-.42)*g.y*1.06+.42; c+=k.w*mix(vec3(-.018,.002,.03),vec3(.026,.008,-.03),smoothstep(.12,.72,l));
      c=back(c); c=mix(c,c*c*(3.-2.*c),.16)+(hash()-.5)/255.;
      gl_FragColor=vec4(clamp(c,0.,1.),1.); gl_FragDepth=texture2D(dep,u).x; }`,
};

/**
 * worldText and health bars are drawn afterwards at native size, still hidden by what stands in front.
 * lamps: the shared list of nearest lanterns (x, y, z, reach). tier: 'phone' or 'desk'.
 */
export function finishPass(renderer, scene, finish, { level, sun, foes, worldText, low = false, lamps = [], tier = null }) {
  const phone = tier ? tier === 'phone' : low || !!globalThis.matchMedia?.('(pointer: coarse)').matches, size = TIERS[phone ? 'phone' : 'desk'];
  const { surface, lens: L } = finish, book = ledger(), pace = pacer(), colour = ([hex, k]) => new T.Color(hex).multiplyScalar(k);
  const hours = finish.hours.map(h => ({ ...h, ...Object.fromEntries(Object.values(LIGHTS).map(n => [n, colour(h[n])])) }));
  const v = x => ({ value: x }), vec = (...a) => v(new T['Vector' + a.length](...a));
  const U = { lkSun: vec(0, 1, 0), lkAir: vec(0, 0, 0, 1), lkFire: vec(0, 0, 0, 0), lkTime: v(0), lkNight: v(0), lkFar: v(0), lkShown: v(1.25), lkNoise: v(noiseTexture()), lkHeaven: vec(0, 0, 0, 0), lkDisc: v(1), lkDepth: v(null), lkCast: v(sun.shadow.matrix),
    lkFill: v(new T.Color()), lkSurf: vec(surface.grain, surface.gloss, surface.rim, surface.leaf), lkBand: vec(...surface.edge, surface.settle), lkTurf: vec(...finish.paint.turf),
    lkLamps: v(Array.from({ length: 4 }, () => new T.Vector4())) };
  Object.defineProperty(U, 'lite', { value: phone }); U.lkNoise.value.anisotropy = phone ? 2 : 4; // a switch for the shaders, not a uniform
  for (const n in LIGHTS) U[n] = v(new T.Color());
  for (const n of ['lkG0', 'lkG1', 'lkS0', 'lkS1', 'lkR0', 'lkR1']) U[n] = v(new T.Color());
  const place = edition => {
    const p = { ...finish.paint, ...finish.places?.[level.theme?.weather === 'snow' ? 'snow' : edition] };
    [['lkG', p.grass], ['lkS', p.soil], ['lkR', p.rock]].forEach(([n, two]) => two.forEach((c, i) => U[n + i].value.set(c)));
  };
  const field = finishField({ level, U, book, scene, tier: size });
  const sky = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, uniforms: U, fragmentShader: skyShader,
    vertexShader: 'varying vec3 p; void main(){vec4 w=modelMatrix*vec4(position,1.);p=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}' });

  // Actors, houses and districts stream in while playing, so look again often. One look costs a walk of the scene.
  let scan = 0, land = null;
  function dress(next) {
    if (next !== land) { land = next; scan = 0; place(land.edition); }
    if (scan-- > 0) return;
    scan = 7; field.dress(land);
    if (land.sky && land.sky.material !== sky) { const prior = land.sky.material, order = land.sky.renderOrder; land.sky.material = sky; land.sky.renderOrder = 3; book.add(land.sky, o => { if (o.material === sky) o.material = prior; o.renderOrder = order; }); }
    scene.traverse(o => {
      if (!o.material || o === land.sky) return;
      if (o.geometry?.attributes.trail && field.t) { field.paint(o); return; }
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (field.owns(m)) continue;
        if (m.isMeshLambertMaterial || m.isMeshToonMaterial) {
          relight(m, U, book); if (book.has(o)) continue;
          const cast = o.castShadow, take = o.receiveShadow; o.receiveShadow = true; if (!m.transparent) o.castShadow = true;
          book.add(o, x => { x.castShadow = cast; x.receiveShadow = take; });
        } else if (m.isShaderMaterial) adopt(m, U, book);
        else if (m.isMeshBasicMaterial || m.isPointsMaterial || m.isSpriteMaterial || m.isLineBasicMaterial) unlit(m, U, book);
      }
    });
  }

  const eye = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), board = new T.Scene(), quad = new T.Mesh(new T.PlaneGeometry(2, 2)); quad.frustumCulled = false; board.add(quad);
  // Phones move these buffers through little memory: 32 bits a pixel instead of 64.
  const hdr = size.packed && renderer.extensions.has('EXT_color_buffer_float') ? { format: T.RGBFormat, type: T.UnsignedInt101111Type } : { type: T.HalfFloatType };
  const depth = new T.DepthTexture(1, 1, T.UnsignedIntType), main = new T.WebGLRenderTarget(1, 1, { ...hdr, samples: size.msaa, depthTexture: depth });
  const rt = (o = hdr) => new T.WebGLRenderTarget(1, 1, { depthBuffer: false, ...o });
  const shade = rt({}), shaft = rt(), mips = Array.from({ length: size.mips }, () => rt()), ups = mips.slice(1).map(() => rt());
  const P = { src: v(null), add: v(null), dep: v(depth), px: vec(0, 0), nf: vec(0, 0), proj: vec(0, 0), raw: vec(0, 0), at: vec(0, 0, 0), ao: v(null), blm: v(null), ray: v(null), g: vec(L.sat, L.contrast, L.vignette, 1), k: vec(L.ao, L.bloom, L.rays, L.split), tint: v(new T.Color()) };
  const passes = Object.fromEntries(Object.entries(lens).map(([name, body]) => [name, new T.ShaderMaterial({ uniforms: P, depthTest: name === 'end', depthWrite: name === 'end', depthFunc: T.AlwaysDepth,
    vertexShader: 'varying vec2 u; void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `varying vec2 u; uniform sampler2D src,add,dep,ao,blm,ray; uniform vec2 px,nf,proj,raw; uniform vec3 at,tint; uniform vec4 g,k;
      float lin(vec2 p){ return nf.x*nf.y/(nf.y-texture2D(dep,p).x*(nf.y-nf.x)); }
      float hash(){ return fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); } ${body(size)}` })]));
  const blit = (m, target, source, w, h) => { P.src.value = source; if (w) P.px.value.set(1 / w, 1 / h); quad.material = m; renderer.setRenderTarget(target); renderer.render(board, eye); };

  const overlays = new T.Scene(); overlays.add(worldText); for (const f of foes) overlays.add(f.bar.mesh);
  const sample = { finish: finish.id, tier: phone ? 'phone' : 'desk' }, dir = new T.Vector3(), v3 = new T.Vector3(), ahead = new T.Vector3(), c3 = new T.Color();
  const shadow = sun.shadow, before = { size: shadow.mapSize.x, near: shadow.camera.near, far: shadow.camera.far, right: shadow.camera.right, bias: shadow.bias, normalBias: shadow.normalBias, radius: shadow.radius };
  const lit0 = { sun: sun.position.clone(), target: sun.target.position.clone(), fog: scene.fog && { color: scene.fog.color.clone(), near: scene.fog.near, far: scene.fog.far } }, air0 = scene.fog;
  function setShadow({ size: n, near, far, right: r, bias, normalBias, radius }, auto) {
    shadow.mapSize.set(n, n); shadow.map?.dispose(); shadow.map = null; Object.assign(shadow.camera, { left: -r, right: r, top: r, bottom: -r, near, far }); shadow.camera.updateProjectionMatrix();
    Object.assign(shadow, { bias, normalBias, radius, autoUpdate: auto, needsUpdate: true });
  }
  const texel = size.span * 2 / size.shadow;
  setShadow({ size: size.shadow, near: 1, far: 130, right: size.span, bias: -.0006, normalBias: texel * 2.6, radius: phone ? 1 : 1.6 }, false);

  // Neutral light between frames: bag, album and shop portraits share these materials but are drawn elsewhere.
  function studio() {
    U.lkSun.value.set(-.42, .62, .66).normalize(); U.lkSunCol.value.set(1.5, 1.42, 1.3); U.lkSky.value.set(.62, .68, .78); U.lkBounce.value.set(.5, .46, .4); U.lkFill.value.set(.25, .25, .25);
    U.lkAir.value.set(0, .1, 0, 0); U.lkFire.value.w = 0; for (const l of U.lkLamps.value) l.w = 0;
  }

  let hour = null, frame = 0, ready = false, waiting = false;
  function light(camera, feet, clock, fromAbove, watch) {
    const w = clamp(hour ?? watch, 0, 2), i = Math.min(1, Math.floor(w)), f = Math.min(1, w - i), A = hours[i], B = hours[i + 1], mix = n => lerp(A[n], B[n], f);
    for (const n in LIGHTS) U[n].value.copy(A[LIGHTS[n]]).lerp(c3.copy(B[LIGHTS[n]]), f);
    // The calendar moves the sun and moon; the finish only keeps them high enough to light the field.
    const sky3 = land.heaven, calendar = sky3?.heaven.value, live = calendar?.w && hour == null;
    if (live) { const s = sky3.sunAt.value, m = sky3.moonAt.value; dir.set(s.x, .17 + .9 * Math.max(0, s.y), s.z).normalize(); v3.set(m.x, .24 + .9 * Math.max(0, m.y), m.z).normalize(); dir.lerp(v3, smooth(w, 1.35, 1.65)); } else dir.fromArray(A.dir).lerp(v3.fromArray(B.dir), f);
    U.lkSun.value.copy(dir.normalize()); const change = i === 1 ? Math.sin(Math.PI * f) : 0; U.lkSunCol.value.multiplyScalar(1 - .75 * change); U.lkDisc.value = 1 - change;
    U.lkHeaven.value.set(0, 0, 0, 0); if (calendar) U.lkHeaven.value.copy(calendar); const { y: cloud, z: mist } = U.lkHeaven.value;
    U.lkSunCol.value.multiplyScalar(1 - .55 * cloud); U.lkSky.value.multiplyScalar(1 + .22 * cloud); U.lkGlow.value.multiplyScalar(1 - .8 * cloud); c3.setScalar(.5 * (U.lkZenith.value.g + U.lkSky.value.g)); U.lkZenith.value.lerp(c3, .6 * cloud); U.lkHorizon.value.lerp(c3, .5 * cloud);
    U.lkAir.value.set(mix('haze') * (1 + 1.5 * mist + .5 * cloud), mix('fall'), feet[1] - 1, 1); U.lkTime.value = clock; U.lkNight.value = Math.max(0, w - 1); U.lkFar.value = fromAbove ? Math.max(0, camera.position.y - feet[1] - 6) : 0;
    P.g.value.w = mix('lift'); U.lkShown.value = 1.3 / P.g.value.w; U.lkFill.value.copy(U.lkSky.value).lerp(U.lkSunCol.value, .25).multiplyScalar(surface.fill * (1 + .5 * Math.min(1, w) + 1.4 * U.lkNight.value)); P.tint.value.copy(U.lkSky.value);
    const { hearth, t } = field, dusk = Math.min(1, w); if (hearth && t) U.lkFire.value.set(hearth[0], t.heightAt(...hearth) + 1.5, hearth[1], (.16 + .5 * dusk + .5 * U.lkNight.value) * (.93 + .07 * Math.sin(clock * 9.3) * Math.sin(clock * 5.1)));
    // Four lanterns at most, each fading out before a fifth could take its place.
    const by = l => Math.hypot(l.x - feet[0], l.z - feet[2]), lit = dusk > .2 ? lamps.filter(l => l.w > 0 && !(hearth && Math.hypot(l.x - hearth[0], l.z - hearth[1]) < 2)).sort((a, b) => by(a) - by(b)) : [], edge = Math.min(26, lit[4] ? by(lit[4]) : 26);
    U.lkLamps.value.forEach((l, j) => { if (lit[j]) l.copy(lit[j]).setW(dusk * (1 - smooth(by(lit[j]), edge * .7, edge))); else l.w = 0; });
  }
  function aim(camera, feet) {
    camera.getWorldDirection(ahead); const r = size.span * .5;
    // Hold the map still on its own texel grid, seen from the sun, so edges do not crawl while walking.
    const x = v3.set(0, 1, 0).cross(dir).normalize().clone(), y = dir.clone().cross(x), at = new T.Vector3(feet[0] + ahead.x * r, feet[1], feet[2] + ahead.z * r), snap = a => a.multiplyScalar(Math.round(at.dot(a) / texel) * texel - at.dot(a));
    const sx = snap(x.clone()), sy = snap(y.clone()); at.add(sx).add(sy); sun.target.position.copy(at); sun.position.copy(dir).multiplyScalar(62).add(at); sun.castShadow = renderer.shadowMap.enabled = true;
    if (frame % size.shadeEvery === 0) shadow.needsUpdate = true;
    U.lkDepth.value = shadow.map?.depthTexture ?? null;
  }
  // Link programs in one batch before the first picture. The old one stays on screen meanwhile.
  function prepare(camera) {
    const parallel = renderer.extensions.has('KHR_parallel_shader_compile'), jobs = [], compile = (...a) => { if (parallel) jobs.push(renderer.compileAsync(...a)); else renderer.compile(...a); };
    renderer.setRenderTarget(main); try { compile(scene, camera); } finally { renderer.setRenderTarget(null); }
    const all = new T.Scene(); for (const m of Object.values(passes)) all.add(new T.Mesh(quad.geometry, m)); renderer.setRenderTarget(shade); compile(all, eye); renderer.setRenderTarget(null); compile(overlays, camera);
    ready = true; if (!parallel) return; waiting = true; const done = () => { waiting = false; }; Promise.all(jobs).then(done, done);
  }

  return {
    finish: finish.id, sample, get step() { return pace.step; },
    add(actor) { overlays.add(actor.bar.mesh); scan = 0; },
    /** Hold an hour (0 day, 1 dusk, 2 night) for pictures and checks; null follows the game. */
    hold(h) { hour = h; },
    draw({ camera, land: now, hero, feet, dt, clock, fromAbove, watch }) {
      frame++; dress(now); light(camera, feet, clock, fromAbove, watch);
      if (U.lkFeet) { U.lkFeet.value.fromArray(feet); camera.getWorldDirection(ahead); U.lkAhead.value.set(ahead.x, ahead.z); field.grass.visible = !fromAbove || camera.position.y - feet[1] < 26; }
      if (scene.fog) { scene.fog.color.copy(U.lkHorizon.value); scene.fog.near = 24 + U.lkFar.value; scene.fog.far = 150 + U.lkFar.value; }
      aim(camera, feet); if (!ready) prepare(camera); if (waiting) return studio();
      const [scale, shafts, contact, turf] = STEPS[pace.tick(dt)]; field.thin(turf);
      const el = renderer.domElement, s = Math.min(1, scale * size.size / Math.max(el.width, el.height)), W = Math.max(8, Math.round(el.width * s)), H = Math.max(8, Math.round(el.height * s)), hw = W >> 1, hh = H >> 1;
      main.setSize(W, H); shade.setSize(hw, hh); shaft.setSize(W >> 2, H >> 2); mips.forEach((m, j) => m.setSize(Math.max(1, hw >> j), Math.max(1, hh >> j))); ups.forEach((m, j) => m.setSize(mips[j].width, mips[j].height));
      P.nf.value.set(camera.near, camera.far); P.proj.value.set(1 / camera.projectionMatrix.elements[0], 1 / camera.projectionMatrix.elements[5]); P.raw.value.set(1 / W, 1 / H);
      const front = ahead.dot(dir); v3.copy(dir).multiplyScalar(400).add(camera.position).project(camera); P.at.value.set(v3.x * .5 + .5, v3.y * .5 + .5, smooth(front, .15, .6) * (1 - .7 * U.lkNight.value) * (1 - .8 * U.lkHeaven.value.y) * U.lkDisc.value);
      const auto = renderer.autoClear, reset = renderer.info.autoReset; renderer.info.autoReset = false; renderer.info.reset();
      try {
        renderer.setRenderTarget(main); renderer.render(scene, camera);
        const ao = L.ao && contact && !fromAbove, rays = shafts && L.rays && P.at.value.z > .02; P.k.value.set(ao ? L.ao : 0, L.bloom, rays ? L.rays : 0, L.split);
        if (ao) blit(passes.ao, shade, main.texture, W, H);
        blit(passes.first, mips[0], main.texture, W, H); for (let j = 1; j < mips.length; j++) blit(passes.down, mips[j], mips[j - 1].texture, mips[j - 1].width, mips[j - 1].height);
        let from = mips.at(-1); for (let j = ups.length - 1; j >= 0; j--) { P.add.value = mips[j].texture; blit(passes.up, ups[j], from.texture, from.width, from.height); from = ups[j]; } P.add.value = null;
        if (rays) blit(passes.ray, shaft, main.texture, W, H);
        P.ao.value = shade.texture; P.blm.value = ups[0].texture; P.ray.value = shaft.texture; blit(passes.end, null, main.texture, hw, hh); P.ao.value = P.blm.value = P.ray.value = P.src.value = null;
        renderer.autoClear = false; if (overlays.children.some(m => m.visible)) renderer.render(overlays, camera);
        Object.assign(sample, { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, width: W, height: H, step: pace.step, articulated: hero.root.visible });
      } finally { renderer.autoClear = auto; renderer.info.autoReset = reset; renderer.setRenderTarget(null); studio(); }
    },
    release() {
      scene.add(worldText); for (const f of foes) scene.add(f.bar.mesh);
      book.revert(); field.release(); setShadow(before, true);
      sun.position.copy(lit0.sun); sun.target.position.copy(lit0.target); if (air0) { air0.color.copy(lit0.fog.color); air0.near = lit0.fog.near; air0.far = lit0.fog.far; }
      for (const o of [sky, main, depth, shade, shaft, ...mips, ...ups, ...Object.values(passes), quad.geometry, U.lkNoise.value]) o.dispose();
    },
  };
}
