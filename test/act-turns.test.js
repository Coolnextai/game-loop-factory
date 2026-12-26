// 左攻右变 (src/act/chains.js TURN, combat.js): the attack button makes the light blows, the guard button in the string turns
// the blow into its finisher; embers, meeting a blow, and what a foe does when it is struck.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run } from '../src/act/sim.js';
import { COMBAT, WEAPON } from '../src/act/combat.js';
import { TURN, turnOf } from '../src/act/chains.js';

await R.init();
const KINDS = {
  post: { base: 'dummy', hp: 1e5, poise: 1e5 }, // stands there: what the blows alone come to
  soldier: { base: 'skirmisher', hp: 18, poise: 4, retreat: 0, attacks: [{ dmg: 1, knock: 2, poise: 1, windup: .75, active: .12, recover: .7, lunge: 2, reach: 2.1, arc: 110, swing: 'r2l' }] },
  hulk: { base: 'brute', hp: 88, poise: 12, steadfast: true },
  guard: { base: 'skirmisher', hp: 23, poise: 7, shield: true, armor: true },
};
const foe = (type, z = 1.7, x = 0, id = 'd') => ({ kind: 'foe', type, at: [x, 0, z], yaw: 180, id });
function fight(foes, { turns = true, chains = true, weapon, siege = false } = {}) {
  const sc = makeScene(R, { name: 't', spawn: [0, 0, 0], pieces: [{ kind: 'box', at: [0, -1, 0], size: [80, 1, 80] }, ...foes], foeKinds: KINDS, chains, turns }, { combat: true });
  if (siege) sc.level.line = { reactionGuard: true }; // the camp's nights: what one reaction keeps off the next
  if (weapon) sc.cb.setWeapon(weapon);
  return sc;
}
/** A hand that plays `keys` over and over, each as soon as the last blow has been struck ('a' attack, 'g' guard). */
function hand(keys, again = true) {
  let k = 0, seen = null, key = null, down = 0;
  return (sc) => {
    const a = sc.cb.hero.act;
    if (down > 0) { down--; return { [key]: true }; }
    const end = a?.kind === 'swing' ? a.spec.windup + a.spec.active + (a.heavy ? a.spec.recover * COMBAT.lateLink : 0) : 0;
    if (a && !(a.kind === 'swing' && a !== seen && a.t > end) || !again && k >= keys.length) return {};
    seen = a; key = keys[k++ % keys.length] === 'a' ? 'attack' : 'guard'; down = 2;
    return { [key]: true };
  };
}
function play(sc, input, secs, each = () => {}) {
  const ids = [], ev = []; let last = null;
  for (let i = 0; i < secs * 60; i++) {
    for (const s of run(sc, 1 / 60, () => input(sc, i / 60))) ev.push(...s.events.map((e) => ({ ...e, t: i / 60 })));
    const a = sc.cb.hero.act; if (a?.kind === 'swing' && a !== last) { last = a; ids.push(a.spec.id); }
    each(i / 60);
  }
  return { ids, ev, dmg: ev.filter((e) => e.type === 'hit' && e.to === 'd').reduce((n, e) => n + e.dmg, 0) };
}

test('左键砍，砍到第几下按右键就变成第几种，不用按住等；会连比乱点疼得多', () => {
  for (const n of [1, 2, 3, 4]) {
    const got = play(fight([foe('post')]), hand([...'aaaa'.slice(0, n), 'g'], false), 4);
    assert.deepEqual(got.ids, [...['a1', 'a2', 'a3', 'a4'].slice(0, n), 'h' + n]);
    const turned = got.ev.find((e) => e.type === 'turn');
    assert.equal(turned.embers, Math.min(n, TURN.most));
  }
  const mash = play(fight([foe('post')]), hand(['a']), 20).dmg;
  for (const n of [1, 2, 3, 4]) {
    const got = play(fight([foe('post')]), hand([...'aaaa'.slice(0, n), 'g']), 20).dmg;
    assert.ok(got > mash * 1.6 && got < mash * 2.6, `点 ${n} 下再变 ${got}，乱点 ${mash}`);
  }
  // held down, the attack button is only a blow: nothing is wound up
  const held = play(fight([foe('post')]), () => ({ attack: true }), 2); assert.deepEqual(held.ids, ['a1']);
});

