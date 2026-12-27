// How smoothly the picture runs, in the corner of the screen, and what held it up when it did not. Someone who feels a
// stutter can photograph the corner: it names the frame and the part of the work that took it.
// Pure: the clock is handed in and nothing is drawn (pulseTag does that).
import { heldBy } from './load.js';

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
  let parts = {}, name = null, since = 0, hitch = null, own = 0, lately = 0;
  const cut = () => { const t = now(); if (name) parts[name] = (parts[name] || 0) + t - since; since = t; };
  return {
    /** A new frame begins at t: how long the one before stood on the screen, and why. */
    open(t = now()) {
      const gap = last == null ? 0 : t - last, sum = Object.values(parts).reduce((a, b) => a + b, 0); last = t; lately = gap;
      if (gap > 0 && gap < cfg.away) own += (Math.min(sum, own * 4 || sum) - own) * (own ? .1 : 1);
      if (gap > 0 && gap < cfg.away) {
        count++; span += gap / 1000;
        if (span >= cfg.window) { fps = Math.round(count / span); count = 0; span = 0; }
        if (gap >= cfg.slow && gap > usual * cfg.jump) {
          hitches++;
          const [part, ms] = Object.entries(parts).sort((a, b) => b[1] - a[1])[0] || ['', 0];
          // The game's own work explains it, or the picture was handed over in time and the machine was late.
          const next = { ms: Math.round(gap), why: sum >= gap * .5 ? part : '显卡或系统', part: Math.round(ms), at: t };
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
    /** What the frame before cost: seconds on the screen, and ms of the game's own work as it usually is. */
    get load() { return { gap: lately / 1000, own }; },
    hitch(t = now()) { return hitch && t - hitch.at <= cfg.hold * 1000 ? hitch : null; },
    get low() { return fps > 0 && fps < cfg.low; },
  };
}

/** fine: how much of the screen's own detail is drawn. Said only when a slow device has given some of it up. */
export const sayPulse = (fps, hitch, fine = 1, load = null) => `${fps || '—'} 帧${fine < .97 ? ` · 清晰度 ${Math.round(fine * 100)}%` : ''}${sayLoad(fps, load)}${hitch ? ` · 卡 ${hitch.ms} 毫秒 · ${hitch.why}` : ''}`;

/** Who is slow, while it is slow. The card is named, because a laptop often has two and gives a page the weak one. */
export function sayLoad(fps, load, cfg = PULSE) {
  if (!load) return '';
  if (load.card?.none) return ' · 没用上显卡，要在浏览器设置里打开硬件加速';
  if (!fps || fps >= cfg.low) return '';
  const who = heldBy(1000 / fps, load);
  if (who === 'card') return ` · 慢在显卡 ${Math.round(load.gpu)} 毫秒${load.card?.name ? `（${load.card.name}）` : ''}`;
  if (who === 'game') return ` · 慢在程序 ${Math.round(load.own)} 毫秒`;
  return who === 'neither' ? ' · 显卡和程序都不忙，像是系统限了帧' : '';
}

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
    show(fine, load) {
      if (tag.hidden) return;
      const h = pulse.hitch(), text = sayPulse(pulse.fps, h, fine, load && { ...load, own: pulse.load.own });
      if (text === was) return;
      was = tag.textContent = text; tag.classList.toggle('slow', !!h || pulse.low);
    },
  };
}
