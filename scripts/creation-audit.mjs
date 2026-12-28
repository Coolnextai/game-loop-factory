// SU.64. Offline probes, no model calls. Measure this checkout, not a quality score.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import R from '@dimforge/rapier3d-compat';
import { writeBlueprintPair } from './write-sample.mjs';
import { parseWork } from '../platform/src/works.js';
import { firstInstructions, makeFirst } from '../src/act/first.js';
import { intentPrompt, playsOfIntent, planPrompt } from '../src/act/gameplay-brief.js';
import { apply, firstPrompt, SYSTEM, checkDraft } from '../src/act/remake.js';
import { configOf, aiContext, COMPONENTS } from '../src/act/config.js';
import { PLAYS, playsOf } from '../src/act/plays.js';
import { PARTS } from '../src/act/parts.js';
import { MODS } from '../src/act/mods/index.js';
import { KITS } from '../src/act/kits/catalog.js';
import { STIMULI, PROPS, DOES } from '../src/act/react.js';
import { DOS, WHENS } from '../src/act/behave.js';
import { observations, reviewExperience } from '../src/act/experience.js';
import { createWorld, startMeta } from '../src/act/world.js';
import { defender } from '../src/act/hold.js';
import { cleanMeta } from '../src/act/save.js';
import { makeScene, run } from '../src/act/sim.js';

const load = id => JSON.parse(fs.readFileSync(new URL('../docs/data/gameplay/' + id + '.json', import.meta.url)));
const keys = x => Object.keys(x).length;
const report = { inventory: {
  plays: Object.keys(PLAYS), modules: MODS.length, parts: PARTS.length, configs: COMPONENTS.length,
  kits: KITS.length, stimuli: keys(STIMULI), properties: keys(PROPS), responses: keys(DOES),
  actorActions: keys(DOS), actorTests: keys(WHENS), observations: Object.keys(observations),
} };
const intent = { 地貌:'陆地', 收服:'否', 守卫:'是', ground:'land', cover:'harbor',
  defence:{ lanes:2, waves:3, cycle:'watch', routes:false, funds:30 } };
report.prompts = { intent: intentPrompt.length, directedExample: planPrompt(intent).length,
  direct: firstInstructions().length, editSystem: SYSTEM.length };
report.intentChoices = ['否','是'].flatMap(收服 => ['否','是'].map(守卫 => ({ 收服, 守卫, plays: playsOfIntent({收服,守卫}) })));

