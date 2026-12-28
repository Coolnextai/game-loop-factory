// The studio's chat, off the page's thread (plan SU.2): one sentence changes the game by the same code as
// the in-game chat. Creating, editing and opening a work do not need a solver run.
// Saves stay with the page (a worker has no localStorage): it hands over
// what it read, and gets back what to write.
//   → { id, type: 'remake', project, text, key, edits }   edits: the game as the chat left it ({ game, history }) or null
//   ← { id, step }                                         what it is doing now
//   ← { id, done: { why, cannot } }                        not changed: why
//   ← { id, done: { said, cannot, save: [key, value], project } }  changed: write save, show project
//   → { id, type: 'project', project, edits }              the canvas for a game the chat changed (an undo, the game's own chat)
//   ← { id, done: { project } }
//   → { id, type: 'config', project, edits }              what the game can be set to, from the components' own
//   ← { id, done: { config } }                              declarations (src/act/config.js, SU.12)
//   → { id, type: 'dry', project, edits, changes }         what the changes would do, without the solver (quick), and the game so changed
//   ← { id, done: { said } | { why } }
//   → { id, type: 'keep', project, edits, changes, text }  hand changes kept like a sentence: checked and saved
//   ← { id, done: { said, save, project, config } | { why } }
import { published } from '../../src/act/release.js';
import R from '@dimforge/rapier3d-compat';
import { gameOf, remake, remakeAndKeep, keepChanges, checkDraft, apply, ask } from '../../src/act/remake.js';
import { IDEAS, canStart } from './ideas.js';
import { editKey } from '../../src/act/edit.js';
import { parseWork } from './works.js';
import { configOf, aiContext } from '../../src/act/config.js';
import { projectOf, triedGame } from './project.js';
import { entryOf, ORIGINAL } from './entries.js';
import { FIRST_STARTERS } from '../../src/act/first-example.js';
import { makeFirst } from '../../src/act/first.js';

const load = async (n) => {
  const r = await fetch(published(`act/levels/${n}.json`));
  if (!r.ok) throw new Error(`读不到关卡 ${n}（${r.status}）`);
  return r.json();
};
let started = null;
const start = () => (started ||= Promise.all([R.init(), fetch(published('studio/designs.json')).then((r) => (r.ok ? r.json() : []))]).then(([, designs]) => designs));

// the store remakeAndKeep writes into: kept here, handed to the page
const memStore = (edits) => {
  let put = null;
  const base = edits ? JSON.stringify(edits) : null;
  return { getItem: () => put ? put[1] : base, setItem: (k, v) => { put = [k, v]; }, put: () => put };
};

/** The game a project opens before any sentence: its level's game with the try's changes. */
async function startGame(entry) { return triedGame(entry, await gameOf(entry.level, load)); }

/** What changed from the level as it is: the try's own sentence (if one added it), then every kept sentence's lines. */
const saidOf = async (entry, history) => [...(entry.t?.changes ? (await startGame(entry)).said : []), ...history.flatMap((h) => h.said)];

