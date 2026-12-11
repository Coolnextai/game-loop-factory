// Headless driving for tests and measurements: a level, its physics and a
// character, stepped at 60 Hz with scripted input.
import { buildLevel } from './level.js';
import { createPhysics } from './physics.js';
import { createCharacter } from './controller.js';

export const DT = 1 / 60;

export function makeScene(R, spec, { at, yaw = 0, view, tune } = {}) {
  const level = buildLevel(spec);
  const phys = createPhysics(R, level);
  const v = view ? level.views[view] : null;
  const ch = createCharacter(phys, { pos: at || v?.at || level.spawn, yaw: at ? yaw * Math.PI / 180 : v ? v.yaw : level.spawnYaw, tune });
  return { level, phys, ch, prev: { jump: false, crouch: false } };
}

/** Steps the scene for `seconds`; input(t, ch) returns { move: [x, z], jump, crouch, sprint, walk }. Returns a trace. */
export function run(sc, seconds, input = () => ({})) {
  const trace = [];
  const n = Math.round(seconds / DT);
  for (let i = 0; i < n; i++) {
    const it = { move: [0, 0], jump: false, crouch: false, sprint: false, walk: false, ...input(i * DT, sc.ch) };
    it.jumpPressed = it.jump && !sc.prev.jump; it.crouchPressed = it.crouch && !sc.prev.crouch;
    sc.prev = { jump: it.jump, crouch: it.crouch };
    sc.phys.step(DT);
    sc.ch.step(it, DT);
    trace.push({ t: i * DT, mode: sc.ch.mode, pose: sc.ch.anim.pose, feet: [...sc.ch.feet] });
  }
  return trace;
}
