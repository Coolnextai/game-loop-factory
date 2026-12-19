// SU.32. These are checks on the declared design of this trial. They are
// not global rules that every island, or every tower defence, must obey.
import test from 'node:test';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { Expedition,saveKey } from '../platform/isle/expedition.js';
import { attackInput } from '../platform/isle/controls.js';
import { endScreen } from '../platform/isle/camp.js';
import { camp,distance,journeys } from '../platform/isle/catalog.js';
import { chooseStart,trade,market,deliver,placeDefence,lampLife } from '../platform/isle/port/town.js';
import { forecast } from '../platform/isle/port/waves.js';
import { daylight,prices,stations,towerCost,ships } from '../platform/isle/port/book.js';
import { briefing,lighthouse,merchant,harboredPost,harborResult } from '../platform/isle/port/panels.js';
import { begin,resume,pass,walk,use,kitSave,prepare,night,recordRuns } from '../scripts/harbor-audit.mjs';
import { gaps } from '../scripts/harbor-review.mjs';
import { islePage } from '../scripts/isle-build.mjs';

test('灯港 · first decision explains the beacon, danger, action, price, reward and two real routes',()=>{
  const g=resume(),intro=briefing(g);
  for(const term of ['塔防','雾灯',ships[0].name,'粮船','西口','投石兽','弩台','雾狼','自动迎敌',prices.ore+' 金','begin:buy','begin:mine','begin:free'])
    assert.ok(intro.includes(term),term);
  const before=g.save();
  pass(g,15);
  assert.equal(g.save(),before);
  assert.equal(resume(before).menu.type,'brief');
  assert.ok(!chooseStart(g,'bogus'));
  assert.ok(chooseStart(g,'mine'));assert.equal(g.task().target.kind,'ore');
  assert.ok(!chooseStart(g,'buy'));
  const shopper=begin('buy');
  assert.equal(shopper.task().target.id,'vendor');
  use(shopper,'vendor');
  assert.ok(trade(shopper,'buy','ore'));
  assert.equal(shopper.task().target.id,'bench');
  use(shopper,'bench');
  assert.ok(shopper.craft('kit'));assert.equal(shopper.task().target.id,'west');
  use(shopper,'west');assert.ok(shopper.buildPost('west'));
  assert.equal(shopper.task().target.id,'camp');
});

test('灯港 · contact on foot, automatic walking and a local prompt for both workshop doors, both chests and every resident',()=>{
  const stops=[...stations.map(o=>o.id),'camp','west','east'];
  for(const from of ['camp','vendor','locker','bench','west','east','cook','ore7','wreck']){
    const g=begin();
    walk(g,from);
    const raw=g.save();
    for(const to of stops){
      const branch=resume(raw);
      walk(branch,to);
      assert.equal(branch.current().select?.id,to,from+' -> '+to);
    }
  }
});

test('灯港 · one wallet and finite daily stock across visits, no remote services or free transactions',()=>{
  let g=begin();
  const raw=g.save();
  for(const op of [()=>trade(g,'buy','ore'),()=>deliver(g),()=>g.craft('kit'),()=>g.transfer('wood',false),()=>g.buildPost('west')]){
    assert.ok(!op());assert.equal(g.save(),raw);
  }
  use(g,'vendor');
  assert.ok(trade(g,'buy','ore'));
  assert.equal(g.s.wallet.gold,2);assert.equal(g.bag.count('ore'),2);
  assert.ok(!trade(g,'buy','fish'));
  assert.ok(!trade(g,'sell','wick'));
  assert.ok(trade(g,'sell','ore'));
  assert.ok(trade(g,'sell','berry'));
  g=resume(g.save());use(g,'vendor');
  assert.equal(g.s.wallet.gold,6);
  assert.equal(market(g).stock().find(r=>r.item==='ore').n,0);
  assert.match(merchant(g,{}),/蓝晶卖完了/);
  assert.ok(!trade(g,'buy','ore'));assert.equal(g.s.wallet.gold,6);
  assert.equal(g.bag.count('ore'),1);assert.equal(g.task().target.kind,'ore');
  use(g,'bench');
  const before=g.save();
  assert.ok(!g.craft('kit'));assert.equal(g.save(),before);
});

