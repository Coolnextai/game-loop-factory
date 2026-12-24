// The bag panel (src/act/panel.js bagPanel, docs/21 3.7, plan W2.8): what it shows and what its actions
// really do. A blade worn through the panel makes the same real blow take 1.3 times as much off a
// dummy; a potion used through it heals the hero 5; the pelts thrown away are gone; a quest item has
// no 扔; with the bag full, 脱下 says why it cannot. (The page with keys, taps and the game waiting
// while it is open is checked in a browser: scripts/act-pagecheck.mjs.)
import test from 'node:test';
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { bagPanel, describeEffects } from '../src/act/panel.js';
import { describeChanges } from '../src/act/modifiers.js';
import { WEAPONS } from '../src/act/combat.js';

await R.init();
const ITEMS = [
  { id: 'blade', name: '铁刃', kind: 'gear', slot: 'weapon', value: 30, fight: { dmgMul: 'x1.3' } },
  { id: 'mail', name: '锁子甲', kind: 'gear', slot: 'body', value: 40, fight: { hpMax: '+5' } },
  { id: 'potion', name: '回春药', kind: 'consumable', stack: 5, value: 8, use: [{ heal: 5 }] },
  { id: 'pelt', name: '狼皮', kind: 'material', stack: 10, value: 4 },
  { id: 'seal', name: '王印', kind: 'quest' },
];
const scene = (pieces = []) => makeScene(R, { name: 'bag', spawn: [0, 0, 0], spawnYaw: 0, killY: -20, items: ITEMS, pieces: [{ kind: 'box', at: [0, -1, 5], size: [30, 1, 30] }, ...pieces] }, { combat: true });
const cellsOf = (bp) => bp.tabs().flatMap((t) => bp.sections(t.id)).flatMap((s) => s.cells);
const cell = (bp, name) => cellsOf(bp).find((c) => c.name === name && !c.worn);
const worn = (bp, slot) => cellsOf(bp).find((c) => c.slot === slot);

test('the bag panel: 身上 with the three slots, then a page per class of thing; the purse; what things do', () => {
  const sc = scene(); const w = sc.world;
  w.bag.give('blade'); w.bag.give('potion', 3); w.state.wallet.gold = 42;
  const bp = bagPanel(w);
  assert.deepEqual(bp.tabs().map((t) => t.name), ['身上', '武器', '药'], 'pages only for the classes there are things of');
  const [slots] = bp.sections('worn');
  assert.deepEqual(slots.cells.map((c) => c.sub), ['武器 · 背包里有 1 件能穿', '身上', '饰品']);
  assert.match(bp.aside('worn'), /<svg/, 'the figure on 身上');
  assert.deepEqual(bp.sections('weapons')[0].cells.map((c) => `${c.name}:${c.sub}`), ['铁刃:武器']);
  assert.deepEqual(bp.sections('potions')[0].cells.map((c) => `${c.name}:${c.sub}`), ['回春药:回血 5']);
  assert.equal(bp.info(), '钱 42　背包 2/24 格');
  const blade = bp.detail(cell(bp, '铁刃'));
  assert.deepEqual(blade.lines.filter(Boolean), ['装备 · 武器', '伤害 ×1.3', '价值 30 金']);
  assert.deepEqual(blade.actions.map((a) => a.label), ['穿上', '扔']);
  assert.deepEqual(bp.detail(cell(bp, '回春药')).actions.map((a) => a.label), ['用', '扔']);
  assert.deepEqual(describeEffects([{ heal: 5 }, { give: 'pelt', n: 2 }, { earn: 9 }], w.items), ['回血 5', '得到狼皮 ×2', '得到 9 金']);
  assert.deepEqual(describeChanges({ fight: { hpMax: '+5' }, move: { run: 'x1.2' } }), ['血量上限 +5', '跑速 ×1.2']);
});

