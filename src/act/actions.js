// The action table (plan SC.7, docs/24's three layers on the input): keys are bound to buttons, buttons to
// actions, and which action a button does depends on the situation. A new gameplay adds actions to this
// table, never a key of its own: "a feature, a key" (G, U, O, V…) is what the user turned down on 12-14.
//
//   BUTTONS   the physical buttons: the keys, mouse and gamepad buttons that press each, and its word on a
//             phone. input.js reads keys only through this table; ui.js shows the chips from it.
//   ACTIONS   what a button does: on a tap, on a hold (held past HOLD seconds), or for as long as it is
//             held ('held': the controller and the fight read it every step). `when` / `not`: flags of the
//             situation that must be on / off. Of the actions that fit, the highest `pri` wins.
//   FLAGS     the situation's flags (main.js works them out each frame from the modules). Each flag a rule
//             that reads properties: hasThunder is "a relic with power: thunder is in the bag", not "level 3".
//
// checkActions() tries every mix of the flags and finds two actions that would fight for one press (the
// same button, the same kind of press, both fitting, the same pri): that is a key conflict, and the tests
// hold the table to none. available() is what a phone shows: only the buttons that do something now, each
// named for what a tap on it does.
export const HOLD = 0.35; // seconds: held this long, a press is a hold, not a tap

export const BUTTONS = {
  jump: { keys: ['Space'], pad: [0], show: '空格', padShow: 'A', touch: '跳跃' },
  // (C is the one shown: with Ctrl held, a browser takes W for closing the page and nothing can stop it)
  crouch: { keys: ['ControlLeft', 'KeyC'], pad: [3], show: 'C', padShow: 'Y', touch: '下蹲' },
  sprint: { keys: ['ShiftLeft', 'ShiftRight'], pad: [10], show: 'Shift', padShow: 'L3', touch: '推远摇杆' },
  walk: { keys: ['AltLeft', 'KeyZ'], pad: [], show: 'Alt', padShow: null, touch: null },
  // the two hands of the mouse: left strikes, right is what the other hand does (blocks, lifts the shield, raises a
  // bow to the eye). A trigger each on a gamepad, so the right thumb stays on the view while a bow is drawn
  attack: { keys: ['Mouse0', 'KeyJ'], pad: [2, 7], show: '左键', padShow: 'RT', touch: '攻击' },
  guard: { keys: ['Mouse2', 'KeyK'], pad: [6], show: '右键', padShow: 'LT', touch: '格挡' },
  roll: { keys: ['KeyL', 'KeyE'], pad: [1], show: 'L', padShow: 'B', touch: '翻滚' },
  // locks on a foe; with the weapon away, at a person, what can be done to them (SR.3)
  lock: { keys: ['KeyQ', 'Mouse1'], pad: [11], show: 'Q', padShow: 'R3', touch: '锁定' },
  hook: { keys: ['KeyX'], pad: [5], show: 'X', padShow: 'RB', touch: '钩索' },
  use: { keys: ['KeyF'], pad: [12], show: 'F', padShow: '↑', touch: '互动' },
  power: { keys: ['KeyU'], pad: [13], show: 'U', padShow: '↓', touch: '大招' },
  bag: { keys: ['KeyB', 'KeyI'], pad: [8], show: 'B', padShow: 'Back', touch: '背包' },
  // the weapon wheel (SR.4, docs/26 §3): held, a ring to pick a weapon or a thing to use; let go takes it
  wheel: { keys: ['Tab'], pad: [4], show: 'Tab', padShow: 'LB', touch: '武器' },
};

