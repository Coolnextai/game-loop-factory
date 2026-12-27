// Light, air, water, lens and focus over whatever is being drawn (lighting.js).
// Every drawing paints the scene and then finishes it by hand (drawing.js:
// outlines, palette, cells). This layer sits between the two, so it changes the
// light and never the brush. Rules, colliders, skeleton, sockets and camera are
// read, never written, and release() undoes everything.
import * as T from 'three';
import { adopt, air, bare, ledger, noiseTexture, painted, relight, unlit } from './light-surface.js';
import { crowd } from './crowd.js';
import { keepShadows } from './shadows.js';
import { lightField } from './light-field.js';
import { AIR, handOf } from './lighting.js';
import { groundOf } from './ground-paint.js';
import { heldBy } from './load.js';

const LIGHTS = { lkSunCol: 'sun', lkSky: 'sky', lkBounce: 'bounce', lkZenith: 'zenith', lkHorizon: 'horizon', lkFog: 'fog', lkGlow: 'glow' };
// Sizes and counts only. The same shaders and numbers run on both.
export const TIERS = {
  phone: { msaa: 2, tufts: [5000, 13], shadow: 1024, span: 20, ao: 6, rays: 12, blur: 12, mips: 4, map: 384, dye: 768, packed: true, shadeEvery: 2 },
  desk: { msaa: 4, tufts: [16000, 22], shadow: 2048, span: 30, ao: 10, rays: 24, blur: 22, mips: 5, map: 512, dye: 1536, packed: false, shadeEvery: 1 },
};
// A slow card gives up what is missed least: shafts, half the looks at an edge and half the bits of a colour that nobody sees
// before the lens has closed, then grass and focus, then contact shade.
// Fine pixels go last: a soft picture is what a player sees first.
// [pixels, shafts, contact shade, grass, focus, looks at an edge]
const STEPS = [[1, 1, 1, 1, 1, 4], [1, 0, 1, 1, 1, 2], [.85, 0, 1, .75, 0, 2], [.72, 0, 0, .55, 0, 2], [.58, 0, 0, .4, 0, 2], [.45, 0, 0, .4, 0, 2]];
// About how much of the whole work each of them leaves the card.
const COST = [1, .85, .65, .45, .32, .22], FITS = 14; // ms of the card's time that still make sixty pictures a second
const TURNED = Math.cos(.15 * Math.PI / 180); // less than a texel for anything as high as a tree
const lerp = T.MathUtils.lerp, clamp = T.MathUtils.clamp, smooth = T.MathUtils.smoothstep;

/** Only a run of slow frames counts, one hitch does not, and only while a softer picture can help: when the game's own work
    or the system holds the picture up, it would be spoilt for nothing. Where the card's time is known the step that fits is
    taken at once. After a smooth stretch it tries one step back up; a step that proves too much waits four times as long
    before the next try, so the picture never swings to and fro. If the lowest step is no faster than the highest was, the
    picture was never what held it up: all of it comes back and is left alone for five minutes. */
export function pacer(last = STEPS.length - 1) {
  let slow = 0, warm = 0, smooth = 0, wait = 12, tried = Infinity, usual = 0, first = 0, rest = 0;
  return { step: 0, tick(dt, load) {
    if (dt <= 0 || dt > .25 || (warm += dt) < 6) return this.step;
    const who = heldBy(dt * 1000, load), late = dt > 1 / 42 && (who === 'card' || who === 'unknown'); tried += dt; rest -= dt;
    // What the card would need for a step, going by what it needs now.
    const fits = n => load?.gpu == null || load.gpu * COST[n] / COST[this.step] <= FITS;
    usual += (dt - usual) * (usual ? Math.min(1, dt * 1.5) : 1);
    slow = clamp(slow + (late ? dt : -dt * 2), 0, 3); smooth = late ? Math.max(0, smooth - dt * 8) : smooth + dt;
    if (slow > 2 && rest <= 0) {
      if (this.step < last) {
        if (!this.step) first = usual;
        let to = this.step + 1; while (to < last && !fits(to)) to++;
        this.step = to; if (tried < 20) wait *= 4; slow = smooth = 0; warm = 3; tried = Infinity;
      } else if (usual > first * .9) { this.step = 0; slow = smooth = 0; rest = 300; }
    } else if (smooth > wait && this.step > 0 && fits(this.step - 1)) { this.step--; slow = smooth = tried = 0; }
    return this.step;
  } };
}