test('worn through the panel, the blade makes the same real blow take 1.3 times as much', () => {
  const blow = (wear) => {
    const sc = scene([{ kind: 'foe', type: 'dummy', at: [0, 0, 1.8] }]);
    sc.world.bag.give('blade');
    if (wear) { const bp = bagPanel(sc.world); assert.equal(bp.act(cell(bp, '铁刃'), 'wear'), ''); assert.equal(worn(bp, 'weapon').name, '铁刃'); }
    const d = sc.cb.fighters.find((x) => x.type === 'dummy'); const hp0 = d.hp;
    run(sc, 1.2, (t) => ({ attack: t < 0.05 }));
    return hp0 - d.hp;
  };
  const bare = blow(false); const armed = blow(true);
  assert.equal(bare, WEAPONS.fists.combo[0].dmg, 'nothing worn: a punch');
  assert.ok(Math.abs(armed - WEAPONS.blade.combo[0].dmg * 1.3) < 1e-6, `${armed} against the blade's ${WEAPONS.blade.combo[0].dmg}`);
});

test('used through the panel a potion heals 5; thrown away the pelts are gone; a quest item cannot be thrown', () => {
  const sc = scene(); const w = sc.world;
  w.bag.give('potion', 2); w.bag.give('pelt', 3); w.bag.give('seal');
  sc.cb.hero.hp = 4;
  const bp = bagPanel(w);
  assert.equal(bp.act(cell(bp, '回春药'), 'use'), '');
  assert.equal(sc.cb.hero.hp, 9);
  assert.equal(w.bag.count('potion'), 1);
  const drop = bp.detail(cell(bp, '狼皮')).actions.find((a) => a.id === 'drop');
  assert.match(drop.confirm, /扔掉狼皮 ×3/, 'throwing away asks first');
  assert.equal(bp.act(cell(bp, '狼皮'), 'drop'), '');
  assert.equal(w.bag.count('pelt'), 0);
  const seal = bp.detail(cell(bp, '王印'));
  assert.deepEqual(seal.actions, [], 'a quest item: nothing to do with it');
  assert.ok(seal.lines.includes('任务要用，扔不掉'));
  w.step();
  assert.deepEqual(w.events.filter((e) => e.type === 'used' || e.type === 'dropped').map((e) => `${e.type}:${e.item}`), ['used:potion', 'dropped:pelt']);
});

test('with the bag full, 脱下 says why it cannot, and nothing changes', () => {
  const sc = scene(); const w = sc.world;
  w.bag.give('mail'); w.equip.put('mail');
  for (let i = 0; i < w.bag.size; i++) w.bag.give('blade');
  const bp = bagPanel(w);
  const hpMax = sc.cb.hero.hpMax;
  assert.equal(bp.detail(worn(bp, 'body')).actions[0].label, '脱下');
  assert.equal(bp.act(worn(bp, 'body'), 'off'), '背包满了，脱不下来');
  assert.equal(w.state.equip.body, 'mail');
  assert.equal(sc.cb.hero.hpMax, hpMax);
  assert.equal(bp.detail(cell(bp, '铁刃')).actions[0].label, '穿上');
  assert.equal(bp.detail(worn(bp, 'charm')).actions.length, 0, 'an empty slot has nothing to do');
});

test('a slot picked offers what fits it; gear picked says what is worn there; a second tap does the first action', async () => {
  const sc = scene(); const w = sc.world;
  w.bag.give('blade'); w.bag.give('mail'); w.bag.give('potion', 2);
  const bp = bagPanel(w);
  const slot = worn(bp, 'weapon');
  assert.deepEqual(bp.detail(slot).actions.map((a) => a.label), ['穿上铁刃'], 'the empty weapon slot offers the blade');
  assert.equal(bp.act(slot, 'wear:blade'), '');
  assert.equal(w.state.equip.weapon, 'blade');
  assert.equal(worn(bp, 'weapon').sub, '武器 · 伤害 ×1.3', 'the slot says what the blade gives');
  w.bag.give('blade');
  const spare = bp.detail(cell(bp, '铁刃'));
  assert.equal(spare.actions[0].label, '换上（换下铁刃）');
  assert.ok(spare.lines.includes('比身上的铁刃：绿的是强了，红的是弱了'), 'it says it is set against what is worn');
  assert.ok(spare.bars.every((b) => b.was === b.v), 'the same blade: no bar more or less');
  assert.deepEqual(bp.detail(worn(bp, 'weapon')).actions.map((a) => a.label), ['换上铁刃', '脱下']);
  // the page: a fake document is enough for the panel kit (a tap is what a click on a cell does)
  const els = [];
  globalThis.document = { createElement: () => { const e = { addEventListener() {}, hidden: false, innerHTML: '' }; els.push(e); return e; }, body: { appendChild() {} } };
  const { createPanel } = await import('../src/act/panel.js');
  const panel = createPanel();
  panel.open(bagPanel(w));
  panel.toTab(bagPanel(w).tabs().findIndex((t) => t.id === 'clothes'));
  assert.equal(panel.readout().tab, 'clothes');
  const mailAt = bagPanel(w).sections('clothes').flatMap((s) => s.cells).findIndex((c) => c.name === '锁子甲');
  assert.equal(panel.readout().cell, '锁子甲', 'a page opens on its first thing');
  assert.equal(w.state.equip.body ?? null, null);
  panel.toTab(0); panel.tap(1);
  assert.equal(panel.readout().cell, '空', 'on 身上 the first tap picks the body slot');
  panel.toTab(bagPanel(w).tabs().findIndex((t) => t.id === 'clothes'));
  panel.tap(mailAt);
  assert.equal(w.state.equip.body, 'mail', 'a tap on the thing picked puts it on');
  panel.close(); delete globalThis.document;
});

