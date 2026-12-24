// A body made of parts (SG.1, bodies.js 'made'): a game's own creature drawn from what its data says it is
// made of (plain shapes at their joints) and moved by code by the way it moves. Nothing here names a creature.
//
//   roll     the body turns over as it goes, by how far it went (a 'keep' part stays: a face in front)
//   fly      it hangs `hover` m up and bobs; its 'wing' parts beat (left and right mirrored)
//   scuttle  its 'leg' parts step in turns: every other leg together, the two sides out of step
//   any      a blow: a lunge forward; a blow taken: thrown back; down: over on its side (a flier drops)
//
// It reads the state the figure and the four-legged body read (the controller's anim: speed; the fight's
// anim.fight.pose) and has the same outside: { root, rig, tint, reset, update(anim, dt), state() }.
import * as THREE from 'three';

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;

export function geometryOf(p) {
  const s = p.size;
  if (p.shape === 'ball') return new THREE.SphereGeometry(s[0] / 2, 16, 12);
  if (p.shape === 'cyl') return new THREE.CylinderGeometry(s[0] / 2, s[0] / 2, s[1], 14);
  if (p.shape === 'cone') return new THREE.ConeGeometry(s[0] / 2, s[1], 14);
  return new THREE.BoxGeometry(s[0], s[1], s[2]);
}

// A soldier in a line-up, before the horn: on nobody's field yet, on its feet.
export const WAITING = { pose: 'idle', speed: 0, vy: 0, below: 0, fight: null };

/** Which of MADE_STATES (or 'gone') an anim shows. */
export function madeState(anim) {
  const f = anim.fight?.pose;
  if (f === 'gone') return 'gone';
  if (f === 'down') return 'down';
  if (f === 'swing' || f === 'heavy') return 'attack';
  if (['hurt', 'stagger', 'parried', 'knock'].includes(f)) return 'hurt';
  return (anim.speed || 0) > 0.3 ? 'move' : 'idle';
}

// A moving creature can have dozens of pieces bolted to the same bone.
// Keep the indexed positions and smooth normals (including seams). Bake
// one immutable surface per pivot and LOD, never a pose or a hit colour.
const rigidCache = new WeakMap();
function rigidGeometry(parts,key,pieces) {
  let variants=rigidCache.get(parts);
  if(!variants) rigidCache.set(parts,variants=new Map());
  if(variants.has(key)) return variants.get(key);
  const pos=[],normal=[],color=[],index=[];
  const v=new THREE.Vector3();
  for(const {joint,mesh} of pieces){
    const g=mesh.geometry, rgb=mesh.material.color;
    joint.updateMatrix(); mesh.updateMatrix();
    const matrix=joint.matrix.clone().multiply(mesh.matrix);
    const base=pos.length/3;
    for(let i=0;i<g.attributes.position.count;i++){
      v.fromBufferAttribute(g.attributes.position,i).applyMatrix4(matrix).toArray(pos,pos.length);
      v.fromBufferAttribute(g.attributes.normal,i).transformDirection(matrix).toArray(normal,normal.length);
      color.push(rgb.r,rgb.g,rgb.b);
    }
    for(let i=0;i<g.index.count;i++) index.push(base+g.index.getX(i));
  }
  const result=new THREE.BufferGeometry();
  for(const [name,array] of Object.entries({position:pos,normal,color}))
    result.setAttribute(name,new THREE.Float32BufferAttribute(array,3));
  result.setIndex(index);
  variants.set(key,result);
  return result;
}

