// Free third-person camera: orbits the hero at the player's yaw and pitch,
// follows smoothly (looser vertically, so jumps do not bob the view), pulls
// in when a wall or ceiling is between it and the hero, and eases back out.
// The follow lags a little, so a start and a stop show on screen as the hero
// moving in the frame. When the player leaves the view alone for a moment,
// a hero running across it slowly drags the view round behind them, as if
// on a leash (leash 1 is a full leash, 0 none). Locked on to a foe (lockAt),
// the view turns to look past the hero at it; the player keeps the pitch.
// Aiming (aim: true, the hook held), the view comes in over the right shoulder,
// so the crosshair in the middle of the screen is clear of the hero; aimRay()
// is the line through the crosshair.
// No rendering and no DOM here: it returns a position and a look-at point.
//
// update(dt, { target: [x, y, z] (feet), focusHeight, look: [dYaw, dPitch], zoom, lockAt?, framePair?, aim? }) -> { pos, look }

// The part it is in a game (parts.js, SU.18): the view is one of a few. The third person and (SU.20) the first:
// the eye where the hero's eyes are, the body not drawn, the crosshair always on, the body facing where the eye
// looks (combat.js: view 'first'). These are the body's two cameras; seen from above is a way of playing of its
// own (modes.js, SB.2: 操作模式), which a game has where something in it can be put or built.
import { course } from './controller.js';
import { damp } from './camera-math.js';

export const PART = {
  id: 'view', name: '视角', group: 'screen', stage: 'try', components: [],
  show: { keys: ['jump'], mine: () => false, extra: () => course() }, // on its stage (stage.js): the moves' course, to look at from each view
  about: '控制主角时从哪里看：身后还是他的眼睛（从上面看着摆东西是另一种操作模式）',
  pick: { default: 'third', one: [
    { id: 'third', name: '第三人称', ready: true, about: '镜头跟在主角身后，能绕着转' },
    { id: 'first', name: '第一人称', ready: true, about: '从主角眼睛看出去，准星一直在，打和钩都朝准星' },
  ] },
};

export const CAMERA = {
  dist: 5.2, minDist: 1.6, maxDist: 12, pitch: 0.28, minPitch: -1.1, maxPitch: 1.25,
  height: 1.55, // the point looked at, above the feet
  followXZ: 9, followUp: 7, followDown: 14, // 1/s, how fast the focus catches the hero
  leash: 0.5, leashAfter: 0.8, // how much the view swings after a hero crossing it; seconds of no look input first
  ballR: 0.22, margin: 0.08, outRate: 5, // collision ball radius; pull-in margin; ease-out rate (1/s)
  nearHero: 0.9, // closer than this, the hero is hidden by the view (camera inside the head)
  lockTurn: 7, // 1/s, how fast a locked-on view swings round to the foe
  aimDist: 2.8, aimSide: 0.65, aimRate: 10, // aiming: how far back, how far right of the hero; 1/s, how fast it comes over
  aimLift: 1.6, // aiming up: m the point looked from rises per unit of upward look (straight up: the whole)
  eye: 0.07, firstPitch: 1.35, eyeUp: 18, eyeDown: 30, // first person: the eye this far over the point looked at; how far up and down it looks; 1/s, how fast it follows a step
};
const angleTo = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };

