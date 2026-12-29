import { motionTime } from './motion.js';

// Keep the original move unchanged unless its clock or contact was edited.
export function strikeSpec(spec, { motion, travel, timing, contact, flight, landing, collision }) {
  const take = motion?.take;
  if (motion?.aim != null) {
    const keys=motion.aim;
    if (!take || !Array.isArray(keys) || keys.length<2 || keys.some((p,i) =>
      !Array.isArray(p) || p.length!==3 || !p.every(Number.isFinite) ||
      (i ? p[0]<=keys[i-1][0] : p[0]!==0)) ||
      Math.abs(keys.at(-1)[0]-strikeDuration(timing || spec))>1e-5)
      throw Error('动作朝向需要从 0 秒到收招的 [秒,水平角,仰角] 序列');
  }
  if (take) {
    const { from = 0, to = take.dur } = motion;
    if (!(Number.isFinite(from) && Number.isFinite(to) && from >= 0 && to > from && to <= take.dur)) throw Error('无效的动作选段');
  }
  if (travel === 'root') {
    if (!take?.path || take.path.length !== take.frames) throw Error('缺少动作轨迹');
  } else if (travel != null && (!Array.isArray(travel) || !travel.length || travel.some((p, i) =>
    !Array.isArray(p) || p.length !== 3 || !p.every(Number.isFinite) || (i ? p[0] <= travel[i-1][0] : p.some(x => x !== 0))))) {
    throw Error('位移从 [0,0,0] 开始，每点为递增秒数、累计左移和前移米数');
  }
  if (flight || landing || collision) {
    const positive = n => Number.isFinite(n) && n > 0;
    const clock = timing || spec;
    if (flight && (!Number.isFinite(flight.at) || flight.at < 0 || flight.at >= strikeDuration(clock) ||
      !positive(flight.speed) || !positive(flight.gravity) ||
      (flight.fallGravity !== undefined && !positive(flight.fallGravity)))) throw Error('起跳需要动作内的起跳秒数、正速度和正重力');
    if (landing && (!Number.isFinite(landing.lock) || landing.lock < 0 ||
      (landing.stop !== undefined && typeof landing.stop !== 'boolean'))) throw Error('落地恢复秒数或制动选项无效');
    if (!['slide','stop'].includes(collision?.wall ?? 'slide') ||
      !['fall','cancel'].includes(collision?.ceiling ?? 'fall')) throw Error('碰撞响应无效');
  }
  if (!timing && !contact) return spec;
  const next = { ...spec };
  if (timing) for (const k of ['windup', 'active', 'recover']) {
    if (!Number.isFinite(timing[k]) || timing[k] <= 0) throw Error('无效的出手时长 ' + k);
    next[k] = timing[k];
  }
  if (contact) {
    if (!['any','air','ground','land'].includes(contact.when ?? 'any')) throw Error('无效的接触时机');
    delete next.cuts;
    if (contact.from || contact.to) {
      const held = k => k === 'grip' || k === 'tip';
      const ends = [contact.from,contact.to];
      const radius = contact.radius === undefined && ends.every(held) ? 0 : contact.radius;
      if (!take || !ends.every(k => held(k) || Array.isArray(take.points?.[k]) && take.points[k].length === take.frames) ||
        !Number.isFinite(radius) || radius < 0) throw Error('接触部位或半径无效');
    } else {
      for (const k of ['reach', 'arc']) {
        if (!Number.isFinite(contact[k]) || contact[k] < 0) throw Error('无效的接触范围 ' + k);
        next[k] = contact[k];
      }
    }
  }
  return next;
}

export const strikeDuration = s => s.windup + s.active + s.recover;

// Only a grounded body can spend a take-off. Collision responses are resolved
// from the controller result, including an early landing or a ledge.
export function flightDrive(a, ch, drive) {
  const flight = a.strike.flight;
  if (flight && !a.launched && a.t >= flight.at && ch.grounded && ch.mode === 'ground') {
    drive.launch = flight.speed;
    a.launched = true;
  }
  if (a.launched && !a.landed) {
    drive.gravity = flight.gravity;
    drive.fallGravity = flight.fallGravity;
  }
  if (a.braked) drive.vel = [0, 0];
  return drive;
}

export function resolveFlight(a, ch) {
  const { collision, landing } = a.strike;
  if (ch.hitWall && collision?.wall === 'stop') a.braked = true;
  if (ch.hitCeiling && collision?.ceiling === 'cancel') a.cancelled = true;
  if (!ch.grounded) a.airborne = true;
  if (ch.grounded && a.airborne && !a.landed) {
    a.landed = true;
    a.lock = landing?.lock ?? 0;
    if (landing?.stop) a.braked = true;
  }
}

export function canContact(a, ch) {
  if (a.cancelled) return false;
  switch (a.strike?.contact?.when) {
    case 'air': return !ch.grounded && ch.mode === 'air';
    case 'ground': return ch.grounded;
    case 'land': return !!a.landed && ch.grounded;
    default: return true;
  }
}

export function swingPhase({ spec: s, t }) {
  if (t < s.windup) return { phase: 'windup', u: t / s.windup };
  if (t < s.windup + s.active) return { phase: 'active', u: (t - s.windup) / s.active };
  return { phase: 'recover', u: Math.min(1, (t - s.windup - s.active) / s.recover) };
}

// Pure animation input. Changing clips drops the old clip's slice and track.
// The original windup / active / recovery windows still drive the new clip.
export function strikePose(a, motion, deep) {
  const { phase, u } = swingPhase(a);
  const s = a.spec;
  const m = motion?.anim ? motion : s;
  const drawing = s.draw && phase === 'windup' && a.t < s.windup * 0.5 ? Math.max(0.001, a.t / (s.windup * 0.5)) : 0;
  return {
    pose: a.heavy ? 'heavy' : 'swing', swing: motion?.swing ?? s.swing,
    planted: !!a.planted, strafe: !!a.strafe, form: s.form,
    pitch: a.pitch != null ? a.pitch * 180 / Math.PI : s.pitch, ...(deep === undefined ? {} : { deep }),
    lift: !!s.lift, aimed: !!a.aimAt, phase, u, step: a.step, air: !!s.air, dash: !!s.dash, drawing: motion?.take ? 0 : drawing,
    ...(motion?.take ? { take: motion.take, time: motionTime(motion, a.t, strikeDuration(s)), solved: a.frame?.pose } : {}),
    anim: m.anim, animFrom: m.animFrom, animAt: m.animAt, animTo: m.animTo, track: m.track,
    w: [s.windup, s.active, s.recover]
  };
}

// Only after range, occlusion, dodge and guard were resolved. Zero is a
// deliberate override. Hit-stop pauses the clock without changing clip time.
export function strikeImpact(blow, impact) {
  if (!impact) return blow;
  const result = { ...blow };
  for (const k of ['dmg', 'knock', 'poise', 'lift','hitstop']) {
    const v = impact[k];
    if (v === undefined) continue;
    if (!Number.isFinite(v) || v < 0) throw Error('无效的命中效果 ' + k);
    result[k] = v;
  }
  return result;
}
