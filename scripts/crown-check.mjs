// Shoots level rays at a tree and at the solid crown it stands for. `air` is the share stopped where
// nothing is drawn, `leaf` the share that passes through leaves.
import * as T from 'three';
import { CROWN } from '../src/act/props.js';
import { SPREAD } from '../src/act/crown.js';

export const LIMIT = { air: .2, leaf: .1 };
export function crownFit(geometry, shots = 900) {
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const mesh = new T.Mesh(geometry, new T.MeshBasicMaterial({ side: T.DoubleSide })), ray = new T.Raycaster(), from = new T.Vector3(), to = new T.Vector3();
  let air = 0, leaf = 0, all = 0;
  for (let i = 0; i < shots; i++) {
    const a = rnd() * 6.283, off = (rnd() * 2 - 1) * .72, y = .34 + rnd() * .8, wide = Math.abs(off);
    to.set(Math.cos(a), 0, Math.sin(a)); ray.set(from.set(-to.x * 3 - to.z * off, y, -to.z * 3 + to.x * off), to);
    const solid = CROWN.some(([lo, hi, r]) => y > lo && y < hi && wide < r / SPREAD), seen = wide > .1 || y > CROWN[0][0] ? ray.intersectObject(mesh).length > 0 : solid;
    if (solid || seen) all++; if (solid && !seen) air++; if (seen && !solid) leaf++;
  }
  geometry.computeBoundingBox();
  return { air: air / all, leaf: leaf / all, top: geometry.boundingBox.max.y };
}
export function checkCrown(geometry, name) {
  const f = crownFit(geometry);
  if (f.air > LIMIT.air || f.leaf > LIMIT.leaf || Math.abs(f.top - 1) > .05)
    throw Error(`${name} 和树冠碰撞对不上：空挡 ${(f.air * 100).toFixed(0)}%（最多 ${LIMIT.air * 100}%），穿叶 ${(f.leaf * 100).toFixed(0)}%（最多 ${LIMIT.leaf * 100}%），树顶 ${f.top.toFixed(2)}（应为 1）`);
  return f;
}
