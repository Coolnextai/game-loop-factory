// Gameplay: hold a place against waves (样板关 SP.19, docs/22 §4 layer 3: "夜里改成守城"). The foes with
// wave: n (level.js: asleep until woken, like a boss's men) come one wave after another once the hero
// comes within r of the place: the next wave a few seconds after the last foe of this one is down. The
// last wave down: held. Its flag is set (a gate, a bounty, a building may wait on it) and gold paid.
//   level.waves: { at: [x, z], r?: 12, gap?: 4, prep?: 0, flag?, gold?, name? }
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
import { activeFoe } from '../react.js';

export const WAVES = { r: 12, gap: 4, prep: 0, early: 1, lull: SPAWN.lull, hurt: SPAWN.hurt, easy: SPAWN.easy };
const hyp = (x, z) => Math.sqrt(x * x + z * z);

export function createWaves({ level, hero, combat, world }) {
  if (!combat) throw new Error('holding a place needs the fight');
  const w = level.waves;
  const ns = [...new Set(level.foes.filter((f) => f.wave).map((f) => f.wave))].sort((a, b) => a - b);
  if (!ns.length) throw new Error('waves: no foe has a wave');
  const name = w.name || '这里';
  const events = [];
  let i = -1; let gap = 0; let done = !!(w.flag && world?.state.flags[w.flag]); let ready = null; // ready: s of getting ready left
  const of = ns.length;
  // a wave's foes: its own, and its spare ones when they were called (the hero had it easy when it was told)
  const spare = (f) => f.wake?.endsWith('-spare');
  const more = new Set(); // the waves whose spare foes come
  const inWave = (n) => level.foes.filter((f) => f.wave === n && (!spare(f) || more.has(n))).map((f) => f.id);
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
    const words = waveWords(inWave(ns[k]).map((id) => combat.foes.find((x) => x.id === id)).filter((f) => f && f !== b).map((f) => ({ name: f.def.name || f.type, at: f.home, from: fromOf(f) })), where);
    return b ? `${words ? `${words}；` : ''}还有首领：${b.def.name || b.type}` : words;
  };
  const bossUp = () => { const b = i >= 0 ? bossOf(ns[i]) : null; return activeFoe(b) ? b : null; };
  let next = ''; // what comes next, said while the player gets ready
  const hp = () => combat.hero.hp / (combat.hero.hpMax || 1);
  const tell = (k) => {
    const easy = k > 0 && hp() >= (w.easy ?? WAVES.easy) && level.foes.some((f) => f.wave === ns[k] && spare(f));
    if (easy) more.add(ns[k]);
    next = whatOf(k);
    events.push({ type: 'wave-next', n: k + 1, what: next, more: easy, text: `下一波：${next}${easy ? '（打得轻松，多来几个）' : ''}` });
  };
  // the lull before the next wave: longer when the hero is hurt
  const lull = () => (w.gap ?? WAVES.gap) * (hp() < (w.hurt ?? WAVES.hurt) ? (w.lull ?? WAVES.lull) : 1);
  const start = (k) => {
    i = k; next = ''; combat.wake(`wave-${ns[k]}`); if (more.has(ns[k])) combat.wake(`wave-${ns[k]}-spare`);
    for (const id of inWave(ns[k])) { const f = combat.foes.find((x) => x.id === id); if (f) { f.aware = true; f.watch = false; } }
    events.push(k === 0 ? { type: 'waves-start', of, text: `守住${name}：敌人分 ${of} 波来了` } : { type: 'wave', n: k + 1, of, text: `第 ${k + 1} 波（共 ${of} 波）` });
    const b = bossOf(ns[k]);
    if (b) events.push({ type: 'boss-come', id: b.id, name: b.def.name || b.type, text: `首领来了：${b.def.name || b.type}，从${fromOf(b) || dirWord(where, b.home)}来` });
  };
  /** Can the next wave be called now, and for what: { secs saved, gold } or null. */
  const canCall = () => {
    if (done) return null;
    if (w.manual && i < 0) return { secs: 0, gold: 0, manual: true };
    let secs = null;
    if (i < 0) { if (ready != null && ready > 0) secs = ready; } else if (i < ns.length - 1 && down(ns[i])) secs = Math.max(0, lull() - gap);
    if (secs == null || secs < 1) return null;
    return { secs, gold: Math.round(secs * (w.early ?? WAVES.early)) };
  };
  return {
    events,
    canCall,
    get held() { return done; },
    waitingForCall() { return !!w.manual && i < 0 && !done; },
    extra() { return this.waitingForCall() ? { name: '开战', press: () => this.call() } : null; },
    call() {
      const c = canCall(); if (!c) return null;
      if (world && c.gold) { world.state.wallet.gold += c.gold; world.emit('earned', { gold: c.gold, by: 'early' }); }
      if (i < 0) { ready = 0; start(0); } else { gap = 0; if (!next) tell(i + 1); start(i + 1); }
      return c;
    },
    step(dt) {
      events.length = 0;
      if (done) return;
      if (i < 0) {
        if (w.manual) { if (!next) tell(0); return; }
        if (ready == null && hyp(w.at[0] - hero.feet[0], w.at[1] - hero.feet[2]) < (w.r || WAVES.r)) {
          ready = w.prep || 0;
          if (ready > 0) { events.push({ type: 'waves-ready', of, text: `${Math.round(ready)} 秒后敌人分 ${of} 波来：先准备` }); tell(0); }
        }
        if (ready != null) { ready -= dt; if (ready <= 0) start(0); }
        return;
      }
      if (!down(ns[i])) return;
      if (i === ns.length - 1) {
        done = true;
        if (world) { if (w.flag) world.state.flags[w.flag] = true; if (w.gold) world.state.wallet.gold += w.gold; world.emit('held', { flag: w.flag || null, gold: w.gold || 0 }); }
        events.push({ type: 'held', flag: w.flag || null, gold: w.gold || 0, text: `守住了${name}${w.gold ? `，得到 ${w.gold} 金` : ''}` });
        return;
      }
      if (!next) tell(i + 1);
      gap += dt;
      if (gap >= lull()) { gap = 0; start(i + 1); }
    },
    reset() { /* a fall: the waves stay where they were */ },
    readout() { const b = bossUp(); return { wave: i + 1, of, held: done, next: next || null, boss: b ? { id: b.id, name: b.def.name || b.type, hp: b.hp, hpMax: b.hpMax } : null }; },
    text() { return done ? '' : this.waitingForCall() ? '布防好再点开战' : i < 0 ? (ready != null ? `${Math.ceil(ready)} 秒后来第一波：${next}` : `守${name}：走过去就开始`) : next ? `下一波：${next}` : `第 ${i + 1}/${of} 波`; },
    // on the player's status line: the countdown, then which wave (the walk-up hint stays a prompt, not a chip)
    // and what comes next, from where, while there is time to get ready
    chips() {
      if (done) return [{ id: 'waves', text: '守住了', tone: 'good' }];
      const ahead = next ? [{ id: 'waves-next', text: `下一波：${next}` }] : [];
      if (this.waitingForCall()) return [{ id: 'waves', text: '准备好再开战' }, ...ahead];
      if (i < 0) return ready != null ? [{ id: 'waves', text: `${Math.ceil(ready)} 秒后来第一波`, tone: ready < 10 ? 'warn' : null }, ...ahead] : [];
      const b = bossUp();
      const boss = b ? [{ id: 'waves-boss', text: `首领 ${b.def.name || b.type}：${Math.ceil(b.hp)}/${b.hpMax}`, tone: 'warn' }] : [];
      return [{ id: 'waves', text: `第 ${i + 1}/${of} 波` }, ...boss, ...ahead];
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
