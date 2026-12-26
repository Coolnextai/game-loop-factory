// The map of moves (src/act/chains.js, combat.js): what the one attack button makes, from any blow and out of anything the hero was doing.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { WEAPON, WEAPONS, COMBAT } from '../src/act/combat.js';
import { CHAINS, CHAIN_IDS, chainRules, chainPoints, lightChain, checkChains, litChains } from '../src/act/chains.js';
import { loadLibrary } from '../src/act/clips.js';
import { blowRates } from '../src/act/figure.js';
import { bagPanel } from '../src/act/panel.js';
import { cleanMeta } from '../src/act/save.js';

await R.init();
const dummy = (x, z, id, type = 'dummy') => ({ kind: 'foe', type, at: [x, 0, z], yaw: 180, id });
const arena = (foes, more = {}) => ({ name: 't', spawn: [0, 0, 0], pieces: [{ kind: 'box', at: [0, -1, 0], size: [80, 1, 80] }, ...foes], ...more });
const fight = (foes, chains = true, opts = {}) => { const sc = makeScene(R, arena(foes, chains ? { chains } : {}), { combat: true, ...opts }); if (opts.weapon) sc.cb.setWeapon(opts.weapon); return sc; };
const events = (tr) => tr.flatMap((s) => s.events.map((e) => ({ ...e, t: s.t })));
const taps = (...at) => (t) => at.some((a) => t >= a && t < a + .06);
const made = (ev) => ev.filter((e) => e.type === 'chain').map((e) => e.id);
const hits = (ev, to) => ev.filter((e) => e.type === 'hit' && (!to || e.to === to)).map((e) => e.dmg);
const M = WEAPON.moves, CUTS = CHAIN_IDS.filter((x) => x !== 'execute'); // CUTS: all but the one that takes the place of the next blow on a foe that reels
/** Plays the button blow by blow: n taps, each as the last blow recovers; hold: the last one is kept down so long after its blow. The blows made. */
function play(sc, n, { hold = 0, secs = 4, then = 0, id = 'd' } = {}) {
  const H = sc.cb.hero, blows = [], ev = []; let left = n, seen = null, down = 0, held = 0, more = then;
  for (let i = 0; i < secs * 60; i++) {
    const t = i / 60, a = H.act, rec = a?.kind === 'swing' && a.t > a.spec.windup + a.spec.active;
    let press = false;
    if (left && (n === left ? t >= .05 : rec && a !== seen)) { press = true; left--; seen = a; down = 3; if (!left && hold) held = 1; }
    if (held && !left && a?.kind === 'charge' && a.t >= hold) held = 0;
    if (more && !held && a?.heavy && rec && a !== seen && a.t > a.spec.windup + a.spec.active + a.spec.recover * COMBAT.lateLink) { press = true; more--; seen = a; down = 3; }
    ev.push(...events(run(sc, 1 / 60, () => ({ attack: press || down > 0 || !!held }))).map((e) => ({ ...e, t }))); down--;
    const now = H.act; if (now?.kind === 'swing' && now !== blows.at(-1)?.act) blows.push({ act: now, id: now.spec.id });
  }
  return { ids: blows.map((b) => b.id), ev, hits: hits(ev, id) };
}

test('点是轻招，点到第几下再按住松手，就收成第几种收招：四下四样', () => {
  for (const [n, end] of [[1, 'h1'], [2, 'h2'], [3, 'h3'], [4, 'h4']]) {
    const got = play(fight([dummy(0, 1.7, 'd')], CUTS), n, { hold: .4 });
    assert.deepEqual(got.ids, [...['a1', 'a2', 'a3', 'a4'].slice(0, n), end], `${n} 下`);
    assert.ok(got.ev.some((e) => e.type === 'beat'), '到了能松手的时候有一声');
    assert.equal(got.hits.length, n + (M[end].cuts?.length || 1), `每一下都打中，收招打几段就疼几下：${got.hits}`);
  }
  assert.deepEqual(play(fight([dummy(0, 1.7, 'd')], CUTS), 4).ids, ['a1', 'a2', 'a3', 'a4'], '只点不按住');
  // each finisher is for something else: all round, up, hardest
  const crowd = fight([dummy(0, 1.7, 'd'), dummy(0, -1.8, 'back'), dummy(1.9, 0, 'side')], CUTS);
  const round = play(crowd, 2, { hold: .4 }); assert.ok(hits(round.ev, 'back').length && hits(round.ev, 'side').length, '身后和侧面都扫到');
  assert.ok(M.h4.dmg > Math.max(M.h1.dmg, M.h2.dmg, M.h3.dmg) && M.h3.lift > 0 && M.h2.arc === 360);
});

