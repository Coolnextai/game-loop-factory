// A character's model from the asset list (样板关 SQ.10; the user: "如果要改各种不同的人物模型和动作，我们怎么增加
// 这些东西"). Like a prop's (props.js), a character kind gets its model by data alone: one line in
// assets/manifest.json, keyed "char:<kind>" (kinds.js CHARS):
//
//   "char:dog": { "model": "assets/dog.gltf", "height": 0.62, "yaw": 0,
//                 "clips": { "idle": "Idle", "patrol": "Walk", "chase": "Run", "lunge": "Bite", ... } }
//
//   model    a glTF file under assets/, with its own clips (a skinned mesh or plain parts)
//   height   how tall it stands, in m (scaled to it; the kind's body says how tall it collides: kinds.js)
//   yaw      degrees between the model's own front and +z
//   clips    the role's states (kinds.js ROLES) to the model's clip names; a state not listed plays the
//            model's idle (and the debug tag says 【占位】)
//
// The collider, the sockets, the states and the blows' timings stay as they are: play reads only those.
import * as THREE from 'three';

export const charAsset = (manifest, kind) => {
  const a = manifest?.[`char:${kind}`];
  return a && typeof a.model === 'string' ? { model: a.model, height: a.height || null, yaw: a.yaw || 0, clips: a.clips || {} } : null;
};

/** The model's clip for a state: { name, placeholder } (the idle where the state has none), or null. */
export function charClip(asset, state, names) {
  const has = (n) => n && names.includes(n);
  if (has(asset.clips[state])) return { name: asset.clips[state], placeholder: false };
  const idle = [asset.clips.idle, 'Idle', 'idle'].find(has) || names[0];
  return idle ? { name: idle, placeholder: true } : null;
}

/** Scale and lift to stand a model of these bounds `height` m tall with its feet on the ground. */
export function fitChar(bounds, height) {
  const h = bounds.max[1] - bounds.min[1];
  const k = height && h > 1e-6 ? height / h : 1;
  return { scale: k, lift: -bounds.min[1] * k };
}

/**
 * A character's model: { root, play(state, dt), clip } from a loaded glTF ({ scene, animations }, the scene
 * already cloned for this character). play() cross-fades to the state's clip (0.2 s) and advances it.
 */
export function createCharModel(gltf, asset, bounds) {
  const root = new THREE.Group();
  const { scale, lift } = fitChar(bounds, asset.height);
  const inner = gltf.scene; inner.scale.setScalar(scale); inner.position.y = lift; inner.rotation.y = (asset.yaw || 0) * Math.PI / 180;
  root.add(inner);
  const mixer = new THREE.AnimationMixer(inner);
  const names = (gltf.animations || []).map((c) => c.name);
  const actions = new Map();
  let cur = null; let curName = null; let last = null;
  const actionOf = (name) => {
    if (!actions.has(name)) actions.set(name, mixer.clipAction(gltf.animations.find((c) => c.name === name)));
    return actions.get(name);
  };
  return {
    root, mixer,
    /** The clip it plays now: { name, placeholder } or null (a model with no clips). */
    get clip() { return last; },
    play(state, dt) {
      const c = charClip(asset, state, names);
      last = c;
      if (c && c.name !== curName) {
        const next = actionOf(c.name); next.reset().play();
        if (cur) cur.crossFadeTo(next, 0.2, false);
        cur = next; curName = c.name;
      }
      mixer.update(dt);
    },
  };
}
