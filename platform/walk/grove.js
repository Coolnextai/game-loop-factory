// Small, uninhabited clearing for comparing UI at the same camera positions.
// Everything beyond the path is scenery. No level or combat is generated here.
import * as T from 'three';
import { batch, cape, group, rod, shape } from './models.js';
import { getTarget } from './trip.js';

export function stag(scene) {
  const { x, z } = getTarget('deer');
  const root = group(scene, x, 0, z);
  root.rotation.y = 2.22;
  const fur = 0xffce89, white = 0xfff4cf, chestnut = 0xa85c31;
  const body = group(root);
  shape(body, 'round', fur, 0, .77, .02, .285, .319, .592);
  shape(body, 'round', white, 0, .665, -.13, .264, .25, .438);
  shape(body, 'gem', white, 0, .945, .592, .115, .207, .132, .74);
  for (const s of [-1, 1]) {
    for (const d of [-1, 1]) {
      const a = s * .154, b = d * .348;
      shape(body, 'round', fur, a, .58, b, .105, .257, .13);
      rod(body, chestnut, [a, .083, b], [a, .52, b + d * .024], .05);
      shape(body, 'trunk', 0x4b3637, a, .059, b - .009, .074, .102, .082);
      shape(body, 'tube', white, a, .218, b, .053, .071, .057);
    }
    for (let i = 0; i < 6; i++) {
      shape(body, 'round', white, .254 * s, .793 + (i % 2) * .083, (i - 2) * .081, .028, .029, .042);
    }
  }
  batch(body);
  const face = group(root, 0, .82, -.326);
  shape(face, 'trunk', fur, 0, .218, -.113, .212, .495, .211, -.48);
  shape(face, 'tube', 0x238880, 0, .214, -.123, .203, .105, .212, -.48);
  shape(face, 'gem', 0xffbc48, 0, .055, -.312, .062, .104, .048);
  shape(face, 'round', fur, 0, .46, -.258, .222, .243, .292);
  shape(face, 'round', white, 0, .377, -.461, .145, .13, .211);
  shape(face, 'round', 0x462433, 0, .391, -.65, .089, .061, .054);
  shape(face, 'gem', white, 0, .58, -.49, .059, .128, .045, .42);
  for (const s of [-1, 1]) {
    shape(face, 'round', 0x322637, s * .179, .476, -.415, .041, .059, .044);
    shape(face, 'round', white, s * .198, .499, -.444, .016, .017, .017);
    shape(face, 'gem', fur, s * .245, .562, -.153, .235, .101, .091, 0, .16 * s, s * .392);
    shape(face, 'gem', 0xe08160, s * .263, .569, -.197, .153, .055, .062, 0, .16 * s, s * .405);
    rod(face, chestnut, [s * .116, .631, -.178], [s * .278, .866, -.044], .037, .028);
    rod(face, 0xe7aa51, [s * .277, .861, -.043], [s * .251, 1.038, -.1], .026, .016);
    rod(face, 0xffcb67, [s * .209, .771, -.087], [s * .155, .947, -.182], .026, .018);
    rod(face, 0xe7aa51, [s * .277, .857, -.046], [s * .38, .977, .022], .02, .012);
    shape(face, 'leaf', 0x52ba77, s * .335, .982, -.08, .053, .119, .048, 0, 0, -s * .84);
  }
  batch(face);
  const muzzle = new T.Vector3();
  return { root, facePoint: () => face.localToWorld(muzzle.set(0, .39, -.695)), pose(t, well) {
    face.rotation.x = (well ? -.075 : -.48) + .062 * Math.sin(t * 1.6);
    face.rotation.y = .147 * Math.sin(t * .87);
  } };
}

export function pickups(scene) {
  const shrub = getTarget('fruit'), perch = getTarget('wind');
  const plant = group(scene, shrub.x, 0, shrub.z);
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4, v = .29 + (i % 3) * .067;
    const leaf = group(plant); leaf.rotation.y = a;
    shape(leaf, 'leaf', [0x357746, 0x83b947, 0x53a54c, 0xc7d347][i % 4], 0, v * .75, v * .44, .126, v * .93, .076, .55 + .08 * (i % 5));
  }
  rod(plant, 0x648342, [0, 0, 0], [0, .812, 0], .033);
  batch(plant);
  const fruit = group(scene, shrub.x, .737, shrub.z);
  shape(fruit, 'round', 0xff4521, 0, .011, 0, .181, .205, .176);
  shape(fruit, 'round', 0xffc458, -.066, .087, .131, .047, .054, .046);
  shape(fruit, 'leaf', 0x8eca4a, .091, .214, .02, .079, .162, .059, -.18, .1, -1.12);
  shape(fruit, 'leaf', 0xffce53, -.057, .218, .018, .058, .122, .04, .48, 0, .6);
  batch(fruit);
  const rack = group(scene, perch.x, 0, perch.z);
  for (const s of [-1, 1]) {
    rod(rack, 0x905534, [s * .47, 0, 0], [s * .46, 1.51, 0], .056);
    shape(rack, 'rock', 0x797862, s * .485, .097, 0, .192, .181, .208);
    shape(rack, 'tube', 0xf8c466, s * .46, 1.22, 0, .065, .131, .063);
  }
  rod(rack, 0x6d4930, [-.665, 1.314, 0], [.665, 1.314, 0], .059);
  batch(rack);
  const wind = group(scene, perch.x, 1.027, perch.z);
  wind.scale.setScalar(1.236); cape(wind, true);
  return { wind, fruit, plant, rack };
}

