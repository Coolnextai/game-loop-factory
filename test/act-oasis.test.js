// 《沙泉守卫》 (plan SB.5): the first game made as a gameplay (plays: ['td']) on the base SB.1–4 built, not on one-off
// rules: things put anywhere (place.js), foes from a wave table at spawn points (spawns.js), walking their gullies
// (nav.js), a boss as the last wave (its omen, its rage), the view going up to put things before the first wave and
// down to the body when it comes (plays.js, modes.js). Fused with the action: before the waves, sneak to the raiders'
// camp at the east gully's mouth and take its sentries from behind for gold. Held here: it builds as that, the solver
// plays it through, a defence holds it for real (and a thin one breaks, and in which wave), and the sneak pays.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { proveHold } from '../src/act/hold.js';
import { buildLevel } from '../src/act/level.js';
import { MODS } from '../src/act/mods/index.js';
import { checkDesign, modsUsed } from '../src/act/design.js';
import { gameOf, check } from '../src/act/remake.js';

await R.init();
const read = (p) => JSON.parse(fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const load = async (n) => read(`src/act/levels/${n}.json`);
const game = await gameOf('oasis', load);
const spec = game.camp;
const PLAN = [
  { what: 'tower', at: [-8, 0, -10] }, { what: 'tower', at: [8, 0, -10] },
  { t: 60, what: 'oil', at: [-5, 0, -18] }, { t: 70, what: 'oil', at: [5, 0, -18] },
  { t: 100, what: 'tower', at: [-14, 0, 4] }, { t: 130, what: 'tower', at: [14, 0, 4] },
  { t: 160, what: 'tower', at: [-4, 0, -14] }, { t: 190, what: 'tower', at: [4, 0, -14] },
];

test('oasis: a tower defence on the base — things anywhere, a wave table from two gullies, a boss last, a camp to sneak on', () => {
  const L = buildLevel(spec);
  assert.deepEqual(L.plays, ['td']);
  assert.deepEqual(MODS.filter((m) => m.uses(L)).map((m) => m.id), ['people', 'things', 'powers', 'waves', 'line', 'grow'], 'the sign, the scimitar; the thunder learnt at level 3, getting stronger (SB.5b)'); 
  assert.equal(spec.line.free, true); assert.equal(L.spots.filter((s) => s.kind === 'post').length, 0, 'no posts: anywhere');
  assert.deepEqual(L.spots.filter((s) => s.kind === 'spawner').map((s) => s.id), ['dune-e', 'dune-w']);
  assert.equal(spec.waves.table.at(-1).boss, 'scorpking');
  assert.ok(L.foes.some((f) => f.boss && f.wave === 4));
  assert.ok(spec.line.builds.some((b) => b.way === 'around'), 'sandbags are walked round (a maze)');
  const sentries = L.foes.filter((f) => !f.wave);
  assert.equal(sentries.length, 2); assert.ok(sentries.every((f) => f.watch && !f.lane), 'on guard at their camp, in no wave');
  const sc = makeScene(R, spec, { combat: true });
  assert.deepEqual(sc.modes.list.map((m) => m.id), ['body', 'top']);
  run(sc, 0.1); assert.equal(sc.plays.wanted, 'top', 'it opens from above: getting ready');
});

test('oasis: the solver plays it through, and its skeleton fits', () => {
  const seen = {};
  assert.deepEqual(check(R, 'oasis', game, undefined, seen), []);
  assert.ok(seen.solved.done && !seen.solved.stuck.length);
  assert.ok(seen.solved.steps.some((s) => /守住泉眼（4 波）/.test(s)), seen.solved.steps.join(' / '));
  const d = read('src/act/design/oasis.json');
  const levels = d.acts.flatMap((a) => a.levels).map((id) => ({ id, spec: read(`src/act/levels/${id}.json`) }));
  const r = checkDesign(d, { mods: MODS, levels, used: modsUsed(levels, MODS) });
  assert.deepEqual(r.bad, []);
  assert.deepEqual(r.flows, []);
});

test('oasis: held for real by a defence put from above; a thin one breaks, and the wave that breaks it is said', { timeout: 240000 }, () => {
  const held = proveHold(R, spec, { plan: PLAN, secs: 400 });
  assert.ok(held.held && !held.lost, JSON.stringify(held));
  assert.ok(held.said.some((s) => /首领来了：蝎王/.test(s)), 'the boss came, and was told');
  const thin = proveHold(R, spec, { plan: PLAN.slice(0, 2), secs: 400 });
  assert.ok(thin.lost && thin.wave < thin.of, `two towers: lost before the last wave (${JSON.stringify(thin)})`);
  const none = proveHold(R, spec, { secs: 200 });
  assert.ok(none.lost && none.wave === 1, 'nothing: the first wave takes it');
});

test('oasis: crept up on from behind, a camp sentry goes down with one blow from a crouch, and pays', { timeout: 60000 }, () => {
  // the sentries watch the open desert (north), their backs to the gully: the hero comes up it, blade out, crouching
  const s = spec.pieces.find((p) => p.id === 'sentry-0');
  const g = buildLevel(spec).groundAt(s.at[0], s.at[2] - 3.5);
  const sc = makeScene(R, spec, { combat: true, at: [s.at[0], g + 0.1, s.at[2] - 3.5], yaw: 0 });
  const gold0 = sc.world.state.wallet.gold;
  run(sc, 0.6, (t) => ({ attack: t < 0.05, crouch: true })); // drawn a little way off
  const to = [s.at[0], s.at[2] - 0.9];
  run(sc, 2, (t, ch) => { const dx = to[0] - ch.feet[0]; const dz = to[1] - ch.feet[2]; const d = Math.hypot(dx, dz); return d < 0.3 ? { crouch: true } : { move: [dx / d, dz / d], crouch: true }; });
  const f = sc.cb.foes.find((x) => x.id === 'sentry-0');
  assert.equal(f.aware, false, 'not seen on the way');
  const tr = run(sc, 1.2, (t) => ({ attack: t < 0.05, crouch: true }));
  assert.ok(tr.some((x) => x.events.some((e) => e.type === 'takedown' && e.to === 'sentry-0')), 'a takedown, by day');
  run(sc, 0.2);
  assert.equal(sc.world.state.wallet.gold, gold0 + 15, 'paid: more to put down');
  assert.equal(sc.cb.foes.find((x) => x.id === 'sentry-1').aware, false, 'the other did not hear it');
});

// After the night (the user, 12-16: "打完之后就没有后续了"): the night held, the next one is the same desert from its
// start but harder (plays.js after: next; world.js nextRun, by the level's harder): more scorpions a wave, thicker, half
// the gold left carried; from the second night a heavy crossbow can be put, and it is what holds it; the third brings
// iron-clad raiders. The defence that held the first night is too thin for the second.
test('oasis: a night held goes on to the next — harder, half the gold kept, a new thing to put that is needed', { timeout: 600000 }, async () => {
  const { nextRun } = await import('../src/act/world.js');
  const { nextWords } = await import('../src/act/plays.js');
  const sc0 = makeScene(R, spec, { combat: true });
  assert.equal(sc0.mods.find((m) => m.id === 'line').buildAt([0, 0, -6], 'ballista'), null, 'the first night: no heavy crossbow yet');
  const r0 = proveHold(R, spec, { plan: PLAN, secs: 400 });
  assert.ok(r0.held && r0.meta.flags['held:oasis']);
  const { meta, carried } = nextRun(r0.meta, spec);
  assert.equal(carried, Math.floor(r0.meta.wallet.gold / 2));
  assert.equal(meta.wallet.gold, spec.start.gold + carried, 'the start\'s gold and half of what was left');
  assert.deepEqual(meta.stats, { cycle: 1, best: 1, points: 3 }, 'held with the spring whole: 3 points for the tree (SB.5b T4)'); assert.deepEqual(meta.flags, {}, 'the waves come again');
  const L0 = buildLevel(spec); const L1 = buildLevel(spec, { meta });
  assert.ok(L1.foes.filter((f) => f.wave).length > L0.foes.filter((f) => f.wave).length, 'more a wave');
  assert.deepEqual(nextWords(spec, 0, { unit: '夜' }), ['敌人比第一夜血多 20%、打人疼 15%、每波多来 25%', '能用上新的：重弩']);
  const sc1 = makeScene(R, spec, { combat: true, meta });
  assert.equal(sc1.cb.foes.find((f) => f.type === 'scorpion').hpMax, 5, 'thicker: 4 → 5');
  run(sc1, 0.1); assert.deepEqual(sc1.plays.chips().map((c) => c.text), ['第 2 夜']);
  const thin = proveHold(R, spec, { meta, plan: PLAN, secs: 450 });
  assert.ok(thin.lost, `the first night's defence does not hold the second (${JSON.stringify({ ...thin, said: 0, meta: 0 })})`);
  const r1 = proveHold(R, spec, { meta, plan: [{ what: 'ballista', at: [0, 0, -6] }, ...PLAN], secs: 450 });
  assert.ok(r1.held && !r1.lost, `with the heavy crossbow by the spring it holds (${JSON.stringify({ ...r1, said: 0, meta: 0 })})`);
  // the third night: iron-clad raiders in the raiders' place
  const m2 = nextRun(r1.meta, spec).meta;
  assert.equal(m2.stats.cycle, 2);
  assert.ok(buildLevel(spec, { meta: m2 }).foes.some((f) => f.type === 'ironraider') && !buildLevel(spec, { meta: m2 }).foes.some((f) => f.type === 'raider'));
  assert.ok(nextWords(spec, 1, { unit: '夜' }).includes('新敌人：铁甲沙匪（替下沙匪）'));
});