test('没在连招时右键还是格挡，变招后接着按住就举挡；没开这套的关卡和别的武器照旧', () => {
  const sc = fight([]); play(sc, () => ({ guard: true }), .3); assert.ok(sc.cb.hero.guard);
  const late = fight([]); play(late, (s, t) => ({ attack: t < .05, guard: t > 1.05 }), 1.4); assert.ok(late.cb.hero.guard, '一下打完歇了一会儿');
  const kept = fight([foe('post')]); const got = play(kept, (s, t) => ({ attack: t < .05, guard: t > .3 }), 1.8);
  assert.deepEqual(got.ids, ['a1', 'h1']); assert.ok(kept.cb.hero.guard);
  for (const opts of [{ turns: false }, { weapon: 'spear' }]) {
    const old = fight([foe('post')], opts); const was = play(old, (s, t) => ({ attack: t < .05, guard: t > .3 }), 1.2);
    assert.deepEqual(was.ids, ['a1']); assert.ok(old.cb.hero.guard); assert.equal(old.cb.readout().embers, undefined);
  }
});

test('火候：砍中一下攒一格，最多三格，砍空不攒；变招全烧掉，火越多越疼，太久不砍就凉', () => {
  const sc = fight([foe('post')]), H = sc.cb.hero; play(sc, hand([...'aaaa'], false), 2.2); assert.equal(H.embers, TURN.most);
  const cost = H.stamina; const got = play(sc, (s, t) => ({ guard: t < .05 }), .1); assert.equal(H.stamina, cost, '变招不花体力'); void got;
  const miss = fight([]); play(miss, hand(['a', 'a'], false), 1.2); assert.equal(miss.cb.hero.embers, 0);
  const hit = (n) => { const s = fight([foe('post')]); s.cb.hero.embers = n; const e = play(s, hand(['a', 'g'], false), 1.2).ev.filter((x) => x.type === 'hit' && x.heavy); return e[0].dmg; };
  assert.ok(hit(0) < hit(1) && hit(1) < hit(2)); assert.equal(hit(2), WEAPON.moves.h1.dmg * TURN.by[3]);
  const cold = fight([foe('post')]); play(cold, hand(['a'], false), .8); assert.equal(cold.cb.hero.embers, 1); play(cold, () => ({}), TURN.cool); assert.equal(cold.cb.hero.embers, 0);
});

test('顶刀：敌人砍来的那一刻变招，把刀顶开，自己不掉血，这一下翻倍；背后砍来的顶不开', () => {
  const meet = (z) => {
    const sc = fight([foe('soldier', z)]), H = sc.cb.hero, f = sc.cb.foes[0]; let on = -1, tapped = false;
    // a blow in the air first (the foe is held back), then the turn as its blade comes down
    const got = play(sc, (s, t) => {
      const b = f.act; if (t < .5) f.cool = .1;
      if (b?.kind === 'swing' && !tapped && b.t > b.spec.windup - .3) { tapped = true; return { attack: true }; }
      if (tapped && on < 0 && b?.kind === 'swing' && b.t > b.spec.windup - .1) on = t;
      return { guard: on >= 0 && t < on + .05 };
    }, 2.4);
    return { ...got, H };
  };
  const front = meet(2.6); const parry = front.ev.find((e) => e.type === 'parry');
  assert.ok(parry?.clash, '顶开'); assert.equal(front.H.hp, front.H.hpMax);
  const blow = front.ev.find((e) => e.type === 'hit' && e.heavy); assert.ok(blow.dmg >= WEAPON.moves.h1.dmg * COMBAT.riposte, String(blow.dmg));
  const sc = fight([foe('post', 1.7), foe('soldier', -2.2, 0, 'back')]); const back = play(sc, hand(['a', 'g']), 4);
  assert.ok(!back.ev.some((e) => e.type === 'parry')); assert.ok(sc.cb.hero.hp < sc.cb.hero.hpMax);
});

test('刀刀有反应：守夜时普通兵每一刀都被打断，一套就倒；大块头不停手，轻招只攒破绽，变招才打破，然后处决', () => {
  const sc = fight([foe('soldier')], { siege: true }), f = sc.cb.foes[0]; const cut = [];
  const got = play(sc, hand([...'aaag']), 3, () => {});
  for (const e of got.ev) if (e.type === 'hit' && e.to === 'd') cut.push(e);
  assert.ok(f.hp <= 0 && cut.length <= 5, `${cut.length} 下`); // three light ones and a turn of two cuts assert.equal(sc.cb.hero.hp, sc.cb.hero.hpMax, '没有还手的空');
  // each light blow, by itself, in the middle of its wind-up
  const mid = fight([foe('soldier')], { siege: true }), g = mid.cb.foes[0]; g.hp = g.hpMax = 99; let struck = 0, stopped = 0;
  play(mid, hand(['a', 'a']), 5, () => { for (const e of mid.cb.events) if (e.type === 'hit' && e.to === 'd') { g.flinches = 0; struck++; if (g.act?.kind === 'hurt') stopped++; } });
  assert.ok(struck >= 8); assert.equal(stopped, struck, '还没被连着打断三下');

  const mash = fight([foe('hulk')], { siege: true }); mash.cb.hero.hp = mash.cb.hero.hpMax = 999;
  assert.ok(!play(mash, hand(['a']), 8).ev.some((e) => e.type === 'stagger' && e.to === 'd'), '乱点打不破');
  const big = fight([foe('hulk')], { siege: true }); big.cb.hero.hp = big.cb.hero.hpMax = 999;
  const broke = play(big, hand([...'aaag']), 8); assert.ok(broke.ev.some((e) => e.type === 'stagger' && e.to === 'd')); assert.ok(broke.ids.includes('open'), broke.ids.join());
});

