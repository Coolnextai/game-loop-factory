// Act 3's new play (样板关 SP.17, docs/22): the storm (lightning that lights everything, a deck that rolls
// and slides what stands on it, waves that knock down whoever is standing, braced by crouching), the
// hero's great powers from two relics (thunder that strikes every foe round it, shields or not; an
// hourglass that slows the foes' time), the black sails' men who go round to the hero's back, the sea
// monster that never moves and hits far, the black-sail captain's three phases (its men called, then
// lightning called down where the hero stands: move and it misses), and the harder sea after the helm
// (the game again with chosen relics, the foes stronger and of tougher kinds). All played for real in
// the physics; the whole chain is checked by the solver in act-unlock.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { newCycle, startMeta } from '../src/act/world.js';
import { buildLevel } from '../src/act/level.js';
import { withGame } from '../src/act/trip.js';

await R.init();
const ITEMS = [
  { id: 'eye', name: '风暴之眼', kind: 'relic', power: 'thunder' },
  { id: 'glass', name: '沉船沙漏', kind: 'relic', power: 'slow' },
];
const arena = (pieces, more = {}) => ({ name: 't', spawn: [0, 0, 0], killY: -20, items: ITEMS, pieces: [{ kind: 'box', at: [0, -1, 0], size: [70, 1, 70] }, ...pieces], ...more });
const deck = (more = {}) => ({ weather: 'storm', storm: { flash: { every: [99, 99] }, deck: { min: [-30, -30], max: [30, 30], along: 'z', roll: 9, period: 9, slide: 2 }, ...more } });
const bag = (...xs) => ({ start: { gold: 0, bag: xs.map((item) => ({ item, n: 1 })) } });
const evs = (tr, type) => tr.flatMap((s) => [...(s.events || []), ...(s.mechs || []), ...(s.mods || []), ...(s.world || [])]).filter((e) => e.type === type);
const foe = (sc, id) => sc.cb.foes.find((f) => f.id === id);
const mod = (sc, id) => sc.mods.find((m) => m.id === id);
const load = (n) => JSON.parse(fs.readFileSync(new URL(`../src/act/levels/${n}.json`, import.meta.url), 'utf8'));

test('a rolling deck: what stands on it slides toward the low side; crouching, the hero slides much less', () => {
  const slid = (crouch) => {
    const sc = makeScene(R, arena([], deck()), { combat: true });
    run(sc, 0.3, () => ({ crouch }));
    const x0 = sc.ch.feet[0];
    run(sc, 2.2, () => ({ crouch }));
    return sc.ch.feet[0] - x0;
  };
  const stand = slid(false); const low = slid(true);
  assert.ok(stand > 1.5, `standing, slid ${stand.toFixed(2)} m`);
  assert.ok(low < stand * 0.4 && low >= 0, `crouching, slid ${low.toFixed(2)} m`);
});

test('a wave over the deck: warned first; a standing hero is knocked reeling, a crouching one rides it out; the foes are thrown', () => {
  const waves = { waves: { every: [1.6, 1.6], warn: 1, push: 7 } };
  const sc = makeScene(R, arena([{ kind: 'foe', id: 'b', type: 'boarder', at: [0, 0, 8], yaw: 180 }], deck(waves)), { combat: true });
  const tr = run(sc, 1.8);
  assert.ok(evs(tr, 'wave-warn').length, 'warned');
  const w = evs(tr, 'wave')[0];
  assert.ok(w && w.swept.includes('hero') && w.swept.includes('b'), JSON.stringify(w));
  const sc2 = makeScene(R, arena([], deck(waves)), { combat: true });
  const tr2 = run(sc2, 1.8, () => ({ crouch: true }));
  const w2 = evs(tr2, 'wave')[0];
  assert.ok(w2.braced && !w2.swept.includes('hero'), JSON.stringify(w2));
  assert.notEqual(sc2.cb.hero.act?.kind, 'stagger');
});

