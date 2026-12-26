// One piece of gear by itself, drawn from the very model the hero wears (gear.js, temper.js): on the smith's anvil, on
// the stand in the bag. Small pixels with a dark line round them, so it sits in a page as the game's own drawing.
import * as T from 'three';
import { dressPart } from './finery.js';
import { coatOf } from './outfits.js';
import { gradedBlade } from './pixel-art.js';
import { boxed, longAxis, loose, shineOf, tempered, tierable } from './temper.js';

export function gearModel(L, drawing, blade = null, rest = null) {
  const g = new T.Group(), mat = new T.MeshLambertMaterial({ vertexColors: true }), own = [];
  if (L.coat && rest) { // a coat drawn in full (outfits.js)
    for (const { geometry, at } of coatOf(L.coat, rest)) { const m = new T.Mesh(geometry, mat); m.position.set(...at); g.add(m); }
    return { root: g, dispose() { mat.dispose(); } };
  }
  const worked = L.tier != null && tierable(L.id);
  const add = (geometry, shine, keep) => { g.add(new T.Mesh(geometry, mat)); if (!keep) own.push(geometry); if (shine) { g.add(shine); if (!keep) own.push(shine.geometry); } };
  if (L.id === 'blade' && blade && !L.color) {
    const it = worked ? gradedBlade(blade, L.tier) : null;
    if (it) add(it.geometry, it.shine?.clone(), true);
    else { blade.updateWorldMatrix?.(true, false); add(loose(blade.geometry, blade.matrixWorld)); }
  } else {
    let geometry = (drawing && dressPart(drawing, L)) || boxed(L.parts), shine = null;
    if (worked) { const plain = geometry; geometry = tempered(plain, L.id, L.tier); plain.dispose(); shine = shineOf(L.id, L.tier, geometry); }
    add(geometry, shine);
  }
  if (L.string) { // a bow by itself is strung
    const [tip, back] = L.string, cord = new T.CylinderGeometry(.007, .007, tip * 2, 4).rotateX(Math.PI / 2).translate(0, back, 0), m = new T.Mesh(cord, new T.MeshBasicMaterial({ color: '#f6e6c0' }));
    g.add(m); own.push(cord);
  }
  return { root: g, dispose() { for (const o of own) o.dispose(); mat.dispose(); } };
}

/** rest: the hero's joints at rest, for what is cut to them. */
export function createWeaponStage(renderer, rest = null) {
  const scene = new T.Scene(), seat = new T.Group(), spin = new T.Group(), lean = new T.Group();
  scene.add(lean); lean.add(spin); spin.add(seat);
  const cam = new T.OrthographicCamera(-1, 1, 1, -1, .05, 20); cam.position.set(0, 0, 8);
  const key = new T.DirectionalLight('#fff3da', 2.5), rim = new T.DirectionalLight('#bfe6ff', 1.7); key.position.set(-3, 5, 5); rim.position.set(4, -1, -2);
  scene.add(key, rim, new T.HemisphereLight('#ffffff', '#8f86b8', 1.5));
  let model = null, was = '', kitWas = null; const size = new T.Vector3(), box = new T.Box3(), targets = new Map();
  function put(L, kit) {
    const key = JSON.stringify([L.id, L.coat, L.tier, L.tint, L.trim, L.parts, kit?.drawing]);
    if (key === was && kitWas === kit) return;
    was = key; kitWas = kit; seat.clear(); model?.dispose();
    model = gearModel(L, kit?.drawing, kit?.pixelBlade, rest);
    // upright, its flat side to whoever looks: the long axis up, the thin one (x) toward the eye
    const weapon = tierable(L.id), long = weapon ? longAxis(L.id) : null;
    seat.rotation.set(0, 0, 0); seat.position.set(0, 0, 0); seat.scale.setScalar(1);
    const m = new T.Matrix4();
    if (long === 'y') m.makeBasis(new T.Vector3(0, 0, 1), new T.Vector3(0, 1, 0), new T.Vector3(-1, 0, 0));
    else if (long === 'z') m.makeBasis(new T.Vector3(0, 0, 1), new T.Vector3(1, 0, 0), new T.Vector3(0, 1, 0));
    else if (L.id === 'shield') m.makeBasis(new T.Vector3(0, 0, -1), new T.Vector3(0, 1, 0), new T.Vector3(1, 0, 0));
    model.root.matrixAutoUpdate = false; model.root.matrix.copy(m); seat.add(model.root); seat.updateMatrixWorld(true);
    lean.rotation.set(0, 0, 0); spin.rotation.set(0, 0, 0); spin.position.set(0, 0, 0); lean.updateMatrixWorld(true);
    box.setFromObject(model.root, true); box.getSize(size); const c = box.getCenter(new T.Vector3()); seat.position.set(-c.x, -c.y, -c.z);
  }
  /**
   * Draws it on `canvas`, w by h small pixels. lying: along the picture, tip to the right; else it stands, turned
   * `turn` about itself and leaning `tilt`. fill: how much of the picture it takes.
   */
  return (canvas, L, kit, { w = 120, h = 150, lying = false, turn = 0, tilt = -.42, fill = .92, close = true, line = '#150f26' } = {}) => {
    put(L, kit);
    spin.rotation.y = lying ? 0 : turn; lean.rotation.z = lying ? -Math.PI / 2 : tilt;
    // a long shaft: its head is what there is to see
    const wide = Math.max(size.x, size.z), tall = close && size.y > 1.5 ? 1.02 : size.y, a = Math.abs(lying ? Math.PI / 2 : tilt), needW = Math.sin(a) * tall + Math.cos(a) * wide, needH = Math.cos(a) * tall + Math.sin(a) * wide;
    spin.position.y = -(size.y - tall) / 2;
    const half = Math.max(needH / 2, needW / 2 * h / w) / fill;
    cam.top = half; cam.bottom = -half; cam.right = half * w / h; cam.left = -cam.right; cam.updateProjectionMatrix();
    const id = w + 'x' + h;
    if (!targets.has(id)) { const t = new T.WebGLRenderTarget(w, h); t.texture.colorSpace = T.SRGBColorSpace; targets.set(id, { t, bytes: new Uint8Array(w * h * 4), image: new ImageData(w, h) }); }
    const { t, bytes, image } = targets.get(id), before = renderer.getRenderTarget(), alpha = renderer.getClearAlpha();
    try { renderer.setRenderTarget(t); renderer.setClearAlpha(0); renderer.clear(); renderer.render(scene, cam); renderer.readRenderTargetPixels(t, 0, 0, w, h, bytes); }
    finally { renderer.setRenderTarget(before); renderer.setClearAlpha(alpha); }
    const out = image.data, ink = line && line.match(/\w\w/g).map((v) => parseInt(v, 16)), on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && bytes[(y * w + x) * 4 + 3] > 90;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, o = ((h - 1 - y) * w + x) * 4;
      if (on(x, y)) { out[o] = bytes[i]; out[o + 1] = bytes[i + 1]; out[o + 2] = bytes[i + 2]; out[o + 3] = 255; }
      else if (ink && (on(x - 1, y) || on(x + 1, y) || on(x, y - 1) || on(x, y + 1))) { out[o] = ink[0]; out[o + 1] = ink[1]; out[o + 2] = ink[2]; out[o + 3] = 255; }
      else out[o + 3] = 0;
    }
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    canvas.getContext('2d').putImageData(image, 0, 0);
    return canvas;
  };
}
