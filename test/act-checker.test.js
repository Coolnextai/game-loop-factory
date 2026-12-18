// A worker can receive messages before the top-level await in its imported modules completes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checker, checkOnce } from '../platform/src/checker.js';

const fake = () => ({
  sent: [],
  postMessage(msg) { this.sent.push(msg); },
  receive(data) { this.onmessage({ data }); },
  terminate() { this.stopped = true; },
});

test('a first-map trial owns its worker, releases it on exit or success and ignores late results', async () => {
  const idle = fake(); const controller = new AbortController();
  const before = checkOnce(() => idle, { type: 'first' }, null, controller.signal);
  controller.abort(); idle.receive({ ready: true });
  assert.deepEqual(await before, { cancelled: true });
  assert.ok(idle.stopped); assert.equal(idle.sent.length, 0);
  const sim = fake(); const other = new AbortController();
  const during = checkOnce(() => sim, { type: 'first' }, () => other.abort(), other.signal);
  sim.receive({ ready: true }); sim.receive({ id: 1, step: '第一夜' }); sim.receive({ id: 1, done: 'too late' });
  assert.deepEqual(await during, { cancelled: true });
  assert.ok(sim.stopped);
  const good = fake(); const result = checkOnce(() => good, { type: 'first' });
  good.receive({ ready: true }); good.receive({ id: 1, done: 'map' });
  assert.equal(await result, 'map'); assert.ok(good.stopped);
});

test('studio waits for the listener, dispatches each queued request once and routes concurrent answers by id', async () => {
  const w = fake();
  const call = checker(() => w);
  const progress = [];
  const open = call({ type: 'project' }, (s) => progress.push(s));
  const controls = call({ type: 'config' });
  assert.deepEqual(w.sent, []);
  w.receive({ ready: true });
  w.receive({ ready: true });
  assert.deepEqual(w.sent.map((m) => m.type), ['project', 'config']);
  const [a, b] = w.sent;
  w.receive({ id: b.id, done: 'controls' });
  w.receive({ id: a.id, step: 'checking' });
  w.receive({ id: a.id, done: 'view' });
  assert.deepEqual(await Promise.all([open, controls]), ['view', 'controls']);
  assert.deepEqual(progress, ['checking']);
  const after = call({ type: 'dry' });
  assert.equal(w.sent[2].type, 'dry');
  w.receive({ id: w.sent[2].id, done: true });
  assert.equal(await after, true);
});

test('startup failure releases all requests, a later call uses a fresh worker and ignores the old one', async () => {
  const old = fake(); const fresh = fake();
  const call = checker(() => old.stopped ? fresh : old);
  const before = [call({ type: 'project' }), call({ type: 'config' })];
  old.onerror({ message: 'load failed' });
  for (const r of await Promise.all(before)) assert.match(r.why, /load failed/);
  const after = call({ type: 'first' });
  old.receive({ ready: true });
  old.onerror({ message: 'late' });
  assert.deepEqual(fresh.sent, []);
  fresh.receive({ ready: true });
  assert.equal(fresh.sent.length, 1);
  fresh.receive({ id: fresh.sent[0].id, done: 'ready' });
  assert.equal(await after, 'ready');
});

test('a stale cached module with no ready signal cannot leave opening a work pending forever', async () => {
  const w = fake();
  assert.match((await checker(() => w, 5)({ type: 'project' })).why, /启动超时/);
  assert.ok(w.stopped);
  assert.equal(w.sent.length, 0);
});
