// SR.3 和人交互 (docs/26 §2): the weapon away, 对准 held on a person in front shows what can be done to them;
// F does the picked one, the wheel moves the pick; a far person with a routine can be called to stop.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';

await R.init();
const HARBOR = JSON.parse(fs.readFileSync(new URL('../src/act/levels/harbor.json', import.meta.url)));
const go = (x, z) => (t, ch) => { const dx = x - ch.feet[0]; const dz = z - ch.feet[2]; const d = Math.hypot(dx, dz); return d < 0.3 ? {} : { move: [dx / d, dz / d] }; };
function route(sc, pts, near = 0.8) {
  for (const [x, z] of pts) {
    let t = 0;
    while (Math.hypot(sc.ch.feet[0] - x, sc.ch.feet[2] - z) > near && t < 40) { run(sc, 0.25, go(x, z)); t += 0.25; }
    if (Math.hypot(sc.ch.feet[0] - x, sc.ch.feet[2] - z) > near) return `stuck before ${x},${z}`;
  }
  return null;
}
const mod = (sc, id) => sc.mods.find((m) => m.id === id);
const yawTo = (sc, at) => Math.atan2(at[0] - sc.ch.feet[0], at[2] - sc.ch.feet[2]);
// holds 对准 looking at a spot; extra: more input this step
const aimAt = (sc, at, extra = {}) => (t) => ({ lock: true, camYaw: yawTo(sc, at), ...extra });
const names = (f) => f.options.map((o) => o.name);

function standBy(id, [x, z]) {
  const sc = makeScene(R, HARBOR, { combat: false });
  assert.equal(route(sc, [[0, -44], [x, z]], 0.5), null, `walk to ${id}`);
  return sc;
}
const GROCER = [14, 0, -38];
const KEEPER = [-14, 0, -40];

test('对准 a merchant: 买 卖 说话 打招呼; F on 买 opens the buying side', () => {
  const sc = standBy('grocer', [12.5, -40]);
  const pm = mod(sc, 'people');
  run(sc, 0.2, aimAt(sc, GROCER));
  const f = pm.readout().focus;
  assert.ok(f, 'a focus');
  assert.equal(f.id, 'grocer');
  assert.deepEqual(names(f), ['买', '卖', '说话', '打招呼']);
  assert.equal(f.pick, 0);
  assert.equal(pm.act(), '买');
  const tr = run(sc, 0.1, (t) => ({ lock: true, camYaw: yawTo(sc, GROCER), talk: t < 0.05 }));
  const ev = tr.flatMap((s) => s.mods || []).filter((e) => e.type === 'shop');
  assert.equal(ev.length, 1);
  assert.equal(ev[0].mode, 'buy');
  // the wheel moves the pick: one on is 卖
  run(sc, 1 / 60, aimAt(sc, GROCER, { optMove: 1 }));
  assert.equal(pm.readout().focus.pick, 1);
  const tr2 = run(sc, 1 / 60, aimAt(sc, GROCER, { optPick: 1 }));
  assert.equal(tr2.flatMap((s) => s.mods || []).find((e) => e.type === 'shop')?.mode, 'sell');
  // let go of 对准: the list goes
  run(sc, 0.1, () => ({}));
  assert.equal(pm.readout().focus, null);
});

test('对准 the tavern keeper: 问活 is on her list', () => {
  const sc = standBy('keeper', [-12, -42]);
  const pm = mod(sc, 'people');
  run(sc, 0.2, aimAt(sc, KEEPER));
  const f = pm.readout().focus;
  assert.equal(f?.id, 'keeper');
  assert.ok(names(f).includes('问活'));
  assert.ok(names(f).includes('打招呼'));
});

test('打招呼: one line, the person nods, and nothing is bought or asked', () => {
  const sc = standBy('grocer', [12.5, -40]);
  const pm = mod(sc, 'people');
  run(sc, 0.2, aimAt(sc, GROCER));
  const k = names(pm.readout().focus).indexOf('打招呼');
  const tr = run(sc, 0.1, aimAt(sc, GROCER, { optPick: k }));
  const ev = tr.flatMap((s) => s.mods || []);
  assert.ok(ev.some((e) => e.type === 'greet' && e.id === 'grocer'));
  assert.ok(!ev.some((e) => e.type === 'shop' || e.type === 'quests'));
  assert.equal(pm.readout().open?.id, 'grocer');
  assert.equal(pm.readout().open?.n, 1);
  assert.equal(pm.shapes().find((s) => s.id === 'grocer').reply, 'nod');
  assert.equal(pm.shapes().find((s) => s.id === 'grocer').focused, true);
  run(sc, 3, () => ({}));
  assert.equal(pm.readout().open, null, 'a greeting fades by itself');
});

test('a person far off with a routine: 叫住 stops them and they turn to the hero', () => {
  const sc = makeScene(R, HARBOR, { combat: false });
  run(sc, 0.5);
  const pm = mod(sc, 'people');
  // whoever walks a routine and is between optReach and focus m, in view
  const r = pm.readout();
  let who = null;
  for (const [id, w] of Object.entries(r.where)) {
    const d = Math.hypot(w.at[0] - sc.ch.feet[0], w.at[2] - sc.ch.feet[2]);
    if (d > 3.6 && d < 8.5) { who = id; break; }
  }
  if (!who) {
    // walk toward the porter until they are in that band
    const p = r.where.porter.at;
    for (let i = 0; i < 40 && !who; i++) {
      run(sc, 0.25, go(p[0], p[2]));
      const w = pm.readout().where.porter.at; const d = Math.hypot(w[0] - sc.ch.feet[0], w[2] - sc.ch.feet[2]);
      if (d > 3.6 && d < 8.5) who = 'porter';
    }
  }
  assert.ok(who, 'someone with a routine in the band');
  const here = () => pm.readout().where[who].at;
  run(sc, 1 / 60, (t) => ({ lock: true, camYaw: yawTo(sc, here()) }));
  const f = pm.readout().focus;
  assert.equal(f?.id, who);
  assert.equal(f.far, true);
  assert.deepEqual(names(f), ['叫住']);
  const tr = run(sc, 1 / 60, (t) => ({ lock: true, camYaw: yawTo(sc, here()), talk: true }));
  assert.ok(tr.flatMap((s) => s.mods || []).some((e) => e.type === 'call' && e.id === who));
  const a = [...here()];
  run(sc, 2, () => ({}));
  const b = here();
  assert.ok(Math.hypot(b[0] - a[0], b[2] - a[2]) < 0.05, `${who} stopped (moved ${Math.hypot(b[0] - a[0], b[2] - a[2]).toFixed(2)})`);
});

test('the weapon away and someone in front: 对准 picks the person and locks no foe', () => {
  const sc = makeScene(R, HARBOR, { combat: true });
  assert.equal(route(sc, [[0, -44], [12.5, -40]], 0.5), null);
  const pm = mod(sc, 'people');
  assert.ok(!sc.cb.hero.armed, 'the weapon starts away in town');
  run(sc, 0.2, aimAt(sc, GROCER));
  assert.equal(pm.readout().focus?.id, 'grocer');
  assert.equal(sc.cb.lock, null, 'no foe locked while a person is picked');
});
