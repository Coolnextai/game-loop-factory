// The hero's abilities, measured by playing them in small generated levels:
// the highest step walked up, the steepest slope walked, how high and how far
// a jump goes, the highest ledge vaulted and grabbed, how far a roll carries
// (from standing and out of a run) and how far off a foe the first blow still lands. These numbers are what a
// level generator must respect for a level to be passable, so they come from
// the controller itself, never from a table someone keeps by hand.
import { makeScene, run } from './sim.js';

const ground = { kind: 'box', at: [0, -1, 0], size: [200, 1, 200] };
const level = (pieces) => ({ name: 'measure', spawn: [0, 0, 0], killY: -10, pieces: [ground, ...pieces] });

/** Highest value in [lo, hi] for which ok(v) holds, assuming ok is monotone (true then false). */
function highest(lo, hi, ok, eps = 0.02) {
  if (!ok(lo)) return null;
  while (hi - lo > eps) { const mid = (lo + hi) / 2; if (ok(mid)) lo = mid; else hi = mid; }
  return lo;
}

export function measureAbilities(R, tune = {}) {
  const walkTo = (pieces, at, secs, input) => { const sc = makeScene(R, level(pieces), { at, yaw: 0, tune }); run(sc, secs, input); return sc.ch; };
  const forward = () => ({ move: [0, 1] });

  // a block of height h ahead: walked up without jumping?
  const step = highest(0.05, 1.0, (h) => walkTo([{ kind: 'box', at: [0, 0, 16.5], size: [3, h, 30] }], [0, 0, 0], 1.5, forward).feet[1] > h - 0.05);

  // a ramp of angle a: walked up to its top platform?
  const slope = highest(5, 80, (a) => {
    const h = 3 * Math.tan(a * Math.PI / 180);
    return walkTo([{ kind: 'ramp', at: [0, 0, 3.5], size: [3, h, 3] }, { kind: 'box', at: [0, 0, 20], size: [3, h, 30] }], [0, 0, 0], 3, forward).feet[1] > h - 0.1;
  }, 0.5);

  // standing jump: the peak of the feet
  const jumpHigh = (() => {
    const sc = makeScene(R, level([]), { at: [0, 0, 0], tune }); let peak = 0;
    run(sc, 1.2, (t, ch) => { peak = Math.max(peak, ch.feet[1]); return { jump: t < 0.6 }; });
    return peak;
  })();

  // running jump across a gap between two platforms 1 m high (take-off at the edge)
  const gap = (sprint) => highest(0.5, 8, (g) => {
    const pieces = [{ kind: 'box', at: [0, 0, 0], size: [3, 1, 20] }, { kind: 'box', at: [0, 0, 10 + g + 20], size: [3, 1, 40] }];
    // long enough to reach the edge and land; on the far side means across
    const ch = walkTo(pieces, [0, 1, -8], 7, (t, c) => ({ move: [0, 1], sprint, jump: c.feet[2] > 9.7 && c.feet[2] < 10 }));
    return ch.feet[1] > 0.9 && ch.feet[2] > 10 + g;
  }, 0.05);

  // a wall of height h ahead: on top after a jump (vault or hang and climb)?
  const onTop = (h, holdJump) => walkTo([{ kind: 'box', at: [0, 0, 16.5], size: [3, h, 30] }], [0, 0, 0], 3.5, (t) => ({ move: [0, 1], jump: holdJump ? t > 0.15 && t < 0.7 : t > 0.15 && t < 0.17 })).feet[1] > h - 0.05;
  const climb = highest(0.5, 5, (h) => onTop(h, true), 0.05);
  const vault = highest(0.45, 2, (h) => {
    const sc = makeScene(R, level([{ kind: 'box', at: [0, 0, 16.5], size: [3, h, 30] }]), { at: [0, 0, 0], tune });
    // jump right in front of the wall (its face is at z = 1.5)
    const tr = run(sc, 2, (t, c) => ({ move: [0, 1], jump: c.feet[2] > 0.85 && c.feet[2] < 1.15 }));
    return tr.some((s) => s.pose === 'vault') && sc.ch.feet[1] > h - 0.05;
  }, 0.05);

  // the fight: a roll from standing; the farthest dummy (its middle) the first blow from standing lands on
  const roll = (() => {
    const sc = makeScene(R, level([]), { at: [0, 0, 0], tune, combat: true });
    run(sc, 1.2, (t) => ({ roll: t < 0.05 }));
    return sc.ch.feet[2];
  })();
  // a roll out of a run: how far the roll itself goes (it comes out running)
  const rollRun = (() => {
    const sc = makeScene(R, level([]), { at: [0, 0, 0], tune, combat: true });
    run(sc, 1.5, () => ({ move: [0, 1] }));
    const z0 = sc.ch.feet[2]; let z1 = null;
    run(sc, 0.8, (t) => { if (z1 == null && t > 0.05 && sc.cb.hero.act?.kind !== 'roll') z1 = sc.ch.feet[2]; return { move: [0, 1], roll: t < 0.05 }; });
    return z1 - z0;
  })();
  const reach = highest(0.6, 5, (d) => {
    const sc = makeScene(R, level([{ kind: 'foe', type: 'dummy', at: [0, 0, d], yaw: 180 }]), { at: [0, 0, 0], tune, combat: true });
    run(sc, 0.8, (t) => ({ attack: t < 0.05 }));
    return sc.cb.foes[0].hp < sc.cb.foes[0].hpMax;
  }, 0.02);

  // swimming in deep water (3 m), a bank h over the surface ahead: climbed out onto it?
  const swimOut = highest(0.3, 2, (h) => {
    const pieces = [{ kind: 'water', at: [0, 0, 0], size: [10, 3, 10] }, { kind: 'box', at: [0, 0, 16.5], size: [3, 3 + h, 30] }];
    return walkTo(pieces, [0, 0, 0], 4, forward).feet[1] > 3 + h - 0.05;
  }, 0.02);

  // diving (crouch held, sprinting ahead) in water 4 m deep: how far the hero gets from where its
  // head went under to where its breath ran out
  const diveDist = (() => {
    const sc = makeScene(R, level([{ kind: 'water', at: [0, 0, 40], size: [10, 4, 100] }]), { at: [0, 2.6, 0], yaw: 0, tune });
    let from = null; let to = null;
    for (let i = 0; i < 60 * 30 && to == null; i++) {
      const before = [...sc.ch.feet];
      run(sc, 1 / 60, () => ({ move: [0, 1], sprint: true, crouch: true }));
      if (from == null && sc.ch.headUnder) from = before[2];
      if (sc.ch.drowned) to = before[2];
    }
    return Math.round((to - from) * 100) / 100;
  })();

  // the hook (mods/hook.js), picked up where the hero stands, shot (a tap) at the face of a far edge
  // 0.3 m under its top: the widest gap crossed from 1 m back from the near edge (both 1 m high), and
  // the highest wall gone up from 1.5 m out
  const hooked = (pieces, at, aimAt, ok) => {
    const sc = makeScene(R, level([...pieces, { kind: 'key', id: 'hook', at }]), { at, yaw: 0, tune });
    run(sc, 0.2); run(sc, 3, (t) => ({ hook: t < 0.05, aimAt }));
    return ok(sc.ch);
  };
  const hookGap = highest(4, 24, (g) => hooked(
    [{ kind: 'box', at: [0, 0, 0], size: [3, 1, 20] }, { kind: 'box', at: [0, 0, 10 + g + 20], size: [3, 1, 40] }],
    [0, 1, 9], [0, 0.7, 10 + g], (ch) => ch.feet[1] > 0.9 && ch.feet[2] > 10 + g && ch.mode === 'ground',
  ), 0.05);
  const hookUp = highest(1, 24, (h) => hooked(
    [{ kind: 'box', at: [0, 0, 17], size: [3, h, 30] }],
    [0, 0, 0.5], [0, h - 0.3, 2], (ch) => ch.feet[1] > h - 0.05 && ch.mode === 'ground',
  ), 0.05);

  const T = makeScene(R, level([]), { tune }).ch.T;
  return {
    stepUp: step, maxSlope: slope, jumpHeight: jumpHigh,
    runGap: gap(false), sprintGap: gap(true), vault, climbOnto: climb, swimOut, diveDist, roll, rollRun, reach, hookGap, hookUp,
    height: T.height, crouchHeight: T.crouchHeight, swimDepth: T.swimDepth, breath: T.breath,
    speeds: { walk: T.walk, run: T.run, sprint: T.sprint, crouch: T.crouchSpeed, swim: T.swim, climb: T.climb },
  };
}

export const ABILITY_NAMES = {
  stepUp: ['直接走上的台阶', 'm'], maxSlope: ['能走上的坡', '°'], jumpHeight: ['原地跳高', 'm'],
  runGap: ['跑跳过的沟', 'm'], sprintGap: ['冲刺跳过的沟', 'm'], vault: ['一跳翻上的矮墙', 'm'], climbOnto: ['跳起扒边再爬上的墙', 'm'], swimOut: ['游泳时爬得上的岸（高出水面）', 'm'],
  diveDist: ['憋一口气潜过的距离（冲刺游）', 'm'],
  hookGap: ['用钩索拉过的沟', 'm'], hookUp: ['用钩索拉上的墙', 'm'],
  roll: ['站着翻滚一次的距离', 'm'], rollRun: ['跑动中翻滚一次的距离（滚完接着跑）', 'm'], reach: ['站着出第一刀能砍到的敌人（到它中心）', 'm'],
  height: ['身高', 'm'], crouchHeight: ['蹲下高度（能钻的洞要高过它）', 'm'], swimDepth: ['水深超过它就游泳', 'm'],
  breath: ['憋气', 's'],
};
