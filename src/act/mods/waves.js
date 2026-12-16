// Gameplay: hold a place against waves (样板关 SP.19, docs/22 §4 layer 3: "夜里改成守城"). The foes with
// wave: n (level.js: asleep until woken, like a boss's men) come one wave after another once the hero
// comes within r of the place: the next wave a few seconds after the last foe of this one is down. The
// last wave down: held. Its flag is set (a gate, a bounty, a building may wait on it) and gold paid.
//   level.waves: { at: [x, z], r?: 12, gap?: 4, prep?: 0, flag?, gold?, name? }
//   prep: s to get ready once the hero is there, before the first wave (SG.1: to put things on a line, mods/line.js)
//   events: { type: 'waves-start', of, text }, { type: 'wave', n, of, text }, { type: 'held', flag, gold, text }
export const WAVES = { r: 12, gap: 4, prep: 0 };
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
  const inWave = (n) => level.foes.filter((f) => f.wave === n).map((f) => f.id);
  const down = (n) => inWave(n).every((id) => combat.isDown(id));
  const start = (k) => {
    i = k; combat.wake(`wave-${ns[k]}`);
    for (const id of inWave(ns[k])) { const f = combat.foes.find((x) => x.id === id); if (f) { f.aware = true; f.watch = false; } }
    events.push(k === 0 ? { type: 'waves-start', of, text: `守住${name}：敌人分 ${of} 波来了` } : { type: 'wave', n: k + 1, of, text: `第 ${k + 1} 波（共 ${of} 波）` });
  };
  return {
    events,
    step(dt) {
      events.length = 0;
      if (done) return;
      if (i < 0) {
        if (ready == null && hyp(w.at[0] - hero.feet[0], w.at[1] - hero.feet[2]) < (w.r || WAVES.r)) {
          ready = w.prep || 0;
          if (ready > 0) events.push({ type: 'waves-ready', of, text: `${Math.round(ready)} 秒后敌人分 ${of} 波来：先准备` });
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
      gap += dt;
      if (gap >= (w.gap ?? WAVES.gap)) { gap = 0; start(i + 1); }
    },
    reset() { /* a fall: the waves stay where they were */ },
    readout() { return { wave: i + 1, of, held: done }; },
    text() { return done ? '' : i < 0 ? (ready != null ? `${Math.ceil(ready)} 秒后来第一波` : `守${name}：走过去就开始`) : `第 ${i + 1}/${of} 波`; },
    // on the player's status line: the countdown, then which wave (the walk-up hint stays a prompt, not a chip)
    chips() { return done ? [{ id: 'waves', text: '守住了', tone: 'good' }] : i < 0 ? (ready != null ? [{ id: 'waves', text: `${Math.ceil(ready)} 秒后来第一波`, tone: ready < 10 ? 'warn' : null }] : []) : [{ id: 'waves', text: `第 ${i + 1}/${of} 波` }]; },
  };
}

export const MOD = {
  id: 'waves', name: '守城',
  // where it hangs on a game's skeleton (design.js HANG, SC.14): which loop, which line, which sorts of resource it moves, the moment's verbs
  hang: { loop: 'run', verbs: ['fight'], moves: ['gold', 'held', 'flags'], choice: '在哪儿守、先打哪一个', cost: '守不住就丢了这地方', answer: '一波比一波多' },
  part: { group: 'play', stage: 'watch', needs: ['fight'], about: '守住一处地方：人走近了，敌人一波一波来，守住给钱、开下一件事', show: { all: true, live: true } },
  off: (spec) => { const { waves, ...out } = spec; return { ...out, pieces: (spec.pieces || []).filter((p) => !(p.kind === 'foe' && p.wave)) }; },
  uses: (level) => !!level.waves && level.foes.some((f) => f.wave), create: (ctx) => createWaves(ctx),
  // what a game can set of it (config.js): its data on the level, level.waves, over WAVES
  config: {
    about: '要守的地方：人走多近开始来敌人、一波打完隔几秒来下一波、守住给多少钱。', defaults: WAVES, store: { levelKey: 'waves' },
    fields: [
      { k: 'r', name: '多近开始', type: 'number', min: 4, max: 24, step: 1, unit: ' 米' },
      { k: 'gap', name: '两波隔', type: 'number', min: 1, max: 15, step: 0.5, unit: ' 秒' },
      { k: 'prep', name: '开打前准备', type: 'number', min: 0, max: 90, step: 5, unit: ' 秒', get: (e) => e.now.prep ?? 0 },
      { k: 'gold', name: '守住给', type: 'number', min: 0, max: 500, step: 5, int: true, unit: ' 金', get: (e) => e.now.gold ?? 0 },
    ],
  },
};
