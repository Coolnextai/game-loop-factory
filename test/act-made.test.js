// A body made of parts (bodies.js 'made', made.js; SG.1): a game says in its own data what a creature the base
// has no frame for is made of and how it moves, and gets it: checked, in the game's body list beside the base's,
// with the collider it asked for, drawn and moved by code. Bodies here are made up for the test (no game's).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BODIES, bodiesOf, checkBodies, colliderOf, MADE_STATES } from '../src/act/bodies.js';
import { createMade, madeState, WAITING } from '../src/act/made.js';
import { buildLevel } from '../src/act/level.js';
import { advance } from '../src/act/ballistics.js';

const DT = 1 / 60;
const roller = { name: '滚石', frame: 'made', move: 'roll', collider: { radius: 0.5, height: 1, crouch: 1 },
  parts: [{ shape: 'ball', size: [1], at: [0, 0.5, 0], color: '#888' }, { shape: 'box', size: [0.2, 0.1, 0.05], at: [0, 0.7, 0.5], role: 'keep' }] };
const bat = { name: '蝙蝠', frame: 'made', move: 'fly', hover: 1.5, collider: { radius: 0.3, height: 0.6, crouch: 0.6 },
  parts: [{ shape: 'ball', size: [0.3], at: [0, 0.3, 0] }, { shape: 'box', size: [0.5, 0.02, 0.3], at: [0.15, 0.3, 0], off: [0.25, 0, 0], role: 'wing' }, { shape: 'box', size: [0.5, 0.02, 0.3], at: [-0.15, 0.3, 0], off: [-0.25, 0, 0], role: 'wing' }] };
const bug = { name: '甲虫', frame: 'made', move: 'scuttle', collider: { radius: 0.4, height: 0.5, crouch: 0.5 },
  parts: [{ shape: 'box', size: [0.6, 0.25, 0.8], at: [0, 0.3, 0] }, ...[-1, 1].flatMap((s) => [-0.25, 0, 0.25].map((z) => ({ shape: 'cyl', size: [0.05, 0.4], at: [s * 0.3, 0.3, z], turn: [0, 0, s * 60], off: [0, -0.2, 0], role: 'leg' })))] };

test('a game\'s own bodies join the list, checked; the base stays as it was', () => {
  const list = bodiesOf({ roller, bat, bug });
  assert.deepEqual(checkBodies(list), []);
  assert.deepEqual(Object.keys(list.bat.states), MADE_STATES);
  assert.equal(list.man, BODIES.man);
  assert.equal(BODIES.roller, undefined);
  assert.deepEqual(colliderOf({ body: 'roller', scale: 2 }, list), { radius: 1, height: 2, crouchHeight: 2 });
});

test('one that flies is struck where it is seen, and its walking body is no taller for it: an arrow through the air under it goes on', () => {
  assert.equal(colliderOf({ body: 'bat' }, bodiesOf({ bat })).hover, undefined, 'only where the game asks for it');
  const list = bodiesOf({ bat: { ...bat, aloft: true } }), c = colliderOf({ body: 'bat', scale: 2 }, list);
  assert.deepEqual(c, { radius: .6, height: 1.2, crouchHeight: 1.2, hover: 3 });
  const f = { ch: { feet: [0, 0, 3], T: colliderOf({ body: 'bat' }, list) } };
  const shot = (y) => { let hit = false; const ar = { from: {}, spec: {}, vel: [0, 0, 20], pos: [0, y, 0], stuck: -1 };
    advance(ar, .5, () => null, [], [f], () => true, () => { hit = true; return 'hit'; }); return hit; };
  assert.deepEqual([.4, 1.2, 1.7, 2.05, 2.4].map(shot), [false, false, true, true, false]);
});

