// Optional, read-only observer. Sample the simulation at its fixed step so a quick
// takeoff, contact or last shot isn't swallowed by a long rendered frame.
import { Vector3 } from 'three';
import { bladeTrack, contactPoint } from './blade-track.js';
import { observeBattle } from './battle-cues.js';
import { CUES, shotResult } from './cues.js';
import { createEffects, approachMarks } from './cue-effects.js';

const angle = d => Math.atan2(Math.sin(d), Math.cos(d));
const above = (v, h) => [v[0], v[1] + h, v[2]];

export function observeActions({ cb, ch, mods }, emit, combatOnly = false) {
  const mod = id => combatOnly ? null : mods.find(m => m.id === id);
  const line = mods.find(m=>m.id==='line' && m.placements), waves = mod('waves'), pets = mod('pets'), capture = mod('catch'), things = mod('things');
  const battle=observeBattle({cb,mods},emit);
  let running = false, heading = 0, jump = false, swing = null, cut = 0, stride = 0;
  let built = new Map();
  const orders = new Map();
  const at = f => above(f.ch.feet, (f.ch.T.hover || 0) + f.ch.T.height * 0.58);
  function motion() {
    const { speed, dist } = ch.anim;
    if (ch.grounded && ch.mode === 'ground' && speed > 2.4) {
      if (!running || dist - stride > 1.55) {
        emit('run', 'hero', ch.feet, { yaw: ch.yaw });
        if (!running) heading = ch.yaw;
        stride = dist;
      }
      if (Math.abs(angle(ch.yaw - heading)) > 0.68) {
        emit('turn', 'hero', ch.feet, { yaw: heading });
        heading = ch.yaw;
      }
      running = true;
    } else running = false;
    if (!jump && ch.jumping && ch.mode === 'air' && ch.vel[1] > 0) {
      jump = true; emit('jump', 'hero', ch.feet);
    } else if (jump && ch.grounded && ch.mode === 'ground') {
      jump = false; emit('land', 'hero', ch.feet);
    } else if (ch.mode !== 'air' && ch.mode !== 'ground') jump = false;
  }

  function combat() {
    const a = cb.hero.act, fight = ch.anim.fight;
    const contact = a?.strike?.contact;
    const limb = contact?.from && ![contact.from,contact.to].some(k => k === 'grip' || k === 'tip');
    if (a?.kind === 'swing' && a !== swing && fight?.phase === 'active' && !a.spec.shot && !limb) {
      swing = a; cut = 0;
      emit('swing', 'hero', above(ch.feet, 1.05), { action: a, heat: a.spec.embers ?? cb.hero.embers ?? 0, far: a.spec.embers || 0 });
    }
    if (a && a === swing && a.cut > cut) { // a blow of several cuts: a trail each; the ground's own is a crack in it
      cut = a.cut;
      if (!a.spec.cuts[cut].quake) emit('swing', 'hero', above(ch.feet, 1.05), { action: a, heat: a.spec.embers ?? 0, far: a.spec.embers || 0 });
    }
    for (const e of cb.events) {
      if (e.type === 'hit' && e.by === 'hero' && e.dmg > 0 && e.at)
        emit('impact', 'hero', above(e.at, 0.86), { target: e.to,
          ...(a?.segment ? { edge: { root:a.segment[0], tip:a.segment[1] } } : {}) });
      // a turn (chains.js TURN) burns where it lands, the more embers the more; a blow it met rings
      if (e.type === 'hit' && e.by === 'hero' && a?.spec?.embers && e.at) emit('burn', 'hero', above(e.at, 0.95), { heat: a.spec.embers });
      if (e.type === 'crack') emit('crack', 'hero', above(e.at, 0.06), { yaw: e.yaw, r: e.r, arc: e.arc * Math.PI / 180, heat: a?.spec?.embers || 0 });
      if (e.type === 'slip') emit('clash', 'hero', above(e.at, 0.9), { heat: 3 });
      if (e.type === 'parry' && e.clash) emit('clash', 'hero', above(e.at, 1.15), { heat: 2 });
    }
    for (const e of things?.events || []) if (e.type === 'chip') emit('impact', 'hero', above(e.at, .75), { target: e.id });
  }

  function companions() {
    const find = id => cb.foes.find(f => f.id === id);
    for (const e of pets.events) {
      if (e.type !== 'spotted-wild' && e.type !== 'escaped') continue;
      const f = find(e.id);
      if (f && pets.presentation(f)) emit(e.type === 'escaped' ? 'escape' : 'discover', f.id, at(f));
    }
    for (const e of cb.events) if (e.type === 'dazed') {
      const f = find(e.to);
      if (f && pets.presentation(f) === 'dazed') emit('daze', f.id, at(f));
    }
    for (const e of capture?.events || []) if (e.type === 'caught' && e.partner) {
      const unit = pets.actor(e.id);
      if (unit) emit('join', e.id, at(unit));
    }
    for (const [id, f] of pets.companions()) {
      const state = pets.presentation(f);
      if (state === 'wait' && orders.get(id) && orders.get(id) !== 'wait') emit('wait', id, f.ch.feet);
      if (state === 'follow' && orders.get(id) === 'wait') emit('recall', id, f.ch.feet);
      orders.set(id, state);
    }
  }

  function defense() {
    let lastHit;
    for (const e of cb.events)
      if (e.type==='shoot' && built.has(e.by)) emit('fire',e.by,e.at,{target:e.to,projectile:e.projectile,direction:e.direction,pierce:e.pierce});
    for (const e of line.events) if (e.type === 'shot' || e.type === 'bounced') {
      const f = cb.foes.find(v => v.id === e.to);
      if (!f || f.obscured) continue;
      const end = e.at || at(f);
      const result = shotResult(e, cb.events);
      if (result === 'strike') lastHit = end;
      if (result) emit(result, e.by, end, { target:e.to, projectile:e.projectile, elapsed:e.elapsed, direction:e.direction, pierce:e.pierce });
    }
    if (!line.lost && waves?.held && waves.events.some(e => e.type === 'held'))
      emit('hold', 'guard', lastHit || ch.feet);
  }

  return {
    // During a paused menu a placement happens between steps. Compare committed
    // objects, not clicks, prices or a transient "put" message cleared on step.
    buildings(restoring=false) {
      if (!line) return;
      const current = new Map();
      for (const b of line.placements()) {
        if (!combatOnly && !restoring && built.get(b.id) !== b) emit('build', b.id, b.at);
        current.set(b.id, b);
      }
      built = current;
    },
    step() {
      if (!combatOnly) motion();
      combat();
      if (pets) companions();
      if (line) defense();
      battle();
    },
  };
}