// The clouds are soft shapes with a hard edge drawn round them. The shapes take ten looks into the noise for every pixel of
// sky, a quarter of the whole scene, and hardly change from one pixel to the next: they are worked out on a small picture
// (cloudShader), and the sky at full size only draws the edges. NEAR: the small one looks as closely as the full one would.
const NEAR = 4;
const cloudShader = `varying vec2 u; uniform mat4 back; uniform sampler2D lkNoise; uniform float lkTime; uniform vec3 lkSun;
  float r1(vec2 q,float b){ return texture2D(lkNoise,q,b-${Math.log2(NEAR).toFixed(1)}).r; } float g1(vec2 q){ return texture2D(lkNoise,q,-${Math.log2(NEAR).toFixed(1)}).g; }
  void main(){
    vec4 f=back*vec4(u*2.-1.,1.,1.); vec3 d=normalize(f.xyz/f.w); if(d.y<-.05){ gl_FragColor=vec4(0.); return; }
    vec2 w=mat2(.83,.56,-.56,.83)*d.xz/max(.09,d.y+.12)*.075+.13+lkTime*.0011, t=lkSun.xz*.02;
    float a=r1(w,2.5)*.68+g1(w*1.9+.2)*.22+g1(w*4.7)*.1;
    vec2 r=normalize(d.xz), q=vec2(r.x+r.y*.37,r.y-r.x*.21)*.3+lkTime*.0005; float v=max(0.,d.y)*.55;
    float heap=r1(q,2.5)*.6+g1(q*1.7+vec2(v,-v))*.26+g1(q*4.3+vec2(-v,v)*1.7)*.12;
    gl_FragColor=vec4(a,(r1(w,3.)-r1(w+t,3.))*3.,heap,(g1(q*1.7+vec2(v,-v))-g1(q*1.7+vec2(v,-v)+vec2(.01,-.012)))*1.4); }`;
