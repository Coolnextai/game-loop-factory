// A move owns its clock and contact geometry. Neither a different performance
// nor a different result should edit that move or the shared weapon table.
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
    lift: !!s.lift, aimed: !!a.aimAt, phase, u, step: a.step, air: !!s.air, dash: !!s.dash, drawing,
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
