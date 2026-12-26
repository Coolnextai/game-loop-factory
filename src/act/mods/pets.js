// Partners live in the world's crew. A unit may follow, focus on a target or hold a
// reservation made by the placer. Attacks land through combat.strike on both sides.
// A piece marked pet is recruitable. A fielded enemy of the same type has the same
// element and moves but falls normally, so a wave can always finish.
import { reactions } from '../tactics-rules.js';
import { activeActor, activeFoe } from '../react.js';
import { PETS, DUTIES, cleanCrew, petLevel, petStats, skillWords, contactWords, rollTraits } from '../crew.js';
import { TASKS, orderOf, toFront, firstOf } from '../jobs.js';
import { PET_COMPONENTS, TRAIL } from '../pet-config.js';
import { dirWord } from '../spawns.js';
import { CATCH } from './catch.js';
import { BEHAVE } from '../behave.js';
import { createWays, WAYS } from '../ways.js';
import { TURN, turning } from '../chains.js';
import { lot } from '../trades.js';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const sameHeight = (a, b) => Math.abs(a.ch.feet[1] - b.ch.feet[1]) < 4;
const near = (a, b, r) => dist(a.ch.feet, b.ch.feet) < r && sameHeight(a, b);
const center = (f) => [f.ch.feet[0], f.ch.feet[1] + (f.ch.T.hover || 0) + f.ch.T.height * 0.55, f.ch.feet[2]];
const hide = (f) => { f.gone = true; if (f.ch.hasBody!==false) f.ch.collider.setEnabled(false); };
const moveTo = (f, at) => { f.ch.teleport(at); f.ch.collider.setEnabled(true); f.dormant = f.gone = false; };
const rested = (f) => activeActor(f) && !f.asleep && !(f.dazed > 0);

