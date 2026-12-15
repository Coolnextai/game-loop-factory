// The design skeleton as data (docs/24 §2.1, plan SC.5): the sample level's skeleton is whole, every gameplay
// module and every line of the player's script hangs on it, and the check catches a new idea that hangs nowhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { answerOf, checkDesign, checkHang, designPage, modsUsed } from '../src/act/design.js';
import { verbsOf } from '../src/act/modifiers.js';
import { CARDS } from '../src/act/mods/cards.js';
import { MODS } from '../src/act/mods/index.js';

const harbor = () => JSON.parse(fs.readFileSync('src/act/design/harbor.json', 'utf8'));

test('design: the harbor skeleton is whole and every module and every line of the script hangs on it', () => {
  const d = harbor();
  const r = checkDesign(d, { mods: MODS });
  assert.deepEqual(r.bad, []);
  for (const a of d.acts) for (const l of a.levels) assert.ok(fs.existsSync(`src/act/levels/${l}.json`), `${a.name}: ${l} is a level`);
  for (const m of MODS) assert.ok(d.parts.some((p) => p.id === m.id), `${m.name} hangs on it`);
  assert.equal(d.script.length, 20, 'P1…P20 (docs/22 §3)');
});

test('design: a new idea that hangs nowhere fails the check, and says what to do', () => {
  const d = harbor();
  const r = checkDesign(d, { mods: [...MODS, { id: 'kite', name: '风筝' }] });
  assert.ok(r.bad.some((b) => /风筝.*没声明挂在骨架哪里.*hang/.test(b)), r.bad.join('\n'));
  d.script.push({ id: 'P21', what: '放风筝' });
  assert.ok(checkDesign(d, { mods: MODS }).bad.some((b) => /P21 没有部件负责/.test(b)));
});

test('design: references to nothing, a missing check and a failed check without a reason are caught', () => {
  const d = harbor();
  const hook = d.parts.find((p) => p.id === 'hook');
  hook.loop = 'week'; hook.growth = 'magic'; hook.resources = ['mana'];
  const raid = d.parts.find((p) => p.id === 'raid');
  raid.checks.answer = '好'; // marked by hand: not any more (SC.13)
  delete raid.checks.cost;
  const life = d.parts.find((p) => p.id === 'life');
  life.checks.fair = '缺'; delete life.note;
  const tide = d.parts.find((p) => p.id === 'tide');
  tide.checks.cost = '待定'; tide.note = '等太久'; // fails a check, but says no gap
  d.parts.find((p) => p.id === 'town').gaps = ['luck'];
  d.interlocks[0].links.push('nowhere');
  const bad = checkDesign(d, { mods: MODS }).bad.join('\n');
  for (const m of [/hook：循环 week 不存在/, /hook：变强的线 magic 不存在/, /hook：资源 mana 不存在/, /raid：有回应不手标/, /raid：有代价要写/, /life：有没过的关，要在 note 里说为什么/, /tide：有没过的关，要在 gaps 里写/, /town：缺口 luck 不认识/, /连到 nowhere/]) assert.match(bad, m);
});

test('design: each failed check is read as a gap in the base, and the checkup page is up to date', () => {
  const d = harbor();
  const r = checkDesign(d, { mods: MODS });
  assert.ok(r.issues.length > 0 && r.issues.every((x) => x.note && x.gaps.length), 'each failed check says why and which gap');
  assert.deepEqual(r.issues.find((x) => x.id === 'wanted').gaps, ['sample'], 'wanted only rising: the resource check (SC.12) catches it now, how the sample lowers it is the sample\'s own');
  const levels = d.acts.flatMap((a) => a.levels).map((id) => ({ id, spec: JSON.parse(fs.readFileSync(`src/act/levels/${id}.json`, 'utf8')) }));
  assert.equal(fs.readFileSync('docs/25-海盗岛骨架.md', 'utf8'), designPage(d, { mods: MODS, levels }), 'docs/25 is stale: node scripts/design.mjs --write');
});

