// One saved work is a self-contained edited game. The shelf is derived from the edit keys: no
// two-key transaction, and a failed save can never leave a card pointing to a missing game.
import { commitEdits, editKey, readEdits } from '../../src/act/edit.js';
import { checkLinks, levelsOf, levelId } from '../../src/act/campaign.js';
import { entryOf, ORIGINAL } from './entries.js';

export const MAX_FILE = 3 * 1024 * 1024;
const validName = (name) => typeof name === 'string' && name.trim() && name.trim().length <= 36;
const workPattern = /^[\w-]+~work-[a-z0-9-]{6,40}$/;

export function workList(store) {
  const out = [];
  try {
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (!key?.startsWith(editKey(''))) continue;
      const id = key.slice(editKey('').length);
      if (!workPattern.test(id)) continue;
      const w = readEdits(store, id)?.work;
      if (entryOf(w?.base)?.kind === 'game' && validName(w.name)) out.push({ ...w, id });
    }
  } catch { /* storage disabled */ }
  return out.sort((a, b) => b.created - a.created);
}

export function asWork(p, w) {
  return { ...p, id: w.id, game: w.id, name: w.name, tag: '我的作品', base: w.base, work: w,
    play: `act/?level=${encodeURIComponent(p.level)}&as=${encodeURIComponent(w.id)}` };
}

function safeTree(x, depth = 0) {
  if (depth > 64) return false;
  if (typeof x === 'string') return !/[\u0000]|<\s*[!/a-z]|(?:javascript|data|https?):|sk-[a-z0-9_-]{16,}/i.test(x);
  if (typeof x === 'number') return Number.isFinite(x);
  if (!x || typeof x !== 'object') return true;
  return Object.entries(x).every(([k, v]) => !['__proto__', 'constructor', 'prototype', 'apiKey', 'authorization', 'accessToken'].includes(k) && safeTree(v, depth + 1));
}

// Portable files are snapshots of the design. Never include device keys, the author's conversation,
// solver caches, a live player's progress or a writable destination id.
export function workFile(p, game, build = '') {
  const data = { format: 'glf-work', v: 1, name: p.name, base: p.base || p.id, build, game: { camp: game.camp, dungeons: game.dungeons || {} } };
  const body = JSON.stringify(data);
  const parsed = parseWork(body);
  return parsed.why ? parsed : { body };
}

export function parseWork(body) {
  const why = '作品文件不完整或版本不兼容，没有覆盖本机作品。';
  try {
    if (typeof body !== 'string' || new TextEncoder().encode(body).length > MAX_FILE) return { why: '作品文件太大，暂时只能导入 3 MB 以内的文件。' };
    const d = JSON.parse(body);
    const entry = entryOf(d?.base);
    if (d?.format !== 'glf-work' || d.v !== 1 || entry?.kind !== 'game' || !validName(d.name) || !safeTree(d)) return { why };
    const { camp, dungeons } = d.game;
    if (!camp?.camp || !dungeons || Array.isArray(dungeons) || typeof dungeons !== 'object' || Object.hasOwn(dungeons, entry.level)) return { why };
    const game = { camp, dungeons };
    const levels = levelsOf(entry.level, game);
    if (Object.keys(levels).length > 64 || Object.entries(levels).some(([k, s]) => !levelId(k) || !Array.isArray(s?.pieces) || s.pieces.length > 6000)) return { why };
    const bad = checkLinks(levels);
    if (bad.length) return { why: bad[0] };
    return { name: d.name.trim(), base: entry.id, game, build: String(d.build || '') };
  } catch { return { why }; }
}

export function createWork(store, base, name, game, { source, imported = false, build = '', brief = '', firstReport } = {}) {
  const entry = entryOf(base);
  if (!validName(name) || entry?.kind !== 'game' || !game?.camp) return { why: '请给作品取一个 1 至 36 字的名字。' };
  const id = `${entry.level}~work-${Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(36)).join('-')}`;
  const work = { name: name.trim(), base, created: Date.now(), build };
  // Fork at the current design. A new work never inherits player progress or a write target.
  const earlier = source ? [...(source.earlier || []), ...source.history.map(({ text, said, changes }) => ({ text, said, changes }))] : [];
  const edits = { game, work, history: [], earlier, brief: brief || source?.brief || '', snapshot: entry === ORIGINAL || imported || !!source?.snapshot };
  if (firstReport) edits.firstReport = firstReport;
  // Carry the author's choices when forking, never the original trial result.
  const expected = source?.firstReport?.expected || source?.expected;
  if (!firstReport && Array.isArray(expected) && expected.length) edits.expected = [...expected];
  const kept = commitEdits(store, id, null, edits);
  return kept.why ? kept : { work: { ...work, id }, edits: readEdits(store, id) };
}
