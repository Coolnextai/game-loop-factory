// The studio's chat with the game (plan SU.2): the same sentences, the same save and the same undo as the
// chat inside the game (src/act/remake.js, edit.js): what one changes, the other sees. The model, the checks
// and the solver run in a worker (remake.worker.js); here the page keeps the save in the browser and the
// canvas of the changed game beside it, so an undo or a visit later shows it without solving again.
import { useCallback, useEffect, useRef, useState } from 'react';
import { readEdits, undoLast } from '../../src/act/edit.js';

let store = null; try { store = localStorage; } catch { /* no save on this device */ }
const KEY = 'glf-deepseek-key'; // the game's own: one key for both chats, kept in this browser only
export const keyStore = {
  get: () => { try { return store?.getItem(KEY) || ''; } catch { return ''; } },
  set: (k) => { try { if (k) store.setItem(KEY, k); else store.removeItem(KEY); } catch { /* */ } },
};
// the canvas of each version of a changed game, by how many sentences it has (a few kept)
const viewKey = (game) => `glf-studio:${game}`;
const readViews = (game) => { try { return JSON.parse(store?.getItem(viewKey(game)) || '{}'); } catch { return {}; } };
const keepView = (game, n, project) => {
  const v = readViews(game); v[n] = project;
  const ns = Object.keys(v).map(Number).sort((a, b) => b - a);
  for (const x of ns.slice(4)) delete v[x];
  try { store?.setItem(viewKey(game), JSON.stringify(v)); } catch { /* full: shown again by solving */ }
};

let worker = null; let seq = 0;
const waiting = new Map();
function call(msg, onStep) {
  worker ||= Object.assign(new Worker('studio-remake.js', { type: 'module' }), {
    onmessage: (e) => { const w = waiting.get(e.data.id); if (!w) return; if (e.data.step) w.onStep(e.data.step); else { waiting.delete(e.data.id); w.done(e.data.done); } },
    onerror: (e) => { for (const [id, w] of waiting) { waiting.delete(id); w.done({ why: `没改：后台出错了（${e.message || '读不到 studio-remake.js'}）`, cannot: [] }); } },
  });
  const id = ++seq;
  return new Promise((done) => { waiting.set(id, { done, onStep }); worker.postMessage({ id, ...msg }); });
}

/** What the game can be set to, from its components' declarations (SU.12), as the chat and the hand edits left it. */
export const configFor = (p) => call({ type: 'config', project: p.id, edits: readEdits(store, p.game) }, () => {});
/** What hand changes would do, without the solver: { said } or { why }. Quick (no play-through). */
export const dryRun = (p, changes) => call({ type: 'dry', project: p.id, edits: readEdits(store, p.game), changes }, () => {});

/**
 * For the project open now: { live, history, talk, busy, step, send(text), undo() }. live: the canvas of the
 * game as the chat changed it (null: as built); talk: this visit's messages; rev: goes up each change (the
 * whitebox reloads).
 */
export function useChat(p) {
  const [history, setHistory] = useState([]);
  const [live, setLive] = useState(null);
  const [talk, setTalk] = useState([]);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState('');
  const [rev, setRev] = useState(0);
  const at = useRef(p?.id);
  const say = (x) => setTalk((t) => [...t, x]);

  // the game as it was left (here, or by the chat inside the game): its canvas kept, or worked out again
  const sync = useCallback(async (project) => {
    const e = readEdits(store, project.game);
    const h = e?.history || [];
    setHistory(h);
    if (!h.length) { setLive(null); return; }
    const kept = readViews(project.game)[h.length];
    if (kept) { setLive(kept); return; }
    setLive(null); setBusy(true); setStep('这个游戏在别处改过，重新检查和求解…');
    const r = await call({ type: 'project', project: project.id, edits: e }, setStep);
    if (at.current !== project.id) return;
    setBusy(false); setStep('');
    if (r.project) { keepView(project.game, h.length, r.project); setLive(r.project); } else say({ them: r.why });
  }, []);
  useEffect(() => { if (!p) return; at.current = p.id; setTalk([]); sync(p); }, [p, sync]);

  // again: the sentence said before the key was asked for, sent once the key is in (not said a second time)
  const send = useCallback(async (text, { again = false } = {}) => {
    if (!p || busy) return;
    if (!again) say({ me: text });
    const key = keyStore.get();
    if (!key) { say({ them: '改游戏要用模型（DeepSeek）。先在下面填你的 key：只存在这台设备的浏览器里，只发给 api.deepseek.com。填好就接着改这一句。', key: text }); return; }
    setBusy(true); setStep('问模型…');
    const r = await call({ type: 'remake', project: p.id, text, key, edits: readEdits(store, p.game) }, setStep);
    setBusy(false); setStep('');
    if (at.current !== p.id) return;
    if (r.why) { say({ them: r.why, cannot: r.cannot, failed: true }); return; }
    try { store.setItem(r.save[0], r.save[1]); } catch { say({ them: '改好了，但这个浏览器存不下（存储满了或者关掉了），刷新就没了。' }); }
    const h = readEdits(store, p.game)?.history || [];
    keepView(p.game, h.length, r.project);
    setHistory(h); setLive(r.project); setRev((x) => x + 1);
    say({ them: r.said, cannot: r.cannot, done: r.project.solve });
  }, [p, busy]);

  const undo = useCallback(async () => {
    if (!p || busy) return;
    const r = undoLast(store, p.game);
    if (r.why) { say({ them: r.why }); return; }
    say({ them: [`撤销了“${r.text}”：${r.said.join('；')}`], undone: true });
    setRev((x) => x + 1);
    await sync(p);
  }, [p, busy, sync]);

  // hand changes from the 配置 page (SU.6, SU.12): checked, solved and kept like a sentence; the chat says what changed
  const keep = useCallback(async (changes, text) => {
    if (!p || busy) return { why: '正在改别的，等一下' };
    setBusy(true); setStep('检查改了以后还能不能通关（要十几秒）…');
    const r = await call({ type: 'keep', project: p.id, edits: readEdits(store, p.game), changes, text }, setStep);
    setBusy(false); setStep('');
    if (at.current !== p.id) return r;
    if (r.why) { say({ them: `手改没存：${r.why}`, failed: true }); return r; }
    try { store.setItem(r.save[0], r.save[1]); } catch { say({ them: '改好了，但这个浏览器存不下（存储满了或者关掉了），刷新就没了。' }); }
    const h = readEdits(store, p.game)?.history || [];
    keepView(p.game, h.length, r.project);
    setHistory(h); setLive(r.project); setRev((x) => x + 1);
    say({ me: text }); say({ them: r.said, cannot: [], done: r.project.solve });
    return r;
  }, [p, busy]);

  return { live, history, talk, busy, step, rev, send, undo, keep };
}
