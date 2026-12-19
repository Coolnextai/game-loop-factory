// SU.33. An optional acceptance walk, after the draft link has been sent.
// node scripts/waypost-check.mjs <act/?level=waypost> <directory> desk|touch [--controls]
// Fresh browser context. Keyboard or touchscreen only, including on reload.
// Read the character and save for observations. Never put the hero in place.
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { PEOPLE } from '../src/act/mods/people.js';
import { framedPair } from './waypost-review.mjs';

const [url, dir, id] = process.argv.slice(2);
assert.ok(dir && ['desk', 'touch'].includes(id) && new URL(url).searchParams.get('level') === 'waypost');
const touch = id === 'touch';
const controls = process.argv.includes('--controls');
const viewport = touch ? { width: 390, height: 844 } : { width: 1280, height: 768 };
const { chromium } = await import('playwright').catch(() =>
  createRequire(import.meta.url)(path.join(execSync('npm root -g').toString().trim(), 'playwright')));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await browser.newPage({ viewport, hasTouch: touch, isMobile: touch });
const cdp = touch && await p.context().newCDPSession(p);
p.setDefaultTimeout(14000);
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
const pending = new Set();
const resource = req => new URL(req.url()).pathname.split('/').pop();
p.on('request', req => pending.add(req));
p.on('requestfinished', req => pending.delete(req));
p.on('requestfailed', req => {
  pending.delete(req);
  console.error('未加载',resource(req),req.failure()?.errorText);
});
const key = (k) => p.keyboard.press(k);
const use = async (selector) => {
  const el = p.locator(selector).first();
  if (touch) await el.tap(); else await el.click();
};
const f = () => touch ? use('.touch-btn.talk') : key('f');
const back = async () => {
  if (touch) await use('.panel .x'); else await key('Escape');
  await p.locator('.panel').waitFor({state:'hidden'});
};
const bag = async () => {
  if (touch) await use('.touch-btn.bag'); else await key('b');
  await p.waitForSelector('.panel.loadout');
  const opened = await p.evaluate(() => window.__act.panel.readout().title);
  assert.equal(opened,'背包');
  log.packOpens ??= [];
  log.packOpens.push(opened);
};
const press = () => touch ? use('.panel [data-a="0"]') : key('e');
const log = { work:'松岭驿站', viewport, input:touch ? 'touch' : 'keyboard + mouse', screens:[] };
const file = (name) => path.join(dir,id+'-'+name+'.png');
const snap = async (name) => {
  assert.deepEqual(errors, []);
  await p.locator('.panel:visible,.mappanel:visible').evaluateAll(els =>
    Promise.all(els.flatMap(e => e.getAnimations()).map(a => a.finished.catch(() => {}))));
  const bounds = await p.locator('.panel:visible').evaluateAll(els => els.every(e => {
    const r = e.getBoundingClientRect();
    return r.left >= -1 && r.right <= innerWidth+1 && r.top >= -1 && r.bottom <= innerHeight+1 &&
      e.scrollWidth <= e.clientWidth+1;
  }));
  assert.ok(bounds, name+' overflows the screen');
  await p.screenshot({path:file(name)});
  log.screens.push(name);
  console.log(id,name);
};
const ticks = async (n) => {
  const start = await p.evaluate(() => window.__act.steps);
  await p.waitForFunction((k) => window.__act.steps >= k, start+n);
};
const ready = async () => {
  await p.waitForFunction(() => window.__act?.steps > 1, null, { timeout:50000 });
  await p.locator('#curtain.on').waitFor({state:'hidden'});
  await ticks(10);
  const { commit, dirty } = await p.evaluate(() => window.__act.build);
  const version = commit+(dirty ? '+' : '');
  const requested = new URL(url).searchParams.get('v');
  if (requested) assert.equal(version,requested,'the live build changed');
  if (log.version) assert.equal(version,log.version);
  log.version = version;
};
const state = () => p.evaluate(() => {
  const { ch, world, cb, mods, view } = window.__act;
  const { equip, bag, wallet, quests } = world.state;
  const opened = mods.find(m => m.id === 'things').readout().opened;
  return { xz:[ch.feet[0],ch.feet[2]].map(n=>+n.toFixed(2)),hp:cb.hero.hpMax,
    stamina:cb.hero.staminaMax,run:ch.T.run,gear:equip,shown:view.shownGear(),bag,gold:wallet.gold,opened,post:quests.post?.state || 'offered' };
});
const stroke = (type, y) => cdp.send('Input.dispatchTouchEvent', {
  type, touchPoints: y ? [{id:1,x:68,y}] : [],
});
async function move(z, {person,fullRun=false} = {}) {
  const sign = (await state()).xz[1] < z ? 1 : -1;
  const k = sign > 0 ? 'w' : 's';
  if (touch) {
    await stroke('touchStart',550);
    // 60 px reaches full running speed, 100 px would request sprinting.
    await stroke('touchMove',550-(fullRun ? 70 : 34)*sign);
  } else await p.keyboard.down(k);
  try {
    await p.waitForFunction(([z,d,person]) => {
      const { ch, mods } = window.__act;
      if (![ch.yaw,...ch.vel].every(Number.isFinite)) throw Error('移动时朝向或速度失效');
      return person ? mods.find(m=>m.id==='people').readout().near?.id === person : (ch.feet[2]-z)*d>=0;
    }, [z,sign,person], {timeout:52000});
    if (fullRun) {
      // Observe the body in motion, not just the equipment's advertised stat.
      log.departed = await p.evaluate(() => {
        const { ch, view } = window.__act;
        const figure = view.scene.children.find(o => o.getObjectByName('pelvis') &&
          Math.hypot(o.position.x-ch.feet[0],o.position.z-ch.feet[2]) < .5);
        let visible = !!figure?.visible;
        figure?.traverse(o => { if (!o.matrixWorld.elements.every(Number.isFinite)) visible = false; });
        return { xz:[ch.feet[0],ch.feet[2]], yaw:ch.yaw, speed:Math.hypot(ch.vel[0],ch.vel[2]), visible };
      });
      await snap('departed');
      assert.ok(log.departed.visible && Number.isFinite(log.departed.yaw));
      assert.ok(Math.abs(log.departed.speed-log.reopened.run)<.01);
    }
  } finally {
    if (touch) await stroke('touchEnd',0); else await p.keyboard.up(k);
  }
  await ticks(24);
}
const held = (s,item) => s.bag.reduce((n,x) => n+(x.item === item ? x.n : 0),0);
// Optional regression for the hints which used to be shifted half a label
// to the left. A caption can be clipped even when its parent fits.
async function caption(parent, centered = true) {
  const el = p.locator(parent + ' .hint');
  await el.waitFor();
  const ok = await el.evaluate((hint, center) => {
    const a = hint.getBoundingClientRect(), b = hint.parentElement.getBoundingClientRect();
    return a.left >= b.left-1 && a.right <= b.right+1 && a.top >= b.top-1 && a.bottom <= b.bottom+1 &&
      hint.scrollWidth <= hint.clientWidth+1 && (!center || Math.abs(a.left+a.right-b.left-b.right) < 3);
  }, centered);
  assert.ok(ok, parent+' caption is clipped or misplaced');
}
async function mapControls() {
  if (touch) await use('.minimap'); else await key('m');
  await caption('.mappanel');
  assert.equal(await p.locator('.modebar').isVisible(),false);
  await snap('map');
  if (touch) await use('.mappanel canvas');
  // On desktop the next B must replace the map. Test this outside the
  // four independent visits to the bag recorded for the outing.
  else {
    await key('b');
    await p.locator('.panel.loadout:visible').waitFor();
    assert.equal(await p.locator('.mappanel').isVisible(),false);
    await back();
    await p.locator('.modebar:visible').waitFor();
  }
  await p.locator('.mappanel').waitFor({state:'hidden'});
}
async function focusControls() {
  const people = () => p.evaluate(() => window.__act.mods.find(m=>m.id==='people').readout());
  const before = await people();
  const box = p.locator('.z.focusbox');
  const point = async (el, id) => {
    const b = await el.boundingBox();
    assert.ok(b);
    return { id, x:b.x+b.width/2, y:b.y+b.height/2 };
  };
  const finger = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
  const lock = touch && await point(p.locator('.touch-btn.lock'),1);
  if (touch) await finger('touchStart',lock); else await p.keyboard.down('q');
  await box.getByText('打招呼').waitFor();
  if (!touch) await caption('.z.focusbox',false);
  // During the turn both actors can appear side by side for a single
  // frame even if one completely covers the other once the camera rests.
  await ticks(60);
  await snap('focus');
  log.framing = await p.evaluate(([width,height]) => {
    const {view, ch, mods} = window.__act;
    const actor = mods.find(m=>m.id==='people').shapes().find(s=>s.focused);
    const [rx,ry,rz] = view.camera.matrixWorld.elements;
    const span = ([x,y,z],h,r) => [-r,r].map(k => {
      const pos = view.project([x+k*rx,y+h*.65+k*ry,z+k*rz]);
      if (!pos || pos[0]<0 || pos[0]>innerWidth || pos[1]<0 || pos[1]>innerHeight)
        throw Error('近身对准后人物出画');
      return Math.round(pos[0]);
    });
    return {id:actor.id, hero:span(ch.feet,ch.T.height,ch.T.radius), speaker:span(actor.at,height,width/2)};
  }, PEOPLE.body);
  assert.ok(framedPair(log,'postmaster'), '近身对准后选错了人、人物出画或两人重叠');
  const tap = async el => {
    const option = await point(el,2);
    await finger('touchStart',lock,option);
    // CDP touchEnd names the finger lifted. Keep the first finger on 对准.
    await finger('touchEnd',option);
  };
  const pick = async name => {
    const button = box.locator('button').filter({hasText:name});
    if (touch) return tap(button);
    await p.mouse.move(viewport.width/2,viewport.height/2);
    const selected = box.locator('button.on');
    for (let i = await box.locator('button').count(); i > 0; i--) {
      const was = await selected.getAttribute('data-i');
      if (await button.getAttribute('data-i') === was) return f();
      await p.mouse.wheel(0,100);
      await p.waitForFunction(prev => document.querySelector('.focusbox button.on')?.dataset.i !== prev,was);
    }
    assert.fail('未能选中'+name);
  };
  await pick('打招呼');
  await p.locator('.talkbox:visible').waitFor();
  assert.match(await p.locator('.talkbox').innerText(),/你好/);
  if (touch) await tap(p.locator('.touch-btn.talk')); else await f();
  await p.locator('.talkbox').waitFor({state:'hidden'});
  await box.getByText('说话').waitFor();
  assert.equal(await p.locator('.panel').isVisible(),false);
  await pick('说话');
  await p.locator('.talkbox:visible').waitFor();
  assert.equal((await people()).open?.id,'postmaster');
  assert.match(await p.locator('.talkbox').innerText(),/家书|铜牌/);
  if (touch) await finger('touchEnd'); else await p.keyboard.up('q');
  if (touch) await use('[data-leave]'); else await key('Escape');
  await p.locator('.talkbox').waitFor({state:'hidden'});
  assert.deepEqual((await people()).talked,before.talked);
  assert.equal((await state()).post,'done');
}
async function talk() {
  await f();
  await p.waitForFunction(() => window.__act.mods.find(m=>m.id==='people').readout().open?.id === 'postmaster');
  await f();
  await p.locator('.panel').waitFor({state:'visible'});
}
async function run() {
  await fs.mkdir(dir,{recursive:true});
  await p.goto(url,{timeout:60000,waitUntil:'domcontentloaded'});
  await ready();
  log.first = await state();
  assert.equal(log.first.post,'offered');
  await snap('arrival');
  if (controls) await mapControls();
  await bag();
  await snap('pack');
  const outfit = () => p.locator('.pack-portrait').evaluate(c => c.toDataURL());
  const startLook = await outfit();
  assert.match(await p.locator('.detail').innerText(),/118（\+18）/);
  await press();
  await p.waitForFunction(() => window.__act.world.state.equip.body === 'coat');
  log.changed = await state();
  assert.ok(log.changed.run > log.first.run && log.changed.hp < log.first.hp);
  assert.equal(held(log.changed,'smock'),1);
  assert.equal(held(log.changed,'coat'),0);
  await snap('changed');
  log.outfitChanged = (await outfit()) !== startLook;
  assert.ok(log.outfitChanged);
  assert.notEqual(log.changed.shown.body,log.first.shown.body);
  assert.equal(await p.locator('.edge').evaluate(el => +el.style.opacity),0);
  assert.match(await p.locator('.panel .detail > b').innerText(),/蓝布衫/);
  await use('.panel .grid .cell:has-text("暖身茶")');
  await press();
  await p.locator('.panel .ask').waitFor();
  assert.match(await p.locator('.panel .ask').innerText(),/生命已满/);
  if (touch) await use('.panel [data-no]'); else await key('Escape');
  await p.locator('.panel .ask').waitFor({state:'hidden'});
  assert.equal(held(await state(),'tea'),2);
  await press();
  await p.locator('.panel .ask').waitFor();
  if (touch) await use('.panel [data-yes]'); else await key('e');
  await p.waitForFunction(() => window.__act.world.bag.count('tea') === 1);
  log.used = await state();
  await snap('used');
  if (touch) await back();
  else {
    await key('b');
    await p.locator('.panel').waitFor({state:'hidden'});
  }
  await move(-12.5);
  await snap('near');
  log.near = await p.evaluate(() => window.__act.mods.find(m=>m.id==='people').readout().near?.name);
  assert.equal(log.near,'驿长阿禾');
  if (touch) {
    assert.equal(await p.locator('.touch-btn.talk').getAttribute('data-target'),log.near);
    assert.equal(await p.locator('.fchip').isVisible(),false);
  }
  await f();
  await p.locator('[data-leave]').waitFor();
  const message = await p.locator('.talkbox .more').innerText();
  assert.match(message,/看悬赏/);
  if (touch) assert.equal(await p.locator('.touch-btn.talk').innerText(),'看悬赏');
  log.nextAction = message;
  await snap('dialogue');
  if (touch) await use('[data-leave]'); else await key('Escape');
  await p.locator('[data-leave]').waitFor({state:'hidden'});
  const afterCancel = await p.evaluate(() => window.__act.mods.find(m=>m.id==='people').readout());
  assert.deepEqual(afterCancel.talked,[]);
  assert.equal(afterCancel.open,null);
  log.cancelled = true;
  await talk();
  await snap('task');
  await press();
  await p.waitForFunction(() => window.__act.world.state.quests.post?.state === 'active');
  log.accepted = await state();
  await back();
  await move(15.45);
  await snap('chest');
  await f();
  await p.waitForFunction(() => window.__act.world.state.quests.post?.state === 'ready');
  log.brought = await state();
  assert.deepEqual(log.brought.opened,['postbox']);
  assert.ok(held(log.brought,'letters') && held(log.brought,'pendant'));
  await bag();
  await use('.panel .grid .cell:has-text("山村邮袋")');
  assert.match(await p.locator('.panel .detail').innerText(),/阿禾/);
  await snap('letters');
  await back();
  await move(-10.8);
  await talk();
  await press();
  await p.waitForFunction(() => window.__act.world.state.quests.post?.state === 'done');
  await snap('paid');
  await back();
  await bag();
  await use('.panel .grid .cell:has-text("驿使铜牌")');
  await press();
  await p.waitForFunction(() => window.__act.world.state.equip.charm === 'seal');
  log.paid = await state();
  assert.equal(held(log.paid,'letters'),0);
  assert.equal(log.paid.gold,log.first.gold+7);
  assert.ok(log.paid.run > log.changed.run);
  await snap('worn');
  log.wornStats = await p.locator('.detail .bar i').allTextContents();
  assert.deepEqual(log.wornStats,[String(log.paid.stamina),String(log.paid.run)]);
  await p.reload({timeout:60000});
  await ready();
  log.reopened = await state();
  const lasting = ({xz,...rest}) => rest;
  assert.deepEqual(lasting(log.reopened),lasting(log.paid));
  await bag();
  await snap('reopened');
  log.reopenedSheet = await p.locator('.panel .aside').innerText();
  assert.match(log.reopenedSheet,/驿使铜牌/);
  await back();
  assert.ok(await p.evaluate(() => !!localStorage.getItem('glf-save:waypost')));
  await move((log.accepted.xz[1]+log.brought.xz[1])/2,{fullRun:true});
  if (controls) {
    // Focusing rotates the view towards the speaker. Keep the straight
    // outward walk independent, and revisit the speaker after returning.
    await move(-12.9,{person:'postmaster'});
    await focusControls();
    // Inspect the wheel last. Do not release on a slot and change the save.
    if (touch) await use('.touch-btn.wheel'); else await p.keyboard.down('Tab');
    await caption('.hud.wheel');
    assert.equal(await p.locator('.modebar').isVisible(),false);
    await snap('wheel');
  }
  assert.deepEqual(errors,[]);
  await fs.writeFile(path.join(dir,id+'.json'),JSON.stringify({...log,completed:true},null,2)+'\n');
  console.log(id,log.version,log.paid.post,log.paid.gear,log.paid.gold);
}
try { await run(); }
catch (e) {
  if (pending.size) console.error('仍在加载',[...pending].map(resource));
  await p.screenshot({path:file('failure')}).catch(()=>{});
  console.error(errors,await state().catch(()=>null),(await p.locator('body').innerText()).slice(0,380));
  throw e;
} finally { await browser.close(); }