test('what is wrong with a made body is said in words', () => {
  const bad = (b) => checkBodies(bodiesOf({ x: { ...roller, ...b } })).join('；');
  assert.match(bad({ move: 'swim' }), /动法 swim 不认识/);
  assert.match(bad({ parts: [] }), /没写由哪些零件/);
  assert.match(bad({ parts: [{ shape: 'star', size: [1], at: [0, 0, 0] }] }), /形状 star 不认识/);
  assert.match(bad({ parts: [{ shape: 'box', size: [1], at: [0, 0, 0] }] }), /box 的大小要 3 个正数/);
  assert.match(bad({ move: 'fly' }), /飞多高.*；.*翅膀|翅膀.*飞多高|飞多高/);
  assert.match(bad({ move: 'scuttle' }), /要有腿/);
});

test('a level with a body that is wrong does not build; a right one does, and its foe has the body\'s collider', () => {
  const spec = (b) => ({ bodies: { roller: b }, foeKinds: { rock: { base: 'dog', body: 'roller' } }, pieces: [{ kind: 'box', id: 'f', at: [0, -0.5, 0], size: [20, 1, 20] }, { kind: 'foe', id: 'r1', type: 'rock', at: [0, 0, 5] }] });
  assert.throws(() => buildLevel(spec({ ...roller, move: 'swim' })), /身体.*swim/);
  assert.throws(() => buildLevel({ ...spec(roller), foeKinds: { rock: { base: 'dog', body: 'nothing' } } }), /没有叫 nothing 的身体/);
  const L = buildLevel(spec(roller));
  assert.equal(L.foes.length, 1);
});

test('it moves the way it says: a roller turns over, a flier hangs up and beats its wings, legs step', () => {
  const r = createMade(bodiesOf({ roller }).roller);
  for (let t = 0; t < 1; t += DT) r.update({ speed: 3 }, DT);
  assert.equal(r.state(), 'move');
  const pivot = r.root.children[0].children[0].children[0]; // inner > lift > spinAt
  assert.ok(Math.abs(pivot.rotation.x - 3 / 0.5) < 0.2, `rolled ${pivot.rotation.x}`);
  const b = createMade(bodiesOf({ bat }).bat);
  const wing = b.rig.wings[0].joint; const zs = new Set();
  for (let t = 0; t < 1; t += DT) { b.update({ speed: 0 }, DT); zs.add(wing.rotation.z.toFixed(2)); }
  assert.ok(b.root.children[0].children[0].position.y > 1.3, 'hangs in the air');
  assert.ok(zs.size > 10, 'the wings beat');
  b.update({ fight: { pose: 'down' } }, DT);
  for (let t = 0; t < 2; t += DT) b.update({ fight: { pose: 'down' } }, DT);
  assert.ok(b.root.children[0].children[0].position.y < 0.3, 'down: on the ground');
  const g = createMade(bodiesOf({ bug }).bug);
  const leg = g.rig.legs[0].joint; const ys = [];
  for (let t = 0; t < 1; t += DT) { g.update({ speed: 2 }, DT); ys.push(leg.rotation.y); }
  assert.ok(Math.max(...ys) - Math.min(...ys) > 0.5, 'the legs step');
  assert.equal(madeState({ fight: { pose: 'swing' } }), 'attack');
  assert.equal(madeState({ fight: { pose: 'gone' } }), 'gone');
});

test('a growing roller keeps its visible centre above its feet through a full rotation', () => {
  const r = createMade(bodiesOf({ roller }).roller);
  let sphere;
  r.root.traverse(m => { if (m.geometry?.type === 'SphereGeometry') sphere = m; });
  r.root.position.set(2, 1, -4);
  const radius = roller.collider.radius;
  for (let i = 0; i < 60; i++) {
    const grow = 1 + i / 60;
    r.root.scale.setScalar(grow);
    r.root.rotation.y = i / 20;
    r.update({ speed: 2 * Math.PI * radius }, DT);
    const centre = sphere.getWorldPosition(r.root.position.clone());
    const expected = r.root.position.clone();
    expected.y += radius * grow;
    assert.ok(centre.distanceTo(expected) < 1e-6, `frame ${i}: ${centre.toArray()}`);
  }
});