test('lightning: in the storm a guard does not see the hero standing in the dark at 9 m; a flash and it does', () => {
  const spec = arena([{ kind: 'foe', id: 'g', type: 'skirmisher', at: [0, 0, 9], yaw: 180 }], { phase: 'night', weather: 'storm', storm: { flash: { every: [99, 99] } } });
  const sc = makeScene(R, spec, { combat: true, phase: 'night' });
  const tr = run(sc, 2);
  assert.equal(evs(tr, 'spotted').length, 0, 'not seen in the rain');
  const tr2 = run(sc, 2, (t) => { if (t < 0.05) sc.cb.flash = 0.6; return {}; });
  assert.ok(evs(tr2, 'spotted').length || foe(sc, 'g').aware, 'seen by the flash');
});

test('the storm\'s eye: fights fill the meter; thunder strikes every foe within reach, a shield is no help; one far off is spared', () => {
  const sc = makeScene(R, arena([
    { kind: 'foe', id: 'd', type: 'dummy', at: [0, 0, 1.6], yaw: 180 },
    { kind: 'foe', id: 's', type: 'shield', at: [5, 0, 0], yaw: -90, watch: false },
    { kind: 'foe', id: 'far', type: 'skirmisher', at: [0, 0, -16], yaw: 0, watch: false },
  ], bag('eye')), { combat: true });
  const pw = mod(sc, 'powers');
  assert.ok(pw && pw.has('thunder') && !pw.has('slow'));
  run(sc, 0.8, (t) => ({ attack: t < 0.05 }));
  assert.ok(pw.readout().meter > 0, 'a blow that landed charged it');
  pw.fill();
  const s = foe(sc, 's'); const far = foe(sc, 'far');
  const tr = run(sc, 0.1, (t) => ({ power: t < 0.02 }));
  const th = evs(tr, 'thunder')[0];
  assert.ok(th?.hits.includes('s') && th.hits.includes('d') && !th.hits.includes('far'), JSON.stringify(th));
  assert.ok(s.hp < s.hpMax, 'the shield bearer hurt');
  assert.equal(far.hp, far.hpMax);
  assert.ok(pw.readout().meter < 1, 'spent');
  assert.ok(sc.cb.flash > 0, 'the sky lit');
});

test('the hourglass: the foes\' time runs slow for a few seconds; a charging foe covers far less ground', () => {
  const covered = (slow) => {
    const sc = makeScene(R, arena([{ kind: 'foe', id: 'r', type: 'skirmisher', at: [0, 0, 14], yaw: 180 }], bag('glass')), { combat: true });
    foe(sc, 'r').aware = true;
    mod(sc, 'powers').fill();
    const z0 = foe(sc, 'r').ch.feet[2];
    run(sc, 1.2, (t) => ({ slow: slow && t < 0.02 }));
    if (slow) assert.equal(sc.cb.foeTime, 0.3);
    return z0 - foe(sc, 'r').ch.feet[2];
  };
  const fast = covered(false); const slowed = covered(true);
  assert.ok(fast > 2, `ran ${fast.toFixed(2)}`);
  assert.ok(slowed < fast * 0.5, `slowed, ran ${slowed.toFixed(2)} of ${fast.toFixed(2)}`);
});

test('the black sails\' men go round: with a mate in front of the hero, a boarder goes for its back', () => {
  const sc = makeScene(R, arena([
    { kind: 'foe', id: 'a', type: 'boarder', at: [0, 0, 3], yaw: 180, watch: false },
    { kind: 'foe', id: 'b', type: 'boarder', at: [1, 0, 6], yaw: 180, watch: false },
  ]), { combat: true });
  for (const f of sc.cb.foes) f.aware = true;
  let behind = false;
  const tr = run(sc, 5, () => { if (sc.cb.foes.some((f) => f.ch.feet[2] < sc.ch.feet[2] - 0.6)) behind = true; return {}; });
  assert.ok(evs(tr, 'flank').length, 'one went round');
  assert.ok(behind, 'and got behind the hero');
});

