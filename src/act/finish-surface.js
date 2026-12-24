// How surfaces, air and light answer in a finish (finish.js). Every number that
// makes one finish differ from another is a uniform filled from finishes.js.
// Materials are patched in place and every patch is written down, so leaving
// the finish gives each one back exactly as it was.
import * as T from 'three';

// What was changed and how to undo it. Weak on purpose: districts, houses and
// actors come and go, and this must never be the reason one stays in memory.
export function ledger() {
  const undo = new WeakMap(); let refs = [], next = 4096;
  return {
    has: o => undo.has(o),
    add(o, back) {
      undo.set(o, back); refs.push(new WeakRef(o));
      if (refs.length > next) { refs = refs.filter(r => r.deref()); next = Math.max(4096, refs.length * 2); }
    },
    get size() { return refs.length; },
    revert() {
      for (const r of refs) { const o = r.deref(), back = o && undo.get(o); if (back) { back(o); undo.delete(o); } }
      refs = [];
    },
  };
}

function random(seed) {
  return () => {
    seed = seed + 0x6D2B79F5 | 0; let v = Math.imul(seed ^ seed >>> 15, 1 | seed);
    v = v + Math.imul(v ^ v >>> 7, 61 | v) ^ v; return ((v ^ v >>> 14) >>> 0) / 4294967296;
  };
}

// Tiling noise carrying its own slope: R height, G cell edges, BA gradient.
// One fetch gives both colour variation and relief.
export function noiseTexture(n = 256) {
  const lattice = (p, seed) => {
    const r = random(seed), a = Float32Array.from({ length: p * p }, r);
    return (x, y) => {
      const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
      const at = (c, d) => a[(d % p) * p + c % p];
      return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
    };
  };
  const layers = [4, 8, 16, 32, 64].map((p, k) => [p, lattice(p, 91 + k * 7919), .5 ** k]);
  const r = random(17), cells = Array.from({ length: 100 }, (_, i) => [(i % 10 + r()) / 10, (Math.floor(i / 10) + r()) / 10]);
  const h = new Float32Array(n * n), data = new Uint8Array(n * n * 4), byte = v => Math.max(0, Math.min(255, v));
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let v = 0, w = 0;
    for (const [p, f, a] of layers) { v += f(i / n * p, j / n * p) * a; w += a; }
    h[j * n + i] = v / w;
    let a = 9, b = 9; const x = i / n, y = j / n, ci = Math.floor(x * 10), cj = Math.floor(y * 10);
    for (let q = -1; q <= 1; q++) for (let s = -1; s <= 1; s++) {
      const c = cells[((cj + q + 10) % 10) * 10 + (ci + s + 10) % 10];
      let dx = Math.abs(c[0] - x), dy = Math.abs(c[1] - y); dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy);
      const d = Math.hypot(dx, dy) * 10; if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    data[(j * n + i) * 4 + 1] = byte((b - a) * 330);
  }
  const H = (a, b) => h[((b + n) % n) * n + (a + n) % n];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = (j * n + i) * 4;
    data[o] = byte((H(i, j) - .5) * 484 + 127);
    data[o + 2] = byte((H(i + 1, j) - H(i - 1, j)) * 1400 + 127);
    data[o + 3] = byte((H(i, j + 1) - H(i, j - 1)) * 1400 + 127);
  }
  const t = new T.DataTexture(data, n, n);
  t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

// A spray of small leaves. Green carries both the cut-out and each leaf's own shade.
export function leafTexture(n = 256) {
  const c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'), r = random(5); g.fillStyle = '#000'; g.fillRect(0, 0, n, n); g.translate(n / 2, n / 2);
  for (let i = 0; i < 150; i++) {
    const v = 150 + 105 * r() | 0, l = n * (.052 + .032 * r()), w = l * .5;
    g.save(); g.rotate(r() * 6.283); g.translate(Math.sqrt(r()) * n * .41, 0); g.rotate((r() - .5) * 2.8);
    g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.moveTo(-l, 0);
    g.quadraticCurveTo(0, -w * 1.7, l, 0); g.quadraticCurveTo(0, w * 1.7, -l, 0); g.fill(); g.restore();
  }
  const t = new T.CanvasTexture(c); t.minFilter = T.LinearMipmapLinearFilter; t.anisotropy = 2; return t;
}

