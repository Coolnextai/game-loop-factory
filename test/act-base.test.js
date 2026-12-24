// The studio's 底座 page (plan SU.5): every list of the base is shown, read from the list itself, with the
// list's own check, what stands in for something missing, and the places that use it. A list added to
// base.js shows up there with no page code.
import test from 'node:test';
import assert from 'node:assert/strict';
import { baseData } from '../scripts/base-data.mjs';
import { LISTS } from '../platform/src/base.js';
import { BODIES } from '../src/act/bodies.js';
import { WEAPONS, FOES } from '../src/act/combat.js';
import { ACTIONS } from '../src/act/actions.js';
import { MOVES } from '../src/act/moves.js';
import { PROPS } from '../src/act/props.js';
import { MODS } from '../src/act/mods/index.js';

const cat = baseData();
const list = (id) => cat.lists.find((l) => l.id === id);

test('every registered list is in the catalog, each row with the list\'s columns', () => {
  assert.deepEqual(cat.lists.map((l) => l.id), LISTS.map((l) => l.id));
  for (const L of cat.lists) {
    assert.ok(L.name && L.file && L.about && L.cols.length, `${L.id} says what it is`);
    assert.equal(L.counts.rows, L.rows.length);
    for (const r of L.rows) {
      assert.ok(r.id && r.name, `${L.id}: a row has an id and a name`);
      for (const c of L.cols) assert.ok(c.k in r.cells, `${L.id}/${r.id}: cell ${c.k}`);
      assert.ok(Array.isArray(r.uses));
    }
    assert.equal(new Set(L.rows.map((r) => r.id)).size, L.rows.length, `${L.id}: row ids are unique`);
  }
  assert.ok(JSON.stringify(cat).length < 200_000, 'small enough to load on a phone');
});

test('the rows are the lists themselves, not typed in', () => {
  assert.equal(list('keys').rows.length, ACTIONS.length);
  assert.equal(list('bodies').rows.length, Object.keys(BODIES).length);
  assert.equal(list('states').rows.length, Object.values(BODIES).reduce((a, b) => a + Object.keys(b.states).length, 0));
  assert.equal(list('weapons').rows.length, Object.keys(WEAPONS).length);
  assert.equal(list('foes').rows.length, Object.keys(FOES).length);
  assert.equal(list('moves').rows.length, MOVES.length);
  assert.equal(list('props').rows.length, Object.keys(PROPS).length);
  assert.equal(list('mods').rows.length, MODS.length);
  // the attack key says what it does with a gun in hand (SR.2)
  const gun = list('keys').rows.find((r) => r.raw.when?.includes('handAims'));
  assert.match(gun.cells.when, /瞄准/);
  assert.equal(gun.cells.key, '左键');
});

test('what stands in for something missing is marked, and the checks are the lists\' own', () => {
  // the dog moves by code, the man by clips from the library
  const st = list('states').rows;
  assert.ok(st.filter((r) => r.raw.body === 'dog').every((r) => r.tag === '程序'));
  assert.ok(st.filter((r) => r.raw.body === 'man').every((r) => !r.tag && r.cells.from === '片段库'));
  // a prop with no model is the whitebox; the tree has one (assets/manifest.json)
  const props = list('props').rows;
  assert.equal(props.find((r) => r.id === 'tree').cells.model, 'assets/tree.gltf');
  assert.ok(props.filter((r) => r.id !== 'tree').every((r) => r.tag === '白模'));
  // the screens are not a list yet: said so (SU.8), with the hard-coded values counted
  assert.ok(list('ui').rows.length > 0 && list('ui').rows.every((r) => r.tag === '还不是清单'));
  assert.match(list('ui').rows.find((r) => r.id === 'style.css').cells.colors, /^[1-9]\d* 处$/);
  // the modules do not yet say where they hang on the skeleton (SC.14)
  assert.ok(list('mods').rows.every((r) => r.tag === '没声明'));
  for (const L of cat.lists) assert.deepEqual(L.issues, [], `${L.id}: its check passes on main`);
});

test('who uses what: the places whose data names it, the tries that open a module', () => {
  assert.ok(list('weapons').rows.find((r) => r.id === 'cutlass').uses.includes('外港岛'));
  assert.ok(list('foes').rows.find((r) => r.id === 'blacksail').uses.includes('黑帆旗舰'));
  const hook = list('mods').rows.find((r) => r.id === 'hook');
  assert.ok(hook.uses.includes('外港岛') && hook.uses.includes('测试场'));
  assert.ok(list('mods').rows.find((r) => r.id === 'waves').uses.includes('单独玩「守城」'));
  // every clip a body's state names is shown as used there; the unused ones are marked
  const clips = list('clips').rows;
  assert.match(clips.find((r) => r.id === 'Idle_Loop').cells.used, /人·站着/);
  assert.match(clips.find((r) => r.id === 'Pistol_Shoot').cells.used, /figure\.js/);
  assert.ok(clips.filter((r) => r.tag === '没用上').every((r) => r.cells.used === '—'));
  // a move opens in the move bench
  assert.equal(list('moves').bench['gun-aim'], 'act/?moves=gun-aim');
});
