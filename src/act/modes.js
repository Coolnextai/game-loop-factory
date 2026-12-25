// Ways of playing (plan SB.2, docs/28 §3; the user, 12-16: "塔防玩法甚至可以影响视角和操作方式"). A mode is a view,
// the controls and the screen, declared together: the body (the hero himself, from behind or from his eyes) and,
// first of the new ones, seen from above (the whole ground under the view, a click or a tap on a place puts
// something there). A game has the body and every other mode something in it can be used with; it goes from one
// to the other with one button (actions.js: mode), and nothing is lost on the way: the hero waits unless delegated,
// the world goes on, the view comes back where it was.
//
// What can be pointed at from above is not listed here: any module that has places to act on from afar says so
// (targets(): [{ id, at, name, word }], point(id): what F at it would do; MOD.point: { kinds, level } says which
// pieces those are and what of the level they need, for the stage), so a new module with places is pointed at
// from above in every game at once. A game can keep a mode out or start in one: level.modes { off?: [ids], start?, assist?, battle? }.
//
// Pure data and pure functions: no three.js, no DOM. The runtime (main.js) draws and reads the input.

import { createGuardPilot } from './hero-assist.js';
import { createBattle } from './battle.js';
import { edgeDistance } from './place.js';

export const MODES = [
  {
    id: 'body', name: '身体', about: '控制主角本人：走、跑、跳、打、藏，第三人称或第一人称（部件“视角”选）',
    view: { kind: 'follow' },
    controls: [], // the body's are the action table's own (actions.js), shown as they are now
    uses: () => true,
  },
  {
    id: 'top', name: '俯视', about: '从上面看整片地：点地上能摆、能建的地方，选摆什么；主角默认等在原地，世界照常走',
    view: { kind: 'top', height: 20, min: 8, max: 45, pitch: 62, pan: 1.1, reach: 2.6 },
    // what a person does here and how (the words on the screen; the keys of the switch are the action table's)
    controls: [
      { do: 'point', name: '选地方', key: '点', touch: '点' },
      { do: 'pan', name: '挪镜头', key: 'WASD / 拖动', touch: '拖动' },
      { do: 'orbit', name: '旋转和俯仰', key: '右键拖动', touch: '双指平移' },
      { do: 'zoom', name: '拉远拉近', key: '滚轮', touch: '双指' },
    ],
    // there is something to point at from above (places, or ground where things go anywhere)
    // A post can become usable after the first recruit. Modes are set up
    // once, while the actual list of targets changes throughout the run.
    uses: (mods) => mods.some((m) => m.canPointLater || m.targets?.().length || m.ground),
  },
];
export const modeOf = (id) => MODES.find((m) => m.id === id) || null;

/** The modes a level has, in order (the body first), with the modules made for it. */
export function modesOf(level, mods) {
  const off = new Set(level.modes?.off || []);
  return MODES.filter((m) => m.id === 'body' || (!off.has(m.id) && m.uses(mods)));
}

/** What a level's modes field gets wrong: [] when nothing (level.js). */
export function checkModes(modes) {
  if (modes == null) return [];
  const bad = [];
  if(modes.battle!=null && typeof modes.battle!=='boolean')bad.push('双向战场必须是开关');
  if(modes.assist!=null && typeof modes.assist!=='boolean')bad.push('主角托管必须是开关');
  for (const id of modes.off || []) if (!modeOf(id)) bad.push(`没有叫 ${id} 的操作模式（${MODES.map((m) => m.id).join('、')}）`);
  if (modes.off?.includes('body')) bad.push('身体模式不能关');
  if (modes.start && !modeOf(modes.start)) bad.push(`开始的模式 ${modes.start} 不存在`);
  return bad;
}

/**
 * Which mode a scene is in (main.js, sim.js): the list it has, the one now; next() goes to the next one round (the
 * switch button). body(intent) is what the hero gets from the input: manual in body view, idle or
 * explicitly guarded from above. The camera never supplies combat input to the guard.
 */