test('盾兵：砍在盾上被弹开，马上按右键就破盾', () => {
  const sc = fight([foe('guard')]), H = sc.cb.hero; sc.cb.foes[0].cool = 9; let on = -1;
  const got = play(sc, (s, t) => { if (H.act?.kind === 'parried' && on < 0) on = t + .1; return { attack: t < .05, guard: on > 0 && t > on && t < on + .05 }; }, 1.6);
  assert.deepEqual(got.ids, ['a1', 'h1']); assert.ok(got.ev.some((e) => e.type === 'shieldBreak'));
});

test('自己的动作不打断：滚一下、转个方向，第几下和火都还在；变招也朝推的方向砍', () => {
  const sc = fight([foe('post')]), H = sc.cb.hero;
  const got = play(sc, (s, t) => ({ attack: t < .05 || t > .45 && t < .5 || t > 1.7 && t < 1.75, roll: t > .95 && t < 1, move: t > .9 && t < 1.05 ? [-1, 0] : [0, 0], guard: t > 2.05 && t < 2.1 }), 2.8);
  assert.equal(got.ids.at(-1), 'h3', got.ids.join()); assert.equal(got.ev.find((e) => e.type === 'turn').embers, 2); void H;
  const side = fight([foe('post'), foe('post', 0, 1.8, 'side')]);
  const turned = play(side, (s, t) => ({ attack: t < .05, guard: t > .3 && t < .35, move: t > .15 ? [1, 0] : [0, 0], camYaw: 0, view: 'shoulder' }), 1);
  assert.ok(turned.ev.some((e) => e.type === 'hit' && e.heavy && e.to === 'side'));
});

test('训练场开着这套；陪练和大块头倒了会爬起来，不碰别的分项', () => {
  const yard = JSON.parse(fs.readFileSync(new URL('../src/act/levels/yard.json', import.meta.url), 'utf8'));
  for (const [view, id] of [['clash', 'spar'], ['break', 'hulk'], ['crowd', 'gang1']]) {
    const sc = makeScene(R, yard, { combat: true, view }); const f = sc.cb.foes.find((x) => x.id === id);
    if (view === 'crowd') { run(sc, 2); assert.ok(!f.aware, '先看得完提示'); run(sc, .6, () => ({ move: [0, 1] })); }
    run(sc, 3); assert.ok(f.aware, '走近就来'); sc.cb.strike(id, { dmg: 999 }, sc.ch.feet, 'hero'); run(sc, .2); assert.equal(f.act?.kind, 'down');
    run(sc, (+f.def.rises > 1 ? f.def.rises : COMBAT.dummyUp) + .5); assert.ok(!f.gone && f.hp > 0);
    sc.cb.nav.dispose(); sc.phys.world.free();
  }
  for (const { view } of yard.practice.lessons.filter((l) => !['clash', 'break', 'crowd'].includes(l.view))) {
    const sc = makeScene(R, yard, { combat: true, view }); run(sc, 1); assert.ok(!sc.cb.foes.some((f) => /^(spar|hulk|gang)/.test(f.id) && f.aware), view);
    sc.cb.nav.dispose(); sc.phys.world.free();
  }
});

test('练破绽时陪练不会凑过来', () => {
  const yard = JSON.parse(fs.readFileSync(new URL('../src/act/levels/yard.json', import.meta.url), 'utf8'));
  for (const [view, other] of [['clash', 'hulk'], ['break', 'spar']]) {
    const sc = makeScene(R, yard, { combat: true, view }); run(sc, 6, () => ({ guard: true }));
    assert.ok(!sc.cb.foes.find((f) => f.id === other).aware, view); sc.cb.nav.dispose(); sc.phys.world.free();
  }
});

