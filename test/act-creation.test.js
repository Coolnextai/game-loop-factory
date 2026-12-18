// Starter ideas go through the real editor, map/foe checks, solver and level builder.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { IDEAS, canStart } from '../platform/src/ideas.js';
import { makeScene, run } from '../src/act/sim.js';
import { gameOf, remake, apply, firstPrompt } from '../src/act/remake.js';
import { inspectEdit } from '../src/act/intent.js';
import { waveSummary } from '../src/act/waveEdit.js';
import { sceneOf, resolveScene, trialRun, trialNights } from '../src/act/trial.js';
import { runMap } from '../src/act/campaign.js';
import { buildLevel } from '../src/act/level.js';
import { saveKey, readSave, writeSave, wipeSave } from '../src/act/save.js';
import { proveHold } from '../src/act/hold.js';

await R.init();
const load = async (id) => JSON.parse(fs.readFileSync(new URL('../src/act/levels/' + id + '.json', import.meta.url)));
const home = await gameOf('oasis', load);

test('scoped edits respect the first map, full or changed titles and the actual rows of a replacement table', async () => {
  const request = (text, changes, game = home) => {
    const out = apply('oasis', game, changes);
    assert.equal(out.why, undefined, out.why);
    return inspectEdit('oasis', game, out.game, text, changes).problems.join('，');
  };
  const a = { op: 'wave', level: 'oasis', n: 1, budget: 9 };
  const b = { ...a, level: 'oasis2' };
  assert.match(request('只改沙泉守卫第一波', [b]), /还改了/);
  assert.equal(request('只改沙泉守卫·盐湖第一波', [b]), '');
  assert.equal(request('只改沙泉守卫和盐湖第一波', [a, b]), '');
  assert.match(request('只改第四夜第一波', [a, b]), /其他地图/);
  const renamed = structuredClone(home);
  renamed.dungeons.oasis2.title = '月牙湖';
  assert.match(request('只改月牙湖第一波', [a], renamed), /还改了/);
  const table = waveSummary(home.dungeons.oasis2).waves;
  const replace = { op: 'waves', level: 'oasis2', waves: table };
  table[0].budget++;
  assert.equal(request('只改盐湖第一波', [replace]), '');
  table[1].budget++;
  assert.match(request('只改盐湖第一波', [replace]), /波次/);
  assert.equal(request('只改盐湖第一波和第二波', [replace]), '');
  const snow = await gameOf('snowpost', load);
  const changed = waveSummary(snow.camp).waves;
  changed[1][0] = changed.flat().find((id) => id !== changed[1][0]);
  const edit = [{ op: 'waves', level: 'snowpost', waves: changed }];
  const out = apply('snowpost', snow, edit);
  assert.equal(out.why, undefined, out.why);
  assert.match(inspectEdit('snowpost', snow, out.game, '只改第一波', edit).problems.join(), /波次/);
});

test('first games change the actual waves, partner skill and training cost', async () => {
  const made = [];
  const partners = [];
  for (const idea of IDEAS) {
    const base = await gameOf(idea.base, load);
    assert.ok(canStart(base.camp), idea.base);
    const wanted = structuredClone(base);
    const r = await remake(R, idea.base, base, idea.text, { answer: () => idea, rounds: 0 });
    assert.ifError(r.why);
    assert.ok(r.solved.done && !r.solved.stuck.length);
    assert.deepEqual(base, wanted);
    assert.deepEqual(apply(idea.base, base, r.changes).game, r.game);
    const spec = r.game.camp;
    const level = buildLevel(spec);
    if (spec.pets) {
      partners.push(idea.base);
      const sc = makeScene(R, spec, { combat: true });
      const mod = (id) => sc.mods.find((m) => m.id === id);
      run(sc, 0.2, (t) => ({ talk: t > 0.04 && t < 0.08 }));
      assert.equal(mod('pets').readout().roster[0].id, 'bank');
      if (idea.base === 'beacon') {
        assert.deepEqual(base.dungeons, r.game.dungeons);
        assert.ok(mod('line').station('bank', 'east'));
        assert.ok(mod('waves').call());
        const hits = run(sc, 14).map((t) => (t.mods || []).filter((e) =>
          e.type === 'skill' && e.skill === 'hail' && e.by === 'ally:bank' && e.dmg > 0));
        assert.equal(spec.pets.kinds.bell.skills[0].splash, 5);
        assert.ok(hits.some((turn) => new Set(turn.map((hit) => hit.to)).size > 1), 'one starting ice bead hits the group');
      } else {
        const gold = sc.world.state.wallet.gold;
        assert.ok(mod('pets').train('bank'));
        assert.equal(sc.world.state.wallet.gold, gold - 5);
        assert.equal(spec.pets.kinds.bell.speed, 8);
      }
      continue;
    }
    made.push(level.foes.filter((f) => f.wave));
    const at = [22, level.groundAt(22, -48), -48];
    const miss = proveHold(R, spec, { at, secs: 300 });
    assert.ok(miss.lost && miss.wave > 0 && miss.guard === 0 && !miss.held, idea.name + JSON.stringify(miss));
  }
  assert.deepEqual(partners.sort(), ['beacon', 'grove']);
  assert.ok(made[0].length && made[0].every((f) => f.lane === 'east'));
  assert.deepEqual(made[1].filter((f) => f.wave === 1).map((f) => f.type), Array(3).fill('moth'));
  assert.deepEqual(made[1].filter((f) => f.wave === 2).map((f) => f.type), Array(6).fill('crab'));
  assert.deepEqual(made[2].filter((f) => f.type === 'scorpking').map((f) => f.wave), [1]);
  assert.ok(made[2].some((f) => f.wave === 1 && f.type === 'raider'));
});