// Sky colour and height fog share one description, so a far ridge always
// dissolves into the sky that is really behind it.
export const air = `
  uniform vec3 lkSun,lkSunCol,lkSky,lkBounce,lkZenith,lkHorizon,lkFog,lkGlow;
  uniform vec4 lkAir; // density, height falloff, base height, clouds in play
  uniform float lkTime,lkNight,lkFar,lkShown;
  uniform sampler2D lkNoise;
  vec3 lkSkyAt(vec3 d){
    float y=max(0.,d.y), s=max(0.,dot(d,lkSun));
    return mix(lkHorizon,lkZenith,1.-exp(-y*3.4))+lkGlow*(.34*pow(s,9.)+.3*pow(s,64.));
  }
  vec3 lkHaze(vec3 c,vec3 p){
    vec3 v=p-cameraPosition; float l=length(v), d=max(0.,l-lkFar); vec3 n=v/max(.001,l);
    float base=exp(-max(0.,cameraPosition.y-lkAir.z)*lkAir.y), k=v.y*lkAir.y, q=abs(k)>.01?(1.-exp(-k))/k:1.;
    float f=min(.96,1.-exp(-d*lkAir.x*base*clamp(q,0.,6.)));
    vec3 a=mix(lkFog,lkHorizon,smoothstep(20.,130.,d)*.75)+lkGlow*.5*pow(max(0.,dot(n,lkSun)),5.);
    return mix(c,a,f);
  }`;

const light = `
  uniform vec4 lkFire, lkLamps[4];
  uniform vec3 lkFill;
  uniform vec4 lkSurf, lkBand; // grain gloss rim leaf; shade edge from, to, how drawn, settled paint
  vec4 lkTap(vec2 q,vec2 dx,vec2 dy){ return textureGrad(lkNoise,q,dx,dy); }
  // Relief from three planes. Gradients are taken outside, so it may sit in a branch.
  // A small device reads the one plane that faces the surface most, and none past the distance where it blurs away.
  float lkBump(vec3 p,vec3 dx,vec3 dy,inout vec3 n,float s,float k){
    #ifdef LK_LITE
      if(dot(dx,dx)+dot(dy,dy)>.012/(s*s)) return .5;
      p*=s; dx*=s; dy*=s; vec3 m=abs(n), h; vec4 t;
      if(m.y>=max(m.x,m.z)){ t=lkTap(p.xz,dx.xz,dy.xz); h=vec3(t.b-.5,0.,t.a-.5); }
      else if(m.x>m.z){ t=lkTap(p.zy,dx.zy,dy.zy); h=vec3(0.,t.a-.5,t.b-.5); }
      else { t=lkTap(p.xy,dx.xy,dy.xy); h=vec3(t.b-.5,t.a-.5,0.); }
      h-=n*dot(h,n); n=normalize(n-h*k); return t.r;
    #else
    vec3 w=pow(abs(n),vec3(4.)); w/=w.x+w.y+w.z; p*=s; dx*=s; dy*=s;
    vec4 x=lkTap(p.zy,dx.zy,dy.zy), y=lkTap(p.xz,dx.xz,dy.xz), z=lkTap(p.xy,dx.xy,dy.xy);
    vec3 g=vec3(0.,x.a-.5,x.b-.5)*w.x+vec3(y.b-.5,0.,y.a-.5)*w.y+vec3(z.b-.5,z.a-.5,0.)*w.z;
    g-=n*dot(g,n); n=normalize(n-g*k); return dot(vec3(x.r,y.r,z.r),w);
    #endif
  }
  // a albedo, rough 0..1, leaf how much light passes through, fill how much the lens lights it
  vec3 lkLight(vec3 a,vec3 n,vec3 p,float shadow,float rough,float leaf,float fill){
    vec3 v=normalize(cameraPosition-p); float nl=dot(n,lkSun), nv=max(0.,dot(n,v));
    float cloud=smoothstep(.34,.6,texture2D(lkNoise,p.xz*.0085+lkTime*.0021).r); shadow*=mix(1.,mix(.5,1.,cloud),lkAir.w);
    // At a grazing angle the shadow map only sees its own steps, and the light is nearly gone anyway.
    float lights=mix(max(0.,nl),smoothstep(lkBand.x,lkBand.y,nl),lkBand.z)*mix(1.,shadow,smoothstep(-.04,.2,nl));
    vec3 c=a*lkSunCol*lights+a*mix(lkBounce,lkSky,.5+.5*n.y);
    float through=pow(max(0.,dot(-v,lkSun)),3.)*.55+.2;
    c+=a*a*lkSunCol*leaf*lkSurf.w*through*mix(.35,1.,shadow)*1.5;
    float fr=pow(1.-nv,5.), g=mix(160.,7.,rough);
    c+=lkSunCol*lights*pow(max(0.,dot(n,normalize(v+lkSun))),g)*(g+8.)*.012*(lkSurf.y+.6*fr)*(1.-rough*.55);
    c+=lkSkyAt(reflect(-v,n))*(fr*.5+.03)*lkSurf.y*(1.-rough*.7);
    float rim=pow(1.-nv,3.)*smoothstep(-.35,.5,nl+.4*n.y);
    c+=(lkSunCol*.22*shadow+lkSky*.4)*rim*lkSurf.z*(a*.7+.3);
    // A soft reflector beside the lens keeps faces and gear readable against the light.
    c+=a*lkFill*fill*(nv*.8+.2);
    vec3 f=lkFire.xyz-p; float r=length(f);
    c+=a*vec3(1.,.44,.13)*lkFire.w*(max(0.,dot(n,f/r))*.75+.25)*6.5/(1.+.085*r*r)*smoothstep(30.,6.,r);
    for(int i=0;i<4;i++) if(lkLamps[i].w>0.){
      vec3 q=lkLamps[i].xyz-p; float e=length(q);
      c+=a*vec3(1.,.58,.24)*lkLamps[i].w*(max(0.,dot(n,q/e))*.7+.3)*2.6/(1.+.3*e*e)*smoothstep(10.,3.,e);
    }
    return c;
  }`;
