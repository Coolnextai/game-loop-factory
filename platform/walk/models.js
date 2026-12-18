// Original low-poly study models. Units are metres. Shared primitives let us
// instance the meadow and all rigid decorations without external files.
import * as T from 'three';

const geo = {
  box: new T.BoxGeometry(), rock: new T.DodecahedronGeometry(1),
  round: new T.SphereGeometry(1, 10, 8), gem: new T.OctahedronGeometry(1),
  trunk: new T.CylinderGeometry(.75, 1, 1, 9), tube: new T.CylinderGeometry(1, 1, 1, 12),
  skirt: new T.CylinderGeometry(.56, 1, 1, 12), cone: new T.ConeGeometry(1, 1, 9),
  leaf: new T.OctahedronGeometry(1), blade: new T.ConeGeometry(1, 1, 3),
};
const paint = new Map();
function material(color) {
  if (!paint.has(color)) paint.set(color, new T.MeshLambertMaterial({ color, flatShading: true }));
  return paint.get(color);
}
export function group(parent, x = 0, y = 0, z = 0) {
  const part = new T.Group();
  part.position.set(x, y, z); parent.add(part);
  return part;
}
export function shape(parent, type, color, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
  const obj = new T.Mesh(geo[type], material(color));
  obj.position.set(x, y, z);
  obj.scale.set(w, h, d);
  obj.rotation.set(rx, ry, rz);
  parent.add(obj);
  return obj;
}
const up = new T.Vector3(0, 1, 0);
export function rod(parent, color, a, b, radius, end = radius) {
  const axis = new T.Vector3().fromArray(b).sub(new T.Vector3().fromArray(a));
  const p = shape(parent, radius === end ? 'tube' : 'trunk', color,
    ...a.map((v, i) => (v + b[i]) / 2), radius, axis.length(), radius);
  p.quaternion.setFromUnitVectors(up, axis.normalize());
  return p;
}
// Batch only the rigid subtree. Skirts, limbs and antlers move about their
// own pivots, so no camera orientation is baked into any of the actors.
export function batch(root, casts = true) {
  root.updateWorldMatrix(true, true);
  const local = root.matrixWorld.clone().invert();
  const all = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (!all.has(o.geometry)) all.set(o.geometry, []);
    all.get(o.geometry).push(o);
  });
  root.clear();
  for (const [geometry, objects] of all) {
    const mesh = new T.InstancedMesh(geometry, material(0xffffff), objects.length);
    objects.forEach((o, i) => {
      mesh.setMatrixAt(i, new T.Matrix4().multiplyMatrices(local, o.matrixWorld));
      mesh.setColorAt(i, o.material.color);
    });
    mesh.castShadow = casts; mesh.receiveShadow = true;
    root.add(mesh);
  }
}

const leather = 0x683527, ink = 0x24313b, gold = 0xffbb4a, cream = 0xffe9b0;
export function cape(root, blue) {
  const collar = blue ? 0x205671 : 0xa23b22;
  const cloth = blue ? 0x279899 : 0xed7024;
  shape(root, 'skirt', cloth, 0, 0, 0, .405, .51, .277, -.12);
  shape(root, 'tube', blue ? 0x92f9d8 : 0xffcf57, 0, -.251, .03, .406, .04, .28, -.12);
  shape(root, 'round', collar, 0, .17, -.012, .332, .106, .249);
  shape(root, 'tube', cloth, 0, .235, 0, .225, .12, .208);
  for (const s of [-1, 1]) {
    shape(root, 'gem', gold, s * .14, .155, -.214, .035, .048, .023);
    shape(root, 'box', collar, s * .05, -.052, -.2, .025, .48, .045, .20, 0, s * .13);
  }
  shape(root, 'gem', gold, 0, -.086, .24, .12, .14, .038);
  shape(root, 'gem', collar, 0, -.086, .26, .078, .099, .033);
  batch(root);
}

