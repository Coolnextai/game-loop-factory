// Gameplay: hold the line (SG.1, the first game made with it: 《雪夜驿站》). Something the hero keeps (a fire,
// a well, a gate) stands at the end of the ways in; foes come down those ways at it; the hero puts things
// on the places beside the ways with gold and fights too. Nothing here names a game: what is kept, the ways,
// the places and what can be put on them are the level's data (level.line, posts in the pieces), and every
// rule reads a property, not a kind:
//   - any foe given a way (a piece's lane) walks it to the kept thing once it is up, and turns on the hero
//     only when the hero is close (turn m); at the end it gnaws the kept thing (its gnaw per second)
//   - any thing put that blocks stops every foe that walks (not one that flies) and is gnawed by it; one that blocks
//     by being walked round (way: 'around') is on the map instead, and they go round it
//   - any thing put that shoots looses at the nearest foe up within its reach, every so often; a foe with a
//     shield (combat.js) stops what comes at its front, so where a thing stands matters
//   - any thing put with fire is a fire (react.js, SB.1): the reaction table burns what fears fire near it and
//     draws what seeks fire from farther off (a moth to a flame: one that seeks and fears it comes and burns);
//     nothing here says what a fire does
//   - a foe that flies (its property) goes over what blocks, and what shoots only along the ground (shoots.ground) misses it
//   - a foe that is plated (its plate) loses that much of each shot from a thing put, unless the shot pierces
//     (shoots.pierce); one shot no harder than the plate bounces off. The hero's blows are not stopped by it (SB.5b, T6)
//   - a foe that is hidden is not seen by a thing put, unless one that reveals (reveals: m) stands that close, or the
//     hero is within LINE.see of it
//   - any foe that grows grows as it goes; one that bursts breaks on the first thing it runs into (the kept
//     thing, a thing put, the hero) and hits it as hard as it is big
//   - any foe with worth pays it when the hero or a thing put brings it down (not when it bursts itself)
//   - the kept thing's health gone: the night is lost and played again from its start, with the gold it began with
//   - things are put, made better and taken away by place.js (SB.4): on the posts, or anywhere when the line
//     says free; one that is walked round (way: 'around') may not cut a lane from its start to the kept thing
//   level.line: { guard: { name, at: [x, z], hp, r?, parts? }, lanes: [{ id, name?, path: [[x, z], ...] }],
//                 builds: [{ id, name, cost, hp, parts?, shoots?: { r, every, dmg, pierce?, ground?, knock? }, fire?: { r, dps, lure? },
//                            blocks?: r, slows?: { r, by: share of speed, secs }, reveals?: r,
//                            way?, foot?, upgrades?: [{ cost, name?, ...changes }] }  (place.js)],
//                 free?: things go anywhere too (snapped), lose?: text }
//   { kind: 'post', id, at, name? }   a place to put a thing on: F there picks what (the game waits)
//   foe kind: { flies?, seeks?: 'fire', fears?: 'fire', grows?: per m, growMax?, bursts?: dmg, gnaw?: per s, worth? }
import { createUpkeep } from '../camp-ranks.js';
import { createRuins, checkRuins } from '../ruins.js';
import { createSiege } from '../siege.js';
import { checkPlans } from '../jobs.js';
import { inspectPost, fortMark } from '../defense.js';
import { test as holds } from '../rules.js';
import { swivelOrigin } from '../ballistics.js';
import { createReact, activeFoe as up, activeActor } from '../react.js';
import { createPlacer, checkPlaceable, edgeDistance, footOf, PLACE, stationDef } from '../place.js';

import {createIndustry,checkCamp} from '../industry.js';
import {createStill} from '../still.js';

export const LINE = { reach: 2.2, turn: 3.5, gnaw: 1, tick: 0.5, guardR: 2.5, growMax: 2.2, burstR: 1.2, see: 6, lose: '守的东西没了。这一夜重来' };
const hyp = (x, z) => Math.sqrt(x * x + z * z);
const SUNK = 0.9, STEEP = 1.7; // m: how far a wall's foot goes into the ground; the most it may step from end to end
const PROPS = ['shoots', 'fire', 'blocks', 'slows', 'edge', 'beds'];

// Building is one way to hold a line. Keep the line itself, its posts and
// deployable units. Project the authored data at run time so the switch is
// reversible even after an unrelated edit, export or map change.
export const DEFENCES = {
  id: 'defences', name: '防御设施', group: 'play', pick: 'switch', stage: null,
  about: '建塔、摆路障和升级设施。关掉后仍要守住据点，可以亲自战斗，有伙伴也能派驻',
  phrases: { off: ['去掉防御设施', '去掉塔', '关掉防御设施'], on: ['恢复防御设施', '恢复塔', '恢复建塔'] },
  instruction: '只撤掉建造、保留守夜或驻守，单独设置 {"op":"part","id":"defences","v":false}。恢复设施用 true。不要关闭守线和波次。',
  explain: (on, s) => on ? '恢复原来的防御设施和强化，保留其他修改，继续有设施时的进度'
    : '收起包括塔和路障在内的全部设施及设施强化，保留守夜和人物战斗' + (s.pets ? '，伙伴仍可驻守' : '') + '。两版分开存进度',
  in: (s) => !!s.line,
  off(s) {
    if (!s.line?.builds?.length) return s;
    const out = { ...s, line: { ...s.line, builds: [], camp:undefined } };
    if (s.grow?.tree?.length) {
      // Keep the nearest surviving prerequisite of each hero upgrade.
      const nodes = new Map(s.grow.tree.map(n => [n.id, n]));
      const tree = s.grow.tree.filter(n => n.hero).map(({ builds, ...n }) => {
        const seen = new Set();
        while (nodes.has(n.need) && !nodes.get(n.need).hero && !seen.has(n.need)) {
          seen.add(n.need);
          n.need = nodes.get(n.need).need;
        }
        if (!n.need) delete n.need;
        return n;
      });
      out.grow = { ...s.grow, tree };
    }
    if (Array.isArray(s.progression)) out.progression = s.progression.filter(k =>
      k !== 'upgrades' && (k !== 'tree' || out.grow?.tree?.length));
    return out;
  },
};

/** What is wrong with a level's line: [] when nothing (level.js build, the studio's check). */
export function checkLine(line, posts = [], items = []) {
  const bad = [];
  if (!line.guard?.at || !(line.guard.hp > 0) || !line.guard.name) bad.push('守的东西要写名字、在哪、多少血');
  if(line.squad && (![line.squad.range,line.squad.damage,line.squad.interval].every(x=>Number.isFinite(x) && x>0) || line.squad.interval<.65))
    bad.push('编队需要正数射程、攻城伤害和至少 0.65 秒的齐射间隔');
  if(line.squad) {
    const {battery,rally,charge,redoubts=[]}=line.squad;
    const valid=(...args)=>args.every(x=>Number.isFinite(x) && x>0);
    const tactics=line.squad.tactics;
    bad.push(...checkPlans(line.squad.plans));
    if(tactics?.assault && ![tactics.assault.radius,tactics.assault.cover,tactics.assault.burst].every(v=>Number.isFinite(v)&&v>0))
      bad.push('协同突击需要接战距离、掩护范围和装填倍率');
    if(tactics!=null && (!valid(tactics.flank,tactics.hold) || typeof tactics.probe!=='boolean'))
      bad.push('战场军令需要侧翼距离、结阵秒数和自动侧袭开关');
    if(tactics?.field){
      const {near,far,clear}=tactics.field;
      if(!valid(near,far,clear) || near>=far)bad.push('部署区需要有效的内外边界和工事间距');
    }
    const {challenges}=line.squad;
    if(challenges && (!Array.isArray(challenges) || challenges.some(p=>!p?.name || !valid(p.factor) ||
      !Array.isArray(p.columns) || !p.columns.length || p.columns.some(row=>!Array.isArray(row) || !row.length))))
      bad.push('演练攻势需要名称、兵力系数和各路编队');
    if(charge?.impact!=null && !valid(charge.impact))bad.push('冲撞工事需要正数冲击力');
    const {mortar}=line.squad;
    if(mortar && (!valid(mortar.range,mortar.near,mortar.setup,mortar.every,mortar.draw,mortar.flight,mortar.r,mortar.hit,mortar.works,mortar.hearth,mortar.post,mortar.sally) ||
      mortar.every<mortar.draw || mortar.near>=mortar.range || !(mortar.scatter>=0)))
      bad.push('投石机需要射程、架设、装填、落石时间和伤害，还要护卫的站位和出击距离');
    if(tactics?.gather && !valid(tactics.gather.at,tactics.gather.wait,tactics.gather.spread))bad.push('集结需要距离、等待秒数和队形范围');
    if(battery?.concentrate!=null && !valid(battery.concentrate))bad.push('协同射击需要有效的目标优先距离');
    if(battery && (!valid(battery.range,battery.interval,battery.draw,battery.speed,battery.hit,battery.damage) ||
      battery.interval<battery.draw || battery.range>battery.speed**2/19))
      bad.push('弩车需要真实可达的射程、正数伤害和足够的上弦时间');
    if(rally && (!valid(rally.speed,rally.radius,rally.secs,rally.every) || rally.speed<=1 || rally.secs>rally.every))
      bad.push('鼓舞需要加速倍率、覆盖距离和不超过间隔的持续时间');
    if(charge && (!valid(charge.range,charge.windup,charge.every,charge.speed,charge.damage) ||
      charge.every<=charge.windup+charge.range/charge.speed))bad.push('冲锋需要前摇、速度、伤害、距离和冷却');
    const names=new Set(['guard']);
    if(!Array.isArray(redoubts))bad.push('驻守炮台需要列表');
    else for(const b of redoubts){
      if(!b?.id || names.has(b.id) || !posts.some(p=>p.id===b.post) ||
        !Array.isArray(b.at) || b.at.length!==2 || !b.at.every(Number.isFinite) ||
        !valid(b.hp,b.solid,b.foot,b.radius,b.shoots?.r,b.shoots?.every,b.shoots?.dmg))
        bad.push('驻守炮台需要唯一编号、位置、实体、哨位和射击参数');
      names.add(b?.id);
    }
  }
  if (!line.lanes?.length) bad.push('至少要有一条路');
  const ids = new Set();
  for (const l of line.lanes || []) {
    if (!l.id || ids.has(l.id)) bad.push(`路线要有不重复的编号：${l.id || '缺少编号'}`);
    ids.add(l.id);
    if (!Array.isArray(l.path) || !l.path.length || l.path.some((p) => !Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite))) bad.push(`路 ${l.id} 要写经过哪些点`);
  }
  bad.push(...checkRuins(line.ruins));
  const maintenance=line.guard?.upkeep, rebuild=maintenance?.rebuild;
  if(rebuild && (!Number.isSafeInteger(rebuild.n) || rebuild.n<1 || !items.some(i=>i.id===maintenance.item)))
    bad.push('重建需要已登记的加固材料和正整数用量');
  if(line.camp)bad.push(...checkCamp(line,items));
  const sites=Array.isArray(line.camp?.builds) ? line.camp.builds : [];
  for (const b of [...(line.builds || []),...sites]) {
    bad.push(...checkPlaceable(b, '能摆的东西 '));
    if (b.cover!=null && !(Number.isFinite(b.cover) && b.cover>0 && (b.blocks>0 || b.foot>0)))
      bad.push(b.name+'：掩体需要高度和占地');
    const positive=v=>Number.isFinite(v) && v>0;
    if(b.spikes && ![b.spikes.damage,b.spikes.every,b.slows?.r].every(positive))
      bad.push(b.name+'：地刺需要伤害、间隔和减速范围');
    if(b.nurse && (![b.nurse.r,b.nurse.every,b.nurse.portion].every(positive) || b.nurse.portion>1))
      bad.push(b.name+'：救护需要范围、间隔和有效的回复比例');
    const s = b.shoots;
    if (s?.speed != null && !(Number.isFinite(s.speed) && s.speed>0)) bad.push(b.name+'：箭速须为正数');
    if (s?.grav != null && !(Number.isFinite(s.grav) && s.grav>=0)) bad.push(b.name+'：重力须为非负数');
    if (s?.muzzle != null && !(Array.isArray(s.muzzle) && s.muzzle.length===3 && s.muzzle.every(Number.isFinite)))
      bad.push(b.name+'：发射位置要写横向、高度和前伸距离');
    if (!PROPS.some((k) => b[k]) && !b.reveals) bad.push(`${b.name || b.id}：会射（shoots）、带火（fire）、挡路（blocks）、减速（slows）、照出躲着的（reveals）至少要有一样`);
  }
  if ((line.builds || []).length && !posts.length && !line.free) bad.push('有能摆的东西，但没有布防位（kind: post），也没写随处能摆（free）');
  return bad;
}