await R.init();
const { wish, input } = load('nightwatch');
const desk = load('lostfound');
const basic = async (plan, text = wish) => {
  const result = await makeFirst(R, { text, plan });
  return result.why || result.game;
};
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'glf-creation-'));
async function pair() {
  try {
    await writeBlueprintPair(dir, 'nightwatch', 'lostfound', 'SU.64');
    return ['nightwatch','lostfound'].map(id => {
      const work = parseWork(fs.readFileSync(path.join(dir, id + '.glf.json'), 'utf8'));
      if (work.why) throw Error(work.why);
      return work.game;
    });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const [raw, edited] = await pair();

const probes = {
  quests: { ...input, quests:desk.quests },
  ownership: { ...input, tactics:{...input.tactics, claims:desk.quests} },
  courier: { title:'群岛送件', plays:['courier'], cannot:[], graph:{
    ground:'water', origin:['港口','harbor',12,1], branches:[['收件处','grove','港口','bridge','东',28,10,2]],
    paths:[], bridges:[], supplies:[],
  } },
};
report.blueprints = {};
for (const [id, plan] of Object.entries(probes)) {
  const result = await basic(plan, id === 'courier' ? '沿群岛送件，凭签收结束，不战斗。' : wish);
  report.blueprints[id] = typeof result === 'string' ? result : { plays:result.camp.plays, quests:result.camp.quests?.length || 0 };
}
const games = { nightwatch:raw, lostfound:edited };
for (const id of ['mist','rebuild']) {
  const { wish, input } = load(id);
  games[id] = await basic(input, wish);
}
report.works = {};
for (const [id, game] of Object.entries(games)) {
  if (typeof game === 'string') { report.works[id] = game; continue; }
  const {camp} = game;
  const prompt = firstPrompt(camp.name, game, '只改第一项');
  report.works[id] = { plays:camp.plays, startupIssues:checkDraft(R, camp.name, game),
    editUser: prompt.length, config:aiContext(camp.name, game).length,
    observations:reviewExperience(camp).items.map(i => i.id) };
}
const c = edited.camp;
const request = '把铜铃真失主的证词改短，保留原来的对错和奖励';
const prompt = firstPrompt(c.name, edited, request);
const swap = structuredClone(edited);
const [dog, mouse] = ['claim1','claim2'].map(id => swap.camp.quests.find(q => q.id === id));
[dog.reward, mouse.reward] = [mouse.reward, dog.reward];
function chooseMouse(camp) {
  const w = createWorld({ ...camp, meta:startMeta(camp) });
  w.step();
  for (const action of ['take','turnIn']) {
    const why = w.quests[action]('claim2');
    if (why) throw Error(why);
  }
  w.step();
  w.step();
  return { gold:w.state.wallet.gold, chime:w.bag.count('chime'), fakebell:w.bag.count('fakebell') };
}
report.counter = {
  request, editUser:prompt.length, original:chooseMouse(c), swapped:chooseMouse(swap.camp), swappedIssues:checkDraft(R,c.name,swap),
  samePrompt:prompt === firstPrompt(c.name, swap, request),
  savedBag:cleanMeta({bag:[{item:'bell',n:1,serial:'A',owner:'client'}]},
    {items:new Map(c.items.map(i => [i.id,i]))}).meta.bag,
  clueInPrompt:prompt.includes('三道新抓痕'), linkInPrompt:prompt.includes('receipt2'),
  fields:configOf(c.name, edited).find(x => x.id === 'quest')?.entries.find(e => e.id === 'claim2')?.fields,
  reviewAfterRemoval:reviewExperience(raw.camp, {}, { before:c }).changes,
  goals:playsOf(c).map(p => p.goal)
};
report.edit = {};
for (const change of [
  {op:'set',of:'quest',id:'claim2',k:'name',v:'铜铃认领'},
  {op:'set',of:'quest',id:'claim2',k:'text',v:'铃内多了一枚小脚印'},
  {op:'react',on:'fire',has:'living',does:'daze'},
  {op:'react',on:'fire',has:'living',does:'transfer'},
  {op:'kits',add:['行囊']},
]) {
  const r = apply(c.name, edited, [change]);
  report.edit[change.k || change.does || change.op] = r.why || { draft:checkDraft(R, c.name, r.game), said:r.said };
}

// Same fresh start. No claims or hero attacks. The game decides who wins.
function defend(camp) {
  const sc = makeScene(R, camp, { combat:true });
  try {
    const mod = id => sc.mods.find(m => m.id === id);
    run(sc, .2);
    const line = mod('line'), waves = mod('waves');
    const built = !!line.build('post2', camp.line.builds[0].id);
    const called = !!waves.call();
    let seconds = 0;
    const samples = [];
    while (!sc.plays.readout().td?.end && seconds < 120) {
      run(sc, 1); seconds++;
      if ([10,60,120].includes(seconds)) samples.push({seconds, foes:sc.cb.foes.filter(f => !f.dormant && f.hp > 0).map(f => [f.id, f.ch.feet.map(n => +n.toFixed(1))])});
    }
    return { built, called, seconds, samples, wave:waves.readout().wave,
      outcome:sc.plays.readout().td.end, hp:line.readout().guard.hp };
  } finally {
    try { sc.cb.nav.dispose(); } finally { sc.phys.world.free(); }
  }
}

function walkAndFight(camp,stepAside) {
  const sc = makeScene(R, camp, {combat:true});
  try {
    const line = sc.mods.find(m => m.id==='line'), waves = sc.mods.find(m=>m.id==='waves');
    run(sc, 1, () => ({move:[stepAside ? 1 : 0,0]}));
    const at = sc.ch.feet.map(n => +n.toFixed(2));
    const input = defender(sc, [{post:'post3',what:camp.line.builds[0].id}], {fight:true});
    waves.call();
    let t = 0;
    while (!sc.plays.readout().td.end && t<90) {
      run(sc, 1, s => input(t+s));
      t++;
    }
    return {at,t, end:sc.plays.readout().td.end, guard:line.readout().guard.hp,
      wave:waves.readout().wave, put:line.readout().put.length, bag:sc.world.state.bag};
  } finally {
    try { sc.cb.nav.dispose(); } finally { sc.phys.world.free(); }
  }
}
report.withoutClaims = {
  waitAtPost2:{ blueprint:defend(raw.camp), counter:defend(c) },
  fightWithPost3:{ blueprint:walkAndFight(raw.camp,false), counter:walkAndFight(c,false) },
  stepAsideAndFightWithPost3:{ blueprint:walkAndFight(raw.camp,true), counter:walkAndFight(c,true) },
};
console.log(JSON.stringify(report,null,2));
