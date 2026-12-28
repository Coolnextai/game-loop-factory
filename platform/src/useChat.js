// The studio's chat with the game (plan SU.2): the same sentences, the same save and the same undo as the
// chat inside the game (src/act/remake.js, edit.js): what one changes, the other sees. The model, the checks
// and the startup probe run in a worker (remake.worker.js); here the page keeps the save in the browser and the
// canvas of the changed game beside it. A pending result is private until the author accepts it.
import { published } from '../../src/act/release.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { readEdits, undoLast, commitEdits, lockEdits, conflict, editKey } from '../../src/act/edit.js';
import { createWork } from './works.js';
import { useActivity } from './useActivity.js';
import { checker, checkOnce } from './checker.js';
import { FIRST_LEVEL } from '../../src/act/first-example.js';
import { shortcutOf } from './shortcuts.js';
import { connectedDesktop } from '../../src/act/desktop.js';

let store = null; try { store = localStorage; } catch { /* no save on this device */ }
const KEY = 'glf-deepseek-key'; // the game's own: one key for both chats, kept in this browser only
export const keyStore = {
  get: () => { const desktop=connectedDesktop(); if(desktop)return desktop; try { return store?.getItem(KEY) || ''; } catch { return ''; } },
  set: (k) => { try { if (k) store.setItem(KEY, k); else store.removeItem(KEY); } catch { /* */ } },
};

export const studioStore = store;
// A cache is optional. Comparing actual revisions avoids stale canvases after undo or the 20th edit.
// Keep it out of localStorage so it cannot crowd out the author's work.
const views = new Map();
const remember = (slot, edits, project) => {
  views.delete(slot);
  views.set(slot, { revision: JSON.stringify(edits), project });
  if (views.size > 4) views.delete(views.keys().next().value);
};
const worker = () => new Worker(published('studio-remake.js'), { type: 'module' });
const call = checker(worker);

const message = (p, type, edits = readEdits(store, p.game)) => ({ type, project: p.base || p.id, slot: p.game, edits });
export const configFor = (p) => call(message(p, 'config'));
export const dryRun = (p, changes) => call({ ...message(p, 'dry'), changes });
export const importFile = (body) => call({ type: 'import', body });
export const buildId = async () => fetch(published('act/build.json')).then((r) => r.json()).then((b) => b.commit || '').catch(() => '');
export function firstGame(project, text, idea, onStep, signal, expected = [], plan = null, graphOnly = false, inventRules = false) {
  const msg = { type: 'first', project, text, idea, expected, plan, graphOnly, inventRules, key: idea || plan ? null : keyStore.get() };
  return project === FIRST_LEVEL ? checkOnce(worker, msg, onStep, signal) : call(msg, onStep);
}

export function keepFirst(name, text, r, build) {
  const said = [...r.said, ...(r.partial || []).map((s) => '做了一部分 · ' + s), ...r.cannot.map((s) => '还做不出来 · ' + s)];
  const source = { history: [{ text, said, changes: r.changes }] };
  const w = createWork(store, r.project.id, name, r.game, { brief: text, source, build, firstReport: r.report });
  if (w.work) remember(w.work.id, w.edits, r.project);
  return w;
}
export async function snapshotFor(p) {
  const msg = message(p, 'snapshot');
  const result = await call(msg);
  return { ...result, source: msg.edits };
}