export function createLine({ level, hero, combat, world, react = null, tune = {} }) {
  if (!combat) throw new Error('holding the line needs the fight');
  const own = !react; // made alone (a test): its own reactions, stepped here
  react ||= createReact({ level, combat, world, hero });
  const L = level.line;
  const N = { ...LINE, ...Object.fromEntries(Object.keys(LINE).filter((k) => L[k] != null).map((k) => [k, L[k]])), ...tune };
  const gy = (x, z) => level.groundAt?.(x, z) ?? 0;
  const calendar=level.waves?.watch?.clock;
  const guard = { ...L.guard, at: [L.guard.at[0], gy(L.guard.at[0], L.guard.at[1]), L.guard.at[1]], hp: L.guard.hp, hpMax: L.guard.hp, hitT: 0 };
  const lanes = new Map((L.lanes || []).map((l) => [l.id, l]));
  const builds = new Map((L.builds || []).map((b) => [b.id, b]));
  const posts = level.spots.filter((s) => s.kind === 'post');
  if (level.waves?.watch?.regroup && L.keepPosts) {
    // Respect the occupied locations of camps laid out before the square changed.
    for(const row of world.kept().forts || []) {
      const post=posts.find(p=>p.id===row?.spot);
      if(post && row.at?.length===3 && row.at.every(Number.isFinite) &&
        hyp(post.at[0]-row.at[0],post.at[2]-row.at[2])<6) post.at=[...row.at];
    }
  }
  const events = [];
  // Combat runs before the line. Publish the contact in the same tick,
  // even when its shooter has been dismantled in the meantime.
  const impacts = [];
  const cover = new Map();
  const gold0 = world ? world.state.wallet.gold : 0;
  let lost = null, routed = false; let picking = null; let clock = 0; // the place whose choice is open ({ place } or { thing })
  const C = combat;
  // what is put, and where (place.js): the posts, and anywhere when the line is free; the lanes are the ways kept open
  const body = { radius: hero.T.radius, height: hero.T.height, stepUp: hero.T.stepUp ?? 0.35, maxSlope: hero.T.maxSlope ?? 46 };
  const purse = {
    gold: () => world?.state.wallet.gold ?? 0,
    spend: (g, on, use) => { if (!world) return; world.state.wallet.gold -= g; world.emit('spent', { gold: g, on, use }); },
    earn: (g, on) => { if (!world) return; world.state.wallet.gold += g; world.emit('earned', { gold: g, by: on }); },
  };
  const placer = createPlacer({
    // The hub already remembers keyed obstacles before its first tile cache.
    // An idle day needs no placement mesh until a real query is made.
    map: C.nav ? {
      nodeAt: at => C.nav.for(body).nodeAt(at),
      path: (from,to) => C.nav.for(body).path(from,to),
    } : null,
    hub: C.nav || null, phys: C.phys || null, purse, spots: posts, free: !!L.free, cell: L.free && L.camp?.cell || 0,
    keep: [{ at: guard.at, r: guard.r ?? LINE.guardR, name: guard.name || '守的东西' },
      ...(level.waves?.watch?.beacons || []).flatMap(b => [b.at,b.land].map(([x,z]) => ({
        at:[x,gy(x,z),z], r:1.05, name:b.name,
      })))],
    routes: () => (L.lanes || []).filter((l) => l.path?.length).map((l) => ({ from: [l.path[0][0], gy(l.path[0][0], l.path[0][1]), l.path[0][1]], to: guard.at, name: l.name || null })),
  });
  // On squares things stand square. Elsewhere an eighth of a turn at a time.
  const quarter = placer.cell ? Math.PI/2 : Math.PI/4;
  const bearing = at => Math.round(Math.atan2(at[0]-guard.at[0],at[2]-guard.at[2])/quarter)*quarter;
  let moving = null, marked = null, intercept = null;
  const put = () => [...placer.things.values()].filter((t) => !t.unit && t.hp > 0);
  let sources = []; let waves, supplyPlace, field, party;
  const finished = () => !!lost || !!(level.plays?.includes('td') && waves?.held);
  const available = () => sources.flatMap((m) => m.deployables());
  const unlocked = b => !b.when || holds(b.when, { state: world?.state });
  const choices = [...builds.values()];
  const camp=choices.length && level.waves?.watch?.regroup && world ? L.camp : null;
  for(const b of camp?.builds || [])builds.set(b.id,b);
  const offer = () => choices.filter(b=>!b.retired && unlocked(b));
  const canFill = () => choices.some(unlocked) || sources.some(m => m.canDeploy?.() ?? m.deployables().length);
  const campaign = !!(level.waves?.watch?.chapters || level.waves?.watch?.regroup);
  const action = builds.size ? '布防' : '派驻伙伴';

  // the foes with a way: they walk it (combat.js foeThink asks f.steer first)
  const walkers = [];
  for (const f of C.foes) {
    const entry = level.foes.find((x) => x.id === f.id);
    if (!entry?.lane) continue;
    const lane = lanes.get(entry.lane);
    if (!lane) throw new Error(`${f.id}：没有叫 ${entry.lane} 的路`);
    const mouth = entry.from && level.spots?.find((p) => p.kind === 'spawner' && p.id === entry.from);
    const [start] = lane.path;
    const atStart = mouth && start && hyp(mouth.at[0] - start[0], mouth.at[2] - start[1]) < 1.2;
    Object.assign(f, { lane, li: 0, mouth: atStart ? mouth.at : null, grow: 1, walked: 0, gnawT: 0, lastAt: null });
    f.steer = (ff, dt, go, heroDist) => { const it = steer(ff, dt, go, heroDist); ff.steerOut = it; if (it?.speedCap > ff.ch.T.run) it.sprint=true; return it; };
    walkers.push(f);
  }

  function blockerAhead(f) {
    if (react.has(f, 'flies')) return null;
    for (const b of put()) if (b.def.blocks && b.def.way !== 'around' && hyp(b.at[0] - f.ch.feet[0], b.at[2] - f.ch.feet[2]) < b.def.blocks + 0.4) return b; // (one walked round is on the map: place.js)
    return null;
  }

  function steer(f, dt, go, heroDist) {
    f.home = [...f.ch.feet]; // never walks back: where it is now is home (combat.js's lost-the-hero rule)
    const feet = f.ch.feet;
    // The night is over and the camp stands: back up the road they came by.
    if (routed) {
      const [x, z] = f.lane.path[0], to = [x - feet[0], z - feet[2]];
      f.charge = null; f.aware = false;
      return hyp(...to) < 2 ? { move: [0, 0] } : go(to, { speedCap: Math.max(speedOf(f) * 1.35, 5) });
    }
    if(f.pilot)return siege.control(f,dt,speedOf(f));
    // fire first, for one that seeks it
    {
      const fire = react.lure(f, 'fire');
      if (fire) {
        const to = [fire.at[0] - feet[0], fire.at[2] - feet[2]];
        return hyp(...to) < 0.8 ? { move: [0, 0], face: Math.atan2(to[0], to[1]) } : go(to, { speedCap: speedOf(f) });
      }
    }
    const order=siege?.act(f,dt,go,speedOf(f),heroDist);
    if(order)return order;
    // the hero close: a fight, as any foe fights (null: combat.js goes on as usual)
    if (heroDist < N.turn && C.hero.hp > 0 && !f.def.bursts) { f.aware = true; return null; }
    // a thing put in the way: it stops and gnaws
    const b = blockerAhead(f);
    if (b) return { move: [0, 0], face: Math.atan2(b.at[0] - feet[0], b.at[2] - feet[2]), gnaw: b };
    // the kept thing reached: it gnaws that
    const toG = [guard.at[0] - feet[0], guard.at[2] - feet[2]];
    if (hyp(...toG) < (guard.r || N.guardR) + 0.5) return { move: [0, 0], face: Math.atan2(toG[0], toG[1]), gnaw: guard };
    // the way: the next point, then the kept thing
    const path = f.lane.path;
    // A wave spreads across its entrance. On a steep slope the outer bodies can
    // slide below that first marker before they gather. Once past its plane and
    // close to the mouth, keep going downhill instead of climbing back to spawn.
    if (!f.li && f.mouth && f.mouth[1] - feet[1] > f.ch.T.stepUp) {
      const [x, z] = path[0]; const [nx, nz] = path[1] || [guard.at[0], guard.at[2]];
      const dx = feet[0] - x; const dz = feet[2] - z;
      if (hyp(dx, dz) < 2.4 && dx * (nx - x) + dz * (nz - z) > 0) f.li++;
    }
    while (f.li < path.length && hyp(path[f.li][0] - feet[0], path[f.li][1] - feet[2]) < 1.2) f.li++;
    const to = f.li < path.length ? [path[f.li][0] - feet[0], path[f.li][1] - feet[2]] : toG;
    const lead=f.squadRole==='captain' && hyp(...toG)>13;
    return go(to, { speedCap: speedOf(f)*(lead?.84:1) });
  }
  // slowed by a thing put (slows: { r, by, secs }, T7): the share of its speed, for as long as it lasts
  const speedOf = (f) => f.def.speed * (siege?.boost(f) || 1) * (f.slowT > 0 ? (f.slowBy ?? 1) : 1);

  // What was knocked down lies there until it is raised again (ruins.js).
  const ruins=L.ruins && createRuins({cfg:L.ruins,placer,builds,purse,state:world?.state,wake:t=>{lightUp(t);stepAside(t);},
    free:()=>arranging(),hurt:()=>put().filter(t=>t.hp>0 && t.hp<t.hpMax)});
  const fortRows=()=>[...put().map(t=>({
    ...(calendar?{hp:t.hp}:{}),spot:t.spot,at:[...t.at],kind:t.base.id,lv:t.lv,way:t.way,paid:t.paid,...(t.def.span?{yaw:t.yaw}:{})
  })),...(ruins?.rows() || [])];
  const frontage=t=>({to:t===guard?'guard':t.id,r:t===guard ? guard.r || N.guardR : t.def.blocks || .6});
  const hurtThing = (t, dmg, attacker) => {
    if(C.testing?.fort)return;
    const by = attacker.def.name || attacker.type;
    if (dmg>0 && !attacker.obscured && seen(attacker))
      events.push({ type:'breach', by:attacker.id, ...frontage(t),
        at:t.at, from:[...attacker.ch.feet] });
    if(dmg>0 && campaign)t.attacked=clock;
    t.hp = Math.max(0, t.hp - dmg); t.hitT = 0.2;
    if (t === guard) { if (t.hp <= 0 && !lost) lose(by); return; }
    if (t.hp <= 0) {
      if(t.base)industry?.broken(t);
      events.push({type:'broken',id:t.id,text:t.def.name+'被'+by+'毁了'});
      deactivate(t);
      if(t.base){placer.drop(t.id);ruins?.fell(t);}
      else {
        t.manned=false;
        const post=posts.find(p=>p.id===t.def.post);
        if(post)post.name=t.def.name+'遗址 · 次夜修复';
      }
    }
  };

  // An emplacement is part of the terrain. It can be overrun but cannot
  // be sold, moved, or copied to the player's permanent inventory.
  const batteries=(L.squad?.redoubts || []).map(def=>{
    const [x,z]=def.at, at=[x,gy(x,z),z], id=def.id;
    return {id,def,at,hp:def.hp,hpMax:def.hp,cool:0,hitT:0,shotT:0,lv:0,aim:0,
      collider:solid(id,at,def,0),manned:false};
  });
  const works=()=>batteries.length ? put().concat(batteries.filter(b=>b.hp>0)) : put();
  const siege=L.squad && createSiege({cfg:L.squad,walkers,level,combat:C,guard,put:works,events:impacts,hurt:hurtThing});
  function crew(b,dt) {
    const manned=[C.hero,...C.allies].some(a=>activeActor(a) && Math.abs(a.ch.feet[1]-b.at[1])<1.8 && near(b.at,a,b.def.radius));
    if(manned!==b.manned){
      b.manned=manned;
      events.push({type:'crew',id:b.id,manned,at:b.at,text:b.def.name+(manned?' · 就位':' · 停火')});
    }
    if(manned)stepBuild(b,dt);
    else {b.hitT=Math.max(0,b.hitT-dt);b.shotT=0;}
  }
  function lose(by) {
    // The last attacker can burst or die on this very tick.
    lost = { why: 'lost', by, say: L.lose || N.lose, gold: purse.gold() };
    if (world && !calendar) world.state.wallet.gold = gold0; // the night again, with the gold it began with
    events.push({ type: 'lost', text: lost.say });
  }

  function stepWalker(f, dt) {
    if (f.slowT > 0) { f.slowT -= dt; if (f.slowT <= 0) f.slowBy = 1; }
    if (!up(f)) return;
    const feet = f.ch.feet;
    // it grows as it goes
    if (f.def.grows) {
      if (f.lastAt) f.walked += hyp(feet[0] - f.lastAt[0], feet[2] - f.lastAt[2]);
      f.grow = Math.min(f.def.growMax || N.growMax, 1 + f.def.grows * f.walked);
    }
    f.lastAt = [...feet];
    // it bursts on the first thing it runs into
    if (f.def.bursts) {
      const R = N.burstR * f.grow;
      const near = (at, r = 0) => hyp(at[0] - feet[0], at[2] - feet[2]) < R + r;
      const hit = near(guard.at, guard.r || N.guardR) ? guard : put().find((b) => near(b.at, b.def.blocks || 0.6)) || null;
      const heroHit = C.hero.hp > 0 && near(C.hero.ch.feet, 0.3);
      if (hit || heroHit) {
        const dmg = Math.round(f.def.bursts * f.grow * 10) / 10;
        if (heroHit) C.strike('hero', { dmg, knock: 6, poise: 4 }, feet, f.id);
        else hurtThing(hit, dmg, f);
        f.burst = true;
        C.strike(f.id, { dmg: f.hp + 99 }, feet, f.id);
        events.push({ type: 'burst', by: f.id, dmg, text: '' });
        return;
      }
    }
    // gnawing what it stands at
    const it = f.steerOut;
    if (it?.gnaw && it.gnaw.hp>0 && !f.act && !f.freeze && !f.dazed) {
      if(f.biting!==it.gnaw){f.gnawT=0;f.biting=it.gnaw;}
      f.gnawT += dt;
      if (f.gnawT>=.35 && f.gnawT-dt<.35 && !f.obscured && seen(f))
        events.push({type:'gnaw',by:f.id,...frontage(it.gnaw),at:it.gnaw.at,from:[...feet]});
      if (f.gnawT >= 1) { f.gnawT = 0; f.lastBreach=C.time; hurtThing(it.gnaw, (f.def.gnaw ?? N.gnaw) * (f.dmgMul || 1) * (f.squadRole==='breach'?1.8:1), f); }
    } else f.gnawT = 0;
  }

  // what a thing put can see and hit (T6): not one hidden (unless revealed), not one that flies from the ground
  const near = (a, f, r) => hyp(f.ch.feet[0] - a[0], f.ch.feet[2] - a[2]) < r;
  const seen = (f) => !react.has(f, 'hidden') || (C.hero.hp > 0 && near(C.hero.ch.feet, f, N.see)) || put().some((o) => o.def.reveals && near(o.at, f, o.def.reveals));
  const canHit = (D, f) => !f.pet && seen(f) && !(D.shoots?.ground && react.has(f, 'flies'));
  const visibleThreat=f=>up(f) && !f.pet && !f.obscured && seen(f);
  /** How hard a shot lands on a foe (T6): a plated one loses its plate of each, unless the shot pierces. */
  const shotDmg = (S, f) => (react.has(f, 'plated') && !S.pierce ? Math.max(0, S.dmg - (f.def.plate || 0)) : S.dmg);

  // Split fire when another shaft is already on its way. Reservations
  // only inform aim: a miss releases the target, never awards damage.
  const reservations = new Map();
  function priority(shot,f,range) {
    if (f===marked && shotDmg(shot,f)>0 && !f.arrowWard) return -1;
    const remaining = f.hp - (reservations.get(f) || 0);
    const hazard = f.lane ? hyp(f.ch.feet[0]-guard.at[0], f.ch.feet[2]-guard.at[2]) : range;
    return hazard + range*.12 + (remaining <= 0 ? 1000 : 0) + (!shotDmg(shot,f) ? 2000 : 0);
  }
  // The camp's own stone-thrower: over the walls and far, slow, and no use against what is close. An engine cannot step
  // aside, so those come first; then whoever is thickest together. Blue on the ground: it hurts none of ours.
  function hurlStone(b,S){
    let best=0,t=null;
    const crowd=C.foes.filter(f=>up(f) && f.lane && canHit(b.def,f));
    for(const f of crowd){
      const p=f.ch.feet,d=hyp(p[0]-b.at[0],p[2]-b.at[2]);
      if(d>S.r || d<S.min)continue;
      const heavy=f.squadRole==='mortar'?9:f.squadRole==='battery'?5:0;
      const n=(f===marked?20:0)+heavy+crowd.filter(g=>hyp(g.ch.feet[0]-p[0],g.ch.feet[2]-p[2])<S.splash).length;
      if(n>best){best=n;t=f;}
    }
    if(!t)return false;
    const v=t.ch.vel || [0,0,0],p=t.ch.feet,x=p[0]+v[0]*S.flight*.85,z=p[2]+v[2]*S.flight*.85;
    b.aim=Math.atan2(x-b.at[0],z-b.at[2]);b.released=clock;b.shotT=.15;
    C.lob({from:{id:b.id,side:'world',dmgMul:1},origin:[b.at[0],b.at[1]+3.2,b.at[2]],at:[x,gy(x,z),z],secs:S.flight,r:S.splash,
      blow:{dmg:S.dmg,poise:6,knock:4,pierce:true}});
    return true;
  }
  // The war drum: beaten, every tower shoots faster for a while, and the companions on their rounds go out together
  // for the worst thing on the field.
  const ROUSE={rate:1.6,secs:9,every:32};
  let rousedUntil=-1,drumAt=-1;
  const canBeat=t=>!!t?.def?.drum && fighting() && clock>=drumAt;
  function beat(t){
    rousedUntil=clock+ROUSE.secs;drumAt=clock+ROUSE.every;t.released=clock;
    const f=C.foes.filter(visibleThreat).filter(f=>f.lane).sort((a,b)=>rankOf(b)-rankOf(a) ||
      hyp(a.ch.feet[0]-guard.at[0],a.ch.feet[2]-guard.at[2])-hyp(b.ch.feet[0]-guard.at[0],b.ch.feet[2]-guard.at[2]))[0];
    if(f)marked=intercept=f;
    events.push({type:'drum',id:t.id,at:t.at,text:'擂鼓 · 弩塔加速 '+ROUSE.secs+' 秒'+(f?'，伙伴出击'+f.name:'')});
  }
  // The arm flies up at the throw and is wound down again.
  const swingOf=t=>{if(t.released==null)return 0;const k=clock-t.released;return k<.16?k/.16:Math.max(0,1-(k-.3)/(t.def.shoots.every*.55));};
  const rankOf=f=>f.squadRole==='mortar'?3:f.def.boss?2:f.squadRole==='battery'?1:0;
  function stepBuild(b, dt) {
    b.hitT = Math.max(0, b.hitT - dt); b.shotT = Math.max(0, (b.shotT || 0) - dt);
    const D = b.def;
    if(D.nurse && fighting() && clock>=(b.nextHeal || 0)){
      const kit=D.nurse;
      const actor=[C.hero,...C.allies].filter(a=>activeActor(a) && a.hp<a.hpMax && near(b.at,a,kit.r))
        .sort((a,c)=>a.hp/a.hpMax-c.hp/c.hpMax)[0];
      b.nextHeal=clock+(actor?kit.every:.4);
      if(actor){
        actor.hp=Math.min(actor.hpMax,actor.hp+Math.ceil(kit.portion*actor.hpMax));
        b.released=clock;
        events.push({type:'aid',at:b.at,id:b.id,to:actor.id});
      }
    }
    if(D.slows)for(const f of walkers){
      if(!up(f) || react.has(f,'flies'))continue;
      const touching=D.spikes && D.span
        ? edgeDistance(f.ch.feet,b.at,D.span,b.yaw)<.32 : near(b.at,f,D.slows.r);
      if(!touching)continue;
      if(D.spikes && clock>=(b.pulses?.get(f) || 0)){
        (b.pulses??=new Map()).set(f,clock+D.spikes.every);
        C.strike(f.id,{dmg:D.spikes.damage,knock:0,poise:1},b.at,b.id);
        b.released=clock;
      }
      f.slowT=D.slows.secs ?? 1;
      f.slowBy=Math.min(f.slowBy ?? 1,D.slows.by);
      f.touchedAt=clock;
    }
    if (D.shoots) {
      b.cool -= dt*(clock<rousedUntil?ROUSE.rate:1);
      if (b.cool <= 0) {
        // Evaluate each in-range enemy once. Ties still use spawn order.
        let t, best=Infinity;
        if(D.shoots.lob){b.cool=hurlStone(b,D.shoots)?D.shoots.every:.5;return;}
        for(const f of C.foes){
          if(!up(f) || f.def.parade) continue; // (a line-up is for looking at)
          const range=hyp(f.ch.feet[0]-b.at[0], f.ch.feet[2]-b.at[2]);
          if(range>=D.shoots.r || !canHit(D,f)) continue;
          const score=priority(D.shoots,f,range);
          if(score<best){best=score;t=f;}
        }
        if (t) {
          const shot = { speed:30, grav:26, bolt:true, ...D.shoots };
          b.cool = shot.every;
          const {origin,pivot}=swivelOrigin(b.at,shot.muzzle || [0,1.5,.4],t,shot.speed,shot.grav);
          const ar = C.launch({
            from:{ id:b.id, side:'world' }, origin, pivot, target:t, spec:shot,
            accepts:f => up(f) && canHit(D,f),
            impact:(f,from,arrow) => {
              const contact = { by:b.id, to:f.id, at:arrow.pos, projectile:arrow.id, elapsed:arrow.t,
                direction:[...arrow.vel], pierce:!!shot.pierce };
              const dmg = shotDmg(shot,f);
              f.touchedAt = clock;
              if (f.arrowWard || dmg <= 0) {
                const text = f.arrowWard || f.armorNotice ? '' : f.name + '挡下攻击 · 改用穿甲或近战';
                impacts.push({ type:'bounced', ...contact, ward:f.arrowWard, text });
                if (!f.arrowWard) f.armorNotice = true;
                return 'block';
              }
              const res = C.strike(f.id,{ dmg, knock:shot.knock ?? 2, poise:1 },from,b.id);
              if (res === 'block') impacts.push({type:'bounced', ...contact, res});
              else if (res !== 'dodge') impacts.push({ type:'shot', ...contact, dmg, res });
              return res;
            },
          });
          ar.anticipated = t;
          reservations.set(t,(reservations.get(t) || 0) + shotDmg(shot,t));
          b.aim = Math.atan2(ar.vel[0],ar.vel[2]);
          b.shotT = .15; b.released=clock;
        }
      }
    }
  }

  // On foot a turn of the camera selects between neighbouring structures.
  // Reach still ends at the physical edge, including on rotated walls.
  let looking;
  const fighting=()=>!waves?.clock?.peaceful && waves?.hour==='night' && !waves.intermission && !finished();
  const canPatch=t=>C.hero.hp>0 && industry.canRepair(t);
  // Mending by hand (camp.mend): whoever stands at it brings it back little by little, for nothing but the time. A hero
  // does it on F and goes on to the next thing hurt within reach; a companion on its rounds does it by itself
  // (mods/pets.js). In a raid the hands are slower, and a crystal still does a piece of it at once (industry.js).
  const mend=camp?.mend, still=mend && createStill(C,hero);
  let patching=null;
  const hurtHere=t=>!!t && !t.unit && t.hp>0 && t.hp<t.hpMax;
  const canMend=t=>!!mend && hurtHere(t);
  function mendBy(t,seconds,rate,by){
    t.hp=Math.min(t.hpMax,t.hp+t.hpMax*rate*seconds);
    t.mendAt=clock;
    if(clock>=(t.knockAt || 0)){t.knockAt=clock+.62;impacts.push({type:'mend',id:t.id || 'guard',by,at:[...t.at]});} // a knock of the mallet
    if(t.hp>=t.hpMax-1e-6){t.hp=t.hpMax;return true;}
    return false;
  }
  function handsOn(t){
    patching=t;still.begin();
    hero.yaw=Math.atan2(t.at[0]-hero.feet[0],t.at[2]-hero.feet[2]);
  }
  function stepMend(dt){
    if(!patching)return;
    if(!still.holds() || lost){patching=null;return;}
    if(hurtHere(patching) && distanceTo(patching)<=mend.reach && !mendBy(patching,dt,fighting()?mend.war:mend.hero,C.hero.id)){
      hero.anim.pose='work';return;
    }
    const last=patching;
    if(last.hp>=last.hpMax)events.push({type:'mended',id:last.id,at:last.at,by:C.hero.id});
    let next=null,near=mend.reach;
    for(const t of placer.things.values())if(hurtHere(t) && Math.abs(t.at[1]-hero.feet[1])<2){
      const d=distanceTo(t);if(d<=near){near=d;next=t;}
    }
    if(next)return handsOn(next);
    patching=null;still.end();
    events.push({type:'mended-all',text:last.def.name+'修好了'});
  }
  const prefer=(p,d)=>{
    if(looking==null)return d;
    const yaw=Math.atan2(p.at[0]-hero.feet[0],p.at[2]-hero.feet[2]);
    return d+.8*(1-Math.cos(yaw-looking));
  };
  const recent=t=>t.attacked!=null && clock-t.attacked<2.4;
  function pressure(){
    if(!campaign || !fighting())return null;
    let t=recent(guard)?guard:null;
    if(!t)for(const b of works()){
      if(!recent(b) || (t && b.hp/b.hpMax>=t.hp/t.hpMax))continue;
      t=b;
    }
    return t ? {text:(t===guard?guard.name:t.def.name)+'受袭',at:t.at,why:'breach'} : null;
  }
  // Compare the reachable face of a building with the actual post marker.
  // A wide shop can have its centre farther away than the empty post behind it.
  const distanceTo=p=>p.def?.span ? edgeDistance(hero.feet,p.at,p.def.span,p.yaw) :
    Math.max(0,hyp(p.at[0]-hero.feet[0],p.at[2]-hero.feet[2])-(p.def?footOf(p.def):0));
  // An occupied socket always remains selectable. If a workshop covers
  // an empty one, stop snapping to it. Keep the surrounding ground free.
  function availablePost(p){
    if(!camp)return true;
    const place={at:p.at,spot:p.id,yaw:0};
    if(moving)return !placer.obstacle(moving.t.def,{...place,yaw:moving.yaw},moving.t);
    for(const b of choices)if(unlocked(b)){
      if(!b.span){
        if(!placer.obstacle(b,place))return true;
      }else for(let i=0;i<4;i++){
        place.yaw=i*Math.PI/4;
        if(!placer.obstacle(b,place))return true;
      }
    }
    return sources.some(m=>m.canDeploy?.() && !placer.obstacle({foot:m.deploymentFoot?.() ?? PLACE.foot},place));
  }
  // A bed puts everything right at once: the hero, the companions, what was wearing off. It takes no time off the day.
  function rest(bed){
    const H=C.hero;
    if(C.alarm || C.foes.some(f=>f.aware && f.hp>0 && !f.gone && !f.dormant && !(f.dazed>0) && hyp(f.ch.feet[0]-hero.feet[0],f.ch.feet[2]-hero.feet[2])<20))
      return events.push({type:'poor',text:'附近有敌人，睡不着'});
    H.hp=H.hpMax;H.stamina=H.staminaMax;H.poise=H.poiseMax;
    Object.assign(H,{reloadT:0,slowT:0,slowBy:1});
    const woken=party?.sleepOff?.() || 0;
    events.push({type:'slept',id:bed.id,at:bed.at,text:'睡足了 · 生命体力全满'+(woken?' · '+woken+' 只伙伴也好了':'')});
  }
  const nearPost = () => {
    let best = null; let d0 = N.reach;
    if(camp){
      const battle=fighting();
      let score=Infinity;
      for(const t of placer.things.values()){
        if(battle ? !canMend(t) && !canPatch(t) && !canBeat(t) : canMend(t) ? false : t.def.edge ? true : t.base?.recipes ? !industry.open : !arranging())continue;
        if(Math.abs(t.at[1]-hero.feet[1])>2)continue;
        const d=distanceTo(t);
        if(d>1.35)continue;
        const rank=prefer(t,d);
        if(rank<score){score=rank;best=t;}
      }
      if(ruins && !battle && arranging())for(const r of ruins.list()){
        if(Math.abs(r.at[1]-hero.feet[1])>2)continue;
        const d=distanceTo(r);if(d>1.1)continue;
        const rank=prefer(r,d)+.1;if(rank<score){score=rank;best=r;}
      }
      if(best || battle || !arranging())return best;
    }
    if(finished())return best;
    const empty = canFill();
    for (const p of posts) {
      if(camp ? !empty || placer.onSpot(p.id) : !empty && !placer.onSpot(p.id))continue;
      const d = hyp(p.at[0] - hero.feet[0], p.at[2] - hero.feet[2]);
      if (d < d0 && availablePost(p)) { d0 = d; best = p; }
    }
    return best;
  };
  const wallet = () => purse.gold();
  const placeOf = (p) => ({ at: [...p.at], yaw:bearing(p.at), spot: p.id, name: p.name || '布防位' });
  const stock = L.upgradeMaterial;
  for (const item of [stock?.item, ...choices.map(b => b.contract)].filter(Boolean))
    if (!world?.bag.has(item)) throw new Error('防御设施没有对应的物品 ' + item);
  if (stock && (!stock.item || !Number.isSafeInteger(stock.n) || stock.n < 1)) throw new Error('升级材料要有物品和正整数数量');
  function menu(t) {
    if(t.def.edge) {
      const run=placer.linked(t).filter(o=>o.lv===t.lv), [up]=placer.waysOf(t);
      return [...(up ? [{do:'upgrade',way:0,row:run,name:(run.length>1?'整道升成':'升成')+up.name+(run.length>1?'（'+run.length+' 段）':''),
        cost:up.cost*run.length,about:up.about}] : []),
        {do:'remove',name:'拆掉这一段',back:Math.floor(t.paid*placer.refund)}];
    }
    return placer.menu(t.id).flatMap(o => !stock || o.do !== 'upgrade' ? [o] : [o, {
      ...o, material: true, cost: 0,
      name: o.name + '　用' + world.bag.def(stock.item).name + ' ' + world.bag.count(stock.item) + '/' + stock.n,
    }]);
  }
  // F at a post, a post or a piece of ground pointed at from above (modes.js): an empty place opens what to put; a
  // thing there opens what can be done with it (made better, taken away)
  const open = (place) => {
    if (!place || finished()) return;
    const t = place.spot ? placer.onSpot(place.spot) : null;
    if (!t && !canFill()) return;
    if (moving) return relocate(place);
    if (!t) place.yaw ??= bearing(place.at);
    picking = t ? { thing: t } : { place };
  };
  function send(place, unit, quiet = false) {
    if (finished() || !place || !unit) return false;
    const r = placer.station(unit, place);
    if (!r.ok) { if(!quiet)events.push({ type: 'cannot', text: r.why[0] }); return false; }
    events.push({ type: 'station', id: unit.id, text: `${unit.name}驻守${place.name}，可以随时召回` });
    return true;
  }
  // Solids are opt-in gameplay data. Neither a visible mesh nor a placement
  // footprint by itself gives a floor trap an invisible wall.
  function solid(id, at, def, yaw) {
    if (!def.solid || !C.phys) return null;
    const meta = { tag:'fort', id, flyOver:def.solid, cameraFade:!!camp && (!def.edge || !!def.gate), wall:!!def.edge, gate:!!def.gate };
    // A wall follows the ground in steps: let its foot down below the lower end.
    if(def.edge)return C.phys.addBox(meta,[at[0],at[1]-SUNK,at[2]],[def.span[0]/2,(def.solid+SUNK)/2,def.span[1]/2],yaw);
    return def.span
      ? C.phys.addBox(meta, at, [def.span[0]/2, def.solid/2, def.span[1]/2], yaw)
      : C.phys.addBase(meta, at, footOf(def), def.solid);
  }
  placer.onSwap=t=>deactivate(t);
  solid('guard',guard.at,guard);
  const deactivate = t => {
    if (t.collider) { C.phys.removeSolid(t.collider); t.collider = null; }
    t.fire?.off();
    if (cover.has(t)) {
      C.projectileTargets.delete(cover.get(t));
      cover.delete(t);
    }
  };
  const lightUp = t => {
    deactivate(t);
    t.collider = solid(t.id,t.at,t.def,t.yaw);
    if (t.def.cover) {
      const shape = {id:t.id, at:t.at, radius:t.def.blocks || t.def.foot, height:t.def.cover, span:t.def.span, yaw:t.yaw};
      cover.set(t,shape); C.projectileTargets.add(shape);
    }
    t.fire = t.def.fire ? react.source({ id: t.id, on: 'fire', at: t.at, r: t.def.fire.r, far: t.def.fire.lure || t.def.fire.r * 3, dps: t.def.fire.dps, by: t.id }) : null; };
  function putAt(place, b) {
    if (finished()) return null;
    if(b.bed && tooFar(b,place)){
      events.push({type:'cannot',text:tooFar(b,place)});return null;
    }
    if(b.recipes){
      const why=buildable(b) || tooFar(b,place);
      if(why){events.push({type:'cannot',text:why});return null;}
    }else if (!offer().includes(b)) { events.push({ type: 'cannot', text: `${b.name}现在还不能摆` }); return null; } // a later round's thing (when)
    if (b.contract && !world.bag.count(b.contract)) {
      events.push({ type: 'cannot', text: '需要' + world.bag.def(b.contract).name }); return null;
    }
    if (b.span) place.yaw ??= bearing(place.at);
    if (b.edge && steep(b,place)) { events.push({type:'cannot',text:steep(b,place)}); return null; }
    const r = placer.put(b, place);
    if (!r.ok) { events.push({ type: r.why[0]?.includes('金') ? 'poor' : 'cannot', text: r.why[0] }); return null; }
    if (b.contract) world.bag.take(b.contract);
    const t = Object.assign(r.thing, { cool: 0, hitT: 0, aim: 0, shotT: 0 });
    lightUp(t); // a thing with fire is a fire on the reaction table for as long as it stands
    if (placer.cell && b.solid) stepAside(t);
    ruins?.over(t);
    events.push({ type: 'put', id: t.id, text: `摆好了${b.name}` });
    return t;
  }
  function steep(b,place) {
    const h=b.span[0]/2, x=Math.cos(place.yaw)*h, z=-Math.sin(place.yaw)*h;
    const [p,q]=[1,-1].map(k=>gy(place.at[0]+x*k,place.at[2]+z*k));
    return Math.max(Math.abs(p-q),Math.abs(p-place.at[1]),Math.abs(q-place.at[1]))>STEEP ? '坡太陡，墙立不稳' : null;
  }
  // Whoever of ours stands where something was just built is moved to its inner side.
  function stepAside(t) {
    const f=footOf(t.def), [w,d]=t.def.span || [2*f,2*f], yaw=t.yaw || 0;
    for(const a of [C.hero,...C.allies]) {
      const p=a.ch.feet, r=a.ch.T.radius;
      if(a.gone || edgeDistance(p,t.at,[w,d],yaw)>r+.05)continue;
      const long=w>=d, n=long?[Math.sin(yaw),Math.cos(yaw)]:[Math.cos(yaw),-Math.sin(yaw)];
      const inner=n[0]*(guard.at[0]-t.at[0])+n[1]*(guard.at[2]-t.at[2])<0?-1:1;
      const k=inner*(Math.min(w,d)/2+r+.12)-((p[0]-t.at[0])*n[0]+(p[2]-t.at[2])*n[1]);
      const x=p[0]+n[0]*k, z=p[2]+n[1]*k;
      a.ch.teleport([x,gy(x,z)+.05,z],a.ch.yaw);
    }
  }
  // Two points make a run: every edge between them along the longer way.
  function rowFrom(from,to,def) {
    const c=placer.cell, dx=to[0]-from[0], dz=to[2]-from[2], x=Math.abs(dx)>=Math.abs(dz);
    const n=Math.round(Math.abs(x?dx:dz)/c), way=Math.sign(x?dx:dz);
    const end=x?[from[0]+way*n*c,0,from[2]]:[from[0],0,from[2]+way*n*c];
    const places=Array.from({length:n},(_,i)=>{
      const k=way*(i+.5)*c, at=x?[from[0]+k,0,from[2]]:[from[0],0,from[2]+k];
      at[1]=gy(at[0],at[2]);
      return placer.whereFor(at,0,def);
    }).filter(p=>p && !tooFar(def,p) && !steep(def,p));
    return {end:[end[0],gy(end[0],end[2]),end[2]],places,n,yaw:x?0:Math.PI/2};
  }
  function layRow(place) {
    const {def}=moving.t;
    if(!moving.from){moving.from=[...place.at];return;}
    const q=placer.putRow(def,place.row || []);
    if(!q.ok)return q.why[0];
    for(const t of q.things){
      Object.assign(t,{cool:0,hitT:0,aim:0,shotT:0});
      lightUp(t);stepAside(t);ruins?.over(t);
    }
    (moving.done||=[]).push({from:moving.from,ids:q.things.map(t=>t.id)});
    moving.from=[...place.end];
    events.push({type:'put',id:q.things[0].id,text:def.name+' '+q.n+' 段'+
      (q.short?' · 钱不够，还差 '+q.short+' 段':q.skipped?' · '+q.skipped+' 段立不下':'')});
  }
  // A slip of the finger costs nothing: the last run comes back whole.
  function undoRow() {
    const last=moving.done?.pop();
    if(!last){moving.from=null;return;}
    for(const id of last.ids){
      const t=placer.things.get(id);
      if(!t)continue;
      deactivate(t);placer.drop(id);purse.earn(t.paid,t.base.id);
    }
    moving.from=last.from;
  }

  // Only standing structures on this battlefield cross a dawn. Definitions and
  // tree bonuses come from this map. Materials never inflate resale value.
  if (L.keepPosts && Array.isArray(world.kept().forts)) for (const row of world.kept().forts) {
    if (!row || typeof row !== 'object') continue;
    if (row.ruin) { ruins?.load(row); continue; }
    const p = posts.find(p => p.id === row.spot), b = builds.get(row.kind);
    // (what was put before the camp had squares stays where it was)
    const place = p ? placeOf(p) : !row.spot && L.free && Array.isArray(row.at) && row.at.length === 3 &&
      row.at.every(Number.isFinite) ? placer.cell ? { at:[...row.at], spot:null, name:'空地' } : placer.whereFor(row.at, 0) : null;
    if (!place || !b) continue;
    // What an older save put where the houses are now: its price back.
    if (level.homes?.plots.some(h => {
      const x=place.at[0]-h.at[0], z=place.at[2]-h.at[1], c=Math.cos(h.yaw||0), k=Math.sin(h.yaw||0);
      return Math.abs(x*c-z*k)<4.1 && Math.abs(x*k+z*c)<3;
    })) {
      purse.earn(Number.isFinite(row.paid) ? Math.max(0,row.paid) : b.cost || 0,b.id); continue;
    }
    // A tile rebuilt without yesterday's obstacles can report a slightly
    // different floor. Preserve a verified placement on the same terrain.
    if (!p && level.waves?.watch?.regroup && Math.abs(row.at[1]-place.at[1])<.2)
      place.at[1]=row.at[1];
    if (b.span) place.yaw=Number.isFinite(row.yaw) ? row.yaw : 0;
    const { thing: t } = placer.put(b, place, { restoring: true });
    if (!t) continue;
    for (let i = 0; i < row.lv && i < (b.upgrades?.length || 0); i++) {
      const k = placer.waysOf(t).findIndex((x, index) => (x.name || index) === row.way);
      if (!placer.upgrade(t.id, Math.max(0,k), { restoring: true }).ok) break;
    }
    if (calendar && row.hp>0)t.hp=Math.min(row.hp,t.hpMax);
    if (Number.isFinite(row.paid)) t.paid = Math.min(t.paid, Math.max(0, row.paid));
    Object.assign(t, { cool: 0, hitT: 0, aim: 0, shotT: 0 });
    lightUp(t);
  }
  // Walls are looked at together: a map changed since may leave no way in.
  if(placer.routeIssue())for(const t of [...placer.things.values()].filter(t=>t.def.edge && !t.def.gate).reverse()){
    deactivate(t);placer.drop(t.id);purse.earn(t.paid,t.base.id);
    if(!placer.routeIssue())break;
  }
  // The world's queries know our people from the start (a wall may be laid at once).
  const ours=()=>{if(placer.cell)for(const a of [C.hero,...C.allies])if(a.ch.collider)C.phys.befriend(a.ch.collider);};
  ours();
  const arranging=()=>level.waves?.watch?.regroup && L.free && !lost && (waves?.waitingForCall() || waves?.intermission);
  const buildable=b=>!arranging() || finished() ? '战前或波间才能建造' :
    put().some(t=>t.base.id===b.id) ? '已经建过了' : b.cost>wallet() ? '金币不足' : null;
  const tooFar=(b,place)=>(b.recipes || b.bed || b.edge) && (!place?.at || hyp(place.at[0]-guard.at[0],place.at[2]-guard.at[2])>camp.radius)
    ? '请建在营火周围 '+camp.radius+' 米内' : null;
  let requested=null;
  const industry=camp ? createIndustry({
    plan:camp,world,placed:put,canBuild:arranging,buildable,now:()=>clock,
    worker:id=>sources.find(m=>m.worker)?.worker(id) || null,
    resting:()=>!lost && !!(arranging() || (waves?.held && waves.canExplore())),
    cleared:()=>waves?.intermission || waves?.held ? waves.readout().wave : 0,
    locate(id){
      const b=camp.builds.find(b=>b.id===id);
      if(!b || buildable(b) || moving || picking)return false;
      moving={t:{def:b},freshBuild:true,yaw:0};
      return true;
    },
    upgrade(id){
      const t=put().find(t=>t.base.id===id && t.base.recipes);
      if(!arranging() || !t)return '战前或波间才能扩建';
      const r=placer.upgrade(t.id);
      if(!r.ok)return r.why[0];
      lightUp(t);
    },
  }) : null;
  const turn=yaw=>((yaw || 0)+quarter)%(Math.PI*2);
  function relocate(place) {
    if (!moving || !arranging()) return;
    const {t,yaw}=moving;
    const why=tooFar(t.def,place);
    if(why)return why;
    if(moving.row)return layRow(place);
    if(moving.freshBuild){
      if(putAt(t.def.edge?place:{...place,yaw},t.def))moving=null;
      return;
    }
    const r=moving.fresh ? placer.station(t.unit,place) : placer.move(t,{...place,yaw});
    if (!r.ok) return r.why[0];
    if(t.unit) events.push({type:'station',id:t.unit.id,text:t.unit.name+'驻守'+place.name});
    else {lightUp(t);ruins?.over(t);}
    moving=null;
  }
  function markOf(t) {
    return t?.def.span ? { span:t.def.span,yaw:t.yaw } : {};
  }
  // While the menu is open the world waits. Check actual footprints and
  // paths once here. put/upgrade/station recheck before any money changes hands.
  function inspect(actions, builds, units) {
    if (!campaign) return {};
    const incoming = waves?.incoming;
    const ids = incoming || new Set(walkers.filter(up).map(f => f.lane.id));
    const lanesShown = [...lanes.values()].filter(l => ids.has(l.id));
    return { deployment: inspectPost({ site: picking, actions, builds, units, placer, gold: wallet(),
      bag: world.bag, stock, lanes: lanesShown, guard, stop: (guard.r || N.guardR) + 0.5,
      incoming: !!incoming, posts, supplyPlace, tooFar, arrange:arranging() }) };
  }
  function raise(r){
    if(!arranging())return events.push({type:'cannot',text:'敌人还在，打退了再重建'});
    const t=ruins.raise(r);
    if(typeof t==='string')return events.push({type:t.includes('金')?'poor':'cannot',text:t});
    events.push({type:'put',id:t.id,text:t.def.name+'重新立起来了'});
  }
  /** Everything put back at once: what fell, and what is hurt. */
  function restore(){
    const r=ruins.restore();
    const text=r.why || [r.n?'重建 '+r.n+' 处 · '+r.spent+' 金':'',r.mended?'修好 '+r.mended+' 处':'',r.left?'还有 '+r.left+' 处'+(r.stuck || '金币不够'):''].filter(Boolean).join('，') || '没有要修的';
    events.push({type:r.n || r.mended?'put':'poor',text});
    return text;
  }
  let recorded = false;
  return {
    ruins,restore,
    industry,pressure,
    upkeep:createUpkeep({guard,world,put,level,ruins,restore,free:()=>!lost && !!(waves?.waitingForCall() || waves?.intermission || waves?.aftermath),
      rehearse:()=>!!(level.modes?.battle && siege && waves?.waitingForCall())}),
    ranks:siege?.ranks,fortRows,get durability(){return guard.hp;},
    garrison:()=>[...placer.things.values()].filter(t=>t.unit).map(t=>[t.unit.id,t.spot || [...t.at]]),
    summary:()=>industry?.summary() || [],
    look(yaw){looking=yaw;},
    visitSite(){const id=requested;requested=null;return id;},
    /** What everything standing in the camp adds up to (a nest's beds, its rounds). */
    sum: (key) => [...placer.things.values()].reduce((n, t) => n + (Number(t.def?.[key]) || 0), 0),
    /** What needs mending nearest `at` and not in `taken`: for a companion on its rounds. The fire too, when no one is at it. */
    mendable(at,taken=[],about=null){
      if(!mend || lost)return null;
      let best=null,near=Infinity;
      const all=[...placer.things.values()];
      if(!fighting() && !this.upkeep?.ruined)all.push(guard);
      for(const t of all)if(hurtHere(t) && !taken.includes(t) && (!about || hyp(t.at[0]-about.at[0],t.at[2]-about.at[2])<=about.r)){
        const d=hyp(t.at[0]-at[0],t.at[2]-at[2]);if(d<near){near=d;best=t;}
      }
      return best && {t:best,at:best.at,name:best.def?.name || guard.name,r:best.def?.span?Math.max(...best.def.span)/2:best===guard?guard.r || N.guardR:footOf(best.def)};
    },
    /** A companion at it, for so many seconds of the camp's time. Whether that finished it. */
    mendBy(t,seconds,by){return !!mend && hurtHere(t) && mendBy(t,seconds,mend.pet,by);},
    get mending(){return patching;},
    /** All that stands here and can be hurt: the fire, what was put, the manned posts. */
    standing:()=>lost ? works() : [guard,...works()],
    /** What the whole camp is for. */
    get heart(){return guard;},
    events, seen, shotDmg, placements: put, routeIssue: placer.routeIssue,
    get moving() {return moving;},
    get canDispatch() {return !!arranging() && !finished();},
    dispatch(id) {
      if (!this.canDispatch || picking) return false;
      const old=placer.things.get('unit:'+id);
      const unit=old?.unit || available().find(u=>u.id===id);
      if(!unit)return false;
      // Keep the original assignment until a new, legal destination is chosen.
      moving={t:old || {unit,def:stationDef(unit)},fresh:!old,yaw:0};
      return true;
    },
    get marked() {return marked;},
    get intercept() {return intercept;},
    withdraw() {
      if (routed || lost) return;
      routed = true;
      const left = walkers.filter(up);
      for (const f of left) f.act = null;
      if (left.length) events.push({ type: 'rout', n: left.length, text: '天亮了，剩下的敌人退了' });
    },
    get threats() {return walkers.filter(visibleThreat);},
    // Only expose the visible walkers, not future spawns or hidden scouts.
    eachWalker(visit) {
      for(const f of walkers) if(visibleThreat(f) && !react.has(f,'flies'))visit(f);
    },
    order(key,place) {
      if (key==='cancel') { moving=null; return; }
      if (key==='focus' || key==='intercept') {
        const threat=place && walkers.includes(place) && visibleThreat(place) ? place : null;
        if(key==='intercept' && (!siege?.ranks.orders || (place && !threat)))return;
        marked=threat;
        intercept=key==='intercept'?threat:null;
        return marked ? '射程内优先攻击 · '+marked.name : '已恢复自主射击';
      }
      if (moving) {
        if (key==='back' && moving.row) { undoRow(); return; }
        if (key==='turn') moving.yaw=turn(moving.yaw);
        if (key==='land') return relocate(place);
        return;
      }
      if (!picking || picking.confirm || finished()) return;
      const t=picking.thing;
      if (key==='move' && t && !t.unit && !t.def.edge && arranging()) {
        moving={ t, yaw:t.yaw || 0 };
        picking=null;
      } else if (key==='turn') {
        if (t) {
          if (!arranging() || !t.def.span || t.def.edge) return;
          const r=placer.move(t,{...t,yaw:turn(t.yaw)});
          if (!r.ok) return r.why[0];
          lightUp(t);
        } else picking.place.yaw=turn(picking.place.yaw);
        picking.turned=true;
        picking.menu=null;
      }
    },
    get canPointLater() { return posts.length > 0 && sources.length > 0; },
    // The opening notice and the persistent control describe the same places
    // as targets() and ground(). An occupied post no longer has a ring.
    pointHint() {
      if (finished()) return '';
      if(moving?.row)return moving.from ? '点另一头 · 拉一道'+moving.t.def.name : '点一下 · '+moving.t.def.name+'从哪起';
      if(moving?.freshBuild)return '选址建造 · '+moving.t.def.name+' '+moving.t.def.cost+' 金';
      if (moving) return moving.t.unit ? '给'+moving.t.def.name+'选驻守位置' : '点新位置放下'+moving.t.def.name;
      if (canFill()) {
        if (L.free) return '点空地' + action + (L.showApproach && waves?.incoming?.size ? ' · 红箭头为下波来向' : '');
        if (posts.some(p => !placer.onSpot(p.id))) return '点金圈' + action;
      }
      if (!builds.size) return placer.things.size ? '点驻守的伙伴可召回' : '';
      return placer.things.size ? '点已有防御查看' : '';
    },
    phaseHint(phase, mode) {
      if (phase !== 'prep') return '';
      const where = mode === 'top' ? this.pointHint()
        : posts.length && canFill() ? '走近金圈' + action : '';
      if (!builds.size) {
        const hint = !sources.length ? '亲自迎战' : canFill() ? '切到俯视派驻伙伴'
          : placer.things.size ? '伙伴已驻守，可从伙伴菜单召回' : '收服伙伴后可以派驻';
        return ['守住' + (guard.name || '据点'), where || hint].join('　');
      }
      return [`塔防 · 守住${guard.name || '据点'}`, where].filter(Boolean).join('　');
    },
    get lost() { return !!lost; },
    join(mods) {
      sources = mods.filter(m=>m.deployables);
      waves = mods.find(m=>m.id==='waves');
      field = mods.find(m=>m.id==='field');
      party = mods.find(m=>m.id==='pets');
      supplyPlace = mods.find(m=>m.supplyPlace)?.supplyPlace;
      if(calendar){
        const old=world.kept().garrison;
        if(Array.isArray(old))for(const entry of old){
          if(Array.isArray(entry) && entry[1]?.length===3 && entry[1].every?.(Number.isFinite))
            this.station(entry[0],entry[1],true);
        }
      }
    },
    station(id, dest, quiet = false) {
      const p = posts.find((q) => q.id === dest);
      const place = p ? placeOf(p) : Array.isArray(dest) && L.free ? placer.whereFor(dest, 0, { occupant: true }) : null;
      return send(place, available().find((u) => u.id === id),quiet);
    },
    step(dt, intent = {}) {
      events.length = 0;
      if (impacts.length) { events.push(...impacts); impacts.length = 0; }
      if (!arranging()) moving=null;
      if (marked && (!visibleThreat(marked) || lost)) marked=intercept=null;
      if (lost || waves?.spectating) picking=null;
      if (lost) return;
      if(intent.talkPressed && !picking && !waves?.spectating) {
        const target=nearPost();
        if(target?.ruin)raise(target);
        else if(canBeat(target))beat(target);
        else if(canMend(target) && patching!==target)handsOn(target);
        else if(target?.base && fighting()){
          industry.repair(C.hero,target,events);
        }else if(target?.def?.bed)rest(target);
        else if(target?.base?.recipes)requested=target.base.id;
        else if(target?.def)picking={thing:target};
        else if(target)open(placeOf(target));
      }
      stepMend(dt);
      clock += dt;
      guard.hitT = Math.max(0, guard.hitT - dt);
      // pay for what the hero or a thing put brought down
      for (const f of C.foes) {
        if (!f.def.worth || f.paid || f.burst || f.dormant || f.gone || f.hp > 0 || !world) continue;
        f.paid = true; world.state.wallet.gold += f.def.worth; world.emit('earned', { gold: f.def.worth, by: f.id });
      }
      // The last tower shot can have landed at the end of the previous step.
      // Pay for it once before closing the line on victory.
      if (finished()) {
        if (L.keepPosts && waves?.held && !recorded && !lost) {
          world.kept().forts = fortRows();
          recorded = true;
        }
        picking = null; return;
      }
      siege?.step();
      for (const f of walkers) {
        // The ratchet holds through light hit-stop. A broken crew, hard
        // stagger or elemental stun can still interrupt a loaded engine.
        if(f.act || f.dazed || (f.freeze && !['battery','mortar'].includes(f.squadRole)))f.siegeDraw=0;
        stepWalker(f, dt);
      }
      reservations.clear();
      for (const ar of C.arrows) if (ar.anticipated && ar.stuck < 0) {
        const f = ar.anticipated;
        reservations.set(f,(reservations.get(f) || 0) + shotDmg(ar.spec,f));
      }
      for(const b of batteries)if(b.hp>0)crew(b,dt);
      // A gate lifts for whoever of ours comes near. A raider finds it shut.
      ours();
      if(placer.cell)for(const g of placer.things.values())if(g.def?.gate){
        const want=[C.hero,...C.allies].some(a=>activeActor(a) && edgeDistance(a.ch.feet,g.at,g.def.span,g.yaw)<1.5)?1:0;
        g.open=Math.max(0,Math.min(1,(g.open || 0)+(want?dt/.28:-dt/.5)));
        const body=C.phys?.info?.get(g.collider?.handle);if(body)body.open=g.open>.5; // a shot goes out under the lifted leaf
      }
      for (const b of put()) if(!b.def.edge) stepBuild(b, dt); else b.hitT = Math.max(0, b.hitT - dt);
      industry?.grow?.(dt*(waves?.pace ?? 1),C.hero,events);
      if(industry?.hasOrders && fighting())
        industry.support(waves.readout().wave,C,works(),events,field);
      if (own) react.step(dt);
    },
    /** The posts and the things put anywhere, to be pointed at from above (modes.js): each says what pointing does. */
    targets() {
      if (finished()) return [];
      const empty=canFill();
      const shown=posts.filter(p=>placer.onSpot(p.id) || (empty && availablePost(p)));
      const out = shown.map((p) => { const t = placer.onSpot(p.id); return { id: p.id, at: p.at, name: p.name || '布防位', word: t ? t.def.name : action, ...markOf(t),
        ...(L.free ? { pickRadius: t ? Math.max(.68, footOf(t.def)) : .98 } : {}) }; });
      if(ruins && arranging() && !moving)for(const r of ruins.list())out.push({id:r.id,at:r.at,name:r.name+'的废墟',word:'重建 '+ruins.cost(r)+' 金',...markOf(r),pickRadius:Math.max(.68,footOf(r.def))});
      for (const t of placer.things.values()) if (!t.spot) out.push({ id: t.id, at: t.at, name: t.def.name, word: t.def.name, ...markOf(t), pickRadius: Math.max(.68, footOf(t.def)) });
      if(moving?.t.def.edge)return [];
      return moving ? out.filter(p=>posts.some(s=>s.id===p.id) && !placer.onSpot(p.id)) : out;
    },
    /** Pointed at from above: what F at it does (what to put, or what to do with the thing there). */
    point(id) {
      if (finished() || picking) return;
      const r = ruins?.get(id); if (r) { picking = { ruin: r }; return; }
      const p = posts.find((q) => q.id === id); if (p) return open(placeOf(p));
      const t = placer.things.get(id); if (t) picking = { thing: t };
    },
    // where things go anywhere (line.free): the ground itself is pointed at too (modes.js groundTargetOf)
    ...(L.free ? {
      /** A piece of ground under the pointer, from above: where a thing would stand, and can one (why not). */
      ground(at, target) {
        if (finished() || (!moving && !canFill())) return null;
        const post=target && posts.find(p=>p.id===target.id);
        if(moving?.row) {
          const {def}=moving.t, at0=placer.corner(at);
          at0[1]=gy(at0[0],at0[2]);
          if(!moving.from){
            const why=tooFar(def,{at:at0});
            return {at:at0,ok:!why,word:why || '从这里起',r:.55};
          }
          const r=rowFrom(moving.from,at0,def);
          if(!r.n)return {at:at0,ok:false,word:'点另一头',r:.55};
          const q=placer.quoteRow(def,r.places), [a,b]=[moving.from,r.end];
          return {at:[(a[0]+b[0])/2,gy((a[0]+b[0])/2,(a[2]+b[2])/2),(a[2]+b[2])/2],end:r.end,row:r.places,yaw:r.yaw,
            span:[r.n*placer.cell,def.span[1]],ok:q.ok,word:q.ok ? q.n+' 段 '+q.cost+' 金'+(q.short?' · 还差 '+q.short+' 段的钱':'') : q.why[0]};
        }
        const place = post ? placeOf(post) : placer.whereFor(at, 0, moving?.t.def);
        if (moving) {
          const {t}=moving;
          if(!place)return null;
          const yaw=place.yaw ?? moving.yaw;
          const issue=tooFar(t.def,place) || (t.def.edge && steep(t.def,place));
          const c=issue?{ok:false,why:[issue]}:placer.can(t.def,{...place,yaw},{pay:false,moving:moving.freshBuild?null:t,preview:true});
          return { ...place, yaw, span:t.def.span, r:footOf(t.def), reach:t.unit?.range ?? t.def.support?.radius ?? t.def.shoots?.r, ok:c.ok, word:c.ok?(t.unit?'派驻':'放下')+t.def.name:c.why[0] };
        }
        let foot = PLACE.foot;
        if (campaign) {
          foot = Infinity;
          for (const b of choices) if (unlocked(b)) foot = Math.min(foot, footOf(b));
          for (const m of sources) foot = Math.min(foot, m.deploymentFoot?.() ?? PLACE.foot);
        }
        const c = placer.can({ name: '', cost: 0, foot }, place, { pay: false });
        if(!c.ok && campaign && choices.some(b=>b.span && unlocked(b) &&
          [0,1,2,3].some(k=>placer.can(b,{...place,yaw:k*Math.PI/4},{pay:false,preview:true}).ok))) {
          c.ok=true;
        }
        return { at: place?.at || at, ...(placer.cell && c.ok ? { span:[placer.cell-.24,placer.cell-.24],yaw:0,square:true } : {}), ok: c.ok, word: c.ok ? (builds.size ? '在这里摆' : action) : c.why[0], r: foot + PLACE.gap };
      },
      /** That ground pointed at: what to put there opens. */
      pointGround(at) { if (!lost && !picking) { const place = placer.whereFor(at, 0); if (place) open(place); } },
    } : {}),
    /** A choice open (the game waits): { title, options: [{ name, text }] } or null (main.js, hud.js). */
    choice() {
      if (!picking) return null;
      if (picking.menu) return picking.menu;
      if (picking.ruin) {
        const r=picking.ruin, q=ruins.quote(), price=ruins.cost(r);
        return { title: r.name+'的废墟（有 '+wallet()+' 金）', about:'等级还在 · 重建只要原价的一小部分'+(world.state.stats.truce?'，战败后再减半':''), options: [
          { name:'重建　'+price+' 金', text:price>wallet()?'还差 '+(price-wallet())+' 金':'立刻站起来', short:price>wallet() },
          { name:'一键复原　'+q.cost+' 金', text:'重建 '+q.n+'/'+q.all+' 处'+(q.hurt?'，顺手修好 '+q.hurt+' 处':''), short:!q.n && !q.hurt },
          { name:'清走', text:'腾出地方，不要了' } ], skip:'先放着' };
      }
      if (picking.thing) {
        const t = picking.thing;
        if (t.unit) return { title: t.unit.name+' · '+t.name+'驻守中', about:t.unit.about, options: [
          { name:'召回',text:'回到身边战斗，腾出位置',model:t.unit.model },
          ...(this.canDispatch?[{name:'更换哨位',text:'选好新位置再离开这里'}]:[])
        ], skip:'继续驻守' };
        const improve = campaign;
        const actions=menu(t);
        const about=actions.some(o=>o.fork) ? '金币或材料任选其一 · 分岔路线选定后不可更换' : '';
        const card = { ...inspect(actions), ...(improve ? {fort:true,about} : {}), title: `${t.def.name}（${t.lv + 1} 级，血 ${Math.ceil(t.hp)}/${t.hpMax}）：做什么（有 ${wallet()} 金）`,
          options: actions.map((o) => ({
            ...(improve ? {mark:o.material?'ore':o.do==='upgrade'?'coin':'sell',
              short:o.material ? world.bag.count(stock.item)<stock.n : o.cost>wallet()} : {}),
            name: o.material ? o.name : o.cost ? `${o.name}　${o.cost} 金` : `${o.name}　退 ${o.back} 金`, text: o.do === 'upgrade' ? `${o.fork && !improve ? '选了就定了，另一条路不能再走。' : ''}${o.about}` : '' })), skip: '先不动' };
        if (campaign) picking.menu = card;
        return card;
      }
      if (!builds.size) return { title: picking.place.name + ' · 派谁驻守', options:
        available().map(u => ({ name: u.name, text: u.about })), skip: '暂不派驻' };
      const bs = offer(), us = available();
      const card = { ...inspect(null, bs, us), fort: true, title: `${picking.place.name} · 摆什么（有 ${wallet()} 金）`, options: [
        ...bs.map((b) => ({ mark: fortMark(b),
          short: wallet() < b.cost || !!(b.contract && !world.bag.count(b.contract)), name: `${b.name}　${b.cost} 金`, text: b.contract ? world.bag.def(b.contract).name + ' ×' + world.bag.count(b.contract) + ' · ' + b.about : b.about || '' })),
        ...us.map((u) => ({ mark:'paw', name: `派${u.name}驻守`, text: u.about })),
      ], skip: '先不摆' };
      if (campaign) picking.menu = card;
      return card;
    },
    choose(i) {
      const pk = picking; if (!pk || finished()) return;
      if (pk.ruin) {
        picking=null;
        if(i===0)raise(pk.ruin); else if(i===1)restore(); else if(i===2)ruins.clear(pk.ruin.id);
        return;
      }
      // Invalid keyboard actions keep the location, including the cheaper alternatives.
      if (campaign && !pk.direct) {
        if (!Number.isInteger(i) || i < 0 || i >= this.choice().options.length) return;
        const plan = pk.menu?.deployment;
        if (pk.confirm && plan?.remove?.i !== i) return;
        if (plan?.remove?.i === i && !pk.confirm) {
          pk.confirm = true; pk.menu = null; return;
        }
        if (plan?.rows.some(r => r.pay.some(p => p.i === i && p.reason))) {
          return;
        }
      }
      picking = null;
      if (pk.thing) {
        const t = pk.thing;
        if (t.unit && i===1 && this.canDispatch) return {deploy:t.unit.id};
        const o = menu(t)[i]; if (!o) return;
        if (t.unit) { t.unit.recall(); events.push({ type: 'recall', id: t.unit.id, text: `${t.unit.name}回到身边` }); return; }
        if (o.row) {
          if (o.cost>wallet()) { events.push({type:'poor',text:'要 '+o.cost+' 金，还差 '+(o.cost-wallet())+' 金'}); return; }
          for (const w of o.row) if (placer.upgrade(w.id).ok) lightUp(w);
          events.push({ type:'upgraded', id:t.id, lv:t.lv, text:t.def.name+' '+o.row.length+' 段' });
          return;
        }
        if (o.do === 'upgrade') {
          const r = placer.upgrade(t.id, o.way || 0, o.material ? { material: () => world.bag.take(stock.item, stock.n) } : undefined);
          if (!r.ok) { events.push({ type: 'poor', text: r.why[0] }); return; }
          lightUp(t); events.push({ type: 'upgraded', id: t.id, lv: t.lv, way: o.fork ? t.way : null, text: `${t.def.name}升到 ${t.lv + 1} 级` });
        } else { deactivate(t); const back = placer.remove(t.id); events.push({ type: 'removed', id: t.id, text: `拆了${t.def.name}，退回 ${back} 金` }); }
        return;
      }
      const options = offer(); const b = options[i];
      if (b?.edge) moving={t:{def:b},freshBuild:true,yaw:0,row:!b.gate};
      else if (b) putAt(pk.place, b); else send(pk.place, available()[i - options.length]);
    },
    cancel() { picking = null; },
    /** Put a thing on a post at once (the tests, the headless player): true when it stood. */
    build(postId, buildId) { const p = posts.find((q) => q.id === postId); const b = builds.get(buildId); return !!(p && b && putAt(placeOf(p), b)); },
    /** Put a thing on a piece of ground at once (free lines): the thing, or null (what was wrong is in events). */
    buildAt(at, buildId) { const b = builds.get(buildId); const place = placer.whereFor(at, 0, b); return b && place ? putAt(place, b) : null; },
    /** A run of wall from one corner to another at once: how many stood, or why not. */
    wallRow(from, to, buildId) {
      const def=builds.get(buildId), r=rowFrom(placer.corner(from),placer.corner(to),def), keep=moving;
      moving={t:{def},row:true,from:placer.corner(from)};
      const why=layRow({end:r.end,row:r.places});
      moving=keep;
      return why || r.places.length;
    },
    /** Make a thing better, take it away (the tests, the headless player). */
    upgrade(id, way = 0) { const t = placer.things.get(id); if (!t) return false; const i = menu(t).findIndex((o) => o.do === 'upgrade' && !o.material && (o.way || 0) === way); if (i < 0) return false; const lv = t.lv; picking = { thing: t, direct: true }; this.choose(i); return t.lv > lv; },
    remove(id) { const t = placer.things.get(id); if (!t || t.unit || finished()) return false; picking = { thing: t, direct: true }; this.choose(menu(t).findIndex((o) => o.do === 'remove')); return true; },
    placer,
    reach() { const p=nearPost(); return p ? distanceTo(p) : Infinity; },
    act() {
      const p=nearPost();
      if(p?.ruin)return '重建'+p.name+' · '+ruins.cost(p)+' 金';
      if(canBeat(p))return '擂鼓 · 出击';
      if(canMend(p) && patching!==p)return '修'+p.def.name;
      if(p?.base && fighting())return canPatch(p)?'抢修'+p.def.name+' · '+world.bag.def(camp.repair.item).name+'×1':'正在修'+p.def.name;
      if(p?.def?.bed)return '睡一觉';
      if(p?.def)return (p.base?.recipes?'经营':'查看')+p.def.name;
      return p && !placer.onSpot(p.id) ? action : '看看';
    },
    spot() { const p = nearPost(); return p ? { at: p.at, h: 1.2 } : null; },
    next() { return lost; },
    reset() {},
    shapes() {
      const ruined=!!this.upkeep?.ruined || !!(calendar && lost);
      const out = [{id:ruined?'hearth-ruin':'guard',type:'parts',at:guard.at,
        parts:ruined?guard.upkeep.ruins:guard.parts || DEFAULT_GUARD,hp:guard.hp,hpMax:guard.hpMax,hit:guard.hitT>0,lit:!ruined}];
      if(this.upkeep && !ruined)for(let i=0;i<this.upkeep.tier;i++){
        const parts=guard.upkeep.tiers[i].parts;
        if(parts?.length)out.push({id:'guard-trim-'+i,type:'parts',at:guard.at,parts});
      }
      if (canFill() && !finished() && !(camp && fighting())) for (const p of posts)
        if (!placer.onSpot(p.id) && availablePost(p)) out.push({ id: `post:${p.id}`, type: 'post', at: p.at,
        ...(level.waves?.watch?.regroup ? { guide:!!(waves?.waitingForCall() || waves?.intermission) } : {}) });
      if (placer.cell && arranging()) out.push({ id:'lattice', type:'lattice', at:guard.at, cell:placer.cell, frame:camp.frame, reach:camp.radius,
        mark:moving?.row && moving.from || null });
      for (const t of works()) if(t.def.edge && !t.def.gate) out.push({ id:t.id, type:'rampart', at:t.at, yaw:t.yaw, parts:t.def.parts,
        wear:1-t.hp/t.hpMax, hit:t.hitT>0 });
      else if(t.def.gate) out.push({ id:t.id, type:'parts', at:t.at, yaw:t.yaw, parts:t.def.parts, hp:t.hp, hpMax:t.hpMax, hit:t.hitT>0,
        recent:recent(t), open:t.open || 0 });
      else out.push({ id: t.id, type: 'parts', ...(t.manned!=null ? {crewed:t.manned}:{} ), at: t.at, ...markOf(t), parts: t.def.parts || DEFAULT_PUT[PROPS.find((k) => t.def[k])], hp: t.hp, hpMax: t.hpMax, hit: t.hitT > 0, aim: t.aim, lit: !!t.def.fire,
        recent:recent(t) || t.mendAt!=null && clock-t.mendAt<.6, ranged: !!t.def.shoots && !t.def.shoots.lob, ...(t.def.arm?{arm:t.def.arm,swing:swingOf(t)}:{}), hire: !!t.def.contract,
        ...(campaign && t.def.shoots?.muzzle ? {muzzle:t.def.shoots.muzzle,
          load:1-Math.max(0,Math.min(1,t.cool/t.def.shoots.every))} : {}),
        reach: t.def.spikes ? 0 : t.def.nurse?.r || t.def.slows?.r || t.def.fire?.r || (!campaign && t === picking?.thing ? t.def.shoots?.r : 0),
        glow:t.released==null ? 0 : Math.max(0,1-(clock-t.released)/.46),
        ...(t.def.deck ? {deck:t.def.deck} : {}),
        ...(camp && t===picking?.thing ? {picked:true} : {}), ...(camp && fighting() && (t.def.slows || t.def.fire) && !t.def.spikes &&
          C.foes.some(f=>up(f) && near(t.at,f,t.def.slows?.r || t.def.fire.r)) ? {busy:true} : {}),
        frost: !!t.def.slows && !t.def.spikes, flash: t.shotT / .15, pierced: !!t.def.shoots?.pierce,
        rank: t.lv });
      if(ruins)out.push(...ruins.shapes());
      // What a bench has ready lies on it, to be seen from across the yard (picked up by walking by).
      for (const t of put()) { const g=t.def.grows, held=g && industry?.held(t.base.id)?.n; if (held) for (let i=0;i<Math.min(held,3);i++) {
        const a=(t.yaw || 0)+(i-1)*.62, r=footOf(t.def)+.2;
        out.push({ id:t.id+':ware'+i, type:'parts', at:[t.at[0]+Math.sin(a)*r,t.at[1],t.at[2]+Math.cos(a)*r], yaw:a, parts:t.base.grows?.ware || WARE, hp:1, hpMax:1 });
      } }
      return out;
    },
    readout() { return { ...(batteries.length?{batteries:batteries.map(b=>({id:b.id,hp:b.hp,manned:b.manned,at:b.at}))}:{}),guard: { hp: guard.hp, hpMax: guard.hpMax }, put: put().map((b) => ({ id: b.id, kind: b.base.id, lv: b.lv, way: b.way ?? null, hp: b.hp, at: b.at, ...markOf(b) })), lost: !!lost, picking: picking ? (picking.thing?.id || picking.place.spot || 'ground') : null, walkers: walkers.map((f) => ({ id: f.id, up: up(f), li: f.li, grow: f.grow })) }; },
    text() { return lost ? '' : `${guard.name}：${Math.ceil(guard.hp)}/${guard.hpMax}`; },
    // the thing kept, on the player's status line: red when it is near out
    chips() { return lost || this.upkeep?.ruined ? [] : [{ id: 'guard', text: `${guard.name} ${Math.ceil(guard.hp)}/${guard.hpMax}`, tone: guard.hp < guard.hpMax * 0.35 ? 'alert' : guard.hp < guard.hpMax * 0.7 ? 'warn' : null }]; },
  };
}

