// The gameplay cards (plan SU.21): read from the modules' own declarations, so a module written tomorrow is a card
// with nothing else written; two cards fit by the rules of deck.js (the same sort, the base trading one for the
// other, one making stronger what the other is played with), and each example game's own gameplays fit by them.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { cardsOf as cardsFrom, fitOf, checkHand as check, draw, handText, tradesOf, HAND_MAX } from '../src/act/deck.js';
import { HANG } from '../src/act/design.js';
import { PARTS } from '../src/act/parts.js';
import { MODS } from '../src/act/mods/index.js';
import { partsOf } from '../src/act/parts.js';

const cardsOf = (mods = MODS) => cardsFrom(mods, { parts: PARTS, hang: HANG });
const T = tradesOf(PARTS);
const checkHand = (ids, cards = cardsOf()) => check(ids, cards, T);
import { gameOf } from '../src/act/remake.js';

await R.init();
const load = async (n) => JSON.parse(fs.readFileSync(new URL(`../src/act/levels/${n}.json`, import.meta.url), 'utf8'));

test('every gameplay module is a card, from its declarations alone; abilities and the world are not', () => {
  const cards = cardsOf();
  const plays = MODS.filter((m) => m.part?.group === 'play' && m.hang?.loop);
  assert.deepEqual(cards.map((c) => c.id), plays.map((m) => m.id));
  for (const c of cards) {
    const m = MODS.find((x) => x.id === c.id);
    assert.equal(c.name, m.name); assert.equal(c.about, m.part.about); assert.equal(c.choice, m.hang.choice);
    assert.ok(c.loopName && c.cost, `${c.id}: loop and cost`);
  }
  for (const id of ['hook', 'powers', 'tide', 'storm', 'people', 'things', 'life']) assert.ok(!cards.some((c) => c.id === id), `${id} is not a gameplay card`);
  // 守城 needs the fight: said by the part's name
  assert.deepEqual(cards.find((c) => c.id === 'waves').needs, ['战斗']);
});

test('a module written tomorrow is a card, and fits by what it declares', () => {
  const fishing = {
    id: 'fishing', name: '钓鱼', part: { group: 'play', about: '在水边甩竿，钓上来的鱼卖钱' },
    hang: { loop: 'moment', verbs: ['swim'], moves: ['goods'], choice: '在哪儿下竿、等多久', cost: '要花时间，鱼会跑' },
  };
  const cards = cardsOf([...MODS, fishing]);
  const c = cards.find((x) => x.id === 'fishing');
  assert.ok(c, 'a card');
  assert.equal(c.loopName, '每一下');
  assert.ok(c.fits.includes('waves'), 'its fish are sold for the gold 守城 is about (the shop trades goods)');
  assert.ok(c.fits.includes('catch'), 'both move goods');
  assert.ok(!c.fits.includes('tricks'));
});

test('two cards fit by one of three rules, and say how; those that do not say why, by name', () => {
  const cards = cardsOf(); const card = (id) => cards.find((c) => c.id === id);
  const t = T;
  assert.ok(t.some((x) => x.with === 'gold' && x.sorts.includes('goods')), 'the shop trades goods for gold');
  assert.equal(fitOf(card('waves'), card('line'), t).by, 'same');
  assert.equal(fitOf(card('catch'), card('waves'), t).by, 'trade');
  assert.match(fitOf(card('catch'), card('waves'), t).why, /货.*商人.*钱/);
  assert.equal(fitOf(card('cards'), card('waves'), t).by, 'grows');
  const no = fitOf(card('tricks'), card('catch'), t);
  assert.equal(no.ok, false);
  assert.match(no.why, /撬锁炸药迷药.*工具.*捉精灵.*货/);
});

test('a hand: one or two cards; two that do not fit are refused with the reason; only moments is noted', () => {
  const ok = checkHand(['catch', 'waves']);
  assert.equal(ok.ok, true); assert.equal(ok.links.length, 1);
  assert.ok(ok.notes.some((n) => /战斗/.test(n)), 'the parts it brings');
  const bad = checkHand(['tricks', 'catch']);
  assert.equal(bad.ok, false);
  assert.match(bad.problems[0], /咬不上/);
  assert.ok(bad.notes.some((n) => /一趟/.test(n)), 'no run and no long line: noted');
  assert.equal(checkHand(['raid', 'town', 'waves']).ok, false, `at most ${HAND_MAX}`);
  assert.equal(checkHand([]).ok, false);
  assert.equal(checkHand(['nope']).ok, false);
  assert.match(handText(['catch', 'waves'], cardsOf()), /捉精灵.*守城/);
});

test('each example game\'s own gameplays hang together by these rules: two fit; more are one group, none left alone', async () => {
  const cards = cardsOf();
  for (const name of ['ranch', 'snowpost', 'harbor']) {
    const g = await gameOf(name, load);
    const on = partsOf(name, g).filter((r) => r.group === 'play' && ['on', 'always', 'picked'].includes(r.state) && cards.some((c) => c.id === r.id)).map((r) => r.id);
    assert.ok(on.length >= 2, `${name}: ${on}`);
    if (on.length === 2) { assert.equal(checkHand(on, cards).ok, true, `${name}: ${on}`); continue; }
    // reach every one from the first through fitting pairs
    const seen = new Set([on[0]]); let grew = true;
    while (grew) { grew = false; for (const id of on) if (!seen.has(id) && [...seen].some((s) => cards.find((c) => c.id === s).fits.includes(id))) { seen.add(id); grew = true; } }
    assert.deepEqual([...seen].sort(), [...on].sort(), `${name}: every gameplay reached from ${on[0]}`);
  }
});

test('draw: n cards, the kept ones stay, 换 shows ones not just shown while there are any', () => {
  const cards = cardsOf();
  let s = 1; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const first = draw(cards, { n: 3, rnd });
  assert.equal(first.length, 3); assert.equal(new Set(first).size, 3);
  const next = draw(cards, { n: 3, keep: [first[0]], shown: first, rnd });
  assert.equal(next[0], first[0]);
  assert.ok(next.slice(1).every((id) => !first.includes(id)), 'new ones in the other two places');
});