export function createPerformance(context, { audio, view, reduced, audit, combatOnly = false }) {
  const trace = audit ? { events: [], rendered: [] } : null;
  let frame = 0, lean = 0, recoil = 0, landing = 0, previous = context.ch.yaw;
  // For a streaming defense scene prepare the one shared batch before
  // shader compilation, retaining lazy allocation elsewhere.
  const makeEffects = () => createEffects(view.scene, reduced, () => view.presentation.id, () => view.drawing?.active);
  let effects = context.warm ? makeEffects() : null;
  let waves = combatOnly ? null : context.mods.find(m => m.id === 'waves');
  const marks = waves && approachMarks(view.scene, context.level, reduced);
  let sample = bladeTrack(reduced);
  const queue = [], hilt = new Vector3();
  const emit = (key, subject, at, detail = {}) => {
    if (queue.length >= 96) return;
    const seq = trace && trace.events.length < 1500 ? trace.events.length : null;
    if (seq != null) trace.events.push({ key, subject, target: detail.target ?? null, frame,
      ...(detail.via ? {via:detail.via,at} : {}),
      ...(detail.projectile ? {projectile:detail.projectile, elapsed:detail.elapsed} : {}) });
    queue.push({ key, subject, ...detail, at: [...at], seq });
  };
  let actions=observeActions(context, emit, combatOnly);
  actions.buildings(true);

  return {
    buildings:()=>actions.buildings(), step:()=>actions.step(), trace, reduced,
    rebind(next) {
      context=next;
      actions=observeActions(next,emit,combatOnly);
      actions.buildings(true); // carrying a fort into the next day isn't building it again
      waves=combatOnly ? null : next.mods.find(m=>m.id==='waves');
      previous=next.ch.yaw;
      lean=recoil=landing=0;
      effects?.clear();
      queue.length=0;
      sample=bladeTrack(reduced);
    },
    // Several simulation steps can land in one draw. Don't hide a real sword
    // under the welcome close-up before its last strike has reached the screen.
    // Recruitment and the choice menu still happen on the committing step.
    welcome(actor) {
      return actor && queue.some(q => q.key === 'swing' && q.action === context.cb.hero.act) ? null : actor;
    },
    draw(dt, camera, rig, roaming, arrival, fromAbove) {
      const root = rig.root;
      marks?.(dt, fromAbove && (context.level.line.showApproach || waves.waitingForCall()), waves.incoming);
      const { ch } = context;
      if (!combatOnly && !reduced) {
        const delta = angle(ch.yaw - previous);
        previous = ch.yaw;
        const turn = ch.grounded && ch.anim.speed > 2 && dt > 0 ? Math.max(-1, Math.min(1, delta / dt / 6)) : 0;
        lean += (turn - lean) * (1 - Math.exp(-11 * dt));
        landing = Math.max(0, landing - dt);
      }
      recoil = Math.max(0, recoil - dt);
      const sounded = queue.length ? new Set() : null;
      for (const q of queue) {
        if (q.key === 'land') landing = 0.21;
        if (q.key === 'impact') recoil = 0.12;
        const { fx, notes } = CUES[q.key];
        const sound = !!(notes && !sounded.has(q.key) && audio.accent(notes));
        if (sound) sounded.add(q.key);
        q.fx = fx; q.sound = sound;
      }
      if (!reduced && !combatOnly) {
        root.rotation.z = -lean * 0.105;
        root.rotation.x = Math.sin(landing * Math.PI / 0.21) * 0.095;
      }
      if (!reduced && roaming && !arrival && recoil > 0)
        camera.rotateX(-0.009 * Math.sin(recoil * Math.PI / 0.12));
      const action = context.cb.hero.act;
      if (action?.frame) root.rotation.x = root.rotation.z = 0;
      // the pause when a blow bites holds its trail too: gone by the time the body moved again, the cut that bit looked like one through air
      const held = action?.kind === 'swing' && context.cb.hero.freeze > 0;
      const path = sample(rig, action, ch.anim.fight?.phase, held ? 0 : dt);
      for (const q of queue) {
        if (q.key === 'swing') {
          if (q.action !== action || !path) continue;
          q.samples = path.samples;
        }
        if (q.key === 'impact') {
          const body = view.impactBody(q.target);
          if (body) {
            q.at = contactPoint(q.edge || path?.samples.at(-1), body.feet, body.radius, body.height, ch.feet);
            if (q.seq != null) q.body = body;
          }
        }
        effects ??= makeEffects();
        effects.start(q, q.fx, q.sound);
      }
      if(context.cb.arrows?.length) effects ??= makeEffects();
      const lit = rig.inHand?.visible && root.visible && rig.edge && context.cb.hero.embers;
      if (lit) { effects ??= makeEffects(); rig.inHand.updateWorldMatrix(true, false); }
      effects?.frame(camera, dt, trace, frame, context.cb.arrows, fromAbove,
        lit ? { edge: rig.edge.map(p => hilt.fromArray(p).applyMatrix4(rig.inHand.matrixWorld).toArray()), embers: lit } : null, held);
      queue.length = 0;
      frame++;
    },
  };
}
