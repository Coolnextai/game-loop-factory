// The engine's hero kit (openworld/2): the body every hero game's player has. Moves,
// stamina, swings and combos, the charged blow, the roll's safe frames, guard and parry,
// climbing, the bag, ready-made foes with telegraphs and loot, shots, and plain-JSON state.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../src/families/adventure3d/engine/index.js';

let n = 0;
function scene({ objects = [], items = [], size = [48, 48] } = {}) {
  const spec = { id: `hero-test-${++n}`, size, cell: 1, quantize: 0, base: { height: 1, material: 'g' }, materials: { g: { color: '#888888' } }, objects, regions: [], spawn: [10, 1, 24] };
  const world = E.loadWorld(spec);
  const state = { worldId: world.id, rng: E.seedRng(1), tick: 0, events: [], hero: E.makeHero({ pos: [10, 1, 24], items }), foes: [], loot: [], shots: [] };
  return { world, state };
}
function run(sc, n, act = {}, onTick) {
  const seen = [];
  for (let i = 0; i < n; i++) {
    sc.state.events = []; sc.state.tick++;
    const inp = E.readHeroInput(sc.state, typeof act === 'function' ? act(i) : act);
    E.stepHero(sc.state, sc.world, inp, sc.opts || {});
    E.stepFoes(sc.state, sc.world, {});
    E.stepShots(sc.state, sc.world);
    seen.push(...sc.state.events);
    if (onTick) onTick(i);
  }
  return seen;
}
const SWORD = { id: 'sword', name: '铁刀', kind: 'weapon', type: 'blade' };

test('hero: the first weapon and armor found are worn; food heals and stacks; the hotbar lists weapons then food', () => {
  const sc = scene({ items: [SWORD, { id: 'bread', name: '面包', kind: 'food', heal: 2, count: 2 }] });
  const s = sc.state;
  assert.equal(E.weaponOf(s.hero).id, 'sword');
  E.giveItem(s, { id: 'bread', name: '面包', kind: 'food', heal: 2 });
  assert.equal(E.countItem(s, 'bread'), 3);
  E.giveItem(s, { id: 'mail', name: '锁甲', kind: 'armor', def: 0.5 });
  assert.equal(s.hero.equip.armor, 'mail');
  assert.deepEqual(E.hotbar(s.hero), ['sword', 'bread']);
  s.hero.hp = 2;
  run(sc, 1, { slot: 2 });
  assert.equal(s.hero.hp, 4);
  assert.equal(E.countItem(s, 'bread'), 2);
  // armor halves a blow (to the nearest quarter)
  E.hurtHero(s, 2, null);
  assert.equal(s.hero.hp, 3);
});

test('hero: tapping attack chains a combo; holding it charges a heavy blow that costs stamina', () => {
  const sc = scene({ items: [SWORD] });
  const taps = run(sc, 60, (i) => ({ atk: i % 10 < 2 }));
  assert.ok(taps.filter((e) => e === 'verb:attack').length >= 4);
  assert.ok(sc.state.hero.combo >= 2 || taps.filter((e) => e === 'verb:attack').length >= 5);
  const sc2 = scene({ items: [SWORD] });
  const st0 = sc2.state.hero.stamina;
  const held = run(sc2, 50, (i) => ({ atk: i < 30 }));
  assert.ok(held.includes('verb:heavy'));
  assert.ok(sc2.state.hero.stamina < st0);
});

test('hero: a tap of dodge rolls with safe frames; holding it sprints and drains stamina', () => {
  const sc = scene();
  const ev = run(sc, 3, (i) => ({ move: [0, 1], dodge: i < 1 }));
  assert.ok(ev.includes('verb:dodge'));
  assert.ok(sc.state.hero.iframes > 0);
  assert.equal(E.hurtHero(sc.state, 1, [10, 1, 30]), 'dodged');
  const sc2 = scene();
  run(sc2, 30, { move: [0, 1], dodge: true });
  assert.equal(sc2.state.hero.mode, 'sprint');
  assert.ok(sc2.state.hero.stamina < 100);
});

