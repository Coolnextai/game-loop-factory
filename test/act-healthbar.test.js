// Runtime bars (SB.5c). Pixel readback in both full games: scripts/healthbar-check.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createHealthBar, footingOf, separateBars, barOccluded, coversRaider } from '../src/act/healthbar.js';

test('隔墙不能看到整排血条，越过矮墙的身体和俯视信息不裁切',()=>{
  const phys={ray:([,y],[,dy,dz],d)=>d*dz>4 && y+dy*(4/dz)<2 ? {tag:'solid'} : null};
  const eye={x:0,y:1.6,z:0};
  const feet={x:0,y:0,z:8};
  assert.equal(barOccluded(phys,eye,feet,2),true);
  assert.equal(barOccluded(phys,eye,feet,3.7),false);
  assert.equal(barOccluded(phys,eye,{...feet,z:3},1.7),false);
});

const foe = () => ({ ch: { T: { height: 1.2 } }, hp: 40, hpMax: 40, aware: false, side: 'foe' });
const size = { width: 1200, height: 720 };
const camera = (s = size) => new THREE.PerspectiveCamera(62, s.width / s.height, 0.05, 900);

test('ordinary foes without pet have boolean visibility, including while marching without noticing the hero', () => {
  const f = foe(), bar = createHealthBar(f), cam = camera();
  function visible(changes, want) {
    Object.assign(f, changes);
    bar.update(new THREE.Vector3(0, 0, -65), cam, size, 1);
    assert.equal(bar.mesh.visible, want);
  }
  visible({}, false); // Three renders undefined, so a falsy check would miss the regression.
  visible({ lane: {} }, true);
  visible({ obscured: true }, false);
  visible({ obscured: false, gone: true }, false);
  visible({ gone: false, act: { kind: 'down' } }, false);
  visible({ act: null, lane: null, hp: 18 }, true);
  visible({ hp: 40 }, false);
  visible({ aware: true }, true);
  visible({ aware: false, pet: true }, true);
  visible({ pet: false, side: 'ally' }, true);
});

test('growth, hover, camera roll and a full turn leave the frame centred on the rendered body', () => {
  const f = { ...foe(), lane: {}, grow: 1.6 };
  const hover = 0.4, bar = createHealthBar(f, hover);
  const feet = new THREE.Vector3(8, 1, -2);
  const body = feet.clone();
  body.y += f.grow * (f.ch.T.height / 2 + hover);
  for (const s of [size, { width: 781, height: 1689 }, { width: 1688, height: 780 }]) {
    const cam = camera(s);
    for (let i = 0; i < 360; i++) {
      const yaw = i * Math.PI / 180;
      cam.position.set(36 * Math.sin(yaw), 6 + 30 * Math.abs(Math.cos(yaw)), 36 * Math.cos(yaw));
      cam.lookAt(0, 1, 0);
      cam.rotateZ(0.14 * Math.sin(yaw));
      cam.updateMatrixWorld();
      bar.update(feet, cam, s, s === size ? 1 : 2);
      assert.equal(bar.mesh.visible, true);
      const centre = body.clone().project(cam), at = bar.mesh.position.clone().project(cam);
      assert.ok(Math.abs(centre.x - at.x) * s.width / 2 <= 0.50001);
      assert.ok(at.y > centre.y);
      assert.ok(Math.abs(bar.mesh.quaternion.dot(cam.quaternion)) > 0.999999);
    }
  }
  bar.update(new THREE.Vector3(0, 0, 3), camera(), size, 1);
  assert.equal(bar.mesh.visible, false);
});

test('one quad retains its border for empty, almost empty, wounded, full and excessive HP', () => {
  const f = { ...foe(), aware: true }, bar = createHealthBar(f), cam = camera();
  for (const dpr of [0.5, 1, 1.25, 1.5, 2]) for (const z of [-3, -60, -150]) {
    for (const hp of [-1, 0, 0.01, 18, 39.99, 40, 91]) {
      f.hp = hp;
      bar.update(new THREE.Vector3(0, 1, z), cam, size, dpr);
      const { x: left, y: edge, z: end } = bar.mesh.material.uniforms.ink.value;
      const ppm = cam.projectionMatrix.elements[5] * size.height / (-2 * z);
      const w = bar.mesh.scale.x * ppm, h = bar.mesh.scale.y * ppm;
      assert.ok(left * w >= 0.999 && edge * h >= 0.999);
      assert.ok(end >= left && end <= 1 - left + 1e-8);
      assert.equal(Math.round(w * (end - left)) === 0, hp <= 0);
      assert.equal(Math.round(w * (1 - left - end)) === 0, hp >= f.hpMax);
      if (hp === 18) assert.ok(Math.abs(w * (end - left) - 0.45 * w * (1 - 2 * left)) <= 0.50001);
    }
  }
});