/** body: a made body (bodies.js madeBody); opts: color (for parts that say none), scale. */
export function createMade(body, { color = '#c8ccd2', scale = 1, batch = false } = {}) {
  const root = new THREE.Group();
  const inner = new THREE.Group(); inner.scale.setScalar(scale); root.add(inner); // thrown back, lunging, down
  const lift = new THREE.Group(); inner.add(lift); // a flier's hover
  const r = body.collider.radius;
  const spinAt = new THREE.Group(); spinAt.position.y = r; lift.add(spinAt); // a roller turns about its middle
  const spin = new THREE.Group(); spin.position.y = -r; spinAt.add(spin);
  const mats = []; const wings = []; const legs = [];
  const spheres = [], grips=[];
  const rigid=new Map();
  let far=false, combined=false;
  for (const p of body.parts) {
    const m = new THREE.MeshLambertMaterial({ color: p.color || color }); mats.push(m);
    const joint = new THREE.Group(); joint.position.set(...p.at);
    if (p.turn) joint.rotation.set(p.turn[0] * DEG, p.turn[1] * DEG, p.turn[2] * DEG);
    const mesh = new THREE.Mesh(geometryOf(p), m); if (p.off) mesh.position.set(...p.off);
    mesh.userData.role = p.role;
    if (p.shape==='ball') spheres.push({mesh,full:mesh.geometry});
    joint.add(mesh);
    const parent=body.move === 'roll' && p.role !== 'keep' ? spin : lift;
    parent.add(joint);
    if(batch && (!p.role || p.role==='keep')){
      if(!rigid.has(parent)) rigid.set(parent,{pieces:[]});
      rigid.get(parent).pieces.push({joint,mesh});
    }
    const side = Math.sign(p.at[0]) || 1;
    if (p.role === 'weapon') grips.push({joint,at:p.at});
    if (p.role === 'wing') wings.push({ joint, side, base: joint.rotation.z });
    if (p.role === 'leg') legs.push({ joint, side, base: joint.rotation.clone(), n: legs.length });
  }
  const st = { t: 0, state: 'idle', roll: 0, step: 0, back: 0, lunge: 0, fall: 0, hover: body.move === 'fly' ? body.hover : 0 };
  let tintK = 0;
  return {
    root, rig: { root, mats, wings, legs, lift, grips }, made: true,
    state: () => st.state,
    // Only the tessellation of distant small round parts changes. Keep
    // joints, pigments, silhouettes, badges and combat volumes in place.
    detail(distance,separate=false) {
      const next = distance > (far ? 24 : 29) * scale;
      const combine=batch && !separate;
      if (next===far && combined===combine) return;
      combined=combine;
      far=next;
      for(const s of spheres) {
        if(far) s.low ??= new THREE.SphereGeometry(s.full.parameters.radius,9,7);
        s.mesh.geometry=far ? s.low : s.full;
      }
      for(const [parent,set] of rigid){
        if(set.pieces.length<2) continue;
        for(const {joint} of set.pieces) joint.visible=!combine;
        if(combine){
          const geom=rigidGeometry(body.parts,[color,far,parent===spin].join('/'),set.pieces);
          if(!set.mesh){
            const m=new THREE.MeshLambertMaterial({vertexColors:true});
            m.emissive.copy(mats[0].emissive);
            mats.push(m);
            set.mesh=new THREE.Mesh(geom,m);
            parent.add(set.mesh);
          }
          set.mesh.geometry=geom;
        }
        if(set.mesh) set.mesh.visible=combine;
      }
    },
    tint(hex, k) {
      if (k === tintK) return; tintK = k;
      const c = new THREE.Color(hex);
      for (const m of mats) m.emissive.copy(c).multiplyScalar(k);
    },
    reset() { Object.assign(st, { t: 0, state: 'idle', roll: 0, step: 0, back: 0, lunge: 0, fall: 0, hover: body.move === 'fly' ? body.hover : 0 }); },
    update(anim, dt, {motion}={}) {
      if (anim.freeze) dt = 0;
      st.t += dt;
      const s = madeState(anim); st.state = s;
      root.visible = s !== 'gone';
      if (s === 'gone') return;
      const v = anim.speed || 0;
      const ease = (now, want, rate) => now + (want - now) * (dt > 0 ? 1 - Math.exp(-rate * dt) : 0);
      // the way it goes
      if (body.move === 'roll' && s !== 'down') { st.roll += v * dt / Math.max(r, 0.1); spinAt.rotation.x = st.roll; }
      if (body.move === 'fly') {
        st.hover = ease(st.hover, s === 'down' ? 0.15 : body.hover, s === 'down' ? 4 : 2);
        lift.position.y = st.hover + (s === 'down' ? 0 : 0.1 * Math.sin(st.t * 3.1));
        const beat = s === 'down' ? 0.1 : 0.25 + 0.75 * Math.abs(Math.sin(st.t * (s === 'move' ? 15 : 10)));
        for (const w of wings) w.joint.rotation.z = w.base + w.side * beat;
      }
      if (legs.length) {
        st.step += dt * (s === 'move' ? Math.min(v, 4) * 2.2 : 0);
        for (const l of legs) {
          const ph = st.step * TAU + (l.n % 2) * Math.PI + (l.side < 0 ? Math.PI / 2 : 0);
          const go = s === 'move' ? 1 : 0;
          l.joint.rotation.y = l.base.y + go * 0.45 * Math.sin(ph);
          l.joint.rotation.z = l.base.z + go * l.side * 0.25 * Math.max(0, Math.cos(ph));
        }
        if (body.move === 'scuttle') lift.position.y = s === 'move' ? 0.02 * Math.abs(Math.sin(st.step * TAU * 2)) : 0;
      }
      // a blow, a blow taken, down
      if(motion){
        const {stroke,load,role,kick,charge}=motion;
        const gun=role==='archer' || role==='battery';
        // Blunt shield thrust, overhead cut, couched lance and bow recoil.
        const tilt=role==='rider'?charge*1.11+stroke*.43:gun?-.18*load-.09*kick:
          role==='shield'?.13*stroke:1.17*stroke;
        for(const {joint,at} of grips){
          joint.rotation.x=tilt-(motion.screen?.19:0)-.83*(motion.signal||0);
          joint.position.z=at[2]+.32*stroke+.25*charge-.23*kick;
          joint.position.y=at[1]+.2*load-.14*stroke+(motion.screen?.14:0)+.36*(motion.signal||0);
        }
        // The clothed version articulates the upper body separately.
        st.lunge=grips.length?stroke*.56:0;
      }else st.lunge = ease(st.lunge, s === 'attack' ? 1 : 0, s === 'attack' ? 16 : 6);
      st.back = ease(st.back, s === 'hurt' ? 1 : 0, s === 'hurt' ? 22 : 6);
      st.fall = ease(st.fall, s === 'down' ? 1 : 0, 6);
      inner.position.z = 0.35 * r * st.lunge - 0.3 * r * st.back;
      inner.rotation.x = 0.25 * st.lunge - 0.35 * st.back;
      inner.rotation.z = (body.move === 'roll' ? 0 : 1.4) * st.fall;
      if (body.move === 'roll') inner.scale.setScalar(scale * (1 - 0.6 * st.fall)); // a ball of snow down: a heap
    },
  };
}

/**
 * A still thing made of parts (SG.1: what a game puts on a line, the thing it keeps; modview.js draws it): the
 * same parts as a body; an 'aim' part turns to what the thing shoots at, a 'flame' part flickers and glows.
 * Returns { root, aims, flames, mats }.
 */
export function createThing(parts) {
  const root = new THREE.Group(); const aims = []; const flames = []; const mats = [];
  for (const p of parts) {
    const flame = p.role === 'flame';
    const m = flame ? new THREE.MeshBasicMaterial({ color: p.color || '#ff8a2a' }) : new THREE.MeshLambertMaterial({ color: p.color || '#9a8a7a' });
    mats.push(m);
    const joint = new THREE.Group(); joint.position.set(...p.at);
    if (p.turn) joint.rotation.set(p.turn[0] * DEG, p.turn[1] * DEG, p.turn[2] * DEG);
    const mesh = new THREE.Mesh(geometryOf(p), m); if (p.off) mesh.position.set(...p.off);
    joint.add(mesh); root.add(joint);
    if (p.role === 'aim') aims.push(joint);
    if (flame) flames.push(joint);
  }
  return { root, aims, flames, mats };
}
