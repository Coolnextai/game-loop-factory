// Gameplay: the night raid (样板关 SP.6/SP.9, docs/22; P3 P4 P7 P8). By day the town; at night the same
// island, with the guards on watch (combat.js), the night's pieces there (phase: 'night', level.js) and
// a clock running to dawn. Whether it is night is the save's (stats.raid), so a refresh in the middle
// of a raid comes back to the same night with the same time left (and what was opened still open:
// mods/things.js keeps it).
//   { kind: 'boat', id, at, yaw?, phase: 'day', name?, when?, lockedText? }    F: set out for the night's raid
//   { kind: 'boat', id, at, yaw?, phase: 'night', name? }                      F: get away with what was taken
//   { kind: 'boat', ..., shape?: 'bell' }   what stands there (modview.js): a boat by default, a post with a bell
//   level night: { spawn, spawnYaw?, time?: 240 (s to dawn), lose?: 0.5, wantedMax?: 3, and its words: go, back,
//                  hud, by, start, out, caught, down, soon } — the module is going out into the night and coming
//                  back before dawn; what that is in a game (a raid by boat, a watch rung in by a bell) is the
//                  game's own data, so nothing here says boat or raid (SC.10: the first game that was not the
//                  sample's found these words bound to it)
// Out by the boat: everything taken is kept, the next day starts (the shop full again, the night's
// chests full the next night). Still there at dawn, or felled: caught, and half of what was taken that
// night is lost (gold and things). An alarm raised in a raid makes the town's wanted level one higher
// (stats.wanted: a level's pieces can show more guards with { stat: 'wanted', n }).
// The page goes over to the other half of the day by saving and loading again: the module says so
// (next(): { why, say }) and main.js does it.
import { test as holds, envOf } from '../rules.js';

export const RAID = {
  time: 240, lose: 0.5, wantedMax: 3, reach: 2.6, warn: 30,
  go: '出发', back: '回去', hud: '夜里', by: '去',
  start: '天黑了。天亮前回到出发的地方', out: '回来了。天亮了', caught: '天亮了还没回来：今晚拿到的丢了一半', down: '倒下了：今晚拿到的丢了一半', soon: '快回去',
};
const hyp = (x, z) => Math.sqrt(x * x + z * z);
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function createRaid({ level, hero, combat = null, world }) {
  const N = { ...RAID, ...(level.night || {}) };
  const night = level.phase === 'night';
  const boats = level.spots.filter((s) => s.kind === 'boat');
  const sneaky = level.foes.some((f) => f.watch !== false); // at night a foe is on watch unless it says not
  const st = world.state.stats;
  const K = world.kept();
  const env = envOf({ world, combat });
  const events = [];
  let next = null; let warned = false; let alarmed = false;
  if (night && !K.raid) K.raid = { t: 0, gold0: world.state.wallet.gold, bag0: {} }; // a night opened with no raid kept (a test): one starts now
  const counts = () => Object.fromEntries(world.state.bag.map((s) => [s.item, world.bag.count(s.item)]));
  world.on('alarm', () => { if (night && K.raid) K.raid.alarm = true; });
  world.on('hero-down', () => { if (night) end('caught', N.down); });

  function start() {
    K.raid = { t: 0, gold0: world.state.wallet.gold, bag0: counts() };
    st.raid = 1;
    world.emit('raid', { state: 'start' });
    next = { why: 'start', say: N.start };
  }
  function end(how, say) {
    if (next || !K.raid) return;
    const r = K.raid;
    if (how === 'caught') {
      const g = world.state.wallet.gold - r.gold0;
      if (g > 0) world.state.wallet.gold -= Math.ceil(g * N.lose);
      const now = counts();
      for (const [item, n] of Object.entries(now)) { const got = n - (r.bag0[item] || 0); if (got > 0) world.bag.take(item, Math.ceil(got * N.lose)); }
    }
    if (r.alarm || how === 'caught') st.wanted = Math.min(N.wantedMax, (st.wanted || 0) + 1);
    st.raid = 0; st.night = (st.night || 0) + 1; st.day = (st.day || 0) + 1;
    if (how === 'out') st.raids = (st.raids || 0) + 1;
    delete K.raid;
    world.emit('raid', { state: how });
    next = { why: how, say: r.alarm && how === 'out' && N.wantedMax > 0 ? `${say}（拉响了警报，通缉 +1）` : say };
  }
  const near = () => {
    let best = null; let d0 = Infinity;
    for (const b of boats) { const d = hyp(b.at[0] - hero.feet[0], b.at[2] - hero.feet[2]); if (d < N.reach && d < d0 && Math.abs(b.at[1] - hero.feet[1]) < 3) { d0 = d; best = b; } }
    return best;
  };
  const left = () => Math.max(0, N.time - (K.raid?.t || 0));

  return {
    events,
    step(dt, intent) {
      events.length = 0;
      if (next) return;
      if (night && K.raid) {
        K.raid.t += dt;
        if (!warned && left() < N.warn) { warned = true; events.push({ type: 'dawn', text: `还有 ${N.warn} 秒天亮，${N.soon}` }); }
        if (combat?.alarm && !alarmed) { alarmed = true; events.push({ type: 'alarm', text: '警报！守卫都在找你' }); }
        if (left() <= 0) return end('caught', N.caught);
      }
      if (!intent.talkPressed) return;
      const b = near(); if (!b) return;
      if (night) return end('out', N.out);
      if (b.when && !holds(b.when, env)) { events.push({ type: 'boatLocked', id: b.id, text: b.lockedText || '现在还不能出发' }); return; }
      start();
    },
    reach() { const b = near(); return b ? hyp(b.at[0] - hero.feet[0], b.at[2] - hero.feet[2]) : Infinity; },
    act() { return night ? N.back : N.go; },
    spot() { const b = near(); return b ? { at: b.at, h: 1.6 } : null; },
    /** Time to go over to the other half of the day: { why: 'start'|'out'|'caught', say } (the page saves and loads again), or null. */
    next() { return next; },
    reset() {},
    shapes() { return boats.map((b) => ({ id: b.id, type: b.shape === 'bell' ? 'bell' : 'boat', at: b.at, yaw: b.yaw })); },
    readout() { return { night, left: night ? left() : null, alarm: !!combat?.alarm, wanted: st.wanted || 0, light: combat?.lightAt ? combat.lightAt(hero.feet) : 1, watch: combat?.watchOut?.() }; },
    text() {
      if (!night) return st.wanted ? `通缉：${'★'.repeat(st.wanted)}` : '';
      const clock = `${N.hud}：离天亮 ${fmt(left())}`;
      if (!sneaky) return clock; // nobody on watch (a night of holding a place): no sneaking to read out
      const w = combat?.watchOut?.() || { sus: 0 };
      const l = combat?.lightAt ? combat.lightAt(hero.feet) : 1;
      return `${clock}　${l > 0.6 ? '在亮处' : '在暗处'}${hero.crouch ? '·蹲着' : ''}　${combat?.alarm ? '警报！' : w.seen ? '被看见了' : w.sus > 0.35 ? '有人起疑' : '没人发现'}`;
    },
  };
}

