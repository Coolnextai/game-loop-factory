// What the AI is told (plan SU.13; the user, 12-15: "配置大部分作用还是需要作为优质上下文给其他ai去获取信息并能够合理修改，
// 而对于人来说则是放开应该放开的"). Every component's declaration is written out for a model — what it is, each field's
// meaning, kind and range, the game's values and the base's where they differ — and is what the chat's model reads; the
// model changes any of it with the one change 'set', checked and played through like every sentence. People get only
// the fields a component opened to them (people: true).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { aiContext, configOf, COMPONENTS } from '../src/act/config.js';
import { gameOf, remake, firstPrompt, SYSTEM } from '../src/act/remake.js';
import { CLIPS } from '../src/act/anim/names.js';

await R.init();
const load = async (n) => JSON.parse(fs.readFileSync(new URL(`../src/act/levels/${n}.json`, import.meta.url), 'utf8'));
const harbor = await gameOf('harbor', load);

test('the AI reads every component the game uses: what it is, every field with its range and meaning, the values now', () => {
  const t = aiContext('harbor', harbor);
  for (const c of configOf('harbor', harbor)) {
    assert.ok(t.includes(`## ${c.id}：${c.name}`), c.id);
    for (const f of c.fields) if (c.entries.some((e) => e.fields.includes(f.k))) assert.ok(t.includes(`${f.k} ${f.name}`), `${c.id}.${f.k}`);
    for (const e of c.entries) assert.ok(t.includes(`- ${e.id}`), `${c.id}/${e.id}`);
  }
  assert.match(t, /"op":"set"/);
  assert.match(t, /hp 血（数 1～400，整数；打倒它要打掉的血/);
  assert.match(t, /sell=0\.6（底座 0\.5）/, 'where the game differs from the base, the base is said too');
  assert.ok(Object.keys(CLIPS).every((k) => t.includes(k)), 'the clips a state can take are all named');
  assert.ok(t.length < 16000, `short enough to send with every sentence (${t.length})`);
});

test('another game is described by the same code: the camp has its own items, no pirate in it', async () => {
  const g = await gameOf('camp', load);
  const t = aiContext('camp', g);
  assert.match(t, /## item：东西/); assert.ok(!t.includes('码头监工'));
});

test('the chat model is taught set and given the description with every sentence', () => {
  assert.match(SYSTEM, /"op":"set"/);
  assert.ok(!/"op":"price"/.test(SYSTEM), 'a price is a set now');
  assert.ok(firstPrompt('harbor', harbor, '随便').includes(aiContext('harbor', harbor)));
});

test('people get only what is opened to them; every component that opens something opens a few things, not all', () => {
  const opened = Object.fromEntries(COMPONENTS.map((c) => [c.id, c.fields.filter((f) => f.people).map((f) => f.k)]));
  assert.deepEqual(opened.foe, ['name', 'hp', 'speed', 'dmg']);
  assert.deepEqual(opened.body, ['idle', 'walk', 'run']);
  assert.deepEqual(opened.look, ['name', 'sheath']);
  assert.deepEqual(opened.place, [], 'how many foes stand where is the AI\'s');
  for (const c of COMPONENTS.filter((x) => x.module)) assert.deepEqual(opened[c.id], [], `${c.id}: a module's numbers are the AI's`);
  for (const [id, ks] of Object.entries(opened)) assert.ok(ks.length < COMPONENTS.find((c) => c.id === id).fields.length || ks.length <= 2, `${id} opens less than all`);
});

test('a sentence answered with set (the model\'s real answer, 12-15): kept, checked, still finishable', async () => {
  const answer = { said: ['主角站着更紧张，弯刀更长挂腰上，莽汉更难缠'], changes: [{"op": "set", "of": "body", "id": "man", "k": "idle", "v": "Sword_Idle"}, {"op": "set", "of": "look", "id": "cutlass", "k": "sheath", "v": "hip"}, {"op": "set", "of": "look", "id": "cutlass", "k": "parts", "v": [{"size": [0.04, 0.87, 0.11], "at": [0, 0.57, 0.01], "color": "#8d969e"}, {"size": [0.04, 0.2, 0.13], "at": [0, 1.09, 0.04], "color": "#8d969e"}, {"size": [0.12, 0.06, 0.1], "at": [0, 0.11, 0.02], "color": "#b08d3c"}, {"size": [0.04, 0.16, 0.04], "at": [0, 0, 0], "color": "#3a3f45"}]}, {"op": "set", "of": "foe", "id": "brute", "k": "hp", "v": 22}, {"op": "set", "of": "foe", "id": "brute", "k": "dmg", "v": 1.3}, {"op": "set", "of": "foe", "id": "brute", "k": "notice", "v": 16}, {"op": "set", "of": "foe", "id": "brute", "k": "speed", "v": 2.8}], cannot: [] };
  const r = await remake(R, 'harbor', harbor, '主角站着的时候显得紧张一点，弯刀再长一点、收起来挂腰上，莽汉更难缠', { answer: async () => answer });
  assert.ok(!r.why, r.why);
  assert.equal(r.game.camp.bodies.man.states.idle, 'Sword_Idle');
  assert.equal(r.game.camp.looks.cutlass.sheath, 'hip');
  assert.equal(r.game.camp.foeKinds.brute.hp, 22);
  assert.ok(r.said.some((s) => /看得见：13 米 → 16 米/.test(s)));
  // and an answer out of range goes back to the model with why
  let asked = 0;
  const bad = await remake(R, 'harbor', harbor, '莽汉血多一万', { rounds: 0, answer: async () => { asked++; return { said: [], changes: [{ op: 'set', of: 'foe', id: 'brute', k: 'hp', v: 10000 }], cannot: [] }; } });
  assert.match(bad.why, /血要在 1 到 400 之间/); assert.equal(asked, 1);
});