test('灯港 · the same wood buys either a temporary barrier or a permanent reinforcement',()=>{
  const g=begin();use(g,'bench');
  const raw=g.save(),brace=resume(raw),wall=resume(raw);
  assert.ok(brace.craft('fort'));assert.ok(!brace.craft('fence'));
  assert.equal(lampLife(brace.s),160);
  assert.ok(wall.craft('fence'));assert.ok(!wall.craft('fort'));
  use(wall,'west');assert.ok(placeDefence(wall,'west','fence'));
  assert.equal(lampLife(wall.s),110);
  const w=resume(wall.save());assert.ok(w.s.port.fences.west);
  use(w,'camp');w.start();
  for(let i=0;i<3600&&w.s.night&&!w.s.night.stones;i++)w.step(1/60,{attack:true});
  assert.equal(w.s.night.stones,9);
  w.retreat();
  assert.equal(w.s.last.fences.west,true);
  assert.deepEqual(w.s.port.fences,{});
});

test('灯港 · paid food hand-in affects exactly one night, voluntary retreat cannot be farmed for money',()=>{
  const g=begin();
  use(g,'cook');assert.ok(!deliver(g));
  use(g,'fish0');use(g,'cook');assert.ok(deliver(g));
  assert.ok(!deliver(g));assert.equal(g.s.port.contracts,1);
  const gold=g.s.wallet.gold;
  use(g,'pilot');assert.match(lighthouse(g),/已加护板/);
  assert.ok(g.start());assert.equal(g.s.night.max,146);
  assert.ok(!trade(g,'buy','wood'));assert.ok(!g.craft('fort'));
  g.retreat();
  assert.match(harborResult(g),/撤离/);
  assert.equal(g.s.wallet.gold,gold);assert.equal(lampLife(g.s),110);
  assert.equal(g.s.days,2);assert.equal(g.s.nights,0);
  assert.equal(g.s.port.supply,'late');
});

test('灯港 · ignoring a wolf costs time, fleeing is possible, knockdown preserves the bag',()=>{
  const g=begin('mine');
  g.command('pup','home');
  const bag=structuredClone(g.s.bag);
  walk(g,g.task().target.id);
  assert.ok(g.foes.some(f=>f.alert));
  const away=g.save();
  pass(g,17);
  assert.ok(distance(g.hero,camp)<5);
  assert.ok(g.hero.hp>0&&g.hero.hp<100);
  assert.ok(Math.abs(daylight(1)-g.s.time-g.s.port.remaining-18)<.01);
  assert.deepEqual(g.s.bag,bag);
  const flee=resume(away);
  walk(flee,'camp');
  assert.ok(!flee.foes.some(f=>f.alert));
  assert.ok(Math.abs(daylight(1)-flee.s.time-flee.s.port.remaining)<.01);
});

test('灯港 · a short attack during mining is delivered once, unless interrupted',()=>{
  const miner=begin('mine');
  walk(miner,'ore7');miner.interact();
  assert.equal(miner.hero.pose,'gather');
  assert.ok(miner.hero.busy>0);
  const raw=miner.save();
  for(const action of ['tap','roll','menu']){
    const g=resume(raw),press=attackInput();
    press.tap();press.tap();
    assert.equal(press.read(g,false),false);
    if(action==='roll')g.dodge();
    if(action==='menu'){g.open('bag');press.clear();g.close();}
    let strikes=0;
    for(let i=0;i<70;i++){
      const attack=press.read(g,false);
      if(attack)strikes++;
      g.step(1/60,{attack});
    }
    assert.equal(strikes,action==='tap'?1:0,action);
    assert.equal(g.hero.pose==='swing',action==='tap',action);
    assert.ok(press.read(g,true),'held attack remains available');
  }
});

test('灯港 · the last minute recalls a traveller but still guides each available step in town',()=>{
  const g=begin('mine');
  assert.equal(g.task().target.id,'ore7');
  pass(g,daylight(1)-55);
  const origin=g.save(),field=resume(origin);
  walk(field,'wreck');assert.equal(field.task().target.id,'camp');
  const broke=resume(origin);
  use(broke,'vendor');assert.ok(trade(broke,'buy','wood'));
  assert.equal(broke.task().target.id,'camp','no last-minute mining errand');
  const next=id=>{assert.equal(g.task().target.id,id);use(g,id);};
  next('vendor');assert.ok(trade(g,'buy','ore'));
  next('bench');assert.ok(g.craft('kit'));
  next('west');assert.ok(g.buildPost('west'));
  next('camp');assert.ok(g.s.port.remaining>30);
  assert.ok(night(g).win);
});

