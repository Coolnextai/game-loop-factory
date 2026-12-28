import {createWatchClock} from '../watch-clock.js';
import {checkSkies} from '../heavens.js';
// Gameplay: hold a place against waves (样板关 SP.19, docs/22 §4 layer 3: "夜里改成守城"). The foes with
// wave: n (level.js: asleep until woken, like a boss's men) come one wave after another once the hero
// comes within r of the place: the next wave a few seconds after the last foe of this one is down. The
// last wave down: held. Its flag is set (a gate, a bounty, a building may wait on it) and gold paid.
//   level.waves: { at: [x, z], r?: 12, gap?: 4, prep?: 0, flag?, gold?, name? }
//   watch.regroup: keep the field open until the player calls the next wave or returns at dawn.
//   prep: s to get ready once the hero is there, before the first wave (SG.1: to put things on a line, mods/line.js)
//   events: { type: 'waves-start', of, text }, { type: 'wave', n, of, text }, { type: 'held', flag, gold, text },
//     { type: 'wave-next', n, what, text } (what is coming next and from where: before the first wave, between waves)
// The pace (spawns.js, SB.4): the foes of a wave come at once (the peak), then the lull before the next is gap s, longer
// (× lull) when the hero is hurt (under hurt of the hero's health), as a director lets the player breathe (Left 4 Dead);
// and a wave's spare foes (a table's spare, spawns.js) come too when the hero has it easy (over easy of the hero's health).
// Before each wave the player is told what comes and from which side, so the lull is for getting ready.
// The foes are placed by hand (wave: n) or made from a table (level.waves.table: spawns.js, filled by level.js).
// A wave may bring a boss (a table row's boss, or a foe placed with boss: true; SB.5): its omen is said before it
// comes (the next wave's words name it), a warning when it comes ({ type: 'boss-come', id, name, text }), and while
// it is up its health is on the status line; its phases are its kind's (combat.js: rage, phases).
// The next wave may be called early (SB.5b, T8 of docs/29 §2.5): before the first or between two, for early gold a
// second saved (level.waves.early, else WAVES.early); call() does it (mods/grow.js offers it at the kept thing).
import { SPAWN, waveWords, dirWord } from '../spawns.js';
import { threats } from '../tactics-rules.js';
import { activeFoe } from '../react.js';
import { planOf } from '../jobs.js';

export const CAMP_RADIUS = 22; // shared with overhead framing in a watch campaign
export const WAVES = { r: 12, gap: 4, prep: 0, early: 1, notice: 12, lull: SPAWN.lull, hurt: SPAWN.hurt, easy: SPAWN.easy };
const hyp = (x, z) => Math.sqrt(x * x + z * z);

