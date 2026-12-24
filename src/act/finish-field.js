// Ground, grass, crowns and ridge firs for a finish (finish.js). All of it grows
// from data the game already has: terrain, painted paths, props and the kit's
// own crowns. Nothing here has a collider and nothing here moves one.
import * as T from 'three';
import { leafTexture, relight } from './finish-surface.js';

const step = T.MathUtils.smoothstep;
const lcg = s => () => (s = s * 48271 % 2147483647) / 2147483647;

// What grows where. R height, G path, B stone, A taken (props, houses, water, cliffs, snow).
function growth(level, t, hearth, N) {
  const W = (t.nx - 1) * t.cell, D = (t.nz - 1) * t.cell, taken = new Float32Array(N * N);
  const block = (x, z, r, r2 = r) => {
    const a = (x - t.x0) / W * N, b = (z - t.z0) / D * N, p = r / W * N, s = r2 / D * N;
    for (let j = Math.max(0, b - s | 0); j <= Math.min(N - 1, b + s + 1 | 0); j++)
      for (let i = Math.max(0, a - p | 0); i <= Math.min(N - 1, a + p + 1 | 0); i++) {
        const o = j * N + i; taken[o] = Math.max(taken[o], 1 - step(Math.hypot((i - a) / p, (j - b) / s), .7, 1));
      }
  };
  for (const p of level.props || []) { const k = p.kind === 'tree' ? .2 : .62; block(p.at[0], p.at[2], k * p.size[0], k * p.size[2]); }
  for (const s of level.solids) if (s.shape !== 'mesh' && s.at) {
    const r = s.r || (s.half ? Math.hypot(s.half[0], s.half[2]) * .8 : 0); if (r && r < 9) block(s.at[0], s.at[2], r + .15);
  }
  for (const r of level.rooms || []) block(r.at[0], r.at[2], r.w * .72, r.d * .72);
  if (hearth) block(hearth[0], hearth[1], 7.6);
  const wet = (level.waters || []).filter(w => !w.tide), half = new Uint16Array(N * N * 4), F = T.DataUtils.toHalfFloat, H = new Float32Array(N * N);
  const X = i => t.x0 + (i + .5) / N * W, Z = j => t.z0 + (j + .5) / N * D, snow = t.snowLine ?? 1e4;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = t.heightAt(X(i), Z(j));
  const reach = Math.max(1, Math.round(.5 / W * N)), run = reach * W / N;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = X(i), z = Z(j), o = j * N + i, y = H[o], p = t.paintAt?.(x, z);
    const slope = Math.max(Math.abs(H[j * N + Math.min(N - 1, i + reach)] - y), Math.abs(H[Math.min(N - 1, j + reach) * N + i] - y)) / run;
    let m = Math.max(taken[o], step(slope, .7, 1.1), step(y, snow - .5, snow));
    if (wet.some(w => x > w.min[0] && x < w.max[0] && z > w.min[2] && z < w.max[2] && y < w.max[1] + .04)) m = 1;
    half.set([F(y), F(p?.path || 0), F(p?.stone || 0), F(m)], o * 4);
  }
  // Slopes read over a metre: the terrain's own triangles saw through a cliff when it is lit by them.
  const dirs = new Uint8Array(N * N * 4), far = Math.max(1, Math.round(.8 / W * N)), span = 2 * far * W / N, at = (i, j) => H[Math.max(0, Math.min(N - 1, j)) * N + Math.max(0, Math.min(N - 1, i))];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (at(i - far, j) - at(i + far, j)) / span, z = (at(i, j - far) - at(i, j + far)) / (span * D / W), l = Math.hypot(x, 1, z);
    dirs.set([(x / l * .5 + .5) * 255, 255 / l, (z / l * .5 + .5) * 255, 255], (j * N + i) * 4);
  }
  const tilt = new T.DataTexture(dirs, N, N); tilt.magFilter = tilt.minFilter = T.LinearFilter; tilt.needsUpdate = true;
  const map = new T.DataTexture(half, N, N, T.RGBAFormat, T.HalfFloatType);
  map.magFilter = map.minFilter = T.LinearFilter; map.needsUpdate = true;
  return { map, tilt, area: new T.Vector4(t.x0, t.z0, 1 / W, 1 / D), snow };
}