test('松手早一点也算：这一下还没打完就松开，打完自动接上收招；收招后还能接着点', () => {
  // the fourth blow is slow: its button is let go before the blow is over
  const sc = fight([dummy(0, 1.7, 'd')], CUTS), H = sc.cb.hero; const ids = []; let on = 0, last = null, n = 0;
  for (let i = 0; i < 260; i++) {
    const a = H.act, rec = a?.kind === 'swing' && a.t > a.spec.windup + a.spec.active;
    if ((i === 3 || rec && a !== last) && n < 4) { n++; last = a; on = n === 4 ? 24 : 3; }
    run(sc, 1 / 60, () => ({ attack: on > 0 })); on--;
    if (H.act?.kind === 'swing' && H.act !== ids.at(-1)) ids.push(H.act);
  }
  assert.deepEqual(ids.map((a) => a.spec.id), ['a1', 'a2', 'a3', 'a4', 'h4']);
  assert.deepEqual(play(fight([dummy(0, 1.7, 'd')], ['sweep']), 2, { hold: .4, then: 1 }).ids, ['a1', 'a2', 'h2', 'a1']);
  // the string waits about a second after the blow is over, no longer
  const slow = (gap) => { const s = fight([dummy(0, 1.7, 'd')]); const end = .05 + M.a1.windup + COMBAT.drawTime + M.a1.active + COMBAT.hitstop + M.a1.recover;
    return events(run(s, 2.6, (t) => ({ attack: taps(.05, end + gap)(t) }))).filter((e) => e.type === 'swing').map((e) => e.step); };
  assert.deepEqual(slow(.1), [0, 1]); assert.deepEqual(slow(COMBAT.linkFor - .15), [0, 1]); assert.deepEqual(slow(COMBAT.linkFor + .15).slice(0, 2), [0, 0]);
});

test('第一下看当时在做什么：跑着、翻滚后、挡住后、跳起、对方踉跄，各是一招，再点接着往下连', () => {
  const first = (sc, input, secs = 1.6) => { const H = sc.cb.hero; const ids = []; run(sc, secs, (t) => { if (H.act?.kind === 'swing' && H.act !== ids.at(-1)) ids.push(H.act); return input(t); }); return ids.map((a) => a.spec.id); };
  assert.deepEqual(first(fight([dummy(0, 9, 'd')]), (t) => ({ move: [0, 1], attack: taps(.8)(t) })), ['run']);
  assert.deepEqual(first(fight([]), (t) => ({ jump: t < .1, attack: taps(.3)(t) })), ['air']);
  const sc = fight([dummy(0, 4.6, 'd')], CUTS);
  assert.deepEqual(first(sc, (t) => ({ move: t < .2 ? [0, 1] : [0, 0], roll: taps(.02)(t), attack: taps(.3, .75)(t) })), ['roll', 'a2']);
  assert.ok(sc.cb.foes[0].hp < sc.cb.foes[0].hpMax, '滚过去刺中了');

  const g = fight([dummy(0, 1.7, 's', 'skirmisher')]); let at = null; const ev = [];
  for (let i = 0; i < 400 && !made(ev).length; i++) {
    const t = i / 60, on = at != null && t - at > .05 && t - at < .12;
    for (const e of events(run(g, 1 / 60, () => ({ guard: at == null, attack: on })))) { ev.push(e); if (e.type === 'block' || e.type === 'parry') at ??= t; }
  }
  assert.ok(at != null, '先挡住'); assert.ok(['riposte', 'execute'].includes(made(ev)[0]), made(ev).join());
});