// what a thing looks like when the game says nothing (plain parts; a game says its own: parts)
const DEFAULT_GUARD = [{ shape: 'cyl', size: [1.6, 0.5], at: [0, 0.25, 0], color: '#6d6a66' }, { shape: 'cone', size: [1, 1.2], at: [0, 1.1, 0], color: '#ff9a3c', role: 'flame' }];
const WARE = [{ shape: 'box', size: [.34, .22, .34], at: [0, .11, 0], color: '#8a5a38' }, { shape: 'ball', size: [.26], at: [0, .28, 0], color: '#ffc05f' }];
const DEFAULT_PUT = {
  shoots: [{ shape: 'box', size: [0.8, 1.4, 0.8], at: [0, 0.7, 0], color: '#7a5a3a' }, { shape: 'box', size: [0.2, 0.2, 1.1], at: [0, 1.55, 0], color: '#3a2c22', role: 'aim' }],
  fire: [{ shape: 'cyl', size: [0.9, 0.7], at: [0, 0.35, 0], color: '#4a4440' }, { shape: 'cone', size: [0.6, 0.8], at: [0, 1.1, 0], color: '#ff8a2a', role: 'flame' }],
  blocks: [{ shape: 'box', size: [2.6, 1.1, 0.25], at: [0, 0.55, 0], color: '#8a6a44' }],
  slows: [{ shape: 'cyl', size: [1.8, 0.08], at: [0, 0.04, 0], color: '#5b4a3a' }, { shape: 'box', size: [1.4, 0.1, 0.1], at: [0, 0.12, 0], color: '#2b2b2b' }],
};