test('灯港 · time only passes while playing, a warning precedes the real attack, combat resumes from a flying stone',()=>{
  const g=begin();use(g,'camp');
  pass(g,8);const before=g.s.port.remaining;
  pass(g,30);assert.equal(g.s.port.remaining,before);
  g.close();
  pass(g,before-29);
  assert.equal(g.task().target.id,'vendor');assert.match(g.msg.text,/30 秒/);
  assert.equal(g.s.night,null);
  pass(g,20);assert.equal(g.task().target.id,'camp');assert.match(g.msg.text,/10 秒/);
  pass(g,9.2);assert.equal(g.s.night.wave,1);
  for(let i=0;i<1800&&!g.s.night.rocks.length;i++)g.step(1/60);
  assert.ok(g.s.night.rocks.length);
  const copy=resume(g.save());
  for(const run of [g,copy])pass(run,45,true);
  assert.deepEqual(copy.s.last,g.s.last);
  assert.ok(!g.s.last.held&&g.s.last.stones>0);
  assert.equal(g.s.days,2);
  const again=resume(g.save());
  assert.deepEqual(again.s.last,g.s.last);assert.equal(again.menu.type,'end');
  assert.equal(again.s.wallet.gold,g.s.wallet.gold);
  assert.match(harborResult(again),/未能靠岸/);
});

test('灯港 · forecast and combat share an immutable sequence, upgrades require actual carried materials and steel',()=>{
  const raw=kitSave(),g=prepare(raw,'west');
  const before=structuredClone(forecast(1));
  assert.match(lighthouse(g),/西口/);
  assert.ok(night(g).win);
  assert.deepEqual(forecast(1),before);
  const s=resume(g.save());s.close();
  assert.equal(s.s.port.supply,'docked');
  assert.equal(s.s.store.soup,1);
  assert.equal(s.task().target.id,'vendor');
  use(s,'ore7');use(s,'wood10');
  use(s,'locker');assert.ok(s.transfer('ore',false,true));
  use(s,'west');assert.ok(!s.buildPost('west'));
  assert.equal(s.s.bolts.west,1);
  use(s,'lockerEast');assert.ok(s.transfer('ore',true,true));
  use(s,'west');assert.ok(s.buildPost('west'));
  use(s,'west');assert.match(harboredPost(s),/精铁/);
  assert.ok(!s.buildPost('west'));assert.match(s.msg.text,/精铁/);
  assert.equal(s.s.bolts.west,2);
  assert.ok(!placeDefence(s,'west','move'));
  assert.ok(towerCost[3].star>0);
});

test('灯港 · ports, patrols, wallets, timers and contact prompts never leak into the other three journeys',()=>{
  const g=begin('free');
  for(const id of Object.keys(journeys)){
    const old=new Expedition(id),raw=old.save();
    assert.notEqual(saveKey('harbor'),saveKey(id));
    assert.throws(()=>resume(raw));
    assert.throws(()=>new Expedition(id,g.save()));
    pass(old,4);assert.ok(!old.s.port);assert.equal(old.foes.length,0);
    assert.equal(old.world.some(o=>o.id==='vendor'),false);
    assert.equal(old.blueprints.kit,undefined);
  }
  const prior=new Expedition('mill');
  prior.s.built.mill=true;prior.open('end','mill');
  assert.match(endScreen(prior),/data-do="continue:trail"/);
  prior.s.built.tree=true;prior.open('end','tree');
  assert.match(endScreen(prior),/data-do="continue:watch"/);
  assert.doesNotMatch(endScreen(prior),/continue:harbor/);
  const watch=new Expedition('watch');
  use(watch,'wreck');watch.command('pup','east');use(watch,'camp');watch.start();
  pass(watch,8,true);
  const back=new Expedition('watch',watch.save());
  pass(back,58,true);
  assert.deepEqual(Object.keys(back.s.last.first).sort(),['at','side']);
  assert.ok(!Object.hasOwn(back.s.last,'stones'));
  for(const key of ['wallet','port','bolts']){
    const state=JSON.parse(g.save());delete state[key];
    assert.throws(()=>resume(JSON.stringify(state)));
  }
});

