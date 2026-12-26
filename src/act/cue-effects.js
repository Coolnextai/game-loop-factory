// One bounded, unlit vertex-colour batch. Existing depth hides cues behind terrain.
// Coordinates, hit tests and visibility always come from the simulation.
import * as THREE from 'three';
import { battlePaint } from './battle-paint.js';
import { ART_SETS, artSet } from './art-set.js';

// A preview of declared approaches only during open deployment. No live enemy
// coordinates or hidden spawns. The route ends at the same guard as the walkers.
export function approachMarks(scene, level, reduced) {
  if (!level.line?.lanes?.length) return null;
  const points = [], spans = [];
  for (const lane of level.line.lanes) {
    const start = points.length / 3;
    const path = [...lane.path, level.line.guard.at];
    for (let i = 1; i < path.length && points.length < 18000; i++) {
      const [x, z] = path[i - 1], dx = path[i][0] - x, dz = path[i][1] - z;
      const d = Math.hypot(dx, dz);
      for (let l = 1.3; l < d - 0.6 && points.length < 18000; l += 3.25) {
        // An announced approach says which way the wave arrives. Stop
        // before the rearrangeable defences. The last stretch is shown
        // by the actual footprints, which can bend to either side.
        const guard=level.line.guard.at;
        if(level.waves?.watch?.regroup && Math.hypot(x+l*dx/d-guard[0],z+l*dz/d-guard[1])<Math.min(12,d*.54))continue;
        const vertex = (a, b) => {
          const u = x + ((l + a) * dx + b * dz) / d, v = z + ((l + a) * dz - b * dx) / d;
          points.push(u, (level.groundAt(u, v) || 0) + 0.095, v);
        };
        for (const sign of [1, -1]) {
          vertex(0.44, 0); vertex(-0.14, 0.56 * sign); vertex(0.03, 0);
          vertex(-0.14, 0.56 * sign); vertex(-0.55, 0.56 * sign); vertex(0.03, 0);
        }
      }
    }
    spans.push({ lane: lane.id, start, end: points.length / 3 });
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, color: '#b33c21', transparent: true, depthWrite: false });
  const marks = new THREE.Mesh(geom, material);
  marks.visible = false;
  scene.add(marks);
  // All arrows share the original geometry and draw. Reindex only when
  // the announced wave changes, never per frame or per camera movement.
  let time = 0, last = null;
  const index = level.line.showApproach && new THREE.BufferAttribute(new Uint16Array(points.length / 3), 1);
  if (index) geom.setIndex(index);
  return (dt, show, incoming = null) => {
    marks.visible = !!show && (!index || !!incoming?.size);
    if (marks.visible && index && last !== incoming) {
      let n = 0;
      for (const { lane, start, end } of spans) if (incoming.has(lane))
        for (let v = start; v < end; v++) index.array[n++] = v;
      index.needsUpdate = true;
      geom.setDrawRange(0, n);
      last = incoming;
    }
    time += dt;
    material.opacity = reduced ? 0.85 : 0.77 + 0.19 * Math.sin(time * 4);
  };
}

const TAU = 2 * Math.PI, { sin, cos } = Math;
const hue = hex => new THREE.Color(hex).toArray();
const pearl = hue('#fffbd7'), ember = hue('#ff692b');
const flames = [hue('#ffd27a'), hue('#ffab3d'), hue('#ff7a26'), hue('#ff4d1c')]; // by the embers on the blade
const lilac = hue('#e4adff'), earth = hue('#eacc8f'), ice = hue('#a5e4ff');
const life = { dust: 0.32, skid: 0.34, lift: 0.34, arc: 0.24, sparks: 0.32, burn: 0.46, crack: 0.5, tracer: .21,
  footprint:.96, bind:.8, cast:.34, gnaw:.72, breach:.51, supply:1.05, reaction:.53, shield:.36, chip:.22,
  flare: .28, blossom: 1.2, sunrise: 1.6, glint: 0.8, raise: 0.8, anchor: 0.7 };

const paints=Object.fromEntries(Object.entries(ART_SETS).map(([id,s])=>[id,
  { edge:hue(s.gem), gold:hue(s.metal), dark:hue(s.dark), flash:hue(s.light), dust:hue(s.cloth) }]));