test('design: every resource has a way in and a way out through parts (SC.12), and one that only comes in is found', () => {
  const d = harbor();
  const r = checkDesign(d, { mods: MODS });
  assert.deepEqual(r.flows.map((x) => x.id), ['wanted'], 'wanted only rises: the sample level as a probe');
  assert.match(r.flows[0].what, /只进不出/);
  // a new resource that only comes in, and one that comes from nothing
  d.resources.push({ id: 'fame', name: '名声', kind: 'flow', from: [{ by: 'bounties', what: '交悬赏' }], to: [], uses: [] });
  d.resources.push({ id: 'luck', name: '运气', kind: 'progress', from: [], to: [], uses: [] });
  d.parts.find((p) => p.id === 'bounties').resources.push('fame');
  const r2 = checkDesign(d, { mods: MODS });
  assert.deepEqual(r2.bad, []);
  assert.ok(r2.flows.some((x) => x.id === 'fame' && /只进不出/.test(x.what)));
  assert.ok(r2.flows.some((x) => x.id === 'luck' && /没有来处/.test(x.what)));
  assert.ok(r2.flows.some((x) => x.id === 'luck' && /打开什么/.test(x.what)));
  // a lowering part makes it a choice
  d.resources.find((x) => x.id === 'fame').to.push({ by: 'shop', what: '花名声换折扣' });
  d.parts.find((p) => p.id === 'shop').resources.push('fame');
  assert.ok(!checkDesign(d, { mods: MODS }).flows.some((x) => x.id === 'fame'));
});

test('design: the ways in and out name parts, and a part names only resources that go through it', () => {
  const d = harbor();
  d.resources.find((x) => x.id === 'gold').from.push({ by: 'kite', what: '风筝' });
  d.resources.find((x) => x.id === 'goods').to.push({ by: 'hook', what: '钩走' });
  d.parts.find((p) => p.id === 'storm').resources.push('gold');
  d.resources.find((x) => x.id === 'dawn').kind = 'time';
  const bad = checkDesign(d, { mods: MODS }).bad.join('\n');
  for (const m of [/gold：from 里的 kite 不是部件/, /goods：说经过 hook，可部件 hook 的资源里没有它/, /部件 storm 说接到资源 gold/, /dawn：种类要写/]) assert.match(bad, m);
});

test('design: the foes and the world answer resources, not features (SC.13)', () => {
  const d = harbor();
  const r = checkDesign(d, { mods: MODS });
  const fails = (id) => r.issues.find((x) => x.id === id)?.fails || [];
  for (const id of ['town', 'powers', 'shop', 'cards', 'bounties']) assert.ok(fails(id).includes('有回应缺'), `${id} is answered by nothing`);
  assert.deepEqual(answerOf(d, d.parts.find((p) => p.id === 'tide')).from, ['dawn'], 'waiting for the tide spends the night: dawn answers it');
  assert.deepEqual(r.foes.map((x) => x.id), ['town'], 'the foes do not grow along the town line');
  // a new module that gives a choice and moves nothing is caught; once it is loud (raises risk), risk answers it
  const kite = { id: 'kite', kind: 'mod', name: '风筝', where: '', loop: 'moment', choice: '放风筝引开守卫还是不放', cost: '要时间', answer: '', growth: null, resources: [], script: ['P1'], checks: { useful: '好', fair: '好', cost: '好' } };
  d.parts.push(kite);
  const mods = [...MODS, { id: 'kite', name: '风筝', hang: { loop: 'moment', choice: '放风筝引开守卫还是不放', cost: '要时间' } }];
  const r2 = checkDesign(d, { mods });
  assert.ok(r2.bad.some((b) => /kite：有没过的关/.test(b)), 'a module nobody answers has to say why');
  assert.ok(r2.issues.find((x) => x.id === 'kite').fails.includes('有回应缺'));
  kite.resources.push('risk');
  d.resources.find((x) => x.id === 'risk').from.push({ by: 'kite', what: '风筝的响声' });
  const r3 = checkDesign(d, { mods });
  assert.deepEqual(r3.bad, []);
  assert.ok(!r3.issues.some((x) => x.id === 'kite'));
  assert.match(answerOf(d, kite).text, /守卫/);
});

