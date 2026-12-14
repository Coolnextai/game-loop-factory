// The wish service: what the web page and the CLI call.
//   create(text)        a new game from one sentence           -> wish (job starts in the background)
//   revise(id, text)    change that game with another sentence -> wish
//   retry(id)           try a wish that has no playable version again
//   get(id) / list() / events(id) / wait(id) / on(listener) / buildDir(id, v)
// One job per wish at a time; at most `concurrency` jobs run at once, the rest
// wait in a queue. A job that succeeds becomes version N of the wish: a commit
// tagged wish/vN in its project and a build a player can open. A job that fails
// leaves the last version as it was.
import { EventEmitter } from 'node:events';
import { existsSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createWishStore } from './store.js';
import { runWishJob } from './pipeline.js';
import { getFamily, pickFamily } from '../families/index.js';
import * as git from '../core/git.js';
import { GlfError } from '../core/util.js';

export const MAX_WISH_CHARS = 500;
const BUSY = new Set(['queued', 'working']);

function alive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

function cleanText(text) {
  const t = typeof text === 'string' ? text.trim() : '';
  if (!t) throw new GlfError('EMPTY_WISH', '愿望是空的：用一句话说想玩什么');
  if (t.length > MAX_WISH_CHARS) throw new GlfError('WISH_TOO_LONG', `愿望太长了（${t.length} 字，最多 ${MAX_WISH_CHARS}）`);
  return t;
}

/**
 * @param {object} o
 * @param {string} o.home            folder that holds the wishes
 * @param {object} o.provider        model provider (src/providers)
 * @param {number} [o.attempts=3]    model answers per job before giving up
 * @param {boolean} [o.browser=true] run the Chromium gate
 * @param {number} [o.concurrency=2] jobs running at once
 */