export function createWaves({ level, hero, combat, world }) {
  if (!combat) throw new Error('holding a place needs the fight');
  const w = level.waves;
  const chapters=w.watch?.chapters, chapter=chapters?.[level.cycle];
  let away = false, departure = null;
  const focus = chapters && w.watch.focus;
  const reunion=w.watch?.reunion && level.spots.find(p=>p.id===w.watch.reunion);
  // The companion guide already points out nearby caches in combined play.
  // A lone defender still needs a way to find the optional supply trip.
  const supplies=!level.pets && combat.foes.some(f=>f.def?.assault)
    ? (level.spots||[]).filter(c=>c.kind==='chest'&&!c.lock&&c.drops?.some(d=>d.gold)) : [];
  let things, wilds;
  function supplyHint() {
    if(!supplies.length||!things) return null;
    const {opened}=things.readout();
    const metres=c=>hyp(c.at[0]-hero.feet[0],c.at[2]-hero.feet[2]);
    const cache=supplies.filter(c=>!opened.includes(c.id)).sort((a,b)=>metres(a)-metres(b))[0];
    if(!cache) return null;
    const gold=cache.drops.reduce((v,d)=>v+(d.gold||0),0);
    return {id:'waves-supply',text:(cache.name||'补给')+' '+gold+' 金 · '+dirWord(hero.feet,cache.at)+' '+Math.round(metres(cache))+' 米'};
  }
  const ns = [...new Set(level.foes.filter((f) => f.wave).map((f) => f.wave))].sort((a, b) => a - b);
  if (!ns.length) throw new Error('waves: no foe has a wave');
  const name = w.name || '这里';
  let daylight = 0;
  const odd=checkSkies(w.watch?.skies);
  if(odd.length)throw Error(odd.join('；'));
  const clock=createWatchClock({config:w.watch?.clock,world,hero,focus:focus || w.at,dusk:w.watch?.dusk});
  let wiped=false;
  let hurry=1, pace=1; // how fast the camp's time goes this step (mods/calm.js asks for it, a step at a time)
  const hour = () => !w.watch ? null : clock ? clock.hour() : done ? 'dawn' : i >= 0 ? 'night' : daylight >= w.watch.dusk ? 'dusk' : 'day';
  const events = [];
  let i = -1; let gap = 0; let done = !!(w.flag && world?.state.flags[w.flag]); let ready = null; // ready: s of getting ready left
  const of = ns.length;
  // a wave's foes: its own, and its spare ones when they were called (the hero had it easy when it was told)
  const spare = (f) => f.wake?.endsWith('-spare');
  const more = new Set(); // the waves whose spare foes come
  // Those beaten by day where they waited (mods/wilds.js) do not march.
  // After a lost night the army comes back short of men, its engines first (watch.mercy: { cut, most }).
  const weary = new Set(), mercy = w.watch?.mercy, falls = world?.state.stats.falls || 0;
  if (mercy && falls) for (const n of ns) {
    const kin = level.foes.filter((f) => f.wave === n && !f.boss && !spare(f));
    const heavy = (f) => { const x = combat.foes.find((g) => g.id === f.id); return x?.def.rank === 'mortar' ? 2 : x?.def.rank === 'battery' ? 1 : 0; };
    const take = Math.max(0, Math.min(Math.round(kin.length * Math.min(mercy.most, mercy.cut * falls)), kin.length - 2));
    for (const f of [...kin].reverse().sort((a, b) => heavy(b) - heavy(a)).slice(0, take)) weary.add(f.id);
  }
  // What wave k is out for (jobs.js), in a word.
  const planName = (k) => planOf(level.line?.squad?.plans, level.cycle, k)?.name || null;
  const inWave = (n) => { const cut = wilds?.cut; return level.foes.filter((f) => f.wave === n && !cut?.has(f.id) && !weary.has(f.id) && (!spare(f) || more.has(n))).map((f) => f.id); };
  const down = (n) => inWave(n).every((id) => combat.isDown(id));
  const where = [w.at[0], 0, w.at[1]];
  // a wave's boss: a foe put there as one (a table's boss), or one of a boss kind (combat.js: boss)
  const bossOf = (n) => {
    const ours = level.foes.filter((f) => f.wave === n).map((f) => [f, combat.foes.find((x) => x.id === f.id)]).filter(([, x]) => x);
    return (ours.find(([f]) => f.boss) || ours.find(([, x]) => x.def?.boss))?.[1] || null;
  };
  // what wave k is, in words: "狼×3、头狼，从北边来；还有首领：狼王"
  // where a foe comes in, in words: its spawn point's name, else the side it is on
  const fromOf = (f) => { const e = level.foes.find((x) => x.id === f.id); const sp = e?.from && level.spots.find((x) => x.kind === 'spawner' && x.id === e.from); return sp?.name || null; };
  const whatOf = (k) => {
    const b = bossOf(ns[k]);
    const group=inWave(ns[k]).map(id=>combat.foes.find(f=>f.id===id));
    if (group.length && group.every(f=>threats[f?.def.assault])) {
      const routes=[...new Set(group.map(f=>fromOf(f)||dirWord(where,f.home)))];
      const kinds=[...new Set(group.map(f=>f.def.element+'系'+threats[f.def.assault].hint))];
      return routes.join('、')+' '+group.length+'只 · '+kinds.join(' / ');
    }
    if (b?.def.rage?.arrowWard && b.def.rage.preview) return b.def.rage.preview;
    if (b?.def.steadfast) return b.name + ' · 重甲，不吃击退 · ' + new Set(group.map(fromOf)).size + ' 路夹击';
    const words = waveWords(inWave(ns[k]).map((id) => combat.foes.find((x) => x.id === id)).filter((f) => f && f !== b).map((f) => ({ name: f.def.name || f.type, at: f.home, from: fromOf(f) })), where);
    return b ? `${words ? `${words}；` : ''}还有首领：${b.def.name || b.type}` : words;
  };
  const bossUp = () => { const b = i >= 0 ? bossOf(ns[i]) : null; return activeFoe(b) ? b : null; };
  let next = ''; // what comes next, said while the player gets ready
  const hp = () => combat.hero.hp / (combat.hero.hpMax || 1);
  let approaching;
  const tell = (k) => {
    const easy = k > 0 && hp() >= (w.easy ?? WAVES.easy) && level.foes.some((f) => f.wave === ns[k] && spare(f));
    if (easy) more.add(ns[k]);
    next = whatOf(k);
    approaching = new Set();
    for (const id of inWave(ns[k])) {
      const lane = level.foes.find(f => f.id === id)?.lane;
      if (lane) approaching.add(lane);
    }
    events.push({ type: 'wave-next', n: k + 1, what: next, more: easy, text: `下一波${planName(k) ? '（' + planName(k) + '）' : ''}：${next}${easy ? '（打得轻松，多来几个）' : ''}` });
  };
  // the lull before the next wave: longer when the hero is hurt
  const lull = () => (w.gap ?? WAVES.gap) * (hp() < (w.hurt ?? WAVES.hurt) ? (w.lull ?? WAVES.lull) : 1);
  const start = (k) => {
    for (const id of [...(wilds?.cut || []), ...weary]) { const f = combat.foes.find((x) => x.id === id); if (f?.dormant) f.wake = 'beaten'; }
    i = k; next = ''; combat.wake(`wave-${ns[k]}`); if (more.has(ns[k])) combat.wake(`wave-${ns[k]}-spare`);
    for (const id of inWave(ns[k])) { const f = combat.foes.find((x) => x.id === id); if (f) { f.aware = true; f.watch = false; } }
    events.push(k === 0 ? { type: 'waves-start', of, text: `守住${name}：敌人分 ${of} 波来了` } : { type: 'wave', n: k + 1, of, text: `第 ${k + 1} 波（共 ${of} 波）` });
    const b = bossOf(ns[k]);
    if (b) events.push({ type: 'boss-come', id: b.id, name: b.def.name || b.type, text: `首领来了：${b.def.name || b.type}，从${fromOf(b) || dirWord(where, b.home)}来` });
  };
  // By the clock (clock.every): beating a wave fast buys time, being slow brings the next on top of it.
  const beaten = () => i >= 0 && ns.slice(0, i + 1).every(down);
  const due = () => (i + 1) * clock.every - clock.into;
  const lullNow = () => clock?.every ? beaten() : true;
  /** Can the next wave be called now, and for what: { secs saved, gold } or null. */
  const canCall = () => {
    if (done || away) return null;
    if (w.manual && i < 0) return { secs: 0, gold: 0, manual: true };
    let secs = null;
    if (i < 0) { if (ready != null && ready > 0) secs = ready; } else if (i < ns.length - 1 && down(ns[i])) secs = Math.max(0, lull() - gap);
    if (secs == null) return null;
    if (w.watch?.regroup && i>=0 && next) return {secs:0,gold:0,regroup:true};
    if (secs < 1) return null;
    return { secs, gold: Math.round(secs * (w.early ?? WAVES.early)) };
  };
  return {
    events,clock,
    /** The next step counts for this many on the clock. */
    hasten(n){hurry=n;},
    /** How many seconds of the camp's time a second is, this step: for what goes by the clock. */
    get pace(){return pace;},
    /** Who stays away tonight, having lost men last time. */
    planName,
    get weary(){return weary.size;},
    /** Nobody is coming just now: by day, on a night of truce, and once the last of them is beaten. */
    get quiet(){return !done && (clock ? !clock.raid || wiped : i<0);},
    get spectating(){return !!clock?.spectating;},
    canCall:()=>clock?null:canCall(),
    // Only the announced wave, including reinforcements actually called.
    muster:()=>!done && (i<0 || next) && canCall() ? inWave(ns[i+1]) : [],
    join(mods) { things=mods.find(m=>m.id==='things'); wilds=mods.find(m=>m.id==='wilds'); },
    visit(value) { away = value; if (away) departure = null; },
    get away(){return away;},
    get held() { return done; },
    // A cleared watch can leave the field live. Exploration never re-arms a wave.
    get aftermath() { return done && !!w.watch?.regroup; },
    canExplore() { return this.waitingForCall() || (this.aftermath && !away); },
    get incoming() { return next && !away && !done ? approaching : null; },
    get hour() { return hour(); },
    waitingForCall() { return !!w.manual && i < 0 && !done && !away; },
    get intermission() { if(clock?.spectating)return false; return !!w.watch?.regroup && !done && i>=0 && !!next && lullNow(); },
    extra() {
      if(clock)return null;
      if (this.intermission) return { name:'下一波', icon:'advance', press:()=>this.call() };
      return this.waitingForCall() ? { name: '开战', press: () => this.requestCall() } : null;
    },
    // The mode bar, companions and beacon all ask the same question. A
    // scripted call() is already a decision, as is '原地开战' below.
    requestCall() {
      if(clock)return null;
      const metres = focus && hyp(hero.feet[0] - focus[0], hero.feet[2] - focus[1]);
      if (!focus || !this.waitingForCall() || metres < CAMP_RADIUS) return this.call();
      departure = {
        title: '离营地还有 ' + Math.round(metres) + ' 米',
        about: '开战后敌人立即进攻，主角会留在原地。' + (next ? '\n首波 · ' + next : ''),
        options: [{ name: '引路回营', text: '地图标出回程，到营地再手动开战' },
          { name: '原地开战', text: '现在入夜，让营地的守军先接敌' }],
        skip: '继续探索',
      };
      return null;
    },
    choice() { return departure; },
    choose(k) {
      if (!departure || (k !== 0 && k !== 1)) return;
      departure = null;
      if (!this.waitingForCall()) return;
      if (k === 0) return { guideHome: true };
      this.call();
    },
    cancel() { departure = null; },
    call() {
      if(clock)return null;
      const c = canCall(); if (!c) return null;
      departure = null;
      if (world && c.gold) { world.state.wallet.gold += c.gold; world.emit('earned', { gold: c.gold, by: 'early' }); }
      if (i < 0) { ready = 0; start(0); } else { gap = 0; if (!next) tell(i + 1); start(i + 1); }
      return c;
    },
    step(dt) {
      events.length = 0;
      pace=hurry;hurry=1;
      if (done) return;
      if(clock){
        clock.tick(dt*pace,events);
        if(!clock.raid){
          if(!next && !clock.peaceful)tell(0);
          return;
        }
        if(i<0){
          if(clock.spectating){
            combat.lock=null;
            combat.hero.gone=true;
            combat.hero.act=null;
            hero.collider.setEnabled(false);
          }
          start(0);return;
        }
        if(!clock.ready && clock.every){
          if(i===ns.length-1){
            if(!wiped && beaten()){wiped=true;events.push({type:'field-clear',text:'来敌已退 · 天亮前可以收集战利品'});}
            return;
          }
          if(!next && (due()<=WAVES.notice || beaten()))tell(i+1);
          if(due()<=1e-7)start(i+1);
          return;
        }
        if(!clock.ready){
          if(wiped || !down(ns[i]))return;
          if(i===ns.length-1){
            wiped=true;
            events.push({type:'field-clear',text:'来敌已退 · 天亮前可以收集战利品'});
            return;
          }
          if(!next)tell(i+1);
          gap+=dt;
          if(gap+1e-7>=clock.gap){gap=0;start(i+1);}
          return;
        }
      }
      if (i < 0) {
        if (w.manual) {
          if (!next) tell(0);
          if (hour() === 'day') {
            daylight += dt;
            if (hour() === 'dusk') events.push({ type: 'dusk', text: '黄昏到了，可以继续准备，点开战才入夜' });
          }
          return;
        }
        if (ready == null && hyp(w.at[0] - hero.feet[0], w.at[1] - hero.feet[2]) < (w.r || WAVES.r)) {
          ready = w.prep || 0;
          if (ready > 0) { events.push({ type: 'waves-ready', of, text: `${Math.round(ready)} 秒后敌人分 ${of} 波来：先准备` }); tell(0); }
        }
        if (ready != null) { ready -= dt; if (ready <= 0) start(0); }
        return;
      }
      if (!clock && !down(ns[i])) return;
      if (clock || i === ns.length - 1) {
        done = true;
        if (world) { if (w.flag) world.state.flags[w.flag] = true; if (w.gold) world.state.wallet.gold += w.gold; world.emit('held', { flag: w.flag || null, gold: w.gold || 0 }); }
        events.push({ type: 'held', flag: w.flag || null, gold: w.gold || 0, text: `守住了${name}${w.gold ? `，得到 ${w.gold} 金` : ''}` });
        return;
      }
      if (!next) tell(i + 1);
      if (w.watch?.regroup) return;
      gap += dt;
      if (gap >= lull()) { gap = 0; start(i + 1); }
    },
    reset() { /* a fall: the waves stay where they were */ },
    readout() { const b = bossUp(); return { ...(w.watch ? { hour: hour() } : {}), wave: i + 1, of, held: done, next: next || null, boss: b ? { id: b.id, name: b.def.name || b.type, hp: b.hp, hpMax: b.hpMax } : null }; },
    text() { if(clock)return clock.text();return done ? '' : this.waitingForCall() ? '布防好再点开战' : i < 0 ? (ready != null ? `${Math.ceil(ready)} 秒后来第一波：${next}` : `守${name}：走过去就开始`) : next ? `下一波：${next}` : `第 ${i + 1}/${of} 波`; },
    // on the player's status line: the countdown, then which wave (the walk-up hint stays a prompt, not a chip)
    // and what comes next, from where, while there is time to get ready
    chips() {
      if(clock){
        const distance=Math.ceil(clock.metres());
        const row={id:'waves',text:'第 '+clock.day+' 天 · '+clock.text(),tone:clock.spectating?'warn':undefined};
        const late=clock.daylight() && hour()==='dusk',far=distance>clock.radius;
        const mend=clock.ruined && level.line?.guard?.upkeep,need=mend?.rebuild?.n;
        const goods=m=>m?.item?world.bag.def(m.item).name:'材料';
        const held=need?Math.min(need,world.bag.count(mend.item)):0;
        const hint=clock.ruined?!need?'营火已毁 · 带'+goods(mend)+'回营重建':'营火已毁 · '+goods(mend)+' '+held+'/'+need+(held<need?' · 矿脉在营地外围':' · 回营火重建'):clock.peaceful?'今夜安全 · 可外出采集':
          clock.spectating?(wiped?'来敌已退 · 等待天亮':'营地守军 · 第 '+(i+1)+'/'+of+' 波'):
          clock.daylight()?late?far?'日落将至 · 营火 '+distance+' 米，快回营':'日落将至 · 留在营地':
          far?'营火 '+distance+' 米 · 入夜前回到 '+clock.radius+' 米内':
          clock.day>1 && chapter?.brief?'今晚 · '+chapter.brief:'俯视点空地布防 · 蹲下可冥想快进':
          wiped?'来敌已退 · 拾取战利品':
          clock.every?'第 '+(i+1)+'/'+of+' 波'+(planName(i)?' · '+planName(i):'')+(i<of-1?' · 下一波 '+Math.max(1,Math.ceil(due()))+' 秒':' · 守到天亮'):
          next?'下一波 '+Math.ceil(clock.gap-gap)+' 秒 · 整备':'守营 · 第 '+(i+1)+'/'+of+' 波';
        const b=bossUp();
        // Small screens hide this line unless missing it would cost the player the night.
        const urgent=clock.ruined || late && !clock.peaceful || clock.every && !clock.daylight() && !clock.peaceful && !wiped && i<of-1;
        return [row,{id:'waves-next',text:hint,...(urgent?{tone:'warn'}:{})},...(b?[{id:'waves-boss',boss:{name:b.name,hp:b.hp,max:b.hpMax},text:b.name}]:[])];
      }
      if (away) return [{ id: 'waves', text: '镇上整备 · 返程已付' }];
      if (w.watch?.regroup && (done || this.intermission)) {
        const n=things?.spoils?.length || 0;
        return [{id:'waves',tone:'good',text:done?'天亮了 · 守住了':'第 '+(i+1)+'/'+of+' 波已清退'},
          {id:'waves-loot',text:(n ? '战利品 '+n+' 份 · ' : '')+(done ? (level.plays?.includes('td')?'自由探索 · 战报回营':'可自由活动') : '整备好再叫下一波')},
          ...(!done && next ? [{id:'waves-next',text:'下一波 · '+next}] : [])];
      }
      if (done) return [{ id: 'waves', text: w.watch ? '天亮了 · 守住了' : '守住了', tone: 'good' }];
      const ahead = next ? [{ id: 'waves-next', text: `下一波：${next}` }] : [];
      if (chapters && this.waitingForCall()) return [
        {id:'waves',text:chapter ? `第${level.cycle+1}夜 · ${chapter.name}` : '已守住'+name+' · 自由守夜'},
        {id:'waves-next',text:chapter?.brief || (reunion && level.cycle===chapters.length ?
          (things?.readout().opened.includes(reunion.id) ? '商队谢礼已领取 · 可继续守夜' : '青篷车已抵达 · 地图选商队谢礼') : next)},
        {id:'waves-route',text:hour()==='dusk'?'黄昏 · 准备好再开战':w.watch.outings?'点地图选短途 · 可直接开战':'白昼 · 点地图选路线'},
      ];
      if (this.waitingForCall()) return [{ id: 'waves', text: !w.watch ? '准备好再开战' : hour() === 'dusk' ? '黄昏 · 点开战入夜' : level.pets ? '白昼 · 探索或布防' : '白昼 · 准备布防' }, ...ahead, supplyHint()].filter(Boolean);
      if (i < 0) return ready != null ? [{ id: 'waves', text: `${Math.ceil(ready)} 秒后来第一波`, tone: ready < 10 ? 'warn' : null }, ...ahead] : [];
      const b = bossUp();
      const boss = b ? [{ id: 'waves-boss', ...(w.watch?.chapters ? {
        boss:{name:b.def.name || b.type,hp:b.hp,max:b.hpMax,ward:b.arrowWard || null}
      } : {}), text: b.arrowWard ? `${b.arrowWard} · ${b.def.wardHint || '抵挡塔箭'}` : `首领 ${b.def.name || b.type}：${Math.ceil(b.hp)}/${b.hpMax}`, tone: 'warn' }] : [];
      return [{ id: 'waves', text: (w.watch ? '守夜 · ' : '') + `第 ${i + 1}/${of} 波` }, ...boss, ...ahead];
    },
  };
}

