// The named meshes in a kit have local origins (joints, trunk base, lantern socket, wall centre).
// Keep the node transform. gltfpack can share meshes and move quantization into a child node.
import * as T from 'three';
import { fitModel } from './props.js';

// A creator can supply a static model per kind. Box dimensions invert the scale in furnish().
// The exported work carries slot names, never network URLs or local paths.
export const SLOTS = {
  tree: ['broadleaf', [1 / 1.26, 1, 1 / 1.26]], rock: ['boulder', [1, 1, 1]],
  crate: ['crate', [1, 1, 1]], barrel: ['cask', [1, 1, 1]],
  cart: ['wagon', [1.6, 1.2, 2.6]], fence: ['rail', [4, 1, 0.15]],
};

// Preserve authored materials, embedded textures, relative transforms and the original instances.
// Stage the whole replacement first. A late file belongs to the cached style, not the active scene.
export async function replaceSlot(entry, slot, load) {
  if (!Object.hasOwn(SLOTS, slot)) return false;
  const [name, size] = SLOTS[slot];
  const batch = entry.batches.get(entry.kit[name]);
  if (!batch) return false;
  const { scene, bounds } = await load('assets/kit-' + slot + '.glb');
  if (!bounds.min.every((v, i) => Number.isFinite(v) && Number.isFinite(bounds.max[i]) && bounds.max[i] > v)) return false;
  const { scale, offset } = fitModel(bounds, size);
  const fit = new T.Matrix4().makeScale(...scale).setPosition(...offset);
  scene.updateMatrixWorld(true);
  const layer = new T.Group();
  scene.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    if (mesh.isSkinnedMesh || mesh.isInstancedMesh || mesh.morphTargetInfluences) throw Error('只支持静态摆设');
    const group = new T.InstancedMesh(mesh.geometry, mesh.material, batch.transforms.length);
    group.castShadow = group.receiveShadow = true;
    const local = fit.clone().multiply(mesh.matrixWorld);
    batch.transforms.forEach((xf, i) => group.setMatrixAt(i, xf.clone().multiply(local)));
    layer.add(group);
  });
  if (!layer.children.length) return false;
  layer.name = 'kit-' + slot;
  entry.root.add(layer);
  batch.group.visible = false;
  return true;
}

// A narrow, honey-coloured highlight on sunward contours. Keep Three's fog, shadows and hit tint.
// Sample lighting on the actual normals, before fog and the display pass.
const ramps = new Map();
// Its own code only decides how light falls on it, never its colour: under the lighting layer it is a plain colour (crowd.js).
const shaded = mat => { mat.userData.shadedOnly = true; return mat; };
function toon(id) {
  if (id === 'retro' || id === 'pixel') {
    // Retain colour in the shadowed half of a small face or helmet.
    const mat = new T.MeshLambertMaterial({ vertexColors: true });
    mat.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
        'outgoingLight = outgoingLight * .75 + diffuseColor.rgb * .37;\n#include <opaque_fragment>');
    };
    return shaded(mat);
  }
  if (!ramps.has(id)) {
    const levels = id === 'badlands' ? [9, 15, 16, 182, 194, 255] : id === 'ink' ? [44, 65, 126, 186, 202, 249] : [18, 18, 31, 192, 192, 255];
    const gradient = new T.DataTexture(Uint8Array.from(levels), levels.length, 1, T.RedFormat);
    gradient.magFilter = gradient.minFilter = T.NearestFilter;
    gradient.needsUpdate = true;
    ramps.set(id, gradient);
  }
  const mat = new T.MeshToonMaterial({ vertexColors: true, gradientMap: ramps.get(id) });
  mat.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float facing = max(0.,dot(normalize(vViewPosition),normal));
      float light = dot(normal,normalize(mat3(viewMatrix)*vec3(.64,.83,.44)));
      ${id === 'badlands' ? 'outgoingLight *= mix(vec3(.49,.63,.98),vec3(1.26,1.04,.77),step(.07,light)); outgoingLight += vec3(.68,.38,.12)*step(facing,.31)*step(.08,light);' :
        id === 'ink' ? 'outgoingLight *= mix(vec3(.80,.86,.96),vec3(1.08),smoothstep(-.13,.22,light));' :
        'outgoingLight *= mix(vec3(.77,.8,1.),vec3(1.18,1.13,1.07),step(.02,light)); outgoingLight += vec3(.63,.45,.21)*step(facing,.28)*step(.08,light);'}
      #include <opaque_fragment>
    `);
  };
  mat.customProgramCacheKey = () => 'drawing-' + id;
  return shaded(mat);
}

function enamel() {
  const mat = new T.MeshLambertMaterial({ vertexColors: true });
  mat.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float rim = 1. - max(0., dot(normalize(vViewPosition),normal));
      float lightSide = smoothstep(-.1,.76,dot(normal, normalize(mat3(viewMatrix)*vec3(.6,1.,.4))));
      outgoingLight += vec3(.83,.57,.27)*pow(rim,2.8)*lightSide;
      #include <opaque_fragment>
    `);
  };
  return shaded(mat);
}