test('gear against what is worn: green where more, red where less, with the numbers; a tool is told from goods by what uses it', async () => {
  const sc = scene(); const w = sc.world;
  w.bag.give('mail'); w.bag.give('blade');
  const bp = bagPanel(w);
  const mail = bp.detail(cell(bp, '锁子甲'));
  const hp = mail.bars.find((b) => b.name === '生命');
  assert.ok(hp.v > hp.was, 'more life than nothing worn');
  assert.match(hp.text, /15（\+5）/);
  const blade = bp.detail(cell(bp, '铁刃'));
  const dmg = blade.bars.find((b) => b.name === '伤害');
  assert.ok(dmg.v > dmg.was, 'a blade x1.3 hits harder than fists');
  // the page draws a bar more as up (green), less as down (red)
  globalThis.document = { createElement: () => ({ addEventListener() {}, hidden: false, innerHTML: '', className: '' }), body: { appendChild() {} } };
  const { createPanel } = await import('../src/act/panel.js');
  const panel = createPanel();
  panel.open(bagPanel(w)); panel.toTab(bagPanel(w).tabs().findIndex((t) => t.id === 'clothes'));
  assert.match(panel.el.innerHTML, /class="bar up"/);
  w.equip.put('mail'); w.bag.give('mail'); w.bag.give('pelt');
  const { BAG_CLASSES, bagClassOf } = await import('../src/act/panel.js');
  assert.equal(bagClassOf(w.items.get('pelt'), new Set())?.name, '货物');
  assert.equal(bagClassOf(w.items.get('pelt'), new Set(['pelt']))?.name, '工具', 'something uses it up: a tool');
  assert.equal(BAG_CLASSES.length, 7);
  panel.close(); delete globalThis.document;
});

test('箱包分栏只有确认才转移。按左右切栏，存一件后选中原堆，不会变成取回',async()=>{
  const {chestPanel,createPanel}=await import('../src/act/panel.js');
  const sc=scene([{kind:'chest',at:[0,0,1.6],id:'cache',inventory:true,drops:[{item:'potion',n:2}]}]);
  globalThis.document={createElement:()=>({addEventListener(){}}),body:{appendChild(){}}};
  try {
    const {world}=sc;
    run(sc,.15);
    run(sc,.1,t=>({talk:t<.03}));
    const chest=sc.mods.find(m=>m.id==='things').chest('cache');
    world.bag.give('pelt',4);
    world.bag.give('seal');
    const panel=createPanel();
    panel.open(chestPanel(world,chest));
    panel.tap(0);panel.tap(0);
    assert.equal(world.bag.count('potion'),0);
    panel.key('ArrowRight');
    assert.equal(panel.readout().cell,'狼皮');
    panel.key('Digit2');
    assert.equal(panel.readout().cell,'狼皮');
    assert.match(panel.readout().actions[0],/存入/);
    assert.equal(world.bag.count('pelt'),3);
    panel.key('ArrowDown');
    assert.deepEqual(panel.readout().actions,[]);
    panel.key('ArrowLeft');
    assert.match(panel.readout().actions[0],/拿取/);
    panel.key('KeyE');
    assert.equal(world.bag.count('pelt'),4);
    panel.key('KeyF');
    assert.equal(world.bag.count('potion'),2);
    assert.equal(chest.list().length,0);
    panel.close();
  }finally{delete globalThis.document;sc.cb.nav.dispose();sc.phys.world.free();}
});
