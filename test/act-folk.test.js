// The people as bodies (folk.js): each of the size it should be, standing on the ground, five heads or so, told apart by
// outline, and what is worn is fitted to the very body under it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import { loadLibrary } from '../src/act/clips.js';
import { createFigure } from '../src/act/figure.js';
import { FOLK, scaleOf, embody, bearing, folkCut, fitOf } from '../src/act/folk.js';
import { costume } from '../src/act/artkit.js';
import { tailorFor } from '../src/act/resident-art.js';

const read = (p) => JSON.parse(fs.readFileSync(new URL('../src/act/' + p, import.meta.url), 'utf8'));
const lib = loadLibrary(read('anim/ual.json')), env = { pos: [0, 0, 0], yaw: 0, ground: () => ({ y: 0, n: [0, 1, 0] }) };
/** One of them standing: its figure, and the box round some of its bones as drawn (skull: the head without its hat). */
function stand(who, pose = 'idle') {
  const fig = createFigure(lib, { weapon: null, scale: scaleOf(who), layer: bearing(who) }); embody(fig, who);
  for (let i = 0; i < 60; i++) fig.update({ pose, speed: pose === 'walk' ? 1.4 : 0, t: i / 60, acc: 0, turn: 0, armed: false }, 1 / 60, env);
  fig.root.updateMatrixWorld(true);
  const box = (names) => { const b = new T.Box3(); for (const m of fig.rig.bodyMeshes) if (names.test(m.parent.name)) b.expandByObject(m, true); return b; };
  const at = (v) => new T.Vector3(...v).applyMatrix4(fig.rig.bodyMeshes.find((m) => m.parent.name === 'Head').matrixWorld), k = FOLK[who].head || 1;
  return { fig, box, crown: at([0, .265 * k, 0]).y, chin: at([0, -.095 * k, 0]).y };
}

test('每个人站着的身高对得上，脚踩在地上，五头身上下', () => {
  for (const [who, F] of Object.entries(FOLK)) {
    const { box, crown, chin } = stand(who), low = box(/foot|ball/).min.y;
    assert.ok(Math.abs(crown - F.h) < .035, `${F.name} 该 ${F.h} 米，站着 ${crown.toFixed(2)}`);
    assert.ok(Math.abs(low) < .03, `${F.name} 脚离地 ${low.toFixed(2)}`);
    const heads = crown / (crown - chin); assert.ok(heads > 4.6 && heads < 5.6, `${F.name} ${heads.toFixed(1)} 头身`);
  }
  assert.ok(FOLK.smith.h > FOLK.hero.h && FOLK.hero.h > FOLK.herbal.h);
});

test('铁匠比谁都壮，药婆背是弯的，赌货郎肚子最大', () => {
  const wide = (w) => { const b = stand(w).box(/spine_03/); return b.max.x - b.min.x; }, deep = (w) => fitOf(w, 'spine_01')[2] * scaleOf(w), all = Object.keys(FOLK);
  assert.equal(all.reduce((a, b) => (fitOf(b, 'spine_03')[0] * scaleOf(b) > fitOf(a, 'spine_03')[0] * scaleOf(a) ? b : a)), 'smith'); assert.ok(wide('smith') > wide('hero'));
  assert.equal(all.reduce((a, b) => (deep(b) > deep(a) ? b : a)), 'hawker');
  const lean = (w) => { const { fig } = stand(w), a = fig.joint('neck_01'), b = fig.joint('pelvis'); return Math.atan2(a.z - b.z, a.y - b.y); };
  assert.ok(lean('herbal') > lean('hero') + .1);
});

test('衣服照着底下的身体放大缩小，走路时身体不散', () => {
  for (const who of Object.keys(FOLK)) {
    const plain = createFigure(lib, { weapon: null }), names = [...new Set(plain.rig.bodyMeshes.map((m) => m.parent.name))], cut = folkCut(who, plain.rig.rest);
    assert.deepEqual(Object.keys(cut).sort(), names.sort(), `${who} 少了身体`);
    for (const g of Object.values(cut)) assert.ok([...g.attributes.position.array].every(Number.isFinite));
    const sew = who !== 'hero' && tailorFor(who); if (who !== 'hero') assert.ok(sew, `${who} 没有衣服`);
    if (sew) for (const b of ['spine_03', 'upperarm_l', 'Head']) {
      const f = fitOf(who, b), a = sew(b, 'cel').clone().scale(...f), c = cut[b]; a.computeBoundingBox(); c.computeBoundingBox();
      const i = b === 'upperarm_l' ? 'z' : 'x', w = (x) => x.boundingBox.max[i] - x.boundingBox.min[i]; assert.ok(w(a) / w(c) > .7 && w(a) / w(c) < 1.75, `${who} ${b} 衣服和白模差太多 ${(w(a) / w(c)).toFixed(2)}`);
    }
    const { box } = stand(who, 'walk'), b = box(/./); assert.ok(b.max.y - b.min.y < FOLK[who].h + .3 && b.max.x - b.min.x < 1.3);
  }
});

test('穿上衣服量：衣服跟着各人的大小走，药婆比铁匠矮一截，头和身体不脱开', () => {
  const worn = (who) => {
    const fig = createFigure(lib, { weapon: null, scale: scaleOf(who), layer: bearing(who) }), own = embody(fig, who);
    const parts = Object.fromEntries(fig.rig.bodyMeshes.map((m) => [m.parent.name, new T.Mesh(new T.BoxGeometry(.1, .1, .1))]));
    assert.ok(costume(fig.rig, true, tailorFor(who), own.fit)({ drawing: 'cel', ...parts }));
    for (let i = 0; i < 60; i++) fig.update({ pose: 'idle', speed: 0, t: i / 60, acc: 0, turn: 0, armed: false }, 1 / 60, env);
    fig.root.updateMatrixWorld(true);
    const neck = fig.rig.B('Head').getWorldPosition(new T.Vector3()), g = tailorFor(who)('Head', 'cel'); g.computeBoundingBox();
    let mesh = null; fig.root.traverse((m) => { if (m.isMesh && m.geometry === g) mesh = m; });
    // the drawn head's own joint sits on the figure's
    const at = new T.Vector3().applyMatrix4(mesh.matrixWorld), k = new T.Vector3().setFromMatrixScale(mesh.matrixWorld);
    assert.ok(at.distanceTo(neck) < .02, `${who} 头离开了脖子 ${at.distanceTo(neck).toFixed(2)}`);
    assert.ok(Math.abs(k.y - scaleOf(who) * (FOLK[who].head || 1)) < .01, `${who} 头的大小没跟上`);
    return neck.y;
  };
  const tall = Object.fromEntries(Object.keys(FOLK).filter((w) => w !== 'hero').map((w) => [w, worn(w)]));
  assert.ok(tall.smith - tall.herbal > .2);
});
