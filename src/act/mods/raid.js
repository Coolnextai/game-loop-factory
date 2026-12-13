// Gameplay: the night raid (样板关 SP.6/SP.9, docs/22; P3 P4 P7 P8). By day the town; at night the same
// island, with the guards on watch (combat.js), the night's pieces there (phase: 'night', level.js) and
// a clock running to dawn. Whether it is night is the save's (stats.raid), so a refresh in the middle
// of a raid comes back to the same night with the same time left (and what was opened still open:
// mods/things.js keeps it).
//   { kind: 'boat', id, at, yaw?, phase: 'day', name?, when?, lockedText? }    F: set out for the night's raid
//   { kind: 'boat', id, at, yaw?, phase: 'night', name? }                      F: get away with what was taken
//   level night: { spawn, spawnYaw?, time?: 240 (s to dawn), lose?: 0.5, wantedMax?: 3 }
// Out by the boat: everything taken is kept, the next day starts (the shop full again, the night's
// chests full the next night). Still there at dawn, or felled: caught, and half of what was taken that
// night is lost (gold and things). An alarm raised in a raid makes the town's wanted level one higher
// (stats.wanted: a level's pieces can show more guards with { stat: 'wanted', n }).
// The page goes over to the other half of the day by saving and loading again: the module says so
// (next(): { why, say }) and main.js does it.
import { test as holds, envOf } from '../rules.js';

export const RAID = { time: 240, lose: 0.5, wantedMax: 3, reach: 2.6, warn: 30 };
const hyp = (x, z) => Math.sqrt(x * x + z * z);
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function createRaid({ level, hero, combat = null, world }) {
  const N = { ...RAID, ...(level.night || {}) };
  const night = level.phase === 'night';
  const boats = level.spots.filter((s) => s.kind === 'boat');
  const st = world.state.stats;
  const K = world.kept();
  const env = envOf({ world, combat });
  const events = [];
  let next = null; let warned = false; let alarmed = false;
  if (night && !K.raid) K.raid = { t: 0, gold0: world.state.wallet.gold, bag0: {} }; // a night opened with no raid kept (a test): one starts now
  const counts = () => Object.fromEntries(world.state.bag.map((s) => [s.item, world.bag.count(s.item)]));
  world.on('alarm', () => { if (night && K.raid) K.raid.alarm = true; });
  world.on('hero-down', () => { if (night) end('caught', '倒下了，被抓住：今晚拿到的丢了一半'); });

  function start() {
    K.raid = { t: 0, gold0: world.state.wallet.gold, bag0: counts() };
    st.raid = 1;
    world.emit('raid', { state: 'start' });
    next = { why: 'start', say: '天黑了。摸进去，天亮前回到撤离的小船' };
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
    next = { why: how, say: r.alarm && how === 'out' ? `${say}（拉响了警报，镇上通缉 +1）` : say };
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
        if (!warned && left() < N.warn) { warned = true; events.push({ type: 'dawn', text: `还有 ${N.warn} 秒天亮，快回小船` }); }
        if (combat?.alarm && !alarmed) { alarmed = true; events.push({ type: 'alarm', text: '警报！守卫都在找你' }); }
        if (left() <= 0) return end('caught', '天亮了还没撤出来，被抓住：今晚拿到的丢了一半');
      }
      if (!intent.talkPressed) return;
      const b = near(); if (!b) return;
      if (night) return end('out', '带着东西撤出来了。天亮了，回到镇上');
      if (b.when && !holds(b.when, env)) { events.push({ type: 'boatLocked', id: b.id, text: b.lockedText || '现在还不能出发' }); return; }
      start();
    },
    reach() { const b = near(); return b ? hyp(b.at[0] - hero.feet[0], b.at[2] - hero.feet[2]) : Infinity; },
    act() { return night ? '撤离' : '夜袭'; },
    spot() { const b = near(); return b ? { at: b.at, h: 1.6 } : null; },
    /** Time to go over to the other half of the day: { why: 'start'|'out'|'caught', say } (the page saves and loads again), or null. */
    next() { return next; },
    reset() {},
    shapes() { return boats.map((b) => ({ id: b.id, type: 'boat', at: b.at, yaw: b.yaw })); },
    readout() { return { night, left: night ? left() : null, alarm: !!combat?.alarm, wanted: st.wanted || 0, light: combat?.lightAt ? combat.lightAt(hero.feet) : 1, watch: combat?.watchOut?.() }; },
    text() {
      if (!night) return st.wanted ? `通缉：${'★'.repeat(st.wanted)}` : '';
      const w = combat?.watchOut?.() || { sus: 0 };
      const l = combat?.lightAt ? combat.lightAt(hero.feet) : 1;
      return `夜袭：离天亮 ${fmt(left())}　${l > 0.6 ? '在亮处' : '在暗处'}${hero.crouch ? '·蹲着' : ''}　${combat?.alarm ? '警报！' : w.seen ? '被看见了' : w.sus > 0.35 ? '有人起疑' : '没人发现'}`;
    },
  };
}

export const MOD = { id: 'raid', name: '夜袭', uses: (level) => level.spots.some((s) => s.kind === 'boat'), create: (ctx) => createRaid(ctx) };