test('远处圆面降细分，近处恢复，共用关节和材质，临界距离不反复换',()=>{
  const m=createMade(roller);
  let sphere;
  m.root.traverse(o=>{if(o.geometry?.isSphereGeometry || o.geometry?.type==='SphereGeometry') sphere=o;});
  const {geometry:full,material,parent}=sphere;
  m.detail(40);
  const far=sphere.geometry;
  assert.ok(far.index.count<full.index.count);
  assert.equal(far.parameters.radius,full.parameters.radius);
  m.detail(27);assert.equal(sphere.geometry,far);
  m.detail(12);assert.equal(sphere.geometry,full);
  m.detail(27);assert.equal(sphere.geometry,full);
  m.detail(42);assert.equal(sphere.geometry,far);
  assert.equal(sphere.material,material);assert.equal(sphere.parent,parent);
});

test('同一关节合并后，偏移、法线、局部滚动、独立闪红、远近和独立替换均保留',async()=>{
  const T=await import('three');
  const body={...roller,parts:[...roller.parts,
    {shape:'box',size:[.2,.13,.12],at:[.42,.4,-.04],off:[.04,.09,.1],turn:[30,10,50],color:'#c91230'}]};
  const src=createMade(body),a=createMade(body,{batch:true}),b=createMade(body,{batch:true});
  const meshes=m=>{const out=[];m.root.updateMatrixWorld();m.root.traverseVisible(o=>{if(o.isMesh)out.push(o);});return out;};
  const samples=m=>{
    const out=[],v=new T.Vector3();
    for(const mesh of meshes(m)){
      const g=mesh.geometry, attr=g.attributes;
      for(let i=0;i<g.index.count;i++){
        const k=g.index.getX(i);
        const p=v.fromBufferAttribute(attr.position,k).applyMatrix4(mesh.matrixWorld).toArray();
        const n=v.fromBufferAttribute(attr.normal,k).transformDirection(mesh.matrixWorld).toArray();
        const c=attr.color ? v.fromBufferAttribute(attr.color,k).toArray() : mesh.material.color.toArray();
        out.push(...p,...n,...c);
      }
    }
    return out;
  };
  for(const v of [src,a,b]) {v.update({speed:3},.32);v.detail(6);}
  assert.equal(meshes(a).length,2);
  const expect=samples(src),actual=samples(a);
  assert.equal(actual.length,expect.length);
  assert.ok(actual.every((x,i)=>Math.abs(x-expect[i])<1e-5));
  assert.equal(meshes(a)[0].geometry,meshes(b)[0].geometry);
  a.tint('#ff0000',.5);
  assert.equal(meshes(a)[0].material.emissive.r,.5);
  assert.equal(meshes(b)[0].material.emissive.r,0);
  a.detail(40);assert.ok(samples(a).length<actual.length);
  a.detail(1,true);assert.equal(meshes(a).length,body.parts.length);
  a.detail(1);assert.equal(meshes(a)[0].geometry,meshes(b)[0].geometry);
});

test('上一局倒下的身体换给下一局用：布阵时间不走，也要站着，不能躺到开战才起来', () => {
  const m = createMade(bodiesOf({ roller: { ...roller, move: 'legs' } }).roller), body = m.root.children[0];
  const down = { speed: 0, fight: { pose: 'down' } };
  for (let i = 0; i < 60; i++) m.update(down, 1 / 30);
  assert.ok(body.rotation.z > 1.3);
  // Not on the field yet: the body reads as gone and is left exactly as it lay.
  m.reset(); m.update({ speed: 0, fight: { pose: 'gone' } }, 0);
  assert.ok(body.rotation.z > 1.3);
  m.update(WAITING, 0);
  assert.equal(body.rotation.z, 0); assert.equal(m.root.visible, true); assert.equal(m.state(), 'idle');
});