async function run(m, step) {
  const designs = await start();
  if (m.type === 'import') {
    const parsed = parseWork(m.body);
    if (parsed.why) return parsed;
    const errors = checkDraft(R, entryOf(parsed.base).level, parsed.game);
    return errors.length ? { why: errors.slice(0, 3).join('，') } : parsed;
  }
  const entry = entryOf(m.project);
  if (!entry) throw new Error(`没有这个项目：${m.project}`);
  if (entry === ORIGINAL && m.type === 'first') {
    const sample = FIRST_STARTERS.find((s) => s.data.title === m.idea && s.text === m.text)?.data.title;
    if (m.idea && !sample) return { why: '这份点子已更新，请刷新后再试。' };
    const r = await makeFirst(R, { text: m.text, key: m.key, sample, plan: m.plan, inventRules:m.inventRules, graphOnly:m.graphOnly, directed:m.graphOnly && !sample && !m.plan, onStep: step, onTrace:m.key?.desktop ? step : undefined, expected: m.expected });
    if (r.why) return r;
    step('正在准备试玩…');
    const project = await projectOf(entry, r.game, { R, designs, load, edits: { firstReport: r.report }, experience: r.experience, said: r.said, solve: false });
    return { game: r.game, said: r.said, partial: r.partial, cannot: r.cannot, calls: r.calls, project, report: r.report };
  }
  if (entry === ORIGINAL && !m.edits?.game) return { why: '找不到这版作品的底稿，请重新导入作品文件。' };
  const as = m.slot || (entry.t ? `${entry.level}~${entry.t.id}` : entry.level);
  const base = m.edits?.game ? await gameOf(entry.level, load, m.edits.game) : (await startGame(entry)).game;
  if (m.type === 'snapshot') return { game: base };
  if (m.type === 'first') {
    const idea = IDEAS.find((x) => x.name === m.idea && x.base === entry.id);
    if (m.idea && !idea) return { why: '这份点子已更新，请重新打开创作台。' };
    if (entry.kind !== 'game' || !canStart(base.camp)) return { why: '请先选一个起点。' };
    const r = await remake(R, entry.level, base, m.text, {
      onStep: step, onTrace:m.key?.desktop ? step : undefined, rounds: idea ? 0 : 2, answer: idea ? async () => idea : (msgs) => ask(m.key, msgs, {onTrace:step}),
    });
    if (r.why) return { why: r.why, cannot: r.cannot };
    step('正在准备试玩…');
    const project = await projectOf(entry, r.game, { R, designs, load, experience: r.experience, said: r.said, solve: false });
    return { game: r.game, changes: r.changes, said: r.said, cannot: r.cannot, calls: idea ? 0 : r.calls, project };
  }
  if (m.type === 'project') {
    step('正在打开作品…');
    const project = await projectOf(entry, base, { R, designs, load, edits: m.edits, said: await saidOf(entry, m.edits.history), solve: false });
    return { project };
  }
  const history = m.edits?.history || [];
  if (m.type === 'config') return { config: configOf(entry.level, base), ai: aiContext(entry.level, base) };
  if (m.type === 'dry') { const a = apply(entry.level, base, m.changes); return a.why ? { why: a.why } : { said: a.said, game: a.game }; } // game: the stages open on it (SU.19)
  const store = memStore(m.edits);
  if (m.type === 'keep') {
    step('正在检查场景、引用和操作…');
    const k = keepChanges(R, store, entry.level, base, history, m.changes, { text: m.text, as });
    if (k.why) return { why: k.why, cannot: [] };
    step('改好了，重新算画布…');
    const kept = JSON.parse(store.put()[1]);
    const project = await projectOf(entry, k.game, { R, designs, load, experience: k.experience, added: k.added, said: await saidOf(entry, kept.history), solve: false });
    return { said: k.said, cannot: [], save: store.put(), project, config: configOf(entry.level, k.game) };
  }
  const answer = m.shortcut ? () => ({ changes: [m.shortcut] }) : (msgs) => ask(m.key, msgs, {onTrace:step});
  const r = await remakeAndKeep(R, store, entry.level, base, history, m.text, { answer, rounds: m.shortcut ? 0 : 2, onStep: step, onTrace:m.key?.desktop ? step : undefined, as, scene: m.scene });
  if (r.why) return { why: r.why, cannot: r.cannot || [] };
  step('改好了，重新算画布…');
  const kept = JSON.parse(store.put()[1]);
  const project = await projectOf(entry, r.game, { R, designs, load, experience: r.experience, added: r.added, said: await saidOf(entry, kept.history), solve: false });
  if (store.put()[0] !== editKey(as)) throw new Error('作品编号不一致');
  return { said: r.said, cannot: r.cannot, titles: r.titles, calls: r.calls, save: store.put(), project };
}

self.onmessage = async (e) => {
  const m = e.data;
  const step = (s) => self.postMessage({ id: m.id, step: s });
  try {
    self.postMessage({ id: m.id, done: await run(m, step) });
  } catch (err) {
    self.postMessage({ id: m.id, done: { why: `没改：${err.message}`, cannot: [] } });
  }
};
self.postMessage({ ready: true });
