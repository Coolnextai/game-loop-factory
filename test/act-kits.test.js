// The camp taken apart into kits and made again from its wish (SU.62): kits/catalog.js says what there is, kits/index.js
// puts it on whatever map the plan made. What is shown here: the rebuilt camp has what the hand-made one has and nothing
// written for it; every kit stands alone and comes off again; the same kits stand on other maps; what is missing is told.
// Nobody plays here: whether it is any good to play is the author's to say.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import R from '@dimforge/rapier3d-compat';
import { rebuild, plan } from '../scripts/rebuild.mjs';
import { workshop } from '../scripts/daybreak.mjs';
import { twilight } from '../scripts/twilight.mjs';
import { generationGrammar } from '../scripts/world-grammar.mjs';
import { firstGeneration } from '../src/act/first.js';
import { buildGraph } from '../src/act/graph-build.js';
import { changeKits } from '../src/act/graph-edit.js';
import { chooseKits, kitOffer } from '../src/act/gameplay-brief.js';
import { KITS, checkKits, kitsFor, wholeKits } from '../src/act/kits/catalog.js';
import { missingKits } from '../src/act/kits/index.js';
import { apply } from '../src/act/remake.js';
import { cleanMeta } from '../src/act/save.js';
import { makeScene, run } from '../src/act/sim.js';
import { startMeta } from '../src/act/world.js';
import { waterAt } from '../src/act/level.js';
import { checkWilds } from '../src/act/wilds.js';

await R.init();
const brief = (name) => JSON.parse(fs.readFileSync(new URL(`../docs/data/gameplay/${name}.json`, import.meta.url)));
const make = async (name, kits, words) => { const { wish, input } = brief(name); return (await rebuild({ wish, input: { ...input, kits, ...(words ? { words } : {}) } })); };
const inside = (spec, day, fn, meta = startMeta(spec)) => {
  Object.assign(meta.stats, { cycle: day, calendar: day });
  const s = makeScene(R, spec, { combat: true, meta });
  try { run(s, .3); return fn(s, Object.fromEntries(s.mods.map((m) => [m.id, m]))); } finally { s.cb.nav.dispose(); s.phys.world.free(); }
};
/** Every place there is to go to, and every way in: can it be walked to from where the hero starts, and is it dry. */
function unreached(s, spec) {
  const ground = (x, z) => s.level.groundAt(x, z), nav = s.cb.nav.for(s.ch.T), [hx, , hz] = spec.spawn, from = [hx, ground(hx, hz), hz];
  const goals = [...(spec.wilds?.sites || []).map((w) => [w.name, w.at]), ...(spec.line?.lanes || []).map((l) => [l.name, l.path[0]]),
    ...(spec.homes?.plots || []).map((p) => [p.id, [p.at[0] + Math.sin(p.yaw) * 2.2, p.at[1] + Math.cos(p.yaw) * 2.2]]),
    ...spec.pieces.filter((p) => p.kind === 'pickup' || p.pet).map((p) => [p.id, [p.at[0], p.at[2]]])];
  const bad = goals.filter(([, [x, z]]) => { const end = nav.path(from, [x, ground(x, z), z])?.points?.at(-1); return !end || Math.hypot(end[0] - x, end[2] - z) > 2.6; }).map(([n]) => n + ' 走不到');
  for (const p of spec.pieces) if (['foe', 'pickup', 'tree', 'rock'].includes(p.kind) && waterAt(s.level, [p.at[0], ground(p.at[0], p.at[2]), p.at[2]])) bad.push(p.id + ' 在水里');
  return { goals: goals.length, bad };
}
const words = (spec) => { const out = []; const walk = (v) => typeof v === 'string' ? out.push(v) : v && typeof v === 'object' && Object.values(v).forEach(walk); walk({ ...spec, worldPlan: null }); return out.join('\n'); };