export function createEffects(scene, reduced, style = () => null, drawing = () => null) {
  let motif, paintSet;
  const lagoon = hue('#00daff'), violet = hue('#ab71ff'), mint = hue('#54ffe2'), peach = hue('#ff9261');
  let stroke, glimmer, sky, gold;
  const plainSky = hue('#52f5ed'), plainGold = hue('#ffbe42');
  const geo = new THREE.BufferGeometry(), capacity = 24576;
  const pos = new THREE.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const tint = new THREE.BufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', pos); geo.setAttribute('color', tint);
  const material = new THREE.MeshBasicMaterial({ transparent: true, vertexColors: true, depthWrite: false,
    side: THREE.DoubleSide, toneMapped: false, fog: false });
  material.forceSinglePass = true;
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'action accents'; mesh.frustumCulled = false; mesh.renderOrder = 12; mesh.visible = false;
  scene.add(mesh);
  const right = new THREE.Vector3(), up = new THREE.Vector3();
  const v = new THREE.Vector3();
  const active = [];
  let n, base, alpha;
  function vertex(point, c, a = 1) {
    if (n >= capacity) return;
    pos.setXYZ(n, ...point);
    tint.setXYZW(n++, c[0], c[1], c[2], a * alpha);
  }
  function band(a, b, c, d, color, fade = 0.18) {
    vertex(a, color, fade); vertex(b, color); vertex(c, color);
    vertex(c, color); vertex(d, color, fade); vertex(a, color, fade);
  }
  function radial(a, r, h) { return [base[0] + sin(a) * r, base[1] + h, base[2] + cos(a) * r]; }
  function ring(r, h, w, color, begin = 0, arc = TAU, slant = 0) {
    let a, b;
    const count = motif==='cross' ? 8 : motif==='gem' ? 12 : reduced ? 14 : 30;
    for (let i = 0; i <= count; i++) {
      const angle = begin + arc * i / count;
      const fade = arc === TAU ? 1 : sin(Math.PI * i / count);
      const y = h + slant * (i / count - 0.5);
      const c = radial(angle, r, y), d = radial(angle, r - w * fade, y);
      if (i) band(a, b, c, d, color);
      a = d; b = c;
    }
  }
  // Orient fragments in the camera plane, while the real contact point,
  // blade and depth still determine where they appear and disappear.
  function offset(at,x,y) {
    return v.fromArray(at).addScaledVector(right,x).addScaledVector(up,y).toArray();
  }
  function stamp(at, size, color, spin=0) {
    const c=cos(spin)*size,s=sin(spin)*size;
    const p=(x,y)=>offset(at,x*c-y*s,x*s+y*c);
    const strip=(x,y,w,h,ink)=>band(p(x,y),p(x+w,y),p(x+w,y+h),p(x,y+h),ink,1);
    if(motif==='shard'){
      band(p(-.68,-1.15),p(.18,-1.1),p(.64,1.63),p(-.21,.88),paintSet.dark,1);
      vertex(p(.47,1.39),pearl);vertex(p(-.46,-.86),color);vertex(p(.09,-.81),color);
      strip(-.98,.2,.32,.32,paintSet.flash);
    } else if(motif==='cross'){
      strip(-.32,-1,.64,2,color);strip(-1,-.32,2,.64,color);
      strip(-.32,-.32,.64,.64,paintSet.flash);
    } else if(motif==='slash'){
      band(p(-.32,-1.4),p(.29,-1.36),p(.11,1.2),p(-.1,.9),paintSet.dark,1);
      vertex(p(0,1.95),color);vertex(p(-.22,-1.04),color);vertex(p(.2,-1.04),pearl);
    } else if(motif==='gem'){
      const a=p(0,1.35),b=p(0,-1.35);
      vertex(a,pearl);vertex(b,color);vertex(p(-.68,0),color);
      vertex(a,color);vertex(b,paintSet.dust);vertex(p(.68,0),color);
    } else {
      const pts=[[0,-1.24],[-.57,.19],[-.44,.74],[-.2,.96],[0,.7],[.26,1.02],[.57,.73],[.54,.04]];
      for(let i=0;i<pts.length;i++) {
        vertex(at,pearl);vertex(p(...pts[i]),color);vertex(p(...pts[(i+1)%pts.length]),color,.75);
      }
    }
  }
  function star(at, size, color, spin=0) {
    if(motif)return stamp(at,size,color,spin);
    const point = i => {
      const f = i % 2 ? 0.26 : 1;
      return v.fromArray(at).addScaledVector(right, f * size * cos(i * TAU / 8))
        .addScaledVector(up, f * size * sin(i * TAU / 8) * 1.35).toArray();
    };
    for (let i = 0; i < 8; i++) {
      vertex(at, pearl); vertex(point(i), color); vertex(point(i + 1), color);
    }
  }
  const battle=battlePaint({vertex,band,offset,ring,right,up,reduced});
  function paint(q,overhead) {
    const { fx, yaw = 0 } = q;
    base = q.at;
    const t = Math.min(1, q.age / q.life), k = 1 - t;
    const u = reduced ? 0.22 : 1 - k * k;
    alpha = reduced ? 0.74 * k : Math.min(1, 1.8 * k);
    if (battle.draw(q,k,u,overhead))return;
    if (fx === 'arc') {
      const tail = q.samples;
      if (!tail?.length) return;
      const head = tail.at(-1);
      // Each pair of points lies on a measured blade, not on a predicted circle.
      const edge = (s, width) => s.tip.map((x, i) => x + (s.root[i] - x) * width);
      const heat = q.heat || 0, wide = 1 + heat * 0.32, sheen = heat ? flames[heat] : sky;
      for (let i = 1; i < tail.length; i++) {
        const a = tail[i - 1], b = tail[i], w = i / (tail.length - 1);
        const width = Math.min(1, (reduced ? 0.11 : 0.28 + 0.32 * b.speed) * wide) * w;
        alpha = k * k * w * (0.22 + 0.62 * b.speed) * (reduced ? 0.54 : 1);
        band(edge(a, width * 0.85), a.tip, b.tip, edge(b, width), sheen, 0);
        // a turn's fire goes on past the steel, as far as it now strikes (chains.js TURN.wide)
        if (q.far && !reduced) band(a.tip, edge(a, -0.22 * q.far * w), edge(b, -0.22 * q.far * w), b.tip, flames[heat], 0);
        if (heat && !reduced && i % 2 === 0) star(edge(a, width * .5), (.05 + .02 * heat) * k * w, flames[heat - 1], i + t * 3);
        if (motif && !reduced) {
          // Ribbon edges stay on measured samples, even for a stepped slash.
          const rib=(lo,hi,c)=>band(edge(a,width*lo),edge(a,width*hi),edge(b,width*hi),edge(b,width*lo),c,.72);
          if(motif==='slash') { rib(.74,1,paintSet.dark); rib(.42,.51,gold); }
          else if(motif==='cross') { if(i%2)rib(.42,.92,gold); }
          else { rib(.51,.64,glimmer); if(i%3===0)star(edge(a,width*.79),.052*k*w,glimmer,i); }
        } else if (stroke && !reduced) {
          band(edge(a, width * .68),edge(a, width * .6),edge(b, width * .6),edge(b, width * .68),glimmer,.26);
          if (i % 3 === 0) star(edge(a,width*.9),.039*k*w,glimmer);
        }
        band(edge(a, width * 0.11), a.tip, b.tip, edge(b, width * 0.11), pearl, 0.4);
      }
      alpha = k * (reduced ? 0.35 : 0.84);
      star(head.tip, k * (0.033 + 0.064 * head.speed), pearl);
    } else if (fx === 'burn') {
      const heat = q.heat || 1;
      if (!reduced) ring(0.3 + (0.5 + 0.28 * heat) * u, -0.35 + u * 0.12, 0.12 + 0.05 * heat, flames[heat]);
      star(base, (0.3 + 0.13 * heat) * k, flames[heat]);
      for (let i = 0, num = reduced ? 3 : 5 + 5 * heat; i < num; i++) {
        const a = i * TAU / num + i % 3, r = 0.2 + u * (0.5 + 0.22 * heat + i % 4 * 0.13);
        star(radial(a, r, u * (0.4 + i % 5 * 0.24) - 0.2 - t * t * 0.3), (0.07 + 0.02 * heat) * k * (1 + i % 3 * 0.4), flames[(i + heat) % 4], a + t * 3);
      }
    } else if (fx === 'crack') {
      // the ground split ahead of the blade: jagged lines out to where it hurts, a low wave of dust running along them
      const heat = q.heat || 0, glow = heat ? flames[heat] : gold, n = reduced ? 3 : 7, wide = q.arc * .8, out = q.r * Math.min(1, t * 2.6);
      for (let i = 0; i < n; i++) {
        const a = yaw + wide * (i / (n - 1) - .5); let was = radial(a, .7, 0);
        for (let j = 1; j <= 5; j++) {
          const r = .7 + (out - .7) * j / 5; if (r <= .7) break;
          const at = radial(a + (j % 2 ? .07 : -.07) * (i % 2 ? 1 : -1), r, 0), w = .075 * k * (1.15 - j / 6);
          const side = [cos(a) * w, 0, -sin(a) * w], p = (o, m) => [o[0] + side[0] * m, o[1], o[2] + side[2] * m];
          band(p(was, 1.9), p(was, -1.9), p(at, -1.9), p(at, 1.9), earth, .85); band(p(was, .8), p(was, -.8), p(at, -.8), p(at, .8), glow, 1);
          was = at;
        }
      }
      if (!reduced) ring(Math.max(.5, out), .05 + .22 * k, .3 * k, earth, yaw - wide / 2, wide);
      for (let i = 0, num = reduced ? 3 : 9 + 2 * heat; i < num; i++) {
        const a = yaw + wide * ((i * .618) % 1 - .5), r = out * (.45 + .55 * ((i * .37) % 1));
        star(radial(a, r, u * (.35 + i % 4 * .22) - t * t * .5), (.07 + .02 * (i % 3)) * k * 1.5, i % 3 ? earth : glow, a + t * 3);
      }
    } else if (fx === 'dust' || fx === 'skid') {
      if (fx === 'skid') ring(0.4 + 0.25 * u, 0.055, 0.13, earth, yaw + 1.55, 3.2);
      alpha *= 0.66;
      for (let i = 0; i < (reduced ? 1 : 5); i++)
        star(radial(yaw + Math.PI + (i - 2) * 0.47, 0.16 + u * (0.38 + i * 0.045), 0.09 + u * 0.22),
          (i % 2 ? 0.069 : 0.11) * k, earth);
    } else if (['pulse', 'lift', 'anchor', 'ripple', 'raise'].includes(fx)) {
      const r = fx === 'anchor' ? 1.08 - u * 0.59 : fx === 'lift' ? 0.32 + 0.4 * u : 0.49 + 0.85 * u;
      const c = fx === 'raise' ? gold : fx === 'pulse' ? earth : sky;
      ring(r, 0.06, 0.16, c);
      ring(r + 0.05, 0.065, 0.038, pearl);
      for (let i = 0; i < (reduced ? 3 : 9); i++)
        star(radial(i * TAU / 9, r, 0.09 + sin(t * Math.PI) * (fx === 'raise' ? 1.65 : 0.28)), 0.112 * k, c);
    } else {
      const grand = fx === 'blossom' || fx === 'sunrise';
      const c = fx === 'glint' ? ice : fx === 'stars' ? lilac : fx === 'scatter' ? ember : gold;
      if (motif && !reduced && fx==='sparks') {
        const count=motif==='slash'?11:6;
        for(let i=0;i<count;i++){
          const a=TAU*i/count+.27;
          const r=(i%2?.33:.49)+u*.24;
          stamp(offset(base,sin(a)*r,cos(a)*r),(.11+.12*(i%2))*k,i%2?sky:gold,motif==='cross'?0:-a);
        }
      }
      if (!grand) star(base, (fx === 'glint' ? 0.14 : 0.35) * k, c);
      const num = reduced ? 4 : grand ? 22 : 10;
      for (let i = 0; i < num; i++) {
        const a = i * TAU / num + (grand ? 1.5 * u : 0);
        const r = (grand ? 0.66 : 0.28) + u * (fx === 'sunrise' ? 2.65 : 0.6 + i % 4 * 0.1);
        const h = (grand ? u * (1.6 + i % 5 * 0.35) - 0.25 : (i % 5 - 1.5) * r * 0.35) - t * t * 0.42;
        star(radial(a, r, h), (grand ? 0.115 : 0.093) * k * (1 + i % 3 * 0.42), i % 3 ? c : (grand ? sky : pearl),reduced||motif==='cross'?0:a+t*2);
      }
    }
  }

  /** The embers on the blade: small flames up its length, more and redder with each. */
  let flicker = 0;
  function blaze({ edge: [root, tip], embers }, dt) {
    flicker += dt; base = root; alpha = 0.9;
    const num = reduced ? embers : 2 + embers * 3;
    for (let i = 0; i < num; i++) {
      const life = reduced ? 0.4 : (flicker * (1.7 + i % 3 * 0.35) + i * 0.37) % 1, along = 0.12 + 0.88 * (i + 0.5) / num;
      const at = root.map((x, j) => x + (tip[j] - x) * along); at[1] += life * (0.12 + 0.07 * embers);
      star(offset(at, reduced ? 0 : sin(flicker * 9 + i * 2.1) * 0.025, 0), (0.05 + 0.017 * embers) * (1 - life) + 0.012, flames[(i + embers) % 2 ? embers : embers - 1], i);
    }
  }

  return {
    clear(){ active.length=0;mesh.visible=false; },
    start(e, fx, sound) {
      // Dense volleys keep each real shaft. A pile of simultaneous sparks
      // must not blot out a target or evict the player's own attack.
      const siege=fx==='breach' || fx==='gnaw';
      if(fx==='footprint' || fx==='flare' || fx==='shield' || siege || fx==='chip'){
        let tracks=0;
        for(const q of active)if(q.fx===fx) {
          if(fx==='footprint') {
            if(++tracks>=14 || (q.at[0]-e.at[0])**2+(q.at[2]-e.at[2])**2<.36)return;
          } else if(q.age<.12){
            if(fx==='chip'){
              if(Math.hypot(q.at[0]-e.at[0],q.at[2]-e.at[2])<.65)return;
            } else if(q.target===e.target && (!siege || Math.cos(q.yaw-e.yaw)>.76))return;
          }
        }
      }
      if (active.length >= 48) {
        const old = active.findIndex(o=>o.fx==='footprint' || o.fx==='chip' || o.fx==='flare');
        if(old>=0)active.splice(old,1);
        else if(fx==='footprint' || fx==='chip' || fx==='flare')return;
        else active.shift();
      }
      active.push({ ...e, fx, sound, age: 0, life: life[fx] || 0.54 });
    },
    frame(camera, dt, trace, frame, arrows, overhead=false, lit=null, held=false) {
      if (!active.length && !lit && (!arrows?.length || reduced)) { mesh.visible = false; return; }
      const id = style(), technique=drawing();
      motif = artSet(technique)?.strike;
      paintSet = paints[technique];
      const moon = id === 'lunar', coast = id === 'coast';
      sky = moon ? violet : coast ? lagoon : plainSky;
      gold = moon ? mint : coast ? peach : plainGold;
      stroke = moon || coast;
      glimmer = moon ? mint : plainGold;
      if (motif) { sky=paintSet.edge;gold=paintSet.gold;glimmer=paintSet.flash; }
      right.set(1, 0, 0).applyQuaternion(camera.quaternion);
      up.set(0, 1, 0).applyQuaternion(camera.quaternion);
      const delivered = [];
      n = 0;
      if(!reduced && arrows) {
        alpha=.85;
        let count=0;
        for (const ar of arrows)if(ar.stuck<0 && !ar.done) {
          battle.flight(ar,overhead);
          if(++count>=16)break;
        }
      }
      if (lit) blaze(lit, dt);
      for (let i = active.length - 1; i >= 0; i--) {
        const q = active[i];
        const first = n;
        paint(q,overhead);
        if (q.seq != null && n > first) {
          delivered.push({ seq: q.seq, frame, fx: q.fx, subject: q.subject,
            ...(motif ? { motif } : {}),
            target: q.target ?? null, sound: q.sound,
            ...(q.fx === 'sparks' ? { contact: q.at, body: q.body } : {}),
            ...(q.fx === 'arc' ? { bladeSamples: q.samples.length } : {}) });
          q.seq = null;
        }
        if (!held || q.fx !== 'arc') q.age += dt;
        if (q.age >= q.life) active.splice(i, 1);
      }
      mesh.visible = n > 0;
      mesh.onAfterRender = () => {
        if (delivered.length) trace.rendered.push(...delivered.splice(0));
      };
      geo.setDrawRange(0, n);
      for (const attr of [pos, tint]) {
        attr.clearUpdateRanges(); attr.addUpdateRange(0, n * attr.itemSize); attr.needsUpdate = true;
      }
    },
  };
}
