// How surfaces, air and light answer in the lighting layer (light.js). Every
// number that differs between drawings is a uniform filled from lighting.js.
// Materials are patched in place and every patch is written down, so leaving
// the layer gives each one back exactly as it was.
import * as T from 'three';

// What was changed and how to undo it. Weak on purpose: districts, houses and
// actors come and go, and this must never be the reason one stays in memory.
export function ledger(renderer = null) {
  const undo = new WeakMap(); let refs = [], next = 4096;
  return {
    // The renderer keeps every program a material ever had, but only the uniforms of the last one it
    // compiled. Going back to an earlier program must bring its own uniforms along, or it reads old light.
    bind(m, extra = null) {
      const live = renderer?.properties?.get(m); if (!live?.uniforms) return;
      if (m.isShaderMaterial) live.uniforms = m.uniforms; else if (extra) Object.assign(live.uniforms, extra);
      live.uniformsList = null;
    },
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

// Tiling noise carrying its own slope: R height, G round billows, BA gradient.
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
    data[(j * n + i) * 4 + 1] = byte(Math.max(0, 1 - a * a * 1.15) * 255);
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

// Sky colour and height fog share one description, so a far ridge always
// dissolves into the sky that is really behind it.
export const air = `
  uniform vec3 lkSun,lkOrb,lkSunCol,lkSky,lkBounce,lkZenith,lkMid,lkHorizon,lkFog,lkGlow; // lkOrb: where the sun is seen, lower than its light comes from
  uniform vec4 lkAir; // density at the lens, height falloff, base height, clouds in play
  uniform float lkTime,lkNight,lkFar,lkShown;
  uniform sampler2D lkNoise;
  vec3 lkSkyAt(vec3 d){
    float y=max(0.,d.y), s=max(0.,dot(d,lkOrb)), s2=s*s, s4=s2*s2, s8=s4*s4, s16=s8*s8, s32=s16*s16;
    return mix(mix(lkHorizon,lkMid,smoothstep(0.,.24,y)),lkZenith,smoothstep(.1,.78,y))+lkGlow*(.13*s8*s+.1*s32*s32);
  }
  vec3 lkHaze(vec3 c,vec3 p){
    vec3 v=p-cameraPosition; float l=length(v), d=l-lkFar-10.; if(d<=0.) return c; vec3 n=v/l; // no air to see this close
    float k=v.y*lkAir.y, q=abs(k)>.01?(1.-exp(-k))/k:1.;
    float f=min(.96,1.-exp(-d*lkAir.x*clamp(q,0.,6.))), s=max(0.,dot(n,lkOrb)), s2=s*s;
    vec3 a=mix(lkFog,lkHorizon,smoothstep(15.,120.,d)*.7)+lkGlow*.7*s2*s2*s;
    return mix(c,a,f);
  }`;

// One shadow lookup for every surface. A drawing made of cells gets its shadows in the same cells.
const cast = `
  uniform highp sampler2DShadow lkDepth; uniform mat4 lkCast; uniform float lkCell,lkCrisp,lkShadeOn; uniform vec4 lkHere; // the middle of the shaded ground on the map, and where it fades
  vec3 lkCellAt(vec3 p){ return lkCell>0.?(floor(p*lkCell)+.5)/lkCell:p; }
  float lkShade(vec3 p,vec3 n,float still){
    if(lkShadeOn<.5) return 1.;
    if(lkCell>0.&&still>.5) p=lkCellAt(p+n*.004)+n*.5/lkCell;
    vec3 q=(lkCast*vec4(p+n*.12,1.)).xyz; float e=max(abs(q.x-lkHere.x),abs(q.y-lkHere.y)); if(e>lkHere.w||q.z<0.||q.z>1.) return 1.;
    vec2 d=vec2(.0009,.0003); q.z-=.0006;
    float s=.25*(texture(lkDepth,q+vec3(d,0.))+texture(lkDepth,q-vec3(d,0.))+texture(lkDepth,q+vec3(-d.y,d.x,0.))+texture(lkDepth,q+vec3(d.y,-d.x,0.)));
    // Only where an edge runs through: nine looks weighed as one wide soft square, or a slanting edge comes out like a saw.
    if(s>.01&&s<.99&&lkCell<=0.){
      vec2 z=vec2(textureSize(lkDepth,0)), t=q.xy*z+.5, b=floor(t), f=t-b, r=1./z; b=(b-.5)*r;
      vec3 wx=vec3(4.-3.*f.x,7.,1.+3.*f.x), wy=vec3(4.-3.*f.y,7.,1.+3.*f.y), ux=vec3((3.-2.*f.x)/wx.x-2.,(3.+f.x)/7.,f.x/wx.z+2.)*r.x, uy=vec3((3.-2.*f.y)/wy.x-2.,(3.+f.y)/7.,f.y/wy.z+2.)*r.y; s=0.;
      for(int i=0;i<3;i++) for(int j=0;j<3;j++) s+=wx[i]*wy[j]*texture(lkDepth,vec3(b+vec2(ux[i],uy[j]),q.z)); s/=144.;
    }
    return mix(mix(s,smoothstep(.36,.64,s),lkCrisp),1.,smoothstep(lkHere.z,lkHere.w,e));
  }`;

const light = `
  uniform vec4 lkFire, lkLamps[4];
  uniform vec3 lkFill;
  uniform vec4 lkSurf, lkBand; // gloss rim leaf fill; shade edge from, to, how drawn
  uniform sampler2D lkTilt,lkMap; uniform vec4 lkArea; uniform float lkOpenOn;
  float lkOpen=1.;
  // How much sky this spot sees (light-field.js skylight). It thins out with height above the ground.
  float lkOpenAt(vec3 p,float still){
    if(lkOpenOn<.5) return 1.;
    vec2 q=((still>.5?lkCellAt(p):p).xz-lkArea.xy)*lkArea.zw; if(q.x<0.||q.y<0.||q.x>1.||q.y>1.) return 1.;
    return mix(texture2D(lkTilt,q).a,1.,smoothstep(.2,2.6,p.y-texture2D(lkMap,q).r));
  }
  // a the drawing's own colour, leaf how much light passes through, fill how much the lens lights it
  vec3 lkLight(vec3 a,vec3 n,vec3 p,float leaf,float fill,float still){
    vec3 v=normalize(cameraPosition-p); float nl=dot(n,lkSun), nv=max(0.,dot(n,v)), shadow=lkShade(p,n,still);
    vec3 at=still>.5?lkCellAt(p):p;
    float cloud=texture2DLodEXT(lkNoise,at.xz*.0085+lkTime*.0021,0.).r; cloud=mix(smoothstep(.34,.6,cloud),smoothstep(.45,.49,cloud),lkCrisp);
    shadow*=mix(1.,mix(.42,1.,cloud),lkAir.w);
    // At a grazing angle the shadow map only sees its own steps, and the light is nearly gone anyway.
    float lights=mix(max(0.,nl),smoothstep(lkBand.x,lkBand.y,nl)*mix(.98,.78,lkCrisp),lkBand.z)*mix(1.,shadow,smoothstep(-.04,.2,nl));
    // Less sky means less of everything, and what is left leans to the colour of the shade.
    float open=smoothstep(.12,.92,lkOpen); open=mix(open,floor(open*3.+.5)/3.,lkCrisp*.6);
    vec3 c=a*lkSunCol*lights*mix(.62,1.,open)+a*mix(lkBounce,lkSky,.5+.5*n.y)*mix(vec3(.34,.40,.52),vec3(1.),open);
    if(leaf>0.){ float back=max(0.,dot(-v,lkSun)); c+=a*a*lkSunCol*leaf*lkSurf.z*(back*back*back*.55+.2)*mix(.35,1.,shadow)*1.5; }
    if(lkSurf.x>0.) c+=lkSunCol*lights*pow(max(0.,dot(n,normalize(v+lkSun))),24.)*lkSurf.x;
    if(fill>0.){ // the ground and the houses have none of this
      float turn=1.-nv, rim=turn*turn*turn*smoothstep(-.35,.5,nl+.4*n.y); rim=mix(rim,smoothstep(.2,.3,rim)*.7,lkCrisp);
      c+=(lkSunCol*.7*shadow+lkSky*.45)*rim*lkSurf.y*fill*(a*.8+.2);
      // A soft reflector beside the lens keeps faces and gear readable against the light.
      c+=a*lkFill*fill*(nv*.8+.2);
    }
    // A flame or a lantern reaches only so far. Beyond that, and by day, nothing is worked out for it.
    vec3 f=lkFire.xyz-at; float r=length(f);
    if(r<30.) c+=a*vec3(1.,.44,.13)*lkFire.w*(max(0.,dot(n,f/r))*.75+.25)*5.4/(1.+.085*r*r)*smoothstep(30.,6.,r);
    for(int i=0;i<4;i++) if(lkLamps[i].w>0.){
      vec3 q=lkLamps[i].xyz-at; float e=length(q);
      if(e<10.) c+=a*vec3(1.,.58,.24)*lkLamps[i].w*(max(0.,dot(n,q/e))*.7+.3)*2.3/(1.+.3*e*e)*smoothstep(10.,3.,e);
    }
    return c;
  }`;

/** Materials whose colour a drawing works out itself. No single colour stands for them (crowd.js). */
export const painted = new WeakSet();
const own = (m, k) => Object.hasOwn(m, k) ? m[k] : undefined;
function remember(m, book) {
  const was = { onBeforeCompile: own(m, 'onBeforeCompile'), customProgramCacheKey: own(m, 'customProgramCacheKey') }, once = m.forceSinglePass;
  if (was.onBeforeCompile && !m.userData.shadedOnly) painted.add(m); else painted.delete(m);
  book.add(m, o => { for (const k in was) { if (was[k]) o[k] = was[k]; else delete o[k]; } o.forceSinglePass = once; o.needsUpdate = true; });
}

/** Any lit material keeps its colour, maps, skinning and hit flash. Only its light is replaced. */
export function relight(m, U, book, { kind = 'solid', body = '', vertex = '', vpars = '', fpars = '' } = {}) {
  if (book.has(m)) return m;
  remember(m, book);
  const before = m.onBeforeCompile, key = m.customProgramCacheKey();
  m.onBeforeCompile = function (s, r) {
    before.call(this, s, r); // a drawing may already paint its own colour here
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 lkP; varying float lkI;${vpars}`)
      .replace('#include <project_vertex>', `${vertex}
        #include <project_vertex>
        vec4 lkw=vec4(transformed,1.); lkI=0.;
        #ifdef USE_INSTANCING
          lkI=1.; lkw=instanceMatrix*lkw;
        #endif
        lkP=(modelMatrix*lkw).xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 lkP; varying float lkI;${air}${cast}${light}${fpars}`)
      .replace(/#include <lights_(toon|lambert)_fragment>/, '').replace(/#include <lights_fragment_(begin|maps|end)>/g, '')
      .replace('#include <opaque_fragment>', `
        vec3 lkN=normalize((vec4(normal,0.)*viewMatrix).xyz), lkA=diffuseColor.rgb; lkOpen=lkOpenAt(lkP,lkI);
        float lkL=smoothstep(.0,.12,lkA.g-max(lkA.r,lkA.b)), lkK=1.-lkI*.7, lkS=lkI;
        ${body}
        outgoingLight=lkHaze(lkLight(lkA,lkN,lkP,lkL,lkK,lkS)+totalEmissiveRadiance,lkP);
        #include <opaque_fragment>`)
      .replace('#include <fog_fragment>', '');
  };
  m.customProgramCacheKey = () => key + '|light-' + kind; m.needsUpdate = true; book.bind(m, U);
  return m;
}

// Rings, strikes, flames and marks say something to the player. Send their
// colour through the inverse of the lens shoulder so the picture shows it as authored.
const shown = `
  uniform float lkShown;
  vec3 lkShow(vec3 c){ vec3 h=max(vec3(0.),c-.7); return (min(c,vec3(.7))-.3*log(max(vec3(.06),1.-h/.3)))*lkShown; }`;
export function unlit(m, U, book) {
  if (book.has(m)) return;
  remember(m, book);
  const before = m.onBeforeCompile, key = m.customProgramCacheKey(), glow = m.blending === T.AdditiveBlending;
  m.onBeforeCompile = function (s, r) {
    before.call(this, s, r); s.uniforms.lkShown = U.lkShown;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>' + shown)
      .replace('#include <opaque_fragment>', `outgoingLight=lkShow(outgoingLight)${glow ? '*.55' : ''};
        ${m.isPointsMaterial ? 'diffuseColor.a*=smoothstep(.5,.12,length(gl_PointCoord-.5));' : ''}
        #include <opaque_fragment>`);
  };
  // Two sides of a see-through mark in one go. Drawn back then front, three.js changes the material's program twice
  // for every one of them in every picture, and a flat mark or a shaft of one colour looks the same.
  if (m.transparent && m.side === T.DoubleSide && !m.depthWrite) m.forceSinglePass = true;
  m.customProgramCacheKey = () => key + '|light' + glow; m.needsUpdate = true; book.bind(m, { lkShown: U.lkShown });
}

// Shaders that paint their own surface (ground, water, flowers, whitebox blocks).
// Under LIT the ground hands over its brushwork without light; the others are
// read at noon. What comes out is a colour, and the layer lights it.
export function adopt(m, U, book) {
  if (book.has(m) || !/gl_FragColor/.test(m.fragmentShader)) return;
  const src = m.fragmentShader, has = name => new RegExp('varying vec3 [^;]*\\b' + name + '\\b').test(src);
  const far = /farTree/.test(m.vertexShader), water = /shoal/.test(src), box = /fogNear/.test(src);
  const at = has('p') ? 'p' : has('vPos') ? 'vPos' : far ? 'lkQ' : null, normal = has('vNormal') ? 'vNormal' : has('norm') ? 'norm' : null;
  const was = { vertexShader: m.vertexShader, fragmentShader: src, uniforms: m.uniforms, defines: m.defines };
  book.add(m, o => { Object.assign(o, was); o.needsUpdate = true; book.bind(o); });
  m.defines = { ...was.defines, LIT: 1 };
  // The hour and the haze used to be baked into these colours. Undo them, the layer carries both.
  m.uniforms = { ...U, ...was.uniforms };
  if (box) Object.assign(m.uniforms, { fogNear: { value: 1e5 }, fogFar: { value: 2e5 } });
  if (m.uniforms.watch) m.uniforms.watch = { value: 0 };
  if (m.uniforms.raisedView) m.uniforms.raisedView = { value: 1e5 };
  let paint = src;
  if (far) { // Cut-out plants and ridge firs: the layer needs to know where they stand.
    m.vertexShader = m.vertexShader.replace('varying vec2 vUv;', 'varying vec2 vUv; varying vec3 lkQ;').replace('gl_Position=', 'lkQ=p; gl_Position=');
    paint = paint.replace('varying vec2 vUv;', 'varying vec2 vUv; varying vec3 lkQ;').replaceAll('min(fog,1.)', '0.');
  }
  const pond = `vec3 at=lkCellAt(${at}), e=normalize(cameraPosition-at); vec4 w1=texture2D(lkNoise,at.xz*.13+lkTime*.012),w2=texture2D(lkNoise,at.xz*.31-lkTime*.017);
    vec3 n=normalize(vec3((w1.b+w2.b-1.)*.5,1.,(w1.a+w2.a-1.)*.5)), r=reflect(-e,n); r.y=abs(r.y); float s=lkShade(at,vec3(0.,1.,0.),0.);
    float f=.04+.96*pow(1.-max(0.,dot(n,e)),5.), g=pow(max(0.,dot(r,lkSun)),240.)*2.4; g=mix(g,smoothstep(.3,.5,g),lkCrisp);
    b=mix(b*(lkSunCol*(.4+.4*s)+lkSky*.9),lkSkyAt(r),f*.55)+lkSunCol*min(1.,g)*s*1.4;`;
  const ground = normal === 'norm' && U.lkTilt ? `vec4 tl=texture2D(lkTilt,((lkCell>0.?lkCellAt(${at}):${at}).xz-lkArea.xy)*lkArea.zw); vec3 n=tl.xyz; n.xz=n.xz*2.-1.; n=normalize(n); if(lkOpenOn>.5) lkOpen=tl.a;` : `vec3 n=normalize(${normal}); lkOpen=lkOpenAt(${at},1.);`; // the ground's own slope comes with how much sky it sees, in one look
  const lit = water ? pond : normal ? `${ground} if(!gl_FrontFacing&&${box})n=-n; b=lkLight(b,n,${at},0.,0.,1.);` : at ? `b*=lkSunCol*(.2+.6*lkShade(${at},vec3(0.,1.,0.),0.))+lkSky*.9;` : 'b*=lkSunCol*.6+lkSky*.9;';
  // Some of these write display colours straight to the screen. The layer needs light, not display values.
  const linear = /colorspace_fragment|sRGBTransferEOTF|linearToOutputTexel/.test(src) ? '' : 'b=sRGBTransferEOTF(vec4(b,1.)).rgb;';
  m.fragmentShader = paint.replace('void main()', `${air}${cast}${light}\nvoid lkPaint()`) + `
    void main(){ lkPaint(); vec3 b=gl_FragColor.rgb; ${linear} { ${lit} } gl_FragColor.rgb=${at ? `lkHaze(b,${at})` : 'b'}; }`;
  m.needsUpdate = true; book.bind(m);
}

/** The brushwork alone, unlit and linear: what light-field.js photographs from above. Ask before adopt(). */
export function bare(m) {
  const src = m.fragmentShader, linear = /colorspace_fragment|sRGBTransferEOTF|linearToOutputTexel/.test(src);
  return new T.ShaderMaterial({ side: T.DoubleSide, vertexShader: m.vertexShader, defines: { ...m.defines, LIT: 1, BARE: 1 },
    uniforms: { ...m.uniforms, ...(m.uniforms.watch ? { watch: { value: 0 } } : {}) },
    fragmentShader: linear ? src : src.replace('void main()', 'void lkPaint()') + '\nvoid main(){ lkPaint(); gl_FragColor=sRGBTransferEOTF(gl_FragColor); }' });
}