// SC.14: where a module hangs is declared in its code, and content says which verbs it makes stronger
const game = (g) => {
  const d = JSON.parse(fs.readFileSync(`src/act/design/${g}.json`, 'utf8'));
  const levels = d.acts.flatMap((a) => a.levels).map((id) => ({ id, spec: JSON.parse(fs.readFileSync(`src/act/levels/${id}.json`, 'utf8')) }));
  return { d, levels, used: modsUsed(levels, MODS) };
};

test('design: every gameplay module declares where it hangs, in the words every game shares (SC.14)', () => {
  for (const m of MODS) assert.deepEqual(checkHang(m), [], m.id);
  assert.match(checkHang({ id: 'x', name: '某样', hang: { loop: 'week', moves: ['mana'], choice: '选' } }).join('\n'), /hang.loop[\s\S]*mana 不认识[\s\S]*代价/);
});

test('design: a module added by one sentence, with no skeleton data, is hung by its declaration and says what it lacks (SC.14)', () => {
  const kite = { id: 'kite', name: '风筝', hang: { loop: 'moment', line: 'abilities', verbs: ['jump'], moves: ['time', 'wanted'], choice: '借风飞过去', cost: '要等风' }, uses: () => true };
  for (const g of ['ranch', 'harbor']) {
    const { d, levels, used } = game(g);
    const r = checkDesign(d, { mods: [...MODS, kite], levels, used: [...used, kite] });
    assert.deepEqual(r.bad, [], `${g}: not a data error`);
    const p = r.parts.find((x) => x.id === 'kite');
    assert.ok(p.auto && p.loop === 'moment', `${g}: hung on the seconds`);
    assert.ok(p.resources.includes(d.resources.find((x) => (x.sort || x.id) === 'time').id), `${g}: moves the game's time, whatever the game calls it`);
    const issue = r.issues.find((x) => x.id === 'kite');
    assert.ok(issue.gaps.includes('fresh') && /待定/.test(issue.fails.join()), `${g}: its first three checks wait for the user`);
    if (g === 'ranch') assert.deepEqual(p.lacks, ['它动通缉，这局的骨架里没有这种资源', '它在“本事”这条变强的线上，这局没有这条线']);
    else assert.deepEqual(p.lacks, [], 'the harbor has wanted and abilities');
  }
});

test('design: a card is read by what it changes, and one that makes stronger no verb of the game\'s seconds is caught (SC.14)', () => {
  assert.deepEqual(verbsOf(CARDS.find((c) => c.id === 'feather')), ['jump']);
  assert.deepEqual(verbsOf(CARDS.find((c) => c.id === 'heavy')), ['fight']);
  for (const g of ['ranch', 'harbor']) { const { d, levels, used } = game(g); assert.deepEqual(checkDesign(d, { mods: MODS, levels, used }).content, [], `${g}: every card offered hangs`); }
  const { d, levels, used } = game('harbor');
  const altar = levels[0].spec.pieces.find((p) => p.kind === 'altar');
  altar.pool.push('feather', 'double');
  const r = checkDesign(d, { mods: MODS, levels, used });
  assert.deepEqual(r.content.map((x) => x.id), ['feather', 'double']);
  assert.match(r.content[0].why, /让跳变强，可这局几秒里玩家做的是/);
  // a module whose seconds are about jumping hangs them: a new rule of the world, not a special case
  const kite = { id: 'kite', name: '风筝', hang: { loop: 'moment', verbs: ['jump'], choice: '借风跳过去', cost: '要等风' }, uses: () => true };
  assert.deepEqual(checkDesign(d, { mods: [...MODS, kite], levels, used: [...used, kite] }).content, []);
});