const groundBody = `
  vec3 wide=texture2D(lkTilt,(lkP.xz-lkArea.xy)*lkArea.zw).xyz; wide.xz=wide.xz*2.-1.; lkN=normalize(mix(lkN,wide,.85));
  vec2 x=lkP.xz; float near=smoothstep(18.,4.,distance(cameraPosition,lkP));
  vec4 n1=texture2D(lkNoise,x*.31), n2=texture2D(lkNoise,x*.057+.41), n3=texture2D(lkNoise,x*1.13+.2), n4=texture2D(lkNoise,mat2(.8,.6,-.6,.8)*x*2.3+.6);
  float edge=(n1.r-.5)*.5+(n2.r-.5)*.42+(n3.r-.5)*.2, path=smoothstep(.46,.68,lkT.x+edge*1.1);
  vec3 gr=lkGrass(x)*(.5+.5*n3.r)*(.8+.34*n4.r);
  vec3 so=mix(lkS0,lkS1,smoothstep(.2,.8,n1.r*.55+n2.r*.45))*(.7+.36*n3.r+.26*(n4.r-.3)*near);
  // Pebbles pressed into the track, darker joints between them.
  float stony=smoothstep(.46,.66,n2.r+.15*n3.r)*path, joint=smoothstep(.0,.14,n1.g);
  so=mix(so,mix(lkR0,lkR1,.25+.6*n3.r)*1.05,smoothstep(.06,.3,n1.g)*.55*stony);
  so*=mix(1.,.66+.34*joint,stony); so=mix(so,lkR1*(.6+.5*n3.r),smoothstep(.62,.78,n4.r)*near*.3);
  // Leaf litter and short turf creep over the edge of a track.
  so=mix(so,gr*.9,smoothstep(.55,.75,n3.r+edge*.6)*(1.-smoothstep(.6,.95,lkT.x))*.55);
  lkA=mix(gr,so,path);
  vec3 g=vec3(n1.b-.5,0.,n1.a-.5)*1.1+vec3(n3.b-.5,0.,n3.a-.5)*.8+vec3(n4.b-.5,0.,n4.a-.5)*.5*near;
  float slope=1.-lkN.y, laid=smoothstep(.35,.75,lkT.y+edge*.6), steep=max(smoothstep(.2,.5,slope),laid*smoothstep(.06,.2,slope));
  // Stone painted on level ground is a laid floor, on a slope it is the hill itself.
  laid*=1.-steep; vec4 slab=texture2D(lkNoise,x*.145+.07);
  lkA=mix(lkA,mix(lkR0,lkR1,.4+.6*slab.r)*(.72+.3*n3.r+.2*n4.r*near)*mix(.5,1.,smoothstep(.0,.09,slab.g)),laid);
  float rough=.95; vec3 px=dFdx(lkP), py=dFdy(lkP), base=normalize(lkN-g*(.34+.42*lkSurf.x));
  if(steep>.004){
    vec3 rn=lkN; vec3 tall=vec3(.55,1.,.55);
    float rb=lkBump(lkP*tall,px*tall,py*tall,rn,.23,1.5+lkSurf.x), rf=lkBump(lkP,px,py,rn,.9,.7+lkSurf.x);
    vec2 sq=vec2(lkP.y*.33+rb*.25,.3); float strata=lkTap(sq,vec2(px.y*.33,0.),vec2(py.y*.33,0.)).r;
    vec3 rock=mix(lkR0,lkR1,smoothstep(.2,.85,rb*.5+strata*.5))*(.62+.62*rf);
    rock=mix(rock,gr*.8,smoothstep(.45,.75,rn.y+(n2.r-.5)*.6)*(1.-smoothstep(.3,.7,lkT.y))*.75);
    lkA=mix(lkA,rock,steep); base=normalize(mix(base,rn,steep)); rough=mix(.95,.58,steep*(.4+.6*rf));
  }
  lkN=base;
  lkA=mix(lkA,vec3(.7,.77,.86),smoothstep(lkSnow-.1,lkSnow+.7,lkP.y+(n1.r-.5)*.8)*smoothstep(.45,.85,lkN.y+.1));
  float hr=length(x-lkHearth);
  lkA=mix(lkA,mix(lkS0,lkS1,.32)*(.6+.5*n1.r),1.-smoothstep(5.6,7.9,hr+edge*2.2)); lkA*=mix(.42,1.,smoothstep(2.4,5.8,hr+edge));
  lkR=mix(rough,.4+.5*n1.r,path*lkSurf.x*smoothstep(.42,.24,n2.r)); lkL=(1.-path)*(1.-steep)*(1.-laid)*.2;`;