function pine(g, x, y, z, h, shades) {
  const tree = group(g, x, y, z);
  tree.scale.setScalar(h);
  shape(tree, 'trunk', 0x644127, 0, .22, 0, .04, .51, .04);
  for (let k = 0; k < 4; k++) {
    const width = .273 - k * .043;
    shape(tree, 'cone', shades[k], 0, .39 + k * .155, 0, width, .405 - .026 * k, width, 0, k * .68, .024 * k);
  }
  return tree;
}
const evergreens = [
  [0x165244, 0x246947, 0x3c8652, 0x76aa51],
  [0x14464a, 0x13564a, 0x226758, 0x48915e],
  [0x31593c, 0x557a39, 0x749e46, 0xa9b646],
];
export function grove(scene) {
  let seed = 58;
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const choose = (a) => a[Math.floor(rand() * a.length)];
  const cover = [];
  const land = group(scene);
  const distant = group(scene);
  // Water, a bend in the valley, and the place where the path slopes down.
  shape(distant, 'box', 0x38afae, 0, -.56, 0, 84, .16, 90);
  for (let i = 0; i < 148; i++) {
    const x = rand() * 36 - 18; const z = rand() * 29 - 19;
    shape(distant, 'leaf', choose([0x8edfd2, 0xffefbb, 0x57cdc8]), x, -.467, z, .14 + .94 * rand(), .011, .025 + rand() * .06);
  }
  for (let i = 0; i < 54; i++) {
    const a = i * 2.4; const r = 46 + 19 * rand();
    const h = 2.8 + 8.1 * rand();
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    shape(distant, 'rock', choose([0x487982, 0x456982, 0x6f9093]), x, -2, z, 8 + 8 * rand(), h, 11, .085, a, .18);
    if (h > 8.9) shape(distant, 'cone', 0xf9f4de, x - 2.45, h * .7, z + 1, 5.2, h * .54, 6, .03, a, .13);
  }
  for (let i = 0; i < 44; i++) {
    const a = i * .21; const r = 21 + 5.5 * rand();
    const x = r * Math.cos(a), z = r * Math.sin(a);
    const h = .5 + .9 * rand();
    shape(distant, 'rock', choose([0x4c7766, 0x427963, 0x78a952]), x, -.6, z, 5.4, h, 5.3);
    for (let k = 0; k < 3; k++) pine(distant, x + (rand() - .5) * 5, .35, z + (rand() - .5) * 4, 1.2 + 2.3 * rand(), choose(evergreens));
  }
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4;
    shape(distant, 'rock', 0xfff5df, Math.cos(a) * 51, 9 + 6 * rand(), Math.sin(a) * 51, 5 + 7 * rand(), 1 + 2 * rand(), 6);
  }
  batch(distant, false);

  // One open strip of turf. Local detail follows the bare patches of the path.
  shape(land, 'box', 0x8dac4f, .9, -.38, 1.1, 15.2, .739, 18.1);
  const pathX = (z) => -.5 + .32 * Math.sin(z * .75) + Math.min(0, 1 + z * .46);
  for (let i = 0; i < 70; i++) {
    const z = -7.49 + i / 4;
    shape(land, 'tube', choose([0xdfb573, 0xe5ba79, 0xe0b371]), pathX(z) + .25 * (rand() - .5), -.025, z, 1.12 + rand() * .55, .05, .69, 0, rand() * .22);
  }
  for (let i = 0; i < 340; i++) {
    const z = rand() * 16.8 - 7.56, x = pathX(z) + (rand() - .5) * 3.7;
    const w = .029 + rand() ** 2 * .13;
    shape(land, 'rock', choose([0xc49868, 0xe4c78e, 0xf1d091, 0xb08d62]), x, .005, z, w * 1.44, .016 + w * .1, w, 0, rand() * 3);
  }
  for (let i = 0; i < 3400; i++) {
    const z = rand() * 17.8 - 7.87, x = rand() * 14.8 - 6.48;
    const d = Math.abs(x - pathX(z));
    if (d < 1.17 + rand() * .32) continue;
    const s = .5 + rand() * .76;
    if (rand() < .15) shape(land, 'rock', choose([0x9eb655, 0xa5bc54, 0x789944, 0x9fb856]), x, -.03, z, .48 * s, .04 + rand() * .05, .31 * s);
    const col = choose([0x72a241, 0x4f963b, 0xb2c841, 0xcadc4f, 0x648c35]);
    for (const sign of [-1, 1]) shape(land, 'blade', col, x + sign * .05, .048 * s, z, .034 * s, .21 * s, .035, rand() * .45, 0, sign * -.46);
    if (rand() < .085) {
      const h = .24 * s, c = choose([0xffb925, 0xffefa5, 0xffebe8, 0xff9b65, 0xb694ed]);
      shape(land, 'blade', 0x60833a, x, h * .5, z, .017, h, .017);
      shape(land, 'rock', c, x, h, z, .061, .045, .061);
      shape(land, 'gem', 0xffca3b, x, h + .04, z, .032, .021, .032);
    }
  }
  for (let i = 0; i < 108; i++) {
    const z = rand() * 18 - 7.85;
    const x = rand() > .54 ? 6.5 + 1.4 * rand() : -6.75 + .86 * rand();
    const r = .23 + rand() * .72;
    shape(land, 'rock', choose([0x777c65, 0x887861, 0x616b66]), x, -.111, z, r, r * .76, r * .82, .12, 3 * rand());
    if (rand() < .48) shape(land, 'rock', 0x79973f, x, r * .33, z, r * .905, r * .386, r * .797);
  }
  for (const [x, z, h] of [[-5.95, -6.9, 6.5], [-4.7, -7.3, 4.8], [6.25, -4.68, 7.4],
    [6.05, -.4, 5], [3.23, -7.4, 5.9], [4.8, -6.8, 8.9], [1.35, -7.75, 3.75], [-6.26, 7.3, 4.2], [5.41, 8.2, 6.7]]) {
    const pineTree = pine(scene, x, 0, z, h, choose(evergreens));
    batch(pineTree);
    cover.push({ object: pineTree, radius: h * .265 + .39 });
  }
  // Saffron canvas tent and the poles that carry it.
  const camp = group(scene, 3.03, .02, -6.18); camp.rotation.y = -.45;
  for (const side of [-1, 1]) {
    shape(camp, 'box', side < 0 ? 0xe99737 : 0xf6b954, side * .81, 1.11, 0, .09, 2.74, 2.42, 0, 0, .63 * side);
    rod(camp, 0x704627, [side * 1.71, 0, 1.21], [-side * .17, 2.49, 1.21], .068);
    rod(camp, 0xffdb7d, [side * 1.45, 0, 1.225], [-side * .07, 2.18, 1.23], .067);
  }
  shape(camp, 'cone', 0x70391e, 0, 1.01, -.28, 1.28, 2.25, .89);
  shape(camp, 'box', 0xffac34, 0, .422, .791, .19, .36, .19);
  rod(camp, 0x5e392c, [0, 2.29, -1.68], [0, 2.29, 1.58], .066);
  // A jetty pointing at the far shore.
  for (let i = 0; i < 10; i++) {
    const z = -7.88 - i * .402;
    shape(land, 'box', i % 2 ? 0xa06338 : 0xb27b4c, -2.78, -.04, z, 2.53, .134, .38);
    if (i % 3 === 0) for (const s of [-1, 1]) {
      shape(land, 'trunk', 0x794328, -2.78 + s * 1.119, .06, z, .118, 1.24, .118);
      shape(land, 'tube', 0xf4ce8e, -2.78 + s * 1.119, .528, z, .101, .091, .101);
    }
  }
  batch(camp);
  cover.push({ object: camp, radius: 1.95 });
  batch(land);

  // Hide only trees or canvas between the focus and the camera. Keeping each
  // in its own batch avoids dropping the whole landscape at the edge of camp.
  return (focus, camera) => {
    const dx = camera.x - focus.x, dz = camera.z - focus.z;
    for (const { object, radius } of cover) {
      const x = object.position.x - focus.x, z = object.position.z - focus.z;
      const t = Math.min(1, (x * dx + z * dz) / (dx * dx + dz * dz));
      object.visible = t < 0 || Math.hypot(x - dx * t, z - dz * t) > radius;
    }
  };
}
