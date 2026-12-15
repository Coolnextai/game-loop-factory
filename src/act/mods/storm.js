// Gameplay module: the storm (样板关 SP.17, act 3). A level with weather 'storm' is dark and wet; this module
// is what the storm does there, from the level's `storm` data:
//
//   flash: { every: [min, max] s }   lightning: for a moment everything is lit (combat.js cb.flash), so a guard
//                                    sees the hero as by day (and the hero sees the island)
//   deck:  { min: [x, z], max: [x, z], y?: [lo, hi], along: 'z' | 'x', roll: deg, period: s, slide: m/s }
//          a ship's deck rolling in the swell: it tilts across its length (the view rolls the camera with it)
//          and what stands on it slides toward the low side (the controller's drift), the hero much less when
//          crouching; rails stop the slide
//   waves: { every: [min, max] s, warn: s, push: m/s }   now and then a wave breaks over the deck: a warning
//          first ("crouch and hold on"), then everyone standing on the deck is thrown toward the low side and
//          reels (combat.js cb.wave): crouched, the hero rides it out; the foes never crouch, so a wave is an
//          opening
//
// step(dt) after the fight; events (this step): flash, wave-warn { text }, wave { swept, braced, text }
// readout(): { roll (radians, + tilts to +x of the deck's across), flash, waveIn }
export const STORM = {
  crouchSlide: 0.25, // share of the slide that still moves a crouching hero
};

function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const DEG = Math.PI / 180;

export function createStorm({ level, combat, tune = {} }) {
  const S = { ...STORM, ...tune };
  const st = level.storm || {};
  const deck = st.deck || null;
  const flash = st.flash || { every: [8, 14] };
  const waves = deck && st.waves ? st.waves : null;
  const rand = rng((level.seed || 1) * 31 + 17);
  const pick = (r) => r[0] + rand() * (r[1] - r[0]);
  const events = [];
  let time = 0; let flashIn = pick(flash.every) * 0.5; let waveIn = waves ? pick(waves.every) : Infinity; let warned = false;
  // across the deck (unit, level): the way it tilts and things slide
  const across = deck?.along === 'x' ? [0, 1] : [1, 0];
  const onDeck = (p) => !!deck && p[0] >= deck.min[0] && p[0] <= deck.max[0] && p[2] >= deck.min[1] && p[2] <= deck.max[1]
    && (!deck.y || (p[1] >= deck.y[0] && p[1] <= deck.y[1]));
  const tilt = () => (deck ? Math.sin((2 * Math.PI * time) / (deck.period || 9)) : 0); // -1 .. 1
  const slideAll = () => {
    const k = tilt();
    for (const f of combat?.fighters || []) {
      if (!deck || f.gone || !onDeck(f.ch.feet)) { f.ch.drift = null; continue; }
      const v = (deck.slide ?? 2) * k * (f.side === 'hero' && f.ch.crouch ? S.crouchSlide : 1) * (f.def?.boss || f.def?.fixed ? 0 : 1);
      f.ch.drift = [across[0] * v, across[1] * v];
    }
  };

  return {
    events,
    onDeck,
    step(dt) {
      events.length = 0;
      time += dt;
      flashIn -= dt;
      if (flashIn <= 0) { flashIn = pick(flash.every); if (combat) combat.flash = Math.max(combat.flash, combat.C.flashTime); events.push({ type: 'flash' }); }
      if (waves) {
        waveIn -= dt;
        if (!warned && waveIn <= (waves.warn ?? 2.4)) { warned = true; events.push({ type: 'wave-warn', text: '大浪要来了：蹲下抓稳' }); }
        if (waveIn <= 0) {
          // it runs down the deck the way it leans (or across, when it is level)
          const k = tilt(); const s = Math.abs(k) < 0.15 ? 1 : Math.sign(k);
          const swept = combat ? combat.wave(onDeck, [across[0] * s, across[1] * s], waves.push ?? 7) : [];
          const braced = !!combat && onDeck(combat.hero.ch.feet) && combat.hero.ch.crouch;
          events.push({ type: 'wave', swept, braced, text: braced ? '大浪打上甲板：蹲稳了' : swept.includes('hero') ? '被大浪冲倒了' : '大浪打上甲板' });
          waveIn = pick(waves.every); warned = false;
        }
      }
      slideAll();
    },
    reset() { time = 0; flashIn = pick(flash.every) * 0.5; waveIn = waves ? pick(waves.every) : Infinity; warned = false; for (const f of combat?.fighters || []) f.ch.drift = null; events.length = 0; },
    readout: () => ({ time, roll: tilt() * (deck?.roll ?? 0) * DEG, across, flash: combat?.flash || 0, waveIn: waves ? waveIn : null }),
    text() {
      if (!deck || !combat || !onDeck(combat.hero.ch.feet)) return '风暴：雨大，守卫看不远；闪电一亮什么都看得见';
      const k = tilt();
      const lean = Math.abs(k) < 0.3 ? '甲板摆正了' : '甲板歪着，东西往低处滑（蹲下站得稳）';
      return waves && waveIn < (waves.warn ?? 2.4) + 0.5 ? `风暴：大浪 ${Math.max(0, Math.ceil(waveIn))} 秒后，蹲下抓稳` : `风暴：${lean}`;
    },
  };
}

export const MOD = {
  id: 'storm', name: '风暴',
  // the part it is in a game (parts.js, SU.18): which group, where it is looked at, and, off, the game without it
  // where it hangs on a game's skeleton (design.js HANG, SC.14): which loop, which line, which sorts of resource it moves, the moment's verbs
  hang: { loop: 'moment', moves: ['risk'], choice: '趁黑溜过去，还是等风暴过去', cost: '自己也看不远，站的地方会晃', answer: '闪电一亮，敌人看得远' },
  part: { group: 'world', stage: 'try', show: { keys: ['crouch'] }, about: '风暴：天黑、下雨、打雷，敌人看得近，只在闪电时看得远；站的地方会摇晃' },
  off: (spec) => { const { storm, ...out } = spec; if (out.weather === 'storm') delete out.weather; return out; },
  uses: (level) => level.weather === 'storm' || !!level.storm,
  create: (ctx) => createStorm({ ...ctx, combat: ctx.combat }),
  // what a game can set of it (config.js; read as tune over STORM)
  config: {
    about: '风暴里甲板倾斜时，蹲着还会被带着滑多少（0 是蹲下就站稳）。', defaults: STORM,
    fields: [{ k: 'crouchSlide', name: '蹲着还滑', type: 'number', min: 0, max: 1, step: 0.05, unit: '×' }],
  },
};