export function useChat(p) {
  const [edits, setEdits] = useState(null);
  const [build, setBuild] = useState('');
  useEffect(() => { if (edits?.firstReport?.experience && !edits.history?.length) buildId().then(setBuild); }, [edits]);
  const [live, setLive] = useState(null);
  const [slot, setSlot] = useState(null);
  const [talk, setTalk] = useState([]);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null);
  const activity=useActivity();
  const [step, setStep] = useState('');
  const [rev, setRev] = useState(0);
  const at = useRef(0);
  const working = useRef(false);
  const base = useRef(null);
  const say = (x) => setTalk((t) => [...t, x]);
  const setWorking = (on, note = '') => { working.current = on; setBusy(on); setStep(note); };
  const show = (e, project) => {
    base.current = e; setEdits(e); setLive(project);
  };

  const sync = useCallback(async (project) => {
    const token = ++at.current;
    setSlot(project.game);
    setWorking(false); setPending(null);
    const e = readEdits(store, project.game);
    const cached = views.get(project.game);
    if (!e) { show(null, null); return; }
    if (cached?.revision === JSON.stringify(e)) { show(e, cached.project); return; }
    show(e, null); setWorking(true, '正在打开这版游戏…');
    const r = await call(message(project, 'project', e), (s) => { if (at.current === token) setStep(s); });
    if (at.current !== token) return;
    setWorking(false);
    if (r.project) { remember(project.game, e, r.project); show(e, r.project); }
    else say({ them: r.why, failed: true });
  }, []);

  useEffect(() => {
    if (!p) return undefined;
    setTalk([]); activity.reset(); sync(p);
    const changed = (event) => {
      if (event.key && event.key !== editKey(p.game)) return;
      const stale = JSON.stringify(readEdits(store, p.game)) !== JSON.stringify(base.current);
      if (!stale) return;
      say({ them: working.current ? conflict : '另一页改了这款作品，已切换到最新版本。' });
      sync(p); setRev((x) => x + 1);
    };
    addEventListener('storage', changed);
    return () => { at.current++; removeEventListener('storage', changed); };
  }, [p, sync]);

  const persist = async ({ before, result, token, hand, text }) => {
    if (token !== at.current || result.save?.[0] !== editKey(p.game)) return { why: conflict };
    setWorking(true, '正在保存…');
    const next = JSON.parse(result.save[1]);
    const saved = await lockEdits(p.game, () => token === at.current ? commitEdits(store, p.game, before, next) : { why: conflict });
    if (token !== at.current) return { why: conflict };
    setPending(null); setWorking(false);
    if (saved.why) { say({ them: saved.why, failed: true }); return saved; }
    remember(p.game, next, result.project); show(next, result.project); setRev((x) => x + 1);
    if (hand) say({ me: text });
    say({ them: result.said, cannot: result.cannot, saved: true });
    return result;
  };

  const run = async (text, changes, { again, scene } = {}) => {
    if (!p || working.current || pending) return { why: '请先完成当前修改' };
    const hand = !!changes;
    // Only an exact shortcut uses the built-in answer. Preserve every extra
    // clause of a free-form request for the normal editor and its review.
    const shortcut = !hand && shortcutOf(live || p, text);
    const key = hand || shortcut ? null : keyStore.get();
    if (!hand && !again) say({ me: text });
    if (!hand && !shortcut && !key) {
      say({ them: '先连接本机 Codex 或填自己的调用密钥。连接后会接着改这一句。', key: text });
      return {};
    }
    const before = base.current;
    const token = ++at.current;
    activity.reset();
    setWorking(true, hand || shortcut ? '正在检查…' : '正在理解你的想法…');
    const result = await call({ ...message(p, hand ? 'keep' : 'remake', before), text, changes, key, scene, shortcut },
      (s) => { if (at.current === token) typeof s==='string'?setStep(s):activity.add(s); });
    if (token !== at.current) return { why: conflict };
    setWorking(false);
    if(key?.desktop)activity.add(result.why?{command:'reject',detail:result.why}:{command:'projectOf',detail:'修改预览已准备好'});
    if (result.why) { say({ them: result.why, cannot: result.cannot, failed: true }); return result; }
    const proposal = { before, result, text, hand, token };
    if (hand) return persist(proposal);
    setPending(proposal);
    return result;
  };

  const undo = async () => {
    if (!p || working.current || pending) return;
    const token = ++at.current;
    setWorking(true, '撤回中…');
    const r = await lockEdits(p.game, () => token === at.current ? undoLast(store, p.game, base.current) : { why: conflict });
    if (token !== at.current) return;
    setWorking(false);
    if (r.why) { say({ them: r.why, failed: true }); return; }
    say({ them: [`撤销了“${r.text}”`], undone: true });
    setRev((x) => x + 1); await sync(p);
  };

  const brief = async (text) => {
    if (!p || working.current || pending) return { why: '请先完成当前修改' };
    const before = base.current;
    const token = ++at.current;
    setWorking(true, '保存创作方向…');
    const r = before || await snapshotFor(p);
    if (token !== at.current) return { why: conflict };
    if (r.why) { setWorking(false); return r; }
    const e = { v: 1, history: [], ...before, game: r.game, brief: text.trim().slice(0, 800) };
    const kept = await lockEdits(p.game, () => token === at.current ? commitEdits(store, p.game, before, e) : { why: conflict });
    if (token !== at.current) return { why: conflict };
    setWorking(false);
    if (!kept.why) { show(readEdits(store, p.game), live); say({ them: '已更新创作方向，下次修改会一起参考。游戏内容没有变。' }); }
    return kept;
  };

  const current = slot === p?.game;
  return { live: current ? live : null, history: current && edits?.history || [], direction: current && edits?.brief || '',
    firstActivity: current && edits?.firstReport?.activity,
    opening: !current || busy, first: current && edits?.firstReport ? edits.earlier?.[0]?.said : null,
    initialReview: current && build && edits?.work?.build === build && !edits.history?.length && edits.earlier?.length === 1
      ? edits.firstReport?.experience : null,
    talk: current ? talk : [], busy, step, rev, activity, undo, brief,
    pending: pending?.result, accept: () => !working.current && pending && persist(pending),
    cancel: () => { setPending(null); say({ them: '已取消，原版没动。' }); },
    send: (text, opts) => run(text, null, opts), keep: (changes, text) => run(text, changes) };
}
