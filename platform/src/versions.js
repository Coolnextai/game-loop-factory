// Two versions of a game, for a person to judge (plan SU.3): the studio puts them side by side to play, and
// a blind test link hands them to someone else as A and B, in an order only the studio knows; their answer
// comes back as a line of text pasted into the studio. Nothing here judges which version is better.
//
// A version is the game after the first k sentences the chat kept (edit.js history). Side by side, the
// studio takes the games from the history as they are. A link carries the changes of each sentence.
// New maps and imported designs include their starting snapshot as well.
import { gameOf, apply } from '../../src/act/remake.js';
import { writeEdits, noSpace } from '../../src/act/edit.js';
import { parseWork, MAX_FILE } from './works.js';
import { triedGame } from './project.js';
import { entryOf, ORIGINAL } from './entries.js';

/** The game after the first k sentences: the history keeps the game before each one; after the last, the game itself. */
export const versionOf = (edits, k) => (k < edits.history.length ? edits.history[k].before : edits.game);

/** What a version is called: the start, or after a sentence. */
export const versionName = (edits, k) => (k === 0 ? (edits.earlier?.length ? '最早保留的一版' : '一开始') : `说完第 ${k + (edits.earlier?.length || 0)} 句“${edits.history[k - 1].text}”`);

// a short name from the game's content: the same game opens on the same save, a changed one on a fresh one
const fnv = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); };

/**
 * The game written where the game page reads it (?as=<name>), and the address that opens it.
 * play: the project's own address (act/?level=…&try=…).
 */
export function openVersion(store, play, base, game) {
  const as = `${base}@${fnv(JSON.stringify(game))}`;
  if (!writeEdits(store, as, { game, history: [] })) return { why: noSpace };
  const [path, query] = play.split('?');
  const q = new URLSearchParams(query);
  q.set('as', as);
  return { as, src: `${path}?${q}` };
}

// ------------------------------------------------------------------ the blind test link

const b64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const stamp = async (game) => b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(game)))));
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function squeeze(text, way) {
  const stream = new Blob([text]).stream().pipeThrough(way === 'in' ? new CompressionStream('deflate-raw') : new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  let n = 0;
  const parts = [];
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > MAX_FILE) { await reader.cancel(); throw new Error('版本太大，请导出完整作品'); }
    parts.push(value);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}
const newId = () => Math.random().toString(36).slice(2, 7);

/**
 * A blind test of two versions of a project's game: { test, hash }. test is kept by the studio (which is A),
 * hash goes after blind.html#. Each version is its sentences' changes. { why } when a sentence kept no changes
 * (kept before SU.3), so the version cannot be made again elsewhere.
 */
export async function makeBlind(p, edits, ks, { question = '' } = {}) {
  const steps = (k) => edits.history.slice(0, k).map((h) => h.changes);
  const prefix = (edits.earlier || []).map((h) => h.changes);
  if (ks.some((k) => !Number.isInteger(k) || k < 0 || k > edits.history.length)) return { why: '版本已变化，请重新选择' };
  const swap = Math.random() < 0.5; // which of the two is A: only the studio knows
  const [a, b] = swap ? [ks[1], ks[0]] : ks;
  const id = newId();
  const base = versionOf(edits, 0);
  const body = { v: 2, id, p: p.base || p.id, q: question, a: steps(a), b: steps(b),
    start: await stamp(base), end: { a: await stamp(versionOf(edits, a)), b: await stamp(versionOf(edits, b)) } };
  // Imported works can start with arbitrary data. Keep that data, never guess a newer example.
  if (entryOf(body.p) === ORIGINAL || edits.snapshot || prefix.some((c) => !c)) body.snapshot = base;
  else if (prefix.length) body.prefix = prefix;
  for (const [side, k] of [['a', a], ['b', b]]) if (body[side].some((c) => !c)) {
    body[side] = []; (body.full ||= {})[side] = versionOf(edits, k);
  }
  const test = { id, project: p.id, game: p.game, name: p.name, a: { k: a, name: versionName(edits, a) }, b: { k: b, name: versionName(edits, b) }, at: Date.now(), replies: [] };
  try { return { test, hash: `t=${b64(await squeeze(JSON.stringify(body), 'in'))}` }; }
  catch (e) { return { why: e.message }; }
}

/** What a blind test link holds: { id, p, q, a, b } or { why }. */
export async function readBlind(hash) {
  const t = new URLSearchParams(String(hash).replace(/^#/, '')).get('t');
  if (!t) return { why: '链接不完整：少了 #t= 后面那一段' };
  try {
    const body = JSON.parse(new TextDecoder().decode(await squeeze(unb64(t), 'out')));
    if (![1, 2].includes(body.v) || !entryOf(body.p) || !/^[\da-z]{3,8}$/.test(body.id) || ![body.a, body.b, body.prefix || []].every((v) => Array.isArray(v) && v.every(Array.isArray))) return { why: '这个链接是别的版本做的，打不开' };
    return body;
  } catch { return { why: '链接坏了（可能复制时少了一截）' }; }
}

/** A version of a blind test, made again on the levels: { game } or { why }. */
export async function blindGame(body, side, load) {
  const entry = entryOf(body.p);
  const mismatch = { why: '作品底稿或改法已经变了，无法还原这两版。请创作者导出完整作品。' };
  const snapshot = body.full?.[side] || body.snapshot;
  if (!snapshot && entry === ORIGINAL) return mismatch;
  let game;
  if (snapshot) {
    const parsed = parseWork(JSON.stringify({ format: 'glf-work', v: 1, base: entry.id, name: '盲测', game: snapshot }));
    if (parsed.why) return parsed;
    game = parsed.game;
  } else {
    game = triedGame(entry, await gameOf(entry.level, load)).game;
    for (const changes of body.prefix || []) {
      const r = apply(entry.level, game, changes);
      if (r.why) return mismatch;
      game = r.game;
    }
  }
  if (body.v === 2 && !body.full?.[side] && await stamp(game) !== body.start) return mismatch;
  for (const changes of body[side]) {
    const r = apply(entry.level, game, changes);
    if (r.why) return { why: `版本 ${side.toUpperCase()} 做不出来：${r.why}（游戏可能更新过）` };
    game = r.game;
  }
  if (body.v === 2 && await stamp(game) !== body.end?.[side]) return mismatch;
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