// keys that are not the hero's actions: moving (the stick), the menu and the map, sound, and the debug keys
// (main.js). No button of the table may use one; the tests hold main.js to this list, so a gameplay key can
// only come in through the table.
export const SYSTEM = {
  stick: ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'],
  menu: ['Escape', 'KeyM', 'KeyN', 'KeyH', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0'],
  debug: ['KeyR', 'KeyT', 'KeyP', 'KeyY', 'Backslash', 'Quote', 'Backquote'],
};

export const FLAGS = {
  hasField: '能搬运和施放地表元素',
  hasThunder: '背包里有能放雷击的东西',
  hasSlow: '背包里有能放慢时间的东西',
  hasBag: '这一关有背包',
  hasOrders: '有可指挥的伙伴或图鉴',
  otherWeapon: '背包里还有别的武器',
  canUse: '够得着能互动的东西（开箱、说话、买卖……）',
  hasHook: '这一关有钩索',
  handThrows: '手里的武器能扔（武器带 throw，比如长矛）',
  handAims: '手里的武器要先瞄准（武器带 aim：弓、弩、手枪）',
  hasShield: '单手武器，另一只手拿着盾',
  hasModes: '这个游戏不止一种操作模式（比如能从上面看着摆东西，modes.js）',
};

export const ACTIONS = [
  // moving and fighting: always there, read every step by the controller and the fight
  { id: 'jump', button: 'jump', press: 'held', name: '跳跃' },
  { id: 'crouch', button: 'crouch', press: 'held', name: '下蹲' },
  { id: 'sprint', button: 'sprint', press: 'held', name: '冲刺' },
  { id: 'walk', button: 'walk', press: 'held', name: '慢走' },
  // a tap is a blow, held is a charged heavy blow (combat.js reads the button held)
  // attack is read every step by the fight: a tap is a light blow, held and let go the weapon's big move,
  // which the weapon decides (combat.js WEAPONS: heavy, or throw); the name says which for the phone and the help
  { id: 'attack', button: 'attack', press: 'held', name: '攻击', not: ['handThrows', 'handAims'] },
  { id: 'attack', button: 'attack', press: 'held', name: '攻击（长按扔出去）', when: ['handThrows'], not: ['handAims'] },
  // a bow is raised with the other button and drawn with this one: let go, it flies (combat.js, W.aim)
  { id: 'attack', button: 'attack', press: 'held', name: '按住拉弓，松手射出', when: ['handAims'] },
  { id: 'guard', button: 'guard', press: 'held', name: '格挡', not: ['handAims', 'hasShield'] },
  { id: 'guard', button: 'guard', press: 'held', name: '举盾', when: ['hasShield'], not: ['handAims'] },
  { id: 'guard', button: 'guard', press: 'held', name: '瞄准', when: ['handAims'] },
  { id: 'roll', button: 'roll', press: 'held', name: '翻滚' },
  { id: 'lock', button: 'lock', press: 'held', name: '锁定' },
  { id: 'hook', button: 'hook', press: 'held', name: '钩索', when: ['hasHook'] },
  // F: whatever is in reach says what (mods/index.js fAction names it: 开箱, 说话, 买卖…)
  { id: 'use', button: 'use', press: 'tap', name: '互动', when: ['canUse'] },
  // held, F goes to the next way of playing and back (modes.js, SB.2): from above to put things, then the body again
  { id: 'mode', button: 'use', press: 'hold', name: '换操作模式（从上面看 / 回到主角）', when: ['hasModes'] },
  // the great powers share one button: a tap is thunder; a hold slows time (a tap, when thunder is not had)
  // The environment uses the power shortcut only if it is vacant. Its
  // explicit toolbar control remains reachable alongside relic abilities.
  { id: 'element', button: 'power', press: 'tap', name: '元素', when: ['hasField'], not: ['hasThunder','hasSlow'] },
  { id: 'thunder', button: 'power', press: 'tap', name: '雷击', when: ['hasThunder'] },
  { id: 'slow', button: 'power', press: 'hold', name: '放慢时间', when: ['hasSlow', 'hasThunder'] },
  { id: 'slow', button: 'power', press: 'tap', name: '放慢时间', when: ['hasSlow'], not: ['hasThunder'] },
  // the bag: a tap opens it; a hold takes up the other weapon
  { id: 'bag', button: 'bag', press: 'tap', name: '背包', when: ['hasBag'] },
  { id: 'orders', button: 'bag', press: 'tap', name: '伙伴', when: ['hasOrders'], not: ['hasBag'] },
  { id: 'swap', button: 'bag', press: 'hold', name: '换武器', when: ['hasBag', 'otherWeapon'] },
  // the weapon wheel: open for as long as it is held (main.js, wheel.js)
  { id: 'wheel', button: 'wheel', press: 'held', name: '武器轮盘', when: ['hasBag'] },
];

const fits = (a, s) => (a.when || []).every((f) => s[f]) && !(a.not || []).some((f) => s[f]);

/** The action a press of a button does in a situation (s: { flag: bool }), or null. */
export function actionFor(button, press, s, list = ACTIONS) {
  let best = null;
  for (const a of list) if (a.button === button && a.press === press && fits(a, s) && (!best || (a.pri || 0) > (best.pri || 0))) best = a;
  return best;
}

// Same context for the live B key and for observing a game in the workshop.
export function management(world, mods) {
  return { hasBag: world.items.size > 0, command: mods.find((m) => m.shortcut && m.open) };
}

/** Whether a button does anything on a hold (then a tap waits for the release, or HOLD runs out). */
export const holds = (button, s, list = ACTIONS) => !!actionFor(button, 'hold', s, list);

/**
 * What a phone shows in a situation: the buttons that do something now, each with the word of what a tap
 * does and, if it has one, what a hold does. [{ button, tap, hold }] (tap, hold: action names or null).
 */
export function available(s, list = ACTIONS) {
  const out = [];
  for (const b of Object.keys(BUTTONS)) {
    const t = actionFor(b, 'tap', s, list) || actionFor(b, 'held', s, list); const h = actionFor(b, 'hold', s, list);
    if (t || h) out.push({ button: b, tap: t?.name || null, hold: h?.name || null });
  }
  return out;
}

/**
 * What is wrong with an action table: [] when nothing. Every action needs a known button, press and flags;
 * then every mix of the flags is tried, and two actions that fit one press at the same pri are a conflict,
 * as is a button that is both 'held' (read every step) and tapped or held for something else.
 */
export function checkActions(list = ACTIONS, buttons = BUTTONS, flags = FLAGS) {
  const bad = [];
  for (const a of list) {
    if (!buttons[a.button]) bad.push(`${a.id}：没有 ${a.button} 这个按钮`);
    if (!['tap', 'hold', 'held'].includes(a.press)) bad.push(`${a.id}：按法只有 tap、hold、held`);
    for (const f of [...(a.when || []), ...(a.not || [])]) if (!(f in flags)) bad.push(`${a.id}：没有 ${f} 这种情况`);
  }
  // no two keys on two buttons
  const owner = {};
  for (const [b, d] of Object.entries(buttons)) {
    for (const k of [...d.keys, ...d.pad.map((n) => `Pad${n}`)]) { if (owner[k]) bad.push(`${k} 同时是 ${owner[k]} 和 ${b} 的键`); owner[k] = b; }
  }
  const sys = Object.values(SYSTEM).flat();
  for (const [b, d] of Object.entries(buttons)) for (const k of d.keys) if (sys.includes(k)) bad.push(`${b} 用了系统键 ${k}`);
  if (bad.length) return bad;
  const names = Object.keys(flags); const seen = new Set();
  for (let m = 0; m < 1 << names.length; m++) {
    const s = Object.fromEntries(names.map((f, i) => [f, !!(m & (1 << i))]));
    for (const b of Object.keys(buttons)) {
      const by = { tap: [], hold: [], held: [] };
      for (const a of list) if (a.button === b && fits(a, s)) by[a.press].push(a);
      for (const [press, as] of Object.entries(by)) {
        const top = Math.max(...as.map((a) => a.pri || 0));
        const tied = as.filter((a) => (a.pri || 0) === top);
        if (tied.length > 1) seen.add(`${b} 的${{ tap: '点按', hold: '长按', held: '按住' }[press]}：${tied.map((a) => a.name).join('、')}同时都能做（${names.filter((f) => s[f]).map((f) => flags[f]).join('，') || '什么都没有的时候'}）`);
      }
      if (by.held.length && (by.tap.length || by.hold.length)) seen.add(`${b}：按住一直有用（${by.held.map((a) => a.name).join('、')}），就不能再点按或长按做别的（${[...by.tap, ...by.hold].map((a) => a.name).join('、')}）`);
    }
  }
  return [...seen];
}

/**
 * Taps and holds out of a button's up and down (one per button that has a tap or a hold): feed it each
 * frame whether the button is down; it says 'tap' on the frame a short press ends, 'hold' on the frame a
 * press reaches HOLD (once), or null. A button with no hold action taps as it goes down (no wait).
 */
export function createPress(hold = HOLD) {
  let down = false; let t = 0; let fired = false; let captured = false;
  return {
    // A menu consumes this press, never the next one. A release and
    // another press can both arrive between frames on a slow device.
    cancel(isDown) { captured = isDown; down = false; },
    step(isDown, dt, canHold = true, hit = false) {
      if (captured && isDown && !hit) return null;
      captured = false;
      // If both edges fell between reads the press already ended. Treating hit
      // as a held key would merge consecutive taps into an unintended hold.
      if (hit && !isDown) { down = false; return 'tap'; }
      let out = null;
      if (isDown && !down) { t = 0; fired = false; if (!canHold) { out = 'tap'; fired = true; } }
      else if (isDown && down) { t += dt; if (!fired && canHold && t >= hold) { out = 'hold'; fired = true; } }
      else if (!isDown && down && !fired) out = 'tap';
      down = isDown;
      return out;
    },
  };
}
