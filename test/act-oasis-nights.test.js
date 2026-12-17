// 《沙泉守卫》 night after night (plan SB.5b, docs/29 §2.6): the growth the user picked (T1–T8) played for real,
// headless, ten nights, two ways of spending — many things put and little on the hero, or few things put and the
// hero bought up — each night written down: how strong the foes came, how strong our side stood, the gold in and out.
// Held here: both sides climb; the map changes after the third night and what was bought comes along; the two ways
// play out differently (the hero way's hero far stronger, its things put weaker), and the hero alone gives out
// before the tenth night: tower defence wants the things put as well (what the user called its flavour: "武器和怪都
// 更厉害，是一个增量").
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { proveNights } from '../src/act/hold.js';

await R.init();
const read = (n) => JSON.parse(fs.readFileSync(new URL(`../src/act/levels/${n}.json`, import.meta.url), 'utf8'));
const oasis = read('oasis'); const oasis2 = read('oasis2');
const PLANS = {
  oasis: [{ what: 'tower', at: [-8, 0, -10] }, { what: 'tower', at: [8, 0, -10] }, { t: 40, what: 'tar', at: [-4, 0, -20] }, { t: 40, what: 'tar', at: [4, 0, -20] },
    { t: 60, what: 'oil', at: [-5, 0, -18] }, { t: 70, what: 'oil', at: [5, 0, -18] }, { t: 90, what: 'ballista', at: [0, 0, -6] },
    { t: 100, what: 'tower', at: [-14, 0, 4] }, { t: 130, what: 'tower', at: [14, 0, 4] }, { t: 160, what: 'tower', at: [-4, 0, -14] }, { t: 190, what: 'tower', at: [4, 0, -14] },
    { t: 220, what: 'ballista', at: [-10, 0, -2] }, { t: 250, what: 'ballista', at: [10, 0, -2] }],
  oasis2: [{ what: 'tower', at: [-6, 0, -14] }, { what: 'tower', at: [6, 0, -14] }, { what: 'lamp', at: [0, 0, -18] }, { t: 30, what: 'tar', at: [0, 0, -22] },
    { t: 50, what: 'tower', at: [-3, 0, -8] }, { t: 60, what: 'ballista', at: [3, 0, -8] }, { t: 90, what: 'tower', at: [-10, 0, -4] }, { t: 120, what: 'tower', at: [10, 0, -4] },
    { t: 150, what: 'tower', at: [0, 0, 2] }, { t: 180, what: 'ballista', at: [-6, 0, -20] }, { t: 210, what: 'tower', at: [6, 0, -20] }, { t: 240, what: 'lamp', at: [0, 0, -4] },
    { t: 260, what: 'tower', at: [-12, 0, -16] }, { t: 280, what: 'tower', at: [12, 0, -16] }, { t: 290, what: 'ballista', at: [-16, 0, -8] }, { t: 300, what: 'ballista', at: [16, 0, -8] },
    { t: 310, what: 'tower', at: [-4, 0, 10] }, { t: 320, what: 'tower', at: [4, 0, 10] }, { t: 330, what: 'tar', at: [-6, 0, -26] }, { t: 340, what: 'tar', at: [6, 0, -26] }],
};
const upAll = (line, gold, keep, way) => { for (const p of line.readout().put) if (p.kind === 'tower' && gold() > keep) line.upgrade(p.id, p.lv >= 1 ? way : 0); };
const towers = { name: '多摆塔少管人物', plan: (s) => PLANS[s.name], tree: ['bolts', 'fort', 'winch', 'pitch', 'bolts2', 'glow', 'fort2', 'winch2', 'quick', 'arm', 'vigor', 'arm2', 'vigor2'],
  spend: ({ line, gold, planned, night, t }) => { if (planned || (night >= 3 && t > 60)) upAll(line, gold, 40, night >= 3 ? 1 : 0); } };
const hero = { name: '少摆塔多强化人物', plan: (s) => PLANS[s.name].map((p, i) => (i % 2 ? { ...p, t: (p.t || 0) + 120 } : p)), tree: ['arm', 'vigor', 'arm2', 'vigor2', 'bolts', 'fort', 'pitch', 'glow', 'bolts2', 'fort2', 'winch', 'quick', 'winch2'],
  spend: ({ grow, line, gold, planned, night, t }) => { if (!grow) return; for (const id of ['whet', 'mail']) if (gold() > 45) grow.buy(id); if (planned) upAll(line, gold, 30, 1); else if (night >= 3 && t > 60) upAll(line, gold, 60, 1); } };

const rows = { towers: proveNights(R, oasis, { levels: { oasis2 }, nights: 10, strategy: towers }), hero: proveNights(R, oasis, { levels: { oasis2 }, nights: 10, strategy: hero }) };
const say = (r) => r.map((x) => `${x.night}${x.map === 'oasis2' ? '盐' : '沙'}${x.held ? '' : '输'} 敌${x.enemy} 我${x.ours} 人${x.hero.power} 进${x.gold.in}`).join(' | ');

test('ten nights, many things put: every night held; the foes, the things put, the hero and the gold all climb; the map changes after the third', { timeout: 600000 }, () => {
  const r = rows.towers; const why = say(r);
  assert.equal(r.length, 10, why); assert.ok(r.every((x) => x.held), why);
  assert.deepEqual(r.map((x) => x.map), [...Array(3).fill('oasis'), ...Array(7).fill('oasis2')], 'T1: the salt lake from the fourth night');
  for (let i = 1; i < 10; i++) assert.ok(r[i].enemy > r[i - 1].enemy * 0.85, `the foes never fall back much (night ${i + 1}): ${why}`);
  assert.ok(r[9].enemy > r[0].enemy * 5, why);
  assert.ok(r[9].ours > r[0].ours * 2.5, `the things put: ${why}`);
  assert.ok(r[9].hero.power > r[0].hero.power * 1.5, `the hero: ${why}`);
  assert.ok(r[9].gold.in > r[0].gold.in * 2, `the gold: ${why}`);
  assert.ok(r[9].tree.length > r[3].tree.length && r[3].tree.length > 0, 'the tree grows, and crosses to the salt lake (T4, T1)');
});

test('the hero way plays out differently: the hero far stronger, the things put weaker; alone it gives out before the tenth night', { timeout: 600000 }, () => {
  const a = rows.towers; const b = rows.hero; const why = `${say(a)}\n${say(b)}`;
  const both = b.filter((x) => x.held).length;
  assert.ok(both >= 5, `the hero way holds the first nights: ${why}`);
  for (let i = 0; i < both; i++) {
    assert.ok(b[i].hero.power > a[i].hero.power * 1.5, `night ${i + 1}: the hero bought up (T3, T5) ${why}`);
    assert.ok(b[i].ours < a[i].ours, `night ${i + 1}: fewer things put ${why}`);
  }
  assert.ok(b.at(-1).held === false && b.length < 10, `the hero alone does not hold all ten: ${why}`);
  assert.ok(Object.keys(b.at(-1).left).length, 'what broke it is said');
});
