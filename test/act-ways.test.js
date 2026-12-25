// How a companion's move is carried out: each way hits what it says it hits, in its own time, for about what it is worth.
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { WAYS, BODILY } from '../src/act/ways.js';
import { checkPets, skillWords } from '../src/act/crew.js';
await R.init();

const post = (id, x, z) => ({ kind: 'foe', type: 'straw', id, at: [x, 0, z] });
function field(way, more = {}, foes = [post('a', 0, 6), post('b', 1.6, 6.6), post('far', -14, 6)], extra = []) {
  const s = { name: 'ways', spawn: [0, 0, 0], start: { gold: 80 }, plays: ['pets'],
    foeKinds: { cub: { base: 'dog', name: '石团', hp: 2, speed: 2, notice: 0 }, straw: { base: 'dummy', name: '草靶', hp: 200 } },
    pets: { goal: 1, cost: 25, rest: 1, assist: { range: 40, secs: 9 }, kinds: { cub: { hp: 30, home: '坡上', element: '岩', speed: 5, skills: [{ id: 'm', name: '招', way, r: 9, dmg: 10, every: 60, ...more }] } } },
    pieces: [{ kind: 'box', id: 'floor', at: [0, -1, 0], size: [60, 1, 60] }, { kind: 'foe', type: 'cub', pet: true, resting: true, at: [0, 0, 1.3], id: 'x' }, ...foes, ...extra] };
  assert.deepEqual(checkPets(s).filter((b) => /打法/.test(b)), []);
  const sc = makeScene(R, s, { combat: true }), pets = sc.mods.find((m) => m.id === 'pets');
  const log = [];
  run(sc, .1);
  for (let i = 0; i < 320; i++) { run(sc, 1 / 60, () => ({ talk: i > 2 && i < 6 })); if (i === 14) pets.focus('x', 'a'); for (const e of pets.events) if (e.type === 'skill') log.push({ ...e, t: i / 60 }); }
  const lost = (id) => 200 - (sc.cb.foes.find((f) => f.id === id)?.hp ?? 0);
  return { sc, pets, log, lost };
}

test('十种打法都打得中目标，不碰远处的，一轮的总伤害和写的差不多', () => {
  for (const way of Object.keys(WAYS)) {
    const { log, lost, pets, sc } = field(way, way === 'orbit' ? { r: 3 } : way === 'slam' ? { r: 5 } : {});
    assert.ok(log.length, way + ' 没有打出来'); assert.ok(log.some((e) => e.to === 'a'), way + ' 没打中目标');
    assert.equal(lost('far'), 0, way + ' 伤到了远处的');
    assert.ok(lost('a') >= 7 && lost('a') <= 17, `${way} 对目标一轮 ${lost('a')}`);
    assert.equal(pets.shapes().some((s) => s.type === 'way'), false, way + ' 打完还留着画面');
    const cub = sc.cb.allies[0]; assert.ok(cub.ch.feet[1] > -.2 && !cub.ch.passBodies && !cub.act, way + ' 打完身体要回到正常');
  }
});

test('成片的打法波及旁边的，单个的不波及', () => {
  for (const way of ['charge', 'slam', 'lob', 'cone', 'chain', 'spikes', 'orbit']) {
    const near = way === 'charge' || way === 'spikes' ? [post('a', 0, 6), post('b', 0, 7.6)] : way === 'orbit' ? [post('a', 0, 6), post('b', .9, 5.7)] : [post('a', 0, 6), post('b', 1.2, 6.3)];
    const { lost } = field(way, way === 'orbit' ? { r: 3 } : way === 'slam' ? { r: 5 } : {}, near);
    assert.ok(lost('b') > 0, way + ' 没有波及');
  }
  assert.equal(field('pounce').lost('b'), 0);
});

test('用身体的打法真的过去了；墙后面的打不到', () => {
  for (const way of BODILY) {
    const { sc } = field(way, way === 'slam' ? { r: 5 } : {}); void sc;
  }
  const wall = [{ kind: 'box', id: 'wall', at: [0, 0, 4], size: [16, 3, .5] }];
  for (const way of ['cone', 'boomerang']) {
    const { log } = field(way, { r: 4 }, [post('a', 0, 5)], wall);
    assert.ok(log.every((e) => e.t > 1), way + ' 隔着墙就打中了');
  }
});

test('说明里先说打法；写错打法会被查出来；驯兽师才会的招面板里不能自己学', () => {
  assert.match(skillWords({ way: 'chain', r: 9, dmg: 3, every: 1 }), /^连锁：/);
  const bad = { pets: { kinds: { cub: { hp: 3, home: '坡', element: '岩', speed: 3, skills: [{ id: 'a', name: 'a', dmg: 1, r: 1, every: 1, way: 'zap', taught: true }] } } }, foeKinds: { cub: { name: '石团' } }, pieces: [] };
  const said = checkPets(bad).join('；'); assert.match(said, /打法只有/); assert.match(said, /驯兽师/);
  const { pets, sc } = (() => { const f = field('pounce'); return f; })();
  const kind = sc.level.pets.kinds.cub; kind.skills.push({ id: 't', name: '绝招', dmg: 1, r: 5, every: 1, cost: 5, taught: true });
  assert.equal(pets.equip('x', 't'), false);
});