test('灯港 · equipped companion moves cargo in the world, the same warehouse remains usable after a mid-day save',()=>{
  const g=begin('mine');use(g,'ore7',true);pass(g,3,true);
  const carried=g.bag.count('ore');
  assert.ok(carried>1);
  g.command('pup','courier');
  assert.equal(g.s.pets[0].order,'courier');
  assert.equal(g.bag.count('ore'),0);
  assert.equal(g.task().target.id,'bench');
  const next=resume(g.save());
  walk(next,'bench');
  pass(next,6);
  assert.equal(next.s.pets[0].runs,1);
  assert.equal(next.s.store.ore,carried);
  assert.ok(next.craft('kit'));assert.equal(next.s.store.ore,carried-2);
});

const read=async file=>JSON.parse(await fs.readFile(new URL('../docs/'+file,import.meta.url),'utf8'));
test('灯港 · walking a different road, erasing the choice, and keeping a deliberate short outing are distinct',async()=>{
  // The release test below replays these battles. Mutate copies only.
  const rows=(await read('data/acceptance/harbor-runs.json')).battles.tests;
  const selected=['同起点布防与亲自补位'];
  const inspect=tests=>gaps({battles:{tests}}, {}, selected);
  assert.deepEqual(inspect(rows),[]);
  assert.deepEqual(inspect(rows.slice(1)),selected,'missing control group');
  const mismatched=structuredClone(rows);
  mismatched[0].start.x++;
  assert.deepEqual(inspect(mismatched),selected,'different hero positions');
  // Replay the observed old no-tower result, without treating the previous
  // trip as a controlled experiment on this build.
  const old=(await read('data/acceptance/isle-runs.json')).watch.find(t=>t.front&&t.order==='home');
  assert.ok(old.held&&old.health===110);
  const erased=structuredClone(rows);
  erased[0].win=old.held;erased[0].lamp=old.health;
  assert.deepEqual(inspect(erased),selected);
  const quiet=new Expedition('mill');pass(quiet,10);
  assert.ok(!quiet.s.night&&!quiet.s.port);
  assert.deepEqual(gaps({}, {}, []),[],'no defence promise on a peaceful trip');
});

test('SU.32 · the saved playable page, evidence and selected decisions agree for this exact release',async()=>{
  const [step,pages,runs]=await Promise.all([
    read('plan.json').then(p=>p.items.find(t=>t.id==='SU.32')),
    read('data/acceptance/harbor.json'),read('data/acceptance/harbor-runs.json'),
  ]);
  const entry=[step,...step.history].map(t=>t.acceptance?.['基础设计'])
    .find(d=>d?.work===pages.work&&d?.version===pages.version);
  assert.ok(entry?.evidence.some(e=>e.stage==='设计取舍'&&e.version===pages.version&&
    e.work===pages.work&&e.source==='docs/data/acceptance/harbor.json'&&e.result==='passed'));
  assert.equal(runs.work,pages.work);assert.equal(runs.version,pages.version);
  assert.deepEqual(Object.keys(pages.results).sort(),['desktop','landscape','portrait','small']);
  for(const [id,v] of Object.entries(pages.results)){
    assert.ok(v.completed);assert.equal(v.version,pages.version);
    assert.equal(v.input,id==='desktop'?'keyboard + mouse':'touch');
    assert.ok(v.screens.includes('brief'));
  }
  if(step.status==='doing'&&entry===step.acceptance['基础设计']){
    const live=await islePage();
    assert.equal(live.version,pages.version);
    assert.doesNotMatch(live.body,/<script[^>]*\ssrc=|<link[^>]*\brel="stylesheet"/i);
    assert.deepEqual({work:runs.work,version:live.version,...recordRuns()},runs);
  }
  const v=pages.results;
  assert.ok(v.desktop.rolled&&v.desktop.first.won&&v.desktop.second.won);
  assert.equal(v.desktop.stockLeft,2);assert.equal(v.landscape.kept,1);
  assert.deepEqual(gaps(runs,v),[]);
  const noOpening=structuredClone(v);noOpening.landscape.opening=false;
  assert.deepEqual(gaps(runs,noOpening),['出发前看见目标与两条路线']);
  const unfinished=structuredClone(v);delete unfinished.desktop.third;
  assert.deepEqual(gaps(runs,unfinished),['三船归港与后续航次']);
  const cramped=structuredClone(v);Object.assign(cramped.landscape.grid,{min:14,max:180});
  assert.deepEqual(gaps(runs,cramped),['背包格子与信物能点到']);
  const sameRoute=structuredClone(runs);sameRoute.shopping=sameRoute.nights;
  assert.deepEqual(gaps(sameRoute,v),['镇内买卖与出门采集']);
  const noDelivery=structuredClone(runs);
  noDelivery.battles.tests.find(t=>t.tower==='west').morning.ore=0;
  assert.deepEqual(gaps(noDelivery,v),['输赢改变次日与重试']);
});