test('连到第几下记在人身上：中间翻滚、跳、举挡、走开几步、换把武器都不断；收招、停太久、被打趴才重来', () => {
  // n blows, one each `gap` s after the last is struck; between them the hero does this
  const string = (between, gap, { n = 4, chains = CUTS, hold = 0, sc = fight([], chains) } = {}) => {
    const H = sc.cb.hero, got = []; let last = null, left = n, since = 0, down = 0;
    for (let i = 0; i < 520; i++) {
      const a = H.act; since = !a || a.kind !== 'swing' || a.t > a.spec.windup + a.spec.active ? since + 1 / 60 : 0;
      let press = false; if (left && got.length === n - left && since > (got.length ? gap : .1)) { press = true; left--; down = left || !hold ? 3 : 60; }
      if (H.act?.kind === 'charge' && H.act.t > .4) down = 0;
      run(sc, 1 / 60, () => ({ attack: press || down > 0, ...(got.length && left ? between(since, sc) : {}) })); down--;
      if (H.act?.kind === 'swing' && H.act !== last) { last = H.act; got.push(last); }
    }
    return got;
  };
  const ids = (...x) => string(...x).map((a) => a.spec.id), steps = (...x) => string(...x).map((a) => a.step);
  const roll = (s) => ({ roll: s > 0 && s < .05, move: [1, 0] });
  assert.deepEqual(ids(roll, .45), ['a1', 'roll', 'roll', 'roll'], '滚完马上点是滚身刺'); assert.deepEqual(steps(roll, .45), [0, 1, 2, 3], '也算一下');
  assert.deepEqual(ids(roll, 1), ['a1', 'a2', 'a3', 'a4'], '滚完缓一下再点');
  assert.deepEqual(ids(roll, .15).slice(1), ['roll', 'roll', 'roll'], '滚着的时候就点了，滚完出手');
  assert.deepEqual(steps((s) => ({ jump: s > 0 && s < .3 }), 1.2), [0, 1, 2, 3], '跳一下');
  assert.deepEqual(ids((s) => ({ guard: s > .05 && s < 1.2 }), 1.35), ['a1', 'a2', 'a3', 'a4'], '举挡');
  assert.deepEqual(ids(() => ({ move: [0, 1] }), .6), ['a1', 'a2', 'a3', 'a4'], '走开几步，不变成冲刺斩');
  assert.deepEqual(ids((s, sc) => { if (s > .4 && s < .42) sc.cb.setWeapon(sc.cb.hero.wpnId === 'blade' ? 'spear' : 'blade'); return {}; }, .7), ['a1', 'a2', 'a3', 'a4'], '换武器');
  assert.equal(ids(roll, .45, { n: 3, hold: 1 }).at(-1), 'h3', '滚着连到第三下，按住还是第三种收招');
  assert.deepEqual(steps(() => ({}), COMBAT.linkFor + .6), [0, 0, 0, 0], '停太久');
  assert.deepEqual(steps((s) => ({ guard: s > .05 }), COMBAT.stringFor + .3, { n: 2 }), [0, 0], '一直举着也有个头');
  const hurt = fight([], CUTS); assert.deepEqual(steps((s) => { if (s > .5 && s < .52) hurt.cb.hero.act = { kind: 'stagger', t: 0, dur: .3 }; return {}; }, .9, { n: 2, sc: hurt }), [0, 0], '被打趴');
});

test('抢着点也算：出手前那一下就按了，等这一下打完就接上', () => {
  const sc = fight([], CUTS); const ev = events(run(sc, 3, (t) => ({ attack: taps(.05, .14)(t) }))).filter((e) => e.type === 'swing');
  assert.deepEqual(ev.map((e) => e.step), [0, 1]);
  // a jump asked for in the middle of a blow is made when it has been struck, and the string goes on in the air
  const up = fight([], CUTS), modes = run(up, 1.2, (t) => ({ attack: taps(.05, .7)(t), jump: t > .2 && t < .45 }));
  const swung = modes.flatMap((s) => s.events.filter((e) => e.type === 'swing').map((e) => [e.step, s.mode]));
  assert.deepEqual(swung, [[0, 'ground'], [1, 'air']]); assert.equal(up.cb.hero.string.n, 2);
});