const wind = `
  float lkGust=texture2D(lkNoise,ROOT*.018+lkTime*vec2(.021,.013)).r;
  vec2 lkWind=vec2(.75,.42)*(lkGust-.32)*1.5+.08*vec2(sin(lkTime*2.7+ROOT.x*1.9+ROOT.y),cos(lkTime*2.2+ROOT.y*2.1));`;

/** Everything that depends on the level only. dress(land) adds what depends on the current scenery kit. */
export function finishField({ level, U, book, scene, tier }) {
  const t = (level.terrains || [])[0], guard = level.line?.guard?.at, hearth = guard && [guard[0], guard.at(-1)];
  let ground, grass; const own = [], late = new Map(), first = new WeakMap();
  if (t) {
    const g = growth(level, t, hearth, tier.map);
    Object.assign(U, { lkMap: { value: g.map }, lkTilt: { value: g.tilt }, lkArea: { value: g.area }, lkSnow: { value: g.snow }, lkHearth: { value: new T.Vector2(...(hearth || [1e4, 1e4])) } });
    ground = relight(new T.MeshLambertMaterial(), U, book, { kind: 'ground', body: groundBody,
      vpars: 'attribute vec2 trail; varying vec2 lkT;', vertex: 'lkT=trail;', fpars: 'varying vec2 lkT; uniform sampler2D lkTilt; uniform vec4 lkArea; uniform float lkSnow; uniform vec2 lkHearth;' });
    own.push(ground, g.map, g.tilt);
    grass = turf();
    if (level.theme?.weather !== 'snow') scene.add(grass);
  }

  // Two rings of tufts wrap around the player: a dense short one at the feet, a
  // wide one behind it. The count never depends on the size of the world.
  function turf() {
    const geo = new T.InstancedBufferGeometry(), r = lcg(77), rows = [];
    for (const [count, reach] of tier.blades) {
      const side = Math.ceil(Math.sqrt(count));
      for (let i = 0; i < side * side; i++) rows.push([(i % side + r()) / side, (Math.floor(i / side) + r()) / side, r(), r(), reach]);
    }
    const n = rows.length, seed = new Float32Array(n * 4), ring = new Float32Array(n), stride = 7919 % n || 1;
    for (let i = 0; i < n; i++) { const o = rows[i * stride % n]; seed.set(o.slice(0, 4), i * 4); ring[i] = o[4]; } // any prefix is an even thinning
    const p = [], ix = [];
    for (let k = 0; k < 3; k++) { p.push(-1, 0, k, 1, 0, k, -.8, .45, k, .8, .45, k, 0, 1, k); ix.push(...[0, 1, 2, 2, 1, 3, 2, 3, 4].map(v => v + k * 5)); }
    geo.setAttribute('position', new T.Float32BufferAttribute(p, 3)); geo.setIndex(ix);
    geo.setAttribute('normal', new T.Float32BufferAttribute(Array(15).fill([0, 1, 0]).flat(), 3));
    geo.setAttribute('lkSeed', new T.InstancedBufferAttribute(seed, 4)); geo.setAttribute('lkRing', new T.InstancedBufferAttribute(ring, 1));
    geo.instanceCount = n;
    Object.assign(U, { lkFeet: { value: new T.Vector3() }, lkAhead: { value: new T.Vector2() } });
    const m = relight(new T.MeshLambertMaterial({ side: T.DoubleSide }), U, book, { kind: 'grass',
      vpars: `attribute vec4 lkSeed; attribute float lkRing; uniform sampler2D lkMap,lkNoise; uniform vec4 lkArea; uniform vec3 lkFeet; uniform vec2 lkAhead; uniform float lkTime; uniform vec2 lkTurf;
        varying vec4 lkBlade; varying vec2 lkRoot; varying vec3 lkSide;`,
      vertex: `
        vec4 sd=fract(lkSeed+position.z*vec4(0.,0.,.37,.29)); float turn=lkSeed.z*40.+position.z*2.1, k=position.y;
        vec2 eye=lkFeet.xz+lkAhead*lkRing*mix(.2,.55,step(10.,lkRing));
        vec2 ROOT=(lkSeed.xy-.5)*2.*lkRing+(.035+.09*lkSeed.w)*position.z*vec2(cos(turn),sin(turn));
        ROOT=mod(ROOT-eye+lkRing,2.*lkRing)-lkRing+eye;
        vec4 mm=texture2D(lkMap,(ROOT-lkArea.xy)*lkArea.zw);
        float clump=texture2D(lkNoise,ROOT*.05).r, patchy=texture2D(lkNoise,ROOT*.31).r, d=distance(ROOT,eye)/lkRing, away=distance(cameraPosition.xz,ROOT);
        float grow=(1.-smoothstep(.42,.7,mm.g+(patchy-.5)*.7+(clump-.5)*.5))*(1.-smoothstep(.1,.5,mm.b))*(1.-smoothstep(.25,.6,mm.a))*(1.-smoothstep(.68,1.,d+.2*sd.w))*smoothstep(.8,2.4,away);
        float hi=lkTurf.x*(.5+.75*sd.z)*(.5+1.*clump)*grow, wi=lkTurf.y*(.5+.5*sd.w)*(1.+away*.085)*step(.04,grow);
        ${wind}
        float a=sd.w*6.283+clump*3.; vec2 lean=vec2(cos(a),sin(a));
        // Turn the flat of the blade toward the lens, as real tufts always show some.
        vec2 side=normalize(vec2(-(cameraPosition.z-ROOT.y),cameraPosition.x-ROOT.x)+lean*.9);
        vec2 b=(lean*(.3+.35*sd.z)+lkWind*.9)*hi*k*k, push=ROOT-lkFeet.xz; float pr=1.-smoothstep(.12,.72,length(push)); b+=normalize(push+.001)*pr*.3*k;
        transformed=vec3(ROOT.x+side.x*position.x*wi+b.x,mm.r-.03+hi*k*(1.-.6*pr)*(1.-.22*length(lkWind)-.12*k),ROOT.y+side.y*position.x*wi+b.y);
        lkBlade=vec4(k,sd.z,away,clump); lkRoot=ROOT; lkSide=vec3(side.x,0.,side.y)*position.x;
        #ifdef USE_SHADOWMAP
          transformedNormal=normalize(normalMatrix*vec3(0.,1.,0.));
        #endif
        vNormal=normalize(normalMatrix*normalize(vec3(lean.x*.4,1.,lean.y*.4)));`,
      fpars: 'varying vec4 lkBlade; varying vec2 lkRoot; varying vec3 lkSide;',
      // Rounded across the blade up close; far tufts share the ground's normal so the field stays calm.
      body: `lkN=normalize((vec4(normalize(vNormal),0.)*viewMatrix).xyz+lkSide*.55*smoothstep(14.,3.,lkBlade.z)); lkN=normalize(mix(lkN,vec3(0.,1.,0.),.35+.4*smoothstep(3.,16.,lkBlade.z)));
        lkA=lkGrass(lkRoot)*mix(.34,1.24,lkBlade.x)*(.8+.4*lkBlade.y); lkA=mix(lkA,lkA*vec3(1.35,1.08,.62),step(.88,lkBlade.y)*lkBlade.x);
        lkR=.62; lkL=lkBlade.x;` });
    const mesh = new T.Mesh(geo, m); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.userData.count = n;
    own.push(geo, m); return mesh;
  }

  const shade = m => new T.MeshDepthMaterial({ alphaMap: m, alphaTest: .4, side: T.DoubleSide });
  let leaf;
  // Leaf cards stand on the kit's own crowns, so the silhouette and the hook point stay.
  function crown(part, transforms) {
    leaf ??= leafTexture(); if (!own.includes(leaf)) own.push(leaf);
    const { position: pos, color: col } = part.geometry.attributes, ids = part.geometry.index, pts = [], mid = new T.Vector3(), v = new T.Vector3();
    for (let i = 0, n = ids ? ids.count : pos.count; i < n; i += 3) {
      const k = [0, 1, 2].map(o => ids ? ids.getX(i + o) : i + o); if (col.getY(k[0]) <= col.getX(k[0]) * 1.02) continue;
      const tri = k.map(o => new T.Vector3().fromBufferAttribute(pos, o).applyMatrix4(part.matrixWorld)); tri.forEach(p => mid.add(p));
      pts.push([tri, v.copy(tri[1]).sub(tri[0]).cross(tri[2].clone().sub(tri[0])).length()]);
    }
    if (pts.length < 8) return null;
    mid.divideScalar(pts.length * 3); let sum = 0; for (const p of pts) p[1] = sum += p[1];
    const unit = new T.Vector3(); transforms[0].decompose(new T.Vector3(), new T.Quaternion(), unit);
    const n = tier.cards, r = lcg(31), P = new Float32Array(n * 12), Q = new Float32Array(n * 12), uv = new Float32Array(n * 8), ix = [], e = new T.Euler(), c = new T.Vector3(), front = new T.Vector3(0, 0, 1), turn = new T.Quaternion(), tilt = new T.Quaternion();
    for (let i = 0; i < n; i++) {
      const pick = r() * sum, [tri] = pts.find(p => p[1] >= pick) || pts.at(-1), b0 = r(), b1 = r() * (1 - b0);
      const at = tri[0].clone().multiplyScalar(1 - b0 - b1).addScaledVector(tri[1], b0).addScaledVector(tri[2], b1), out = at.clone().sub(mid).normalize(), z = tier.leaf + .2 * r();
      // Most cards lie along the crown and hide its facets; the rest stick out and break the outline.
      if (r() < .62) turn.setFromUnitVectors(front, out).multiply(tilt.setFromEuler(e.set((r() - .5) * 1.1, (r() - .5) * 1.1, r() * 6))); else turn.setFromEuler(e.set(r() * 6, r() * 6, r() * 6));
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([a, b], k) => {
        c.set(a * z, b * z, 0).applyQuaternion(turn).divide(unit).add(at).addScaledVector(out, .03); P.set([c.x, c.y, c.z], i * 12 + k * 3);
        c.sub(mid).normalize().lerp(out, .5).normalize(); Q.set([c.x, c.y, c.z], i * 12 + k * 3); uv.set([(a + 1) / 2, (b + 1) / 2], i * 8 + k * 2);
      });
      ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(Q, 3));
    g.setAttribute('uv', new T.BufferAttribute(uv, 2)); g.setIndex(ix);
    const m = relight(new T.MeshLambertMaterial({ alphaMap: leaf, alphaTest: .4, side: T.DoubleSide, alphaToCoverage: true }), U, book, { kind: 'leaf',
      vpars: 'uniform sampler2D lkNoise; uniform float lkTime; varying float lkY;', fpars: 'varying float lkY;',
      vertex: `vec2 ROOT=(modelMatrix*instanceMatrix*vec4(position,1.)).xz; ${wind} transformed.xz+=lkWind*.05*position.y; lkY=position.y; vNormal=normalize(normalMatrix*mat3(instanceMatrix)*normal);`,
      body: `lkN=normalize((vec4(normalize(vNormal),0.)*viewMatrix).xyz); lkR=.65; lkL=1.;
        lkA=mix(lkG0*.62,lkG1*.98,smoothstep(.35,1.05,lkY+.35*(texture2D(lkNoise,lkP.xz*.13).r-.5)))*(.5+.65*texture2D(alphaMap,vAlphaMapUv).g);` });
    const mesh = new T.InstancedMesh(g, m, transforms.length); transforms.forEach((x, i) => mesh.setMatrixAt(i, x));
    mesh.castShadow = tier.leafShade; mesh.receiveShadow = true; mesh.customDepthMaterial = shade(leaf); own.push(g, m, mesh, mesh.customDepthMaterial); return mesh;
  }

  // The drawing plants flat firs along the edge. Stand real ones on the same spots.
  function firs(beds) {
    const spots = []; for (const { items: { array: a, stride: s } } of beds || []) for (let i = 0; i < a.length; i += s) if (a[i + 3] === 4) spots.push([a[i], a[i + 1], a[i + 2], a[i + 4], a[i + 5], a[i + 6]]);
    if (!spots.length) return null;
    const p = [], n = [], tiers = tier.fir[0], sides = tier.fir[1];
    for (let j = 0; j < tiers; j++) {
      const low = .1 + .8 * j / tiers, top = Math.min(1, low + 1.25 / tiers + .06), R = .5 * (1 - j / (tiers + .35));
      const rim = i => { const a = (i / sides + j * .13) * 6.283, k = i % 2 ? 1 : .74; return [Math.cos(a) * R * k, low - (i % 2 ? .035 : 0), Math.sin(a) * R * k]; };
      for (let i = 0; i < sides; i++) for (const v of [rim(i % sides), [0, top, 0], rim((i + 1) % sides)]) { p.push(...v); const l = Math.hypot(v[0], v[2]) || 1; n.push(v[0] / l * .8, .6, v[2] / l * .8); }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(n, 3));
    const m = relight(new T.MeshLambertMaterial({ side: T.DoubleSide }), U, book, { kind: 'fir', vpars: 'varying vec2 lkY;', fpars: 'varying vec2 lkY; uniform float lkSnow;',
      // Step aside near the lens, as the flat ones did.
      vertex: 'float lkd=distance((instanceMatrix*vec4(0.,.4,0.,1.)).xyz,cameraPosition); transformed*=smoothstep(5.,13.,lkd); lkY=vec2(position.y,length(position.xz)); vNormal=normalize(normalMatrix*mat3(instanceMatrix)*normal);',
      body: `lkN=normalize((vec4(normalize(vNormal),0.)*viewMatrix).xyz); float s=smoothstep(.02,.36,lkY.y);
        lkA=mix(lkG0,lkG1,.12+.2*lkY.x)*vec3(.6,.8,.85)*(.34+.8*s); lkA=mix(lkA,vec3(.8,.87,.95),smoothstep(lkSnow+.5,lkSnow+4.,lkP.y)*smoothstep(.55,1.,s*(.7+.6*texture2D(lkNoise,lkP.xz*.4+lkP.y*.3).r))*.6); lkR=.85; lkL=.4;` });
    const mesh = new T.InstancedMesh(g, m, spots.length), o = new T.Object3D();
    spots.forEach(([x, y, z, w, h, k], i) => { o.position.set(x, y + h * .12, z); o.rotation.set((k - .5) * .1, k * 40, (k * 7 % 1 - .5) * .1); o.scale.set(w, h * 1.02, w); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); });
    own.push(g, m, mesh); return mesh;
  }

  return {
    hearth, t, get grass() { return grass; },
    owns: m => m === ground || own.includes(m),
    /** Called again after every change of scenery; each kit is planted once. */
    dress(land) {
      if (late.has(land)) return; const made = []; late.set(land, made); const kit = land.kit;
      for (const [part, { transforms }] of land.batches || []) if (part && [kit?.broadleaf, kit?.grove].includes(part)) made.push(crown(part, transforms));
      made.push(firs(land.flowerBeds)); for (const m of made) if (m) land.root.add(m);
    },
    paint(mesh) {
      if (!ground || mesh.material === ground) return;
      const prior = mesh.material, [cast, take, order] = first.get(mesh) || [mesh.castShadow, mesh.receiveShadow, mesh.renderOrder]; first.set(mesh, [cast, take, order]);
      // After everything that stands on it: covered ground is never shaded, and the sky comes last.
      mesh.renderOrder = 2; mesh.material = ground; mesh.receiveShadow = true; mesh.castShadow = false;
      // A theme change swaps ground materials itself; only put back what is still ours.
      book.add(mesh, o => { if (o.material === ground) o.material = prior; o.castShadow = cast; o.receiveShadow = take; o.renderOrder = order; });
    },
    thin(k) { if (grass) grass.geometry.instanceCount = grass.userData.count * k | 0; },
    release() { grass?.removeFromParent(); for (const made of late.values()) for (const m of made) m?.removeFromParent(); late.clear(); for (const o of own) o.dispose(); own.length = 0; },
  };
}
