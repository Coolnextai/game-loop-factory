// Gameplay: picking cards (src/act/mods/cards.js) and the modifiers under it (src/act/modifiers.js).
// A modifier changes the base's numbers and taking it off gives them back; the floaty cards make a
// jump last longer, the double jump goes higher than one jump, the heavy hand hits harder; an altar
// offers three cards, the pick becomes a modifier, the next visit offers others, "clear" clears.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { MOVE } from '../src/act/controller.js';
import { createModifiers, checkModifier } from '../src/act/modifiers.js';
import { CARDS } from '../src/act/mods/cards.js';

await R.init();
const gym = JSON.parse(fs.readFileSync(new URL('../src/act/levels/gym.json', import.meta.url), 'utf8'));
const card = (id) => CARDS.find((c) => c.id === id);
const flat = (extra = []) => ({ name: 'flat', spawn: [0, 0, 0], spawnYaw: 0, killY: -20, pieces: [{ kind: 'box', at: [0, -1, 0], size: [60, 1, 60] }, ...extra] });
const cardsOf = (sc) => sc.mods.find((m) => m.id === 'cards');

/** One jump from standing: how long the feet are off the ground, and how high they get. */
function jump(sc, { again = false } = {}) {
  run(sc, 0.5);
  const y0 = sc.ch.feet[1]; let top = y0; let air = 0; let left = false;
  for (let i = 0; i < 600; i++) {
    const t = i / 60;
    run(sc, 1 / 60, () => ({ jump: i < 2 || (again && i >= 24 && i < 26) }));
    top = Math.max(top, sc.ch.feet[1]);
    if (!sc.ch.grounded) { left = true; air += 1 / 60; } else if (left && t > 0.1) break;
  }
  return { air, height: top - y0 };
}

test('modifiers change the base numbers and give them back; bad ones are refused', () => {
  const sc = makeScene(R, flat(), { combat: true });
  const md = createModifiers({ hero: sc.ch, combat: sc.cb });
  md.add({ id: 'a', name: 'A', move: { jumpHeight: 'x2', airJumps: '+1' }, fight: { dmgMul: 'x1.5', staminaMax: '+20' } });
  assert.equal(sc.ch.T.jumpHeight, MOVE.jumpHeight * 2);
  assert.equal(sc.ch.T.airJumps, 1);
  assert.equal(sc.cb.hero.dmgMul, 1.5);
  assert.equal(sc.cb.hero.staminaMax, 120);
  md.add({ id: 'b', name: 'B', move: { jumpHeight: 'x1.5' } });
  assert.equal(sc.ch.T.jumpHeight, MOVE.jumpHeight * 3);
  md.clear();
  assert.equal(sc.ch.T.jumpHeight, MOVE.jumpHeight);
  assert.equal(sc.ch.T.airJumps, 0);
  assert.equal(sc.cb.hero.dmgMul, 1);
  assert.equal(sc.cb.hero.staminaMax, 100);
  assert.ok(checkModifier({ id: 'x', name: 'X', move: { flying: 'x2' } }).length);
  assert.ok(checkModifier({ id: 'x', name: 'X', move: { run: '2' } }).length);
  assert.throws(() => md.add({ id: 'x', name: 'X', fight: { luck: '+1' } }));
  for (const c of CARDS) assert.deepEqual(checkModifier(c), [], c.id);
});