const skyShader = `varying vec3 p; uniform vec4 lkHeaven; uniform float lkDisc,lkFlat; uniform sampler2D lkClouds; uniform vec2 lkView; ${air}
  float n1(vec2 q){ return texture2D(lkNoise,q).r; }
  void main(){
    vec3 d=normalize(p-cameraPosition), c=lkSkyAt(d); float s=max(0.,dot(d,lkSun)), up=smoothstep(.015,.2,d.y);
    vec4 soft=texture2D(lkClouds,gl_FragCoord.xy*lkView);
    // Detail only frays the edge of a cloud, it never punches holes in one.
    float over=lkHeaven.y, a=soft.r, at=.67-.25*over, dens=mix(smoothstep(at-.03,at+.16,a),smoothstep(at,at+.018,a),lkFlat);
    float bright=clamp(.95+soft.g-(a-at)*2.6,0.,1.);
    // A bank of heaped clouds standing on the ridge gives the distance a size.
    float y=max(0.,d.y), heap=soft.b, crest=(heap-.45+.12*over)*.62-y;
    float bank=mix(smoothstep(0.,.03,crest),smoothstep(.0,.005,crest),lkFlat)*(1.-lkNight*.4);
    float lit=clamp(1.02-crest*4.2+soft.a,0.,1.);
    bright=mix(bright,lit,bank); bright=mix(bright,smoothstep(.3,.42,bright)*.75+.2,lkFlat*.85)*(1.-.35*over);
    vec3 cl=mix(lkSky*1.15+lkFog*.42,lkSunCol*.72+lkSky*.4,bright)+lkGlow*pow(s,6.)*.6;
    c=mix(c,cl,dens*up*mix(.94,.6,lkNight)*(1.-bank)); dens=max(dens*up,bank);
    c=mix(c,mix(cl,mix(lkFog,lkHorizon,.7),.15+.6*smoothstep(.16,0.,y)),bank*.95);
    float veil=1.-min(1.,dens)*.85, edge=mix(.9994,.9991,lkNight); c+=lkSunCol*smoothstep(edge,edge+.0003,s)*mix(3.,1.6,lkNight)*veil*lkDisc;
    if(lkNight>.05){
      vec2 g=d.xz/max(.2,d.y+.3)*46.; float h=fract(sin(dot(floor(g),vec2(12.98,78.23)))*43758.5);
      c+=vec3(.8,.9,1.)*smoothstep(.13,.02,length(fract(g)-.5))*step(.95,h)*lkNight*(.6+.4*sin(lkTime*2.+h*90.))*up*(1.-min(1.,dens));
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
    // Half-size pixels sit on the seam between full ones. Read from a centre, or flat ground grows stripes.
    void main(){ vec2 q=u+px*.5; vec3 c=pos(q); if(c.z>40.){gl_FragColor=vec4(1.);return;}
      vec3 dx=pos(q+vec2(px.x,0.))-c,dx2=c-pos(q-vec2(px.x,0.)),dy=pos(q+vec2(0.,px.y))-c,dy2=c-pos(q-vec2(0.,px.y));
      if(abs(dx2.z)<abs(dx.z))dx=dx2; if(abs(dy2.z)<abs(dy.z))dy=dy2; vec3 n=normalize(cross(dy,dx)); if(n.z>0.)n=-n;
      float h=hash()*6.283,o=0.; const float N=${tier.ao}.;
      for(float i=0.;i<N;i++){ float a=h+i*2.39996,r=(i+.5)/N; vec2 s=clamp(vec2(cos(a),sin(a))*r*.62/(c.z*proj),-.16,.16); vec3 v=pos(q+s)-c; float l=length(v);
        o+=max(0.,dot(v/max(l,.001),n)-.13-c.z*.003)*(1.-smoothstep(.35,1.2,l)); }
      gl_FragColor=vec4(vec3(clamp(1.-o*2.1/N,0.,1.)),1.); }`,
  first: () => `void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 o=vec2(i%2==0?-1.:1.,i<2?-1.:1.); vec3 s=min(texture2D(src,u+o*px).rgb,vec3(5.)); float l=max(s.r,max(s.g,s.b)); c+=s*smoothstep(.82,1.5,l)/(1.+l*.25); } gl_FragColor=vec4(c*.25,1.); }`,
  down: () => `void main(){ vec2 q=vec2(px.x,-px.y); gl_FragColor=vec4((texture2D(src,u).rgb*4.+texture2D(src,u+px).rgb+texture2D(src,u-px).rgb+texture2D(src,u+q).rgb+texture2D(src,u-q).rgb)/8.,1.); }`,
  up: () => `void main(){ vec3 c=(texture2D(src,u+vec2(px.x,0.)).rgb+texture2D(src,u-vec2(px.x,0.)).rgb+texture2D(src,u+vec2(0.,px.y)).rgb+texture2D(src,u-vec2(0.,px.y)).rgb)*.17+(texture2D(src,u+px*.7).rgb+texture2D(src,u-px*.7).rgb)*.16; gl_FragColor=vec4(c*.95+texture2D(add,u).rgb,1.); }`,
  ray: tier => `void main(){ vec2 d=at.xy-u; float h=hash(),w=1.,s=0.; vec3 c=vec3(0.); const float N=${tier.rays}.;
      for(float i=0.;i<N;i++){ vec2 p=u+d*(i+h)/N*.92; c+=clamp(texture2D(src,p).rgb-.86,0.,1.)*2.*step(.99999,texture2D(dep,p).x)*w; s+=w; w*=.955; }
      gl_FragColor=vec4(c/s*exp(-length(d*vec2(proj.x/proj.y,1.))*1.5)*at.z,1.); }`,
  // Half-size picture with how far out of focus it is. f: sharp until, fully soft at, too close to the lens.
  soft: () => `void main(){ vec3 c=vec3(0.); float w=0.,k=0.; for(int i=0;i<4;i++){ vec2 p=u+(vec2(i%2,i/2)-.5)*px; float z=lin(p), b=out_(z), q=.05+b; c+=min(texture2D(src,p).rgb,vec3(4.))*q; k+=b; w+=q; } gl_FragColor=vec4(c/w,k*.25); }`,
  // A soft thing never takes colour from a sharp one: a sample counts only if its own blur reaches here.
  blur: tier => `void main(){ vec4 m=texture2D(src,u); if(m.a<.02){gl_FragColor=m;return;} float h=hash()*6.283,w=1.,k=m.a; vec3 c=m.rgb; const float N=${tier.blur}.;
      for(float i=0.;i<N;i++){ float a=h+i*2.39996,r=sqrt((i+.5)/N); vec4 s=texture2D(src,u+vec2(cos(a),sin(a))*r*m.a*wide); float q=smoothstep(r*m.a-.12,r*m.a+.05,s.a)*(1.+2.*smoothstep(.7,1.4,max(s.r,s.g))); c+=s.rgb*q; w+=q; }
      gl_FragColor=vec4(c/w,k); }`,
  // Colours below the shoulder leave as the drawing mixed them; only the brightest roll off. They leave as display colours:
  // the drawing reads each pixel five times over (drawing.js) and need not turn it back every time. The last line is
  // sRGBTransferOETF(c^2.2) in one power instead of two, within a tenth of the smallest step a screen can show.
  end: () => `void main(){ vec3 c=texture2D(src,u).rgb; float z=lin(u);
      if(k.x>0.&&z<38.){ float s=0.,w=0.; for(int i=0;i<4;i++){ vec2 p=u+(vec2(i%2,i/2)-.5)*px*2.; float q=1./(.02+abs(lin(p)-z)); s+=texture2D(ao,p).r*q; w+=q; }
        float a=mix(1.,s/w,k.x*(1.-smoothstep(16.,38.,z))); c*=mix(vec3(a),vec3(1.),(1.-a)*tint*1.2); }
      if(f.w>0.){ vec4 b=texture2D(ray2,u); c=mix(c,b.rgb,smoothstep(.04,.3,out_(z))); }
      c+=texture2D(blm,u).rgb*k.y*.42;
      if(k.z>0.) c+=(texture2D(ray,u+px*vec2(2.,1.)).rgb+texture2D(ray,u+px*vec2(-1.,2.)).rgb+texture2D(ray,u-px*vec2(2.,1.)).rgb+texture2D(ray,u+px*vec2(1.,-2.)).rgb)*.2*k.z;
      c*=g.w*(1.-g.z*smoothstep(.25,1.05,length((u-.5)*vec2(1.12,1.25))*1.25));
      c=max(vec3(0.),c); c=mix(c,.7+.3*(1.-exp(-(c-.7)/.3)),step(.7,c));
      c=pow(c,vec3(.4545)); float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,g.x); c=(c-.5)*g.y+.5;
      c+=k.w*mix(vec3(-.016,.002,.03),vec3(.024,.008,-.026),smoothstep(.15,.75,l))+(hash()-.5)*grain;
      c=clamp(c,0.,1.); gl_FragColor=vec4(mix(1.055*pow(c,vec3(.916667))-.055,c*c*(5.694+27.405*c),step(c,vec3(.0727))),1.); gl_FragDepth=texture2D(dep,u).x; }`,
};

