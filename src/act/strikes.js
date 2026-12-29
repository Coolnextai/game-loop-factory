import { motionTime } from './motion.js';

// Keep the original move unchanged unless its clock or contact was edited.
export function strikeSpec(spec, { motion, travel, timing, contact }) {
  const take = motion?.take;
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
  if (!timing && !contact) return spec;
  const next = { ...spec };
  if (timing) for (const k of ['windup', 'active', 'recover']) {
    if (!Number.isFinite(timing[k]) || timing[k] <= 0) throw Error('无效的出手时长 ' + k);
    next[k] = timing[k];
  }
  if (contact) {
    delete next.cuts;
    if (contact.from || contact.to) {
      if (![contact.from,contact.to].every(k => Array.isArray(take?.points?.[k]) && take.points[k].length === take.frames) ||
        !Number.isFinite(contact.radius) || contact.radius < 0) throw Error('接触部位或半径无效');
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
    ...(motion?.take ? { take: motion.take, time: motionTime(motion, a.t, strikeDuration(s)) } : {}),
    anim: m.anim, animFrom: m.animFrom, animAt: m.animAt, animTo: m.animTo, track: m.track,
    w: [s.windup, s.active, s.recover]
  };
}

// Only after range, occlusion, dodge and guard were resolved. Zero is a
// deliberate override. An impact cannot move the attacker or change timings.
export function strikeImpact(blow, impact) {
  if (!impact) return blow;
  const result = { ...blow };
  for (const k of ['dmg', 'knock', 'poise', 'lift']) {
    const v = impact[k];
    if (v === undefined) continue;
    if (!Number.isFinite(v) || v < 0) throw Error('无效的命中效果 ' + k);
    result[k] = v;
  }
  return result;
}
