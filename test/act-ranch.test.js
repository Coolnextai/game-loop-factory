// The first game made from data only (plan SC.10): 山谷牧场, the base and two gameplays — creatures to catch by
// day (mods/catch.js), the pen held against waves by night (mods/waves.js), the night rung in by a bell
// (mods/raid.js) — and a game's data (src/act/levels/ranch.json, its skeleton src/act/design/ranch.json). No code
// was written for it; what it could not do were bindings to the sample, taken out the general way, and each is
// held here on this game and on the sample: the night's words and its start point's look are the game's; a
// skeleton hangs the modules its game uses and its middle loop is a run, not a night; a kind of foe drops by its
// kind's table in the camp too; a thing a bounty asks for is a property a class can match; the sample's own
// bosses are not offered to another game; the first level is called by its own name; waves can be changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { buildLevel } from '../src/act/level.js';
import { MODS } from '../src/act/mods/index.js';
import { checkDesign, modsUsed } from '../src/act/design.js';
import { askedOf, classOf, sourcesOf } from '../src/act/sources.js';
import { gameOf, check, describe, labelOf, apply, firstPrompt, hintsOf } from '../src/act/remake.js';
import { aiContext, configOf } from '../src/act/config.js';
import { titleCard } from '../src/act/ui.js';

