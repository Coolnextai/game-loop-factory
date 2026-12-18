// The studio (platform/, plan SU.1, SU.2): its canvas data comes from the real checks, every project opens a
// page that exists, a sentence in its chat changes the game the same way the game's own chat does (kept under
// the same save, the canvas worked out again from the changed game), and the React shell and its worker build.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { studioData } from '../scripts/studio-data.mjs';
import R from '@dimforge/rapier3d-compat';
import { TRIES, tryOf } from '../src/act/tries.js';
import { gameOf, remakeAndKeep } from '../src/act/remake.js';
import { readEdits } from '../src/act/edit.js';
import { projectOf, triedGame } from '../platform/src/project.js';
import { entryOf } from '../platform/src/entries.js';
import { DESIGNS } from '../scripts/studio-data.mjs';
import { makeBlind, readBlind, blindGame, versionOf, readReplies, replyText, tally } from '../platform/src/versions.js';

const d = await studioData({ solve: false });

test('studio: the games (the one made from data only first, then the sample), every try and the base, each with a page to play', () => {
  const games = ['ranch', 'beacon', 'grove', 'snowpost', 'oasis', 'harbor'];
  assert.deepEqual(d.projects.map((p) => p.id), [...games, ...TRIES.map((t) => t.id), 'base']);
  assert.deepEqual(d.projects.map((p) => p.kind), [...games.map(() => 'game'), ...TRIES.map(() => 'try'), 'base']);
  assert.deepEqual(d.projects.filter((p) => p.starter).map((p) => p.id), ['beacon', 'grove', 'snowpost', 'oasis']);
  for (const id of ['beacon', 'grove']) {
    const p = d.projects.find((x) => x.id === id);
    assert.deepEqual(p.checkup.bad, []);
    assert.ok(p.modules.some((m) => m.id === 'pets'));
    assert.equal(p.modules.some((m) => m.id === 'line'), id === 'beacon');
  }
  for (const p of d.projects) {
    assert.match(p.play, /^act\//, p.name);
    assert.ok(p.wish.length > 10, `${p.name}: no wish`);
    assert.ok(p.modules.length > 0, `${p.name}: no gameplay on`);
    if (p.img) assert.ok(fs.existsSync(new URL(`../docs/img/act/${path.basename(p.img)}`, import.meta.url)), p.img);
  }
});

test('studio: the start screen\'s gameplay cards come from the modules and each has somewhere it is played', () => {
  const ids = d.deck.cards.map((c) => c.id);
  assert.ok(ids.length >= 5, 'cards');
  for (const c of d.deck.cards) {
    assert.ok(c.play, `${c.name}: nowhere to play it`);
    const p = d.projects.find((x) => x.play === c.play.url);
    assert.ok(p, `${c.name}: plays in a project the studio has`);
    if (c.play.kind === 'game') assert.ok(p.parts.some((x) => x.id === c.id && x.state !== 'none' && x.state !== 'off'), `${c.name}: the game it opens has it`);
    for (const g of c.games) assert.ok(d.projects.some((x) => x.id === g && x.kind === 'game'), g);
    for (const f of c.fits) assert.ok(ids.includes(f), `${c.name}: fits ${f}`);
  }
  assert.ok(d.deck.trades.length >= 1, 'the shop says what it trades');
  assert.ok(d.deck.cards.find((c) => c.id === 'catch').games.includes('ranch'), 'the ranch catches');
});

test('studio: the numbers are the checks\' own: the skeleton, the checkup, where things come from', () => {
  const h = d.projects.find((p) => p.id === 'harbor');
  assert.equal(h.skeleton.loops.length, 3);
  assert.deepEqual(h.checkup.bad, []);
  assert.equal(h.checkup.pass + h.checkup.issues.length, h.checkup.parts.length);
  assert.ok(h.checkup.issues.every((x) => x.gaps.length), 'every part that fails says which gap of the base it is');
  assert.deepEqual(h.sources.homeless, []);
  assert.equal(h.sources.n, h.sources.classes.reduce((a, c) => a + c.items.length, 0) + h.sources.loose.length);
  const w = d.projects.find((p) => p.id === 'waves');
  assert.equal(w.said, '夜里改成守城');
  assert.ok(w.changes.length && w.modules.find((m) => m.main).id === 'waves' && w.modules.find((m) => m.main).added);
  assert.equal(d.projects.find((p) => p.id === 'cards').skeleton, null, 'no skeleton is made up for a level without one');
  assert.deepEqual(d.projects.map((p) => p.chat), d.projects.map((p) => (['harbor', 'ranch', 'beacon', 'grove', 'snowpost', 'oasis'].includes(p.level) ? 'model' : null)), 'only a camp game can be changed by a sentence');
});

test('studio: a sentence in the chat (the worker\'s path): kept under the try\'s save, the canvas worked out again from the changed game', async () => {
  await R.init();
  const load = async (n) => JSON.parse(fs.readFileSync(new URL(`../src/act/levels/${n}.json`, import.meta.url), 'utf8'));
  // on the 守城 try: its own changes are in the game the sentence changes; the model's answer is the 捉精灵 try's changes
  const entry = entryOf('waves');
  const { game: base } = triedGame(entry, await gameOf('harbor', load));
  const put = {}; const store = { getItem: () => null, setItem: (k, v) => { put[k] = v; }, removeItem: () => {} };
  const answer = async () => ({ said: ['加个捉精灵'], changes: tryOf('catch').changes, cannot: ['精灵会飞还做不出来'] });
  const r = await remakeAndKeep(R, store, 'harbor', base, [], '加个捉精灵', { answer, as: 'harbor~waves' });
  assert.equal(r.why, undefined, r.why);
  assert.ok(r.solved?.done, 'the check\'s own solver run comes back, to show without solving again');
  assert.deepEqual(Object.keys(put), ['glf-edit:harbor~waves'], 'kept under the try\'s save, where the game reads it');
  const kept = readEdits({ getItem: (k) => put[k] }, 'harbor~waves');
  assert.equal(kept.history[0].text, '加个捉精灵');
  assert.ok(kept.game.camp.pieces.some((x) => x.type === 'raider' || x.wave), 'the try\'s own changes are still in the game');
  const p = await projectOf(entry, r.game, { R, designs: DESIGNS, load, added: r.added, said: kept.history.flatMap((h) => h.said), solve: { run: r.solved } });
  assert.ok(p.solve.done && p.solve.steps > 0);
  assert.ok(p.modules.some((m) => m.id === 'catch') && p.modules.some((m) => m.id === 'waves'), 'both gameplays on');
  assert.ok(p.data.critters.includes('海精灵'));
  assert.ok(p.changes.some((x) => /海精灵/.test(x)) && p.changes.some((x) => /还做不出来/.test(x)));
  assert.equal(p.play, 'act/?level=harbor&try=waves');
});

test('studio: a blind test link makes again the very games it names, A and B as only the studio knows; the answer comes back counted', async () => {
  await R.init();
  const load = async (n) => JSON.parse(fs.readFileSync(new URL(`../src/act/levels/${n}.json`, import.meta.url), 'utf8'));
  const entry = entryOf('harbor');
  const start = triedGame(entry, await gameOf('harbor', load)).game;
  // two sentences kept as the chat keeps them (each with its changes): 捉精灵, then 守城
  const put = {}; const store = { getItem: (k) => put[k] ?? null, setItem: (k, v) => { put[k] = v; }, removeItem: (k) => { delete put[k]; } };
  const say = (t) => async () => ({ said: [t.said], changes: t.changes, cannot: [] });
  let e = { game: start, history: [] };
  for (const t of [tryOf('catch'), tryOf('waves')]) {
    const r = await remakeAndKeep(R, store, 'harbor', e.game, e.history, t.said, { answer: say(t) });
    assert.equal(r.why, undefined, r.why);
    e = readEdits(store, 'harbor');
  }
  assert.deepEqual(e.history.map((h) => !!h.changes), [true, true], 'each kept sentence keeps its changes');
  const p = { id: 'harbor', game: 'harbor', name: '海盗岛小镇' };
  for (const ks of [[0, 2], [1, 2], [0, 1]]) {
    const { test, hash } = await makeBlind(p, e, ks, { question: '哪版好玩？' });
    assert.ok(hash.length < 2000, `a link to paste: ${hash.length}`);
    const body = await readBlind(`#${hash}`);
    assert.equal(body.q, '哪版好玩？');
    for (const side of ['a', 'b']) {
      const g = await blindGame(body, side, load);
      assert.deepEqual(g.game, versionOf(e, test[side].k), `${side} is the version the studio says (${test[side].name})`);
    }
    assert.deepEqual(new Set([test.a.k, test.b.k]), new Set(ks));
    test.replies = readReplies(`${replyText(test.id, 'A', '更紧张')}\n随便一句\n${replyText(test.id, '=', '')}`);
    assert.equal(test.replies[0].why, '更紧张');
    const n = tally(test);
    assert.deepEqual([n[test.a.name], n[test.b.name], n.差不多, n.total], [1, 0, 1, 2]);
  }
  assert.ok((await readBlind('#t=abc')).why, 'a broken link says so');
});

test('studio: a dungeon is proved by its own solver; the test field has nothing to prove', async () => {
  const s = await studioData({ only: ['rogue', 'base'] });
  assert.equal(s.projects[0].solve.done, true);
  assert.ok(s.projects[1].solve.none);
});

test('studio: the React shell and its chat worker build', async () => {
  const esbuild = await import('esbuild');
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-'));
  const r = await esbuild.build({ entryPoints: [new URL('../platform/src/main.jsx', import.meta.url).pathname], bundle: true, format: 'esm', outfile: path.join(out, 'studio.js'), jsx: 'automatic', loader: { '.woff2': 'file' }, logLevel: 'silent' });
  assert.deepEqual(r.errors, []);
  assert.ok(fs.statSync(path.join(out, 'studio.js')).size > 1000);
  const w = await esbuild.build({ entryPoints: [new URL('../platform/src/remake.worker.js', import.meta.url).pathname], bundle: true, format: 'esm', outfile: path.join(out, 'w.js'), logLevel: 'silent', external: ['@dimforge/rapier3d-compat'] });
  assert.deepEqual(w.errors, []);
  fs.rmSync(out, { recursive: true, force: true });
});
