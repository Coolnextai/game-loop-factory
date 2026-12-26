// The hero's clothes on the figure (outfits.js cuts them): the bones' pieces through the shared costume, and a cloak
// that hangs from the shoulders and trails.
import * as T from 'three';
import { costume, clearance } from './artkit.js';
import { craft } from './finery.js';
import { cutOf, BACK, capeOf, CAPE, outfitKey, wholeOutfit } from './outfits.js';

const fits = Object.fromEntries(Object.entries(BACK).map(([body, z]) => [body, (piece, socket) => {
  if (socket === 'back') piece.position.z += z; else clearance(piece, socket);
}]));

export function dressUp(rig, { stand = false } = {}) {
  const change = costume(rig), spine = rig.bodyMeshes.map((m) => m.parent).find((b) => b.name === 'spine_03');
  const hang = new T.Matrix4().copy(spine.matrixWorld).invert().multiply(new T.Matrix4().setPosition(rig.rest.spine_03));
  const own = wholeOutfit('own');
  let paint = null, cape = null, key = '', at = null, swing = [], speed = [];
  let time = 0;
  const place = new T.Vector3(), turn = new T.Quaternion(), way = new T.Vector3(), lie = new T.Matrix4();
  function hangCape(body, mat) {
    const cloth = capeOf(body);
    if (!cloth) { if (cape) { cape.root.removeFromParent(); cape = null; } return; }
    if (!cape) {
      const root = new T.Group(); root.matrixAutoUpdate = false; root.matrix.copy(hang); spine.add(root);
      const links = []; let up = root;
      cloth.forEach((g, i) => { const m = new T.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.position.set(0, i ? -CAPE.step : CAPE.y, i ? 0 : CAPE.z); up.add(m); up = m; links.push(m); });
      cape = { root, links }; swing = links.map(() => 0); speed = links.map(() => 0); at = null; settle();
    }
    for (const m of cape.links) m.material = mat;
  }
  const settle = () => cape.links.forEach((m, i) => { m.rotation.x = swing[i]; });
  return {
    /** Puts the choice on in this drawing. Gives how its gear is fitted (gear.js), or null while there is no person to dress. */
    wear(kit, person, choice = own) {
      const plain = !stand && outfitKey(choice) === outfitKey(own);
      const mat = change(kit, person, plain ? null : { id: outfitKey(choice) + (stand ? ':stand' : ''), cut: (bone, part) => cutOf(choice, bone, part, stand) });
      paint = mat || null; key = mat ? outfitKey(choice) : '';
      hangCape(mat && choice.body, mat);
      return mat ? fits[choice.body] || clearance : null;
    },
    get worn() { return key; },
    get paint() { return paint; },
    get cloak() { return cape?.links || null; },
    /** The cloak, after the body has moved: it leans back the way the shoulders came from, and swings past and settles. */
    step(dt) {
      if (!cape || !(dt > 0)) return;
      dt = Math.min(dt, .05);
      spine.updateWorldMatrix(true, false); spine.matrixWorld.decompose(place, turn, way);
      const k = rig.root.scale.x || 1;
      const now = place.toArray(); at ??= now;
      let v = way.set((now[0] - at[0]) / dt, (now[1] - at[1]) / dt, (now[2] - at[2]) / dt); if (v.length() > 25) v.set(0, 0, 0); at = now; // put somewhere else, not run there
      const yaw = rig.root.rotation.y, ahead = (v.x * Math.sin(yaw) + v.z * Math.cos(yaw)) / k;
      // how far the back leans: the cloth lies along it, and hangs straight down from where it ends
      turn.setFromRotationMatrix(lie.copy(rig.root.matrixWorld).invert().multiply(spine.matrixWorld).multiply(hang));
      const lean = Math.atan2(2 * (turn.w * turn.x + turn.y * turn.z), 1 - 2 * (turn.x * turn.x + turn.y * turn.y));
      const pull = Math.min(.72, Math.min(.5, Math.max(-.04, ahead * .08)) + Math.min(.5, Math.max(0, -v.y * .07)));
      time += dt; let sum = lean;
      cape.links.forEach((m, i) => {
        const want = pull * (1 + i * .16) + Math.sin(time * 1.5 + i) * .012 + Math.sin(time * 11 - i * 1.3) * .035 * Math.min(1, Math.max(0, ahead) / 4) * i;
        const to = Math.max(i ? -.3 : .03, want - sum); sum += swing[i];
        speed[i] += ((to - swing[i]) * 120 - speed[i] * 12) * dt; swing[i] += speed[i] * dt;
        swing[i] = Math.min(1.2, Math.max(i ? -.5 : .02, swing[i]));
      });
      settle();
    },
  };
}

/** The clothes stands of a level (rack.js), each a wooden figure in a whole set on a plinth. Unseen until it has clothes. */
export function clothesStands(scene, level, figure) {
  const { box, finish } = craft();
  for (const [c, y, w, h] of [['#6b4a33', .045, 1.02, .09], ['#a87446', .1, .86, .05], ['#e8bb4c', .078, .9, .014]]) box(c, 0, y, 0, w, h, w * .86);
  const plinth = finish();
  const stands = level.rack.map((s) => {
    const f = figure(), dress = dressUp(f.rig, { stand: true }), foot = new T.Mesh(plinth, new T.MeshLambertMaterial({ vertexColors: true }));
    f.root.position.set(s.at[0], (level.groundAt?.(s.at[0], s.at[1]) ?? 0) + .12, s.at[1]); f.root.rotation.y = (s.yaw || 0) * Math.PI / 180;
    foot.position.copy(f.root.position); foot.position.y -= .12; foot.rotation.y = f.root.rotation.y; foot.castShadow = foot.receiveShadow = true;
    f.update({ pose: 'idle', t: .4, speed: 0, vy: 0, below: 0, acc: 0, turn: 0, armed: false, fight: null }, .1);
    f.root.visible = foot.visible = false; scene.add(f.root, foot);
    return { f, dress, foot, choice: wholeOutfit(s.set) };
  });
  return {
    paint(kit, person) {
      for (const s of stands) {
        const ready = !!s.dress.wear(kit, person, s.choice);
        s.f.root.visible = s.foot.visible = ready;
        if (ready) { s.f.root.updateMatrixWorld(true); s.dress.step(1 / 60); s.foot.material = s.dress.paint; }
      }
    },
    /** Their cloaks stir a little; `at`: whoever looks, so that far ones cost nothing. */
    step(dt, at) { for (const s of stands) if (s.f.root.visible && Math.hypot(at[0] - s.f.root.position.x, at[2] - s.f.root.position.z) < 14) s.dress.step(dt); },
  };
}
