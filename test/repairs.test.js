// Repairs instead of rejections (docs/13 section 2, the third rung): what the
// repairs put right so that an answer does not go back to the model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCode, MAX_LINES } from '../src/families/adventure3d/normalize.js';
import { checkLogic } from '../src/families/adventure3d/checks.js';
import { classify } from '../src/bench/classify.js';

test('a rules module a little over the line limit loses blank and comment lines, not a try', () => {
  const body = Array.from({ length: MAX_LINES - 40 }, (_, i) => `const v${i} = ${i};`);
  const padded = [];
  body.forEach((l, i) => { padded.push(l); if (i % 50 === 0) padded.push('', '// a note'); });
  const src = `export const meta = {};\n${padded.join('\n')}\n// @ts-check stays\n`;
  assert.ok(src.split('\n').length > MAX_LINES);
  const n = normalizeCode({ logic_js: src, params: {}, params_schema: { params: {} } });
  const lines = n.value.logic_js.split('\n');
  assert.ok(lines.length <= MAX_LINES, String(lines.length));
  assert.ok(n.fixes.some((f) => /dropped blank and comment lines/.test(f)));
  assert.ok(lines.includes('// @ts-check stays'));
  assert.deepEqual(checkLogic(n.value.logic_js).filter((p) => /lines; keep it under/.test(p)), []);
  // under the limit nothing is touched
  const small = 'export const meta = {};\n\n// note\nconst a = 1;\n';
  assert.equal(normalizeCode({ logic_js: small }).value.logic_js, small);
});

test('the bench knows the world-size and line-limit problems', () => {
  assert.equal(classify('world', '500 objects; scatter at least 1000 (plants, rocks)'), 'layout');
  assert.equal(classify('world', 'only 10 ha of land above the water; an open world needs most of its area to be land'), 'layout');
  assert.equal(classify('code', 'logic.js has 2518 lines; keep it under 2500'), 'contract');
  assert.equal(classify('change', 'the change did not take: movement.climb is 6.5; it must be > 6.5'), 'change');
});

test('the bench knows edits that do not apply and modules that do not parse', () => {
  assert.equal(classify('code', 'patch: edit 2 ("if (x) continue;"): the text to find is not in the module: copy whole lines exactly from it'), 'edits');
  assert.equal(classify('code', "logic.js does not parse: Identifier 'bell' has already been declared at line 613"), 'contract');
});

test('an inhabitant in a biome the world does not have keeps the biomes it has', async () => {
  const { normalizeDesign } = await import('../src/families/openworld/normalize.js');
  const { checkDesign } = await import('../src/families/openworld/checks.js');
  const ow = await import('../src/families/openworld/index.js');
  const d = structuredClone((await ow.exampleAnswer()).design);
  const a = d.inhabitants[0];
  a.biomes = [...a.biomes, 'drowned'];
  const n = normalizeDesign(d);
  assert.ok(n.fixes.some((f) => f.startsWith(`inhabitant ${a.id}: drowned is not a biome of this world: dropped`)), n.fixes.join('\n'));
  assert.ok(!n.value.inhabitants[0].biomes.includes('drowned'));
  assert.deepEqual(checkDesign(n.value).filter((p) => /unknown biomes/.test(p)), []);
});

test('a self-test\'s tiny world narrower than 16 cells is widened, not refused; the game\'s own world is still checked', async () => {
  const { loadWorld, specProblems } = await import('../src/families/adventure3d/engine/world.js');
  const spec = { size: [24, 8], cell: 2, spawn: [4, 4], base: { height: 1, material: 'stone' }, ops: [] };
  const w = loadWorld(spec);
  assert.ok(w);
  assert.match(specProblems(spec).join(' '), /size must be two integers/);
});

test('the resources check names the entry and the field that is not a number', async () => {
  const { observeProblems } = await import('../src/families/openworld/worker.js');
  const p = observeProblems({ resources: [{ id: 'water', name: '水', value: 3, max: 5 }, { id: 'fuel', name: '炉髓', value: 2 }] });
  assert.ok(p.some((x) => /resource fuel: max is undefined/.test(x)), p.join(' | '));
});