export const soil = `
  uniform vec3 lkG0,lkG1,lkS0,lkS1,lkR0,lkR1;
  // Ground and blades read the same colour, so grass never ends in a line.
  vec3 lkGrass(vec2 x){
    float a=texture2D(lkNoise,x*.021).r, b=texture2D(lkNoise,x*.09+.3).r;
    return mix(lkG0,lkG1,smoothstep(.24,.82,a*.62+b*.42));
  }`;

// The kit's saturated paint, weathered a little; crowns take the meadow's green.
const solid = `
  { float hi=max(lkA.r,max(lkA.g,lkA.b)), lo=min(lkA.r,min(lkA.g,lkA.b));
    lkA=mix(vec3(dot(lkA,vec3(.26,.62,.12))),lkA,mix(1.,1.-lkBand.w,smoothstep(.45,1.,(hi-lo)/max(hi,.02))));
    float gn=lkI*smoothstep(.01,.08,lkA.g-lkA.r)*smoothstep(-.04,.02,lkA.g-lkA.b);
    if(gn>.01){ // crowns: leafy mottling, so the few faces between the cards read as foliage
      float m=lkTap(lkO.xz*1.3+lkO.y*vec2(.9,1.1),dFdx(lkO.xz)*1.3,dFdy(lkO.xz)*1.3).r; lkBump(lkO,dFdx(lkO),dFdy(lkO),lkN,1.7,3.2*gn);
      lkA=mix(lkA,mix(lkG0*.34,lkG1*.44,smoothstep(.05,.6,lkA.g))*(.45+1.1*smoothstep(.3,.72,m)),gn*.92); }
    lkL=smoothstep(.0,.12,lkA.g-max(lkA.r,lkA.b));
    float b=.5; vec3 ox=dFdx(lkO), oy=dFdy(lkO); if(gn<.5)b=lkBump(lkO,ox,oy,lkN,.62,lkSurf.x*1.5);
    float wear=texture2D(lkNoise,vec2(lkO.x+lkO.z*.7,lkO.y*1.3+lkO.z*.4)*.17).r;
    lkA*=mix(1.,.55+.9*mix(b,wear,.45),lkSurf.x*.85); lkR=mix(.72,.35+b*.6,lkSurf.x); lkK=1.-lkI*.7; }`;

