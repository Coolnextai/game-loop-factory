// What a player sees from each view of the sample levels (样板关, SP.5): nobody can open the page here,
// so the camera's own rays are traced (scripts/act-trace.mjs --sight) and checked as a player would look:
// the camera is not inside something or staring into a wall, and the places the level points at are in sight.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const sight = (level, view, phase = 'day') => JSON.parse(execFileSync('node', ['scripts/act-trace.mjs', level, '--sight', `--view=${view}`, `--phase=${phase}`], { encoding: 'utf8' }));
const views = (level) => ['spawn', ...Object.keys(JSON.parse(fs.readFileSync(`src/act/levels/${level}.json`, 'utf8')).views || {})];
// the middle of the picture: columns 5..10, rows 3..5 of the 16 x 9 grid
const middle = (s) => s.hits.filter((h) => h.gx >= 5 && h.gx <= 10 && h.gy >= 3 && h.gy <= 5);
const median = (xs) => { const a = [...xs].sort((p, q) => p - q); return a[Math.floor(a.length / 2)]; };
const sees = (s, prefix) => s.hits.some((h) => h.what.startsWith(prefix));

for (const level of ['harbor', 'harbor-fort']) {
  test(`sight: every view of ${level} looks out over the place, not into a wall`, () => {
    for (const v of views(level)) {
      const s = sight(level, v);
      const m = middle(s);
      assert.ok(Math.min(...m.map((h) => h.t)) > 1.5, `${level} ${v}: the camera is inside or against ${m.find((h) => h.t <= 1.5)?.what}`);
      assert.ok(median(m.map((h) => h.t)) > 6, `${level} ${v}: the middle of the picture is ${median(m.map((h) => h.t))} m away (${m.map((h) => h.what).join(', ')})`);
    }
  });
}

test('sight: the harbor points the way (the fortress from the start, the lighthouse and the gate from their views)', () => {
  assert.ok(sees(sight('harbor', 'spawn'), 'fort'), 'the fortress is in sight from the start');
  assert.ok(sees(sight('harbor', 'light'), 'light'), 'the lighthouse view shows the lighthouse');
  assert.ok(sees(sight('harbor', 'fort'), 'fort'), 'the fortress view shows the fortress');
  // at night the same views still look out (the lamps do not stand in the way)
  for (const v of ['spawn', 'warehouse']) assert.ok(median(middle(sight('harbor', v, 'night')).map((h) => h.t)) > 6, `night ${v}`);
});
