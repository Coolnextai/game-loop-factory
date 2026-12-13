// The phone's buttons (样板关 SP.18): laid out from the page's own style sheet on phone screens, upright
// and sideways, every touch button is on the screen, none covers another, none sits over the hero in the
// middle of the screen or over what is ahead of it, and none covers the minimap, the next-thing line or
// the corner panels (the great powers' two buttons too, 样板关 SP.17). The quick weapon swap: V (换武器) takes up the next weapon in the bag, round them all.
// (No browser here: the boxes are worked out from style.css as a browser would place them.)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createWorld, startMeta } from '../src/act/world.js';

const css = fs.readFileSync(new URL('../src/act/style.css', import.meta.url), 'utf8');
// the declarations of a rule by its exact selector, as a touch screen W wide sees them: the rule outside
// any @media, then the @media blocks that hold there ((pointer: coarse), (max-width: N) with W <= N)
const decls = (body) => Object.fromEntries(body.split(';').map((d) => d.split(':').map((x) => x.trim())).filter((d) => d[0] && /px$/.test(d[1] || '')).map(([k, v]) => [k, parseFloat(v)]));
const find = (text, sel) => { const m = new RegExp(`(^|[\\n{}])\\s*${sel.replace(/[.[\]]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(text); return m ? decls(m[2]) : {}; };
const medias = [...css.matchAll(/@media([^{]*)\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)].map((m) => ({ cond: m[1], body: m[2] }));
const flat = css.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, '');
const holds = (cond, W) => cond.split(/,/).some((alt) => [...alt.matchAll(/\(([^)]*)\)/g)].every(([, f]) => {
  const [k, v] = f.split(':').map((x) => x.trim());
  if (k === 'pointer') return v === 'coarse';
  if (k === 'max-width') return W <= parseFloat(v);
  return false;
}));
const rule = (sel, W = 9999) => Object.assign({}, find(flat, sel), ...medias.filter((m) => holds(m.cond, W)).map((m) => find(m.body, sel)));
const KINDS = ['attack', 'jump', 'roll', 'guard', 'crouch', 'lock', 'hook', 'talk', 'bag', 'swap', 'power', 'slow'];
const boxOf = (r, W, H) => {
  const x = r.right != null ? W - r.right - r.width : r.left;
  const y = r.top != null ? r.top : H - r.bottom - r.height;
  return { x, y, w: r.width, h: r.height };
};
const buttons = (W, H) => KINDS.map((k) => {
  const own = rule(`.touch-btn.${k}`, W);
  const r = { ...rule('.touch-btn', W), ...own };
  if (own.top != null) delete r.bottom; // "bottom: auto" in its own rule
  return { k, ...boxOf(r, W, H) };
});
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

test('touch layout: the style sheet is read as a phone sees it (an upright phone moves the hook up the edge)', () => {
  const hookAt = (W, H) => buttons(W, H).find((b) => b.k === 'hook');
  assert.deepEqual(hookAt(844, 390), { k: 'hook', x: 844 - 116 - 56, y: 390 - 166 - 56, w: 56, h: 56 });
  assert.deepEqual(hookAt(390, 844), { k: 'hook', x: 390 - 26 - 56, y: 844 - 246 - 56, w: 56, h: 56 });
  assert.equal(buttons(390, 844).find((b) => b.k === 'bag').y, 54);
});

test('touch layout: every button on screen, none over another, none over the middle or the minimap', () => {
  for (const [W, H] of [[844, 390], [667, 375], [390, 844], [360, 740]]) {
    const bs = buttons(W, H);
    assert.equal(bs.length, KINDS.length);
    for (const b of bs) {
      assert.ok(b.w > 40 && b.h > 40, `${b.k}: big enough for a thumb`);
      assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= W && b.y + b.h <= H, `${b.k} off the ${W}x${H} screen: ${JSON.stringify(b)}`);
    }
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) assert.ok(!hit(bs[i], bs[j]), `${W}x${H}: ${bs[i].k} covers ${bs[j].k}`);
    // the hero stands in the middle, a little low; what is ahead is above and around it
    const hero = { x: W * 0.4, y: H * 0.3, w: W * 0.2, h: H * 0.42 };
    const ahead = { x: W * 0.3, y: H * 0.15, w: W * 0.4, h: H * 0.35 };
    const minimap = { x: 10, y: 54, w: 120, h: 120 }; // mapview.js on a touch screen: 120px, top-left under the stats
    // the next-thing line: centred at the top; on an upright phone, under the minimap across the screen
    const goal = W > 600 ? { x: W / 2 - 150, y: 40, w: 300, h: 30 } : { x: 10, y: 182, w: W - 20, h: 48 };
    const corner = { x: W - 170, y: 10, w: 160, h: 38 }; // the places list, folded
    for (const b of bs) {
      assert.ok(!hit(b, hero), `${W}x${H}: ${b.k} over the hero`);
      assert.ok(!hit(b, ahead), `${W}x${H}: ${b.k} over what is ahead`);
      assert.ok(!hit(b, minimap), `${W}x${H}: ${b.k} over the minimap`);
      assert.ok(!hit(b, goal), `${W}x${H}: ${b.k} over the next-thing line`);
      assert.ok(!hit(b, corner), `${W}x${H}: ${b.k} over the places list`);
    }
  }
});

test('touch layout: the weapon swap goes round the weapons in the bag; the worn one is never lost', () => {
  const items = JSON.parse(fs.readFileSync(new URL('../src/act/levels/harbor.json', import.meta.url))).items;
  const world = createWorld({ meta: startMeta({ start: { equip: { weapon: 'cutlass' } } }), items });
  assert.equal(world.equip.spareWeapon(), null, 'nothing to swap to yet');
  assert.equal(world.equip.swapWeapon(), null);
  world.bag.give('musket'); world.bag.give('spear'); world.bag.give('potion', 2);
  const seen = [world.equip.slots.weapon];
  for (let i = 0; i < 3; i++) seen.push(world.equip.swapWeapon());
  assert.deepEqual(seen, ['cutlass', 'musket', 'spear', 'cutlass'], 'round all three and back');
  assert.equal(world.bag.count('musket') + world.bag.count('spear') + world.bag.count('cutlass'), 2, 'two in the bag, one in the hand');
  assert.equal(world.bag.count('potion'), 2);
});
