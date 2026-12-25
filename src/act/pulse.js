// How smoothly the picture runs, in the corner of the screen, and what held it up when it did not. Someone who feels a
// stutter can photograph the corner: it names the frame and the part of the work that took it.
// Pure: the clock is handed in and nothing is drawn (pulseTag does that).

export const PULSE = {
  window: .5,    // seconds one number stands for
  slow: 50,      // ms between two pictures from which it is felt as a hitch
  jump: 2.2,     // and this many times longer than usual, so that a slow machine is not one long hitch
  hold: 5,       // seconds the words about a hitch stay
  away: 1500,    // ms: the page was hidden or the machine asleep; that is not a hitch
  low: 40,       // frames a second below which the number itself warns
};

export function createPulse({ now = () => performance.now(), cfg = PULSE } = {}) {
  let last = null, usual = 16.7, count = 0, span = 0, fps = 0, hitches = 0;
  let parts = {}, name = null, since = 0, hitch = null;
  const cut = () => { const t = now(); if (name) parts[name] = (parts[name] || 0) + t - since; since = t; };
  return {
    /** A new frame begins at t: how long the one before stood on the screen, and why. */
    open(t = now()) {
      const gap = last == null ? 0 : t - last; last = t;
      if (gap > 0 && gap < cfg.away) {
        count++; span += gap / 1000;
        if (span >= cfg.window) { fps = Math.round(count / span); count = 0; span = 0; }
        if (gap >= cfg.slow && gap > usual * cfg.jump) {
          hitches++;
          const [part, ms] = Object.entries(parts).sort((a, b) => b[1] - a[1])[0] || ['', 0];
          const own = Object.values(parts).reduce((a, b) => a + b, 0);
          // The game's own work explains it, or the picture was handed over in time and the machine was late.
          const next = { ms: Math.round(gap), why: own >= gap * .5 ? part : '显卡或系统', part: Math.round(ms), at: t };
          if (!hitch || t - hitch.at > cfg.hold * 1000 || next.ms >= hitch.ms) hitch = next;
        }
        usual += (Math.min(gap, usual * 4) - usual) * .05; // a machine that is always slow is slow, not hitching
      } else if (gap >= cfg.away) { count = 0; span = 0; }
      parts = {}; name = null; since = now();
    },
    /** From here on the time belongs to this part of the frame. */
    part(next) { cut(); name = next; },
    close() { cut(); name = null; },
    /** The page was away: the gap until the next frame says nothing. */
    skip() { last = null; count = 0; span = 0; },
    get fps() { return fps; },
    get hitches() { return hitches; },
    hitch(t = now()) { return hitch && t - hitch.at <= cfg.hold * 1000 ? hitch : null; },
    get low() { return fps > 0 && fps < cfg.low; },
  };
}

/** fine: how much of the screen's own detail is drawn. Said only when a slow device has given some of it up. */
export const sayPulse = (fps, hitch, fine = 1) => `${fps || '—'} 帧${fine < .97 ? ` · 清晰度 ${Math.round(fine * 100)}%` : ''}${hitch ? ` · 卡 ${hitch.ms} 毫秒 · ${hitch.why}` : ''}`;

/** The words themselves. Shown unless put away in the menu; the choice is kept. */
export function pulseTag(pulse, { store = null, host = document.body, key = 'glf-frames', shown = true } = {}) {
  const tag = document.createElement('div'); tag.className = 'pulse'; tag.setAttribute('aria-hidden', 'true'); host.append(tag);
  let was = '';
  tag.hidden = !shown;
  try { if (store?.getItem(key) === 'off') tag.hidden = true; } catch { /* no store: shown */ }
  return {
    toggle() {
      tag.hidden = !tag.hidden;
      try { store?.setItem(key, tag.hidden ? 'off' : 'on'); } catch { /* for this visit only */ }
      return !tag.hidden;
    },
    show(fine) {
      if (tag.hidden) return;
      const h = pulse.hitch(), text = sayPulse(pulse.fps, h, fine);
      if (text === was) return;
      was = tag.textContent = text; tag.classList.toggle('slow', !!h || pulse.low);
    },
  };
}
