// The view as a part (camera.js PART, SU.20): a game picks the third person or the first. In the first the eye is
// in the hero's head, the body is not drawn (tooClose), and the body faces where the eye looks at full speed —
// so a blow goes where the crosshair is, whichever way the feet go.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { createFollowCamera, CAMERA, PART } from '../src/act/camera.js';
import { makeScene, run } from '../src/act/sim.js';
import { createPhysics } from '../src/act/physics.js';
import { buildLevel } from '../src/act/level.js';
import { createCharacter } from '../src/act/controller.js';
import { stageOf } from '../src/act/stage.js';

await R.init();
const flat = { name: 'flat', spawn: [0, 0, 0], spawnYaw: 0, pieces: [{ kind: 'box', at: [0, -0.5, 0], size: [80, 1, 80] }] };

test('the camera preview uses the same view as the whole game without mutating the original', () => {
  for (const view of ['first', 'third']) {
    const draft = { ...flat, parts: { view } };
    const stage = stageOf('view', [draft]);
    assert.equal(stage.spec.parts.view, view);
    assert.equal(flat.parts, undefined);
  }
});

test('a close person stays beside the hero in the view without steering the approach', () => {
  const phys = createPhysics(R, buildLevel(flat));
  const target = [0, 0, 0];
  for (const [x, z] of [[0, 1], [1.15, -1.8], [-1.3, 2], [0, 3.3]]) {
    const lockAt = [x, 0, z];
    const cam = createFollowCamera(phys);
    cam.reset({target});
    for (let i = 0; i < 90; i++) cam.update(1/60, {target, lockAt, framePair:true});
    const [dx,,dz] = cam.aimRay().dir;
    const across = (-dz*x + dx*z) / Math.hypot(dx,dz);
    assert.ok(across > .7 && across <= 1.05, 'make room for both bodies on a narrow screen');
    const [mx,mz] = cam.toWorld([0,1]);
    assert.ok((mx*x + mz*z) / Math.hypot(x,z) > .999, 'forward still closes the distance');
    cam.reset({target,yaw:0});
    assert.deepEqual(cam.aimRay().dir[0],0);
  }
});

test('only third-person social focus separates bodies, and a combat lock stays centered', () => {
  const phys = createPhysics(R, buildLevel(flat));
  const target = [0,0,0], lockAt = [0,0,2];
  for (const first of [true,false]) {
    const cam = createFollowCamera(phys,{first});
    cam.reset({target});
    const step = (args) => cam.update(1/60,{target,lockAt,...args});
    for (let i = 0; i < 70; i++) step({framePair:true});
    const x = () => cam.aimRay().dir[0];
    if (first) assert.equal(x(),0);
    else assert.ok(x()>.3);
    step({});
    assert.equal(x(),0,'combat uses the sight line');
    step({framePair:true,aim:true});
    assert.equal(x(),0,'a raised weapon uses the sight line');
  }
});

test('the first person is a view a game can pick; the eye is at the head and looks where it is turned', () => {
  assert.equal(PART.pick.one.find((o) => o.id === 'first').ready, true);
  const phys = createPhysics(R, buildLevel(flat));
  const cam = createFollowCamera(phys, { first: true });
  cam.reset({ target: [0, 0, 0], yaw: 0 });
  assert.equal(cam.pitch, 0, 'it starts looking ahead, not down');
  let c;
  for (let i = 0; i < 60; i++) c = cam.update(1 / 60, { target: [0, 0, 0], look: [i < 30 ? Math.PI / 60 : 0, 0] });
  assert.ok(c.tooClose, 'the body is not drawn');
  assert.ok(Math.abs(c.pos[1] - (CAMERA.height + CAMERA.eye)) < 1e-6, 'the eye is at the head');
  assert.ok(Math.abs(c.pos[0]) < 1e-6 && Math.abs(c.pos[2]) < 1e-6, 'and over the feet');
  const d = cam.aimRay().dir;
  assert.ok(d[0] > 0.99, `turned half round to the right, it looks along +x (${d.map((x) => x.toFixed(2))})`);
  for (let i = 0; i < 200; i++) cam.update(1 / 60, { target: [0, 0, 0], look: [0, 0.05] });
  assert.ok(cam.pitch <= CAMERA.firstPitch + 1e-9, 'and it cannot look past straight down');
});

test('in the first person the body faces the view at full speed, and a third-person hero still turns to its run', () => {
  const side = (view) => {
    const sc = makeScene(R, flat, { combat: true });
    run(sc, 1.5, () => ({ move: [1, 0], camYaw: 0, view, sprint: false }));
    return { yaw: sc.ch.yaw, speed: Math.hypot(sc.ch.vel[0], sc.ch.vel[2]) };
  };
  const first = side('first'); const third = side(null);
  assert.ok(Math.abs(first.yaw) < 0.1, `first person: still facing the view (${first.yaw.toFixed(2)})`);
  const T = createCharacter(createPhysics(R, buildLevel(flat)), { pos: [0, 0, 0] }).T;
  assert.ok(first.speed > T.strafe + 0.5, `and running at a run, not a strafe (${first.speed.toFixed(2)} m/s)`);
  assert.ok(Math.abs(Math.abs(third.yaw) - Math.PI / 2) < 0.2, `third person: turned to where it runs (${third.yaw.toFixed(2)})`);
});
