// The numbers that jump off whatever is hurt or healed: the hero, a foe, a companion, a person, a building.
// One rule for all of them: the health of each thing is looked at once a frame, and what changed is said. So nothing
// that hurts or heals has to know about it, and nothing can be forgotten.
export const NUMBERS = { life: .95, most: 40, whole: .45, wait: .5, rise: 44 };

/** 7 as 7, 2.4 as 2.4. */
export const sayNumber = (n) => { const v = Math.round(n * 10) / 10; return v >= 10 || Number.isInteger(v) ? String(Math.round(v)) : v.toFixed(1); };

/**
 * What changed since the last look. things: [{ id, hp, hpMax, at, side }] (side: hero | ally | foe | fort).
 * A blow is said at once; what trickles (a fire, a bed, a mallet) is gathered until it makes a whole point.
 * `marks`: ids struck hard this frame. Gives [{ id, n (below 0: lost), at, side, big }].
 */
export function createTally(cfg = NUMBERS) {
  const seen = new Map();
  let turn = 0;
  return {
    look(things, dt, marks = null) {
      const out = []; turn++;
      for (const t of things) {
        const s = seen.get(t.id);
        // Not met before, up again from nothing, or measured by a new scale (armour put on): nothing was won or lost.
        if (!s || s.hp <= 0 || s.max !== t.hpMax || s.turn < turn - 1) { seen.set(t.id, { hp: t.hp, max: t.hpMax, owed: 0, t: 0, turn, at: t.at, side: t.side }); continue; }
        s.turn = turn; s.at = t.at; s.side = t.side;
        const d = t.hp - s.hp; s.hp = t.hp;
        if (d && Math.sign(d) !== Math.sign(s.owed)) { s.owed = 0; s.t = 0; }
        s.owed += d; if (s.owed) s.t += dt;
        const size = Math.abs(s.owed);
        if (size < .05) continue;
        if (Math.abs(d) >= cfg.whole || t.hp <= 0 || size >= 1 && s.t >= cfg.wait) {
          out.push({ id: t.id, n: s.owed, at: t.at, side: t.side, big: !!marks?.has(t.id) });
          s.owed = 0; s.t = 0;
        }
      }
      for (const [id, s] of seen) if (s.turn < turn - 120) seen.delete(id);
      return out;
    },
    /** Broken and gone before it could be looked at again: its last blow. */
    gone(id) { const s = seen.get(id); seen.delete(id); return s?.at && s.hp > 0 ? { id, n: -s.hp, at: s.at, side: s.side, big: true } : null; },
  };
}

/** The numbers on the screen, over where they happened. project: a place in the world to css px, or null. */
export function createNumberLayer({ project, host = document.body, cfg = NUMBERS }) {
  const box = document.createElement('div'); box.className = 'numbers'; box.setAttribute('aria-hidden', 'true'); host.append(box);
  const free = [], live = [];
  let lane = 0;
  return {
    pop(p) {
      if (live.length >= cfg.most) free.push(live.shift());
      const e = free.pop() || { el: box.appendChild(document.createElement('b')) };
      const heal = p.n > 0;
      if (p.word) { e.el.textContent = p.word; e.el.className = 'word'; Object.assign(e, { id: null, t: 0, at: [...p.at], x: 0, big: false, heal: false }); e.el.style.opacity = 0; live.push(e); return; }
      e.el.textContent = (heal ? '+' : '') + sayNumber(Math.abs(p.n));
      e.el.className = p.side + (heal ? ' heal' : '') + (p.big ? ' big' : '');
      // Neighbouring numbers of the same thing step aside for one another.
      lane = (lane + 1) % 5;
      // One blow in several cuts: each number beside the last on the same head, left and right in turn, never over it.
      const near = p.id == null ? 0 : live.filter((o) => o.id === p.id && o.t < .6).length;
      Object.assign(e, { id: p.id, t: 0, at: [...p.at], x: near ? (near % 2 ? 1 : -1) * (40 + 12 * near) : (lane - 2) * 11, big: p.big, heal });
      e.el.style.opacity = 0; live.push(e);
    },
    step(dt) {
      for (let i = live.length - 1; i >= 0; i--) {
        const e = live[i]; e.t += dt;
        const u = e.t / cfg.life, p = u < 1 ? project(e.at) : null;
        if (u >= 1) { e.el.style.opacity = 0; live.splice(i, 1); free.push(e); continue; }
        if (!p) { e.el.style.opacity = 0; continue; }
        // As big as the thing is on the screen, within reason: far fights must not shout.
        const q = project([e.at[0], e.at[1] - 1, e.at[2]], true), k = Math.max(.62, Math.min(1.1, q ? Math.abs(q[1] - p[1]) / 62 : .8));
        const jump = e.t < .1 ? .5 + e.t * 9 : e.t < .2 ? 1.4 - (e.t - .1) * 4 : 1;
        e.el.style.transform = `translate(${(p[0] + e.x * k * (1 + u)).toFixed(1)}px,${(p[1] - cfg.rise * k * (1 - (1 - u) ** 2)).toFixed(1)}px) translate(-50%,-50%) scale(${(k * jump * (e.big ? 1.42 : 1)).toFixed(3)})`;
        e.el.style.opacity = u > .65 ? (1 - u) / .35 : 1;
      }
    },
    get live() { return live.map((e) => ({ text: e.el.textContent, kind: e.el.className })); },
  };
}