await R.init();
const read = (p) => JSON.parse(fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const load = async (n) => read(`src/act/levels/${n}.json`);
const ranch = await gameOf('ranch', load);
const harbor = await gameOf('harbor', load);
const levelsOf = (d) => d.acts.flatMap((a) => a.levels).map((id) => ({ id, spec: read(`src/act/levels/${id}.json`) }));
const PIRATE = /海盗|码头|外港|夜袭|小船|撤离|监工|黑帆|海怪/;

test('ranch: builds by day and by night, with its two gameplays on (and nothing of the sample\'s)', () => {
  const on = (phase) => MODS.filter((m) => m.uses(buildLevel(ranch.camp, { phase }))).map((m) => m.id);
  assert.deepEqual(on('day'), ['people', 'things', 'raid', 'catch']);
  assert.deepEqual(on('night'), ['people', 'things', 'raid', 'waves', 'life']);
  assert.deepEqual(Object.keys(ranch.dungeons), [], 'one valley, no gates');
});

test('ranch: the solver plays it through: the creatures caught, the pen held, both bounties handed in', () => {
  const seen = {};
  assert.deepEqual(check(R, 'ranch', ranch, undefined, seen), []);
  const r = seen.solved;
  assert.ok(r.done && !r.stuck.length);
  for (const re of [/捉住 puff-\d/, /去敲守夜的钟，到夜里/, /守住羊圈（3 波）/, /把悬赏「肥团子」交给/, /把悬赏「守住羊圈」交给/]) assert.ok(r.steps.some((s) => re.test(s)), String(re));
});

test('ranch: its skeleton passes the fit check, hanging only the modules it uses, its middle loop a run', () => {
  const d = read('src/act/design/ranch.json');
  const levels = levelsOf(d);
  const used = modsUsed(levels, MODS);
  assert.deepEqual(used.map((m) => m.id).sort(), ['catch', 'life', 'people', 'raid', 'things', 'waves']);
  const r = checkDesign(d, { mods: MODS, levels, used });
  assert.deepEqual(r.bad, []);
  assert.deepEqual(r.issues, [], 'every part passes the four checks');
  assert.deepEqual(r.flows, []); assert.deepEqual(r.foes, []);
  assert.deepEqual(d.loops.map((l) => l.id), ['moment', 'run', 'long']);
  // it hangs no hook, no cards: not a fault, it does not use them; with every module counted, each it does not name
  // hangs by its own declaration (SC.14), and says what this game lacks for it
  const hook = checkDesign(d, { mods: MODS, levels }).parts.find((p) => p.id === 'hook');
  assert.ok(hook.auto && hook.loop === 'moment' && /本事/.test(hook.lacks.join()), JSON.stringify(hook));
  // a module it uses and its skeleton does not name is not lost: it hangs by its declaration, its checks wait for the user
  const less = { ...d, parts: d.parts.filter((p) => p.id !== 'catch') };
  const r2 = checkDesign(less, { mods: MODS, levels, used });
  // (the skeleton still names it elsewhere, in a resource, an interlock, a script line: those are data errors, still caught)
  assert.ok(r2.bad.some((b) => /资源 goods：from 里的 catch 不是部件/.test(b)));
  assert.deepEqual(r2.parts.find((p) => p.id === 'catch').resources, ['goods'], 'it moves the goods, read from its declaration');
  assert.ok(r2.issues.find((x) => x.id === 'catch').gaps.includes('fresh'));
  // the sample's skeleton still passes with the loop renamed
  const h = read('src/act/design/harbor.json');
  assert.deepEqual(checkDesign(h, { mods: MODS, levels: levelsOf(h), used: modsUsed(levelsOf(h), MODS) }).bad, []);
});

test('ranch: where things come from: the wolves drop by their kind\'s table in the camp, a caught creature is what a bounty asks for', () => {
  const day = buildLevel(ranch.camp, { phase: 'day' });
  assert.equal(day.foes.find((f) => f.id === 'wolf-day-1').loot, 'wolf', 'foeLoot works in the camp, not only behind a gate');
  const levels = [{ id: 'ranch', spec: ranch.camp }];
  const src = sourcesOf(levels);
  assert.ok(src.pelt.some((s) => s.way === 'drop' && s.random), 'pelts drop from wolves, by luck');
  assert.ok(src.puff.every((s) => s.way === 'drop' && !s.random), 'a creature is caught, not by luck');
  assert.ok(askedOf(levels).has('puff') && !askedOf(levels).has('pelt'));
  const d = read('src/act/design/ranch.json');
  assert.equal(classOf(d.items, ranch.camp.items.find((i) => i.id === 'puff'), { asked: true }).id, 'catch');
  assert.equal(classOf(d.items, ranch.camp.items.find((i) => i.id === 'pelt'), { asked: false }).id, 'goods');
});

test('ranch: the night is the game\'s own: rung in at the bell, its words on the button, the screen and the title card', () => {
  const sc = makeScene(R, ranch.camp, { combat: true });
  const raid = sc.mods.find((m) => m.id === 'raid');
  assert.equal(raid.shapes()[0].type, 'bell');
  assert.ok(sc.ch.feet[1] > 1.5, 'it starts on the ground, not in it (spawnGround)');
  const go = (_, ch) => { const dx = -ch.feet[0]; const dz = -35.5 - ch.feet[2]; const d = Math.hypot(dx, dz); return d < 0.3 ? {} : { move: [dx / d, dz / d], walk: d < 1 }; };
  for (let t = 0; t < 8 && Math.hypot(sc.ch.feet[0], sc.ch.feet[2] + 35.5) > 0.35 && raid.reach() === Infinity; t += 1 / 60) run(sc, 1 / 60, go);
  assert.equal(raid.act(), '敲钟');
  run(sc, 1 / 60, () => ({ talk: true }));
  assert.match(raid.next().say, /狼群闻着羊味下山/);
  const night = makeScene(R, ranch.camp, { combat: true, meta: { ...sc.world.meta(), stats: { ...sc.world.meta().stats, raid: 1 } } });
  const nr = night.mods.find((m) => m.id === 'raid');
  assert.equal(nr.act(), '收工');
  assert.match(nr.text(), /^守夜：离天亮 \d:\d\d$/, 'nobody on watch at the pen: no sneaking read out');
  assert.equal(titleCard({ why: 'night', cycle: 0, nightName: night.level.night.hud }).title, '第 1 夜 · 守夜');
  // the sample keeps its own words, now in its data
  const h = makeScene(R, harbor.camp, { combat: true });
  assert.equal(h.mods.find((m) => m.id === 'raid').act(), '夜袭');
});

test('ranch: what the model is told is this game: no pirate in it, its first level by its own name, its waves wave by wave', () => {
  assert.equal(labelOf('ranch', ranch, 'ranch'), '青禾山谷');
  assert.equal(labelOf('harbor', harbor, 'harbor'), '外港岛', 'the sample by its own title still');
  const said = firstPrompt('ranch', ranch, '夜里多来一波狼');
  assert.doesNotMatch(said, PIRATE);
  const w = describe('ranch', ranch).levels[0];
  assert.deepEqual(w.waves.waves, [['wolf', 'wolf'], ['wolf', 'wolf', 'rustler'], ['alpha', 'wolf', 'rustler']]);
  assert.equal(w.foes['night:wolf'], undefined, 'the wave foes are told as waves, not as standing there');
  assert.ok('foreman' in describe('harbor', harbor).foeKinds, 'the sample sees its own bosses');
  assert.ok(!('foreman' in describe('ranch', ranch).foeKinds));
  const raid = configOf('ranch', ranch).find((c) => c.id === 'raid');
  assert.equal(raid.entries[0].values.hud, '守夜');
  assert.match(aiContext('ranch', ranch), /这一夜叫/);
  // the sentences to try are made from the game: its own foe, no gameplay it has already
  assert.deepEqual(hintsOf(ranch.camp), ['野狼再凶一点', '守的时候多来一波', '改成下雪天']);
  assert.deepEqual(hintsOf(harbor.camp, Object.values(harbor.dungeons)), ['游击再凶一点', '夜里改成守城', '加个捉精灵']);
});

test('ranch: a sentence can change its waves: one more wave and a harder last, the bounty still waits on the same flag', () => {
  // what the model answered to "夜里狼群再凶一些，多来一波，最后那波的头狼更大更硬；守住了多给点钱" (12-15, a real run)
  const changes = [
    { op: 'set', of: 'foe', id: 'alpha', k: 'hp', v: 24 },
    { op: 'waves', level: 'ranch', place: '羊圈', phase: 'night', waves: [['wolf', 'wolf'], ['wolf', 'wolf', 'rustler'], ['alpha', 'wolf', 'rustler'], ['alpha', 'wolf', 'wolf', 'rustler']], gold: 80 },
  ];
  const a = apply('ranch', ranch, changes);
  assert.equal(a.why, undefined, a.why);
  const spec = a.game.camp;
  assert.equal(spec.waves.flag, 'held:ranch'); assert.equal(spec.waves.gold, 80); assert.equal(spec.waves.r, 14, 'its own numbers kept');
  assert.equal(Math.max(...spec.pieces.filter((p) => p.wave).map((p) => p.wave)), 4);
  assert.equal(spec.pieces.filter((p) => p.wave).length, 12, 'the old waves gone, the new ones there');
  assert.deepEqual(check(R, 'ranch', a.game, a.added), []);
  assert.equal(ranch.camp.pieces.filter((p) => p.wave).length, 8, 'the game it was made from is untouched');
});
