// The chains (src/act/chains.js, combat.js): what the one attack button makes by when it is pressed, only once it is known.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { WEAPON, WEAPONS } from '../src/act/combat.js';
import { CHAINS, CHAIN_IDS, chainRules, chainPoints, lightChain, checkChains } from '../src/act/chains.js';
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
/** Taps so long after each thing happens: [[type, nth, secs after]]; the first at .05. */
const after = (sc, secs, cues, base = {}) => {
  const seen = {}, all = [], due = [.05];
  for (let i = 0; i < secs * 60; i++) {
    const t = i / 60;
    for (const e of events(run(sc, 1 / 60, () => ({ ...base, attack: due.some((d) => t >= d && t < d + .06) })))) {
      all.push({ ...e, t }); seen[e.type] = (seen[e.type] || 0) + 1;
      for (const [type, n, wait] of cues) if (e.type === type && seen[type] === n) due.push(t + wait);
    }
  }
  return all;
};
const second = WEAPON.combo[0].windup + WEAPON.combo[0].active + WEAPON.combo[1].windup + WEAPON.combo[1].active + .06 + .02; // the second blow's recovery begins

test('五招都从同一个攻击键接出来：滚身、上挑、顿步、收尾，各自换了一种打法', () => {
  let sc = fight([dummy(0, 4.6, 'd')]);
  let ev = events(run(sc, 1.6, (t) => ({ move: t < .2 ? [0, 1] : [0, 0], roll: taps(.02)(t), attack: taps(.3)(t) })));
  assert.deepEqual(made(ev), ['roll']); assert.deepEqual(hits(ev, 'd'), [WEAPON.chains.roll.dmg]);

  sc = fight([dummy(0, 1.8, 'd')]);
  ev = events(run(sc, 2, (t) => ({ attack: taps(.05)(t) || t > .3 && t < 1 })));
  assert.deepEqual(made(ev), ['lift'], '第二下按住');
  assert.ok(!ev.some((e) => e.type === 'swing' && e.heavy), '按住没有再变成蓄力');

  sc = fight([dummy(0, 1.8, 'd'), dummy(0, -1.8, 'back'), dummy(1.9, 0, 'side')]);
  ev = after(sc, 2, [['swing', 1, .3], ['beat', 1, .1]]);
  assert.deepEqual(made(ev), ['pause']);
  assert.ok(ev.some((e) => e.type === 'beat'), '收刀时给一个提示');
  assert.ok(hits(ev, 'back').length && hits(ev, 'side').length, '身后和侧面都扫到');

  sc = fight([dummy(0, 1.8, 'd')]);
  ev = events(run(sc, 2.6, (t) => ({ attack: taps(.05, .35, .7, 1.2)(t) })));
  assert.deepEqual(made(ev), ['finish']);
  assert.ok(hits(ev, 'd').includes(WEAPON.chains.finish.dmg) || hits(ev, 'd').includes(WEAPON.chains.finish.dmg * 2), String(hits(ev, 'd')));
});

test('没点亮就还是原来的三连：同样的按法不出招；连着快按也不会误出顿步', () => {
  for (const at of [[.05, .35, second + .24], [.05, .35, .7, 1.2]]) {
    const ev = events(run(fight([dummy(0, 1.8, 'd')], null), 2.2, (t) => ({ attack: taps(...at)(t) })));
    assert.deepEqual(made(ev), []);
  }
  const held = events(run(fight([dummy(0, 1.8, 'd')], null), 2, (t) => ({ attack: taps(.05)(t) || t > .3 && t < 1.4 })));
  assert.ok(held.some((e) => e.type === 'swing' && e.heavy), '按住还是蓄力');
  const mash = events(run(fight([dummy(0, 1.8, 'd')]), 1.5, (t) => ({ attack: t % .17 < .07 })));
  assert.deepEqual(mash.filter((e) => e.type === 'swing').slice(0, 3).map((e) => e.step), [0, 1, 2]);
  assert.ok(!made(mash).includes('pause'));
});

test('挡反：挡住一下马上攻击；上挑之后没落地，接着打伤害翻倍', () => {
  const sc = fight([dummy(0, 1.7, 's', 'skirmisher')]);
  let blockedAt = null;
  const ev = [];
  for (let i = 0; i < 400 && !ev.some((e) => e.type === 'chain'); i++) {
    const t = i / 60, on = blockedAt != null && t - blockedAt > .05 && t - blockedAt < .12;
    for (const e of events(run(sc, 1 / 60, () => ({ guard: blockedAt == null, attack: on })))) { ev.push(e); if (e.type === 'block' || e.type === 'parry') blockedAt ??= t; }
  }
  assert.ok(blockedAt != null, '先挡住'); assert.deepEqual(made(ev), ['riposte']);

  const up = fight([{ ...dummy(0, 1.8, 'b', 'brute') }]); const b = up.cb.foes[0]; b.cool = 9; b.poise = 2;
  const got = events(run(up, 2, (t) => { b.cool = 9; const up1 = b.act?.kind === 'stagger' ? b.act.t : null; return { attack: taps(.05)(t) || t > .3 && up1 == null || up1 > .06 && up1 < .13 }; }));
  assert.ok(got.some((e) => e.type === 'launch'), '挑飞'); assert.ok(hits(got, 'b').some((n) => n === WEAPON.combo[2].dmg * 2), String(hits(got, 'b')));
});

test('每把近战武器都有五招，动作按录下来的速度放；法杖第四发是大法球，弓翻滚后拉得快', () => {
  const lib = loadLibrary(JSON.parse(fs.readFileSync(new URL('../src/act/anim/ual.json', import.meta.url), 'utf8')));
  for (const id of ['blade', 'cutlass', 'spear', 'fists']) {
    const c = WEAPONS[id].chains;
    assert.deepEqual(Object.keys(c).sort(), [...CHAIN_IDS].sort(), id);
    for (const [k, s] of Object.entries(c)) {
      assert.ok(s.name && s.step < WEAPONS[id].combo.length, id + k);
      if (!s.anim) continue;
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
  assert.ok(cells().find((x) => x.chain === 'roll').worn); assert.match(p.act(cells()[1], 'light'), /没有招式点/);
});

test('招式点：开局一点，升一级一点；点过的跟着存档走，不认识的不收', () => {
  const g = chainRules({ chains: {} }), stats = {};
  assert.equal(chainPoints(g, 1, []), 1);
  assert.equal(lightChain(g, 1, stats, 'roll'), ''); assert.match(lightChain(g, 1, stats, 'finish'), /没有招式点/);
  assert.equal(lightChain(g, 2, stats, 'finish'), ''); assert.match(lightChain(g, 3, stats, 'finish'), /已经/); assert.ok(lightChain(g, 9, stats, 'nope'));
  assert.deepEqual(cleanMeta({ stats: { chains: ['roll', 'x', 'finish'] } }).meta.stats.chains, ['roll', 'finish']);
  assert.equal(chainRules(null), null); assert.equal(checkChains(['roll']).length, 0); assert.equal(checkChains(['x']).length, 1);
  for (const c of Object.values(CHAINS)) assert.ok(c.name && c.how.length > 1 && c.about);
});