export function ranger(scene) {
  const root = group(scene);
  const hips = group(root, 0, .79, 0);
  const top = group(hips);
  const shirt = group(top);
  shape(shirt, 'skirt', 0x176060, 0, .12, 0, .292, .53, .217);
  shape(shirt, 'tube', leather, 0, .1, 0, .255, .085, .196);
  shape(shirt, 'box', gold, 0, .104, -.197, .095, .071, .028);
  shape(shirt, 'box', leather, .249, .064, -.08, .093, .16, .19);
  const capes = [false, true].map((blue) => { const c = group(top, 0, .28, 0); cape(c, blue); return c; });
  const head = group(top, 0, .763, -.034);
  const skin = 0xffbe86;
  shape(head, 'round', skin, 0, 0, -.027, .25, .252, .244);
  shape(head, 'round', 0x3d272b, 0, .054, .032, .276, .285, .27);
  for (const s of [-1, 1]) {
    shape(head, 'round', skin, s * .244, -.018, 0, .054, .08, .041);
    shape(head, 'round', ink, s * .099, -.036, -.257, .02, .034, .015);
    shape(head, 'gem', 0x40262b, s * .205, .065, -.145, .078, .163, .083, 0, 0, s * .24);
    shape(head, 'gem', gold, s * .247, -.083, -.028, .02, .033, .024);
    shape(head, 'box', 0x512c27, s * .103, .031, -.252, .091, .018, .02, 0, -s * .36, s * .05);
  }
  shape(head, 'round', 0x612e27, 0, -.133, -.237, .041, .009, .008);
  // Wide straw brim, coloured ribbon and a feather on the trail side.
  shape(head, 'tube', 0xa35021, 0, .122, .005, .455, .032, .446, -.065);
  shape(head, 'cone', 0xf3b957, 0, .244, 0, .457, .238, .448, -.065);
  shape(head, 'trunk', 0xf2b868, 0, .288, 0, .241, .187, .226);
  shape(head, 'tube', 0x215767, 0, .262, 0, .239, .079, .225);
  shape(head, 'leaf', 0x48d9c8, .25, .384, .035, .072, .194, .038, .36, 0, -.48);
  shape(head, 'gem', gold, .239, .263, .047, .039, .06, .049);
  batch(head);
  // Backpack, rolled blanket and brass buckles.
  shape(shirt, 'box', leather, 0, .235, .265, .383, .43, .194, .09);
  shape(shirt, 'box', 0xb7602d, 0, .241, .349, .317, .324, .084);
  shape(shirt, 'tube', cream, 0, .463, .293, .089, .516, .089, 0, 0, Math.PI / 2);
  shape(shirt, 'box', 0xeb9034, 0, .315, .393, .337, .137, .028);
  for (const s of [-1, 1]) {
    shape(shirt, 'tube', leather, s * .144, .463, .293, .094, .045, .094, 0, 0, Math.PI / 2);
    shape(shirt, 'box', leather, s * .095, .255, .412, .043, .202, .015);
    shape(shirt, 'box', gold, s * .095, .213, .428, .047, .039, .015);
  }
  batch(shirt);
  const knife = group(hips, -.301, .01, .039);
  rod(knife, 0x392829, [0, .076, -.11], [0, -.307, .218], .048);
  rod(knife, gold, [0, -.27, .18], [0, -.318, .226], .052);
  rod(knife, gold, [0, .01, -.182], [0, .14, -.03], .024);
  rod(knife, leather, [0, .076, -.11], [0, .192, -.204], .035);
  batch(knife);
  const limbs = [-1, 1].map((s) => {
    const arm = group(top, s * .269, .383, 0);
    shape(arm, 'trunk', 0x285151, s * .048, -.17, 0, .092, .332, .092, 0, 0, s * .24);
    shape(arm, 'tube', leather, s * .084, -.354, -.047, .074, .188, .075, .43);
    shape(arm, 'round', skin, s * .084, -.475, -.099, .072, .099, .073);
    const leg = group(hips, s * .124, 0, 0);
    shape(leg, 'tube', ink, 0, -.189, 0, .105, .40, .113);
    const shin = group(leg, 0, -.36, 0);
    shape(shin, 'tube', leather, 0, -.194, .015, .084, .335, .088);
    shape(shin, 'tube', 0xa45a31, 0, -.103, .015, .095, .067, .099);
    shape(shin, 'box', 0x4f312a, 0, -.35, -.048, .194, .148, .31);
    shape(shin, 'box', ink, 0, -.408, -.048, .197, .051, .321);
    return { arm, leg, shin, s };
  });
  root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  let step = 0;
  const face = new T.Vector3();
  return { root, facePoint: () => head.localToWorld(face.set(0, -.11, -.24)), pose(t, ds, worn) {
    step += ds * 4.3;
    const walking = ds > .0001;
    const swing = walking ? Math.sin(step) : 0;
    hips.position.y = .79 + (walking ? .045 * Math.abs(Math.cos(step)) : 0);
    top.position.y = .012 * Math.sin(t * 2.3);
    top.rotation.y = swing * .11;
    head.rotation.y = walking ? 0 : .1 * Math.sin(.81 * t);
    for (const { s, arm, leg, shin } of limbs) {
      leg.rotation.x = swing * s * .59;
      shin.rotation.x = walking ? -.52 * Math.max(0, s * Math.cos(step)) : 0;
      arm.rotation.x = .12 - s * swing * .51;
    }
    capes[0].visible = worn.body === 'sun';
    capes[1].visible = worn.body === 'wind';
    knife.visible = !!worn.weapon;
  } };
}