test('右键点得比一帧还快也算变招，不会漏掉', () => {
  const got = play(fight([foe('post')]), (s, t) => ({ attack: t < .05, guardPressed: Math.abs(t - .3) < .005, guard: false }), 1.2);
  assert.deepEqual(got.ids, ['a1', 'h1']);
});

test('刀扫过谁谁就疼：每一招，刀每次高速扫过面前都有判定，每段判定也都有刀', async () => {
  const { loadLibrary } = await import('../src/act/clips.js'), { createFigure } = await import('../src/act/figure.js'), { Vector3 } = await import('three');
  const lib = loadLibrary(JSON.parse(fs.readFileSync(new URL('../src/act/anim/ual.json', import.meta.url), 'utf8')));
  /** The moments the blade's tip goes past the front at speed, the clip played as the game plays it. */
  const passes = (s) => {
    const fig = createFigure(lib, { weapon: 'blade' }), out = []; fig.rig.inHand.visible = true; let was = null;
    for (let t = 0; t < s.windup + s.active + s.recover * COMBAT.lateLink; t += 1 / 120) {
      const W = s.windup, A = s.active, [phase, u] = t < W ? ['windup', t / W] : t < W + A ? ['active', (t - W) / A] : ['recover', (t - W - A) / s.recover];
      fig.update({ pose: 'idle', speed: 0, t, acc: 0, turn: 0, armed: true, fight: { pose: 'heavy', phase, u, step: 1, anim: s.anim, animFrom: s.animFrom, animAt: s.animAt, animTo: s.animTo, track: s.track, w: [W, A, s.recover] } }, 1 / 120, { pos: [0, 0, 0], yaw: 0, ground: () => ({ y: 0, n: [0, 1, 0] }) });
      fig.root.updateMatrixWorld(true);
      const tip = new Vector3(...fig.rig.edge[1]).applyMatrix4(fig.rig.inHand.matrixWorld);
      // (it takes a third of the clip's own speed to look like a cut)
      if (was && t > .06 && was.distanceTo(tip) * 120 > 24 && Math.hypot(tip.x, tip.z) > .7 && Math.abs(Math.atan2(tip.x, tip.z)) < .6) { if (out.length && t - out.at(-1).b < .03) out.at(-1).b = t; else out.push({ a: t, b: t }); }
      was = tip;
    }
    return out;
  };
  for (const [id, m] of Object.entries(WEAPON.moves)) {
    if (m.form) continue; // (a thrust has no clip)
    for (const s of [m, WEAPON.turns[id] && { ...m, ...WEAPON.turns[id] }, m.hot && { ...m, ...WEAPON.turns[id], ...m.hot }].filter(Boolean)) {
      const cuts = (s.cuts || [{ at: 0, span: s.active }]).map((c) => ({ a: s.windup + c.at, b: s.windup + c.at + c.span, quake: c.quake })), seen = passes(s);
      for (const p of seen) assert.ok(cuts.some((c) => c.a <= p.b + .02 && c.b >= p.a - .02), `${s.name} ${p.a.toFixed(2)} 秒刀扫过面前却没伤害`);
      for (const c of cuts) if (!c.quake) assert.ok(seen.some((p) => c.a <= p.b + .02 && c.b >= p.a - .02), `${s.name} ${c.a.toFixed(2)} 秒没刀却有伤害`);
      assert.ok(cuts.at(-1).b < s.windup + s.active + s.recover * COMBAT.lateLink, `${s.name} 下一刀接上之前已经打完`);
      assert.ok(!s.cuts || Math.abs(s.cuts.reduce((n, c) => n + (c.share ?? 1), 0) - 1) < 1e-9, `${s.name} 几段加起来是一招`);
    }
  }
});

