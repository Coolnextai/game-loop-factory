// How a companion's move is carried out (its skill's `way`): with its body, out of its mouth, over the ground, out of
// the sky. One table for our companions and for the wild ones, by data alone. A move with no way is the plain glint
// that lands at once, as it always was (mods/pets.js cast). What a hit does (damage, element, slowing, counting) stays
// in pets.js: here is only who is hit, when and from where. ways-view.js draws them.
export const WAYS = {
  pounce: { name: '扑咬', about: '扑到身上咬一口', share: 1.15, knock: 3, poise: 3 },
  charge: { name: '冲撞', about: '直线冲过去，沿路全撞开', share: 1, knock: 7, poise: 4 },
  slam: { name: '震地', about: '跳起砸地，震开一圈', share: 1, knock: 4, poise: 5, r: 3 },
  lob: { name: '抛投', about: '抛过去，落地炸开一片', share: 1.1, knock: 3, poise: 3, r: 2.2 },
  cone: { name: '吐息', about: '朝前喷一片，连中三下', share: .38, knock: .6, poise: .6 },
  chain: { name: '连锁', about: '打中一个，再跳到旁边两个', share: 1, knock: 1, poise: 2, jumps: 3, leap: 5.5 },
  orbit: { name: '环刃', about: '绕着自己转，碰到就伤', joined: 1.5, share: .28, knock: 1.5, poise: 1, secs: 3.2, r: 2.3 },
  boomerang: { name: '回旋', about: '飞出去再飞回来，来回各打一次', share: .55, knock: 1, poise: 1 },
  rain: { name: '天降', about: '从天上连着砸下四处', share: .35, knock: 1.5, poise: 2, drops: 4, r: 1.4 },
  spikes: { name: '地刺', about: '贴着地面一路刺过去', share: 1, knock: 2, poise: 3, r: .95 },
};
/** Ways that take the caster's own body to the target. */
export const BODILY = new Set(['pounce', 'charge', 'slam']);

const hyp = Math.hypot, flat = (a, b) => hyp(a[0] - b[0], a[2] - b[2]);
const lerp = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u);
const spin = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