export const MOD = {
  id: 'line', name: '守线',
  hang: { loop: 'run', verbs: ['fight', 'build'], moves: ['gold', 'held'], choice: '钱花在哪个布防位、摆什么', cost: '摆了这个就买不了那个；摆的东西会被啃坏', answer: '各种敌人各有各的走法：会飞的越过栅栏、扑火的被火引走、带盾的正面挡箭' },
  // from above (modes.js): its posts are pointed at; what of the level they need to work on a stage
  point: { kinds: ['post'], level: ['line'] },
  part: { group: 'play', stage: 'watch', needs: ['fight'], about: '敌人沿路进攻据点，自己可以迎战。建塔和摆路障由「防御设施」单独控制',
    show: { all: true, live: true, onMap: (s) => !!s.line,
      layout: (s) => ({ hold: s.waves?.at || s.line.guard.at, points: [s.line.guard.at, ...s.line.lanes.flatMap((l) => l.path)] }),
      mine: (p) => p.kind === 'post' || p.kind === 'spawner' || (p.kind === 'foe' && (p.lane || p.wave)),
      fields: (s) => ({ line: s.line, ...(s.waves ? { waves: s.waves } : {}) }) } },
  off: (spec) => { const { line, ...out } = spec; return { ...out, pieces: (spec.pieces || []).filter((p) => p.kind !== 'post').map((p) => (p.lane ? { ...p, lane: undefined } : p)) }; },
  uses: (level) => !!level.line,
  create: (ctx) => createLine(ctx),
  config: {
    about: '守线的手感：敌人离主角多近转过来打主角、雪团这类越滚越大的最大能到几倍、东西能摆在哪。', defaults: LINE, store: { levelKey: 'line' },
    fields: [
      { k: 'turn', name: '多近转身打人', type: 'number', min: 1, max: 10, step: 0.5, unit: ' 米' },
      { k: 'growMax', name: '最多长到', type: 'number', min: 1, max: 4, step: 0.1, unit: ' 倍' },
      { k: 'reactionGuard', name: '战斗后摇', type: 'choice', about: '缩短轻击后段，防止连续命中一直重置受击动作',
        options: [{ id: 'classic', name: '标准' }, { id: 'quick', name: '快速恢复' }],
        get: e => e.now.reactionGuard ? 'quick' : 'classic',
        set(e, v) { const l = e.write(); if (v === 'quick') l.reactionGuard = true; else delete l.reactionGuard; } },
      // where things can be put (place.js, SB.4): only on the posts, or on open ground too (the view from above points at it)
      { k: 'free', name: '能摆在哪', type: 'choice', about: '只能摆在布防位上，还是空地上也能摆（从上面看点地面就能摆；会堵死路的不让摆）',
        options: [{ id: 'posts', name: '只在布防位' }, { id: 'free', name: '空地也能摆' }],
        get: (e) => (e.now.free ? 'free' : 'posts'), set: (e, v) => { const l = e.write(); if (v === 'free') l.free = true; else delete l.free; } },
    ],
  },
};
