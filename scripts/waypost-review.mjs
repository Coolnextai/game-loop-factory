// SU.33, optional after delivery. Join the two recorded walks without
// opening a browser again. This route's choices are specific to the sample.
// node scripts/waypost-review.mjs <directory> --save docs/data/acceptance/waypost.json
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { digest, runtimeId, receipt } from './review-receipt.mjs';
import { requestedExperiences } from '../src/act/plays.js';
import { PEOPLE } from '../src/act/mods/people.js';
import { THINGS } from '../src/act/mods/things.js';

const spec = JSON.parse(fs.readFileSync(new URL('../src/act/levels/waypost.json', import.meta.url)));
const count = (s, id) => Array.isArray(s?.bag) && id
  ? s.bag.reduce((n, b) => n + (b?.item === id ? b.n : 0), 0) : NaN;
const item = (id) => spec.items.find(x => x.id === id);
const persistent = ({ xz, ...s }) => digest(s); // keep:true brings the hero back to the station, not their old spot

// The walk records x and z to the nearest cm. Check the three places where
// the player used the normal close-range action, not a minimum trip length.
function inReach(state, target, reach) {
  const pos = state?.xz;
  if (!Array.isArray(pos) || pos.length !== 2 || !pos.every(Number.isFinite) || !target?.at) return false;
  return Math.hypot(pos[0] - target.at[0], pos[1] - target.at[2]) <= reach + Math.SQRT2 * .005;
}

// Optional --controls capture. The envelope is measured at chest height
// in CSS pixels, so a different viewport or standing on either side works.
export function framedPair({framing,viewport}, person) {
  const inside = v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite) &&
    0 <= v[0] && v[0] < v[1] && v[1] <= viewport?.width;
  const {id,hero,speaker} = framing || {};
  return id === person && inside(hero) && inside(speaker) &&
    (hero[1] < speaker[0] || speaker[1] < hero[0]);
}

export function inspectWalk(trace, input, build) {
  if (!trace || trace.input !== input || trace.work !== spec.name || trace.version !== build) return ['作品、设备或线上版本不符'];
  const { first, changed, used, accepted, brought, paid, reopened, departed } = trace;
  const gaps = [];
  const check = (ok, what) => { if (!ok) gaps.push(what); };
  const [quest] = spec.quests;
  const person = spec.pieces.find(p => p.quests?.includes(quest.id));
  const chest = spec.pieces.find(p => p.kind === 'chest' && p.id === quest.where);
  const talkReach = spec.tune?.people?.reach ?? PEOPLE.reach;
  const openReach = spec.tune?.things?.reach ?? THINGS.reach;
  const prize = quest.reward.find(x => x.give).give;
  const gold = quest.reward.find(x => x.earn).earn;
  const mail = quest.goal.has;
  const wear = item(changed?.gear?.body);
  check(Array.isArray(trace.packOpens) && trace.packOpens.length >= 4 && trace.packOpens.every(t => t === '背包'), '独立打开背包');
  check(trace.near === person.name && trace.nextAction?.includes('看悬赏') && trace.cancelled &&
    first?.post === 'offered' && accepted?.post === 'active', '找到交谈对象，能中止再接单');
  check(inReach(accepted, person, talkReach), '在驿长身边接单');
  check(inReach(brought, chest, openReach), '出门到取件点开箱');
  check(inReach(paid, person, talkReach), '返回驿长身边交付');
  check(wear?.look && first?.gear?.body && first.gear.body !== wear.id && count(first, wear.id) === 1 &&
    count(changed, first.gear.body) === 1 && count(changed, wear.id) === 0 &&
    changed.shown?.body?.endsWith(':' + wear.look.color) && trace.outfitChanged &&
    changed.run > first.run && changed.hp < first.hp && changed.stamina > first.stamina, '换装、外观和实际能力变化');
  check(used && count(changed,'tea') - count(used,'tea') === 1 && count(reopened,'tea') === count(used,'tea'), '确认使用并保留余量');
  check(Array.isArray(accepted?.opened) && !accepted.opened.includes(quest.where) &&
    brought?.opened?.includes(quest.where) && brought.post === 'ready' &&
    count(accepted,mail) === 0 && count(brought,mail) === quest.goal.n &&
    count(brought,'pendant') === count(accepted,'pendant') + 1, '开箱后实际带上邮袋和挂坠');
  check(paid?.opened?.includes(quest.where) && count(paid,'pendant') === count(brought,'pendant') &&
    paid.gear?.body === wear?.id && count(paid,first?.gear?.body) === 1, '交付保留挂坠、旧衣和穿戴');
  check(first && paid?.post === 'done' && count(paid,mail) === 0 && paid.gold === first.gold + gold &&
    paid.gear?.charm === prize && paid.shown?.charm && paid.run > changed?.run &&
    trace.wornStats?.join('/') === [paid.stamina,paid.run].join('/'), '交付只扣一次并戴上报酬');
  check(paid && reopened && persistent(paid) === persistent(reopened) &&
    trace.reopenedSheet?.includes(item(prize).name) && trace.completed, '重开后存档、身上和行囊一致');
  // A saved stat and a usable reward are different claims. On this trip we
  // run past the station again, towards the same box, at the displayed pace.
  check(departed?.visible === true && Number.isFinite(departed.yaw) && Number.isFinite(departed.speed) &&
    departed.speed > 0 && Math.abs(departed.speed - reopened?.run) < .01 &&
    Array.isArray(departed.xz) && departed.xz.length === 2 && departed.xz.every(Number.isFinite) &&
    !inReach(departed,person,talkReach) && inReach(departed,chest,
      Math.hypot(chest.at[0]-person.at[0],chest.at[2]-person.at[2])-talkReach), '读档后再次出门，人物可见且实速与穿戴一致');
  if ('framing' in trace) check(framedPair(trace,person.id), '对准后驿长与主角都在画面内，身体没有重叠');
  return gaps;
}

