// Boots the whitebox runtime in the browser: level -> physics -> hero ->
// camera -> view, stepped at a fixed 60 Hz and drawn every frame with the
// hero's position interpolated between steps.
//   ?level=gym      which levels/<name>.json to load
//   ?view=stairs    start at an anchor
import RAPIER from '@dimforge/rapier3d-compat';
import { buildLevel } from './level.js';
import { createPhysics } from './physics.js';
import { createCharacter } from './controller.js';
import { createFollowCamera } from './camera.js';
import { createView } from './view.js';
import { createInput } from './input.js';
import { createHud } from './hud.js';
import { createFeelPanel } from './feel.js';

const DT = 1 / 60;
const params = new URLSearchParams(location.search);
const boot = document.getElementById('boot');
const say = (t) => { if (boot) boot.textContent = t; };
say('加载关卡…');
const spec = await (await fetch(`levels/${params.get('level') || 'gym'}.json`)).json();
// which version this is (written by the bundle; absent when served by glf act)
const build = await fetch('build.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
say('启动物理引擎…');
await RAPIER.init();

const level = buildLevel(spec);
const phys = createPhysics(RAPIER, level);
const ch = createCharacter(phys, { pos: level.spawn, yaw: level.spawnYaw });
const cam = createFollowCamera(phys, { exclude: ch.collider });
const canvas = document.getElementById('view');
const view = createView(canvas, level);
const input = createInput(canvas);
const flags = { 慢放: false, 暂停: false, 碰撞体: false };
let prevFeet = [...ch.feet];

function goTo(id) {
  const v = level.views[id];
  if (!v) return;
  ch.teleport(v.at, v.yaw);
  prevFeet = [...ch.feet];
  cam.reset({ target: ch.feet, yaw: v.camYaw ?? v.yaw, pitch: v.pitch ?? cam.C.pitch, dist: v.dist ?? cam.C.dist });
  hud.flash(v.name);
}
function goHome() { ch.teleport(level.spawn, level.spawnYaw); prevFeet = [...ch.feet]; cam.reset({ target: ch.feet, yaw: ch.yaw }); }
const hud = createHud(level, { onView: goTo, onSpawn: goHome, build });
const feel = createFeelPanel({ T: ch.T, C: cam.C, bar: hud.bar, onOpen: () => hud.fold(false) });
cam.reset({ target: ch.feet, yaw: ch.yaw });
if (params.get('view')) goTo(params.get('view'));

let acc = 0; let last = performance.now(); let frames = 0; let fpsT = 0; let fps = 0;
let edge = { jump: false, crouch: false };

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  frames++; fpsT += dt; if (fpsT >= 0.5) { fps = Math.round(frames / fpsT); frames = 0; fpsT = 0; }
  const inp = input.read(dt);

  for (const k of inp.pressed) {
    if (k === 'KeyR') goHome();
    if (k === 'KeyT') flags.慢放 = !flags.慢放;
    if (k === 'KeyP') flags.暂停 = !flags.暂停;
    if (k === 'KeyG') { flags.碰撞体 = !flags.碰撞体; view.setColliders(flags.碰撞体, phys); }
    if (k === 'KeyL') view.labels.visible = !view.labels.visible;
    if (k === 'KeyH') hud.toggleHelp();
    if (k === 'KeyK') feel.toggle();
    const m = /^Digit(\d)$/.exec(k);
    if (m) goTo(hud.ids[(Number(m[1]) + 9) % 10]);
  }

  // edges of held buttons go to exactly one physics step
  if (inp.jumpPressed) edge.jump = true;
  if (inp.crouchPressed) edge.crouch = true;

  const scale = flags.慢放 ? 0.25 : 1;
  if (!flags.暂停) acc += dt * scale; else if (inp.pressed.has('KeyN')) acc += DT;
  const move = cam.toWorld(inp.stick);
  while (acc >= DT) {
    prevFeet = [...ch.feet];
    phys.step(DT);
    ch.step({ move, jump: inp.jump, crouch: inp.crouch, sprint: inp.sprint, walk: inp.walk, jumpPressed: edge.jump, crouchPressed: edge.crouch }, DT);
    edge = { jump: false, crouch: false };
    acc -= DT;
  }
  const a = acc / DT;
  const feet = [prevFeet[0] + (ch.feet[0] - prevFeet[0]) * a, prevFeet[1] + (ch.feet[1] - prevFeet[1]) * a, prevFeet[2] + (ch.feet[2] - prevFeet[2]) * a];
  const focusHeight = ch.crouch ? 0.95 : ch.mode === 'swim' ? 1.25 : 1.55;
  const c = cam.update(dt, { target: feet, focusHeight, look: inp.look, zoom: inp.zoom });
  view.render(ch, c, flags.暂停 ? 0 : dt * scale, { feet, phys });
  hud.update(ch.readout(), { fps, flags, dt });
  feel.sample(flags.暂停 ? 0 : dt * scale, ch);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
boot?.remove();

// for scripts (screenshots, checks): the live objects
window.__act = { ready: true, ch, cam, phys, level, goTo, feel, build };
