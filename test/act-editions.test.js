import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import R from '@dimforge/rapier3d-compat';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FIRST_LEVEL, FIRST_STARTERS } from '../src/act/first-example.js';
import { firstGeneration } from '../src/act/first.js';
import { apply, checkDraft } from '../src/act/remake.js';
import { workFile, parseWork } from '../platform/src/works.js';
import { directionOf } from '../src/act/direction.js';
import { STYLES, appearance } from '../src/act/presentation.js';
import { partsOf } from '../src/act/artkit.js';
import { rehearsals } from '../scripts/scene-study.mjs';
import { digest } from '../scripts/review-receipt.mjs';
import { sceneGaps, editionGaps } from '../scripts/scene-review.mjs';

const bytes = file => readFile(new URL('../' + file, import.meta.url));
const asset = name => bytes('src/act/assets/' + name);
const proof = name => bytes('docs/data/editions/' + name);
const editions = ['coast','lunar'];

test('authored editions, pinned pet, simpler UI, muted cues and flowers survive independent edits and export', async () => {
  await R.init();
  for (const chosen of editions) {
    const { data, text } = FIRST_STARTERS[0];
    const parts = { worldStyle: chosen, petLook: chosen, flowers: 'mixed', journal: 'list', feedback: 'off', facing: 'movement' };
    const generated = await firstGeneration(R, text, { answer: () => structuredClone({ ...data, parts }) });
    assert.ifError(generated.why);
    let { game } = generated;
    assert.equal(directionOf(game.camp).style, chosen);
    for (const v of ['valley','plain', ...editions]) {
      const result = apply(FIRST_LEVEL, game, [{ op: 'part', id: 'worldStyle', v }]);
      assert.ifError(result.why);
      assert.deepEqual(checkDraft(R, FIRST_LEVEL, result.game), []);
      const file = workFile({ base: FIRST_LEVEL, name: data.title }, result.game, '整套画风');
      assert.ifError(file.why);
      game = parseWork(file.body).game;
      const expected = structuredClone(generated.game.camp);
      expected.parts.worldStyle = v;
      assert.deepEqual(game.camp, expected);
      const current = directionOf(game.camp);
      assert.deepEqual(current, { style: v, cues: false, combat: false, companion: chosen, camera: false, gallery: false });
      assert.equal(appearance(v, current.companion).companion, v === 'plain' ? null : STYLES[chosen]);
    }
    const free = apply(FIRST_LEVEL, game, [{ op: 'part', id: 'petLook', v: 'follow' }]);
    assert.equal(directionOf(free.game.camp).companion, null);
    assert.ok(apply(FIRST_LEVEL, game, [{ op: 'part', id: 'worldStyle', v: 'https://example.org' }]).why);
  }
});

test('licensed inputs produce small local kits with full attachment points and separate effect clips', async () => {
  const receipt = JSON.parse(await asset('editions.json'));
  assert.equal(receipt.license, 'CC0-1.0');
  for (const source of [receipt.nature, receipt.audio]) {
    assert.match(source.sha256, /^[0-9a-f]{64}$/);
    assert.match(source.url, /^https:\/\//);
  }
  for (const id of editions) {
    assert.equal(STYLES[id].pack, 'assets/' + id + '.glb');
    const sizes = [];
    for (const ext of ['glb','bin']) {
      const file = id + '.' + ext, record = receipt.files[file], data = await asset(file);
      assert.equal(data.length, record.bytes);
      assert.equal(createHash('sha256').update(data).digest('hex'), record.sha256);
      sizes.push(data.length);
      if (ext === 'bin') {
        assert.ok(data.length > 0 && data.length % 2 === 0 && data.length <= 48000);
        assert.ok(record.inputs.sound);
        continue;
      }
      const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString());
      assert.ok([...gltf.buffers, ...(gltf.images || [])].every(item => !item.uri));
      const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer, '');
      const kit = partsOf(scene);
      for (const part of ['Head','spine_03','hand_r','panel','pinwheel','lid','pad','bastion','brazier', ...Object.keys(record.inputs)]) {
        assert.ok(kit[part]?.matrixWorld.elements.every(Number.isFinite), id + ' ' + part);
      }
    }
    assert.ok(sizes[0] + sizes[1] < 450_000);
  }
});

test('three looks share all three works and two quality tiers with full frame samples and attributable action traces', async () => {
  const samples = JSON.parse(await proof('samples.json')), receipt = JSON.parse(await asset('editions.json'));
  const { runtime, runs, starts } = samples;
  const traces = JSON.parse(await proof('checks.json'));
  const fallback = JSON.parse(await proof('failure.json'));
  assert.deepEqual(editionGaps(samples, traces, fallback), []);
  assert.ok(editionGaps({ ...samples, runs: runs.slice(1) }, traces, fallback).length);
  assert.ok(editionGaps(samples, { ...traces, checks: traces.checks.slice(1) }, fallback).length);
  assert.ok(editionGaps(samples, traces, { ...fallback, runtime: 'stale' }).length);
  assert.equal(traces.runtime, runtime);
  assert.equal(fallback.runtime, runtime);
  assert.deepEqual(fallback.failed, ['lunar.bin','lunar.glb']);
  assert.ok(fallback.loaded.includes('coast.bin') && fallback.loaded.includes('coast.glb'));
  assert.ok(Math.hypot(...fallback.from.map((v,i) => v - fallback.to[i])) > 1);
  assert.deepEqual(fallback.errors, []);
  assert.equal(runs.length, 18);
  assert.equal(traces.checks.length, 6);
  assert.equal(starts.length, 6);
  const median = a => [...a].sort((a,b) => a - b)[Math.floor((a.length - 1)/2)];
  for (const [scene, work] of Object.entries(await rehearsals())) {
    for (const low of [false,true]) {
      assert.ok(starts.find(r => r.level === scene && r.low === low)?.playableMs > 0);
      const rows = runs.filter(r => r.level === scene && r.low === low);
      const base = rows.find(r => r.id === 'valley');
      for (const id of ['valley', ...editions]) {
        const row = rows.find(r => r.id === id);
        // The run is an archive. A kit whose tree was redrawn since (place-trees.mjs) says which size that run loaded.
        assert.equal(row.kit, receipt.files[id + '.glb']?.measured ?? (await bytes('src/act/' + STYLES[id].pack)).length);
        assert.equal(row.frames.length, 16);
        for (const [i, key] of ['medianMs','calls','triangles'].entries()) {
          assert.ok(row[key] > 0);
          assert.equal(median(row.frames.map(f => f[i])), row[key]);
        }
        assert.ok(row.calls <= base.calls + 10 && row.triangles <= base.triangles);
        assert.ok((await proof(scene + '-' + id + '.jpg')).length > 1000);
      }
    }
    const devices = [];
    for (const id of editions) {
      const run = traces.checks.find(r => r.scene === scene && r.edition === id);
      assert.deepEqual(sceneGaps({ scene, work: digest(work), runtime }, run), []);
      assert.ok((await proof(scene + '-' + id + '-action.jpg')).length > 1000);
      assert.equal(run.reduced, run.device === 'touch');
      assert.equal(run.muted, run.device === 'touch');
      devices.push(run.device);
      if (scene === 'companion') {
        const { changes } = run.observations.gallery;
        assert.equal(changes.at(-1).id, id);
        assert.notEqual(changes[0].image.sum, changes[1].image.sum);
      }
    }
    assert.deepEqual(devices.sort(), ['desktop','touch']);
  }
});