test('a trial keeps its own progress on reload, restarts on a new preview and never overwrites the player', async () => {
  const data = new Map();
  const storage = { getItem: (k) => data.get(k), setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
  const name = 'oasis~work-original';
  const read = (q) => trialRun(new URLSearchParams(q), name, storage);
  for (const q of ['', 'stage=view&trial=3']) assert.equal(read(q), null);
  for (const q of ['trial=NaN', 'trial=-4', 'trial=2.1', 'trial=101']) assert.throws(() => read(q), /正式进度没动/);
  assert.deepEqual(trialNights(), []);
  const options = trialNights([1, 4, 11, 100, 101].map((start) => ({ start })));
  assert.deepEqual(options.slice(9), [10, 11, 100]);
  assert.ok(options.every((n) => read('trial=' + n)?.night === n));
  const params = 'trial=4&session=one';
  const trial = read(params);
  writeSave(storage, name, { wallet: { gold: 123 }, stats: { cycle: 1, tree: ['bolts'] } });
  const official = storage.getItem(saveKey(name));
  const map = await runMap('oasis', trial.night - 1, load);
  assert.equal(map, 'oasis2');
  const meta = trial.start(home.dungeons[map]);
  assert.equal(meta.stats.cycle, 3);
  assert.equal(readSave(trial.store, name).meta, null);
  meta.stats.cycle++;
  assert.ok(writeSave(trial.store, name, meta));
  assert.equal(readSave(read(params).store, name).meta.stats.cycle, 4);
  assert.equal(readSave(read('trial=4&session=two').store, name).meta, null);
  wipeSave(trial.store, name);
  assert.equal(readSave(read(params).store, name).meta, null);
  assert.equal(storage.getItem(saveKey(name)), official);
});

test('a chosen point goes only to its own map, replays without the screen and never infers a failed defence from gold', async () => {
  const scene = { levelName: 'oasis2', level: { title: '盐湖', cycle: 3 }, world: { state: { wallet: { gold: 90 } } },
    mods: [{ id: 'waves', readout: () => ({ wave: 2, of: 5 }) },
      { id: 'line', readout: () => ({ lost: true, guard: { hp: 0, hpMax: 30 }, put: [{}, {}] }) }] };
  const point = sceneOf(scene, [2.98, 0, -17]);
  assert.match(point.text, /盐湖.*第 4 夜.*第 2\/5 波失守.*守点 0\/30.*已摆 2 处.*标记/);
  assert.doesNotMatch(point.text, /90 金/);
  const c = { op: 'foes', place: '@point', types: ['scorpion'] };
  assert.throws(() => resolveScene([c], null), /选中的位置/);
  assert.throws(() => resolveScene([{ ...c, level: 'oasis' }], point), /选中的位置/);
  assert.equal(resolveScene([{ op: 'foes', types: ['scorpion'] }], point)[0].place, '@point');
  assert.doesNotMatch(firstPrompt('oasis', home, '试一下'), /本人选中的试玩现场/);
  const r = await remake(R, 'oasis', home, '这里再加一只沙蝎', { scene: point, answer: (msg) => {
    assert.match(msg[1].content, /本人选中的试玩现场.*第 2\/5 波失守.*@point/);
    return { changes: [c] };
  }, rounds: 0 });
  assert.ifError(r.why);
  assert.deepEqual(r.game.camp, home.camp);
  assert.deepEqual(apply('oasis', home, r.changes).game, r.game);
  assert.deepEqual(r.changes[0].at, [3, 0, -17]);
  const newFoe = buildLevel(r.game.dungeons.oasis2).foes.find((f) => f.id === r.added.foes[0].id);
  assert.ok(Math.hypot(newFoe.at[0] - 3, newFoe.at[2] + 17) < 6);
});

test('a wave edited here without repeating the map uses the selected scene, not the first map', async () => {
  const wave = { op: 'wave', n: 1, budget: 3 };
  const scene = { text: '第 4 夜', level: 'oasis2' };
  const r = await remake(R, 'oasis', home, '这里第一波少来几只', { scene, answer: () => ({ changes: [wave] }), rounds: 0 });
  assert.ifError(r.why);
  assert.equal(r.game.dungeons.oasis2.waves.table[0].budget, 3);
  assert.deepEqual(r.game.camp, home.camp);
  assert.equal(resolveScene([{ ...wave, level: 'oasis' }], scene)[0].level, 'oasis');
  assert.deepEqual(resolveScene([wave], null), [wave]);
  const local = resolveScene([{ op: 'theme', weather: 'snow' }, { op: 'rename', name: '雪谷' }], scene);
  const change = apply('oasis', home, local);
  assert.ifError(change.why);
  assert.deepEqual(change.game.camp, home.camp);
  assert.equal(change.game.dungeons.oasis2.theme.weather, 'snow');
  assert.equal(change.game.dungeons.oasis2.title, '雪谷');
  assert.equal(resolveScene([{ op: 'theme', levels: 'all' }], scene)[0].levels, 'all');
});