export function createFollowCamera(phys, { exclude = null, tune = {}, first = false } = {}) {
  const C = { ...CAMERA, ...tune };
  let pairAngle = 0, converge = 0, inset = 0;
  const cam = {
    C, first, yaw: 0, pitch: C.pitch, dist: C.dist, cur: C.dist, idle: 0, last: null, aimK: 0, counterK: 0,
    // Forward still approaches the target. In a close fight the camera
    // orbits the hero, then turns back towards the locked target.
    get viewYaw() { return cam.yaw + pairAngle - converge; },
    focus: null, pos: [0, 0, 0], look: [0, 0, 0],
  };

  cam.reset = ({ target, yaw = cam.yaw, pitch = cam.first ? 0 : C.pitch, dist = C.dist, focusHeight = C.height }) => {
    pairAngle = converge = cam.counterK = cam.aimK = 0;
    cam.yaw = yaw; cam.pitch = cam.first ? Math.max(-C.firstPitch, Math.min(C.firstPitch, pitch * 0.3)) : pitch; cam.dist = dist; cam.cur = dist; cam.last = null;
    cam.focus = [target[0], target[1] + focusHeight, target[2]];
    place(true);
  };

  /** The unit vector the camera looks along. */
  const forward = (yaw=cam.viewYaw) => [Math.sin(yaw) * Math.cos(cam.pitch), -Math.sin(cam.pitch), Math.cos(yaw) * Math.cos(cam.pitch)];

  function place(snap) {
    inset = 0;
    const f = forward(cam.yaw + pairAngle);
    if (cam.first) { // the eye is the hero's: nothing to pull in, nothing over the shoulder
      cam.pos = [cam.focus[0], cam.focus[1] + C.eye, cam.focus[2]]; cam.cur = 0;
      cam.look = [cam.pos[0] + f[0], cam.pos[1] + f[1], cam.pos[2] + f[2]];
      return;
    }
    const back = [-f[0], -f[1], -f[2]];
    // aiming: the point looked from is over the right shoulder (as far as there is room), and higher
    // the more it looks up, so the camera is not pushed into the ground against the hero's back
    let from = cam.focus;
    // Keep the counter clear of the visitor's head, with the same collision sweep as aiming.
    const offset = C.aimSide * cam.aimK - 0.72 * cam.counterK;
    if (Math.abs(offset) > 0.001 || cam.aimK > 0.001) {
      const sign = Math.sign(offset) || 1;
      const right = [-Math.cos(cam.viewYaw) * sign, 0, Math.sin(cam.viewYaw) * sign];
      const lift = C.aimLift * cam.aimK * Math.max(0, f[1]);
      const up = Math.max(0, phys.sweepBall(cam.focus, [0, 1, 0], lift, C.ballR, exclude) - C.margin);
      const raised = [cam.focus[0], cam.focus[1] + up, cam.focus[2]];
      const side = Math.max(0, phys.sweepBall(raised, right, Math.abs(offset), C.ballR, exclude) - C.margin);
      from = [raised[0] + right[0] * side, raised[1], raised[2] + right[2] * side];
    }
    const dist = cam.dist + (C.aimDist - cam.dist) * cam.aimK;
    // how far back the camera can go before touching geometry
    const boom = phys.cameraBoom?.(from, back, dist, C.ballR, exclude);
    const free = boom?.free ?? phys.sweepBall(from, back, dist, C.ballR, exclude);
    const allowed = Math.max(0.2, free - C.margin);
    if (snap || allowed < cam.cur) cam.cur = allowed;
    cam.cur = Math.min(cam.cur, dist);
    if (boom && boom.stop < free) inset = Math.max(0, cam.cur - Math.max(0, boom.stop - C.margin));
    cam.pos = [from[0] + back[0] * cam.cur, from[1] + back[1] * cam.cur, from[2] + back[2] * cam.cur];
    cam.look = [from[0] + f[0], from[1] + f[1], from[2] + f[2]];
  }

  /** The line through the middle of the screen: { from, dir }. */
  cam.aimRay = () => {
    const dir=cam.look.map((v,i)=>v-cam.pos[i]), len=Math.hypot(...dir);
    const unit = len>1e-6 ? dir.map(v=>v/len) : forward();
    // Start on the hero's side of any faded scenery behind the shoulder.
    // The ray stays on the centre line. Cover ahead still stops the shot.
    return {from:inset ? cam.pos.map((v,i)=>v+unit[i]*inset) : [...cam.pos],dir:unit};
  };

  cam.update = (dt, { target, indoors = false, counter = false, focusHeight = C.height, look = [0, 0], zoom = 0, lockAt = null, aimHeight = null, framePair = false, closeLock = false, aim = false, fighting = false }) => {
    // Both views must aim from the actual eye at the same point, even
    // on a slope or after a collision pulled the camera forward.
    const sight = aim && lockAt && aimHeight != null ? [lockAt[0], lockAt[1]+aimHeight, lockAt[2]] : null;
    if (cam.first) {
      // first person: the eye turns as the player turns it (a lock turns it to the foe) and rides on the head
      if (lockAt) cam.yaw += angleTo(cam.yaw, Math.atan2(lockAt[0] - target[0], lockAt[2] - target[2])) * (1 - Math.exp(-C.lockTurn * dt));
      else cam.yaw += look[0];
      cam.pitch = Math.min(C.firstPitch, Math.max(-C.firstPitch, cam.pitch + look[1]));
      const want = [target[0], target[1] + focusHeight, target[2]];
      if (!cam.focus) cam.focus = want;
      const ky = 1 - Math.exp(-(want[1] < cam.focus[1] ? C.eyeDown : C.eyeUp) * dt);
      cam.focus = [want[0], cam.focus[1] + (want[1] - cam.focus[1]) * ky, want[2]];
      place(false);
      if (sight) cam.look=sight;
      return { pos: cam.pos, look: cam.look, tooClose: true };
    }
    const visit = indoors && counter && !aim && !lockAt && !fighting;
    cam.counterK = damp(cam.counterK, Number(visit), C.aimRate, dt);
    cam.aimK = damp(cam.aimK, aim ? 1 : 0, C.aimRate, dt);
    if (lockAt) {
      // locked on: the view's yaw belongs to the line from the hero to the foe
      const want = Math.atan2(lockAt[0] - target[0], lockAt[2] - target[2]);
      cam.yaw += angleTo(cam.yaw, want) * (1 - Math.exp(-C.lockTurn * dt));
    } else cam.yaw += look[0];
    if (aim || (lockAt && !framePair && !closeLock)) pairAngle = converge = 0;
    else {
      // Leave about one body width to the right, less when zoomed in.
      // Beyond the camera's usual follow distance, ease back to center.
      const d = lockAt ? Math.hypot(lockAt[0]-target[0], lockAt[2]-target[2]) : Infinity;
      const side = Math.min(.95, cam.dist*.2, Math.max(0, C.dist-d));
      const angle = Math.asin(Math.min(.9, side / Math.max(.01,d)));
      pairAngle = damp(pairAngle, angle, C.lockTurn, dt);
    }
    // leash: the hero's sideways motion across the view turns it, once the player lets go of it
    cam.idle = fighting || look[0] || look[1] ? 0 : cam.idle + dt;
    if (!lockAt && cam.last && dt > 0 && cam.idle > C.leashAfter && C.leash > 0) {
      const vx = (target[0] - cam.last[0]) / dt; const vz = (target[2] - cam.last[2]) / dt;
      const across = vx * -Math.cos(cam.yaw) + vz * Math.sin(cam.yaw); // toward the view's right
      cam.yaw -= C.leash * across / Math.max(2, cam.cur) * dt;
    }
    cam.last = [...target];
    cam.pitch = Math.min(C.maxPitch, Math.max(C.minPitch, cam.pitch + look[1]));
    cam.dist = Math.min(C.maxDist, Math.max(C.minDist, cam.dist * Math.exp(zoom)));
    const want = [target[0], target[1] + focusHeight, target[2]];
    if (!cam.focus) cam.focus = want;
    const kxz = 1 - Math.exp(-C.followXZ * dt);
    const ky = 1 - Math.exp(-(want[1] < cam.focus[1] ? C.followDown : C.followUp) * dt);
    cam.focus = [cam.focus[0] + (want[0] - cam.focus[0]) * kxz, cam.focus[1] + (want[1] - cam.focus[1]) * ky, cam.focus[2] + (want[2] - cam.focus[2]) * kxz];
    // ease back out after a pull-in
    const out = cam.dist + (C.aimDist - cam.dist) * cam.aimK;
    // Through a doorway a clear centre ray can still leave the camera
    // outside. Pull it in without destroying the player's zoom setting.
    if (indoors && !cam.first) cam.cur = Math.min(cam.cur, 1.84);
    cam.cur = Math.min(out, damp(cam.cur, out, C.outRate, dt));
    if (visit) cam.cur = Math.min(cam.cur, 1.72);
    place(false);
    // Use the actual collision-limited boom. Keep pitch and the direction
    // of travel independent of the horizontal framing of the two bodies.
    if (closeLock && lockAt && !aim) {
      const d = Math.hypot(lockAt[0]-target[0], lockAt[2]-target[2]);
      converge = Math.atan2(d*Math.sin(pairAngle), cam.cur*Math.cos(cam.pitch)+d*Math.cos(pairAngle));
    } else if (framePair || aim) converge = 0;
    else converge *= Math.exp(-C.lockTurn*dt);
    if (Math.abs(converge) > .0001) {
      const ray = forward();
      cam.look = cam.pos.map((v,i)=>v+ray[i]);
    }
    if (sight) cam.look=sight;
    return { pos: cam.pos, look: cam.look, tooClose: cam.cur < C.nearHero,
      ...(inset ? {sightFrom:cam.aimRay().from} : {}) };
  };

  /** Turns stick input (x right, y forward) into a world direction [x, z] relative to the camera. */
  cam.toWorld = ([sx, sy]) => {
    const fx = Math.sin(cam.yaw); const fz = Math.cos(cam.yaw);
    const rx = -Math.cos(cam.yaw); const rz = Math.sin(cam.yaw);
    return [fx * sy + rx * sx, fz * sy + rz * sx];
  };

  return cam;
}
