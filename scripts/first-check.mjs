// Called from studio-check.mjs --first. Only the remote answers are fixtures.
// Interact through the page, including the work shelf and a separate recipient.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { moon, wish } from './first-moon.mjs';
import { FIRST_EXAMPLE, FIRST_STARTERS } from '../src/act/first-example.js';

export async function checkFirst({ browser, p, phone, device, url, shots, errors, prompts, replies, token, click, btn, item, talk, ready, read, slot, send }) {
  const open = async () => {
    await p.goto(url.href);
    await click(p.getByRole('tab', { name: '说个想法' }));
    await click(btn('从头做一关'));
  };
  const shot = (name) => shots(p, device + '-' + name);
  p.on('request', (r) => { if (/levels\/original\.json/.test(r.url())) errors.push('missing original level'); });
  const frame = p.frameLocator('iframe.game');
  const waitGame = async (fn, arg = null) => {
    await p.waitForFunction(fn, arg, { timeout: 90000 });
    await ready();
  };
  const at = (name) => waitGame((name) => document.querySelector('iframe.game')?.contentWindow?.__act?.level?.title === name, name);
  const fit = async () => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  await p.goto(new URL('?start=first', url).href);
  await p.locator('.paths button[aria-label="从头做一关"][aria-pressed=true]').waitFor();
  assert.equal(await p.evaluate(() => Object.keys(localStorage).some((k) => k.includes('~work-'))), false);
  await fit(); await shot('wish');
  const sample = p.locator('.starter button').filter({ hasText: FIRST_EXAMPLE.title });
  // Delay this worker download so cancellation doesn't race a fast draft.
  const workerUrl = '**/studio-remake.js*';
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const pause = async (route) => { await held; await route.continue().catch(() => {}); };
  await p.route(workerUrl, pause);
  try {
    await click(sample);
    await click(btn('停止'));
  } finally {
    release();
    await p.unroute(workerUrl, pause);
  }
  await p.getByRole('alert').filter({ hasText: '已停止生成' }).waitFor();
  assert.equal(await p.evaluate(() => Object.keys(localStorage).some((k) => k.includes('~work-'))), false);
  const start = Date.now();
  await click(sample);
  await at(FIRST_EXAMPLE.title); await fit();
  const opened = Date.now() - start;
  const first = await slot();
  const keep = await read(first);
  assert.match(first, /^original~work-/);
  assert.ok(keep.snapshot && keep.firstReport.checks === 'basic' && keep.firstReport.nights.length === 0);
  assert.equal(keep.firstReport.calls, 0); assert.equal(prompts.length, 0);
  await shot('start');
  if (phone) {
    const portrait = p.viewportSize();
    const tapTab = (name) => click(p.getByRole('tab', { name, exact: true }));
    const checkButtons = async () => {
      await p.waitForFunction(() => {
        const el = document.querySelector('iframe.game');
        const w = el.contentWindow;
        return w.__act?.ready && w.innerWidth === el.clientWidth && w.innerHeight === el.clientHeight;
      });
      const hidden = await p.locator('iframe.game').evaluate((el) => {
        const doc = el.contentDocument;
        return [...doc.querySelectorAll('.touch-btn, .modebar button')].filter((b) => {
          const r = b.getBoundingClientRect();
          return r.width && !b.contains(doc.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        }).map((b) => b.innerText);
      });
      assert.deepEqual(hidden, [], 'another button covers a touch control');
      await fit();
    };
    const origin = () => p.locator('iframe.game').evaluate((el) => el.contentWindow.performance.timeOrigin);
    const before = await origin();
    assert.ok((await p.locator('iframe.game').boundingBox()).height > portrait.height * 0.7);
    await checkButtons();
    for (const [width, height] of [[320, 568], [844, 390]]) {
      await p.setViewportSize({ width, height }); await checkButtons(); await shot('play-' + width);
    }
    await p.setViewportSize(portrait);
    await tapTab('说一句改它');
    const input = p.locator('.box-in textarea');
    await input.fill('留着这句，等开战后再决定');
    await tapTab('部件');
    await p.locator('.pplist').waitFor();
    await tapTab('试玩'); await checkButtons();
    await tapTab('说一句改它');
    assert.equal(await input.inputValue(), '留着这句，等开战后再决定');
    await input.fill('');
    await tapTab('试玩');
    assert.equal(await origin(), before, 'switching panels should not restart the game');
  }
  const book = frame.locator('.hud.choice');
  const bar = frame.locator('.modebar');
  const choose = async (name, close = true) => {
    await click(book.locator('button b').filter({ hasText: name }).first());
    if (close) await book.waitFor({ state: 'hidden' });
  };
  if (phone) await click(frame.locator('.touch-btn.talk'));
  else { await p.locator('iframe.game').focus(); await p.keyboard.press('f'); }
  await p.waitForFunction(() => document.querySelector('iframe.game').contentWindow.__act.world.state.crew.roster.length === 1);
  await click(bar.locator('button').filter({ hasText: '伙伴' }));
  await choose('电栗', false); await shot('skills'); await choose('学会跳电');
  await click(bar.locator('.go'));
  await p.waitForFunction(() => {
    const w = document.querySelector('iframe.game').contentWindow; const a = w.__act;
    return a.modes.now.id === 'top' && a.view.ray(w.innerWidth / 2, w.innerHeight / 2).dir[1] < -0.65;
  });
  const post = async (id) => {
    const target = await p.locator('iframe.game').evaluate((el, id) => {
      const a = el.contentWindow.__act;
      const where = a.mods.find((m) => m.id === 'line').targets().find((t) => t.id === id);
      const xy = a.view.project(where.at);
      // Projection is in the game's pixels. A tap on the outer page uses
      // the scaled frame rectangle, just like tapping the visible ring.
      const box = el.getBoundingClientRect();
      return xy && { name: where.name, x: xy[0] * box.width / el.clientWidth, y: xy[1] * box.height / el.clientHeight };
    }, id);
    assert.ok(target, '没有看到 ' + id);
    await p.locator('iframe.game')[phone ? 'tap' : 'click']({ position: { x: target.x, y: target.y } });
    await book.waitFor({ state: 'visible' });
    assert.ok((await book.locator('.title').innerText()).startsWith(target.name));
  };
  // At the bend the arc can hit the whole group before the guns fire.
  await post('post3'); await choose('派电栗驻守');
  await post('post2'); await choose('流火铳');
  await post('post1'); await choose('流火铳');
  const live = () => p.locator('iframe.game').evaluate((el) => {
    const a = el.contentWindow.__act; const mod = (id) => a.mods.find((m) => m.id === id).readout();
    const r = mod('pets').roster[0];
    return { gold: a.world.state.wallet.gold, pet: r.name, skill: r.skill, post: r.post, builds: mod('line').put.length,
      hits: r.hits, damage: r.damage, wave: mod('waves').wave, held: mod('waves').held, xp: r.xp };
  });
  const placed = await live();
  assert.deepEqual([placed.gold, placed.skill, placed.post, placed.builds], [10, 'move2', 'post3', 2]);
  await shot('defence');
  await click(bar.locator('button').filter({ hasText: '开战' }));
  await p.waitForFunction(() => document.querySelector('iframe.game').contentWindow.__act.mods.find((m) => m.id === 'pets').readout().roster[0].damage > 0,
    null, { timeout: 90000 });
  const fired = await live();
  assert.ok(fired.wave && fired.hits >= 4 && fired.damage >= 20);
  console.log(device, '离线开局', opened, 'ms', '跳电命中', fired.hits, '伤害', fired.damage);
  await shot('battle');
  if (!phone && process.argv.includes('--finish')) {
    // A new work has no level file. It must survive reloading both the
    // whole studio with the result open, and the game on the following night.
    const result = frame.locator('.hud.panel:not(.chat)');
    await result.waitFor({ state: 'visible', timeout: 300000 });
    const end = await live();
    assert.ok(end.held && end.xp > 0);
    assert.match(await result.innerText(), /电栗/);
    await shot('result');
    await p.reload(); await at(FIRST_EXAMPLE.title);
    await result.waitFor({ state: 'visible', timeout: 30000 });
    const saved = await live();
    assert.deepEqual([saved.gold, saved.hits, saved.xp], [end.gold, end.hits, end.xp]);
    await click(result.locator('.acts button').first());
    await waitGame(() => document.querySelector('iframe.game')?.contentWindow?.__act?.plays.readout().td?.run === 2);
    assert.equal(await slot(), first);
    const next = await live();
    assert.deepEqual([next.pet, next.skill, next.xp, next.post, next.wave, next.builds], [end.pet, end.skill, end.xp, null, 0, 0]);
    assert.equal(next.gold, FIRST_EXAMPLE.startGold + Math.floor(end.gold * FIRST_EXAMPLE.harder.carry));
    await shot('second');
    console.log(device, '刷新结算保留', end.gold, '金、', end.hits, '次命中、', end.xp, '经验，次夜', next.gold, '金');
  }
  await open();
  await click(btn('详细参数'));
  await p.getByLabel('我的游戏想法').fill(wish);
  await p.locator('.wishbox input[type=password]').fill(token);
  replies.push({ ...moon, roads: [] }, moon);
  const time = Date.now();
  await click(btn('做第一版'));
  await btn('存下并开玩').waitFor({ timeout: 90000 });
  assert.match(await p.locator('.wishbox').innerText(), /暂时没有降雨/);
  assert.match(await p.locator('.wishbox').innerText(), /做了一部分.*天色/);
  assert.equal(prompts.length, 2); assert.equal(prompts[1], wish);
  assert.equal(await p.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('glf-edit:original~work-')).length), 1);
  await shot('review');
  await click(btn('存下并开玩'));
  await at(moon.title); await fit();
  const made = Date.now() - time;
  const id = await slot(); const original = await read(id);
  assert.notEqual(id, first);
  assert.ok(original.firstReport.rejected[0].reason.includes('roads'));
  assert.equal(original.firstReport.calls, 2);
  assert.equal(original.game.camp.line.free, false);
  assert.equal(original.game.camp.waves.table.length, 3);
  const spell = { op: 'set', of: 'skill', id: 'original|kind1|move2' };
  const edit = async (text, k, v) => {
    await talk();
    replies.push({ changes: [{ ...spell, k, v }] });
    const start = Date.now();
    await send(text); await click(btn('应用改动'));
    await waitGame(([k, v]) => document.querySelector('iframe.game')?.contentWindow?.__act?.level?.pets?.kinds.kind1.skills[1][k] === v, [k, v]);
    return Date.now() - start;
  };
  const one = await edit('把花粉的波及半径扩大到九米', 'splash', 9);
  const two = await edit('让花粉再加上穿甲', 'pierce', true);
  const changed = await read(id);
  assert.ok(prompts.at(-1).includes('九米') && prompts.at(-1).includes(wish));
  assert.ok(prompts.at(-1).includes('还不会逐渐变亮'));
  assert.equal(changed.history.length, 2);
  assert.equal(changed.game.camp.pets.kinds.kind1.skills[1].splash, 9);
  assert.deepEqual(changed.game.camp.pieces, original.game.camp.pieces);
  assert.deepEqual(changed.game.camp.waves, original.game.camp.waves);
  await click(p.locator('.tools').getByRole('button', { name: phone ? '比' : '和改之前比', exact: true }));
  await p.locator('.sides iframe').first().waitFor();
  const atSide = (idx, value) => p.waitForFunction(([idx, value]) => {
    const w = document.querySelectorAll('.sides iframe')[idx]?.contentWindow;
    const a = w?.__act; const curtain = w?.document.getElementById('curtain');
    return a?.ready && a.steps >= 12 && !!a.level.pets.kinds.kind1.skills[1].pierce === value
      && (!curtain || w.getComputedStyle(curtain).opacity === '0');
  }, [idx, value], { timeout: 60000 });
  await atSide(0, false);
  if (phone) await click(btn('第二版'));
  await atSide(phone ? 0 : 1, true);
  for (const el of await p.locator('.sides iframe').all()) {
    assert.deepEqual(await el.evaluate(({ contentWindow: w }) => {
      const a = w.__act; const h = a.cb.hero;
      return [a.mods.find((m) => m.id === 'waves').readout().wave, h.hp === h.hpMax, a.world.state.crew.roster.length];
    }), [0, true, 0]);
  }
  await shot('compare');
  await click(p.locator('.stagebar').getByRole('button', { name: '做盲测页' }));
  await click(btn('做盲测链接'));
  const link = new URL(await p.locator('.made code').innerText());
  assert.equal(link.origin, url.origin);
  // Fresh context, no author storage, no external publication.
  const other = await browser.newPage();
  other.on('pageerror', (e) => errors.push(e.message));
  other.on('request', (r) => { if (/levels\/original\.json/.test(r.url())) errors.push('recipient needs original level'); });
  await other.goto(new URL('?p=' + encodeURIComponent(id), url).href);
  await other.getByRole('alert').filter({ hasText: '找不到这份作品' }).waitFor();
  assert.equal(await other.locator('iframe.game').count(), 0);
  await other.goto(link.href);
  const both = [];
  for (const side of ['A', 'B']) {
    if (side === 'B') await other.getByRole('button', { name: '版本 B', exact: true }).click();
    await other.waitForFunction((side) => {
      const f = document.querySelector('iframe.game');
      return f?.title === '版本 ' + side && f.contentWindow?.__act?.ready;
    }, side, { timeout: 60000 });
    both.push(await other.locator('iframe.game').evaluate((el) => !!el.contentWindow.__act.level.pets.kinds.kind1.skills[1].pierce));
  }
  assert.notEqual(both[0], both[1]);
  await other.close();
  await click(btn('关上')); await click(btn('回到游戏')); await at(moon.title);
  await item('另存为我的作品');
  await p.getByLabel('作品名称').fill('月下花粉');
  await click(btn('另存并打开')); await btn('月下花粉').waitFor(); await at(moon.title);
  const copy = await slot();
  assert.notEqual(id, copy);
  await p.reload(); await at(moon.title);
  assert.deepEqual((await read(copy)).game, changed.game);
  await item('导出作品');
  const pending = p.waitForEvent('download');
  await click(btn('下载作品'));
  const file = await pending;
  const body = await fs.readFile(await file.path(), 'utf8');
  assert.ok(!body.includes(wish) && !body.includes(token) && !body.includes('firstReport'));
  await item('导入作品');
  await p.locator('input[type=file]').setInputFiles({ name: 'moon.glf.json', mimeType: 'application/json', buffer: Buffer.from(body) });
  await click(btn('检查并导入')); await p.locator('dialog').waitFor({ state: 'detached' });
  await at(moon.title);
  const imported = await slot();
  assert.notEqual(imported, copy);
  await p.reload(); await at(moon.title);
  assert.deepEqual((await read(imported)).game, changed.game);
  assert.deepEqual(await read(first), keep);
  assert.deepEqual(await read(id), changed);
  assert.equal(prompts.length, 4);
  console.log(device, '新关含一次重写', made, 'ms，连续两改', one, two, 'ms，另存重开、导入与两版盲测通过');

  // A standalone short encounter, then a longer search using the same
  // animals. Use the actual buttons for both the purchase and the edits.
  await open();
  const quick = FIRST_STARTERS.find(({ data }) => data.pets?.tracking === 'exact').data;
  await click(p.locator('.starter button').filter({ hasText: quick.title }));
  await at(quick.title);
  const own = await slot();
  const begin = await read(own);
  assert.equal(begin.firstReport.nights.length, 0);
  assert.equal(begin.firstReport.journey, null);
  assert.equal(begin.firstReport.checks, 'basic');
  if (phone) await click(frame.locator('.touch-btn.talk'));
  else { await p.locator('iframe.game').focus(); await p.keyboard.press('f'); }
  await book.getByText(/新伙伴 · /).waitFor();
  assert.match(await book.locator('.about').innerText(), /小电弧.*伤害.*米.*秒/);
  const portrait = p.viewportSize();
  for (const size of phone ? [portrait, { width: 844, height: 390 }] : [portrait]) {
    await p.setViewportSize(size); await fit();
    await p.waitForFunction(() => {
      const el = document.querySelector('iframe.game');
      const choice = el.contentDocument.querySelector('.choice');
      return el.clientWidth === el.contentWindow.innerWidth && choice.clientHeight && choice.scrollHeight <= choice.clientHeight;
    });
    await shot('join-' + size.width);
  }
  if (phone) await p.setViewportSize(portrait);
  await click(book.getByRole('button', { name: /学会跳电/ }));
  const learned = () => waitGame(() => document.querySelector('iframe.game')?.contentWindow?.__act?.world.state.crew.roster[0]?.skill === 'move2');
  await learned(); await p.reload(); await learned();
  const set = (of, k, v, tag = '') => ({ op: 'set', of, id: 'original' + tag, k, v });
  const move = (k, v) => set('wild', k, v, '|wild-kind1');
  await talk();
  replies.push({ changes: [set('field', 'width', 100), set('field', 'depth', 120), set('field', 'startZ', -45),
    set('pets', 'tracking', 'habitat'), set('pets', 'sight', 9)] });
  await send('把草地改成 100 米宽、120 米长，从南边出发。图鉴只给方向，九米内观察。');
  await click(btn('应用改动'));
  await waitGame(() => document.querySelector('iframe.game')?.contentWindow?.__act?.level.pets?.tracking === 'habitat');
  await talk();
  replies.push({ changes: [move('resting', false), move('behave', 'wanderer'), move('wildSpeed', 3), move('dazed', 2)] });
  await send('只让野外的电栗一开始就走动，速度三米每秒，昏迷两秒。');
  await click(btn('应用改动'));
  const walking = () => waitGame(() => {
    const a = document.querySelector('iframe.game')?.contentWindow?.__act;
    const f = a?.level.foes.find((f) => f.id === 'wild-kind1');
    return a?.steps > 12 && !f?.resting && f?.wild?.speed === 3 && f.behave === 'wanderer';
  });
  await walking(); await p.reload(); await walking(); await learned();
  const last = await read(own);
  assert.equal(last.history.length, 2);
  assert.deepEqual(last.game.camp.pets.kinds, begin.game.camp.pets.kinds);
  assert.deepEqual(last.game.camp.pieces[0].size, [100, 120]);
  assert.equal(last.game.camp.spawn[2], -45);
  assert.equal(last.game.camp.pieces.find((f) => f.id === 'wild-kind1').dazed, 2);
  await shot('changed-field');
  assert.equal(prompts.length, 6);
  // The ongoing save has already recruited that individual. Compare from
  // fresh saves to actually see the two behaviours on the same terrain.
  await talk();
  await click(p.locator('.tools').getByRole('button', { name: phone ? '比' : '和改之前比', exact: true }));
  const wildAt = (i, asleep) => p.waitForFunction(([i, asleep]) => {
    const a = document.querySelectorAll('.sides iframe')[i]?.contentWindow?.__act;
    const f = a?.cb.foes.find((f) => f.id === 'wild-kind1');
    if (!f || f.gone || !f.obscured || a.steps <= 24 || !!f.asleep !== asleep || a.world.state.crew.roster.length) return false;
    const moved = Math.hypot(f.home[0] - f.ch.feet[0], f.home[2] - f.ch.feet[2]);
    return asleep ? moved < 0.05 : moved > 0.4;
  }, [i, asleep], { timeout: 60000 });
  await wildAt(0, true);
  if (phone) await click(btn('第二版'));
  await wildAt(phone ? 0 : 1, false);
  await shot('wild-compare');
  console.log(device, '单玩入队、学招重开、地形和野生个体分两次修改通过');
}