export function partsOf(scene) {
  scene.updateMatrixWorld(true);
  const parts = Object.create(null);
  for (const node of scene.children) {
    const meshes = [];
    node.traverse(m => { if (m.isMesh) meshes.push(m); });
    const [m] = meshes;
    if (!node.name || meshes.length !== 1 || !m.geometry.attributes.color || !m.geometry.attributes.normal) continue;
    parts[node.name] = m;
  }
  return parts;
}

// Fit a newly built costume piece in its local space. The rig and all sockets stay at bind.
export function clearance(piece, socket) {
  if (socket === 'back') piece.position.z += 0.217;
  if (socket === 'hip') { piece.position.x += 0.082; piece.position.z -= 0.142; }
  if (socket === 'chest') piece.scale.set(1.05, 1, 1.23);
}

// Capture the bind transform now, not when a download finishes mid-swing.
/** fit: (bone) => a matrix about its joint, for a person of another build (folk.js). */
export function costume(rig, resident = false, tailor = null, fit = null) {
  const bones = new Set(rig.bodyMeshes.map(m => m.parent));
  // A person of another size is scaled at its root: what is worn stands in the figure's own space, so it scales too.
  rig.root.updateMatrixWorld(true);
  const transforms = [...bones].map(b => [b, b.matrixWorld.clone().invert().multiply(rig.root.matrixWorld)
    .multiply(new T.Matrix4().setPosition(rig.rest[b.name])).multiply(fit ? fit(b.name) : new T.Matrix4())]);
  const layers = new Map(), paints = new Map();
  let active, worn = '';
  // `body` is one person kept across kits: the kit then only paints it.
  // `outfit`: { id, cut(bone, part) }, the hero's clothes (outfits.js); one set of meshes is kept a drawing, for what is on now.
  return (kit, body = null, outfit = null) => {
    if (active) active.forEach(m => { m.visible = false; });
    // A partial skeleton would leave gaps between segments. Keep the previous procedural traveller.
    const cut = body && transforms.every(([b]) => body[b.name]) ? body : kit;
    const ready = kit && transforms.every(([b]) => cut[b.name]);
    rig.bodyMeshes.forEach(m => { m.visible = !ready; });
    if (!ready) return false;
    const key = cut === kit ? kit : kit.drawing || 'original';
    if (worn !== (outfit?.id || '')) {
      worn = outfit?.id || '';
      for (const meshes of layers.values()) meshes.forEach(m => m.removeFromParent());
      layers.clear();
    }
    if (!layers.has(key)) {
      if (!paints.has(key)) {
        const mat = kit.drawing ? toon(kit.drawing) : enamel();
        mat.emissive.copy(rig.mats[0].emissive); rig.mats.push(mat); paints.set(key, mat);
      }
      const mat = paints.get(key);
      layers.set(key, transforms.map(([b, local]) => {
        const part = (resident && kit['resident_' + b.name]) || cut[b.name];
        const custom = outfit?.cut(b.name, part) || tailor?.(b.name,kit.drawing);
        const m = new T.Mesh(custom || part.geometry, mat);
        m.castShadow = m.receiveShadow = true;
        m.matrixAutoUpdate = false;
        if(custom)m.matrix.copy(local);
        else m.matrix.multiplyMatrices(local, part.matrixWorld);
        b.add(m); return m;
      }));
    }
    active = layers.get(key);
    active.forEach(m => { m.visible = true; });
    return active[0].material;
  };
}

