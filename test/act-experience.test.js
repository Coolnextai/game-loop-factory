import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { audit } from '../scripts/play-audit.mjs';
import { COMPONENTS, aiContext } from '../src/act/config.js';
import { PARTS } from '../src/act/parts.js';
import { FIRST_EXAMPLE, FIRST_LEVEL } from '../src/act/first-example.js';
import { firstMap } from '../src/act/first-layout.js';
import { firstInstructions } from '../src/act/first.js';
import { readPlan } from '../scripts/plan.mjs';
import { PLAYS, checkPlay, playWords } from '../src/act/plays.js';
import { observations } from '../src/act/experience.js';
import { MODS } from '../src/act/mods/index.js';
import { MODES } from '../src/act/modes.js';

test('each selected experience has a scene, responses, a possible omission and a follow-up', () => {
  const dir = new URL('../docs/data/breakdowns/', import.meta.url);
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
  const ids = new Set();
  const plan = readPlan();
  const prompt = firstInstructions();
  for (const p of Object.values(PLAYS)) {
    assert.deepEqual(checkPlay(p, { modes: MODES.map((m) => m.id), mods: MODS.map((m) => m.id) }), []);
    const name = p.breakdown + '.json';
    assert.ok(files.includes(name), name);
    const { inspect, acceptance } = JSON.parse(fs.readFileSync(new URL(name, dir)));
    assert.ok([...plan.qualification.solo, ...plan.qualification.gameplay].includes(acceptance?.item), name);
    const scene = plan.items.find((it) => it.id === acceptance.item).acceptance[acceptance.scenario];
    assert.ok(scene, name);
    assert.deepEqual(new Set(inspect.flatMap((row) => row.checks)), new Set(p.experiences.map((m) => m.id)), name);
    for (const e of p.experiences) {
      assert.ok(!ids.has(e.id), e.id);
      ids.add(e.id);
      for (const id of e.parts) assert.ok(PARTS.some((p) => p.id === id), id);
      for (const key of e.first) assert.ok(Object.hasOwn(FIRST_EXAMPLE, key), key);
      for (const key of e.edit) {
        assert.ok(COMPONENTS.some((c) => c.id === key), key);
        assert.ok(PARTS.some((p) => e.parts.includes(p.id) && p.components.includes(key)), key);
      }
      assert.ok(Object.hasOwn(observations, e.id) && typeof observations[e.id] === 'function', e.id);
      assert.ok(playWords(p).includes(e.design), e.id);
      assert.ok(prompt.includes(e.design), '首版未声明 ' + e.id);
      if (e.when !== 'combined') assert.ok(scene.checks.includes(e.id), '单玩漏验 ' + e.id);
      else assert.ok(plan.qualification.fusion.some((id) => Object.values(plan.items.find((it) => it.id === id).acceptance)
        .some((r) => r.checks.includes(e.id))), '组合漏验 ' + e.id);
    }
  }
  for (const file of files) {
    const { refs, picks, inspect } = JSON.parse(fs.readFileSync(new URL(file, dir)));
    const selected = picks.filter((p) => ['用户挑中', '用户已选'].includes(p.status)).map((p) => p.id);
    if (!selected.length) continue;
    assert.ok(refs.length >= 3, file);
    const requireText = (obj, names) => {
      for (const name of names) assert.ok(typeof obj?.[name] === 'string' && obj[name].trim(), file + ' ' + name);
    };
    for (const r of refs) {
      requireText(r.moment, ['before', 'world', 'choice', 'actors', 'after']);
      assert.ok(r.sources.some((s) => s.title && new URL(s.url).protocol === 'https:'), r.id);
      for (const field of ['grows', 'money', 'feeds', 'outward', 'choices']) assert.ok(r[field], r.id + ' ' + field);
    }
    for (const row of inspect) {
      requireText(row, ['before', 'choice', 'response', 'failure', 'next', 'omit']);
      assert.ok(row.picks.length && row.picks.every((id) => selected.includes(id)), file);
    }
    assert.deepEqual(new Set(inspect.flatMap((row) => row.picks)), new Set(selected), file);
  }
});

test('the published windmill, both real edits and the authored controls expose the player journey', async () => {
  await R.init();
  const { inventory, first, versions, changed, early, missed, fusion, solo } = await audit();
  assert.equal(inventory.parts.length, PARTS.length);
  assert.equal(inventory.fields.length, COMPONENTS.reduce((n, c) => n + c.fields.length, 0));
  assert.equal(inventory.parts.find((p) => p.id === 'pets').wild, 3);
  const field = (key) => inventory.fields.find((f) => f.field === key);
  assert.ok(field('foe.behave').editable.includes('kind2'));
  assert.ok(field('pets.sight').editable.length);
  const chat = aiContext(FIRST_LEVEL, { camp: firstMap(FIRST_EXAMPLE), dungeons: {} });
  for (const key of ['behave', 'sight', 'speed']) assert.ok(chat.includes(key), key);
  assert.equal(first.speed.value, 6); assert.equal(first.damage.value, 5); assert.equal(first.gap.value, 12);
  assert.equal(first.behave.value, 'wanderer'); assert.equal(first.sight.value, 7); assert.deepEqual(first.terrain.value, [74, 78]);

  // These measurements describe this work alone. They are not rules for new wishes.
  assert.equal(versions.length, 3);
  for (const { opening: o, recruit: p } of versions) {
    assert.deepEqual(o.terrain, [52, 48]);
    assert.equal(o.seen.length, 1); assert.equal(o.wild.filter((x) => x.marked).length, 3);
    assert.ok(o.wild.every((x) => x.travelled < 0.1));
    assert.ok(o.wild[0].metres < o.reach && o.wild[0].asleep);
    assert.ok(p.first.includes('霜菇') && p.details.title.includes('冷雾'));
    assert.equal(p.atSpawn, 1); assert.ok(p.focus && p.hit && p.dazedAt && p.joined);
    assert.ok(p.seconds < 5 && p.roster.length === 2);
  }
  assert.ok(changed.wild[1].travelled > 1, 'changing the behaviour through chat really moves the animal');
  assert.equal(early.type, 'loose'); assert.ok(missed.recovered && !missed.joined);
  const [alone, stationed, recalled, both, towers] = fusion;
  assert.ok(alone.lost && !alone.saved);
  assert.ok(stationed.firstHit < recalled.firstHit && stationed.guardAt20 > alone.guardAt20);
  assert.ok(both.held && both.saved);
  assert.ok(towers.held && towers.saved && towers.spent < both.spent);
  assert.equal(towers.guardAt20, both.guardAt20); assert.equal(towers.guard, both.guard);
  assert.deepEqual(solo.map((x) => x.plays), [['pets'], ['td']]);
});
