// The people of the place as bodies (docs/31 8.5.56): one skeleton, each as tall, as broad and as bent as that person is.
// The whitebox is cut from this table, and what is worn is fitted by the very same numbers, so a drawing cannot be another
// size than the body under it. How a person moves, where it stands and what is hit are not read from here.
import * as T from 'three';
import { craft } from './finery.js';

/**
 * h: m from the ground to the crown, standing, without the hat. The rest are of the common figure's: broad and deep (the
 * trunk), belly (more at the waist), arm and leg (how thick), head; stoop: rad the back is bent. hat: its outline.
 */
export const FOLK = {
  hero: { name: '主角', h: 1.8, hat: 'brim', pack: 'bag' },
  smith: { name: '铁匠', h: 1.86, broad: 1.13, deep: 1.12, arm: 1.22, leg: 1.12, head: .97, hat: 'band', pack: 'hammer', apron: true },
  herbal: { name: '药婆', h: 1.6, broad: .98, belly: 1.04, arm: .9, leg: .92, head: 1.06, stoop: .2, hat: 'buns', skirt: true, apron: true },
  tamer: { name: '驯兽师', h: 1.78, broad: 1.07, deep: 1.05, arm: 1.12, leg: 1.05, hat: 'cone', pack: 'quiver' },
  hawker: { name: '赌货郎', h: 1.68, broad: 1.08, deep: 1.12, belly: 1.24, leg: 1.06, head: 1.03, hat: 'wide', pack: 'box', skirt: true },
  trader: { name: '行商', h: 1.74, broad: .96, arm: .95, hat: 'wide', pack: 'box', skirt: true },
  driver: { name: '车夫', h: 1.72, broad: 1.05, deep: 1.05, arm: 1.05, hat: 'cap', pack: 'box' },
  ranger: { name: '巡林人', h: 1.84, broad: .94, deep: .95, arm: .95, leg: .95, head: .98, hat: 'cone', pack: 'quiver' },
  keeper: { name: '掌柜', h: 1.66, broad: .93, deep: .95, arm: .9, leg: .93, head: 1.04, hat: 'buns', skirt: true, apron: true },
};
const STANDS = 1.775; // the common figure's crown as it stands, m (measured: test/act-folk.test.js)
/** The whole figure's scale for one of them. The hero is the common figure itself: its stride and its reach are cut to that. */
export const scaleOf = (who) => (who === 'hero' ? 1 : FOLK[who].h / (STANDS + CROWN * ((FOLK[who].head || 1) - 1) - .1 * (FOLK[who].stoop || 0)));
/** Where the name hangs: over the hat. */
export const nameAt = (who) => FOLK[who].h + .5;
const CROWN = .26; // from the head's joint up

/** How a bone's part is stretched about its joint, in the axes of the figure at rest (arms out to the sides). */
export function fitOf(who, bone) {
  const { broad = 1, deep = broad, belly = 1, arm = 1, leg = 1, head = 1 } = FOLK[who];
  if (bone === 'Head') return [head, head, head];
  if (/^(upper|lower)arm/.test(bone)) return [1, arm, arm];
  if (/^hand/.test(bone)) return [1, Math.sqrt(arm), Math.sqrt(arm)];
  if (/^(thigh|calf)/.test(bone)) return [leg, 1, leg];
  if (/^(foot|ball)/.test(bone)) return [Math.sqrt(leg), 1, 1];
  if (bone === 'spine_01' || bone === 'pelvis') return [broad * belly, 1, deep * belly];
  return [broad, 1, deep];
}

