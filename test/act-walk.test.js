import test from 'node:test';
import fs from 'node:fs/promises';
import { walkPage } from '../scripts/walk-build.mjs';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { startTrip, getTarget } from '../platform/walk/trip.js';
import { placeTag, oldBar, overlaps } from '../platform/walk/anchors.js';
import { renderBook } from '../platform/walk/book.js';

function approach(t, id) {
  const { x, z } = getTarget(id);
  Object.assign(t.hero, { x, z: z + 1 });
}

test('松风渡: a berry taken away from its source can only help one traveller', () => {
  for (const person of ['hero', 'deer']) {
    const t = startTrip();
    assert.ok(t.pickup('wind').error);
    assert.equal(t.present('wind'), true);
    assert.equal(t.pickup('fruit').id, 'fruit');
    assert.ok(t.pickup('fruit').error);
    assert.equal(t.present('fruit'), false);
    assert.equal(t.count('fruit'), 1);
    t.hero.z = 6;
    assert.ok(t.use('deer').error);
    assert.equal(t.count('fruit'), 1);
    assert.equal(t.deer.hp, 18);
    const away = renderBook(t, 'bag').sheet;
    assert.match(away, /64 → 88 \/ 100/);
    assert.match(away, /18 → 40 \/ 40/);
    assert.doesNotMatch(away, /data-action="feed"/);
    if (person === 'deer') approach(t, 'deer');
    assert.equal(t.use(person).who, person);
    assert.equal(t.count('fruit'), 0);
    assert.ok(t.use('hero').error);
    assert.ok(t.use('deer').error);
    assert.equal(t.outcome(), person);
    assert.deepEqual([t.hero.hp, t.deer.hp], person === 'deer' ? [64, 40] : [88, 18]);
  }
});

test('松风渡: being close adds care without hiding the option to eat or wasting a dose at full life', () => {
  const t = startTrip();
  t.pickup('fruit');
  approach(t, 'deer');
  for (const tab of ['friend', 'bag']) {
    const html = renderBook(t, tab).sheet;
    assert.match(html, /data-action="eat"/);
    assert.match(html, /data-action="feed"/);
  }
  t.hero.hp = 100;
  assert.ok(t.use('hero').error);
  assert.equal(t.count('fruit'), 1);
});

test('松风渡: the real inventory, equipment and stamina always agree, including a full pack', () => {
  const t = startTrip({ capacity: 1 });
  t.pickup('fruit');
  approach(t, 'wind');
  assert.ok(t.pickup('wind').error);
  assert.ok(t.wear('blade').error);
  assert.equal(t.present('wind'), true);
  assert.ok(t.worn('blade'));
  t.use('hero');
  t.pickup('wind');
  assert.match(renderBook(t, 'bag').sheet, /80 → 100/);
  for (const id of ['wind', 'sun', 'wind']) {
    assert.equal(t.wear(id).id, id);
    assert.equal(t.hero.staminaMax, id === 'wind' ? 100 : 80);
    assert.equal(t.count(id), 0);
    assert.ok(t.worn(id));
    assert.equal(t.count(id === 'wind' ? 'sun' : 'wind'), 1);
    assert.ok(t.wear(id).error);
    assert.equal(t.state.bag.length, 1);
  }
});

test('松风渡: sort, put on and take off do not duplicate or delete equipment', () => {
  const t = startTrip();
  t.wear('blade'); t.pickup('fruit'); t.wear('sun');
  t.sort();
  assert.deepEqual(t.state.bag.map((e) => e.item), ['fruit', 'blade', 'sun']);
  assert.equal(t.state.equip.weapon, null);
  t.wear('blade');
  assert.equal(t.state.equip.weapon, 'blade');
  assert.equal(t.count('blade'), 0);
  assert.equal(t.count('sun'), 1);
});