// What was missed for long: the finishers are cut out of one clip of four blows, and after the blow the clip ran on.
test('打完就停：招打完站着不动，刀只慢慢收回来，不会再多挥几刀', async () => {
  const { loadLibrary } = await import('../src/act/clips.js'), { createFigure } = await import('../src/act/figure.js'), { Vector3 } = await import('three');
  const { WEAPONS } = await import('../src/act/combat.js');
  const lib = loadLibrary(JSON.parse(fs.readFileSync(new URL('../src/act/anim/ual.json', import.meta.url), 'utf8'))), dt = 1 / 60, env = { pos: [0, 0, 0], yaw: 0, ground: () => ({ y: 0, n: [0, 1, 0] }) };
  for (const kind of ['blade', 'cutlass', 'spear', 'fists']) for (const [id, m] of Object.entries(WEAPONS[kind].moves)) {
    const turn = WEAPONS[kind].turns?.[id];
    for (const s of [m, turn && { ...m, ...turn }, turn && m.hot && { ...m, ...turn, ...m.hot }].filter(Boolean)) {
      const fig = createFigure(lib, { weapon: kind === 'cutlass' ? 'blade' : kind }), W = s.windup, A = s.active, all = W + A + s.recover; let was = null, top = 0;
      if (fig.rig.inHand) fig.rig.inHand.visible = true;
      const tip = () => { fig.root.updateMatrixWorld(true); return fig.rig.inHand ? new Vector3(...(fig.rig.edge?.[1] || [0, 1, 0])).applyMatrix4(fig.rig.inHand.matrixWorld) : fig.joint('hand_r'); };
      for (let t = 0; t < all + 3; t += dt) {
        const [phase, u] = t < W ? ['windup', t / W] : t < W + A ? ['active', (t - W) / A] : ['recover', (t - W - A) / s.recover];
        const blow = { pose: s.heavyBlow ? 'heavy' : 'swing', swing: s.swing, form: s.form, pitch: s.pitch, planted: true, phase, u, step: s.step, anim: s.anim, animFrom: s.animFrom, animAt: s.animAt, animTo: s.animTo, track: s.track, w: [W, A, s.recover] };
        fig.update({ pose: 'idle', speed: 0, t, acc: 0, turn: 0, armed: true, fight: t < all ? blow : { pose: 'ready' } }, dt, env);
        const at = tip(); if (was && t > all + dt) top = Math.max(top, at.distanceTo(was) / dt); was = at;
      }
      assert.ok(top < 22, `${WEAPONS[kind].name} ${s.name} 打完以后刀还以每秒 ${top.toFixed(0)} 米挥动`);
    }
  }
});

test('重招打几段就真的疼几下：回旋斩两圈（火满三圈）、上挑两下、裂地斩两下（火满三下），推开的、挑飞的、围一圈的都挨满', () => {
  const heavy = (foes, keys, hot, opts) => {
    const sc = fight(foes, opts); for (const f of sc.cb.foes) f.cool = 99;
    return play(sc, (() => { const h = hand([...keys], false); return (s) => { if (!s.cb.hero.act?.heavy) s.cb.hero.embers = hot; return h(s); }; })(), 4).ev;
  };
  const tough = { ...KINDS.soldier, hp: 4000 }; KINDS.tough = tough;
  for (const [id, keys, plain, full] of [['h2', 'aag', 2, 3], ['h3', 'aaag', 2, 2], ['h4', 'aaaag', 2, 3]]) for (const hot of [1, 3]) for (const type of ['post', 'tough', 'hulk']) {
    if (type === 'hulk') KINDS.hulk = { ...KINDS.hulk, hp: 4000 };
    const ev = heavy([foe(type)], keys, hot), got = ev.filter((e) => e.type === 'hit' && e.heavy), n = hot === 3 ? full : plain;
    assert.equal(got.length, n, `${id} 火${hot} ${type} 挨了 ${got.length} 下`);
    for (let i = 1; i < n; i++) assert.ok(got[i].t - got[i - 1].t > .1, `${id} 一下是一下`);
    if (type === 'post') { const all = got.reduce((k, e) => k + e.dmg, 0), dmg = WEAPON.turns[id].dmg ?? WEAPON.moves[id].dmg; assert.ok(Math.abs(all - dmg * TURN.by[hot]) < 1e-6, `${id} 加起来还是这一招的伤害 ${all}`); }
  }
  // the opening it makes itself is not paid twice: thrown up by the first cut, the second is what it always is
  const up = heavy([foe('tough')], 'aaag', 3).filter((e) => e.type === 'hit' && e.heavy); assert.equal(up[0].dmg, up[1].dmg);
  // every one round the hero is cut each time round, and it stops once a turn, not at every body
  const at = [[0, 1.6], [1.6, .3], [-1.6, .3], [.9, -1.3], [-.9, -1.3]].map(([x, z], i) => foe('post', z, x, 's' + i));
  for (const [hot, n] of [[1, 2], [3, 3]]) {
    const ev = heavy(at, 'aag', hot), hits = ev.filter((e) => e.type === 'hit' && e.heavy);
    for (const f of at) assert.equal(hits.filter((e) => e.to === f.id).length, n, `${f.id} 火${hot}`);
    assert.ok(hits.at(-1).t - hits[0].t < 1, `${(hits.at(-1).t - hits[0].t).toFixed(2)} 秒转完`);
  }
  // the ground splits farther out than the blade goes
  const far = heavy([foe('post', 1.7), foe('post', 6.2, 0, 'far')], 'aaaag', 1).filter((e) => e.type === 'crack'); assert.equal(far.length, 1);
});