export const MOD = {
  id: 'waves', name: '守城',
  // where it hangs on a game's skeleton (design.js HANG, SC.14): which loop, which line, which sorts of resource it moves, the moment's verbs
  hang: { loop: 'run', verbs: ['fight'], moves: ['gold', 'held', 'flags'], choice: '在哪儿守、先打哪一个', cost: '守不住就丢了这地方', answer: '一波比一波多' },
  part: { group: 'play', stage: 'watch', needs: ['fight'], about: '守住一处地方：人走近了，敌人一波一波来，守住给钱、开下一件事', show: { all: true, live: true, onMap: (s) => !!s.waves } },
  // off: the waves go, their foes and the places they come in (spawns.js) with them
  off: (spec) => { const { waves, ...out } = spec; return { ...out, pieces: (spec.pieces || []).filter((p) => !(p.kind === 'foe' && p.wave) && p.kind !== 'spawner') }; },
  uses: (level) => !!level.waves && level.foes.some((f) => f.wave), create: (ctx) => createWaves(ctx),
  // what a game can set of it (config.js): its data on the level, level.waves, over WAVES
  config: {
    about: '要守的地方：人走多近开始来敌人、一波打完隔几秒来下一波、守住给多少钱。', defaults: WAVES, store: { levelKey: 'waves' },
    fields: [
      { k: 'r', name: '多近开始', type: 'number', min: 4, max: 24, step: 1, unit: ' 米' },
      { k: 'gap', name: '两波隔', type: 'number', min: 1, max: 15, step: 0.5, unit: ' 秒' },
      { k: 'prep', name: '开打前准备', type: 'number', min: 0, max: 90, step: 5, unit: ' 秒', get: (e) => e.now.prep ?? 0 },
      { k: 'lull', name: '受伤时多歇', type: 'number', min: 1, max: 3, step: 0.1, unit: ' 倍', get: (e) => e.now.lull ?? WAVES.lull },
      { k: 'gold', name: '守住给', type: 'number', min: 0, max: 500, step: 5, int: true, unit: ' 金', get: (e) => e.now.gold ?? 0 },
    ],
  },
};