test('处决：收招打出踉跄之后点一下，每次踉跄只有一回；挑飞的还没落地就不处决，照常打，伤害翻倍', () => {
  const brute = (k = {}) => { const sc = fight([dummy(0, 1.8, 'b', 'brute')]); const b = sc.cb.foes[0]; Object.assign(b, { hp: 90, hpMax: 90, poise: 5, ...k }); return [sc, b]; };
  const [sc, b] = brute(); const ids = [], ev = [];
  for (let i = 0; i < 170; i++) {
    b.cool = 9; const a = sc.cb.hero.act; const reels = b.act?.kind === 'stagger';
    ev.push(...events(run(sc, 1 / 60, () => ({ attack: i < 40 || reels && i % 8 < 4 }))));
    if (sc.cb.hero.act?.kind === 'swing' && sc.cb.hero.act !== a) ids.push(sc.cb.hero.act.spec.id);
  }
  assert.deepEqual(ids.slice(0, 3), ['a1', 'h1', 'open'], ids.join()); assert.equal(ids.filter((x) => x === 'open').length, 1, '同一次踉跄只处决一回');
  assert.ok(hits(ev, 'b').includes(M.open.dmg * COMBAT.riposte), String(hits(ev, 'b')));

  const [up, f] = brute({ poise: 7 }); const got = [];
  for (let i = 0, last = null, n = 0, on = 0; i < 200; i++) {
    f.cool = 9; const a = up.cb.hero.act, rec = a?.kind === 'swing' && a.t > a.spec.windup + a.spec.active;
    if (n < 3 && (i === 3 || rec && a !== last)) { n++; last = a; on = n === 3 ? 60 : 3; }
    if (a?.kind === 'charge' && a.t > .4) on = 0;
    if (a?.spec?.id === 'h3' && rec && f.ch.mode === 'air' && a !== last) { last = a; on = 3; }
    got.push(...events(run(up, 1 / 60, () => ({ attack: on > 0 })))); on--;
  }
  assert.ok(got.some((e) => e.type === 'launch'), '挑飞'); assert.ok(!made(got).includes('execute')); assert.ok(hits(got, 'b').includes(M.a1.dmg * 2), String(hits(got, 'b')));
});

test('没点亮的不在图上：按住都收成重劈，第一下都是平常的；乱点不会误出收招；没体力不出收招', () => {
  for (const n of [1, 2, 3, 4]) assert.equal(play(fight([dummy(0, 1.7, 'd')], null), n, { hold: .4 }).ids.at(-1), 'h1');
  const plain = events(run(fight([dummy(0, 4.6, 'd')], null), 1.6, (t) => ({ move: t < .2 ? [0, 1] : [0, 0], roll: taps(.02)(t), attack: taps(.6)(t) })));
  assert.deepEqual(made(plain), []);
  const mash = events(run(fight([dummy(0, 1.7, 'd')], CUTS), 3, (t) => ({ attack: t % .17 < .07 }))).filter((e) => e.type === 'swing');
  assert.deepEqual(mash.slice(0, 5).map((e) => e.step), [0, 1, 2, 3, 0]); assert.ok(!mash.some((e) => e.heavy));
  const tired = fight([dummy(0, 1.7, 'd')]); tired.cb.hero.stamina = 0; tired.cb.hero.spentT = -9;
  assert.ok(!play(tired, 2, { hold: .4, secs: .9 }).ids.some((x) => x[0] === 'h'));
});

