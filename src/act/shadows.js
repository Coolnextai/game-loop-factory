// Shadows of what stands still are drawn once and kept. A camp is mostly houses, trees and fences, and all of them used
// to be drawn again into the shadow map in every single picture, some fifty orders and most of its triangles, to get
// the same map back. Now there are two maps: the still one, redrawn only when something in it changed or the light or
// the player has moved on, and the one the picture reads, which is a copy of it with whatever moves drawn on top.
//
// Nobody has to say what moves. Whatever was in the same place in the last picture is still; what changes twice in a
// short while is drawn as moving until it has been calm for a second. A door, a falling tree or a new tower sort
// themselves out.
export const STILL = 1 << 29, MOVING = 1 << 30, CALM = 45, AGAIN = 20;

/** Sorts everything that casts a shadow by layer. Returns whether the still map has to be drawn again. */
export function sorter() {
  const marks = new WeakMap(); let turn = 0, count = 0, dirty = false, still = 0;
  function mark(o) {
    if (!o.castShadow || !(o.isMesh || o.isLine || o.isPoints) || !(o.layers.mask & 1)) return;
    if (o.isSkinnedMesh || o.customDepthMaterial) { o.layers.mask = o.layers.mask & ~STILL | MOVING; return; }
    const e = o.matrixWorld.elements, g = o.geometry, v = (g.attributes?.position?.version || 0) + (o.instanceMatrix?.version || 0) * 4096, n = o.count ?? 0;
    let r = marks.get(o);
    if (!r) { marks.set(o, r = { at: Float64Array.from(e), g, v, n, still: true, seen: -1, last: -1e9 }); dirty = true; }
    else {
      let moved = r.g !== g || r.v !== v || r.n !== n; for (let i = 0; i < 16 && !moved; i++) moved = r.at[i] !== e[i];
      if (moved) {
        r.at.set(e); r.g = g; r.v = v; r.n = n; dirty ||= r.still;
        if (turn - r.last < AGAIN) r.still = false;
        r.last = turn;
      } else if (!r.still && turn - r.last > CALM) r.still = dirty = true;
    }
    if (r.still) { still++; if (r.seen !== turn - 1) dirty = true; }
    r.seen = turn; o.layers.mask = o.layers.mask & ~(STILL | MOVING) | (r.still ? STILL : MOVING);
  }
  const walk = o => { if (!o.visible) return; mark(o); for (const c of o.children) walk(c); };
  return (scene) => { turn++; dirty = false; still = 0; walk(scene); if (still !== count) dirty = true; count = still; return dirty; };
}

/**
 * Stands in for the renderer's own shadow drawing while the lighting layer is on. stale(): the light or the middle of
 * the map has moved. after(): the map and its matrix are ready, the picture comes next.
 */
export function keepShadows(renderer, scene, sun, { after = () => {} } = {}) {
  const own = renderer.shadowMap, draw = own.render, sort = sorter(), sample = { still: 0, moving: 0 }; let kept = null, old = true;
  if (!draw) return { sample, stale() {}, release() {} };
  function copy(to) {
    const gl = renderer.getContext(), of = t => renderer.properties.get(t).__webglFramebuffer, { width, height } = to;
    renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, of(kept));
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  }
  // Only the depth is ever read. three.js writes a colour beside it that nobody looks at; its material can be reached once
  // something is drawn with it.
  let told = false;
  const plain = o => { if (!told && o.castShadow && !o.customDepthMaterial && !Object.hasOwn(o, 'onBeforeShadow')) { told = true;
    o.onBeforeShadow = (r, one, camera, eye, geometry, depth) => { depth.colorWrite = false; delete o.onBeforeShadow; }; } };
  own.render = function (lights, stage, camera) {
    if (stage !== scene || !lights.includes(sun)) return draw.call(own, lights, stage, camera);
    const { shadow } = sun, eye = shadow.camera.layers, was = eye.mask, clear = renderer.clear;
    if (shadow.needsUpdate) {
      const live = shadow.map;
      try {
        if (sort(scene) || old || !kept) {
          if (!told) scene.traverseVisible(plain);
          eye.mask = STILL; shadow.map = kept; draw.call(own, lights, stage, camera); kept = shadow.map; old = false; sample.still++;
        }
        eye.mask = MOVING; shadow.map = live; shadow.needsUpdate = true;
        renderer.clear = () => copy(shadow.map);
        draw.call(own, lights, stage, camera); sample.moving++;
      } finally { renderer.clear = clear; eye.mask = was; }
    }
    after();
  };
  return {
    sample, stale() { old = true; },
    release() {
      own.render = draw; kept?.depthTexture?.dispose(); kept?.dispose(); kept = null;
      scene.traverse(o => { if (o.layers.mask & (STILL | MOVING)) o.layers.mask &= ~(STILL | MOVING); });
    },
  };
}