const camp = await rebuild();
test('重建版只靠原来那句愿望和规划：重建脚本不碰任何营地脚本，部件里没有关卡名', () => {
  const seen = new Set(), walk = (file) => {
    if (seen.has(file)) return;
    seen.add(file);
    for (const [, to] of fs.readFileSync(file, 'utf8').matchAll(/(?:from|import)\s*\(?\s*'(\.[^']+)'/g)) { const next = path.resolve(path.dirname(file), to); if (fs.existsSync(next)) walk(next); }
  };
  walk(path.resolve('scripts/rebuild.mjs'));
  assert.ok(seen.size > 100);
  assert.deepEqual([...seen].filter((f) => /scripts\/(twilight|daybreak|outpost)/.test(f)), []);
  for (const f of fs.readdirSync('src/act/kits')) assert.doesNotMatch(fs.readFileSync('src/act/kits/' + f, 'utf8'), /twilight|daybreak|暮光/, f);
  assert.equal(plan().wish, brief('dusk').wish);
  assert.deepEqual(plan().input.tactics.hunts, brief('dusk').input.tactics.hunts);
  assert.deepEqual([camp.partial, camp.cannot, camp.camp.partial], [[], [], undefined]);
  assert.ok(camp.said.some((s) => /^装上了/.test(s)));
});

test('手做营地里能用的东西，重建版一样不少', () => {
  const made = twilight(workshop()), again = camp.camp;
  const has = (s) => ({
    items: s.items.map((i) => i.id).sort(), foes: Object.keys(s.foeKinds).length, builds: s.line.builds.map((b) => b.id).sort(),
    works: s.line.camp.builds.map((b) => b.id).sort(), people: s.homes.people.map((p) => p.id), plots: s.homes.plots.length,
    sets: s.quests.map((q) => q.id).sort(), pets: Object.values(s.pets.kinds).map((k) => k.skills.length), lanes: s.line.lanes.length,
    nights: s.waves.watch.chapters.map((c) => c.table.map((w) => [...w.from].sort())), clock: { ...s.waves.watch.clock, opening: null }, tiers: s.line.guard.upkeep.tiers?.length, chains: s.grow.chains,
    kinds: [...new Set(s.wilds.sites.map((w) => w.kind))].sort(), cargo: s.field.cargo.length, gold: s.start.gold,
  });
  assert.deepEqual(has(again), has(made));
  assert.ok(again.pieces.filter((p) => p.kind === 'tree').length >= 150);
  assert.deepEqual(checkWilds(again.wilds, again.pieces, again.line.lanes.map((l) => l.id)), []);
});

for (const day of [0, 1, 2]) test(`重建版第 ${day + 1} 天：每个去处、来路、房子、采集点和伙伴都走得到，树石不在水里`, () => inside(camp.camp, day, (s) => {
  const { goals, bad } = unreached(s, camp.camp);
  assert.ok(goals > 35);
  assert.deepEqual(bad, []);
}));

test('重建版存了再开还在：修好的房子、摆下的设施、住进来的人', () => {
  const meta = startMeta(camp.camp); meta.wallet.gold = 900; meta.bag.push({ item: 'amber', n: 20 });
  const kept = inside(camp.camp, 0, (s, { homes }) => {
    assert.match(homes.news, /^东边有几间旧屋/);
    const id = camp.camp.homes.plots[0].id;
    assert.ok(homes.mend(id)); run(s, 24);
    const [m] = homes.readout().people;
    assert.deepEqual([m.id, m.home, m.coming], ['smith', id, false]);
    return cleanMeta(JSON.parse(JSON.stringify(s.world.meta())), { items: s.world.items }).meta;
  }, meta);
  inside(camp.camp, 0, (s, { homes }) => assert.equal(homes.readout().people[0].home, camp.camp.homes.plots[0].id), kept);
});

for (const kit of KITS) test(`单独装上「${kit.name}」能开；装上再拿掉，地图回到原样；弄坏了说得出是哪一套`, async () => {
  const { camp: one, partial } = await make('dusk', [kit.id]);
  assert.deepEqual(partial, []);
  inside(one, 0, (s) => assert.deepEqual(unreached(s, one).bad, []));
  const { input } = brief('dusk'), bare = buildGraph(input).camp, work = structuredClone(bare);
  assert.match(changeKits(work, { op: 'kits', add: [kit.id] }), new RegExp(kit.name));
  assert.deepEqual(missingKits(work, work.worldPlan.request), []);
  const roomy = JSON.stringify(work.worldPlan.request.graph) !== JSON.stringify(bare.worldPlan.request.graph);
  changeKits(work, { op: 'kits', drop: wholeKits([kit.id]).map((k) => k.name) });
  if (!roomy) assert.deepEqual(JSON.parse(JSON.stringify(work)), JSON.parse(JSON.stringify(bare)));
  const broken = structuredClone(one);
  ({ gear: (s) => { s.items = s.items.filter((i) => i.fight?.weapon !== 'bow'); }, elements: (s) => { s.field.cargo = []; }, bonds: (s) => { delete s.pets.home; },
    defences: (s) => { s.line.builds = s.line.builds.filter((b) => !b.gate); }, army: (s) => { delete s.foeKinds.monarch; }, nights: (s) => { delete s.waves.watch.clock; },
    workshops: (s) => { s.line.camp.builds = []; }, village: (s) => { s.homes.plots = []; }, outdoors: (s) => { s.pieces = s.pieces.filter((p) => !p.site); } })[kit.id](broken);
  assert.ok(missingKits(broken, { kits: [kit.id] }).includes(kit.name));
});

test('同一批部件换到雪原守城：没有伙伴就没有驯兽师、驯兽套和提到伙伴的话，叫法换得干净', async () => {
  const names = [['琥珀晶', '冰晶'], ['星莓', '霜果'], ['铁棘王', '霜牙王'], ['岩甲兽', '冰甲兽'], ['林卫', '雪卫']];
  const { camp: snow, partial } = await make('snow-probe', ['旧屋', '野外'], names);
  assert.deepEqual(partial, []);
  assert.equal(snow.pets, undefined);
  assert.deepEqual(snow.homes.people.map((p) => p.id), ['smith', 'herbal', 'hawker']);
  const said = words(snow);
  for (const w of ['伙伴', '宠物', '驯兽', '暮光', ...names.map((n) => n[0])]) assert.ok(!said.includes(w), w);
  for (const [, w] of names) assert.ok(said.includes(w), w);
  for (const day of [0, 2]) inside(snow, day, (s) => assert.deepEqual(unreached(s, snow).bad, []));
});

test('换到群岛捉宠：不守城也能有装备、元素和养成，海里不长树', async () => {
  const { camp: isles, partial } = await make('mist', ['养成', '元素'], [['琥珀晶', '海珠']]);
  assert.deepEqual(partial, []);
  assert.equal(isles.line, undefined);
  assert.ok(isles.items.some((i) => i.name === '海珠'));
  inside(isles, 0, (s, mod) => { assert.deepEqual(unreached(s, isles).bad, []); assert.ok(mod.field && mod.pets); });
});

test('给模型的单子从部件清单里长出来：只列这份规划装得上的，挑错和起重名都打回', () => {
  const { input } = brief('dusk'), offer = kitOffer(input);
  assert.deepEqual(offer.可选.map((k) => k[0]), KITS.map((k) => k.name));
  assert.deepEqual(kitsFor(brief('mist').input).map((k) => k.name), ['行囊', '元素', '养成']);
  assert.deepEqual(kitsFor(brief('ember-plus').input).map((k) => k.name), ['行囊', '元素'], '一直是白天的守城还装不上整套布防');
  assert.throws(() => chooseKits(input, offer, { kits: ['种田'] }), /只能从/);
  assert.throws(() => chooseKits(input, offer, { kits: ['行囊'], words: [['琥珀晶', '月石'], ['星莓', '月石']] }), /重复/);
  assert.throws(() => chooseKits(input, offer, { kits: ['行囊'], words: [['营火', '月石']] }), /只能换/);
  assert.deepEqual(chooseKits(input, offer, { kits: [], words: [['琥珀晶', '月石']] }), input);
  assert.match(checkKits({ kits: ['旧屋'], plays: ['pets'] }).join(), /需要玩法 td/);
  assert.match(checkKits({ kits: ['昼夜'], plays: ['td'], graph: { cycle: 'day' } }).join(), /cycle 要写 watch/);
  assert.match(generationGrammar({ step: 'kits', offer }), /野外/);
});

test('一句话造游戏多问一步装什么；老的记录不受影响', async () => {
  const log = brief('dusk.trace'), steps = [];
  let n = 0;
  const r = await firstGeneration(R, log.wish, { directed: true, graphOnly: true, kits: true, answer: async (messages, phase) => {
    steps.push(phase.step);
    if (phase.step !== 'kits') return JSON.parse(log.attempts[n++].raw);
    assert.match(messages.at(-1).content, /赌货郎/);
    return { kits: ['旧屋', '野外'], words: [['琥珀晶', '霞晶']] };
  } });
  assert.ifError(r.why);
  assert.equal(steps.at(-1), 'kits');
  assert.deepEqual(r.design.kits, ['旧屋', '野外']);
  assert.ok(r.game.camp.homes && r.game.camp.wilds && r.game.camp.items.some((i) => i.name === '霞晶'));
});

test('聊天里一句话装上或拿掉；手改过的作品不会被盖掉', () => {
  const game = { camp: { ...buildGraph(brief('dusk').input).camp, name: 'camp' }, dungeons: {} };
  const r = apply('camp', game, [{ op: 'kits', add: ['军队'] }]);
  assert.ifError(r.why);
  const now = r.game.camp;
  assert.ok(now.foeKinds.monarch);
  now.line.builds[0].cost = 99;
  assert.throws(() => changeKits(now, { op: 'kits', drop: ['军队'] }), /手动改过/);
  assert.equal(now.line.builds[0].cost, 99);
});