test('the plain-JSON check says where: what a copy changes, and where two states part', async () => {
  const { nonPlain, firstDiff } = await import('../src/families/adventure3d/plainstate.js');
  const pos = [1, 2, 3];
  const s = { hero: { pos, home: pos, hp: NaN }, list: [1, undefined], when: new Map() };
  const lines = nonPlain(s, 6);
  assert.ok(lines.some((l) => /state\.hero\.home is the same array as state\.hero\.pos/.test(l)), lines.join(' | '));
  assert.ok(lines.some((l) => /state\.hero\.hp is NaN/.test(l)));
  assert.ok(lines.some((l) => /state\.list\[1\] is undefined/.test(l)));
  assert.ok(lines.some((l) => /state\.when is a Map/.test(l)));
  assert.equal(firstDiff({ a: { b: [1, 2] }, c: 1 }, { a: { b: [1, 3] }, c: 1 }), 'state.a.b[1]: 2 vs 3');
  assert.equal(firstDiff({ a: 1 }, { a: 1 }), null);
});

test('a ridge written with points builds like one with from/to; an op that does not build says which and what it takes', async () => {
  const { loadWorld } = await import('../src/families/adventure3d/engine/world.js');
  const base = { size: [32, 32], cell: 2, spawn: [4, 4], base: { height: 1, material: 'g' } };
  const a = loadWorld({ ...base, ops: [{ op: 'ridge', from: [10, 10], to: [50, 10], width: 4, height: 6 }] });
  const b = loadWorld({ ...base, ops: [{ op: 'ridge', points: [[10, 10], [50, 10]], width: 4, height: 6 }] });
  assert.deepEqual(Array.from(b.heights), Array.from(a.heights));
  assert.ok(Math.max(...b.heights) >= 6);
  assert.throws(() => loadWorld({ ...base, ops: [{ op: 'hill', radius: 5, height: 3 }] }), /ops\[0\] \(hill\) does not build: .*hill takes \{ center: \[x, z\]/);
});

test('a crash in the rules is reported with the line of logic.js it came from', async () => {
  const { crashText } = await import('../src/families/adventure3d/crash.js');
  const { tempDir } = await import('./tmp.js');
  const { writeFile } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const dir = await tempDir();
  await writeFile(join(dir, 'logic.js'), 'export function step(s) {\n  return castAt(s);\n}\nfunction castAt(s) {\n  const foe = s.foes[0].pos[0];\n  return foe;\n}\n');
  const logic = await import(pathToFileURL(join(dir, 'logic.js')).href);
  let text = '';
  try { logic.step({}); } catch (e) { text = crashText(e); }
  assert.match(text, /^TypeError: Cannot read properties of undefined \(reading '0'\) at logic\.js line 5 \(in castAt\): const foe = s\.foes\[0\]\.pos\[0\];$/);
  // the engine's own form, for a self-test that catches: line and function, no file read
  const E = await import('../src/families/adventure3d/engine/index.js');
  try { logic.step({}); } catch (e) { assert.equal(E.errorWhere(e), "TypeError: Cannot read properties of undefined (reading '0') at logic.js line 5 in castAt"); }
  // an error from elsewhere keeps its first frames
  assert.match(crashText(new RangeError('x')), /^RangeError: x \(at /);
});

test('an engine helper the rules call without E. is bound from E; one the rules declare is left alone', async () => {
  const { bindBareEngine } = await import('../src/families/adventure3d/normalize.js');
  const src = "import * as E from './engine/index.js';\nconst clamp = (v, a, b) => Math.min(b, Math.max(a, v));\nexport function step(s) {\n  if (isGone(s.gone, 'gate')) return clamp(s.x, 0, 1);\n  return E.topAt(s.world, 0, 0) + s.obj.topAt(1);\n}\n";
  const fixes = [];
  const out = bindBareEngine(src, fixes);
  assert.equal(out.split('\n')[1], 'const { isGone } = E;');
  assert.match(fixes[0], /isGone/);
  // the result runs: isGone is the engine's
  const E = await import('../src/families/adventure3d/engine/index.js');
  const step = new Function('E', `${out.replace(/^import .*$/m, '').replace('export function', 'return function')}`)(E);
  assert.equal(step({ gone: ['gate'], x: 5 }), 1);
  assert.equal(bindBareEngine("import * as E from './engine/index.js';\nfunction isGone(g, id) { return g.includes(id); }\nisGone([], 'a');\n"), "import * as E from './engine/index.js';\nfunction isGone(g, id) { return g.includes(id); }\nisGone([], 'a');\n");
  const { value } = normalizeCode({ logic_js: src, params_schema: {}, params: {} });
  assert.match(value.logic_js, /^const \{ isGone \} = E;$/m);
});