test('松风渡: the original billboard offset separates an undamaged bar when circling the target', () => {
  const cam = new THREE.PerspectiveCamera(62, 1440 / 900, .05, 900);
  const project = ({ x, z, h }) => {
    const point = new THREE.Vector3(x, h, z).applyMatrix4(cam.matrixWorldInverse);
    const px = -450 * cam.projectionMatrix.elements[5] / point.z;
    point.applyMatrix4(cam.projectionMatrix);
    return { x: (point.x + 1) * 720, y: (1 - point.y) * 450, z: point.z, px };
  };
  const actor = { x: 0, z: 0, h: 2.1 };
  const offsets = [];
  for (let d = 0; d < 360; d++) {
    const a = d * Math.PI / 180;
    cam.position.set(Math.sin(a) * 5, actor.h + 2, 5 * Math.cos(a));
    cam.lookAt(0, actor.h, 0); cam.updateMatrixWorld();
    const { back, fill } = oldBar(project, actor, 1);
    if (d % 90 === 0) offsets.push(Math.round(fill.left + fill.width / 2 - back.left - back.width / 2));
    const tag = placeTag(project(actor), 158, 46, { w: 1440, h: 900 }, []);
    assert.ok(Math.abs(tag.left + 79 - 720) < .01);
  }
  // A half-turn moves the visible centre by one full 0.9 m bar. At
  // quarter turns the left end is farther from or closer to the lens.
  const focal = 450 / Math.tan(31 * Math.PI / 180);
  const depth = Math.hypot(2, 5);
  const skew = .45 * 5 / depth;
  assert.deepEqual(offsets, [0, .45 * focal / (depth + skew), .9 * focal / depth,
    .45 * focal / (depth - skew)].map(Math.round));
});

test('松风渡: overlay and camera checks include a narrow screen, hidden points and a deliberately blocked view', () => {
  const p = { x: 200, y: 136, z: .8 };
  const size = { w: 320, h: 568 };
  const prompt = { left: 16, top: 80, right: 304, bottom: 149 };
  assert.ok(overlaps(placeTag(p, 136, 44, size, []), prompt));
  const moved = placeTag(p, 136, 44, size, [prompt]);
  assert.ok(moved && !overlaps(moved, prompt));
  assert.equal(placeTag({ ...p, x: 350 }, 136, 44, size, []), null);
  assert.equal(placeTag({ ...p, z: 1.2 }, 136, 44, size, []), null);
  assert.equal(placeTag(p, 136, 44, size, [{ left: 0, top: 0, right: 320, bottom: 568 }]), null);
});

test('SU.32: the earlier walk and its rejected review retain their own screen checks', async () => {
  const read = async (name) => JSON.parse(await fs.readFile(new URL('../docs/' + name, import.meta.url), 'utf8'));
  const step = (await read('plan.json')).items.find((it) => it.id === 'SU.32');
  const report = await read('data/acceptance/walk.json');
  const design = step.history.map(r => r.acceptance?.['基础设计']).find(r => r?.version === report.version);
  assert.equal(design.feedback.at(-1).decision, 'rejected');
  assert.equal(design.work, report.work);
  assert.equal(design.version, report.version);
  // The new candidate must not overwrite the old evidence or change the old page.
  if (step.status === 'doing') assert.equal((await walkPage()).version, design.version);
  const { results } = report;
  assert.deepEqual(Object.keys(results).sort(), ['desktop', 'landscape', 'portrait', 'small']);
  assert.ok(results.desktop.twoTargets);
  assert.ok(results.landscape.width > results.landscape.height);
  assert.ok(results.portrait.width < results.portrait.height);
  assert.ok(results.small.width <= 320);
  for (const [name, row] of Object.entries(results)) {
    assert.equal(row.version, report.version);
    assert.equal(row.input, name === 'desktop' ? 'keyboard + mouse' : 'touch');
    assert.ok(row.oldOverflow > 0);
    assert.equal(row.orbit.invalid, 0);
    assert.equal(row.orbit.quadrants, 4);
    assert.deepEqual(row.ate, ['88/100', '18/40']);
    assert.deepEqual(row.fed, ['64/100', '40/40']);
    assert.equal(row.equipped, 'wind');
  }
});