const PALE = '#eeeeee', LIMB = '#d9dde2', MID = '#b9c0c8', DARK = '#3a3f45', cut = new Map();
/** { bone: geometry about its joint, already of its size }: the whitebox of one of them. rest: the joints at rest. */
export function folkCut(who, rest) {
  if (cut.has(who)) return cut.get(who);
  const F = FOLK[who], out = {};
  const make = (bone, draw) => {
    const c = craft(), tube = (color, x, y, z, a, b, h, d = 1, roll = 0, tilt = 0) => c.part(new T.CylinderGeometry(a, b, h, 10), color, x, y, z, 1, 1, d, roll, tilt);
    draw({ ...c, tube }); out[bone] = c.finish().scale(...fitOf(who, bone)); out[bone].computeVertexNormals();
  };
  make('Head', ({ box, petal, tube }) => {
    // five of these make a person
    petal(PALE, 0, .085, .005, .35, .36, .35); box(DARK, 0, .1, .165, .22, .055, .03);
    if (F.hat === 'brim') { tube(MID, 0, .235, 0, .3, .3, .03, 1, 0, -.06); tube(MID, 0, .3, -.01, .13, .18, .12); }
    if (F.hat === 'wide') { tube(MID, 0, .24, 0, .4, .4, .03, 1, .06); tube(MID, 0, .3, 0, .15, .2, .13); }
    if (F.hat === 'cap') tube(MID, 0, .235, 0, .15, .2, .1);
    if (F.hat === 'cone') { tube(MID, 0, .22, .02, .3, .31, .03, .9, 0, .1); tube(MID, 0, .32, -.03, .05, .2, .22, 1, -.15); }
    if (F.hat === 'buns') for (const s of [-1, 1]) petal(MID, s * .16, .25, -.06, .17, .17, .17);
    if (F.hat === 'band') { tube(MID, 0, .2, 0, .19, .19, .06); petal(LIMB, 0, -.06, .1, .26, .24, .17); } // and the beard
  });
  make('neck_01', ({ tube }) => tube(LIMB, 0, .02, 0, .07, .08, .16));
  make('spine_03', ({ box, tube }) => {
    tube(PALE, 0, .0, 0, .2, .175, .36, .72);
    if (F.pack === 'bag') box(MID, 0, -.06, -.2, .3, .34, .16);
    if (F.pack === 'box') { box(MID, 0, -.04, -.215, .36, .38, .17); tube(MID, 0, .18, -.22, .08, .08, .46, 1, Math.PI / 2); }
    if (F.pack === 'quiver') tube(MID, -.14, .06, -.17, .08, .06, .46, 1, .32);
    if (F.pack === 'hammer') { box(DARK, -.14, 0, -.2, .05, .74, .05, -.27); box(DARK, -.24, .3, -.2, .34, .17, .16, -.27); }
    if (F.apron) box(LIMB, 0, -.07, .14, .22, .26, .04);
  });
  make('spine_01', ({ box, tube }) => {
    tube(PALE, 0, .06, 0, .17, .165, .2, .76);
    const h = F.skirt ? .42 : .24; tube(PALE, 0, -h / 2, .01, .17, F.skirt ? .28 : .21, h, .84); tube(DARK, 0, .0, .005, .178, .18, .05, .84);
    if (F.apron) box(LIMB, 0, -.16, .19, .24, .3, .03, 0, -.12);
  });
  make('pelvis', ({ tube }) => tube(LIMB, 0, .0, .03, .165, .15, .16, .76));
  for (const s of ['l', 'r']) {
    const x = s === 'l' ? 1 : -1, len = (a, b) => rest[a + s].distanceTo(rest[b + s]), up = len('upperarm_', 'lowerarm_'), low = len('lowerarm_', 'hand_'), th = len('thigh_', 'calf_'), sh = len('calf_', 'foot_');
    make('upperarm_' + s, ({ petal, tube }) => { petal(PALE, 0, 0, 0, .19, .19, .19); tube(PALE, x * up / 2, 0, 0, .058, .07, up, 1, -x * Math.PI / 2); });
    make('lowerarm_' + s, ({ petal, tube }) => { petal(LIMB, 0, 0, 0, .12, .12, .12); tube(LIMB, x * low / 2, 0, 0, .047, .058, low, 1, -x * Math.PI / 2); });
    make('hand_' + s, ({ petal }) => petal(DARK, x * .075, 0, 0, .17, .09, .11));
    make('thigh_' + s, ({ tube }) => tube(LIMB, 0, -th / 2 + .02, 0, .092, .07, th + .04));
    make('calf_' + s, ({ petal, tube }) => { petal(LIMB, 0, 0, 0, .145, .145, .145); tube(LIMB, 0, -sh / 2, -.015, .068, .056, sh); });
    make('foot_' + s, ({ box }) => box(DARK, 0, .045 - rest['foot_' + s].y, .05, .125, .09, .22));
    make('ball_' + s, ({ box }) => box(DARK, 0, .035 - rest['ball_' + s].y, .04, .12, .07, .1));
  }
  cut.set(who, out); return out;
}

/** Puts that body on a figure as it stands at rest, in place of the plain one. Returns what a costume needs to fit it. */
export function embody(fig, who) {
  const { rig } = fig, parts = folkCut(who, rig.rest), mat = new T.MeshLambertMaterial({ vertexColors: true });
  mat.emissive.copy(rig.mats[0].emissive); rig.mats.push(mat);
  rig.root.updateMatrixWorld(true); const home = rig.root.matrixWorld.clone(), bones = new Map(rig.bodyMeshes.map((m) => [m.parent.name, m.parent]));
  for (const m of rig.bodyMeshes) { m.removeFromParent(); m.geometry.dispose(); }
  rig.bodyMeshes.length = 0;
  for (const [name, bone] of bones) {
    const m = new T.Mesh(parts[name], mat); m.castShadow = m.receiveShadow = true;
    bone.matrixWorld.clone().invert().multiply(home).multiply(new T.Matrix4().setPosition(rig.rest[name])).decompose(m.position, m.quaternion, m.scale);
    bone.add(m); rig.bodyMeshes.push(m);
  }
  return { who, fit: (bone) => new T.Matrix4().makeScale(...fitOf(who, bone)) };
}
const X = new T.Vector3(1, 0, 0), q = new T.Quaternion();
/** What is bent in the back, over any pose (figure.js opts.layer). */
export const bearing = (who) => { const k = FOLK[who]?.stoop; return k ? ({ p, I, fk, turn }) => {
  fk(p); turn(p, I.spine_01, q.setFromAxisAngle(X, k * .5)); fk(p); turn(p, I.spine_03, q.setFromAxisAngle(X, k * .5)); fk(p); turn(p, I.neck_01, q.setFromAxisAngle(X, -k * .8)); fk(p);
} : null; };