test('the sea monster never moves and its arms reach far: a hero 4 m off is hit, one 8 m off is not', () => {
  const hurt = (z) => {
    const sc = makeScene(R, arena([{ kind: 'foe', id: 'k', type: 'kraken', at: [0, 0, z], yaw: 180 }]), { combat: true });
    const k = foe(sc, 'k'); k.aware = true;
    const at = [...k.ch.feet];
    run(sc, 5);
    assert.ok(Math.hypot(k.ch.feet[0] - at[0], k.ch.feet[2] - at[2]) < 0.05, 'stayed put');
    return sc.cb.hero.hpMax - sc.cb.hero.hp;
  };
  assert.ok(hurt(4) > 0, 'hit at 4 m');
  assert.equal(hurt(8), 0, 'not at 8 m');
});

test('the black-sail captain: at two thirds its men come over the rail, at a third it calls lightning where the hero stands; stand still and it strikes, move and it misses', () => {
  const pieces = [
    { kind: 'foe', id: 'cap', type: 'blacksail', at: [0, 0, 1.7], yaw: 180, watch: false },
    { kind: 'foe', id: 'c1', type: 'boarder', at: [-8, 0, 8], yaw: 90, wake: 'blacksail-call-1' },
    { kind: 'foe', id: 'c2', type: 'bodyguard', at: [8, 0, 8], yaw: -90, wake: 'blacksail-call-2' },
  ];
  const clear = (sc, id) => { const f = foe(sc, id); f.hp = 0; f.gone = true; f.ch.collider.setEnabled(false); };
  // the hero's own blows take it over each line (its health set just above the line first)
  const strike = (sc, frac) => {
    const cap = foe(sc, 'cap'); cap.hp = Math.ceil(cap.hpMax * frac) + 1; cap.freeze = 0;
    let crossed = false;
    run(sc, 3, (t) => { sc.cb.hero.hp = sc.cb.hero.hpMax; if (cap.hp <= cap.hpMax * frac) crossed = true; return { attack: !crossed && Math.round(t * 60) % 20 === 0 }; });
    assert.ok(crossed, `cut below ${frac}`);
  };
  const tothird = () => {
    const sc = makeScene(R, arena(pieces), { combat: true });
    foe(sc, 'cap').aware = true;
    assert.ok(foe(sc, 'c1').dormant && foe(sc, 'c2').dormant);
    strike(sc, 0.66);
    assert.ok(!foe(sc, 'c1').dormant, 'the first call: its men come');
    clear(sc, 'c1');
    strike(sc, 0.33);
    assert.ok(!foe(sc, 'c2').dormant, 'the second call');
    clear(sc, 'c2');
    return sc;
  };
  // standing still: struck
  const sc = tothird();
  let struck = null;
  for (const s of run(sc, 12, () => { sc.cb.hero.hp = sc.cb.hero.hpMax; return {}; })) for (const e of s.events || []) if (e.type === 'bolt' && !struck) struck = e;
  assert.ok(struck?.hits.includes('hero'), `a bolt on the hero: ${JSON.stringify(struck)}`);
  // moving off the ring when it shows: missed
  const sc2 = tothird();
  let mark = null; let bolt = null;
  run(sc2, 12, (t, ch) => {
    sc2.cb.hero.hp = sc2.cb.hero.hpMax;
    for (const e of sc2.cb.events) { if (e.type === 'boltMark' && !mark) mark = e; if (e.type === 'bolt' && !bolt) bolt = e; }
    if (mark && !bolt) { const dx = ch.feet[0] - mark.at[0]; return { move: [dx >= 0 ? 1 : -1, 0], sprint: true }; }
    return {};
  });
  assert.ok(mark && bolt && !bolt.hits.includes('hero'), `missed: ${JSON.stringify(bolt)}`);
});