/** Lambert and toon materials keep their colours, maps, fades and hit flash; only the light is new. */
export function relight(m, U, book, { kind = 'solid', body = solid, vertex = '', vpars = '', fpars = '' } = {}) {
  if (book.has(m)) return m;
  const own = k => Object.hasOwn(m, k) ? m[k] : undefined, was = { onBeforeCompile: own('onBeforeCompile'), customProgramCacheKey: own('customProgramCacheKey') };
  book.add(m, o => { for (const k in was) { if (was[k]) o[k] = was[k]; else delete o[k]; } o.needsUpdate = true; });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 lkP,lkO; varying float lkI;${vpars}`)
      .replace('#include <project_vertex>', `${vertex}
        #include <project_vertex>
        vec4 lkw=vec4(transformed,1.); lkI=0.;
        #ifdef USE_INSTANCING
          lkI=1.; lkw=instanceMatrix*lkw;
        #endif
        lkP=(modelMatrix*lkw).xyz;
        lkO=lkI>.5?lkP:transformed*length(modelMatrix[1].xyz); // texture travels with a moving body`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 lkP,lkO; varying float lkI;${U.lite ? '\n#define LK_LITE\n' : ''}${air}${light}${soil}${fpars}`)
      .replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>')
      .replace(/#include <lights_(toon|lambert)_fragment>/, '').replace(/#include <lights_fragment_(begin|maps|end)>/g, '')
      .replace('#include <opaque_fragment>', `
        vec3 lkN=normalize((vec4(normal,0.)*viewMatrix).xyz), lkA=diffuseColor.rgb;
        float lkR=.8, lkL=0., lkK=0.;
        ${body}
        outgoingLight=lkHaze(lkLight(lkA,lkN,lkP,getShadowMask(),lkR,lkL,lkK)+totalEmissiveRadiance,lkP);
        #include <opaque_fragment>`)
      .replace('#include <fog_fragment>', '');
  };
  const key = 'finish-' + kind + (U.lite ? '-lite' : '');
  m.customProgramCacheKey = () => key; m.needsUpdate = true;
  return m;
}

// Rings, strikes, flames and marks say something to the player. Send their
// colour through the inverse of the final curve so the picture shows it as authored.
const shown = `
  uniform float lkShown;
  vec3 lkShow(vec3 c){ return c*(lkShown+.55*c*c); }`;