test('每把近战武器都在同一张图上，动作按录下来的速度放；法杖第四发是大法球，弓翻滚后拉得快', () => {
  const lib = loadLibrary(JSON.parse(fs.readFileSync(new URL('../src/act/anim/ual.json', import.meta.url), 'utf8')));
  for (const id of ['blade', 'cutlass', 'spear', 'fists']) {
    const { moves } = WEAPONS[id];
    assert.deepEqual(Object.keys(moves).sort(), Object.keys(M).sort(), id);
    assert.deepEqual([...new Set(Object.values(moves).map((m) => m.chain).filter(Boolean))].sort(), [...CHAIN_IDS].sort());
    for (const [k, s] of Object.entries(moves)) {
      assert.ok(s.name && s.id === k, id + k); 
      if (/^a/.test(k) && k !== 'air') assert.ok(moves['h' + k[1]].heavyBlow, `${id} ${k} 有自己的收招`);
      if (!s.anim) { assert.equal(s.form, 'thrust', id + k); continue; }
      const r = blowRates(lib, s);
      assert.ok(r.windup >= .75 && r.windup <= 1.7 && r.active >= .5 && r.active <= 1.6, `${id} ${k} ${r.windup.toFixed(2)} ${r.active.toFixed(2)}`);
    }
  }
  const mage = fight([dummy(0, 6, 'd')], true, { weapon: 'staff' });
  const ev = events(run(mage, 4.2, () => { mage.cb.hero.stamina = 100; return { attack: true }; })).slice(0, 60);
  assert.deepEqual(made(ev), ['finish']); assert.ok(ev.filter((e) => e.type === 'shoot').length >= 4);
  const pull = (chains) => { const sc = fight([], chains, { weapon: 'bow' }); let n = 0;
    run(sc, 1.2, (t) => { n = Math.max(n, sc.cb.readout().draw || 0); return { move: t < .1 ? [0, 1] : [0, 0], roll: taps(.02)(t), guard: t > .4, attack: t > .7 }; }); return n; };
  assert.ok(pull(true) > pull(null) * 1.5);
});

test('背包里有连招一页：能点亮，马上会用，点数少一点', () => {
  const spec = arena([dummy(0, 1.8, 'd')], { items: [{ id: 'x', name: '石', kind: 'material', value: 1 }], grow: { chains: {}, hero: { persistent: true, xp: [5, 9], per: { fight: { hpMax: '+1' } } } } });
  const sc = makeScene(R, spec, { combat: true }), g = sc.mods.find((m) => m.id === 'grow');
  const p = bagPanel(sc.world, { hero: sc.cb.hero, chains: () => g.chains(), light: (id) => g.light(id) });
  assert.ok(p.tabs().some((t) => t.id === 'chains' && t.n === 1));
  const cells = () => p.sections('chains')[0].cells, c = cells().find((x) => x.chain === 'roll');
  assert.equal(p.detail(c).actions[0].id, 'light'); assert.match(p.act(c, 'light'), /会了/);
  assert.ok(sc.cb.chains.has('roll')); assert.deepEqual(sc.world.state.stats.chains, ['roll']);
  assert.match(p.aside('chains', c), /滚身/); assert.equal(p.aside('chains', c).match(/<p>/g).length, 4, '四下一行一行');
  assert.ok(cells().find((x) => x.chain === 'roll').worn); assert.match(p.act(cells()[1], 'light'), /没有招式点/);
});

test('招式点：开局一点，升一级一点；点过的跟着存档走，不认识的不收', () => {
  const g = chainRules({ chains: {} }), stats = {};
  assert.equal(chainPoints(g, 1, []), 1);
  assert.equal(lightChain(g, 1, stats, 'roll'), ''); assert.match(lightChain(g, 1, stats, 'finish'), /没有招式点/);
  assert.equal(lightChain(g, 2, stats, 'finish'), ''); assert.match(lightChain(g, 3, stats, 'finish'), /已经/); assert.ok(lightChain(g, 9, stats, 'nope'));
  assert.deepEqual(cleanMeta({ stats: { chains: ['roll', 'x', 'finish'] } }).meta.stats.chains, ['roll', 'finish']);
  assert.deepEqual(litChains({ chains: ['pause', 'lift', 'sweep'] }), ['sweep', 'lift'], '旧存档里的顿步回旋变成回旋斩');
  assert.equal(chainRules(null), null); assert.equal(checkChains(['roll']).length, 0); assert.equal(checkChains(['x']).length, 1);
  for (const c of Object.values(CHAINS)) assert.ok(c.name && c.how.length > 1 && c.about);
});