test('没有空刀：血薄的留到最后一刀才倒，每刀都掉血、一点不多；上挑的第二刀扫一圈；挑飞的人留在够得着的地方；招被打断也不会赖着不倒', () => {
  const heavyHits = (ev, to) => ev.filter((e) => e.type === 'hit' && e.heavy && (!to || e.to === to));
  for (const [id, keys, n, hot] of [['h2', 'aag', 2, 1], ['h2', 'aag', 3, 3], ['h3', 'aaag', 2, 1], ['h4', 'aaaag', 2, 1], ['h4', 'aaaag', 3, 3]]) for (const left of [.5, 2, 4]) {
    const sc = fight([foe('soldier')]), f = sc.cb.foes[0], H = sc.cb.hero, h = hand([...keys], false); f.cool = 99; f.hp = f.hpMax = 400; let set = false;
    const { ev } = play(sc, (s) => { if (H.act?.heavy) { if (!set) { set = true; f.hp = left; } } else H.embers = hot; return h(s); }, 3);
    const got = heavyHits(ev); assert.equal(got.length, n, `${id} 火${hot} 剩${left}血：${got.length} 刀`);
    assert.ok(got.every((e) => e.dmg > 0) && got.slice(0, -1).reduce((k, e) => k + e.dmg, 0) < left, '最后一刀还有血可掉');
    const down = ev.filter((e) => e.type === 'down'); assert.equal(down.length, 1); assert.equal(down[0].t, got.at(-1).t, '最后一刀倒');
  }
  // broken off after the first cut: whoever was as good as dead falls then
  {
    const sc = fight([foe('soldier')]), f = sc.cb.foes[0], H = sc.cb.hero, h = hand([...'aag'], false); f.cool = 99; f.hp = f.hpMax = 400; let was = false;
    const { ev } = play(sc, (s) => { if (H.act?.heavy) { if (!was) { was = true; f.hp = 2; } else if (f.doom) H.act = null; } return h(s); }, 2);
    assert.equal(ev.filter((e) => e.type === 'down').length, 1); assert.ok(!f.doom);
  }
  // the lift's second cut goes all the way round: those beside and behind are cut by it
  const ring = [[0, 1.6], [1.6, .2], [-1.6, .2], [0, -1.6]].map(([x, z], i) => foe('post', z, x, 's' + i));
  const { ev } = play(fight(ring), hand([...'aaag'], false), 3);
  assert.ok(ring.every((f) => heavyHits(ev, f.id).at(-1)?.dmg === heavyHits(ev, 's0')[1].dmg), '一圈人都挨到第二刀'); assert.equal(heavyHits(ev, 's3').length, 1, '背后的只挨这一刀');
  // and the blow after it still reaches whoever is up in the air (it hurts twice as much then)
  KINDS.stout = { ...KINDS.soldier, hp: 4000 };
  for (const z of [1.3, 1.7, 2.1]) {
    const sc = fight([foe('stout', z)]); sc.cb.foes[0].cool = 99; const r = play(sc, hand([...'aaaga'], false), 4);
    const last = r.ev.filter((e) => e.type === 'hit' && e.to === 'd').at(-1); assert.ok(!last.heavy, `站${z}米：挑飞后接的一刀砍中了`); assert.equal(last.dmg, WEAPON.moves.a1.dmg * COMBAT.riposte);
  }
});

test('变招把人推开后，接着的一刀跟得上', () => {
  // sent off out of reach by a finisher, the first blow after it steps up to them (one out of nowhere does not)
  for (const finished of [true, false]) {
    const far = fight([foe('post')]), H = far.cb.hero; let gap = 0, spun = false;
    const got = play(far, (sc, t) => {
      if (H.act?.heavy) spun = true;
      if (!gap && !H.act && (finished ? spun : t > 2)) { gap = t; far.cb.foes[0].ch.teleport([H.ch.feet[0], 0, H.ch.feet[2] + 2.9]); }
      return gap ? { attack: t < gap + .05 } : { attack: t < .05, guard: finished && t > .25 && t < .3 };
    }, 3);
    assert.equal(got.ev.filter((e) => e.type === 'hit' && e.t > gap).length, finished ? 1 : 0, finished ? '第一刀跟上去' : '平时原地挥');
  }
});