test('the harder sea: the helm keeps the chosen relics (no more than the game allows), starts all else again; the foes are tougher kinds, hardier and hit harder', () => {
  const camp = load('harbor');
  const meta = startMeta(camp);
  meta.wallet.gold = 500; meta.flags['keep-key'] = true; meta.quests['q-ledger'] = { state: 'done' };
  for (const id of ['relic-hook', 'relic-eye', 'relic-glass', 'relic-flag', 'silver']) meta.bag.push({ item: id, n: 1 });
  const next = newCycle(meta, camp, ['relic-eye', 'relic-glass', 'relic-flag', 'relic-hook', 'silver']);
  assert.equal(next.stats.cycle, 1);
  assert.equal(next.wallet.gold, camp.start.gold);
  assert.deepEqual(next.flags, {}); assert.deepEqual(next.quests, {});
  const relics = next.bag.filter((x) => x.item.startsWith('relic-')).map((x) => x.item);
  assert.deepEqual(relics, ['relic-eye', 'relic-glass', 'relic-flag'], 'three at most, only relics');
  assert.ok(!next.bag.some((x) => x.item === 'silver'));
  assert.equal(next.equip.weapon, 'cutlass', 'the sword in hand again');
  // the same night again, harder: the raid's skirmishers are boarders, its brutes shield bearers
  const night = (m) => buildLevel(camp, { meta: m, phase: 'night' });
  const n0 = night(startMeta(camp)); const n1 = night(next);
  const typeOf = (lv, id) => lv.foes.find((f) => f.id === id).type;
  assert.equal(typeOf(n0, 'gate-l'), 'skirmisher'); assert.equal(typeOf(n1, 'gate-l'), 'boarder');
  assert.equal(typeOf(n1, 'gate-r'), 'shield');
  // a real blow from a shield bearer (a kind that stays itself), the same blow a round later: more of the hero's health gone, and it takes more cutting
  const blow = (cycle) => {
    const sc = makeScene(R, arena([{ kind: 'foe', id: 'b', type: 'shield', at: [0, 0, 1.8], yaw: 180, watch: false }], { harder: camp.harder }), { combat: true, meta: { ...startMeta({}), stats: { cycle } } });
    const b = foe(sc, 'b'); b.aware = true;
    let lost = 0;
    run(sc, 6, () => { const h = sc.cb.hero; if (h.hp < h.hpMax && !lost) lost = h.hpMax - h.hp; return {}; });
    return { lost, hp: b.hpMax };
  };
  const a = blow(0); const b = blow(1);
  assert.ok(a.lost > 0 && b.lost > a.lost * 1.15, `hit for ${a.lost} then ${b.lost}`);
  assert.equal(b.hp, Math.round(a.hp * 1.5));
});

test('the flagship: its deck rolls and the waves come; the helm on the quarterdeck stays shut until the captain is down, then asks to sail on', () => {
  const camp = load('harbor');
  const sc = makeScene(R, withGame(load('harbor-flagship'), camp), { combat: true, meta: startMeta(camp) });
  assert.ok(mod(sc, 'storm') && mod(sc, 'powers'));
  for (const f of sc.cb.foes) if (f.id !== 'blacksail') { f.hp = 0; f.gone = true; f.ch.collider.setEnabled(false); }
  const cap = foe(sc, 'blacksail'); cap.ch.collider.setEnabled(false); // held still and out of the way for the walk; not felled
  const walk = (pts) => { let i = 0; return (t, ch) => { if (!sc.cb.isDown('blacksail')) cap.freeze = 1; const p = pts[Math.min(i, pts.length - 1)]; const dx = p[0] - ch.feet[0]; const dz = p[1] - ch.feet[2]; const d = Math.hypot(dx, dz); if (d < 0.4) { i++; return {}; } return { move: [dx / d, dz / d] }; }; };
  let tr = run(sc, 14, walk([[3.5, -6], [3.5, -14], [0, -18], [0, -20.6]]));
  assert.ok(sc.ch.feet[1] > 3.5, 'up on the quarterdeck');
  assert.ok(evs(tr, 'gateLocked').some((e) => e.id === 'helm'), 'shut while the captain stands');
  // the captain, worn down to a last blow, comes up the stair; the hero's blow fells him
  cap.ch.collider.setEnabled(true); cap.ch.teleport([0, 3.9, -17.2], 0); cap.hp = 1;
  run(sc, 0.4, (t) => { cap.freeze = 1; sc.ch.yaw = Math.PI; return { attack: t < 0.05, move: t < 0.1 ? [0, 1] : [0, 0] }; });
  run(sc, 1.5, (t) => ({ attack: Math.round(t * 60) % 15 === 0 }));
  assert.ok(sc.cb.isDown('blacksail'), 'the captain down');
  tr = run(sc, 5, walk([[0, -18], [0, -20.6]]));
  assert.ok(evs(tr, 'restart').length, 'the helm: sail on');
});