test('交叠时优先集火、首领、伤员，空开后回到原本身体上方，不挪动血条',()=>{
  const cam=camera();
  const squad=[40,11,40].map((hp,i)=>{
    const f={...foe(),hp,lane:'n',def:{boss:i===2}};
    return {f,bar:createHealthBar(f)};
  });
  const {mesh}=squad[0].bar;
  function render(x,focus){
    squad.forEach(({bar},i)=>bar.update(new THREE.Vector3(i*x,0,-42),cam,size,1));
    const at=mesh.position.clone();
    separateBars(squad,focus);
    assert.deepEqual(mesh.position,at);
    return squad.map(v=>v.bar.mesh.visible);
  }
  assert.deepEqual(render(0,squad[0].f),[true,false,false]);
  assert.deepEqual(render(0),[false,false,true]);
  squad[2].f.def.boss=false;
  assert.deepEqual(render(0),[false,true,false]);
  assert.deepEqual(render(3),[true,true,true]);
});

test('两条血槽已错开时，伙伴的字仍可能挡住后排。遮挡只检查画面上可见的来敌',()=>{
  const ally={mesh:{scale:{y:.1}},rect:{x:12,y:20,w:23,h:4}};
  const b={mesh:{visible:true},rect:{x:30,y:55,w:14,h:4,body:26}};
  const actors=[{f:{lane:'road'},bar:b}];
  assert.ok(coversRaider(actors,ally,.45,4));
  b.rect.x=92;
  assert.ok(!coversRaider(actors,ally,.45,4));
  b.rect.x=12;b.mesh.visible=false;
  assert.ok(!coversRaider(actors,ally,.45,4));
});

test('白天远射只为当前准星目标显示血条，交叠时保留目标，伙伴名也要避让',()=>{
  const f={...foe(),pet:true,obscured:true,inBowSight:true},bar=createHealthBar(f);
  const cam=camera(),feet=new THREE.Vector3(0,0,-34);
  bar.update(feet,cam,size,1);
  assert.equal(bar.mesh.visible,false);
  bar.update(feet,cam,size,1,false,true);
  assert.equal(bar.mesh.visible,true);
  const a={...foe(),side:'ally'},other=createHealthBar(a);
  other.update(feet,cam,size,1);
  const actors=[{f:a,bar:other},{f,bar}];
  separateBars(actors,f);
  assert.equal(other.mesh.visible,false);
  assert.equal(bar.mesh.visible,true);
  other.rect.y-=12;
  assert.ok(coversRaider(actors,other,.45,4,f));
  f.inBowSight=false;
  bar.update(feet,cam,size,1,false,true);
  assert.equal(bar.mesh.visible,false);
});

test('架势条：只有开了这套的关卡才有，挨过打才出现，快破变色，踉跄时随着站稳填回来，跟着血条一起藏', () => {
  const f = { ...foe(), aware: true, poise: 12, poiseMax: 12 }, cam = camera(), at = new THREE.Vector3(0, 0, -8);
  assert.equal(createHealthBar(f).mesh.children.length, 0);
  const bar = createHealthBar(f, 0, Infinity, true), under = bar.mesh.children[0];
  const show = (more) => { Object.assign(f, more); bar.update(at, cam, size, 1); bar.mesh.updateMatrixWorld(true); return under; };
  const tone = () => under.material.uniforms.color.value.getHexString();
  assert.equal(show({}).visible, false, '没挨过打'); assert.equal(show({ poise: 9 }).visible, true);
  const worn = tone(), wide = under.material.uniforms.ink.value.z; show({ poise: 3 }); assert.notEqual(tone(), worn, '快破'); assert.ok(under.material.uniforms.ink.value.z < wide);
  // right under the health bar, never over it, as wide
  const box = (m) => new THREE.Box3().setFromObject(m, true), hp = new THREE.Mesh(bar.mesh.geometry); bar.mesh.matrixWorld.decompose(hp.position, hp.quaternion, hp.scale); hp.updateMatrixWorld();
  assert.ok(box(under).max.y <= box(hp).min.y + 1e-6); assert.ok(Math.abs(box(under).max.x - box(hp).max.x) < 1e-6);
  assert.deepEqual(footingOf({ ...f, act: { kind: 'stagger', t: .4, dur: .8 } }), { left: .5, tone: 'open' });
  assert.equal(footingOf({ ...f, side: 'ally' }), null); show({ act: { kind: 'down' } }); assert.equal(bar.mesh.visible, false);
});
