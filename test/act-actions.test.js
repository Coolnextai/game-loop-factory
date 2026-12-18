// The action table (src/act/actions.js, plan SC.7): keys are bound to buttons and buttons to actions, the
// same button does different things by the situation, no two actions fight for one press in any mix of the
// situation, a new gameplay adds actions and never a key of its own, and a phone shows only the buttons
// that do something now, named for what they do. Presses are worked out as main.js does each frame.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ACTIONS, BUTTONS, FLAGS, SYSTEM, HOLD, actionFor, available, holds, checkActions, createPress } from '../src/act/actions.js';

const DT = 1 / 60;
const none = Object.fromEntries(Object.keys(FLAGS).map((f) => [f, false]));
const sit = (on = {}) => ({ ...none, ...on });

test('the table holds together: no two actions on one press in any situation, no key on two buttons', () => {
  assert.deepEqual(checkActions(), []);
  // the thunder and the slowing of time once had a key each (U, O), the weapon swap one (V): now none
  for (const k of ['KeyO', 'KeyV', 'KeyG']) assert.ok(!Object.values(BUTTONS).some((b) => b.keys.includes(k)), `${k} is a key again`);
});

test('the check finds a conflict: two actions on one press, a held button also tapped, a key twice, a system key', () => {
  const kite = [...ACTIONS, { id: 'kite', button: 'power', press: 'tap', name: '放风筝', when: ['hasThunder'] }];
  assert.match(checkActions(kite).join('\n'), /power 的点按：雷击、放风筝同时都能做（背包里有能放雷击的东西/);
  // "hold attack to throw" while attack is read held every step (the heavy blow): the check stops it
  const toss = [...ACTIONS, { id: 'throw', button: 'attack', press: 'hold', name: '扔' }];
  assert.match(checkActions(toss).join('\n'), /attack：按住一直有用（攻击），就不能再点按或长按做别的（扔）/);
  assert.match(checkActions(ACTIONS, { ...BUTTONS, kick: { keys: ['KeyJ'], pad: [], show: 'J', touch: '踢' } }).join('\n'), /KeyJ 同时是 attack 和 kick 的键/);
  assert.match(checkActions(ACTIONS, { ...BUTTONS, kick: { keys: ['KeyM'], pad: [], show: 'M', touch: '踢' } }).join('\n'), /kick 用了系统键 KeyM/);
  assert.match(checkActions([...ACTIONS, { id: 'x', button: 'use', press: 'tap', name: 'x', when: ['flying'] }]).join('\n'), /没有 flying 这种情况/);
});

test('one button, by the situation: the powers on U, the bag and the weapon swap on I', () => {
  assert.equal(actionFor('power', 'tap', sit()), null);
  assert.equal(actionFor('power', 'tap', sit({ hasThunder: true })).name, '雷击');
  assert.equal(actionFor('power', 'hold', sit({ hasThunder: true })), null);
  assert.equal(actionFor('power', 'tap', sit({ hasSlow: true })).name, '放慢时间');
  assert.equal(actionFor('power', 'tap', sit({ hasSlow: true, hasThunder: true })).name, '雷击');
  assert.equal(actionFor('power', 'hold', sit({ hasSlow: true, hasThunder: true })).name, '放慢时间');
  assert.equal(actionFor('bag', 'tap', sit({ hasBag: true })).name, '背包');
  assert.equal(actionFor('bag', 'hold', sit({ hasBag: true })), null);
  assert.equal(actionFor('bag', 'hold', sit({ hasBag: true, otherWeapon: true })).name, '换武器');
});

test('the phone shows what can be done now, named for it', () => {
  const show = (s) => Object.fromEntries(available(s).map((a) => [a.button, [a.tap, a.hold]]));
  assert.equal(show(sit()).power, undefined);
  assert.equal(show(sit()).bag, undefined);
  assert.equal(show(sit()).hook, undefined);
  assert.deepEqual(show(sit()).attack, ['攻击', null]);
  assert.deepEqual(show(sit({ hasBag: true })).bag, ['背包', null]);
  assert.deepEqual(show(sit({ hasBag: true, otherWeapon: true })).bag, ['背包', '换武器']);
  assert.deepEqual(show(sit({ hasSlow: true })).power, ['放慢时间', null]);
  assert.deepEqual(show(sit({ hasSlow: true, hasThunder: true })).power, ['雷击', '放慢时间']);
  assert.deepEqual(show(sit({ hasHook: true })).hook, ['钩索', null]);
});

// a press as main.js reads it: the button held for `secs`, then let go, a frame at a time; what it did
function press(b, secs, s) {
  const p = createPress(); const did = [];
  const run = (on, n) => { for (let i = 0; i < n; i++) { const e = p.step(on, DT, holds(b, s)); const a = e && actionFor(b, e, s); if (a) did.push(a.id); } };
  run(true, Math.max(1, Math.round(secs / DT))); run(false, 3);
  return did;
}

test('pressed for real: a tap and a hold of one button do two things, once each, and only when they can', () => {
  const both = sit({ hasThunder: true, hasSlow: true, hasBag: true, otherWeapon: true });
  assert.deepEqual(press('power', 0.1, both), ['thunder']);
  assert.deepEqual(press('power', 1.0, both), ['slow'], 'a hold slows time, and letting go does not then thunder');
  assert.deepEqual(press('power', HOLD + 0.05, both), ['slow']);
  assert.deepEqual(press('bag', 0.05, both), ['bag']);
  assert.deepEqual(press('bag', 0.6, both), ['swap']);
  // nothing to hold for: the bag opens as the button goes down, without waiting, and a long press is one tap
  const bagOnly = sit({ hasBag: true });
  const p = createPress(); assert.equal(p.step(true, DT, holds('bag', bagOnly)), 'tap');
  assert.deepEqual(press('bag', 1.0, bagOnly), ['bag']);
  assert.deepEqual(press('power', 0.1, sit()), [], 'no power, nothing');
  assert.deepEqual(press('power', 0.1, sit({ hasSlow: true })), ['slow']);
});

test('quick use taps on consecutive slow frames never become a switch of mode', () => {
  const use = createPress();
  for (let i = 0; i < 10; i++) assert.equal(use.step(false, 0.1, true, true), 'tap');
  assert.equal(use.step(false, 0.1), null);
  assert.equal(use.step(true, 0.1, true, true), null);
  assert.equal(use.step(true, HOLD + 0.1), 'hold');
  assert.equal(use.step(false, 0.1), null);
  assert.equal(use.step(true, 0.1, true, true), null);
  assert.equal(use.step(false, 0.1), 'tap');
});

test('no gameplay key outside the table: main.js and input.js name only system keys', () => {
  const sys = Object.values(SYSTEM).flat();
  for (const f of ['main.js', 'input.js']) {
    const src = fs.readFileSync(new URL(`../src/act/${f}`, import.meta.url), 'utf8');
    const named = [...src.matchAll(/'((?:Key|Digit)[A-Z0-9]|Backslash|Backquote|Quote)'/g)].map((m) => m[1]);
    for (const k of named) assert.ok(sys.includes(k), `${f} names ${k}, a key outside the action table`);
  }
});

test('a weapon that throws changes what the attack button says, not what it is (SC.7)', () => {
  assert.equal(actionFor('attack', 'held', {}).name, '攻击');
  assert.equal(actionFor('attack', 'held', { handThrows: true }).name, '攻击（长按扔出去）');
  assert.deepEqual(checkActions(), []);
});