test('硬扛：连着被左键打断三下，普通兵就顶着刀还手一次，左键拦不住；变招打断他，顶刀顶开他；隔开打或没开这套就没有', () => {
  const start = (opts) => { const sc = fight([foe('soldier')], opts), f = sc.cb.foes[0]; f.hp = f.hpMax = 999; sc.cb.hero.hp = sc.cb.hero.hpMax = 999; return { sc, f }; };
  const mash = start(); let stopped = 0, blows = 0, was = null, held = 0;
  const got = play(mash.sc, hand(['a']), 9, () => {
    const a = mash.f.act; if (a !== was) { if (a?.kind === 'hurt') stopped++; if (was?.kind === 'swing' && was.gritHit) blows++; was = a; }
    if (a?.kind === 'swing' && mash.f.grit > 0) { a.gritHit = true; held++; }
  });
  assert.ok(got.ev.some((e) => e.type === 'grit') && blows >= 2 && held, '还了手');
  assert.ok(got.ev.some((e) => e.type === 'hit' && e.to === mash.sc.cb.hero.id), '一直点左键会挨打');
  const first = got.ev.find((e) => e.type === 'grit').t; assert.equal(got.ev.filter((e) => e.type === 'hit' && e.to === 'd' && e.t <= first).length, TURN.grit.after);
  assert.ok(stopped >= TURN.grit.after * 2, '还完手又能打断');
  // three light blows and a turn: it never gets its blow in
  const good = start(); assert.ok(!play(good.sc, hand([...'aaag']), 9).ev.some((e) => e.type === 'hit' && e.to === good.sc.cb.hero.id));
  // while it holds, the turn stops it
  const stop = start(); let asked = false; play(stop.sc, (sc, t) => { if (stop.f.grit > 0 && stop.f.act?.kind === 'swing' && stop.f.act.t > .2) asked = true; return asked ? { guard: true } : hand2(sc, t); }, 4, () => {});
  function hand2(sc) { return sc.cb.hero.act && sc.cb.hero.act.t < .3 ? {} : { attack: sc.time0 = !sc.time0 }; }
  assert.ok(asked); assert.ok(!(stop.f.grit > 0), '变招打断了硬扛');
  const apart = start(); assert.ok(!play(apart.sc, (sc, t) => { apart.f.cool = 9; return { attack: t % 2 < .05 }; }, 9).ev.some((e) => e.type === 'grit'), '隔两秒砍一下不算连着');
  const camp = start({ turns: false }); assert.ok(!play(camp.sc, hand(['a']), 9).ev.some((e) => e.type === 'grit'));
});

test('架势：停手三秒才开始慢慢回，不会一下回满；没开这套的关卡照旧两秒回满', () => {
  for (const turns of [true, false]) {
    const sc = fight([foe('hulk')], { turns }), f = sc.cb.foes[0]; f.def = { ...f.def, attacks: null, speed: 0 };
    play(sc, hand([...'aa'], false), 1); const low = f.poise; assert.ok(low < f.poiseMax);
    play(sc, () => ({}), 1.3); assert.equal(f.poise, low);
    play(sc, () => ({}), 1.8);
    if (turns) assert.ok(f.poise > low && f.poise < f.poiseMax, String(f.poise)); else assert.equal(f.poise, f.poiseMax);
    f.poise = 0.01; f.poiseT = 0; play(sc, () => ({}), TURN.footing.wait + TURN.footing.over / 2);
    if (turns) assert.ok(Math.abs(f.poise / f.poiseMax - .5) < .05); play(sc, () => ({}), 3); assert.equal(f.poise, f.poiseMax);
  }
});

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** Rolls when a blow is `before` s off, then plays `then`. */
const rolls = (f, before, then) => { let done = 0; return (sc, t) => {
  const b = f.act; if (!done && b?.kind === 'swing' && b.spec.windup - b.t < before) { done = t; }
  return !done ? {} : t < done + .05 ? { roll: true, move: [1, .2] } : then(sc, t - done);
}; };

test('闪刀：刀快到时翻滚躲过，火满三格、对方定住一下，马上按右键就是满火变招；没有刀来时翻滚什么也没有', () => {
  const sc = fight([foe('soldier')]), f = sc.cb.foes[0]; f.hp = f.hpMax = 99;
  let stood = 0;
  const got = play(sc, rolls(f, .16, (s, t) => ({ guard: t > .3 && t < .36, camYaw: 0, view: 'shoulder' })), 3, () => { if (f.freeze > .2) stood++; });
  const slip = got.ev.find((e) => e.type === 'slip'); assert.ok(slip, '躲过了'); assert.ok(stood > 3);
  const turn = got.ev.find((e) => e.type === 'turn'); assert.equal(turn?.embers, TURN.most); assert.ok(turn.t - slip.t < .6);
  assert.ok(got.ev.some((e) => e.type === 'hit' && e.by === 'hero' && e.heavy), '不推方向也打得到刚才砍他的人');
  const idle = fight([foe('post')]); const none = play(idle, (s, t) => ({ roll: t < .05, guard: t > .5 && t < .55 }), 1.5);
  assert.ok(!none.ev.some((e) => ['slip', 'turn'].includes(e.type))); assert.equal(idle.cb.hero.embers, 0);
  const off = fight([foe('soldier')], { turns: false }), g = off.cb.foes[0];
  assert.ok(!play(off, rolls(g, .16, () => ({})), 2).ev.some((e) => e.type === 'slip'), '没开这套的关卡没有');
});