test('hero: guarding blocks a blow from the front; just after raising the guard it parries and staggers the foe', () => {
  const sc = scene();
  const s = sc.state;
  s.hero.yaw = 0;
  const foe = E.addFoe(s, { type: 'skirmisher' }, [10, 1, 26], 'f');
  run(sc, 2, { guard: true });
  assert.equal(E.hurtHero(s, 1, foe.body.pos, { by: foe }), 'parried');
  assert.equal(foe.state, 'stagger');
  run(sc, 10, { guard: true });
  assert.equal(E.hurtHero(s, 1, foe.body.pos, { by: foe }), 'blocked');
  assert.equal(s.hero.hp, s.hero.maxHp);
  // from behind the guard does nothing
  s.hero.invuln = 0;
  assert.equal(E.hurtHero(s, 1, [10, 1, 20]), 'hit');
});

test('hero: pushing into a wall climbs it while stamina lasts and mantles over the top; noClimb walls stop it', () => {
  const wall = { id: 'wall', kind: 'wall', pos: [14, 1, 24], size: [2, 6, 10], solid: true };
  const sc = scene({ objects: [wall] });
  let top = 0;
  run(sc, 120, { move: [1, 0] }, () => { top = Math.max(top, sc.state.hero.body.pos[1]); });
  assert.ok(top >= 6.9, `climbed to ${top}`);
  assert.ok(sc.state.hero.stamina < 100);
  const sc2 = scene({ objects: [wall] });
  sc2.opts = { noClimb: (x) => x > 12.5 };
  let top2 = 0;
  const said = run(sc2, 120, { move: [1, 0] }, () => { top2 = Math.max(top2, sc2.state.hero.body.pos[1]); });
  assert.ok(top2 < 2, `climbed a forbidden wall to ${top2}`);
  assert.equal(said.filter((e) => e === 'hero:noclimb').length, 1);
  // the checks can ask which walls the rules forbid (reach.js uses it)
  assert.equal(E.lastClimbRule(), sc2.opts.noClimb);
});

test('hero: a staff is its own weapon type: wider and longer than a blade, a bigger shove, less damage', () => {
  const st = E.WEAPONS.staff; const bl = E.WEAPONS.blade;
  assert.equal(st.name, '杖');
  assert.ok(st.reach > bl.reach && st.arc > bl.arc && st.knock > bl.knock && st.dmg < bl.dmg);
  const sc = scene({ items: [{ id: 'crook', name: '牧杖', kind: 'weapon', type: 'staff' }] });
  assert.equal(sc.state.hero.bag[0].type, 'staff');
  E.addFoe(sc.state, { type: 'brute', hp: 20 }, [12.5, 1, 24]);
  sc.state.hero.yaw = Math.PI / 2;
  const seen = run(sc, 20, (i) => ({ atk: i < 2 }));
  assert.ok(seen.includes('foe:hit'), seen.join(' '));
});

test('foes: notice, wind up (a telegraph) before striking; swings knock them down and they drop loot that is picked up', () => {
  const sc = scene({ items: [SWORD] });
  const s = sc.state;
  E.addFoe(s, { type: 'skirmisher', drops: [{ item: { id: 'hide', name: '皮甲', kind: 'armor', def: 0.2 }, chance: 1 }] }, [14, 1, 24], 'f');
  let windupAt = -1; let hurtAt = -1;
  run(sc, 80, {}, (i) => { if (windupAt < 0 && s.foes[0].state === 'windup') windupAt = i; if (hurtAt < 0 && s.hero.hp < s.hero.maxHp) hurtAt = i; });
  assert.ok(windupAt >= 0 && hurtAt >= windupAt + 8, `windup ${windupAt}, hurt ${hurtAt}`);
  const ev = run(sc, 200, (i) => (s.foes[0].state === 'down' && s.loot.length ? { move: [s.loot[0].pos[0] - s.hero.body.pos[0], s.loot[0].pos[2] - s.hero.body.pos[2]] } : { atk: i % 12 < 2 }));
  assert.ok(ev.includes('foe:down'));
  assert.equal(s.hero.equip.armor, 'hide');
});

