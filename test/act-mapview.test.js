// The minimap and the next-thing line as the page draws them (样板关 SP.13), with a stand-in for the
// browser's document and canvas (none here): the line shows the next thing's words, how far it is and an
// arrow turned toward it; the minimap draws the hero, the people and the red target; M's map draws names.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buildLevel } from '../src/act/level.js';
import { createWorld } from '../src/act/world.js';
import { nextThing } from '../src/act/guide.js';

// a canvas context that records what is drawn
const ctx2d = () => {
  const calls = [];
  return new Proxy({ calls }, { get: (t, k) => (k in t ? t[k] : (...a) => { calls.push([k, ...a]); }), set: (t, k, v) => { t[k] = v; calls.push(['set', k, v]); return true; } });
};
function fakeDom() {
  const made = [];
  const node = (tag) => {
    const n = { tag, className: '', style: {}, hidden: false, children: [], textContent: '', listeners: {}, width: 0, height: 0,
      appendChild(c) { this.children.push(c); return c; }, addEventListener(t, f) { this.listeners[t] = f; },
      set innerHTML(h) { this._html = h; this.children = [...h.matchAll(/<span class="(\w+)">/g)].map((m) => ({ ...node('span'), className: m[1] })); },
      get innerHTML() { return this._html; } };
    if (tag === 'canvas') { const c = ctx2d(); n.getContext = () => c; n.ctx = c; }
    made.push(n); return n;
  };
  globalThis.document = { createElement: node, body: node('body') };
  globalThis.ImageData = class { constructor(d, w, h) { Object.assign(this, { data: d, width: w, height: h }); } };
  globalThis.performance ??= { now: () => 0 };
  globalThis.innerWidth = 1200; globalThis.innerHeight = 800; globalThis.devicePixelRatio = 1;
  return made;
}

test('mapview: the next thing\'s line, the minimap and the map show what the guide says', async () => {
  const made = fakeDom();
  const { createMapView } = await import('../src/act/mapview.js');
  const HARBOR = JSON.parse(fs.readFileSync(new URL('../src/act/levels/harbor.json', import.meta.url)));
  const level = buildLevel(HARBOR, { phase: 'day' });
  const world = createWorld({ items: HARBOR.items, quests: HARBOR.quests, phase: 'day' });
  const mv = createMapView(level);
  const next = nextThing({ level, world, quests: HARBOR.quests });
  const feet = [...level.spawn];
  mv.update({ feet, yaw: 0, camYaw: 0, next, spots: level.spots.map((s) => ({ kind: s.kind, at: s.at })), foes: [] });
  const goal = made.find((n) => n.className === 'hud goal');
  const [arrow, text, far] = goal.children;
  assert.equal(goal.hidden, false);
  assert.equal(text.textContent, '找独眼老板娘接悬赏');
  const d = Math.hypot(next.at[0] - feet[0], next.at[2] - feet[2]);
  assert.equal(far.textContent, `${Math.round(d)} 米`);
  // the keeper is in the tavern on the west (-x) of the square: facing north (+z), the arrow leans right (three.js: +x is left)
  const rad = Number(arrow.style.transform.match(/rotate\((-?[\d.]+)rad\)/)[1]);
  assert.ok(next.at[0] < feet[0] && rad > 0 && rad < Math.PI, `the arrow turns right toward the tavern (${arrow.style.transform})`);
  const mini = made.find((n) => n.className === 'hud minimap');
  const drawn = mini.ctx.calls;
  assert.ok(drawn.some((c) => c[0] === 'drawImage'), 'the minimap draws the island');
  assert.ok(drawn.some((c) => c[0] === 'set' && c[1] === 'fillStyle' && c[2] === '#b48ad8'), 'people are on it');
  assert.ok(drawn.some((c) => c[0] === 'set' && c[1] === 'fillStyle' && c[2] === '#e6281e'), 'the next thing is marked red');
  // M: the whole map with the places' names
  mv.toggle(true);
  const big = made.find((n) => n.tag === 'canvas' && n !== mini && n.ctx.calls.some((c) => c[0] === 'fillText'));
  assert.ok(big, 'the map is drawn with names');
  assert.ok(big.ctx.calls.some((c) => c[0] === 'fillText' && c[1] === '独眼酒馆'));
  assert.equal(mv.open, true); mv.toggle(false); assert.equal(mv.open, false);
});