test('顶开一刀火就满；火越旺，变招扫得越远越宽', () => {
  const sc = fight([foe('soldier', 2.6)]), f = sc.cb.foes[0], H = sc.cb.hero; f.hp = f.hpMax = 99; let on = -1, tapped = false, after = 0;
  const got = play(sc, (s, t) => {
    const b = f.act; if (t < .5) f.cool = .1;
    if (b?.kind === 'swing' && !tapped && b.t > b.spec.windup - .3) { tapped = true; return { attack: true }; }
    if (tapped && on < 0 && b?.kind === 'swing' && b.t > b.spec.windup - .1) on = t;
    return { guard: on >= 0 && t < on + .05 };
  }, 2.4, () => { if (sc.cb.events.some((e) => e.type === 'parry' && e.clash)) after = H.embers; });
  assert.ok(got.ev.some((e) => e.type === 'parry' && e.clash)); assert.equal(after, TURN.most);
  const all = new Set(['sweep', 'lift', 'finish']);
  const cold = turnOf(WEAPON, 1, all, 0), hot = turnOf(WEAPON, 1, all, 3);
  assert.equal(cold.reach, WEAPON.moves.h1.reach); assert.ok(hot.reach > cold.reach * 1.25 && hot.arc > cold.arc + 60); assert.equal(turnOf(WEAPON, 2, all, 3).arc, 360);
});

test('处决时不会挨打；挨了一下能翻滚脱身，不会被一直打住', () => {
  const sc = fight([foe('soldier', 1.6, 0, 'd'), foe('soldier', 1.2, 1.2, 'e')]), [d, e] = sc.cb.foes; for (const f of [d, e]) f.hp = f.hpMax = 99;
  d.act = { kind: 'stagger', t: 0, dur: 1.5 }; e.act = { kind: 'swing', spec: e.def.attacks[0], step: 0, t: .55, yaw: Math.atan2(-1.2, -1.2), target: sc.cb.hero, hit: new Set(), heavy: false };
  const got = play(sc, (s, t) => ({ attack: t < .05 }), .6);
  assert.ok(got.ids.includes('open')); assert.ok(!got.ev.some((x) => x.type === 'hit' && x.to === 'hero'));
  for (const turns of [true, false]) {
    const s2 = fight([foe('post', 6)], { turns }), H = s2.cb.hero; H.act = { kind: 'hurt', t: 0, dur: COMBAT.hurtTime, knock: [0, 0] };
    play(s2, (s, t) => ({ roll: t < .05 }), .2); assert.equal(H.act?.kind, turns ? 'roll' : 'hurt');
  }
});

test('打一群：背后的人等别人砍完才砍；要砍到主角的每一刀都报出来，快到时说现在', () => {
  const ring = (turns) => {
    const sc = fight([0, 1, 2, 3, 4, 5].map((i) => foe('soldier', Math.cos(i * Math.PI / 3) * 1.8, Math.sin(i * Math.PI / 3) * 1.8, 'r' + i)), { turns }), H = sc.cb.hero; H.hp = H.hpMax = 999;
    let both = 0, told = 0, now = 0, wrong = 0;
    play(sc, () => ({ camYaw: 0 }), 10, () => {
      const up = sc.cb.foes.filter((f) => f.act?.kind === 'swing' && f.act.t <= f.act.spec.windup), back = up.filter((f) => Math.abs(wrap(Math.atan2(f.ch.feet[0] - H.ch.feet[0], f.ch.feet[2] - H.ch.feet[2]))) > 2);
      if (back.length > 1) both++;
      const inc = sc.cb.incoming(); if (inc.length) told++; if (inc.some((b) => b.now)) now++;
      if (inc.some((b) => !up.find((f) => f.id === b.id) && b.till > .02)) wrong++;
    });
    sc.cb.nav?.dispose?.(); return { both, told, now, wrong };
  };
  const on = ring(true), off = ring(false);
  assert.equal(on.both, 0, '背后同时只有一个'); assert.ok(on.told > 60 && on.now > 20 && on.now < on.told); assert.equal(on.wrong, 0);
  assert.ok(off.both > 0); assert.equal(off.told, 0);
});