export function createPets({ level, world, hero, combat, react, tune = {} }) {
  if (!world || !combat) throw new Error('伙伴需要战斗和世界');
  const cfg = { ...PETS, ...level.pets, ...tune };
  const kinds = cfg.kinds; const nameOf = (t) => level.foeKinds[t].name;
  const quality=type=>cfg.capture?.tiers[kinds[type]?.tier];
  const crew = cleanCrew(world.state.crew, kinds); world.state.crew = crew;
  const wild = combat.foes.filter((f) => f.pet);
  // A camp to live in (pets.home): one goes with the hero, a few walk its rounds, some work, the rest are in their
  // nests. { at: [x, z], beds, most, patrol, patrolMost, guard (m round the fire they defend), rounds: [[x, z]], star }
  const home = cfg.home || null;
  if (home) {
    let taken = false;
    for (const r of crew.roster) {
      r.duty ||= r.stored || taken ? 'rest' : 'carry';
      if (r.duty === 'carry') { if (taken) r.duty = 'rest'; taken = true; }
      if (r.duty === 'rest' && !r.fallen) r.stored = true;
      // One caught before animals were born with anything gets what it would have had.
      if (!r.traits) r.traits = rollTraits(cfg, r.id, kinds[r.type].tier || 0);
    }
  }
  const dutyOf = (u) => home ? u.record.duty : 'carry';
  const doing = (duty) => home ? team().filter((u) => dutyOf(u) === duty) : [];
  const extra = (key) => line?.sum?.(key) || 0;
  const beds = () => home ? Math.min(home.most, home.beds + extra('beds')) : Infinity;
  const patrols = () => home ? Math.min(home.patrolMost, home.patrol + extra('patrol') + (combat.hero.patrols || 0)) : 0;
  const full = () => !!home && crew.roster.length >= beds();
  const atHome = (at, more = 6) => Math.hypot(at[0] - home.at[0], at[2] - home.at[1]) <= home.guard + more;
  // A post at the camp is a round too, a small one about that spot; it goes only where it can walk straight, never out by the gate.
  const POST = { r: 3, ways: 5, reach: 9, mend: 13, loot: 1.3, near: 15 };
  const heart = (u) => u.at ? u.at.at : [home.at[0], 0, home.at[1]];
  const inBeat = (u, at, more = 0) => u.at ? dist(u.at.at, at) <= POST.reach + more : atHome(at, more);
  function pace(u) {
    const c = u.at.at, phys = combat.phys;
    for (let i = 0; i < POST.ways; i++) {
      const a = ((u.beat ??= u.n) + i) * Math.PI * 2 / POST.ways * 2 + u.n, x = c[0] + Math.sin(a) * POST.r, z = c[2] + Math.cos(a) * POST.r;
      const y = level.groundAt(x, z), dy = y - c[1], l = Math.hypot(POST.r, dy);
      if (Math.abs(dy) > 1.3 || phys?.ray([c[0], c[1] + .6, c[2]], [(x - c[0]) / l, dy / l, (z - c[2]) / l], l + .5, u.f.ch.collider)) continue;
      u.beat += i; return [x, y, z];
    }
    return c;
  }
  const beat = (u) => { if (u.at) return u.way ||= pace(u); const [x, z] = home.rounds[(u.beat ??= u.n * 3) % home.rounds.length]; return [x, level.groundAt(x, z), z]; };
  const jobs = () => line?.industry?.jobs?.() || [];
  const jobOf = (u) => u.record?.job && jobs().find((j) => j.id === u.record.job);
  const mayWait = cfg.orders === 'field' || cfg.orders === 'menu';
  const search = cfg.tracking === 'habitat';
  const stunned = new Set();
  const bearings = new Map();
  function bearing(f) {
    const word = dirWord(hero.feet, f.home, bearings.get(f));
    bearings.set(f, word);
    return word;
  }
  // The book remembers a species. Revealing a position requires seeing this
  // individual here and now, even after a reload or on a second map.
  function observe(f) {
    const inSight = activeFoe(f) && near(combat.hero, f, cfg.sight) && combat.clearLine(combat.hero, f);
    // Shooting a body at weapon range must not discover its species.
    // Show the wounded target while contact lasts and the view is clear.
    const reach = combat.hero.wpn.aim?.lock || combat.hero.wpn.cast?.range;
    const fighting = combat.time < f.recoverAt;
    const distance = dist(hero.feet, f.ch.feet);
    const exposed = search && !inSight && cfg.assist && activeFoe(f) && !react.has(f, 'hidden') &&
      (distance <= reach || (fighting && distance <= cfg.assist.range)) && combat.clearLine(combat.hero, f);
    f.inBowSight = !!(exposed && distance <= reach && rested(f));
    f.obscured = search && !inSight && !(exposed && fighting);
    if (!f.obscured) bearings.delete(f);
    if (f.obscured && !f.inBowSight && combat.lock === f) combat.lock = null;
    return inSight;
  }
  const rivals = combat.foes.filter((f) => Object.hasOwn(kinds, f.type));
  const units = new Map(); const byActor = new Map(); const seen = new Set(crew.seen);
  const team = () => [...units.values()].filter((u) => u.record);
  const book = () => new Set(crew.roster.map((r) => r.type));
  const events = []; const pending = []; const flashes = new Map();
  const ways = createWays({ combat, ground: (x, z) => level.groundAt(x, z) });
  const directed=wild.some(f=>f.def.reaction);
  const supplies=directed ? level.spots.filter(p=>p.kind==='chest' && p.drops?.some(d=>d.gold)) : [];
  let things=null;
  let line = null; let waves = null; let page = null; let done = false; let tracking = null;
  const notice = (text) => pending.push({ type: 'command', text });
  const updateSeen = (type) => { if (!seen.has(type)) { seen.add(type); crew.seen.push(type); } };
  const here = (i) => {
    let angle=i*2.4,radius=1.1;
    // Do not put the returning companion in the coach driver's silhouette.
    const driver=level.spots.find(p=>p.ride?.returnFocus && dist(p.at,hero.feet)<3);
    if(driver) {
      const [x,z]=driver.ride.returnFocus;
      const a=Math.atan2(z-hero.feet[2],x-hero.feet[0]);
      const slot=team().findIndex(u=>u.n===i);
      // Right of the returning player's line of sight, clear of the kiosk.
      angle=a+1.32-(Math.max(0,slot)%3)*.49;
      radius=1.82+Math.floor(Math.max(0,slot)/3)*.72;
    }
    // The hero's Y is not the floor at a neighbour's XZ. Project each
    // candidate and test the actual body, including the uphill rim. Never
    // spawn inside a slope, fortification or on the far side of a wall.
    const ch=team().find(u=>u.n===i)?.f.ch;
    const [hx,hy,hz]=hero.feet, phys=combat.phys;
    for(const delta of [0,.72,-.72,1.42,-1.42,2.15,-2.15,Math.PI]) {
      const a=angle+delta,x=hx+Math.cos(a)*radius,z=hz+Math.sin(a)*radius;
      const hit=phys?.ray([x,hy+1.12,z],[0,-1,0],2.6,hero.collider);
      const floor=hit?.point[1] ?? level.groundAt?.(x,z) ?? hy;
      if(!Number.isFinite(floor) || Math.abs(floor-hy)>1.13 || hit?.normal[1]<.7 || hit?.tag==='fort')continue;
      const y=Math.max(hy,floor+(floor>hy+.02?.12:0));
      const p=[x,y,z];
      if(ch && phys){
        if(phys.bodyBlocked(p,ch.T.radius,ch.T.height,ch.collider))continue;
        const dy=y-hy,len=Math.hypot(radius,dy);
        if(phys.ray([hx,hy+.67,hz],[(x-hx)/len,dy/len,(z-hz)/len],len,hero.collider))continue;
      }
      return p;
    }
    // Companions use sensors. Sharing the player's verified foothold for
    // the first step is safe even in a cramped entryway or on a bridge.
    return [...hero.feet];
  };
  // How high they can grow follows the nights held (crew.js petLevel).
  const nights = () => world.state.stats.cycle || 0;
  const level1 = (r) => petLevel(r, cfg, nights());
  const grownUp = (u) => level1(u.record).full;
  const stats = (u) => petStats(u.kind, u.record, cfg, { nights: nights(), ...(home ? { night: waves?.hour === 'night', duty: u.record.duty } : {}) });
  function refresh(u, full = false) {
    const { hp, speed } = stats(u);
    if (home) u.f.def.speed = speed;
    if (full) u.f.hp = hp;
    else if (u.f.hp > 0) u.f.hp = Math.min(hp, u.f.hp + Math.max(0, hp - u.f.hpMax));
    u.f.hpMax = hp;
  }
  function reserve(id, type) {
    if (units.has(id)) return units.get(id);
    const kind = kinds[type];
    const f = combat.addAlly({ id: `ally:${id}`, type, hp: kind.hp, speed: kind.speed });
    const u = { id, type, kind, f, n: units.size, record: null, at: null, leave: null, target: null,
      rest: 0, cool: 0, hits: 0, damage: 0, assists: 0, kills: 0, faced: new Set(), helping: new Set() };
    units.set(id, u); byActor.set(f, u); return u;
  }
  function enlist(record, at) {
    const u = reserve(record.id, record.type);
    u.record = record; u.f.dye = record.dye;
    refresh(u, true);
    if(!cfg.care?.rescue)delete record.fallen;
    if(!cfg.care){delete record.stored;delete record.life;delete record.recover;}
    if(cfg.care && Number.isFinite(record.life))u.f.hp=Math.min(record.life,u.f.hpMax);
    if(cfg.care && u.f.hp<=0)u.rest=Math.min(record.recover || cfg.rest,cfg.rest);
    if(cfg.care?.rescue && !record.stored && u.f.hp<=0){
      const ground=record.fallen || [...hero.feet];
      moveTo(u.f,ground);faint(u);
    }else if(cfg.care && (record.stored || u.rest))hide(u.f);
    else moveTo(u.f, at || (dutyOf(u)==='carry' ? here(u.n) : beat(u)));
    remember(u);
    updateSeen(u.type);
  }
  for (const r of crew.roster) enlist(r);
  for (const f of wild) {
    if (units.has(f.id)) { hide(f); continue; }
    f.obscured = search;
    reserve(f.id, f.type);
  }
  // Reserve every offer before the renderer is created. A shop individual
  // and a wild one of the same species do not share progress or discovery.
  const offers = new Map();
  for (const a of level.spots.flatMap(p => p.kind === 'person' ? p.adopt || [] : [])) {
    if (typeof a.id !== 'string' || !/^[\w-]+$/.test(a.id) || !Object.hasOwn(kinds, a.type) || offers.has(a.id) ||
        wild.some(f => f.id === a.id) || !Number.isSafeInteger(a.cost) || a.cost < 0)
      throw new Error('伙伴售卖数据有误 ' + a.id);
    offers.set(a.id, a);
    reserve(a.id, a.type);
  }
  function adopt(id) {
    const a = offers.get(id), u = units.get(id);
    if (!a || done) return '当前无法购买';
    if (full()) return '营地住满了';
    if (u.record) return '已经入队了';
    if (money() < a.cost) return '还差 ' + (a.cost - money()) + ' 金';
    if (!spend(u, a.cost)) return '金币不足';
    const record = { id, type: a.type, xp: 0, training: 0, learned: [], skill: u.kind.skills[0].id };
    crew.roster.push(record);
    enlist(record);
    notice(u.f.name + '入队 · 在宠物背包下令或培养');
    return '';
  }
  const food = cfg.food;
  if (food && (!world.bag.has(food.item) || !Number.isSafeInteger(food.n) || food.n < 1))
    throw new Error('培养材料要有物品和正整数数量');
  const dyes = (cfg.dyes || []).filter(d => d.name && /^#[0-9a-f]{6}$/i.test(d.color));
  function nurture(u, stat) {
    if (done || !u.record || !food) return false;
    if (cfg.growth && (u.record[stat] || 0) >= cfg.growth.feeds) { notice('已经喂到头了'); return false; }
    if (!world.bag.take(food.item, food.n)) { notice(world.bag.def(food.item).name + '不足'); return false; }
    u.record[stat] = (u.record[stat] || 0) + 1;
    refresh(u);remember(u);
    notice(cfg.growth ? (stat === 'fang' ? '招式伤害' : '生命上限') + ' +' + Math.round(cfg.growth.feed * 100) + '%' : stat === 'fang' ? '招式伤害 +1' : '生命上限 +8');
    return true;
  }
  function recolor(u) {
    const dye = dyes[dyes.findIndex(d => d.color === u.record.dye) + 1];
    if (dye) u.record.dye = dye.color;
    else delete u.record.dye;
    u.f.dye = u.record.dye;
    notice('毛色 · ' + (dye?.name || '原色'));
    return true;
  }
  function recruit(f,hits=0) {
    if(quality(f.type) && hits<quality(f.type).hits)return false;
    const u = units.get(f.id);
    if (done || !u || u.record || u.type !== f.type || !f.pet || f.obscured || !activeFoe(f) || !react.has(f, 'catchable')
        || !(f.asleep || f.dazed > 0) || !near(combat.hero, f, CATCH.reach)) return false;
    if (full()) return false;
    join(u, f);
    if (cfg.welcome === 'choose' && (!waves || waves.canExplore())) page = { id: f.id, joined: true };
    if (tracking === f.type) tracking = null;
    if (cfg.gift) { world.state.wallet.gold += cfg.gift; world.emit('earned', { gold: cfg.gift, by: 'catch' }); }
    return true;
  }
  function join(u, f, at = f.ch.feet) {
    const record = { id: f.id, type: f.type, xp: 0, training: 0, learned: [], skill: u.kind.skills[0].id,
      ...(home ? { duty: doing('carry').length ? 'rest' : 'carry', traits: rollTraits(cfg, f.id, u.kind.tier || 0), day: level.today || 0 } : cfg.traits ? { traits: rollTraits(cfg, f.id, u.kind.tier || 0) } : {}) };
    if (record.duty === 'rest') record.stored = true;
    crew.roster.push(record); enlist(record, at);
  }
  /** For trying things out (playtest.js): one of each wild kind about today joins, with no fight and no page. */
  function befriend() {
    let n = 0;
    for (const f of combat.foes) {
      const u = f.pet && units.get(f.id);
      if (done || full()) break;
      if (!u || u.record || !activeFoe(f) || crew.roster.some((r) => r.type === f.type)) continue;
      join(u, f, here(u.n)); n++;
      f.gone = true; f.ch.collider.setEnabled(false); // as a caught one leaves the wild (catch.js)
      if (combat.lock === f) combat.lock = null;
    }
    return n;
  }
  function welcome(id) {
    const u = units.get(id);
    if (!u?.record) return null;
    const { lv, skill } = stats(u);
    if (home && dutyOf(u) !== 'carry' && !page?.joined) return `${u.f.name}收服了 · 已送回营地`;
    return `${u.f.name}入队 · ${u.kind.element}系 ${lv} 级 · ${skill.name}` + (page?.joined ? '' : ' · 点伙伴下令');
  }
  const spend = (u, gold) => {
    if (world.state.wallet.gold < gold) { notice(`还差 ${gold - world.state.wallet.gold} 金`); return false; }
    if (gold) { world.state.wallet.gold -= gold; world.emit('spent', { on: u.id, gold, use: 'pets' }); }
    return true;
  };
  const topWords = (u) => { const l = level1(u.record); return l.top < cfg.growth.most ? `${l.top} 级到头了 · 再守住一夜能到 ${l.top + 1} 级` : `${l.top} 级，已经长成`; };
  function train(id) {
    const u = units.get(id);
    if (done || !u?.record) return false;
    if (cfg.growth && grownUp(u)) { notice(topWords(u)); return false; }
    if (!spend(u, cfg.cost)) return false;
    const before = stats(u).lv;
    u.record.training++; refresh(u);remember(u);
    const now = stats(u).lv, l = level1(u.record);
    notice(now > before ? `${u.f.name}升到了 ${now} 级` : `${u.f.name}练了一课 · 经验 ${l.into}/${l.step}`); return true;
  }
  function equip(id, move) {
    const u = units.get(id); if (done || !u?.record) return false;
    const s = u.kind.skills.find((sk) => sk.id === move);
    if (!s || u.record.skill === move) return false;
    if (s.taught && !u.record.learned.includes(move)) { notice(`${s.name}要请驯兽师来教`); return false; }
    if (s.cost && !u.record.learned.includes(move)) {
      if (!spend(u, s.cost)) return false;
      u.record.learned.push(move);
    }
    u.record.skill = move; notice(`${u.f.name}用上了${s.name}`); return true;
  }
  // The tamer (level.homes.tame): a trait washed for another, the old one still to be had back; a move only he teaches.
  // What comes goes by the animal and how often it was washed, so loading the game again brings the same.
  const tamer = () => level.homes?.tame || null;
  const washPrice = (r) => { const w = tamer().wash; return Math.min(w.most, w.gold + w.more * (r.washes || 0)); };
  function wash(id, i) {
    const u = units.get(id), r = u?.record, was = r?.traits?.[i];
    if (!tamer() || !was) return { why: '没有这个词条' };
    if (r.offer) return { why: '先挑好上一次的' };
    const gold = washPrice(r); if (world.state.wallet.gold < gold) return { why: `还差 ${gold - world.state.wallet.gold} 金` };
    world.state.wallet.gold -= gold; world.emit('spent', { gold, on: id, use: 'pet' });
    r.washes = (r.washes || 0) + 1;
    const left = Object.keys(cfg.traits).filter((k) => !r.traits.includes(k));
    // Each wash without a good one makes the next likelier to be good.
    const weigh = (k) => ({ good: 1 + .5 * (r.dull || 0), mixed: .8, bad: .45 })[cfg.traits[k].tone];
    let at = lot('wash', id, r.washes) * left.reduce((n, k) => n + weigh(k), 0);
    const now = left.find((k) => (at -= weigh(k)) < 0) || left.at(-1);
    r.dull = cfg.traits[now].tone === 'good' ? 0 : (r.dull || 0) + 1;
    r.offer = { i, now }; return { was, now };
  }
  function settle(id, take) {
    const u = units.get(id), r = u?.record, o = r?.offer; if (!o) return false;
    delete r.offer; if (take && cfg.traits[o.now] && !r.traits.includes(o.now)) { r.traits[o.i] = o.now; refresh(u); }
    return true;
  }
  function teach(id, move) {
    const u = units.get(id), s = u?.kind.skills.find((k) => k.id === move);
    if (!tamer() || !s?.taught) return '没有这一招';
    if (u.record.learned.includes(move)) return '已经会了';
    if (world.state.wallet.gold < s.cost) return `还差 ${s.cost - world.state.wallet.gold} 金`;
    world.state.wallet.gold -= s.cost; world.emit('spent', { gold: s.cost, on: id, use: 'pet' });
    u.record.learned.push(move); u.record.skill = move; return '';
  }
  /** What the tamer sees of them all: [{ id, name, element, model, lv, traits: [{ id, name, about, tone }], offer, price, moves }]. */
  const pupils = () => crew.roster.map((r) => { const u = units.get(r.id); if (!u) return null; const v = stats(u), word = (k) => ({ id: k, ...cfg.traits[k] });
    return { id: u.id, name: u.f.name, element: u.kind.element, model: u.f.id, lv: v.lv, traits: (r.traits || []).map(word), offer: r.offer ? { i: r.offer.i, was: word(r.traits[r.offer.i]), now: word(r.offer.now) } : null, price: washPrice(r),
      moves: u.kind.skills.map((s) => ({ id: s.id, name: s.name, way: s.way || null, words: skillWords(s, petStats(u.kind, { ...r, skill: s.id }, cfg, { nights: nights() }).dmg), cost: s.cost || 0, taught: !!s.taught, known: !s.cost || r.learned.includes(s.id), used: r.skill === s.id })) }; }).filter(Boolean);
  function free(u) {
    u.auto = u.prize = u.fixing = u.way = null; u.leave?.(); u.at = null; u.leave = null; u.target = null; u.waiting = false;
    combat.order([u.f.id], null); flashes.delete(u.f.id);
  }
  // HP belongs to the individual, never to its world body. Stowing
  // releases the post and every pending order but does not refresh a skill.
  function faint(u){
    const a=u.f;
    free(u);u.returnPost=null;u.helping.clear();u.rest=0;
    const [x,y,z]=a.ch.feet,floor=level.groundAt?.(x,z);
    const at=[x,Number.isFinite(floor) && Math.abs(y-floor)>1.3?floor:y,z];
    u.record.fallen=at;
    a.awaitRescue=true;a.hp=0;a.act={kind:'down',t:0,knock:null};
    a.ch.teleport(at);a.ch.collider.setEnabled(false);
  }
  function reachable(u){
    return u?.f.awaitRescue && combat.hero.hp>0 && !waves?.spectating &&
      near(combat.hero,u.f,2.45) && Math.abs(hero.feet[1]-u.f.ch.feet[1])<2 && combat.clearLine(combat.hero,u.f);
  }
  function rescue(u){
    if(!reachable(u))return;
    u.f.awaitRescue=false;u.f.act=null;u.f.freeze=0;
    hide(u.f);delete u.record.fallen;
    u.record.stored=true;u.rest=cfg.rest;
    remember(u);
    events.push({type:'rescued',id:u.id,text:u.f.name+'已收回 · 背包休养后才能放出'});
  }
  function remember(u){
    if(!cfg.care)return;
    u.record.life=u.f.hp;
    if(u.rest)u.record.recover=u.rest;else delete u.record.recover;
  }
  function store(id,inside){
    const u=units.get(id);
    if(home && u?.record && dutyOf(u)!=='carry')return false;
    if(!cfg.care || done || !u?.record || u.rest || u.f.hp<=0 ||
      !!u.record.stored===inside || combat.hero.hp<=0)return false;
    free(u);u.returnPost=null;u.helping.clear();
    if(inside){
      u.record.stored=true;
      hide(u.f);u.f.act=null;
    }else{
      delete u.record.stored;
      moveTo(u.f,here(u.n));
    }
    remember(u);
    notice(u.f.name+(inside?'已收回 · 休整时回复生命':'已放出 · 跟随'));
    return true;
  }
  /** Give one of the camp's a place: what it was doing is over, what that needs is checked. Returns whether it took it. */
  // Who would make room when a duty is full: on the rounds the weakest, at the benches the one whose job suits it least.
  const relief = (duty, u) => {
    const on = doing(duty).filter((o) => o !== u && !o.at && !o.f.awaitRescue);
    const fit = (o) => Number(jobOf(o)?.element === o.kind.element);
    return on.sort((a, b) => duty === 'work' ? fit(a) - fit(b) || stats(a).lv - stats(b).lv : power(a) - power(b))[0];
  };
  const power = (u) => { const v = stats(u); return v.dmg / v.every * v.hp; };
  function swapIn(u, duty) {
    const o = relief(duty, u), job = duty === 'work' ? jobOf(o) : null;
    if (!o || !assign(o, 'rest')) return false;
    pending.pop();
    return assign(u, duty, job);
  }
  /** Everyone at home put where they do most: the benches by element, the strongest on the rounds, the rest asleep. */
  function arrange() {
    const mark = pending.length, free = () => team().filter((u) => dutyOf(u) !== 'carry' && !u.at && !u.rest && !u.f.awaitRescue);
    const left = new Set(free()), want = new Map(), open = [...jobs()];
    const fill = (match) => { for (const j of [...open]) {
      const u = [...left].filter((o) => !match || o.kind.element === j.element).sort((a, b) => (stats(b).work || 1) - (stats(a).work || 1) || power(a) - power(b))[0];
      if (u) { want.set(u, ['work', j]); left.delete(u); open.splice(open.indexOf(j), 1); }
    } };
    fill(true);
    for (const u of [...left].sort((a, b) => power(b) - power(a)).slice(0, Math.max(0, patrols() - doing('patrol').filter((o) => !left.has(o) && !want.has(o)).length))) { want.set(u, ['patrol']); left.delete(u); }
    fill(false);
    const moved = free().filter((u) => { const [d, j] = want.get(u) || ['rest']; return dutyOf(u) !== d || j && u.record.job !== j.id; });
    for (const u of moved) if (dutyOf(u) !== 'rest') assign(u, 'rest');
    for (const u of moved) { const [d, j] = want.get(u) || ['rest']; if (d !== 'rest') assign(u, d, j); }
    pending.length = mark;
    notice(moved.length ? `安排好了 · 巡逻 ${doing('patrol').length} · 干活 ${doing('work').length} · 歇着 ${doing('rest').length}` : '已经是最合适的安排');
    return true;
  }
  function assign(u, duty, job = null) {
    if (!home || done || !u?.record || u.f.awaitRescue) return false;
    const old = dutyOf(u), name = u.f.name;
    if (duty === 'patrol' && old !== 'patrol' && doing('patrol').length >= patrols()) {
      notice(`巡逻满了 ${patrols()}/${patrols()} · 先换下一只，或盖兽栏`); return false;
    }
    if (duty === 'work') {
      job ??= jobs().filter((j) => !team().some((o) => o !== u && o.record.job === j.id))
        .sort((a, b) => Number(b.element === u.kind.element) - Number(a.element === u.kind.element))[0];
      if (!job) { notice(jobs().length ? '活都有人干了' : '先盖一座能干活的设施'); return false; }
    }
    // The one it takes over from goes where this one was, if there is room there.
    const other = duty === 'carry' && doing('carry').find((o) => o !== u);
    free(u); u.returnPost = null; u.helping.clear();
    delete u.record.job;
    u.record.duty = duty;
    if (duty === 'work') u.record.job = job.id;
    if (other) { u.record.duty = 'rest'; if (!(old === 'patrol' && assign(other, 'patrol'))) assign(other, 'rest'); u.record.duty = duty; }
    if (duty === 'rest') u.record.stored = true; else delete u.record.stored;
    refresh(u);
    if (u.rest || duty === 'rest') { hide(u.f); u.f.act = null; }
    else { Object.assign(u.f, { act: null, freeze: 0 }); moveTo(u.f, duty === 'carry' ? here(u.n) : duty === 'work' ? [...job.at] : beat(u)); }
    remember(u);
    notice(name + { carry: '跟着你了', patrol: `开始巡逻 · ${doing('patrol').length}/${patrols()}`, work: '去' + (job?.name || '') + '干活', rest: '回窝休息' }[duty]);
    return true;
  }
  // Two of a kind: the other one's strength goes into this one, with something it was born with.
  const twin = (u) => home && (u.record.star || 0) < 3 ? team().filter((o) => o !== u && o.type === u.type && dutyOf(o) === 'rest' && !o.f.awaitRescue)
    .sort((a, b) => stats(a).lv - stats(b).lv || (a.record.star || 0) - (b.record.star || 0))[0] : null;
  function part(u) {
    free(u); hide(u.f); u.f.act = null; u.f.awaitRescue = false; u.rest = 0;
    crew.roster.splice(crew.roster.indexOf(u.record), 1);
    u.record = null;
  }
  function merge(u) {
    const o = twin(u);
    if (!o || done) return false;
    const gift = (o.record.traits || []).filter((k) => !u.record.traits.includes(k) && cfg.traits[k]?.tone === 'good')[0];
    u.record.star = (u.record.star || 0) + 1;
    if (gift && u.record.traits.length < 3) u.record.traits.push(gift);
    part(o); refresh(u, true); remember(u);
    notice(`${u.f.name}升到 ${u.record.star} 星` + (gift && u.record.traits.includes(gift) ? ' · 学到「' + cfg.traits[gift].name + '」' : ''));
    return true;
  }
  function release(u) {
    if (done || !home || !u.record) return false;
    const name = u.f.name; part(u); notice(name + '放归野外了'); return true;
  }
  const wounded=()=>team().filter(u=>!u.rest && u.f.hp>0 && u.f.hp<u.f.hpMax);
  function nurse(u,ratio){
    const a=u.f,old=a.hp;
    a.hp=Math.min(a.hpMax,a.hp+Math.ceil(a.hpMax*ratio*stats(u).feed));
    remember(u);
    return Math.ceil(a.hp)-Math.ceil(old);
  }
  function feed(u){
    if(!food || done || !wounded().includes(u))return false;
    if(!world.bag.take(food.item,1)){notice(world.bag.def(food.item).name+'不足');return false;}
    notice(u.f.name+' · 回复 '+nurse(u,cfg.care.feed)+' 生命');
    return true;
  }
  function recall(id) {
    const u = units.get(id);
    if (done || !u?.record || !activeActor(u.f)) return false;
    free(u); if (dutyOf(u) === 'patrol') return true;
    u.regroup = combat.time + 1.5; moveTo(u.f, here(u.n)); return true;
  }
  // A position is an ordinary movement order, never a reserved building slot.
  function stay(u) {
    if (!mayWait || done || u.at || !activeActor(u.f) || dutyOf(u) !== 'carry') return;
    free(u); u.waiting = true;
    combat.order([u.f.id], u.f.ch.feet);
    notice(`${u.f.name}留在原地，点伙伴可召回`);
  }
  function nearby() {
    if (cfg.orders !== 'field' || page || done) return null;
    const down=team().filter(reachable).sort((a,b)=>dist(a.f.ch.feet,hero.feet)-dist(b.f.ch.feet,hero.feet))[0];
    if(down)return down;
    // The normal stopping point after following must still allow an order.
    return team().filter(({ f }) => activeActor(f) && dist(hero.feet, f.ch.feet) <= BEHAVE.followNear
      && sameHeight(combat.hero, f) && combat.clearLine(combat.hero, f))
      .sort((a, b) => dist(a.f.ch.feet, hero.feet) - dist(b.f.ch.feet, hero.feet))[0];
  }
  function benefit(u) {
    if (!directed) return '';
    const {skill}=stats(u);
    const target=wild.find(f=>!units.get(f.id)?.record && element(f)===skill.beats && !f.gone);
    const next=target?kinds[target.type].home:combat.foes.find(f=>!f.pet && f.def.assault && f.def.element===skill.beats)?.name;
    return next ? ' · 克制'+next+' · '+skill.beats+'系' : '';
  }
  const deployable = u => home ? u.record && !u.at && !u.rest && u.f.hp > 0 && !u.f.awaitRescue && dutyOf(u) !== 'work' && (dutyOf(u) === 'patrol' || doing('patrol').length < patrols())
    : u.record && activeActor(u.f) && !u.at;
  // Checking for empty posts happens every frame. Build menu labels only
  // when a post is actually selected.
  function canDeploy() {
    if (!done) for (const u of units.values()) if (deployable(u)) return true;
    return false;
  }
  function deploymentFoot() {
    let r = Infinity;
    if (!done) for (const u of units.values()) if (deployable(u)) r = Math.min(r, u.f.ch.T.radius);
    return r;
  }
  function companionName(u, companions) {
    const shared = cfg.fieldNotes && companions.some(o => o.type === u.type && offers.has(o.id) !== offers.has(u.id));
    return u.f.name + (shared ? (offers.has(u.id) ? ' · 领养' : ' · 野生') : '');
  }
  function deployables() {
    if (done) return [];
    const companions = team();
    return [...units.values()].filter(deployable).map((u) => ({
      id: u.id, name: companionName(u, companions), model:u.f.id, foot: u.f.ch.T.radius, collider:u.f.ch.collider,
      get range(){return stats(u).skill.r;},
      get about(){return `${stats(u).lv} 级 · ${u.kind.element} · ${stats(u).skill.name} · 召回可腾出位置`;},
      station(t, leave) {
        if (home) { u.record.duty = 'patrol'; delete u.record.stored; refresh(u); }
        u.auto = null; u.waiting = false; u.target = null; u.at = t; u.leave = leave; u.way = null;
        moveTo(u.f, t.at); combat.order([u.f.id], t.at); flashes.delete(u.f.id);
      },
      recall: () => recall(u.id),
    }));
  }
  const detected = (f) => line ? line.seen(f) : !react.has(f, 'hidden') || near(combat.hero, f, cfg.sight);
  const visible = (f) => !f.obscured && detected(f);
  const canPursue = (f) => activeFoe(f) && !(f.pet && (f.dazed > 0 || f.asleep)) && detected(f);
  const attackable = (f) => canPursue(f) && !f.obscured;
  function focus(id, target) {
    const u = units.get(id); const f = combat.foes.find((x) => x.id === target);
    if (done || !u?.record || !activeActor(u.f) || !attackable(f)) return false;
    if (u.at && (!near(u.f, f, stats(u).skill.r) || !combat.clearLine(u.f, f))) { notice('目标太远，先召回再追'); return false; }
    u.auto = null; u.waiting = false; u.target = f; notice(`${u.f.name}锁定了${f.name}`); return true;
  }
  const element = (f) => kinds[f.type]?.element || f.def.element;
  const ready = (a, t, s) => near(a, t, s.r) &&
    (!s.melee || Math.abs(a.ch.feet[1]-t.ch.feet[1]) < 1.4) && combat.clearLine(a, t);
  function aim(a, possible, s) {
    let best = null; let score = Infinity;
    for (const f of possible) {
      if (!ready(a, f, s)) continue;
      // Prefer an advantageous match within range. An explicit target always takes priority.
      const d = dist(a.ch.feet, f.ch.feet) - (s.beats && s.beats === element(f) ? s.r : 0);
      if (d < score) { score = d; best = f; }
    }
    return best;
  }
  function gain(u) {
    if (cfg.growth && grownUp(u)) return;
    const before = stats(u).lv;
    u.record.xp += Math.max(1, Math.round(stats(u).xp));
    if (stats(u).lv !== before) {
      refresh(u);
      events.push({ type: 'partner-up', id: u.id, text: `${u.f.name}战斗升到 ${stats(u).lv} 级` });
    }
  }
  function skillPower(f, skill, dmg, companion) {
    const strong = !!skill.beats && skill.beats === element(f);
    const power = dmg * (strong ? cfg.advantage : 1) * (companion && combat.hero.petMul || 1);
    // A companion hits a ward first. Plate applies again on the next cast.
    const raw = skill.melee || (companion && f.arrowWard) ? power : line ? line.shotDmg({ ...skill, dmg: power }, f)
      : skill.pierce ? power : Math.max(0, power - (f.def.plate || 0));
    return { strong, raw };
  }
  function cast(a, target, possible, skill, dmg, owner = null) {
    const hits = skill.splash ? [target, ...possible.filter((f) => f !== target && near(f, target, skill.splash) && combat.clearLine(a, f))] : [target];
    a.ch.yaw = Math.atan2(target.ch.feet[0] - a.ch.feet[0], target.ch.feet[2] - a.ch.feet[2]);
    a.barkT = 0;
    if (skill.way) {
      // Whom it may still hit is looked at as it goes: the move takes its time.
      const side = owner ? () => combat.foes.filter((f) => f === target || attackable(f) && (possible.includes(f) || !f.pet)) : () => possible.filter(activeActor);
      ways.start(a, target, side, skill, (f, o) => applyHit(a, f, target, skill, dmg, owner, o));
      events.push({ type: 'way', by: a.id, way: skill.way, at: [...a.ch.feet] });
      return;
    }
    const flash={ id: `cast:${a.id}`, type:'cast', at:center(a), to:center(target), t:.26,
      color:skill.color || '#7ceaff', radius:skill.splash || .6, ally:!!owner };
    flashes.set(a.id,flash);
    for (const f of hits) applyHit(a, f, target, skill, dmg, owner, { flash, count: hits.length });
  }
  /** What one hit of a move does. o: { share? (of the move's damage, plate taken off first), flash?, count?, knock?, poise?, from? } */
  function applyHit(a, f, target, skill, dmg, owner, o = {}) {
    {
      const { strong, raw } = skillPower(f, skill, dmg, owner);
      const old = f.hp;
      const res = raw > 0 ? combat.strike(f.id, { dmg: raw * (o.share ?? 1), poise: o.poise ?? skill.poise ?? 1, ...(o.knock ? { knock: o.knock } : {}) }, o.from || a.ch.feet, a.id) : 'armor';
      const actual = Math.max(0, old - f.hp);
      if (actual && telling?.a === a && combat.time < telling.till && !telling.on.has(f)) { telling.on.add(f); dashes.push({ way: 'clap', a, n: ++dashed, t: 0, ended: 0, yaw: a.ch.yaw, color: skill.color || '#7ceaff', at: center(f) }); }
      if (skill.slow && activeActor(f) && res !== 'block') {
        f.slowT = Math.max(f.slowT || 0, skill.slow.secs);
        f.slowBy = Math.min(f.slowBy ?? 1, skill.slow.by);
      }
      events.push({ type: 'skill', by: a.id, to: f.id, skill: skill.id, strong, dmg: actual, res,
        ...(f===target && o.flash ? {cast:o.flash} : {}),
        ...(actual && skill.contact ? {contact:skill.contact,at:[...f.ch.feet]} : {}) });
      if (!owner || !actual) return res;
      if (directed && !owner.faced.has(f.id)) {
        const effect=[strong?'克制 ×'+cfg.advantage:'',skill.slow?'减速':'',skill.pierce&&f.def.plate?'穿甲':'',o.count>1?'波及 '+o.count+' 只':''].filter(Boolean).join(' · ');
        if(effect && target===f) events.push({type:'assist-effect',by:a.id,to:f.id,text:a.name+' · '+effect});
      }
      owner.hits++; owner.damage += actual;
      if (!owner.faced.has(f.id)) { owner.faced.add(f.id); gain(owner); }
      if (f.hp <= 0) owner.kills++; else owner.helping.add(f);
      return res;
    }
  }
  // 合击 (chains.js TURN.join): the hero's turn at its hottest brings in the one at the hero's side. It dashes to the far
  // side of whoever is struck, so the two have him between them, and does the move it has from there.
  const JOIN = TURN.join; let joint = null, joinT = 0, dashes = [], dashed = 0, telling = null;
  const partner = () => team().filter((u) => dutyOf(u) === 'carry' && !u.at && !u.waiting && !u.record.stored && rested(u.f) && near(u.f, combat.hero, JOIN.near))
    .sort((a, b) => dist(a.f.ch.feet, hero.feet) - dist(b.f.ch.feet, hero.feet))[0];
  /** null: no such thing here, or nobody to come; else how near it is to being ready, 0..1. */
  const joinReady = () => (level.joins && turning(level, combat.hero.wpn) && partner() ? 1 - joinT / JOIN.cool : null);
  /** Where it lands: past the foe as the hero sees him, or as near to that as there is room for. */
  function beyond(a, f) {
    const c = f.ch.feet, yaw = Math.atan2(c[0] - hero.feet[0], c[2] - hero.feet[2]), phys = combat.phys;
    for (const by of [0, .8, -.8, 1.6, -1.6]) {
      const x = c[0] + Math.sin(yaw + by) * JOIN.stand, z = c[2] + Math.cos(yaw + by) * JOIN.stand, y = phys ? phys.ray([x, c[1] + 1.1, z], [0, -1, 0], 2.2, f.ch.collider, phys.notBody)?.point[1] : c[1];
      if (y == null || Math.abs(y - c[1]) > 1) continue;
      if (phys?.ray([c[0], c[1] + .7, c[2]], [Math.sin(yaw + by), 0, Math.cos(yaw + by)], JOIN.stand + a.ch.T.radius, f.ch.collider, phys.notBody)) continue;
      return [x, y, z];
    }
    return null;
  }
  function together(targets) {
    const e = combat.events.find((e) => e.type === 'turn' && e.by === combat.hero.id && e.embers === TURN.most);
    if (!e || !level.joins || joinT > 0 || joint) return;
    const u = partner(), own = combat.hero.act?.target; if (!u) return;
    const f = targets.includes(own) ? own : targets.filter((t) => !t.pet && near(t, combat.hero, 5)).sort((a, b) => dist(a.ch.feet, hero.feet) - dist(b.ch.feet, hero.feet))[0];
    if (!f) return;
    const a = u.f, to = beyond(a, f) || f.ch.feet, d = dist(a.ch.feet, to), v = Math.max(JOIN.v, d / JOIN.secs), yaw = Math.atan2(to[0] - a.ch.feet[0], to[2] - a.ch.feet[2]);
    a.freeze = 0; a.ch.yaw = yaw; combat.order([a.id], null);
    joint = { u, f, blow: combat.hero.act, act: combat.rush(a, { yaw, v, secs: d / v, through: true }) };
    dashes.push(joint.dash = { a, n: ++dashed, t: 0, ended: null, yaw, color: stats(u).skill.color || '#7ceaff' });
  }
  function stepJoint(targets) {
    const { u, f, act, dash, blow } = joint, a = u.f;
    if (a.act === act) return;
    // It is the second blow of the two: the hero's lands first, and it goes for one still standing after that.
    if (combat.hero.act === blow && blow.t < blow.spec.windup + .05) { a.ch.yaw = Math.atan2(f.ch.feet[0] - a.ch.feet[0], f.ch.feet[2] - a.ch.feet[2]); joint.act = combat.rush(a, { yaw: a.ch.yaw, v: 0, secs: .03 }); return; }
    joint = null; dash.ended = dash.t; dash.at = [...a.ch.feet];
    const { skill, dmg, every } = stats(u), way = WAYS[skill.way];
    const possible = targets.filter((t) => !t.pet || t === f), t = possible.includes(f) && ready(a, f, skill) ? f : aim(a, possible, skill);
    if (!t) return; // nobody left there: it is kept for the next
    telling = { a, till: combat.time + 1.6, on: new Set() }; // whom it hits now, it shows on
    joinT = JOIN.cool; u.cool = Math.max(1, every);
    if (cfg.assist && (!u.target || u.auto)) { u.target = t; u.auto = { until: combat.time + cfg.assist.secs, commit: combat.time + 1.7 }; } // and stays on him, unless it was told of another
    cast(a, t, possible, way ? { ...skill, wayOf: { ...skill.wayOf, poise: (skill.wayOf?.poise ?? way.poise) * JOIN.poise } } : { ...skill, poise: 3 * JOIN.poise }, dmg * (way?.joined ?? JOIN.by), u); // one that cuts the same man again and again has its own
    events.push({ type: 'join', by: a.id, to: t.id, at: [...t.ch.feet], h: t.ch.T.height });
  }
  // Only a released shot or a real hit can dispatch the travelling party.
  // Melee commands, holding ground and occupying a post take precedence.
  function assist(group,targets) {
    if (!cfg.assist) return;
    // A directed interception overrides automatic pursuit, never a stay,
    // a post, a recall or a direct order to an individual companion.
    const mark=line?.intercept;
    if(mark && combat.hero.hp>0 && targets.includes(mark) && dist(hero.feet,mark.ch.feet)<=cfg.assist.range){
      for(const u of group){
        if(u.at || u.waiting || !rested(u.f) || (u.target && !u.auto) || combat.time<u.regroup)continue;
        if(u.target!==mark)events.push({type:'pursue',by:u.f.id,to:mark.id});
        u.target=mark;
        if(!u.auto?.intercept)u.auto={intercept:true};
        u.auto.until=combat.time+cfg.assist.secs;
      }
      return;
    }
    for (const e of combat.events) {
      // An arrow flies where it is pointed: whom it was for is known only when it lands, on a shield too.
      const lands = e.type === 'hit' || e.type === 'arrowHit';
      if (e.by !== combat.hero.id || (e.type !== 'shoot' && !lands) || !e.to) continue;
      const f = targets.find(t => t.id === e.to) ??
        wild.find(t => t.id === e.to && (t.inBowSight || lands) && canPursue(t));
      if (!f || dist(hero.feet,f.ch.feet) > cfg.assist.range) continue;
      for (const u of group) {
        if (u.at || u.waiting || !rested(u.f) || (u.target && !u.auto) || combat.time < u.regroup) continue;
        // A bolt still travelling to the old target must not undo a new order.
        if (lands && u.auto && u.target !== f && combat.time < u.auto.commit) continue;
        if (u.target !== f) events.push({type:'pursue',by:u.f.id,to:f.id});
        u.target = f;
        u.auto = {until:combat.time+cfg.assist.secs,commit:combat.time+1.7};
      }
    }
  }
  // A mobile companion keeps shooting while moving around the guard.
  // Alternate sides so a group does not queue behind the first runner.
  function approach(u, skill) {
    const a = u.f, f = u.target;
    if (!ready(a, f, skill)) return f.ch.feet;
    if (!cfg.assist) return a.ch.feet;
    let yaw, r;
    if (combat.shieldFaces(f, a.ch.feet)) {
      yaw = f.ch.yaw + (u.n % 2 ? -2 : 2);
      r = Math.min(skill.r * .8, 3.5);
    } else {
      // Stay off the line between the shooter's eye and the quarry.
      const d = dist(hero.feet, f.ch.feet);
      if (!u.auto || u.auto.intercept || d <= cfg.sight || skill.r < 5) return a.ch.feet;
      const dx = hero.feet[0] - f.ch.feet[0], dz = hero.feet[2] - f.ch.feet[2];
      const side = (a.ch.feet[0] - f.ch.feet[0])*dz - (a.ch.feet[2] - f.ch.feet[2])*dx;
      if (Math.abs(side) >= 1.8*d) return a.ch.feet;
      yaw = Math.atan2(dx,dz) + (side < 0 ? -1 : 1) * .45;
      r = skill.r * .84;
    }
    const x = f.ch.feet[0] + r * Math.sin(yaw), z = f.ch.feet[2] + r * Math.cos(yaw);
    return [x, level.groundAt(x,z), z];
  }
  function stepUnit(u, dt, targets) {
    const spell = dt * (waves?.pace ?? 1); // the camp's time, for wounds
    const a = u.f;
    const duty=dutyOf(u);
    if(duty==='work' && a.hp>0 && !u.record.stored && !u.rest)return stepWork(u,dt);
    if(duty==='carry' && waves?.spectating && !u.record.stored && !u.at && !u.waiting && a.hp>0){
      if(!a.gone)hide(a);
      return;
    }
    if(cfg.care?.rescue && !u.record.stored && a.hp<=0){
      if(!a.awaitRescue){
        faint(u);
        events.push({type:'fallen',id:u.id,at:[...a.ch.feet],text:a.name+'倒地 · 走近收回'});
      }
      return;
    }
    if(cfg.care && u.record.stored){
      if(u.rest>0){
        u.rest=Math.max(0,u.rest-spell);
        if(!u.rest){
          a.hp=Math.ceil(a.hpMax*(u.slept?1:cfg.care.revive));a.poise=a.poiseMax;u.slept=false;
          if(duty==='patrol' || duty==='work'){
            // Saved and slept off: back to what it was doing for the camp.
            delete u.record.stored;Object.assign(a,{act:null,freeze:0});moveTo(a,beat(u));
            events.push({type:'recuperated',id:u.id,text:a.name+(duty==='work'?'好了，回去干活':'好了，接着巡逻')});
            return;
          }
          events.push({type:'recuperated',id:u.id,text:a.name+'已醒 · 可从背包放出'});
        }
        return;
      }
      u.cool=Math.max(0,u.cool-dt);
      if(!waves || waves.canExplore() || waves.intermission || waves.away){
        a.hp=Math.min(a.hpMax,a.hp+a.hpMax*cfg.care.restRate*spell);
        if(Math.ceil(a.hp)===a.hpMax)a.hp=a.hpMax;
      }
      return;
    }
    if (a.hp <= 0) {
      if (!u.rest) {
        u.returnPost=cfg.assist && u.at ? u.at.spot || [...u.at.at] : null;
        free(u); hide(a); u.rest = cfg.rest;
        const after=u.returnPost?'尝试回原哨位':'归队';
        events.push({ type: 'rest', id: u.id, text: a.name+'暂时退场，'+cfg.rest+' 秒后'+after });
      }
      u.rest = Math.max(0, u.rest - spell);
      if (!u.rest) {
        Object.assign(a, { act: null, freeze: 0, poise: a.poiseMax, slowT: 0, slowBy: 1 });
        refresh(u, true);
        if(cfg.care)a.hp=Math.ceil(a.hpMax*(u.slept?1:cfg.care.revive));u.slept=false;
        moveTo(a, here(u.n));
        // A knocked-out unit releases the slot immediately. Revalidate it
        // on recovery so a replacement or a new obstruction always wins.
        if(u.returnPost && !line?.station(u.id,u.returnPost,true))
          events.push({type:'regroup',id:u.id,text:a.name+'回到身边'});
        u.returnPost=null;
      }
      return;
    }
    if (!rested(a)) return;
    const { skill, dmg, every } = stats(u);
    const fixed = u.at && !home; // elsewhere a post is a spot to stand and shoot from
    if (duty === 'patrol') {
      // On its rounds: it goes for what comes near the fire (near its post, if it has one), picks up what fell once
      // the fight is over, sees to what is broken, and mends a little itself while nothing needs it.
      // In the order it was told (jobs.js): what comes earlier in the list is seen to first, and breaks off the rest.
      if (!u.target || u.auto?.base) {
        const tasks = tasksOf(u), early = (id) => tasks.indexOf(id) < tasks.indexOf('fight');
        const did = firstOf(tasks, (id) => id === 'heal' ? recuperate(u, dt, spell) : id === 'mend' ? repair(u, dt, spell)
          : id === 'haul' ? gather(u, dt, early('haul')) : !!u.target || !!engage(u, targets));
        if (did && did !== 'fight' && u.target) { u.target = u.auto = null; }
        if (did !== 'mend') u.fixing = null;
        if (did !== 'haul') u.prize = null;
        u.doing = did;
        if (!did) {
          const to = beat(u);
          u.beatT = (u.beatT || 0) + dt;
          if (dist(a.ch.feet, to) < 1.4 ? u.beatT > 4 : u.beatT > 14) { u.beat++; u.beatT = 0; u.way = null; }
          combat.order([a.id], beat(u));
          a.hp = Math.min(a.hpMax, a.hp + a.hpMax * (cfg.care?.restRate || 0) * 0.4 * spell);
        }
      }
    }
    const release = u.auto && (u.auto.base ? combat.time >= u.auto.until || !inBeat(u, u.target.ch.feet, u.at ? 4 : 6) : (u.auto.intercept && u.target!==line?.intercept) ||
      combat.hero.hp <= 0 || combat.time >= u.auto.until ||
      dist(hero.feet,u.target.ch.feet) > cfg.assist.range+3);
    if (u.target && (release || !targets.includes(u.target) || (fixed && !ready(a, u.target, skill)))) {
      if(u.auto)u.returnUntil=combat.time+7;
      u.auto = null; u.target = null; if (!fixed) combat.order([a.id], null);
    }
    if (duty === 'carry' && home) fetch(u, dt, targets);
    // If the selected ranged move cannot scratch plate (or takes less than a quarter of itself off it), close for a
    // single body strike. No ranged pierce, splash, slow or extra attack.
    const close = cfg.assist && u.target?.def.plate && !fixed && skillPower(u.target, skill, dmg, true).raw <= (skill.way ? dmg * .25 : 0);
    const move = close ? { id:'tackle', r:2.2, every:Math.max(1,every), melee:true, ...(skill.way ? { way:'pounce', color:skill.color } : {}) } : { ...skill, every };
    if (u.target && !fixed) combat.order([a.id], approach(u, move));
    // Let a long-range dispatch run home. Keep the original catch-up for
    // terrain failures and fast travel, without popping a nearby ally away.
    if (duty === 'carry' && !u.waiting && !u.at && !u.target && dist(a.ch.feet, hero.feet) > 24 &&
        !(u.returnUntil>combat.time)) moveTo(a, here(u.n));
    u.cool = Math.max(0, u.cool - dt);
    if (u.cool || a.freeze > 0 || a.act?.kind === 'stagger' || a.act?.kind === 'rush') return;
    const possible = targets.filter((f) => !f.pet || f === u.target || f.aware || f.hp < f.hpMax || near(a, f, f.def.notice || 0));
    const mark=line?.intercept;
    if (u.target && ready(a,u.target,move)) {
      u.cool = move.every; cast(a, u.target, possible, move, dmg, u);
    } else if (!u.target || u.auto) {
      const others = close ? possible.filter(f => f !== u.target) : possible;
      const t = mark && others.includes(mark) && ready(a,mark,skill) ? mark : aim(a, others, skill);
      if (t) { u.cool = every; cast(a, t, others, skill, dmg, u); }
    }
  }
  // What a foe left lying: walked to and brought in, one companion to a thing. A full bag, or one it cannot get to, is left for a while.
  function carryIn(u, dt, lying) {
    const a = u.f;
    if (u.prize && (u.prize.taken || !lying.includes(u.prize))) u.prize = null;
    if (u.prize && (u.prizeT += dt) > 12) { (u.leaves ??= new Map()).set(u.prize.id, combat.time + 30); u.prize = null; }
    if (!u.prize) {
      const others = team().filter((o) => o !== u && o.prize).map((o) => o.prize);
      u.prize = lying.filter((p) => !others.includes(p) && !(u.leaves?.get(p.id) > combat.time)).sort((p, q) => dist(p.at, a.ch.feet) - dist(q.at, a.ch.feet))[0] || null;
      u.prizeT = 0;
    }
    if (!u.prize) return false;
    if (dist(a.ch.feet, u.prize.at) > POST.loot) { combat.order([a.id], u.prize.at); return true; }
    if (!things.bring(u.prize, a.name)) (u.leaves ??= new Map()).set(u.prize.id, combat.time + 30);
    u.prize = null;
    return true;
  }
  const raided = () => combat.foes.some((f) => f.wave && activeFoe(f));
  const tasksOf = (u) => orderOf(u.record.tasks, TASKS);
  // The nearest that has come in where it keeps watch.
  function engage(u, targets) {
    const a = u.f, f = targets.filter((t) => !t.pet && inBeat(u, t.ch.feet)).sort((p, q) => dist(a.ch.feet, p.ch.feet) - dist(a.ch.feet, q.ch.feet))[0];
    if (f) { u.fixing = u.prize = null; u.target = f; u.auto = { base: true, until: combat.time + 9 }; }
    return f;
  }
  // Badly hurt: to the fire, and there until it is well enough. Breaks off a fight only when told to.
  function recuperate(u, dt, spell) {
    const a = u.f;
    if (a.hp >= a.hpMax * (u.mendsSelf ? .8 : .35)) { u.mendsSelf = false; return false; }
    u.mendsSelf = true;
    const [x, z] = home.at, side = u.n * 2.1, spot = [x + Math.sin(side) * 3.6, 0, z + Math.cos(side) * 3.6];
    combat.order([a.id], [spot[0], level.groundAt(spot[0], spot[2]) ?? a.ch.feet[1], spot[2]]);
    if (dist(a.ch.feet, spot) < 3) a.hp = Math.min(a.hpMax, a.hp + a.hpMax * (cfg.care?.restRate || .03) * spell);
    return true;
  }
  function gather(u, dt, anyway = false) {
    const lying = things?.spoils;
    return !!lying?.length && (anyway || !raided()) && carryIn(u, dt, lying.filter((p) => atHome(p.at, 10)));
  }
  // The one out with the hero does it too, whenever nothing is after them.
  function fetch(u, dt, targets) {
    const a = u.f, was = u.prize;
    const free = !u.target && !u.waiting && !u.at && combat.hero.hp > 0 && things?.spoils?.length &&
      !targets.some((f) => !f.pet && (f.aware || f.wave) && dist(f.ch.feet, hero.feet) < 16);
    if (free && carryIn(u, dt, things.spoils.filter((p) => dist(p.at, hero.feet) < POST.near && Math.abs(p.at[1] - hero.feet[1]) < 4))) return;
    u.prize = null;
    if (was && !u.target) combat.order([a.id], null);
  }
  // Something in the camp is damaged and nobody is on it: the one on its rounds goes there and sees to it.
  function repair(u, dt, spell) {
    const a = u.f;
    // One it cannot get to is left for a while, not stood in front of.
    if (u.fixing && (u.fixT += dt) > 12) { u.shy = { t: u.fixing.t, until: combat.time + 30 }; u.fixing = null; }
    const taken = doing('patrol').filter((o) => o !== u && o.fixing).map((o) => o.fixing.t);
    if (u.shy && combat.time < u.shy.until) taken.push(u.shy.t);
    // From a post it sees to what stands about it. The far side is for whoever is there or walks the whole round.
    const job = line?.mendable?.(a.ch.feet, taken, u.at ? { at: u.at.at, r: POST.mend } : null);
    if (!job) { u.fixing = null; return false; }
    if (u.fixing?.t !== job.t) { u.fixing = job; u.fixT = 0; }
    const d = dist(a.ch.feet, job.at);
    if (d > job.r + 1.5) { combat.order([a.id], job.at); return true; }
    u.fixT = 0;
    combat.order([a.id], [...a.ch.feet]);
    a.ch.yaw = Math.atan2(job.at[0] - a.ch.feet[0], job.at[2] - a.ch.feet[2]);
    if (line.mendBy(job.t, spell, a.id)) { events.push({ type: 'mended', id: job.t.id || 'guard', by: a.id, at: job.at, text: a.name + '修好了' + job.name }); u.fixing = null; }
    return true;
  }
  // At a bench by day, indoors by night.
  function stepWork(u, dt) {
    const spell = dt * (waves?.pace ?? 1);
    const a = u.f, job = jobOf(u);
    if (!job) { if (line) assign(u, 'rest'); return; }
    a.hp = Math.min(a.hpMax, a.hp + a.hpMax * (cfg.care?.restRate || 0) * 0.5 * spell);
    const out = waves?.hour !== 'night';
    if (out && a.gone) moveTo(a, [...job.at]);
    else if (!out && !a.gone) { free(u); hide(a); }
    if (out) combat.order([a.id], job.at);
  }
  function step(dt, intent) {
    events.length = 0;
    events.push(...pending.splice(0));
    if (done) return;
    if (intent?.talkPressed) {
      const u = nearby();
      if(u?.f.awaitRescue)rescue(u);else if (u) page = { id: u.id };
    }
    ways.step(dt); joinT = Math.max(0, joinT - dt);
    for (const d of dashes) d.t += dt; if (dashes.length) dashes = dashes.filter((d) => d.ended == null || d.t < d.ended + (d.way ? .42 : .3));
    for (const [id, fx] of flashes) { fx.t -= dt; if (fx.t <= 0) flashes.delete(id); }
    for (const f of wild) {
      if (units.get(f.id)?.record) { if (!f.gone) hide(f); continue; }
      const visibleNow = observe(f);
      if (visibleNow && !seen.has(f.type)) {
        updateSeen(f.type);
        if (search) events.push({ type: 'spotted-wild', id: f.id, text: `发现${f.name} · ${kinds[f.type].element}系` });
      }
      if (f.dazed > 0) {
        if (visibleNow) stunned.add(f.id);
      } else if(f.escapedBind){
        stunned.delete(f.id);delete f.escapedBind;
      } else if (stunned.delete(f.id)) {
        const life = f.def.wakeHpPct ? `，生命 ${Math.ceil(f.hp)}/${f.hpMax}` : '';
        events.push({ type: 'escaped', id: f.id, text: `${f.name}醒了${life}，打晕后再试` });
      }
    }
    const group = team();
    if (group.length) {
      const targets = combat.foes.filter(attackable);
      const allies = group.map((u) => u.f).filter(activeActor);
      for (const f of rivals) {
        if (!rested(f) || f.freeze > 0 || (f.pet && !f.aware && !f.def.notice && f.hp >= f.hpMax)) continue;
        f.moveCool = Math.max(0, (f.moveCool ?? 0.5) - dt * combat.foeTime);
        if (f.moveCool) continue;
        const s = kinds[f.type].skills[0];
        const t = aim(f, allies.filter(activeActor), s);
        if (t) { f.moveCool = s.every; cast(f, t, allies.filter(activeActor), s, s.dmg * (f.dmgMul ?? 1)); }
      }
      assist(home ? group.filter(u=>dutyOf(u)==='carry') : group,targets);
      together(targets);
      if(Array.isArray(cfg.formation)){
        let index=0;
        for(const u of group){
          const free=dutyOf(u)==='carry' && !u.at && !u.waiting && !u.target && activeActor(u.f);
          const slot=free && group.length>1 && cfg.formation[index++];
          u.f.followSlot=Array.isArray(slot) && slot.length===2 && slot.every(Number.isFinite) ? slot : null;
        }
      }
      for (const u of group) {
        for (const f of u.helping) if (f.hp <= 0 || f.gone) { u.helping.delete(f); if (f.downBy && f.downBy !== u.f.id) u.assists++; }
        // Only the dispatched unit keeps the quarry beyond discovery range.
        const current = targets.filter(attackable);
        if (u.auto && u.target?.obscured && canPursue(u.target)) current.push(u.target);
        if (joint?.u === u) { if (rested(u.f)) { stepJoint(current); remember(u); continue; } joint.dash.ended = joint.dash.t; joint = null; }
        stepUnit(u, dt, current);
        remember(u);
      }
    }
    if (!nightRoster && defended()) {
      nightRoster = roster();
      crew.results = nightRoster.map(({ id, hits, assists }) => ({ id, hits, assists }));
    }
    if (over()) { done = true; page = null; flashes.clear(); ways.clear(); joint = null; dashes = []; }
  }
  const status = (u) => home && !u.f.awaitRescue && dutyOf(u) !== 'carry' ? (u.rest ? '养伤 ' + Math.ceil(u.rest) + ' 秒' : u.prize ? '捡战利品' : u.mendsSelf && u.doing === 'heal' ? '在营火边养伤' : u.at && u.fixing ? '修' + u.fixing.name : u.at ? '驻守 · ' + u.at.name
    : { patrol: u.target ? '迎击' + u.target.name : u.fixing ? '修' + u.fixing.name : '巡逻', work: '干活 · ' + (jobOf(u)?.name || ''), rest: '在窝里' }[dutyOf(u)]) : u.f.awaitRescue?'倒地 · '+dirWord(hero.feet,u.f.ch.feet)+' '+Math.ceil(dist(hero.feet,u.f.ch.feet))+' 米':
    u.rest && cfg.care?.rescue?'休养 '+Math.ceil(u.rest)+' 秒':cfg.care && u.record.stored ? '已收回' : u.rest ? `休息 ${Math.ceil(u.rest)} 秒` : u.at ? `驻守 · ${u.at.name || '空地'}`
    : u.waiting ? '原地等候' : u.target ? `追击${u.target.name}` : '跟随';
  const money = () => world.state.wallet.gold;
  const knownDistance = (f) => dist(hero.feet, f.obscured ? f.home : f.ch.feet);
  const nearest = (choices) => choices.sort((a, b) => knownDistance(a) - knownDistance(b))[0];
  // Prefer the authored encounter order until the player picks a trail
  // or actually discovers a different quarry. Never lock the route.
  function quarry() {
    const have=book();
    const choices=wild.filter(f=>activeFoe(f)&&(tracking?tracking===f.type:!have.has(f.type)));
    return directed ? nearest(choices.filter(f=>!f.obscured))||choices[0] : nearest(choices);
  }
  function guide() {
    if (done || (waves && !waves.canExplore()) || (!tracking && (line || (!search && !crew.roster.length)))) return null;
    const f = quarry();
    if (!f) {
      if(directed && !line && readout().complete && dist(hero.feet,level.spawn)>9) {
        return {text:'可往'+dirWord(hero.feet,level.spawn)+'返回'+(level.views?.start?.name||'起点'),at:level.spawn,why:'return'};
      }
      return null;
    }
    const place = kinds[f.type].home;
    if (f.obscured) return { text: `往${bearing(f)}找 · ${place}`, why: 'habitat' };
    const verb = f.asleep || f.dazed > 0 ? cfg.capture?'靠近收服':'靠近捉住' : '打晕再捉';
    return { text: seen.has(f.type) ? `${f.name} · ${verb}` : `去${place}`, at: f.ch.feet, why: 'wild' };
  }
  function choices(state = page) {
    if (!state) return null;
    const options = [];
    const add = (name, text, press, role) => options.push({ name, text, press, ...(role ? { role } : {}) });
    const u = units.get(state.id);
    const back = () => { page = {}; };
    if (state.enemy) {
      const f = combat.foes.find((x) => x.id === state.enemy);
      if (!attackable(f)) return { title: '目标已离开', options, skip: '返回' };
      for (const a of team()) if (activeActor(a.f)) add(`让${a.f.name}打它`, `${status(a)} · ${stats(a).skill.name}`, () => focus(a.id, f.id));
      return { title: `指挥攻击 · ${f.name}${element(f) ? ' · ' + element(f) : ''}`, options, skip: '取消' };
    }
    if (u?.record) {
      const r = u.record; const v = stats(u), lv = level1(r);
      const skill = skillWords(v.skill, v.dmg, { current: true });
      const about = `${status(u)} · 生命 ${Math.ceil(u.f.hp)}/${u.f.hpMax} · ${lv.full ? topWords(u) : `经验 ${lv.into}/${lv.step}`}\n${v.skill.name} · ${skill}`;
      // The greeting settles a field order. Paid training and equipment
      // stay in the bag, where both the cost and the result remain visible.
      if(cfg.care?.rescue && (u.f.awaitRescue || u.rest)){
        if(reachable(u))add('收回救治','在背包里休养，不能立即参战',()=>rescue(u),'summon');
        return {title:u.f.name,about,options,skip:'返回'};
      }
      if (state.joined && home) {
        const mate = doing('carry').find((o) => o !== u);
        if (dutyOf(u) === 'carry') add('送回营地', '在窝里歇着，不跟你走', () => assign(u, 'rest'), 'summon');
        else add('换它随身', (mate ? mate.f.name + '回营地 · ' : '') + '随身只能带一只', () => assign(u, 'carry'), 'summon');
        return { title: '新伙伴 · ' + u.f.name, about: [quality(u.type)?.name, u.kind.element + '系', ...v.traits.map((t) => t.name)].filter(Boolean).join(' · '),
          options, skip: dutyOf(u) === 'carry' ? '跟随出战' : '送回营地', arrival: u.id };
      }
      if(state.joined && cfg.care){
        if(mayWait)add('留在原地','在这里等候，迎击附近敌人',()=>stay(u));
        add('收回背包','暂时休整，可随时放出',()=>store(u.id,true),'summon');
        return {title:'新伙伴 · '+u.f.name,about:[quality(u.type)?.name,u.kind.element+'系',v.skill.name].filter(Boolean).join(' · '),
          options,skip:'跟随出战',arrival:u.id};
      }
      if (state.joined) add('跟随出战', `跟在身边，用${v.skill.name}迎敌${benefit(u)}`, () => notice(`${u.f.name}跟随你`));
      if (activeActor(u.f)) {
        if (u.at || u.target || u.waiting) add('召回跟随', '回到身边，原来的位置可以再用', () => recall(u.id));
        if (line?.canDispatch && (!home || u.at || deployable(u))) add(u.at?'更换哨位':'派去驻守',u.at?'点新位置再换岗，取消时留在原处':(home?'俯视点空位 · 在那一片巡逻，修设施，打完捡战利品 · 射程 ':'俯视点空位 · 守住附近 ')+v.skill.r+' 米', () => ({deploy:u.id}), 'dispatch');
        if (mayWait && !u.at && !u.waiting && dutyOf(u) === 'carry') add('留在原地', '在这里等你，仍会对付射程内的敌人', () => stay(u));
        const targets = (dutyOf(u) !== 'carry' ? [] : combat.foes).filter(f => attackable(f) && (f === combat.lock || near(combat.hero, f, Math.max(cfg.sight, v.skill.r || 0) + 6))).sort((a, b) => Number(b === combat.lock) - Number(a === combat.lock)
          || dist(a.ch.feet, hero.feet) - dist(b.ch.feet, hero.feet));
        if (targets.length) {
          const f = targets[0];
          const match = v.skill.beats && element(f) === v.skill.beats;
          add(`攻击${f.name}`, [element(f) && element(f) + '系', match ? `克制 ×${cfg.advantage}` : '', f === combat.lock ? '已对准' : dirWord(hero.feet, f.ch.feet), `${Math.round(dist(f.ch.feet, hero.feet))} 米`].filter(Boolean).join(' · '), () => focus(u.id, f.id));
        }
      }
      if (home) {
        const camp = atHome(hero.feet), duty = dutyOf(u), mate = doing('carry').find((o) => o !== u);
        if (duty !== 'carry' && !u.rest) add('带上它', camp ? (mate ? '换下' + mate.f.name + ' · ' : '') + '随身只能带一只' : '回营地才能换人', () => camp ? assign(u, 'carry') : (notice('回营地才能换人'), false), 'summon');
        if (duty !== 'patrol' && !u.rest) { const full = doing('patrol').length >= patrols() && relief('patrol', u);
          add(`去巡逻　${doing('patrol').length}/${patrols()}`, full ? '换下' + full.f.name : '绕着营地走，来敌靠近就迎上去', () => full ? swapIn(u, 'patrol') : assign(u, 'patrol'), 'summon'); }
        if (duty !== 'work' && !u.rest && jobs().length) { const full = doing('work').length >= jobs().length && relief('work', u);
          add(`去干活　${doing('work').length}/${jobs().length}`, full ? '换下' + full.f.name : jobs().map((j) => j.name + (j.element === u.kind.element ? '（对口）' : '')).join(' · '), () => full ? swapIn(u, 'work') : assign(u, 'work'), 'summon'); }
        if (duty === 'rest' && line?.canDispatch && deployable(u)) add('派去驻守', '俯视点空位 · 在那一片巡逻，修设施，打完捡战利品 · 射程 ' + v.skill.r + ' 米', () => ({ deploy: u.id }), 'dispatch');
        if (duty !== 'rest') add('回窝休息', '歇着回血，夜里不参战', () => assign(u, 'rest'), 'summon');
      }
      if(cfg.care && !u.rest && u.f.hp>0){
        if(home && dutyOf(u)!=='carry');
        else if(r.stored)add('放出跟随','回到身边，保留当前生命',()=>store(u.id,false),'summon');
        else add('收回背包',u.at?'解除驻守，空出哨位':'休整时在背包里回血',()=>store(u.id,true),'summon');
        if(food && u.f.hp<u.f.hpMax)add('喂'+world.bag.def(food.item).name+'　剩 '+world.bag.count(food.item),
          '回复 '+Math.min(Math.ceil(u.f.hpMax*cfg.care.feed),u.f.hpMax-Math.ceil(u.f.hp))+' 生命 · 消耗 1 颗',()=>feed(u),'care');
      }
      const next = petStats(u.kind, { ...r, training: r.training + 1 }, cfg, { nights: nights() });
      if (cfg.growth) add(lv.full ? '培养　到头了' : `练一课　${cfg.cost} 金`, lv.full ? topWords(u) : `经验 +${cfg.growth.lesson} · 现在 ${lv.into}/${lv.step}` + (next.lv > v.lv ? ` · 升到 ${next.lv} 级` : ''), () => train(u.id), 'train');
      else add(`培养一级　${cfg.cost} 金`, `生命上限 ${v.hp} → ${next.hp} · 伤害 ${+v.dmg.toFixed(2)} → ${+next.dmg.toFixed(2)}${directed?' · 现有 '+money()+' 金':''}`, () => train(u.id), 'train');
      for (const s of u.kind.skills) if (s.id !== r.skill && (!s.taught || r.learned.includes(s.id))) {
        const cost = r.learned.includes(s.id) ? 0 : s.cost;
        const power = petStats(u.kind, { ...r, skill: s.id }, cfg, { nights: nights() }).dmg;
        add(`${cost ? '学会' : '换用'}${s.name}${cost ? '　' + cost + ' 金' : ''}`, skillWords(s, power), () => equip(u.id, s.id), 'skill');
      }
      if (food && !state.joined) {
        const cost = world.bag.def(food.item).name + ' ' + world.bag.count(food.item) + '/' + food.n;
        add('强体　' + cost, cfg.growth ? '生命上限 +' + Math.round(cfg.growth.feed * 100) + '% · ' + Math.min(r.vigor || 0, cfg.growth.feeds) + '/' + cfg.growth.feeds : '生命上限 +8 · 已培养 ' + (r.vigor || 0) + ' 次', () => nurture(u, 'vigor'), 'train');
        add('磨牙　' + cost, cfg.growth ? '招式伤害 +' + Math.round(cfg.growth.feed * 100) + '% · ' + Math.min(r.fang || 0, cfg.growth.feeds) + '/' + cfg.growth.feeds : '招式伤害 +1 · 已培养 ' + (r.fang || 0) + ' 次', () => nurture(u, 'fang'), 'train');
      }
      if (home) {
        const o = twin(u);
        if (o) { const w = stats(o);
          add(state.sure === 'merge' ? '再点一次 · 合并' : `合并升星　${(r.star || 0) + 1}/3`, `用掉窝里的${o.f.name} ${w.lv} 级${w.traits.length ? '（' + w.traits.map((t) => t.name).join('、') + '）' : ''} · 生命和伤害 +${Math.round(home.star * 100)}%`,
            () => state.sure === 'merge' ? merge(u) : { sure: 'merge' }, 'part'); }
        add(state.sure === 'release' ? '再点一次 · 放归' : '放归野外', `空出一个窝 · 现在 ${crew.roster.length}/${beds()}`, () => state.sure === 'release' ? release(u) : { sure: 'release' }, 'part');
      }
      // What it does first at home: a press puts that one at the head of the list.
      if (home && !state.joined) tasksOf(u).forEach((k, n) => add(TASKS[k], n ? '放到最前' : '最先做', () => { r.tasks = toFront(tasksOf(u), k); notice(u.f.name + '先' + TASKS[k]); return true; }, 'first'));
      if (dyes.length && !state.joined) add('换配色', '当前 · ' + (dyes.find(d => d.color === r.dye)?.name || '原色'), () => recolor(u), 'skill');
      if (!state.joined) add('返回图鉴', '查看伙伴和栖息地', back, 'back');
      return { title: `${state.joined ? '新伙伴 · ' : ''}${u.f.name} · ${u.kind.element}系 · ${v.lv} 级　${money()} 金`,
        about, options, skip: '继续游戏', ...(state.joined ? { arrival: u.id } : {}) };
    }
    if (waves?.waitingForCall?.()) add('开始守夜', '伙伴跟你下场，或在俯视时点空位派它驻守', () => waves.requestCall(), 'battle');
    for (const a of team()) {
      const v = stats(a);
      add(`${a.f.name} · ${a.kind.element} · ${v.lv} 级`, `${status(a)} · ${v.skill.name} · 培养或下令`, () => { page = { id: a.id }; });
    }
    const owned = book();
    for (const [type, d] of Object.entries(kinds)) if (!owned.has(type)) {
      const f = nearest(wild.filter((g) => g.type === type && activeFoe(g)));
      const track = f && level.terrains?.length && (!waves || waves.canExplore());
      const where = !f ? '在别的地区' : f.obscured ? `${bearing(f)} · 到附近观察`
        : `${dirWord(hero.feet, f.ch.feet)} ${Math.round(dist(hero.feet, f.ch.feet))} 米 · ${f.asleep || f.dazed > 0 ? cfg.capture?'靠近开始收服':'走近就能捉' : '打晕后靠近捉'}`;
      add(`${seen.has(type) ? '已见 · ' + nameOf(type) : '未见 · ' + d.element + '系'}`,
        `${d.home} · ${where}${track ? (tracking === type ? (line || !crew.roster.length ? ' · 取消指路' : ' · 改跟最近一只') : ' · 点此指路') : ''}`,
        () => { if (track) tracking = tracking === type ? null : type; else notice(`${d.home} · ${where}`); }, 'find');
      Object.assign(options.at(-1), { type, track: !!track, tracking: type === tracking });
    }
    return { title: `伙伴图鉴　${owned.size}/${Object.keys(kinds).length}　${money()} 金`, options, skip: '继续游戏' };
  }
  // One source of actions for the compact menu, the welcome and the illustrated
  // catalogue. Selecting a tab must never issue an order or spend currency.
  let gallery = false;
  function choice() {
    if (!gallery || !page || page.joined || page.enemy) return choices();
    const list = choices({});
    const companions=team();
    const party = companions.map(u => {
      const v = stats(u), lv = level1(u.record);
      // The book groups by species. In the bag, two identical portraits
      // still need to be distinguishable before the player changes a dye.
      const name=companionName(u, companions);
      return { id: u.id, type: u.type, dye: u.record.dye, model: u.f.id, name, element: u.kind.element, home: u.kind.home,
        ...(home ? { duty: dutyOf(u), star: u.record.star || 0, posted: !!u.at, hurt: !!(u.rest || u.f.awaitRescue || u.f.hp < u.f.hpMax * .6), pair: !!twin(u), dmg: +v.dmg.toFixed(1), traits: v.traits.map((t) => ({ name: t.name, about: t.about, tone: t.tone })) } : {}),
        quality:quality(u.type)?.name,stored:!!u.record.stored,fallen:!!u.f.awaitRescue,recover:u.rest,
        level: v.lv, status: status(u), hp: Math.ceil(u.f.hp), max: u.f.hpMax, xp: lv.into,
        step: lv.step, ...(lv.full ? { top: topWords(u) } : {}), skill: v.skill.name, description: skillWords({ ...v.skill, every: +v.every.toFixed(2) }, v.dmg, { current: true }) };
    });
    // Who is with you first, then who guards, who works, who sleeps.
    if (home) party.sort((a, b) => DUTIES.indexOf(a.duty) - DUTIES.indexOf(b.duty) || b.level - a.level);
    const owned = book().size;
    const wilds = list.options.filter(o => o.role === 'find');
    // One row per individual in the bag, one per species in the book.
    const entries = !page.book ? party : Object.entries(kinds).map(([type, d]) => {
      const caught = party.filter(x => x.type === type);
      const o = wilds.find(x => x.type === type);
      const known = seen.has(type);
      const note=known && cfg.fieldNotes?.[type];
      const tier=quality(type);
      return { type, element: d.element, home: d.home, known,quality:tier?.name,hits:tier?.hits,
        ...(typeof note==='string'?{note,skills:d.skills.map(s=>({
          name:s.name, effect:[s.slow?'减速':null,s.pierce?'穿甲':null,s.splash?'范围':null,
            s.beats?'克'+s.beats:null,contactWords[s.contact]].filter(Boolean).join(' · '),
          equipped:caught.some(p=>p.skill===s.name),
          learned:caught.some(p=>units.get(p.id)?.record?.learned?.includes(s.id))
        }))}:{}),
        model: caught[0]?.model || (known ? wild.find(f => f.type === type)?.id : null),
        name: known ? nameOf(type) : '未发现',
        status: caught.length ? '已收服 ×' + caught.length : o?.tracking ? '指路中' : known ? '已遇见' : '待探索',
        description: o?.text || d.skills.map(s => s.name).join(' · ') };
    });
    const index = Math.max(0, entries.findIndex(x => page.id ? x.id === page.id : page.type && page.type === x.type));
    const item = entries[index] || {};
    const selected = item.id ? choices({ id: item.id, sure: page.sure }) : list;
    const options = item.id ? selected.options.filter(o => o.role !== 'back') :
      wilds.filter(o => o.type === item.type && o.track).map(o => ({ ...o, name: o.tracking ? '取消指路' : '追踪栖息地' }));
    if (home && !page.book && party.length > 2) options.push({ name: '自动安排', text: '按属性分活，最能打的去巡逻', press: arrange, role: 'crew' });
    if (!entries.length) options.push({ name: '查看图鉴', role: 'book', press: () => { page = { book: true }; } });
    return { ...selected, options, collection: { entries, index, book: !!page.book, count: party.length, owned, total: Object.keys(kinds).length,
      ...(home ? { home: { beds: beds(), patrol: [doing('patrol').length, patrols()], work: [doing('work').length, jobs().length], carry: doing('carry').length } } : {}),
      gold: money(), canBuy: !!offers.size, timed:!!cfg.capture, feedback: page.feedback } };
  }
  function restoreOrders(party) {
    for(const r of party){
      const u=units.get(r.id);
      if(!u || !u.record)continue;
      if(r.hp>0)u.f.hp=Math.min(r.hp,u.f.hpMax);
      if(r.waiting){moveTo(u.f,[...r.at]);stay(u);}
    }
  }
  function roster() {
    return team().map((u) => {
      const v = stats(u);
      return { ...u.record, learned: [...u.record.learned], name: u.f.name, element: u.kind.element, hp: u.f.hp, hpMax: u.f.hpMax,
        lv: v.lv, dmg: v.dmg, every: v.skill.every, at: [...u.f.ch.feet], post: u.at?.spot || (u.at ? u.at.id : null),
        ...(u.waiting ? { waiting: true } : {}),
        target: u.target?.id || null, rest: u.rest, hits: u.hits, kills: u.kills, assists: u.assists, damage: u.damage };
    });
  }
  function readout() {
    const owned = book();
    return { seen: [...seen], caught: [...owned], roster: roster(), goal: cfg.goal || 1,
      complete: owned.size >= (cfg.goal || 1) && (cfg.collectOnly || crew.roster.some((r) => r.training > 0 || r.learned.length || r.xp >= cfg.xpStep)),
      ...(page?.id ? { detail: page.id } : {}), open: !!page };
  }
  // Seal the night's roster once. A late capture or a hunt must not rewrite the report.
  const defended = () => level.plays?.includes('td') && waves?.held;
  const over = () => !!(line?.lost || (defended() && !waves.aftermath));
  let nightRoster = null;
  return {
    travelWithHero() {
      for (const u of team()) if (dutyOf(u) === 'carry' && !u.waiting && !u.at && activeActor(u.f)) {
        u.auto = null; u.target = null;
        combat.order([u.f.id], null);
        moveTo(u.f, here(u.n));
      }
    },
    store, assign: (id, duty, job) => assign(units.get(id), duty, job), merge: (id) => merge(units.get(id)), release: (id) => release(units.get(id)),
    full: () => full() ? `营地住满了 ${crew.roster.length}/${beds()} · 先合并、放归或盖兽栏` : '',
    /** Who works at a bench of the camp and how fast (industry.js): { type, element, pace } or null. */
    worker(job) { const u = home && team().find((o) => dutyOf(o) === 'work' && o.record.job === job && !o.rest && o.f.hp > 0); return u ? { id: u.id, name: u.f.name, element: u.kind.element, pace: stats(u).work } : null; },
    wounded:()=>wounded().length,
    healParty(){for(const u of wounded())nurse(u,1);},
    /** The hero slept on it: everyone's wounds are gone and whoever was laid up is up. One still lying out there has to be fetched. */
    sleepOff(){
      let n=0;
      for(const u of team()){
        const a=u.f;
        if(a.awaitRescue)continue;
        if(u.rest){u.rest=1e-6;u.slept=true;n++;}
        else if(a.hp>0 && a.hp<a.hpMax){a.hp=a.hpMax;n++;}
        remember(u);
      }
      return n;
    },
    events, step, wash, settle, teach, pupils, words: () => Object.values(cfg.traits || {}), recruit, befriend: home ? befriend : null, adopt, welcome, canDeploy, deployables, deploymentFoot, train, equip, recall, focus, readout,restoreOrders, guide,
    actor(id) { const u = units.get(id); return u?.record ? u.f : null; },
    companions() { return team().map(u => [u.id, u.f]); },
    get arrival() { return page?.joined ? this.actor(page.id) : null; },
    // Only expose a nearby observed wild animal or a live teammate. A skin has no say over eligibility.
    presentation(f) {
      if (!activeActor(f) || done) return null;
      if (f.pet && wild.includes(f)) {
        if (!near(combat.hero, f, cfg.sight) || !visible(f) || !combat.clearLine(combat.hero, f)) return null;
        return f.asleep ? 'asleep' : f.dazed > 0 ? 'dazed' : f.aware ? 'alert' : 'awake';
      }
      const u = byActor.get(f);
      if (!u?.record || u.rest) return null;
      return u.at ? 'defend' : u.waiting ? 'wait' : u.target ? 'target' : 'follow';
    },
    get fallback(){return !cfg.care?.rescue || !nearby()?.f.awaitRescue;},
    reach() { const u = nearby(); return u?.f.awaitRescue ? 0 : u ? dist(hero.feet, u.f.ch.feet) : Infinity; },
    spot() { const u = nearby(); return u ? { at: u.f.ch.feet, name: u.f.name, actor: u.f.id, h: u.f.ch.T.height } : null; },
    act() { return nearby()?.f.awaitRescue?'收回救治':'下令'; },
    join(mods) {
      things=mods.find(m=>m.id==='things');
      line = mods.find((m) => m.id === 'line'); waves = mods.find((m) => m.id === 'waves');
      done = over();
      if (defended()) for (const result of crew.results || []) {
        const u = units.get(result.id);
        if (u) { u.hits = result.hits; u.assists = result.assists; }
      }
      if (defended()) nightRoster = roster();
    },
    shortcut: '伙伴', open() { if (!done) page = {}; },
    phaseHint(phase, mode) {
      if(waves?.clock)return '';
      if (mode !== 'body' || (phase !== 'prep' && phase !== 'hunt')) return '';
      const f = wild.find((f) => activeFoe(f) && !f.obscured && f.asleep && near(combat.hero, f, CATCH.reach));
      if(f && cfg.capture)return '靠近后收服，在亮区按下互动';
      if (f) return '睡着时能直接捉，醒着要先打晕';
      if (line && !waves?.held && crew.roster.length) return '点「俯视」选空位，让伙伴驻守';
      if (waves?.waitingForCall() && level.waves?.watch?.outings) return '点地图选短途 · 也可直接开战';
      if (waves?.waitingForCall() && level.waves?.watch?.chapters) return '点地图引路 · 探索、补给，准备好再开战';
      const ride=waves?.waitingForCall() && level.spots.find(p=>p.ride)?.ride;
      if (ride) return '驿站乘车 · '+ride.name+'往返'+(ride.cost?' '+ride.cost+' 金':'');
      if (directed && !crew.roster.length && wild.some(f=>!f.asleep)) return '在伙伴图鉴选目标 · 打晕后靠近收服';
      return '在伙伴图鉴找栖息地';
    },
    useGallery(on) { gallery = on; },
    browse(i) {
      if (!page || page.joined || page.enemy) return;
      if (i === 'book' || i === 'bag') { page = { book: i === 'book' }; return; }
      const entry = choice()?.collection?.entries[i];
      if (entry) page = entry.id ? { id: entry.id } : { book: true, type: entry.type };
    },
    choice,
    choose(i) {
      const current = choice(), pick = current?.options[i];
      if (!pick) return;
      const book = current.collection;
      if (book && ['train', 'skill','care','summon','part','crew','first'].includes(pick.role)) {
        const before = book.entries[book.index], mark = pending.length;
        const ok = pick.press();
        if (ok?.sure) { page = { id: before.id, sure: ok.sure }; return; }
        const message = pending[mark]?.text;
        if (!units.get(before.id)?.record) { page = {}; return; }
        remember(units.get(before.id));
        page = { id: before.id, feedback: { ok, message, before, serial: (page.feedback?.serial || 0) + 1 } };
      } else { page = null; const result=pick.press(); if(result?.deploy)return result; }
    },
    cancel() { page = null; },
    targets() {
      if (done || !crew.roster.length) return [];
      return combat.foes.filter(attackable).map((f) => ({ id: f.id, at: f.ch.feet, name: f.name, word: `打${f.name}` }));
    },
    point(id) { if (!done && !page && combat.foes.some((f) => f.id === id && attackable(f))) page = { enemy: id }; },
    text() { return `伙伴 ${crew.roster.length}` + (home ? '/' + beds() : ''); },
    chips() {
      if (done) return [];
      const close = nearest(wild.filter((f) => activeFoe(f) && !f.obscured && near(combat.hero, f, cfg.sight)));
      const assigned=line && level.waves?.watch?.regroup ? team().filter(u=>u.at) : [];
      const crewChip=assigned.length
        ? {id:'station',text:assigned.length>1?'驻守 '+assigned.length+' 位':assigned[0].f.name+' · '+assigned[0].at.name+'驻守'}
        : {id:'crew',text:'图鉴 '+book().size+'/'+Object.keys(kinds).length};
      if (directed) {
        const chips=[crewChip];
        const info=text=>chips.push({id:'wild',text});
        if (close) {
          const what=close.asleep?'走近捉住':close.dazed>0?'快捉 · '+Math.ceil(close.dazed)+' 秒':
            (reactions[close.def.reaction]?.hint||'打晕再捉');
          info(close.name+' · '+what);
        } else if (!waves || waves.canExplore()) {
          const cache=supplies.find(c=>dist(c.at,hero.feet)<14&&!things?.readout().opened.includes(c.id));
          const prey=quarry();
          if(cache) info('补给 · '+dirWord(hero.feet,cache.at)+' '+Math.round(dist(hero.feet,cache.at))+' 米');
          else if(prey && level.waves?.watch?.chapters && knownDistance(prey)>20) return chips;
          else if(prey) info(kinds[prey.type].home+' · '+kinds[prey.type].element+'系 · '+(prey.def.reaction==='熟睡'?'靠近捉':'打晕再捉'));
          else if(!line&&!readout().complete) info('伙伴 · 培养或学招');
          else if(line && !waves?.held && !assigned.length) info('回营 · 驻守或跟随');
          else if(line) return chips;
          else info('已集齐 · 自由探索');
        }
        return chips;
      }
      if(close && cfg.capture){
        const t=quality(close.type);
        const how=close.dazed>0?'收服 · '+Math.ceil(close.dazed)+' 秒':'打晕后收服 ×'+t.hits;
        return [crewChip,{id:'wild',text:close.name+' · '+t.name+' · '+how}];
      }
      const hint = close ? `${close.name} · ${close.asleep ? '靠近捉住' : close.dazed > 0 ? '快捉 · ' + Math.ceil(close.dazed) + ' 秒' : '打晕再捉'}`
        : !crew.roster.length ? '打开伙伴找栖息地'
          : !line && !crew.roster.some((r) => r.training || r.learned.length || r.xp >= cfg.xpStep) ? '打开伙伴培养一次' : '';
      return [crewChip, ...(hint ? [{ id: 'wild', text: hint }] : [])];
    },
    /** How near the companion is to coming in with a turn (0..1), null where there is no such thing or nobody to come. */
    joint: joinReady,
    summary() { return (nightRoster || roster()).map((r) => `${r.name} ${r.lv} 级 · ${r.hits} 次命中 · ${r.assists} 次助攻`); },
    reset() { page = null; for(const u of team())u.returnPost=null; flashes.clear(); ways.clear(); joint = telling = null; dashes = []; joinT = 0; stunned.clear(); bearings.clear(); for (const u of team()) if (u.at || u.target || u.waiting) recall(u.id); },
    shapes() {
      const set = combat.hero.embers === TURN.most && joinReady() === 1 && partner();
      const drawn = dashes.map((d) => ({ type: 'way', way: d.way || 'join', id: 'join:' + d.n, n: d.n, t: d.t, ended: d.ended, color: d.color, r: 1.5, yaw: d.yaw, feet: d.a.ch.feet, chest: center(d.a), at: d.at || d.a.ch.feet }));
      if (set) drawn.push({ type: 'way', way: 'set', id: 'set', n: 0, t: combat.time, ended: null, color: stats(set).skill.color || '#7ceaff', at: [set.f.ch.feet[0], set.f.ch.feet[1] + set.f.ch.T.height + .35, set.f.ch.feet[2]] });
      return [...flashes.values(), ...ways.shapes(), ...drawn, ...team().filter((u) => activeActor(u.f)).map((u) => ({
        type: 'bond', id: `bond:${u.id}`, at: u.f.ch.feet, stationed: !!u.at, color: stats(u).skill.color || '#65ffdc',
      }))];
    },
  };
}

export const MOD = {
  id: 'pets', name: '捉宠养成',
  hang: { loop: 'run', line: 'abilities', verbs: ['fight', 'run'], moves: ['gold'], choice: '谁跟我走，谁留下守', cost: '驻守占一个位置，学招式花同一笔钱', answer: '敌方伙伴也会用属性招式，伙伴受伤会暂时退场' },
  part: { group: 'play', stage: 'try', needs: ['fight', 'catch'], about: '去不同地区发现伙伴，捉到后跟随战斗、培养、搭配属性和技能。点空位驻守，随时召回',
    show: { keys: ['attack', 'use', 'bag'], keyNames: { bag: '伙伴' }, live: true, all: true, start: { gold: 100 }, onMap: (s) => !!s.pets,
      landscape: (s) => s.pets.tracking === 'habitat', mine: (p) => !!p.pet, fields: (s) => ({ pets: s.pets }) } },
  uses: (level) => !!level.pets,
  off(spec) {
    if (!spec.pets) return spec;
    const { pets, ...out } = spec;
    out.pieces = (spec.pieces || []).filter((p) => !p.pet);
    if (out.plays) out.plays = out.plays.filter((id) => id !== 'pets');
    if (out.progression) out.progression = out.progression.filter((id) => id !== 'pets');
    return out;
  },
  create: createPets,
  configs: PET_COMPONENTS,
  config: { about: '同一笔钱可以用来培养、学招或布防，伙伴击中新的对手得到经验。', defaults: PETS, store: { levelKey: 'pets' },
    fields: [
      { k: 'cost', name: '培养一级', type: 'number', min: 1, max: 300, step: 1, int: true, unit: ' 金' },
      { k: 'gift', name: '入队奖励', type: 'number', min: 0, max: 300, step: 1, int: true, unit: ' 金' },
      { k: 'sight', name: '发现伙伴的距离', type: 'number', min: 1, max: 100, step: 1, unit: ' 米' },
      ...TRAIL,
      { k: 'goal', name: '收集目标种数', type: 'number', min: 1, max: 100, step: 1, int: true,
        if: (e, ctx) => ctx.levels[e.id]?.plays?.includes('pets') && !ctx.levels[e.id].plays.includes('td'),
        get: (e) => e.now?.goal ?? 1 },
      { k: 'xpStep', name: '交手几次升级', type: 'number', min: 1, max: 40, step: 1, int: true, unit: ' 个对手' },
      { k: 'power', name: '每级增加攻防', type: 'number', min: 0.05, max: 2, step: 0.05, unit: ' 倍' },
      { k: 'advantage', name: '属性克制', type: 'number', min: 1, max: 5, step: 0.25, unit: ' 倍' },
      { k: 'rest', name: '退场休息', type: 'number', min: 1, max: 60, step: 1, unit: ' 秒' },
    ] },
};