test('foes: an archer keeps its distance and its shots hurt; the hero can shoot back with a bow', () => {
  const sc = scene({ items: [{ id: 'bow', name: '弓', kind: 'weapon', type: 'bow' }] });
  const s = sc.state;
  E.addFoe(s, { type: 'archer', hp: 2 }, [24, 1, 24], 'a');
  let hurt = false;
  run(sc, 150, {}, () => { if (s.hero.hp < s.hero.maxHp) hurt = true; });
  assert.ok(hurt, 'archer never hit');
  s.hero.yaw = Math.PI / 2;
  const ev = run(sc, 120, (i) => ({ atk: i % 20 < 2 }));
  assert.ok(ev.includes('foe:hit'));
});

test('hero state is plain JSON: a copy plays on identically; the views have what the shell draws', () => {
  const a = scene({ items: [SWORD] });
  E.addFoe(a.state, { type: 'brute' }, [16, 1, 24], 'b');
  run(a, 30, (i) => ({ move: [1, 0], atk: i % 9 < 2 }));
  const ents = E.kitEntities(a.state, a.state.hero.body.pos);
  assert.ok(ents.some((e) => e.shape === 'humanoid' && e.hostile && Number.isFinite(e.hp)));
  const b = { world: a.world, state: JSON.parse(JSON.stringify(a.state)) };
  const act = (i) => ({ move: [Math.sin(i / 7), Math.cos(i / 5)], atk: i % 11 < 2, dodge: i % 37 < 2, guard: i % 50 > 40 });
  run(a, 200, act); run(b, 200, act);
  assert.equal(E.hashValue(a.state), E.hashValue(b.state));
  const v = E.heroView(a.state);
  for (const k of ['pos', 'vel', 'yaw', 'hp', 'maxHp', 'stamina', 'staminaMax', 'mode', 'anim', 'equip']) assert.ok(k in v, k);
  assert.ok(E.bagView(a.state).items.some((i) => i.id === 'sword' && i.worn));
});

test('foes: a stagger or fall near the hero is news; far away it carries :away and the kit has no message for it', () => {
  const sc = scene({ size: [128, 128] });
  const s = sc.state;
  const near = E.addFoe(s, { type: 'skirmisher', hp: 2 }, [20, 1, 24], 'near');
  const far = E.addFoe(s, { type: 'skirmisher', hp: 2 }, [10 + E.FOE_NEWS_M + 30, 1, 24], 'far');
  s.events = [];
  E.damageFoe(s, near, 5);
  E.damageFoe(s, far, 5);
  assert.deepEqual(s.events.filter((e) => /^foe:down/.test(e)), ['foe:down', 'foe:down:away']);
  assert.equal(E.KIT_MESSAGES['foe:down:away'], undefined);
});

test('hero: out of breath at a ledge, the hero rests and then climbs it, instead of hopping at it forever', () => {
  // a 1.5 m ledge and almost no stamina (after a long sprint): each try used to drain it below 1 and stop
  const ledge = { id: 'ledge', kind: 'rock', pos: [14, 1, 24], size: [6, 1.5, 10], solid: true };
  const sc = scene({ objects: [ledge] });
  // pressed against it, a fast climber (熔潮's hero climbs 4.2 m/s), half a point of stamina
  sc.state.hero.stamina = 0.5; sc.state.hero.climbSpeed = 4.2; sc.state.hero.body.pos[0] = 10.55;
  let onTop = -1;
  const said = run(sc, 150, { move: [1, 0] }, (i) => { if (onTop < 0 && sc.state.hero.body.pos[1] > 2.4 && sc.state.hero.body.onGround) onTop = i; });
  assert.ok(onTop > 0, `still below the ledge at ${sc.state.hero.body.pos.map((v) => v.toFixed(2))}, stamina ${sc.state.hero.stamina.toFixed(1)}`);
  assert.ok(said.includes('hero:tired'), 'the player is told why the climb stopped');
});