test('the floaty cards: a jump lasts longer; the spring goes higher; the double jump goes higher still', () => {
  const base = jump(makeScene(R, flat()));
  const feather = makeScene(R, flat()); createModifiers({ hero: feather.ch }).add(card('feather'));
  const moon = makeScene(R, flat()); createModifiers({ hero: moon.ch }).add(card('moon'));
  const spring = makeScene(R, flat()); createModifiers({ hero: spring.ch }).add(card('spring'));
  const f = jump(feather); const m = jump(moon); const s = jump(spring);
  assert.ok(f.air > base.air * 1.4, `feather ${f.air.toFixed(2)} s against ${base.air.toFixed(2)} s`);
  assert.ok(Math.abs(f.height - base.height) < 0.15, 'the same height, only slower');
  assert.ok(m.air > base.air * 2 && m.height > base.height * 1.3, `moon ${m.air.toFixed(2)} s, ${m.height.toFixed(2)} m`);
  assert.ok(s.height > base.height * 1.6, `spring ${s.height.toFixed(2)} m`);
  // a second press in the air: nothing without the card, higher with it
  const once = jump(makeScene(R, flat()), { again: true });
  const dbl = makeScene(R, flat()); createModifiers({ hero: dbl.ch }).add(card('double'));
  const twice = jump(dbl, { again: true });
  assert.ok(Math.abs(once.height - base.height) < 0.1, 'no air jump in the base');
  assert.ok(twice.height > base.height * 1.5, `double jump ${twice.height.toFixed(2)} m against ${base.height.toFixed(2)} m`);
});

test('the heavy hand: the same blow takes more off a dummy', () => {
  const hit = (withCard) => {
    const sc = makeScene(R, flat([{ kind: 'foe', type: 'dummy', at: [0, 0, 1.8] }]), { combat: true });
    if (withCard) createModifiers({ hero: sc.ch, combat: sc.cb }).add(card('heavy'));
    const d = sc.cb.fighters.find((x) => x.type === 'dummy');
    const hp0 = d.hp;
    run(sc, 1.2, (t) => ({ attack: t < 0.05 }));
    return hp0 - d.hp;
  };
  const a = hit(false); const b = hit(true);
  assert.ok(a > 0, 'the blow lands');
  assert.ok(Math.abs(b - a * 1.6) < 1e-6, `${b} against ${a}`);
});

test('an altar offers three, the pick becomes a modifier, the next visit offers others, clear clears', () => {
  const sc = makeScene(R, flat([{ kind: 'altar', id: 'al', at: [0, 0, 2], reset: true }]), { combat: true });
  const cm = cardsOf(sc);
  assert.ok(cm, 'the altar brings the cards module');
  run(sc, 0.3);
  assert.equal(cm.readout().near?.id, 'al');
  run(sc, 1 / 60, () => ({ talk: true })); run(sc, 1 / 60);
  const c1 = cm.readout().choice;
  assert.deepEqual(c1.options.map((o) => o.id), ['feather', 'moon', 'spring']);
  // the world waits for the pick in the page; here: a pick
  assert.ok(cm.choose(1));
  assert.equal(cm.readout().choice, null);
  assert.deepEqual(cm.readout().cards.map((c) => c.id), ['moon']);
  assert.ok(sc.ch.T.apexTime > MOVE.apexTime * 2);
  run(sc, 1 / 60, () => ({ talk: true })); run(sc, 1 / 60);
  const c2 = cm.readout().choice;
  assert.ok(!c2.options.some((o) => o.id === 'moon'), 'a held card is not offered again');
  assert.notDeepEqual(c2.options.map((o) => o.id), c1.options.map((o) => o.id).filter((id) => id !== 'moon'));
  assert.equal(c2.options.at(-1).id, 'clear');
  assert.ok(cm.choose(c2.options.length - 1));
  assert.deepEqual(cm.readout().cards, []);
  assert.equal(sc.ch.T.apexTime, MOVE.apexTime);
  // walked away from: nothing offered
  run(sc, 2, () => ({ move: [0, -1] }));
  assert.equal(cm.readout().near, null);
});

test('the test field has an altar by the start, with every card and clear', () => {
  const sc = makeScene(R, gym, { combat: true, view: 'cards' });
  const cm = cardsOf(sc);
  run(sc, 0.5, () => ({ move: [1, 0] }));
  run(sc, 0.3);
  assert.equal(cm.readout().near?.id, 'gym-altar');
  run(sc, 1 / 60, () => ({ talk: true })); run(sc, 1 / 60);
  assert.equal(cm.readout().choice.options.length, 3);
});