test('SU.32 · the original three trips were also walked through on the release with the new town',async()=>{
  const [old,legacy,port]=await Promise.all(['isle','harbor-legacy','harbor'].map(id=>
    read('data/acceptance/'+id+'.json')));
  assert.equal(legacy.version,port.version);
  assert.equal(legacy.work,old.work);
  for(const [id,prior] of Object.entries(old.results)){
    const result=legacy.results[id];
    assert.ok(result?.completed,id);
    assert.equal(result.version,port.version);
    for(const key of ['input','width','height'])assert.equal(result[key],prior[key]);
  }
  for(const id of ['mill','watch'])assert.deepEqual(legacy.results[id].carry,old.results[id].carry);
  for(const id of ['trail','taming'])assert.deepEqual(legacy.results[id].orders,old.results[id].orders);
  assert.equal(legacy.results.watch.loss.held,false);
  assert.ok(legacy.results.motion.rolled&&legacy.results.motion.jumped);
});

test('灯港 · a retry keeps its ship, but advances the night exactly once in the log and save',()=>{
  const g=prepare(kitSave(),'east');
  assert.equal(night(g).win,false);g.close();
  use(g,'east');assert.ok(placeDefence(g,'east','move'));
  use(g,'west');assert.ok(g.buildPost('west'));
  use(g,'camp');assert.ok(night(g).win);
  const reopened=resume(g.save());
  const lines=reopened.s.log.filter(l=>/^第 \d+ 夜/.test(l));
  assert.equal(lines.length,2);
  assert.match(lines[0],/第 2 夜 · 白鹭号靠港/);
  assert.match(lines[1],/第 1 夜 · 白鹭号未靠岸/);
  assert.equal(reopened.s.days,3);
  assert.equal(reopened.s.nights,1);
  assert.equal(reopened.s.last.day,2);
});

test('灯港 · a trading route through the three ships spends real sales, cargo and both nights of pay',()=>{
  const g=prepare(kitSave(),'west');
  assert.ok(night(g).win);
  g.close();assert.ok(g.wear('medal'));
  use(g,'vendor');
  assert.ok(trade(g,'buy','ore')&&trade(g,'buy','ore'));
  assert.equal(g.s.wallet.gold,0);
  use(g,'smith');assert.ok(g.craft('kit'));
  use(g,'east');assert.ok(g.buildPost('east'));
  use(g,'camp');assert.ok(night(g).win);
  g.close();
  assert.equal(g.s.nights,2);assert.equal(g.s.store.ore,1);
  use(g,'vendor');
  assert.ok(trade(g,'buy','wood')&&trade(g,'buy','wood'));
  assert.ok(!trade(g,'buy','ore'));assert.equal(g.s.wallet.gold,5);
  assert.ok(trade(g,'sell','berry'));assert.ok(trade(g,'buy','ore'));
  assert.equal(g.task().target.id,'locker');
  use(g,'locker');assert.ok(g.transfer('ore',true));
  assert.equal(g.task().target.id,'west');
  use(g,'west');assert.ok(g.buildPost('west'));
  assert.equal(g.s.wallet.gold,0);
  use(g,'camp');assert.ok(night(g).win);
  assert.ok(g.won);assert.equal(g.s.store.star,1);
  assert.match(harborResult(g),/三船归港/);
});
