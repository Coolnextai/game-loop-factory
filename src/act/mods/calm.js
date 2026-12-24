// Sitting down to let the day go by. Crouched, with nothing else in reach, F sits the hero down: the camp's clock
// runs `rate` times as fast, and what goes by the clock goes with it (the sky, what grows, wounds, the paws at
// work). The fight, the bodies and their paths keep their own pace, so an hour costs no more to work out than a
// second. Getting up is anything at all: a step, a blow, F. It ends by itself when someone hostile is about, as the
// sun goes down, and when the night's raid is on.
import { createStill } from '../still.js';

export const CALM = { rate: 60, heal: 1, near: 9, aware: 30, linger: 3 }; // times as fast; hp a game minute; m: a foe about, one that has noticed the hero; s after a crouch it is still offered (one thumb on a phone)

export function createCalm({ level, hero, combat, tune = {} }) {
  const T = { ...CALM, ...level.waves.watch.clock.calm, ...tune };
  const still = createStill(combat, hero);
  const events = [];
  let waves = null, hour = null, low = 0;
  const away = (f) => Math.hypot(f.ch.feet[0] - hero.feet[0], f.ch.feet[2] - hero.feet[2]);
  const threat = () => !!combat.alarm || combat.foes.some((f) => f.hp > 0 && !f.gone && !f.dormant && !f.asleep && !(f.dazed > 0) &&
    !f.def.critter && (f.aware ? away(f) < T.aware : !f.pet && away(f) < T.near));
  const quiet = () => !!waves?.quiet && !threat();
  function rise(text) {
    still.end();
    events.push({ type: 'calm', on: false, ...(text ? { text } : {}) });
  }
  return {
    events,
    get active() { return still.on; },
    join(mods) { waves = mods.find((m) => m.id === 'waves'); },
    step(dt, intent = {}) {
      events.length = 0;
      if (!waves) return;
      low = hero.crouch ? T.linger : still.free() ? Math.max(0, low - dt) : 0;
      if (still.on) {
        const was = hour; hour = waves.hour;
        if (intent.talkPressed || !still.holds()) return rise();
        if (threat()) return rise('附近有动静 · 起身');
        if (!waves.quiet || waves.clock.ready) return rise();
        if (was === 'day' && hour === 'dusk') return rise(); // the clock says so itself
      } else {
        if (!intent.talkPressed || !this.act()) return;
        still.begin(); hour = waves.hour; combat.hero.armed = false;
        events.push({ type: 'calm', on: true });
      }
      waves.hasten(T.rate);
      const H = combat.hero, extra = dt * (T.rate - 1);
      H.hp = Math.min(H.hpMax, H.hp + dt * T.rate * T.heal / 60);
      // whoever was hurt and let alone heals by the same clock
      for (const f of combat.foes) if (f.recoverAt > combat.time) f.recoverAt -= extra;
      hero.anim.pose = 'calm';
    },
    // Behind anything there is to open, take or talk to; before a companion that only follows.
    reach() { return still.on ? 0 : this.act() ? 6 : Infinity; },
    act() { return still.on ? '起身' : (hero.crouch || low > 0) && still.free() && quiet() ? '冥想' : null; },
    spot() { return { at: hero.feet, h: still.on ? 1.55 : 1.75 }; }, // over the head, not across the one sitting
    chips() { return still.on ? [{ id: 'calm', text: '冥想 · 一秒过一分钟 · 动一下就起身', tone: 'good' }] : []; },
    text() { return ''; },
    readout() { return { active: still.on }; },
    reset() { still.end(); low = 0; },
  };
}

export const MOD = {
  id: 'calm', name: '冥想',
  hang: { loop: 'run', moves: ['time'], choice: '白天剩下的时间接着用，还是坐下等过去', cost: '白天过去了，外面没采的就没了', answer: '准备好了就坐下，伤也慢慢养好' },
  part: { group: 'world', stage: 'try', show: { keys: ['crouch', 'use'] }, about: '蹲下再按互动就坐下，时间过得快，养伤、出产、修补都跟着走' },
  uses: (level) => !!level.waves?.watch?.clock?.calm,
  create: (ctx) => createCalm(ctx),
};
