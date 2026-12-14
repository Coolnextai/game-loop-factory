// Two versions of a game, for a person to judge (plan SU.3): the studio puts them side by side to play, and
// a blind test link hands them to someone else as A and B, in an order only the studio knows; their answer
// comes back as a line of text pasted into the studio. Nothing here judges which version is better.
//
// A version is the game after the first k sentences the chat kept (edit.js history). Side by side, the
// studio takes the games from the history as they are. A link cannot carry whole games (about 18 KB each,
// compressed): it carries the changes of each sentence (remake.js keeps them), made again on the levels
// by remake.js apply, which gives the same game.
import { gameOf, apply } from '../../src/act/remake.js';
import { writeEdits } from '../../src/act/edit.js';
import { triedGame } from './project.js';
import { entryOf } from './entries.js';

/** The game after the first k sentences: the history keeps the game before each one; after the last, the game itself. */
export const versionOf = (edits, k) => (k < edits.history.length ? edits.history[k].before : edits.game);

/** What a version is called: the start, or after a sentence. */
export const versionName = (edits, k) => (k === 0 ? '一开始' : `说完第 ${k} 句“${edits.history[k - 1].text}”`);

// a short name from the game's content: the same game opens on the same save, a changed one on a fresh one
const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); };

/**
 * The game written where the game page reads it (?as=<name>), and the address that opens it.
 * play: the project's own address (act/?level=…&try=…).
 */
export function openVersion(store, play, base, game) {
  const as = `${base}@${fnv(JSON.stringify(game))}`;
  writeEdits(store, as, { game, history: [] });
  return { as, src: `${play}${play.includes('?') ? '&' : '?'}as=${encodeURIComponent(as)}` };
}

// ------------------------------------------------------------------ the blind test link

const b64 = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function squeeze(text, way) {
  const stream = new Blob([text]).stream().pipeThrough(way === 'in' ? new CompressionStream('deflate-raw') : new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
const newId = () => Math.random().toString(36).slice(2, 7);

/**
 * A blind test of two versions of a project's game: { test, hash }. test is kept by the studio (which is A),
 * hash goes after blind.html#. Each version is its sentences' changes. { why } when a sentence kept no changes
 * (kept before SU.3), so the version cannot be made again elsewhere.
 */
export async function makeBlind(p, edits, ks, { question = '' } = {}) {
  const steps = (k) => edits.history.slice(0, k).map((h) => h.changes);
  for (const k of ks) if (steps(k).some((c) => !c)) return { why: '有一句是以前存的，没记下改了什么，做不成链接：撤销它再说一遍就行' };
  const swap = Math.random() < 0.5; // which of the two is A: only the studio knows
  const [a, b] = swap ? [ks[1], ks[0]] : ks;
  const id = newId();
  const body = { v: 1, id, p: p.id, q: question, a: steps(a), b: steps(b) };
  const test = { id, project: p.id, game: p.game, name: p.name, a: { k: a, name: versionName(edits, a) }, b: { k: b, name: versionName(edits, b) }, at: Date.now(), replies: [] };
  return { test, hash: `t=${b64(await squeeze(JSON.stringify(body), 'in'))}` };
}

/** What a blind test link holds: { id, p, q, a, b } or { why }. */
export async function readBlind(hash) {
  const t = new URLSearchParams(String(hash).replace(/^#/, '')).get('t');
  if (!t) return { why: '链接不完整：少了 #t= 后面那一段' };
  try {
    const body = JSON.parse(new TextDecoder().decode(await squeeze(unb64(t), 'out')));
    if (body.v !== 1 || !entryOf(body.p)) return { why: '这个链接是别的版本做的，打不开' };
    return body;
  } catch { return { why: '链接坏了（可能复制时少了一截）' }; }
}

/** A version of a blind test, made again on the levels: { game } or { why }. */
export async function blindGame(body, side, load) {
  const entry = entryOf(body.p);
  let { game } = triedGame(entry, await gameOf(entry.level, load));
  for (const changes of body[side]) {
    const r = apply(entry.level, game, changes);
    if (r.why) return { why: `版本 ${side.toUpperCase()} 做不出来：${r.why}（游戏可能更新过）` };
    game = r.game;
  }
  return { game };
}

// ------------------------------------------------------------------ the answer, back as a line of text

export const CHOICES = { A: '版本 A 更好玩', B: '版本 B 更好玩', '=': '差不多' };

/** The line a tester sends back. */
export const replyText = (id, choice, why) => `玩法工坊盲测 ${id}：${CHOICES[choice]}${why ? `。理由：${why.replace(/\s+/g, ' ').trim()}` : ''} [GLF:${id}:${choice}]`;

/** Every answer in pasted text: [{ id, choice, why, line }]. */
export function readReplies(text) {
  const out = [];
  for (const line of String(text).split(/\n+/)) {
    const m = /\[GLF:([a-z0-9]{3,8}):([AB=])\]/i.exec(line);
    if (!m) continue;
    const why = /理由：(.*?)\s*\[GLF:/.exec(line)?.[1] || '';
    out.push({ id: m[1].toLowerCase(), choice: m[2].toUpperCase(), why, line: line.trim() });
  }
  return out;
}

/** A test's answers by version: { [versionName]: n, 差不多: n, total } — the counting is all the studio does. */
export function tally(test) {
  const n = { [test.a.name]: 0, [test.b.name]: 0, 差不多: 0 };
  for (const r of test.replies) n[r.choice === 'A' ? test.a.name : r.choice === 'B' ? test.b.name : '差不多']++;
  return { ...n, total: test.replies.length };
}