test('hurts are signed: a foe\'s blow and shot carry its id, the world\'s own hurt carries none', () => {
  const sc = scene();
  const s = sc.state;
  const f = E.addFoe(s, { type: 'skirmisher' }, [12, 1, 24], 'raider');
  E.hurtHero(s, 1, f.body.pos, { by: f });
  assert.equal(s.hero.lastHurtBy, 'raider');
  s.hero.invuln = 0;
  E.hurtHero(s, 1, null, { unblockable: true });
  assert.equal(s.hero.lastHurtBy, null);
  s.hero.invuln = 0;
  E.fireShot(s, [14, 2, 24], [10, 2, 24], { owner: 'bowman', speed: 30, arc: false });
  run(sc, 20);
  assert.equal(s.hero.lastHurtBy, 'bowman');
});

test('hero: a fall wakes the hero where they have been; a wake point near their path is kept', () => {
  const sc = scene({ size: [160, 48] });
  // walk east along the field: the kit notes a safe place every 25 m
  run(sc, 30 * 20, { move: [1, 0] });
  const trail = sc.state.hero.trail;
  assert.ok(trail.length >= 3, JSON.stringify(trail));
  assert.deepEqual(trail[0], [10, 1, 24]);
  const east = sc.state.hero.body.pos[0];
  // the rules name a place 600 m away that the hero never saw: they wake at the nearest place they stood
  sc.state.hero.down = true;
  E.reviveHero(sc.state, [east + 600, 1, 24]);
  assert.ok(Math.abs(sc.state.hero.body.pos[0] - trail.at(-1)[0]) < 0.01, `${sc.state.hero.body.pos} vs ${trail.at(-1)}`);
  // a camp 60 m from where they started is near their path: the rules' choice stands
  sc.state.hero.down = true;
  E.reviveHero(sc.state, [10, 1, 84]);
  assert.deepEqual(sc.state.hero.body.pos, [10, 1, 84]);
});

test('hero: what the player reads names the keys they press, not the buttons', () => {
  assert.equal(E.keysInText('B 花一点水引水；按住 X 开渠；（Y 键吹哨）'), 'L 花一点水引水；按住 U 开渠；（I 键吹哨）');
  assert.equal(E.keysInText('Space 跳，J 挥锄，L 掘沙'), 'Space 跳，J 挥锄，L 掘沙');
  assert.equal(E.keysInText('XYZ 公司的 B2 楼'), 'XYZ 公司的 B2 楼');
  const o = E.keysInObs({ prompt: 'E 敲钟', messages: ['按 Y 吹哨'], journal: [{ id: 'j', title: '潮田', text: 'B 泼水冷壳' }], player: { hp: 3 } });
  assert.deepEqual([o.prompt, o.messages[0], o.journal[0].text, o.player.hp], ['E 敲钟', '按 I 吹哨', 'L 泼水冷壳', 3]);
});

test('a foe home the rules wrote as [x, z] is read as a place, not NaN: the foe roams and a JSON copy plays on the same', () => {
  const sc = scene();
  const s = sc.state;
  const f = E.addFoe(s, { type: 'skirmisher', roam: 6 }, [30, 1, 30], 'crab');
  f.home = [30, 30];
  s.hero.body.pos = [5, 1, 5];
  run(sc, 120);
  assert.deepEqual(f.home, [30, 1, 30]);
  assert.ok(f.body.pos.every(Number.isFinite) && (!f.goal || f.goal.every(Number.isFinite)), JSON.stringify(f.goal));
  const copy = { ...sc, state: JSON.parse(JSON.stringify(s)) };
  run(sc, 120); run(copy, 120);
  assert.equal(E.hashValue(copy.state), E.hashValue(s));
});

test('foes made from one def own their drops and tags: a JSON copy keeps no shared object to split', () => {
  const s = { tick: 0, seed: 1 };
  const def = { type: 'skirmisher', drops: [{ item: { id: 'charm', name: '护符', kind: 'thing', mods: { speed: 0.1 } }, chance: 1 }], tags: ['raider'] };
  const a = E.addFoe(s, def, [10, 1, 10], 'a');
  const b = E.addFoe(s, def, [20, 1, 20], 'b');
  assert.notEqual(a.drops, b.drops);
  assert.notEqual(a.drops[0].item.mods, b.drops[0].item.mods);
  assert.notEqual(a.tags, def.tags);
  assert.deepEqual(a.drops, def.drops);
  assert.deepEqual(b.tags, ['raider']);
});