export const MOD = {
  id: 'raid', name: '入夜',
  // the part it is in a game (parts.js, SU.18): which group, where it is looked at, and, off, the game without it
  // where it hangs on a game's skeleton (design.js HANG, SC.14): which loop, which line, which sorts of resource it moves, the moment's verbs
  hang: { loop: 'run', verbs: ['sneak', 'fight'], moves: ['time', 'gold', 'goods', 'wanted', 'risk'], choice: '再拿一处，还是现在回去', cost: '天亮前没回去，当夜拿到的丢掉一部分', answer: '夜里另有一套敌人和规矩' },
  part: { group: 'play', stage: 'try', about: '从白天到夜里（敲钟、坐船……）：夜里另有一套敌人和规矩，天亮或撤回来回到白天', show: { keys: ['crouch', 'attack', 'use'], mine: (p) => p.kind === 'boat' || p.phase === 'night', phase: 'night', live: true } }, // its stage: the night's foes, at night (their eyes and ears: sense.js)
  off: (spec) => ({ ...spec, pieces: (spec.pieces || []).filter((p) => p.kind !== 'boat') }), uses: (level) => level.spots.some((s) => s.kind === 'boat'), create: (ctx) => createRaid(ctx),
  // what a game can set of it (config.js): its data on the level, level.night, over RAID. Its words too: the
  // model names the night for the game it is in (a raid, a watch); like every module's, they are the AI's (SU.13)
  config: {
    about: '白天到夜里再回来：在出发点按 F 天黑，天亮前回到出发点；没回来或倒下，当夜拿到的丢掉一部分。它在这个游戏里叫什么、怎么说，是下面这几句话。', defaults: RAID, store: { levelKey: 'night' },
    fields: [
      { k: 'time', name: '一夜多长', type: 'number', min: 60, max: 900, step: 10, int: true, unit: ' 秒' },
      { k: 'lose', name: '没回来丢掉', type: 'number', min: 0, max: 1, step: 0.05, about: '当夜拿到的钱和东西丢掉的比例；0 是不丢' },
      { k: 'wantedMax', name: '通缉最多', type: 'number', min: 0, max: 5, step: 1, int: true, about: '夜里被发现拉了警报，通缉加一级（守卫更多）；0 是这个游戏没有通缉' },
      { k: 'hud', name: '这一夜叫', type: 'text', about: '屏幕上和夜里第一张字幕上的名字' },
      { k: 'go', name: '出发的按键字', type: 'text', about: '按 F 那个钮上的两个字' },
      { k: 'back', name: '回来的按键字', type: 'text' },
      { k: 'by', name: '怎么去出发点', type: 'text', about: '指路时说"X+出发点的名字"' },
      { k: 'start', name: '天黑时说', type: 'text' },
      { k: 'out', name: '回来时说', type: 'text', about: '要带"天亮"两个字' },
      { k: 'caught', name: '天亮没回来说', type: 'text' },
      { k: 'down', name: '夜里倒下说', type: 'text' },
      { k: 'soon', name: '快天亮时说', type: 'text', about: '接在"还有 30 秒天亮，"后面' },
    ],
  },
};