export function furnish(entry, kit, level, pieces) {
  const batches = new Map(), roofs = new Map(), xf = new T.Object3D();
  const mat = kit.drawing ? toon(kit.drawing) : new T.MeshLambertMaterial({ vertexColors: true });
  function place(part, [x, y, z], sx, sy, sz, yaw = 0) {
    if (!part) return;
    xf.position.set(x, y, z); xf.rotation.y = yaw; xf.scale.set(sx, sy, sz);
    xf.updateMatrix();
    if (!batches.has(part)) batches.set(part, []);
    batches.get(part).push(xf.matrix.clone());
  }
  const winter = level.theme?.weather === 'snow', rotors = new Map();
  const byId = new Map(level.solids.map(s => [s.id, s]));
  entry.propIds = new Set(entry.treeIds);
  for (const p of level.props || []) {
    const [w, h, d] = p.size;
    const yaw = p.yaw * Math.PI / 180;
    if (p.kind === 'tree') {
      const frozen=winter || entry.snowTrees?.has(p.id);
      const tree = frozen && kit.snowPine || kit.broadleaf;
      place(tree, p.at, w * 1.26, h, d * 1.26, p.at[0] * 0.67);
      if (kit.grove && !frozen) {
        const [x,y,z] = p.at;
        place(kit.grove, [x + .28, y, z - .21], 1.14, .83, 1.14, x);
      }
    } else if (p.kind === 'lantern' && kit.post && kit.lantern) {
      place(kit.post, p.at, 1, 1, 1);
      const [x, y, z] = p.sockets.light;
      place(kit.lantern, [x, y - 0.19, z], 0.57, 0.49, 0.57, yaw);
    } else if (p.kind === 'cart' && kit.wagon) {
      place(kit.wagon, p.at, w / 1.6, h / 1.2, d / 2.6, yaw);
    } else if (p.kind === 'rock' && kit.boulder) {
      place(kit.boulder, p.at, w, h, d, yaw);
    } else if (p.kind === 'bush' && kit.thicket) {
      place(kit.thicket, p.at, w, h, d, yaw);
    } else if (p.kind === 'fence' && kit.rail) {
      place(kit.rail, p.at, w / 4, h, d / 0.15, yaw);
    } else if (p.kind === 'crates' && kit.crate) {
      for (const part of p.parts) {
        const s = byId.get(part);
        place(kit.crate, s.at, ...s.half.map(a => a * 2), s.yaw);
      }
    } else if ((p.kind === 'barrels' || p.kind === 'barrel') && kit.cask) {
      for (const part of p.parts) {
        const s = byId.get(part);
        place(kit.cask, s.at, s.r * 2, s.h, s.r * 2);
      }
    } else continue;
    entry.propIds.add(p.id);
  }
  if (kit.lily && !winter) for (const lake of level.waters || []) {
    if (lake.tide) continue;
    const [x, , z] = lake.min, [u, v, w] = lake.max;
    for (let i = 0; i < 30; i++) {
      const a = i * 2.4, size = .36 + (i % 4) * .13;
      const px = (x+u) / 2 + Math.cos(a) * (u-x) * .4, pz = (z+w) / 2 + Math.sin(a) * (w-z) * .4;
      if (level.terrains?.some(t => t.heightAt(px,pz) < v - .08)) place(kit.lily, [px,v+.006,pz],size,size,size,a);
    }
  }
  for (const s of entry.replacements) {
    if (pieces[s.id] === 'crown') place(kit.maple, s.at, s.half[0] * 2.25, s.half[1] * 3, s.half[2] * 2.25, s.yaw);
    if (pieces[s.id] === 'chime') place(kit.lantern, s.at, s.r * 2.4, s.h * 2.15, s.r * 2.4, s.yaw);
  }
  // Travel can detach every house before the new district is mounted.
  // Retain just the per-look materials, bounded by peak simultaneous
  // residency, so releasing the last roof never evicts its shader.
  const houses=[], roofMaterials=[];
  for (const room of level.rooms || []) {
    const [roof, ridge] = room.roof.map(id => byId.get(id));
    if (!roof || roof.fn !== 'roof' || roof.shape !== 'box' || ridge?.fn !== 'roof') continue;
    if (kit.eaves) {
      entry.replacements.add(roof); entry.replacements.add(ridge);
    }
    const walls=[];
    // Dress only the solid wall sections. Doorway dimensions stay in the level.
    if(kit.panel) for (const s of level.solids) {
      if (s.fn !== 'wall' || s.shape !== 'box' || !s.id?.startsWith(room.id + '-wall-')) continue;
      const [a, h, b] = s.half;
      if (h < 1.3 || Math.min(a,b)!==0.175) continue;
      if(entry.stream) walls.push(s);
      else place(kit.panel,[s.at[0],s.at[1]+h,s.at[2]],Math.max(a,b),h/2,1,s.yaw+(b>a?Math.PI/2:0));
      entry.replacements.add(s);
    }
    function mountHouse(root) {
      if (walls.length) {
        const panel=new T.InstancedMesh(kit.panel.geometry,mat,walls.length);
        panel.castShadow=panel.receiveShadow=true;
        walls.forEach((s,i)=>{
          const [a,h,b]=s.half;
          xf.position.set(s.at[0],s.at[1]+h,s.at[2]);
          xf.rotation.y=s.yaw+(b>a?Math.PI/2:0);
          xf.scale.set(Math.max(a,b),h/2,1);
          xf.updateMatrix();
          panel.setMatrixAt(i,xf.matrix.multiply(kit.panel.matrixWorld));
        });
        root.add(panel);
      }
      if (!kit.eaves) return;
      const surface = roofMaterials.pop() || mat.clone();
      surface.opacity = 1; surface.depthWrite = true;
      const m = new T.Mesh(kit.eaves.geometry, surface);
      m.castShadow = m.receiveShadow = true;
      m.material.transparent = true;
      xf.position.fromArray(roof.at); xf.rotation.y = roof.yaw;
      xf.scale.set(room.w / 6, Math.min(room.d / 4, 1.1), room.d / 4); xf.updateMatrix();
      m.matrixAutoUpdate = false; m.matrix.multiplyMatrices(xf.matrix, kit.eaves.matrixWorld);
      roofs.set(roof.id, m); root.add(m);
      if (kit.pinwheel) {
        const pivot = new T.Group();
        const wheel = new T.Mesh(kit.pinwheel.geometry, m.material);
        wheel.matrixAutoUpdate = false; wheel.matrix.copy(kit.pinwheel.matrixWorld);
        pivot.position.set(1.04, 2.65, -2.49); pivot.add(wheel);
        const mount = new T.Group();
        mount.matrixAutoUpdate = false; mount.matrix.copy(xf.matrix);
        mount.add(pivot); root.add(mount);
        rotors.set(roof.id,{pivot,m});
      }
    }
    if(!entry.stream) mountHouse(entry.root);
    else {
      const radius=Math.hypot(room.w,room.d)*.5+1;
      let root;
      houses.push((eye,enter,exit)=>{
        const d=Math.hypot(eye.x-roof.at[0],eye.z-roof.at[2])-radius;
        if(!root && d<enter) {
          root=new T.Group();
          mountHouse(root);
          entry.root.add(root);
        } else if(root && d>=exit) {
          root.removeFromParent();
          for(const m of root.children) if(m.isInstancedMesh)m.dispose();
          if (roofs.has(roof.id)) roofMaterials.push(roofs.get(roof.id).material);
          roofs.delete(roof.id);
          rotors.delete(roof.id);
          root=null;
        }
      });
    }
  }
  if (houses.length) entry.houses=(eye,enter,exit=enter)=>{for(const show of houses)show(eye,enter,exit);};
  entry.roofCount=()=>roofs.size;
  if (kit.pinwheel) entry.spin = dt => {
    for (const { pivot, m } of rotors.values()) {
      pivot.visible = m.visible;
      pivot.rotation.z += dt * .53;
    }
  };
  entry.batches = new Map();
  for (const [part, mats] of batches) {
    const group = new T.InstancedMesh(part.geometry, mat, mats.length);
    // Tint only this kit instance. Other worlds and author-supplied replacements
    // keep their own vertex colours, even if they share the source asset.
    if (level.theme?.weather === 'snow' && [kit.broadleaf, kit.maple, kit.snowPine].includes(part) && part.geometry.attributes.color) {
      group.geometry = part.geometry.clone();
      const { color, normal } = group.geometry.attributes;
      for (let i = 0; i < color.count; i++) {
        if (color.getY(i) < color.getX(i) * 0.92) continue;
        const up = Math.min(1, Math.max(0, (normal.getY(i) + 0.14) * 1.35));
        color.setXYZ(i, 0.028 + 0.62 * up, 0.13 + 0.68 * up, 0.2 + 0.72 * up);
      }
    }
    group.castShadow = group.receiveShadow = true;
    if (part === kit.thicket) {
      // A hiding volume still needs to let the player see who stands behind it.
      group.material = new T.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.45, depthWrite: false });
      group.castShadow = false;
    }
    mats.forEach((m, i) => group.setMatrixAt(i, m.clone().multiply(part.matrixWorld)));
    entry.batches.set(part, { group, transforms: mats });
    entry.root.add(group);
  }
  entry.fade = (id, alpha) => {
    const roof = roofs.get(id);
    if (!roof) return;
    roof.material.opacity = alpha; roof.material.depthWrite = alpha > 0.98; roof.visible = alpha > 0.02;
  };
}
