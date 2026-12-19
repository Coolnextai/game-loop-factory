// Local replies from an actual generation. Run through the browser harness:
// node scripts/studio-check.mjs http://127.0.0.1:4600/ <shots> --experience
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import R from '@dimforge/rapier3d-compat';
import { makeScene } from '../src/act/sim.js';
import { meet } from '../src/act/first-journey.js';
import { commitEdits } from '../src/act/edit.js';
import { writeSave } from '../src/act/save.js';
import { recording } from './experience-audit.mjs';

// Use a separate browser profile and a real post-catch save from the simulator.
// Test what is actually rendered after re-opening, independently of the HUD model.
export async function checkManagement({ p, device, url, shots, click }) {
  await R.init();
  const { game } = recording('field').at(-1);
  const name = game.camp.name + '~check';
  const data = new Map();
  const store = { getItem: (k) => data.get(k) || null, setItem: (k, v) => data.set(k, v) };
  const sc = makeScene(R, game.camp, { combat: true });
  let expected;
  try {
    const pet = game.camp.pieces.find((v) => v.pet);
    const j = meet(sc, sc.mods.find((m) => m.id === 'pets'), { first: pet.id, inspect: true });
    assert.equal(j.caught, 1);
    expected = j.management;
    assert.ok(writeSave(store, name, sc.world.meta()));
    assert.ok(!commitEdits(store, name, null, { game, history: [] }).why);
  } finally { sc.cb.nav.dispose(); sc.phys.world.free(); }
  await p.goto(new URL('act/build.json', url).href);
  await p.evaluate((pairs) => { for (const [k, v] of pairs) localStorage.setItem(k, v); }, [...data]);
  const play = new URL('act/', url);
  play.searchParams.set('level', game.camp.name);
  play.searchParams.set('as', name);
  await p.goto(play.href);
  await p.waitForFunction(() => {
    const curtain = document.getElementById('curtain');
    return window.__act?.ready && window.__act.steps > 5 && (!curtain || getComputedStyle(curtain).opacity === '0');
  });
  const book = p.locator('.hud.choice');
  const option = (text) => book.locator('button').filter({ hasText: text }).first();
  const open = async () => {
    if (device === 'desktop') await p.keyboard.press('KeyB');
    else await click(p.locator('.modebar button').filter({ hasText: '伙伴' }));
    await book.getByText(/伙伴图鉴/).waitFor();
  };
  await shots(p, device + '-field');
  await open();
  await shots(p, device + '-management');
  await click(option(expected.menu.find((s) => s.includes('级')).split(' · ')[0]));
  await book.getByText(/培养一级/).waitFor();
  const buttons = book.locator('button[data-i]');
  assert.deepEqual(await buttons.locator('span').allTextContents(), expected.detail.options.map((o) => o.text));
  assert.match(await option('培养一级').innerText(), /经验/);
  assert.match(await option('返回图鉴').innerText(), /秒一次/);
  assert.equal(await book.locator('.about').count(), 0);
  await shots(p, device + '-detail');
  await click(option('培养一级'));
  await p.waitForFunction(() => window.__act.world.state.crew.roster[0].training === 1);
  await book.waitFor({ state: 'hidden' });
  await open();
  await click(option('2 级'));
  await book.locator('.title').filter({ hasText: '2 级' }).waitFor();
  assert.match(await option('培养一级').innerText(), /\/40 血/);
  await shots(p, device + '-trained');
  await click(book.locator('button.skip'));
  await book.waitFor({ state: 'hidden' });
  console.log(device, '实战存档重开、伙伴入口和伙伴详情与反验结果一致');
}

export async function checkExperience({ p, device, url, shots, prompts, replies, token, click, btn, talk, ready, read, slot, send }) {
  const { wish, answer, edits } = JSON.parse(await fs.readFile(new URL('../docs/data/acceptance/field.json', import.meta.url)));
  const fit = async () => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  const capture = (id) => shots(p, device + '-' + id);
  const expand = async (el, shot) => {
    await click(el.getByRole('button', { name: /试玩前先看/ }));
    const dialog = p.getByRole('dialog', { name: '试玩前先看' });
    await dialog.waitFor();
    await fit();
    const text = await dialog.innerText();
    if (shot) await capture(shot);
    const scroller = dialog.locator('.review-scroll');
    assert.ok(await scroller.evaluate((e) => e.clientHeight >= 180 && e.scrollWidth <= e.clientWidth));
    await scroller.locator('section').last().scrollIntoViewIfNeeded();
    assert.ok(await scroller.evaluate((e) => e.scrollTop + e.clientHeight >= e.scrollHeight - 2));
    await click(btn('关闭试玩提示'));
    await dialog.waitFor({ state: 'detached' });
    return text;
  };
  await p.goto(new URL('?start=first', url).href);
  await p.getByLabel('我的游戏想法').fill(wish);
  await click(p.locator('.wish-focus summary'));
  const explore = p.locator('.wish-focus').getByRole('button', { name: '探索', exact: true });
  await click(explore);
  assert.equal(await explore.getAttribute('aria-pressed'), 'true');
  await fit();
  await capture('focus');
  await p.locator('.wishbox input[type=password]').fill(token);
  replies.push(answer);
  await click(btn('做第一版'));
  await btn('存下并开玩').waitFor({ timeout: 180000 });
  const draft = p.locator('.wishbox .experience-notes');
  const words = await expand(draft, 'review');
  assert.doesNotMatch(words, /自动试跑知道目标位置|立即追赶/);
  assert.match(words, /待入队后关闭提示/);
  assert.match(words, /还没测到失手/);
  assert.match(words, /没找到其他可交互地点/);
  assert.match(words, /想保留/);
  await capture('summary');
  await click(btn('存下并开玩'));
  await ready(); await talk();
  const own = await slot();
  const current = p.locator('.talk .experience-notes');
  assert.match(await expand(current), /还没测到失手/);
  assert.equal((await read(own)).firstReport.experience.items.find((e) => e.id === 'capture').status, 'unknown');
  assert.deepEqual((await read(own)).firstReport.expected, ['explore']);
  const edit = edits[0];
  replies.push({ changes: edit.changes });
  await send(edit.wish);
  const preview = p.locator('.review-change .experience-notes');
  assert.match(await expand(preview, 'preview'), /还没测到失手/);
  assert.equal((await read(own)).history.length, 0);
  await click(btn('应用改动'));
  await p.waitForFunction((id) => JSON.parse(localStorage.getItem('glf-edit:' + id)).history.length === 1, own);
  await p.reload(); await ready(); await talk();
  const edited = await expand(current, 'current');
  assert.doesNotMatch(edited, /立即追赶/);
  assert.match(edited, /还没测到失手/);
  assert.match(edited, /想保留/);
  await click(btn('撤销这一句'));
  await p.waitForFunction((id) => JSON.parse(localStorage.getItem('glf-edit:' + id)).history.length === 0, own);
  await ready(); await talk();
  assert.match(await expand(current), /还没测到失手/);
  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /首版希望保留.*探索/);
  console.log(device, '首版提示、存下试玩、修改预览、重开与撤销对应正确版本');
}