/**
 * lamps: the shared list of nearest lanterns (x, y, z, reach). actors: whoever must stay sharp.
 * bodies: the roots of everyone made of many pieces (crowd.js). tier: 'phone' or 'desk'. hand: overrides for the drawing's own hand, for tuning and checks.
 */
export function lightPass(renderer, scene, { level, sun, low = false, lamps = [], actors = () => [], bodies = () => [], tier = null, hand: own = null }) {
  const phone = tier ? tier === 'phone' : low || !!globalThis.matchMedia?.('(pointer: coarse)').matches, size = TIERS[phone ? 'phone' : 'desk'];
  const book = ledger(renderer), pace = pacer(), v = x => ({ value: x }), vec = (...a) => v(new T['Vector' + a.length](...a));
  const U = { lkSun: vec(0, 1, 0), lkAir: vec(0, 0, 0, 1), lkFire: vec(0, 0, 0, 0), lkTime: v(0), lkNight: v(0), lkFar: v(0), lkShown: v(1), lkNoise: v(noiseTexture()), lkHeaven: vec(0, 0, 0, 0), lkDisc: v(1), lkFlat: v(0), lkClouds: v(null), lkView: vec(1, 1),
    lkDepth: v(null), lkCast: v(sun.shadow.matrix), lkShadeOn: v(0), lkHere: vec(.5, .5, .4, .49), lkCell: v(0), lkCrisp: v(0), lkFill: v(new T.Color()), lkSurf: vec(0, 0, 0, 0), lkBand: vec(0, 0, 0, 0), lkLamps: v(Array.from({ length: 4 }, () => new T.Vector4())) };
  U.lkNoise.value.anisotropy = phone ? 2 : 4;
  for (const n in LIGHTS) U[n] = v(new T.Color());
  const field = lightField({ level, U, book, scene, renderer, tier: size });
  const people = crowd(scene, { painted }); relight(people.skin, U, book);
  const sky = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, uniforms: U, fragmentShader: skyShader,
    vertexShader: 'varying vec3 p; void main(){vec4 w=modelMatrix*vec4(position,1.);p=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}' });

  // Who is drawing, and where. Both only choose numbers.
  let hand, hours, drawn, edition;
  function choose(id, where) {
    if (id === drawn && where === edition) return; drawn = id; edition = where;
    hand = handOf(id, own); const p = AIR.places[level.theme?.weather === 'snow' ? 'snow' : where] || {}, L = hand.lens;
    const mix = (h, n) => new T.Color(h[n][0]).multiplyScalar(h[n][1]).multiply(new T.Color(...(hand.tint[n] || [1, 1, 1]))).multiply(new T.Color(...(p.tint?.[n] || [1, 1, 1])));
    hours = AIR.hours.map(h => ({ ...h, ...Object.fromEntries(Object.values(LIGHTS).map(n => [n, mix(h, n)])) })); hours.least = Math.max(p.least || 0, level.phase === 'night' ? 2 : 0);
    U.lkCell.value = hand.cell; U.lkCrisp.value = hand.crisp; U.lkFlat.value = hand.cloud; U.lkSurf.value.set(hand.gloss, hand.rim, hand.leaf, hand.fill); U.lkBand.value.set(...hand.edge, 0);
    // Eight bits a colour from here on: the grain shares out the last one.
    P.g.value.set(L.sat, L.contrast, L.vignette, 1); P.grain.value = L.grain + (hand.cell ? 0 : 1 / 255); if (main) { main.depthTexture.dispose(); main.dispose(); main = null; }
  }

  // Actors, houses, shots and marks turn up while playing. Look before every picture: what is drawn even once in its
  // plain dress is compiled plain, and again lit a moment later, and each of the two stops the picture. One look walks
  // the scene, a tenth of a millisecond.
  let land = null;
  function dress(next) {
    land = next;
    if (land?.sky && land.sky.material !== sky) { const prior = land.sky.material, order = land.sky.renderOrder; land.sky.material = sky; land.sky.renderOrder = 3; book.add(land.sky, o => { if (o.material === sky) o.material = prior; o.renderOrder = order; }); }
    clothe(scene);
  }
  // Most of what stands in a scene was looked at long ago. One mark on the thing itself tells: this is the material it wore.
  const seen = Symbol('dressed'), rows = [];
  function clothe(root) {
    rows.length = 0; rows.push(root);
    while (rows.length) { const o = rows.pop(), all = o.children; for (let i = 0; i < all.length; i++) rows.push(all[i]); if (o.material && o[seen] !== o.material) put(o); }
  }
  function put(o) {
    if (o === land?.sky) return;
    const ground = !!o.geometry?.attributes.trail; if (!Array.isArray(o.material) && !ground) o[seen] = o.material;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (field.owns(m)) continue;
      if (m.isMeshLambertMaterial || m.isMeshToonMaterial || m.isMeshPhongMaterial || m.isMeshStandardMaterial) {
        relight(m, U, book); if (book.has(o)) continue;
        const cast = o.castShadow; if (!m.transparent) o.castShadow = true;
        book.add(o, x => { x.castShadow = cast; });
      } else if (m.isShaderMaterial) {
        if (o.geometry.attributes.trail && /ifdef LIT/.test(m.fragmentShader)) {
          field.dye(o, () => bare(m));
          // After everything that stands on it: covered ground is never shaded, and the sky comes last.
          if (!book.has(o)) { const order = o.renderOrder; o.renderOrder = 2; book.add(o, x => { x.renderOrder = order; }); }
        }
        adopt(m, U, book);
      } else if (m.isMeshBasicMaterial || m.isPointsMaterial || m.isSpriteMaterial || m.isLineBasicMaterial) unlit(m, U, book);
    }
  }

  const eye = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), board = new T.Scene(), quad = new T.Mesh(new T.PlaneGeometry(2, 2)); quad.frustumCulled = false; board.add(quad);
  // Phones move these buffers through little memory: 32 bits a pixel instead of 64. So does any card that falls behind.
  const wide64 = { type: T.HalfFloatType }, tight = renderer.extensions.has('EXT_color_buffer_float') ? { format: T.RGBFormat, type: T.UnsignedInt101111Type } : wide64, hdr = size.packed ? tight : wide64;
  const rt = (o = hdr) => new T.WebGLRenderTarget(1, 1, { depthBuffer: false, ...o }); let main;
  const shade = rt({}), shaft = rt(), focus = rt({ type: T.HalfFloatType }), blurred = rt({ type: T.HalfFloatType }), mips = Array.from({ length: size.mips }, () => rt()), ups = mips.slice(1).map(() => rt());
  const P = { src: v(null), add: v(null), dep: v(null), px: vec(0, 0), nf: vec(0, 0), proj: vec(0, 0), wide: vec(0, 0), at: vec(0, 0, 0), ao: v(null), blm: v(null), ray: v(null), ray2: v(null), f: vec(0, 0, 0, 0), g: vec(1, 1, 0, 1), k: vec(0, 0, 0, 0), tint: v(new T.Color()), grain: v(0) };
  const clouds = new T.WebGLRenderTarget(1, 1, { depthBuffer: false, type: T.HalfFloatType }); U.lkClouds.value = clouds.texture;
  const cloudy = new T.ShaderMaterial({ uniforms: { ...U, back: v(new T.Matrix4()) }, depthTest: false, depthWrite: false, fragmentShader: cloudShader, vertexShader: 'varying vec2 u; void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}' });
  const passes = Object.fromEntries(Object.entries(lens).map(([name, text]) => [name, new T.ShaderMaterial({ uniforms: P, depthTest: name === 'end', depthWrite: name === 'end', depthFunc: T.AlwaysDepth,
    vertexShader: 'varying vec2 u; void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `varying vec2 u; uniform sampler2D src,add,dep,ao,blm,ray,ray2; uniform vec2 px,nf,proj,wide; uniform vec3 at,tint; uniform vec4 g,k,f; uniform float grain;
      float lin(vec2 p){ return nf.x*nf.y/(nf.y-texture2D(dep,p).x*(nf.y-nf.x)); }
      float out_(float z){ return f.w*max(smoothstep(f.x,f.y,z)*(z>nf.y*.9?.35:1.),.75*smoothstep(f.z,f.z*.45,z)); }
      float hash(){ return fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); } ${text(size)}` })]));
  const blit = (m, target, source, w, h) => { P.src.value = source; if (w) P.px.value.set(1 / w, 1 / h); quad.material = m; renderer.setRenderTarget(target); renderer.render(board, eye); };
  { const all = new T.Scene(); for (const m of [cloudy, ...Object.values(passes)]) all.add(new T.Mesh(quad.geometry, m)); renderer.setRenderTarget(shade); renderer.compile(all, eye); renderer.setRenderTarget(null); }

  const sample = { tier: phone ? 'phone' : 'desk' }, dir = new T.Vector3(), v3 = new T.Vector3(), ahead = new T.Vector3(), c3 = new T.Color();
  const shadow = sun.shadow, before = { size: shadow.mapSize.x, near: shadow.camera.near, far: shadow.camera.far, right: shadow.camera.right, bias: shadow.bias, normalBias: shadow.normalBias, radius: shadow.radius };
  const lit0 = { on: renderer.shadowMap.enabled, cast: sun.castShadow, sun: sun.position.clone(), target: sun.target.position.clone() };
  function setShadow({ size: n, near, far, right: r, bias, normalBias, radius }, auto) {
    shadow.mapSize.set(n, n); shadow.map?.dispose(); shadow.map = null; Object.assign(shadow.camera, { left: -r, right: r, top: r, bottom: -r, near, far }); shadow.camera.updateProjectionMatrix();
    Object.assign(shadow, { bias, normalBias, radius, autoUpdate: auto, needsUpdate: true });
  }
  // The map reaches a little farther than the shade that is shown, so that it can stay where it is for a few steps.
  const spare = 2, wide = size.span + spare, texel = wide * 2 / size.shadow;
  setShadow({ size: size.shadow, near: 1, far: 130, right: wide, bias: -.0006, normalBias: texel * 2.6, radius: phone ? 1 : 1.6 }, false);
  const middle = new T.Vector3(), held = { at: new T.Vector3(), dir: new T.Vector3(), sun: new T.Vector3() };
  const shades = keepShadows(renderer, scene, sun, { after() {
    v3.copy(middle).applyMatrix4(shadow.matrix); U.lkHere.value.set(v3.x, v3.y, size.span * .8 / (wide * 2), size.span * .98 / (wide * 2));
    U.lkDepth.value = shadow.map?.depthTexture ?? null; U.lkShadeOn.value = U.lkDepth.value ? 1 : 0;
  } });

  // Neutral light between frames: bag, album and shop portraits share these materials but are drawn elsewhere.
  function rest() {
    U.lkSun.value.set(-.42, .62, .66).normalize(); U.lkSunCol.value.set(.66, .63, .58); U.lkSky.value.set(.36, .39, .44); U.lkBounce.value.set(.28, .26, .23); U.lkFill.value.set(.2, .2, .2);
    U.lkAir.value.set(0, .1, 0, 0); U.lkFire.value.w = 0; U.lkShadeOn.value = 0; U.lkShown.value = 1; for (const l of U.lkLamps.value) l.w = 0;
  }

  let hour = null, frame = 0, keep = 12, now = null;
  function light(camera, feet, clock, fromAbove, watch) {
    const w = clamp(Math.max(hour ?? watch, hours.least), 0, 2), i = Math.min(1, Math.floor(w)), f = Math.min(1, w - i), A = hours[i], B = hours[i + 1], mix = n => lerp(A[n], B[n], f);
    for (const n in LIGHTS) U[n].value.copy(A[LIGHTS[n]]).lerp(c3.copy(B[LIGHTS[n]]), f);
    // The calendar moves the sun and moon; this only keeps them high enough to light the field.
    const sky3 = land?.heaven, calendar = sky3?.heaven.value, live = calendar?.w && hour == null;
    if (live) { const s = sky3.sunAt.value, m = sky3.moonAt.value; dir.set(s.x, .17 + .9 * Math.max(0, s.y), s.z).normalize(); v3.set(m.x, .24 + .9 * Math.max(0, m.y), m.z).normalize(); dir.lerp(v3, smooth(w, 1.35, 1.65)); } else dir.fromArray(A.dir).lerp(v3.fromArray(B.dir), f);
    U.lkSun.value.copy(dir.normalize()); const change = i === 1 ? Math.sin(Math.PI * f) : 0; U.lkSunCol.value.multiplyScalar(1 - .75 * change); U.lkDisc.value = 1 - change;
    U.lkHeaven.value.set(0, 0, 0, 0); if (calendar) U.lkHeaven.value.copy(calendar); if (level.weather === 'storm') U.lkHeaven.value.y = .9; const { y: cloud, z: mist } = U.lkHeaven.value;
    U.lkSunCol.value.multiplyScalar(1 - .55 * cloud); U.lkSky.value.multiplyScalar(1 + .22 * cloud); U.lkGlow.value.multiplyScalar(1 - .8 * cloud); c3.setScalar(.5 * (U.lkZenith.value.g + U.lkSky.value.g)); U.lkZenith.value.lerp(c3, .6 * cloud); U.lkHorizon.value.lerp(c3, .5 * cloud);
    U.lkAir.value.set(mix('haze') * (1 + 1.5 * mist + .5 * cloud), mix('fall'), feet[1] - 1, 1); U.lkTime.value = clock; U.lkNight.value = Math.max(0, w - 1); U.lkFar.value = fromAbove ? Math.max(0, camera.position.y - feet[1] - 6) : 0;
    P.g.value.w = mix('lift'); U.lkShown.value = 1 / P.g.value.w; U.lkFill.value.copy(U.lkSky.value).lerp(U.lkSunCol.value, .25).multiplyScalar(hand.fill * (1 + .5 * Math.min(1, w) + 5 * U.lkNight.value)); P.tint.value.copy(U.lkSky.value);
    const { hearth, t } = field, dusk = Math.min(1, w); if (hearth && t) U.lkFire.value.set(hearth[0], t.heightAt(...hearth) + 1.5, hearth[1], (.16 + .5 * dusk + .5 * U.lkNight.value) * (.93 + .07 * Math.sin(clock * 9.3) * Math.sin(clock * 5.1)));
    // Four lanterns at most, each fading out before a fifth could take its place.
    const by = l => Math.hypot(l.x - feet[0], l.z - feet[2]), lit = dusk > .2 ? lamps.filter(l => l.w > 0 && !(hearth && Math.hypot(l.x - hearth[0], l.z - hearth[1]) < 2)).sort((a, b) => by(a) - by(b)) : [], edge = Math.min(26, lit[4] ? by(lit[4]) : 26);
    U.lkLamps.value.forEach((l, j) => { if (lit[j]) l.copy(lit[j]).setW(dusk * (1 - smooth(by(lit[j]), edge * .7, edge))); else l.w = 0; });
  }
  function aim(camera, feet) {
    camera.getWorldDirection(ahead); const r = size.span * .5; middle.set(feet[0] + ahead.x * r, feet[1], feet[2] + ahead.z * r);
    // Everything that stands still is on the map already. Draw it again only once the light has turned by more than its
    // edges can show, or the player has used up what the map has to spare. Until then no edge crawls either.
    const x = v3.set(0, 1, 0).cross(held.dir).normalize().clone(), y = held.dir.clone().cross(x), off = middle.clone().sub(held.at);
    if (held.dir.dot(dir) < TURNED || Math.max(Math.abs(off.dot(x)), Math.abs(off.dot(y))) > spare) {
      held.dir.copy(dir); x.set(0, 1, 0).cross(dir).normalize(); y.copy(dir).cross(x);
      // On its own texel grid, seen from the sun, so that a new map lies on the old one.
      const snap = a => a.multiplyScalar(Math.round(middle.dot(a) / texel) * texel - middle.dot(a)); held.at.copy(middle).add(snap(x)).add(snap(y));
      held.sun.copy(dir).multiplyScalar(62).add(held.at); shades.stale();
    }
    sun.target.position.copy(held.at); sun.position.copy(held.sun); sun.castShadow = renderer.shadowMap.enabled = true;
    if (frame % size.shadeEvery === 0) shadow.needsUpdate = true;
    U.lkDepth.value = shadow.map?.depthTexture ?? null; U.lkShadeOn.value = U.lkDepth.value ? 1 : 0;
  }
  // The soft shapes of the clouds, as this camera sees them. Looking down at the plan there is no sky to draw.
  const far4 = new T.Vector4();
  function heavens(camera, W, H) {
    if (land?.sky?.material !== sky) return;
    const back = cloudy.uniforms.back.value.copy(camera.matrixWorld).setPosition(0, 0, 0).multiply(camera.projectionMatrixInverse); let seen = false;
    for (const x of [-1, 1]) for (const y of [-1, 1]) { far4.set(x, y, 1, 1).applyMatrix4(back); seen ||= far4.y / far4.w > 0; }
    U.lkView.value.set(1 / W, 1 / H); if (!seen) return;
    clouds.setSize(Math.max(1, Math.ceil(W / NEAR)), Math.max(1, Math.ceil(H / NEAR))); blit(cloudy, clouds, null);
  }
  let combed;
  // Sharp from the hero to the farthest fighter that matters, soft beyond. Nothing in reach is ever blurred.
  function focusOn(camera, feet, dt, fromAbove) {
    const near = Math.max(1, camera.position.distanceTo(v3.set(feet[0], feet[1] + 1, feet[2]))); let far = near + 14;
    for (const p of actors()) { const d = Math.hypot(p.x - camera.position.x, p.y - camera.position.y, p.z - camera.position.z); if (d < near + 32) far = Math.max(far, d + 3); }
    keep += (far - keep) * (far > keep ? 1 : Math.min(1, dt * 1.5));
    P.f.value.set(keep, keep + 48, near * .22, fromAbove ? 0 : hand.lens.blur);
  }

  return {
    sample, people, shades, get step() { return pace.step; }, get hand() { return hand; },
    /** What the drawing's target should be: smooth pictures scale smoothly, cells stay cells. */
    get target() { return { filter: hand.cell ? T.NearestFilter : T.LinearFilter, encoded: true, scale: hand.cell ? 1 : STEPS[pace.step][0] }; },
    /** Dress what is not in the scene yet, so that its programs can be made ready beforehand (drawing.js). */
    clothe,
    /** Hold an hour (0 day, 1 dusk, 2 night) for pictures and checks; null follows the game. */
    hold(h) { hour = h; },
    /** Before the frame: choose the hand, dress what is new, set the light. */
    frame({ id, camera, land: next, feet, dt, clock, fromAbove, watch, load }) {
      frame++; now = { feet, fromAbove }; choose(id, next?.edition); dress(next); light(camera, feet, clock, fromAbove, watch); pace.tick(load?.gap ?? dt, load);
      if (U.lkFeet) { U.lkFeet.value.fromArray(feet); camera.getWorldDirection(ahead); U.lkAhead.value.set(ahead.x, ahead.z); }
      if (combed !== id) { combed = id; field.comb(groundOf(id).blade); }
      field.show(!fromAbove || camera.position.y - feet[1] < 26, STEPS[pace.step][3]);
      aim(camera, feet); focusOn(camera, feet, dt, fromAbove);
      return this;
    },
    /** In place of rendering the scene into the drawing's target. */
    paint(target, camera) {
      const [, shafts, contact, , soft, looks] = STEPS[pace.step], L = hand.lens, { width: W, height: H } = target, hw = Math.max(2, W >> 1), hh = Math.max(2, H >> 1);
      // Its own depth each time: a shared one keeps the old picture's size when the drawing changes.
      // At this density two samples a pixel are as smooth as four, for half the memory.
      const samples = hand.cell ? 0 : Math.min(size.msaa, looks, W * H > 2.4e6 ? 2 : 4), kind = looks < 4 ? tight : hdr;
      // three.js asks for either only once, when it makes the buffer.
      if (main && (main.samples !== samples || main.texture.type !== kind.type)) { main.depthTexture.dispose(); main.dispose(); main = null; }
      main ??= new T.WebGLRenderTarget(W, H, { ...kind, samples, depthTexture: new T.DepthTexture(W, H, T.UnsignedIntType) });
      main.setSize(W, H); P.dep.value = main.depthTexture; for (const m of [shade, focus, blurred]) m.setSize(hw, hh); shaft.setSize(Math.max(1, W >> 2), Math.max(1, H >> 2)); mips.forEach((m, j) => m.setSize(Math.max(1, hw >> j), Math.max(1, hh >> j))); ups.forEach((m, j) => m.setSize(mips[j].width, mips[j].height));
      P.nf.value.set(camera.near, camera.far); P.proj.value.set(1 / camera.projectionMatrix.elements[0], 1 / camera.projectionMatrix.elements[5]); P.wide.value.set(.0105 * H / W, .0105);
      const front = ahead.dot(dir); v3.copy(dir).multiplyScalar(400).add(camera.position).project(camera); P.at.value.set(v3.x * .5 + .5, v3.y * .5 + .5, smooth(front, .15, .6) * (1 - .7 * U.lkNight.value) * (1 - .8 * U.lkHeaven.value.y) * U.lkDisc.value);
      heavens(camera, W, H);
      // Everything has moved by now. Work out once where it all stands: the bodies need it before the scene is drawn.
      scene.updateMatrixWorld(); const auto = scene.matrixWorldAutoUpdate; scene.matrixWorldAutoUpdate = false;
      people.gather(bodies()); people.on();
      try { renderer.setRenderTarget(main); renderer.render(scene, camera); } finally { people.off(); scene.matrixWorldAutoUpdate = auto; }
      const src = main.texture;
      const dark = L.ao && contact && !now.fromAbove, rays = shafts && L.rays && P.at.value.z > .02; if (!soft) P.f.value.w = 0; P.k.value.set(dark ? L.ao : 0, L.bloom, rays ? L.rays : 0, L.split);
      if (dark) blit(passes.ao, shade, src, W, H);
      blit(passes.first, mips[0], src, W, H); for (let j = 1; j < mips.length; j++) blit(passes.down, mips[j], mips[j - 1].texture, mips[j - 1].width, mips[j - 1].height);
      let from = mips.at(-1); for (let j = ups.length - 1; j >= 0; j--) { P.add.value = mips[j].texture; blit(passes.up, ups[j], from.texture, from.width, from.height); from = ups[j]; } P.add.value = null;
      if (rays) blit(passes.ray, shaft, src, W, H);
      if (P.f.value.w > 0) { blit(passes.soft, focus, src, W, H); blit(passes.blur, blurred, focus.texture, hw, hh); }
      P.ao.value = shade.texture; P.blm.value = ups[0].texture; P.ray.value = shaft.texture; P.ray2.value = blurred.texture; blit(passes.end, target, src, hw, hh); P.ao.value = P.blm.value = P.ray.value = P.ray2.value = P.src.value = null;
      Object.assign(sample, { step: pace.step, keep });
    },
    rest,
    release() {
      people.release(); shades.release(); book.revert(); field.release(); setShadow(before, true); renderer.shadowMap.enabled = lit0.on; sun.castShadow = lit0.cast;
      sun.position.copy(lit0.sun); sun.target.position.copy(lit0.target);
      for (const o of [sky, cloudy, clouds, main, main?.depthTexture, shade, shaft, focus, blurred, ...mips, ...ups, ...Object.values(passes), quad.geometry, U.lkNoise.value]) o?.dispose();
    },
  };
}