export function createWays({ combat, ground }) {
  const live = [];
  let n = 0;
  const alive = (f) => f.hp > 0 && !f.gone && !f.dormant;
  const feet = (f) => f.ch.feet, body = (f) => [f.ch.feet[0], f.ch.feet[1] + (f.ch.T.hover || 0) + f.ch.T.height * .55, f.ch.feet[2]];
  const touch = (w, f, r) => flat(feet(w.by), feet(f)) < r + w.by.ch.T.radius + f.ch.T.radius && Math.abs(feet(w.by)[1] - feet(f)[1]) < 2.2;
  const around = (w, at, r, high = 2.4) => w.foes().filter((f) => alive(f) && flat(at, feet(f)) < r + f.ch.T.radius && Math.abs(feet(f)[1] - at[1]) < high);
  const yawTo = (a, b) => Math.atan2(b[0] - a[0], b[2] - a[2]);
  const push = (w, v, secs, more = {}) => { w.act = combat.rush(w.by, { yaw: w.yaw, v, secs, ...more }); };
  const strike = (w, f, from = feet(w.by), more = {}) => w.hit(f, { share: w.D.share, knock: w.D.knock, poise: w.D.poise, from: [...from], ...more });
  const once = (w, fs, from) => { for (const f of fs) if (!w.done.has(f)) { w.done.add(f); strike(w, f, from); } };

  const START = {
    pounce(w) { push(w, 0, .16); },
    charge(w) { push(w, 0, .3); },
    slam(w) { push(w, 0, .2); },
    lob(w) {
      const at = [...feet(w.to)], d = flat(feet(w.by), at), secs = .45 + d * .035;
      const lead = w.to.ch.vel || [0, 0, 0];
      at[0] += lead[0] * secs * .6; at[2] += lead[2] * secs * .6; at[1] = ground(at[0], at[2]) ?? at[1];
      combat.lob({ from: w.by, origin: [feet(w.by)[0], feet(w.by)[1] + w.by.ch.T.height, feet(w.by)[2]], at, secs, r: w.r, look: 'pellet', color: w.color,
        strike: () => { w.fell = at; } }); // the hits are dealt in step(), with all the others
    },
    cone(w) { push(w, 0, .75); w.next = .12; },
    chain(w) { w.pts = [body(w.by)]; w.last = w.to; w.next = 0; w.left = w.D.jumps; w.shareNow = w.D.share; },
    orbit(w) { w.life = w.D.secs; w.again = new Map(); },
    boomerang(w) {
      // at whom it is thrown, uphill and down: level, it would run into the slope
      const a = body(w.by), b = body(w.to), far = hyp(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1, d = b.map((v, i) => (v - a[i]) / far), wall = combat.phys?.ray(a, d, w.skill.r, w.by.ch.collider, combat.phys.notBody);
      w.reach = Math.max(1.5, Math.min(w.skill.r, wall ? wall.dist - .3 : Infinity)); w.from = a; w.dir = d; w.at = a; w.go = 0;
    },
    rain(w) { w.fall = []; w.next = 0; w.left = w.D.drops; },
    spikes(w) { w.rows = []; w.next = .1; w.go = w.by.ch.T.radius + .7; w.floor = feet(w.by)[1]; },
  };
  const STEP = {
    pounce(w) {
      if (!w.leapt) { if (w.t < .16) return; w.leapt = true; w.yaw = yawTo(feet(w.by), feet(w.to)); const d = Math.max(0, flat(feet(w.by), feet(w.to)) - .8); push(w, 14, .08 + d / 14, { hop: 2.4 }); return; }
      if (alive(w.to) && touch(w, w.to, .75)) { strike(w, w.to); push(w, -5, .2); w.at = body(w.to); w.landed = w.t; return false; }
      return w.by.act === w.act ? undefined : false;
    },
    charge(w) {
      if (!w.ran) { if (w.t < .3) return; w.ran = true; w.yaw = yawTo(feet(w.by), feet(w.to)); push(w, 13, Math.min(w.skill.r + 1.5, flat(feet(w.by), feet(w.to)) + 3) / 13, { through: true }); return; }
      once(w, w.foes().filter((f) => alive(f) && touch(w, f, .55)));
      return w.by.act === w.act ? undefined : false;
    },
    slam(w) {
      if (!w.leapt) { if (w.t < .2) return; w.leapt = w.t; w.yaw = yawTo(feet(w.by), feet(w.to)); push(w, Math.max(0, flat(feet(w.by), feet(w.to)) - 1) / .5, .5, { hop: 6, through: true }); return; }
      if (w.by.act !== w.act && w.t - w.leapt < .45) return false; // struck down on the way
      if (w.t - w.leapt < .5) return;
      w.at = [...feet(w.by)]; w.at[1] = ground(w.at[0], w.at[2]) ?? w.at[1];
      once(w, around(w, w.at, w.r)); return false;
    },
    lob(w) { if (w.fell) { for (const f of around(w, w.fell, w.r)) strike(w, f, w.fell); return false; } },
    cone(w) {
      if (w.by.act !== w.act) return false;
      if (w.t < w.next) return;
      w.next += .22;
      for (const f of around(w, feet(w.by), w.skill.r)) if (flat(feet(w.by), feet(f)) < 1.4 || Math.abs(Math.atan2(Math.sin(yawTo(feet(w.by), feet(f)) - w.yaw), Math.cos(yawTo(feet(w.by), feet(f)) - w.yaw))) < .5) if (combat.clearLine(w.by, f)) strike(w, f);
      return w.next > .7 ? false : undefined;
    },
    chain(w) {
      if (w.t < w.next) return;
      const f = w.last; if (!f || !alive(f)) return false;
      const from = w.pts.at(-1); w.pts.push(body(f)); w.done.add(f); strike(w, f, from, { share: w.shareNow });
      w.shareNow *= .75; w.next = w.t + .09;
      w.last = --w.left > 0 ? w.foes().filter((g) => alive(g) && !w.done.has(g) && flat(feet(f), feet(g)) < w.D.leap && Math.abs(feet(f)[1] - feet(g)[1]) < 2.4 && combat.clearLine(f, g)).sort((a, b) => flat(feet(f), feet(a)) - flat(feet(f), feet(b)))[0] : null;
      return w.last ? undefined : false;
    },
    orbit(w) {
      if (!alive(w.by) || w.by.dormant) return false;
      for (const f of around(w, feet(w.by), w.r + .35)) if (!(w.again.get(f) > w.t)) { w.again.set(f, w.t + .6); strike(w, f); }
    },
    boomerang(w, dt) {
      const speed = 15;
      if (!w.back) { w.go += speed * dt; w.at = w.from.map((v, i) => v + w.dir[i] * w.go); if (w.go >= w.reach) { w.back = true; w.done.clear(); } }
      else { const home = body(w.by), d = hyp(...home.map((v, i) => v - w.at[i])); if (d < speed * dt + .3) return false; w.at = lerp(w.at, home, speed * dt / d); }
      once(w, w.foes().filter((f) => alive(f) && flat(w.at, feet(f)) < .75 + f.ch.T.radius && w.at[1] > feet(f)[1] - .6 && w.at[1] < feet(f)[1] + f.ch.T.height + .8), w.at);
    },
    rain(w) {
      if (w.left && w.t >= w.next) {
        w.next += .14; const k = w.D.drops - w.left--, prey = w.foes().filter((f) => alive(f) && flat(feet(f), feet(w.to)) < 4), f = prey[k % Math.max(1, prey.length)] || w.to;
        const a = spin(w.n * 9 + k) * 6.28, r = k ? .7 * spin(w.n + k * 3) : 0, at = [feet(f)[0] + Math.sin(a) * r, 0, feet(f)[2] + Math.cos(a) * r];
        at[1] = ground(at[0], at[2]) ?? feet(f)[1]; w.fall.push({ at, t: .42 });
      }
      for (const d of w.fall) if (d.t > 0 && (d.t -= w.dt) <= 0) for (const f of around(w, d.at, w.r)) strike(w, f, d.at);
      return w.left || w.fall.some((d) => d.t > 0) ? undefined : false;
    },
    spikes(w) {
      while (w.t >= w.next) {
        w.next += .055;
        const at = [feet(w.by)[0] + Math.sin(w.yaw) * w.go, 0, feet(w.by)[2] + Math.cos(w.yaw) * w.go]; w.origin ??= [...feet(w.by)];
        at[0] = w.origin[0] + Math.sin(w.yaw) * w.go; at[2] = w.origin[2] + Math.cos(w.yaw) * w.go; at[1] = ground(at[0], at[2]) ?? w.floor;
        if (Math.abs(at[1] - w.floor) > 1.4 || w.go > w.skill.r) return false;
        w.floor = at[1]; w.go += .9; w.rows.push({ at, t: w.t }); once(w, around(w, at, w.r, 1.8), feet(w.by));
      }
    },
  };
  const AFTER = { pounce: .22, slam: .45, chain: .3, rain: .3, spikes: .5, cone: .15, boomerang: 0, charge: .1, orbit: 0, lob: 0 };
  AFTER.cone = .3;

  return {
    live,
    /** foes(): whom it may hit, now. hit(f, { share, knock, poise, from }): what a hit does. */
    start(by, to, foes, skill, hit) {
      const D = { ...WAYS[skill.way], ...(skill.wayOf || {}) };
      const w = { id: `way:${by.id}:${skill.way}`, n: ++n, way: skill.way, by, to, foes, skill, hit, D, r: (skill.way === 'lob' || skill.way === 'slam') && skill.splash || D.r || 1, color: skill.color || '#7ceaff', yaw: yawTo(feet(by), feet(to)), t: 0, life: 4, done: new Set() };
      for (let i = live.length - 1; i >= 0; i--) if (live[i].id === w.id) live.splice(i, 1);
      START[w.way](w); live.push(w);
      return w;
    },
    step(dt) {
      for (let i = live.length - 1; i >= 0; i--) {
        const w = live[i], d = dt * (w.by.side === 'foe' ? combat.foeTime ?? 1 : 1);
        w.t += d; w.dt = d;
        if (w.over != null) { if ((w.over -= d) <= 0) live.splice(i, 1); continue; }
        if (w.t > w.life || !alive(w.by) && !(w.way === 'lob') || STEP[w.way](w, d) === false) { w.over = AFTER[w.way]; w.ended = w.t; if (!w.over) live.splice(i, 1); }
      }
    },
    clear() { live.length = 0; },
    shapes: () => live.map((w) => ({ type: 'way', id: w.id, way: w.way, n: w.n, t: w.t, ended: w.ended ?? null, color: w.color, r: w.r, yaw: w.yaw, feet: feet(w.by), chest: body(w.by), at: w.at || body(w.by), pts: w.pts, rows: w.rows, fall: w.fall, reach: w.skill.r })),
  };
}