export function unlit(m, U, book) {
  if (book.has(m)) return;
  const own = k => Object.hasOwn(m, k) ? m[k] : undefined, was = { onBeforeCompile: own('onBeforeCompile'), customProgramCacheKey: own('customProgramCacheKey') };
  book.add(m, o => { for (const k in was) { if (was[k]) o[k] = was[k]; else delete o[k]; } o.needsUpdate = true; });
  const before = m.onBeforeCompile, key = m.customProgramCacheKey(), glow = m.blending === T.AdditiveBlending;
  m.onBeforeCompile = function (s, r) {
    before.call(this, s, r); s.uniforms.lkShown = U.lkShown;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>' + shown)
      .replace('#include <opaque_fragment>', `outgoingLight=lkShow(outgoingLight)${glow ? '*.55' : ''};
        ${m.isPointsMaterial ? 'diffuseColor.a*=smoothstep(.5,.12,length(gl_PointCoord-.5));' : ''}
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => key + '|finish' + glow; m.needsUpdate = true;
}

// Painted shaders already in the scene (water, flowers, whitebox blocks) keep
// their drawing. Their finished colour becomes a surface in the new light and air.
export function adopt(m, U, book) {
  if (book.has(m) || !/gl_FragColor/.test(m.fragmentShader)) return;
  const far = /farTree/.test(m.vertexShader), water = /shoal/.test(m.fragmentShader), box = /fogNear/.test(m.fragmentShader);
  const at = /varying vec3 [^;]*\bp\b/.test(m.fragmentShader) ? 'p' : /varying vec3 [^;]*\bvPos\b/.test(m.fragmentShader) ? 'vPos' : far ? 'lkQ' : null;
  const was = { vertexShader: m.vertexShader, fragmentShader: m.fragmentShader, uniforms: m.uniforms };
  book.add(m, o => { Object.assign(o, was); o.needsUpdate = true; });
  // The hour used to be baked into these colours. Undo it, the light carries it now.
  m.uniforms = { ...U, ...was.uniforms };
  if (box) Object.assign(m.uniforms, { fogNear: { value: 1e5 }, fogFar: { value: 2e5 } });
  if (m.uniforms.watch) m.uniforms.watch = { value: 0 };
  if (m.uniforms.raisedView) m.uniforms.raisedView = { value: 1e5 }; // ... and its own haze
  if (far) {
    // Billboard firs become standing trees in finish-field.js.
    m.vertexShader = m.vertexShader.replace('varying vec2 vUv;', 'varying vec2 vUv; varying vec3 lkQ;')
      .replace('gl_Position=', 'if(farTree>.5)p=vec3(0.,-1e4,0.); lkQ=p; gl_Position=');
    m.fragmentShader = m.fragmentShader.replace('varying vec2 vUv;', 'varying vec2 vUv; varying vec3 lkQ;')
      .replaceAll('min(fog,1.)', '0.');
  }
  const src = m.fragmentShader, end = src.lastIndexOf('}');
  const pond = `vec3 e=normalize(cameraPosition-${at}); vec4 w1=texture2D(lkNoise,${at}.xz*.13+lkTime*.012),w2=texture2D(lkNoise,${at}.xz*.31-lkTime*.017);
    vec3 n=normalize(vec3((w1.b+w2.b-1.)*.5,1.,(w1.a+w2.a-1.)*.5)), r=reflect(-e,n); r.y=abs(r.y);
    float f=.04+.96*pow(1.-max(0.,dot(n,e)),5.);
    b=mix(b*(lkSunCol*.13+lkSky*.4),lkSkyAt(r),f*.8)+lkSunCol*min(1.,pow(max(0.,dot(r,lkSun)),240.)*2.4);`;
  // Plain blocks have a normal, so they can take the real sun and the shadows that fall on them.
  const block = box && /varying vec3 vNormal/.test(src), cast = `
    uniform highp sampler2DShadow lkDepth; uniform mat4 lkCast;
    float lkShade(vec3 p){ vec3 q=(lkCast*vec4(p,1.)).xyz; float e=max(abs(q.x-.5),abs(q.y-.5)); if(e>.49||q.z<0.||q.z>1.)return 1.;
      vec2 d=vec2(.0009,.0003); q.z-=.0006; return mix(.25*(texture(lkDepth,q+vec3(d,0.))+texture(lkDepth,q-vec3(d,0.))+texture(lkDepth,q+vec3(-d.y,d.x,0.))+texture(lkDepth,q+vec3(d.y,-d.x,0.))),1.,smoothstep(.4,.49,e)); }`;
  const wall = 'vec3 n=normalize(vNormal); if(!gl_FrontFacing)n=-n; float nl=dot(n,lkSun); b*=lkSunCol*.95*smoothstep(-.1,1.,nl)*mix(1.,lkShade(vPos+n*.09),smoothstep(-.04,.2,nl))+mix(lkBounce,lkSky,.5+.5*n.y);';
  m.fragmentShader = src.slice(0, end).replace('void main()', `${air}${block ? cast : ''}\nvoid main()`) + (at ? `
    { vec3 b=gl_FragColor.rgb; ${water ? pond : block ? wall : 'b*=lkSunCol*.19+lkSky*.5;'} gl_FragColor.rgb=lkHaze(b,${at}); }`
    : 'gl_FragColor.rgb*=lkSunCol*.22+lkSky*.6;') + '\n}';
  m.needsUpdate = true;
}