export function reviewWalks({desk,touch}, build) {
  const gaps = [...inspectWalk(desk,'keyboard + mouse',build), ...inspectWalk(touch,'touch',build)];
  const [{id,name,ask}] = requestedExperiences({expected:['inventory']});
  const framed = desk?.framing && touch?.framing ? '两端近身对准后，驿长与主角同框且身体分开。' : '';
  const fact = gaps.length ? [...new Set(gaps)].join('、') :
    `键鼠和模拟触屏均在近身说话之外打开背包。换装后跑速 ${desk.first.run} → ${desk.changed.run}，戴上报酬后 ${desk.paid.run}。交付后 ${desk.paid.gold} 金，读档保留物品、穿戴和委托结果。两端再次出门均跑到每秒 ${desk.paid.run} 米，人物可见。${framed}`;
  return { id, name, ask, expected:true, status:gaps.length ? 'gap' : 'observed', fact, basis:'线上实走' };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [dir, flag, output] = process.argv.slice(2);
  if (!dir || flag !== '--save' || !output) throw Error('需要走查目录和 --save 文件名');
  const git = (...args) => execFileSync('git',args,{encoding:'utf8'}).trim();
  if (git('status','--porcelain','--','src/act','platform/src','package-lock.json','scripts/experience-audit.mjs'))
    throw Error('运行时代码或关卡有本地变化，无法匹配线上版。');
  const build = git('rev-parse','HEAD').slice(0,7);
  const evidence = Object.fromEntries(['desk','touch'].map(k =>
    [k,JSON.parse(fs.readFileSync(path.join(dir,k+'.json'),'utf8'))]));
  const observation = reviewWalks(evidence,build);
  if (observation.status !== 'observed') throw Error(observation.fact);
  const row = receipt(runtimeId(), {
    title:spec.name, build, fingerprint:digest(spec), expected:[observation.id],
    review:{items:[observation]}, evidence,
  });
  fs.writeFileSync(output, JSON.stringify({results:[row]},null,2)+'\n');
  console.log(row.build, row.revision, observation.fact);
}