export function createWishService({ home, provider, attempts = 3, browser = true, concurrency = 2, family: defaultFamily }) {
  const store = createWishStore(home);
  const bus = new EventEmitter();
  const jobs = new Map(); // id -> promise of the running job (this process)
  const chains = new Map(); // id -> tail of the serialized updates
  let active = 0;
  const waiting = [];

  const acquire = () => new Promise((resolve) => {
    const go = () => { active++; resolve(); };
    if (active < concurrency) go(); else waiting.push(go);
  });
  const release = () => { active--; const go = waiting.shift(); if (go) go(); };

  // every change to one wish goes through here, one at a time
  function serial(id, fn) {
    const next = (chains.get(id) || Promise.resolve()).then(fn);
    chains.set(id, next.catch(() => {}));
    return next;
  }
  const update = (id, fn) => serial(id, async () => {
    const w = await store.get(id);
    await fn(w);
    return store.save(w);
  });
  const emit = (id, event) => serial(id, async () => {
    const e = await store.appendEvent(id, event);
    if (event.type === 'stage') {
      const w = await store.get(id);
      if (w.job) { w.job.stage = event.stage; w.job.attempt = event.attempt; await store.save(w); }
    }
    bus.emit('event', id, e);
    return e;
  });

  // a job recorded as running whose process is gone was interrupted
  async function settle(w) {
    if (!w || !BUSY.has(w.status) || jobs.has(w.id)) return w;
    if (w.job?.pid && w.job.pid !== process.pid && alive(w.job.pid)) return w;
    const job = w.job;
    const fixed = await update(w.id, (x) => {
      x.status = x.current ? 'ready' : 'failed';
      x.error = { kind: job?.kind, text: job?.text, problems: ['interrupted: the process running this job stopped'], at: new Date().toISOString() };
      x.job = null;
    });
    await emit(w.id, { type: 'failed', kind: job?.kind, problems: fixed.error.problems });
    return fixed;
  }

  // the designs of the latest games of the same family (adventure3d keeps game/design.json)
  async function otherDesigns(wish, most = 6) {
    const out = [];
    for (const w of await store.list()) {
      if (out.length >= most) break;
      if (w.id === wish.id || w.family !== wish.family || !w.current) continue;
      try { out.push(JSON.parse(await fs.readFile(path.join(store.projectDir(w.id), 'game', 'design.json'), 'utf8'))); } catch { /* not a staged family */ }
    }
    return out;
  }

  async function runJob(id, kind, text, extra) {
    await emit(id, { type: 'wish', kind, text, ...extra });
    let wish = await update(id, (w) => {
      w.status = 'queued';
      w.error = null;
      w.job = { kind, text, stage: 'queued', attempt: 0, pid: process.pid, startedAt: new Date().toISOString() };
    });
    await acquire();
    const t0 = Date.now();
    try {
      wish = await update(id, (w) => { w.status = 'working'; });
      const family = getFamily(wish.family);
      const projectDir = store.projectDir(id);
      if (!existsSync(projectDir)) await family.initGameProject(projectDir, wish.text);
      const current = wish.current ? await family.readCurrentAnswer(projectDir) : null;
      // what the current version measured: a change is judged against it (src/core/expect.js)
      if (current) current.check = wish.versions.find((v) => v.v === wish.current)?.check || null;
      // a new game is told what the other games already are, so it is not one of them again
      const others = current ? [] : await otherDesigns(wish);
      const r = await runWishJob({
        family, provider, projectDir, text,
        history: wish.versions.map((v) => v.text),
        current, others, attempts, browser,
        emit: (e) => { emit(id, e).catch(() => {}); },
      });
      if (r.ok) {
        const v = wish.versions.length + 1;
        const subject = `wish v${v}: ${text.replace(/\s+/g, ' ').slice(0, 60)}`;
        const commit = git.commitAll(projectDir, `${subject}\n\n${text}`) || git.headCommit(projectDir);
        git.tag(projectDir, `wish/v${v}`, text);
        const version = {
          v, kind, text, at: new Date().toISOString(), tag: `wish/v${v}`, commit,
          title: r.answer.title, controls: r.answer.controls,
          build: { id: r.candidate.id, dir: path.relative(store.dirOf(id), r.candidate.dir) },
          attempts: r.attempts.length, cost: r.cost, currency: r.currency,
          seconds: Math.round((Date.now() - t0) / 100) / 10,
          fixes: r.attempts.flatMap((a) => a.fixes || []),
          check: r.check || { reference: r.metrics?.reference?.winRate, weak: r.metrics?.weak?.winRate, idle: r.metrics?.idle?.winRate },
          // what the change said it would move and did not (the version works; the rest did not take)
          ...(r.unmet?.length ? { unmet: r.unmet } : {}),
        };
        wish = await update(id, (w) => {
          w.versions.push(version);
          w.current = v;
          w.status = 'ready';
          w.job = null;
          w.error = null;
        });
        await emit(id, { type: 'ready', kind, v, title: version.title, ...(version.unmet ? { unmet: version.unmet } : {}) });
      } else {
        wish = await update(id, (w) => {
          w.status = w.current ? 'ready' : 'failed';
          w.job = null;
          w.error = { kind, text, problems: r.problems.slice(0, 12), attempts: r.attempts.length, cost: r.cost, at: new Date().toISOString() };
        });
        await emit(id, { type: 'failed', kind, problems: wish.error.problems });
      }
    } catch (e) {
      wish = await update(id, (w) => {
        w.status = w.current ? 'ready' : 'failed';
        w.job = null;
        w.error = { kind, text, problems: [`internal: ${e.message}`], at: new Date().toISOString() };
      });
      await emit(id, { type: 'failed', kind, problems: wish.error.problems });
    } finally {
      release();
    }
    return wish;
  }

  // sets jobs[id] synchronously, so a second request for the same wish sees it
  function start(id, kind, text, extra = {}) {
    const p = runJob(id, kind, text, extra)
      .catch((e) => { bus.emit('job-error', id, e); return null; })
      .finally(() => jobs.delete(id));
    jobs.set(id, p);
    return p;
  }

  async function mustGet(id) {
    const w = await settle(await store.get(id));
    if (!w) throw new GlfError('WISH_NOT_FOUND', `没有这个愿望：${id}`);
    return w;
  }

  function mustBeIdle(w) {
    if (jobs.has(w.id) || BUSY.has(w.status)) throw new GlfError('WISH_BUSY', '这个游戏正在生成，等它好了再许下一个愿');
  }

  return {
    store,
    home: store.root,

    /** opts.family: the game family to make it with (default: the service's, else the registry default). */
    async create(text, opts = {}) {
      const t = cleanText(text);
      const family = pickFamily(t, opts.family || defaultFamily);
      // the job is marked with this process from the start, so another process
      // reading the folder does not take the new wish for an interrupted one
      const job = { kind: 'create', text: t, stage: 'queued', attempt: 0, pid: process.pid, startedAt: new Date().toISOString() };
      const wish = await store.create({ text: t, family, job });
      start(wish.id, 'create', t);
      return wish;
    },

    async revise(id, text) {
      const t = cleanText(text);
      const w = await mustGet(id);
      mustBeIdle(w);
      if (!w.current) throw new GlfError('NO_VERSION', '这个愿望还没有能玩的版本：先“再试一次”，或者重新许一个愿');
      start(id, 'revise', t);
      return { ...w, status: 'queued' };
    },

    async retry(id) {
      const w = await mustGet(id);
      mustBeIdle(w);
      if (w.current) throw new GlfError('HAS_VERSION', '这个游戏已经能玩了：想改它就再许一个愿');
      start(id, 'create', w.text, { retry: true });
      return { ...w, status: 'queued', error: null };
    },

    get: async (id) => settle(await store.get(id)),
    async list() {
      const all = await store.list();
      return Promise.all(all.map(settle));
    },
    events: (id, opts) => store.events(id, opts),

    /** Resolves with the wish once its job (if any, in this process) has ended. */
    async wait(id) {
      await jobs.get(id);
      return mustGet(id);
    },

    /** listener(id, event) for every event of every wish; returns an unsubscribe function. */
    on(listener) {
      bus.on('event', listener);
      return () => bus.off('event', listener);
    },

    /** Absolute folder of version v's build, or null if it is gone. */
    async buildDir(id, v) {
      const w = await store.get(id);
      const ver = w?.versions.find((x) => x.v === Number(v));
      if (!ver) return null;
      const dir = path.join(store.dirOf(id), ver.build.dir);
      return existsSync(path.join(dir, 'index.html')) ? dir : null;
    },

    /** Resolves once every running job of this process has ended. */
    async idle() {
      while (jobs.size) await Promise.allSettled([...jobs.values()]);
    },
  };
}