export function createModeState(level, mods, cb, world) {
  const list = modesOf(level, mods);
  const start = list.find((m) => m.id === level.modes?.start) || list[0];
  const pilot = level.modes?.assist && cb && level.line?.guard && mods.some(m=>m.id==='line')
    ? createGuardPilot(cb,mods,level.line.guard,world,level) : null;
  const st = { list, now: start, changed: 0, canAssist:!!pilot, assist:false, get guarding(){return pilot?.target;} };
  const line=mods.find(m=>m.id==='line'), waves=mods.find(m=>m.id==='waves');
  const battle=st.battle=pilot && level.modes.battle && line.ranks && waves?.muster && level.waves.manual && level.waves.watch?.regroup
    ? createBattle({cb,level,line,waves,mods,world,reset:pilot.reset}) : null;
  st.setAssist = on => {
    const active=!!(on && !waves?.spectating && pilot && st.now.id==='top');
    if(active!==st.assist)pilot.reset();
    return st.assist=active;
  };
  st.set = (id) => { if(waves?.spectating && id!=='top')return st.now; const m = list.find((x) => x.id === id); if (m && m !== st.now && !battle?.exercise) { battle?.resume(); st.setAssist(false); st.now = m; st.changed++; } return st.now; };
  st.next = () => st.set(list[(list.indexOf(st.now) + 1) % list.length].id);
  st.after = () => list[(list.indexOf(st.now) + 1) % list.length]; // where the switch would go
  st.body = (it) => {
    if(waves?.spectating)return {move:[0,0]};
    if(battle?.delegated)return battle.input(it,pilot);
    if(st.now.id==='body')return it;
    return st.assist?pilot.step():{move:[0,0],jump:false,crouch:false,sprint:false,walk:false,camYaw:it.camYaw,aim:it.aim,view:it.view};
  };
  return st;
}

/** Every place that can be pointed at now, from every module: [{ mod, id, at, name, word }]. */
export function targetsOf(mods) {
  return mods.flatMap((m) => (m.targets ? m.targets().map((t) => ({ ...t, mod: m.id })) : []));
}

/** The place nearest a point on the ground, within reach (m), or null. */
export function nearestTarget(targets, at, reach) {
  let best = null; let d0 = reach;
  for (const t of targets) {
    const d = Math.hypot(t.at[0] - at[0], t.at[2] - at[2]);
    // Camera framing searches the entire scene. A ground click only selects
    // a structure within its footprint. Keep the assist radius on fixed maps.
    if (reach !== Infinity && (t.span ? edgeDistance(at,t.at,t.span,t.yaw)>.12 : d > (t.pickRadius ?? reach))) continue;
    if (d < d0) { d0 = d; best = t; }
  }
  return best;
}

/**
 * The ground under the pointer, for a module that lets things go anywhere (MOD.ground(at): place.js's where and
 * whether): { mod, id: 'ground', ground: true, at (where it would stand), ok, word (what pointing does, or why not) }.
 */
export function groundTargetOf(mods, at) {
  for (const m of mods) { const g = m.ground?.(at); if (g) return { ...g, mod: m.id, id: 'ground', ground: true, name: '空地' }; }
  return null;
}

/** Points at a place (or a piece of ground): the module that has it does what F at it does. Returns what it said, or null. */
export function pointAt(mods, t) {
  const m = mods.find((x) => x.id === t?.mod);
  if (t?.ground) return m?.pointGround ? m.pointGround(t.at) : null;
  return m?.point ? m.point(t.id) : null;
}

/**
 * The view from above: a point on the ground it looks at (focus), how high, turned which way (yaw, the body's
 * view's when it came up). step() pans along the ground as the view is turned and zooms; where() is the
 * camera: { pos, look }. The ground under the screen is the runtime's (a ray through the pixel).
 */
export function createTopView(V = modeOf('top').view) {
  const t = { focus: [0, 0, 0], height: V.height, pitch: V.pitch, yaw: 0, home: null };
  t.start = (at, yaw) => { t.focus = [...at]; t.yaw = yaw; t.pitch = V.pitch; t.home = [...at]; };
  /** pan: [right, forward] in screen units (a stick, or a drag as a share of the screen); zoom: > 0 farther. */
  t.step = (dt, { pan = [0, 0], drag = null, zoom = 0, turn = [0, 0] } = {}) => {
    t.yaw += turn[0];
    t.pitch = Math.max(22, Math.min(88, t.pitch + turn[1]*180/Math.PI));
    t.height = Math.min(V.max, Math.max(V.min, t.height * Math.exp(zoom)));
    const f = [Math.sin(t.yaw), Math.cos(t.yaw)]; const r = [-Math.cos(t.yaw), Math.sin(t.yaw)];
    // a stick pans as fast as the view is high; a drag moves the ground under the finger (a share of what is seen)
    const k = V.pan * t.height * dt; const g = t.height * 1.1;
    const dx = pan[0] * k + (drag ? -drag[0] * g : 0); const dz = pan[1] * k + (drag ? drag[1] * g : 0);
    t.focus = [t.focus[0] + r[0] * dx + f[0] * dz, t.focus[1], t.focus[2] + r[1] * dx + f[1] * dz];
    // never far from where it came up (the level is not endless)
    const off = [t.focus[0] - t.home[0], t.focus[2] - t.home[2]]; const L = Math.hypot(...off); const max = 90;
    if (L > max) t.focus = [t.home[0] + off[0] / L * max, t.focus[1], t.home[2] + off[1] / L * max];
  };
  t.where = () => {
    // Rotate about the same ground point at a constant distance, even close to the horizon.
    const p = t.pitch * Math.PI / 180;
    const radius = t.height / Math.sin(V.pitch * Math.PI / 180);
    const back = radius * Math.cos(p);
    return { pos: [t.focus[0] - Math.sin(t.yaw) * back, t.focus[1] + radius * Math.sin(p), t.focus[2] - Math.cos(t.yaw) * back], look: [...t.focus], tooClose: false };
  };
  return t;
}

/** The words for the screen in a mode: its name, and each control as "key 做什么" (touch: a phone's). */
export function modeWords(mode, { touch = false, switchKey = '长按 F', next = null, point = '' } = {}) {
  const ctl = mode.controls.map((c) => c.do === 'point' && point ? point : `${touch ? c.touch : c.key} ${c.name}`);
  const go = !next ? '' : next.id === 'body' ? '回到主角' : next.name;
  // On a phone the actual switch is already beside the gestures.
  if (next && !touch) ctl.push(`${switchKey} ${next.id === 'body' ? go : '切到' + go}`);
  return { name: mode.name, go, line: ctl.join(' · ') };
}

/**
 * The part (parts.js): a game with more than one way of playing has it. Its stage (stage.js) stands every place
 * that can be pointed at from above (what modules say with MOD.point: { kinds, level }) on flat ground, with what
 * of the level they need to work (the line's things to put, kept at the stage's back), gold to spend, and starts
 * from above: point, choose, put; hold F to go down into the body and back. Made from the modules (mods), so a new
 * module with places is on it at once.
 */
export function modesPart(mods) {
  const pointing = () => mods.filter((m) => m.point);
  const pointable = (p) => pointing().some((m) => m.point.kinds.includes(p.kind));
  const onMap = (spec) => (spec.pieces || []).some(pointable) || pointing().some((m) => m.point.level?.some((k) => spec[k]));
  return {
    id: 'modes', name: '操作模式', group: 'screen', pick: 'always', stage: 'try', components: [],
    about: '怎么玩：控制主角本人，还是从上面看着点地摆东西、建东西；一个游戏可以有几种，长按 F 来回切，切过去切回来什么都不丢',
    in: onMap,
    show: {
      keys: ['use'], mode: 'top', start: { gold: 300 }, mine: pointable, onMap,
      // what of the level the places need (the line: what can be put; what it keeps stands behind the hero)
      fields: (spec) => Object.fromEntries(pointing().flatMap((m) => m.point.level || []).filter((k) => spec[k]).map((k) => [k, k === 'line' ? { ...spec.line, guard: { ...spec.line.guard, at: [0, -12] } } : spec[k]])),
    },
  };
}
