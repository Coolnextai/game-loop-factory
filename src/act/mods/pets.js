// Partners live in the world's crew. A unit may follow, focus on a target or hold a
// reservation made by the placer. Attacks land through combat.strike on both sides.
// A piece marked pet is recruitable. A fielded enemy of the same type has the same
// element and moves but falls normally, so a wave can always finish.
import { activeActor, activeFoe } from '../react.js';
import { PETS, cleanCrew, petStats, skillWords } from '../crew.js';
import { PET_COMPONENTS, TRAIL } from '../pet-config.js';
import { dirWord } from '../spawns.js';
import { CATCH } from './catch.js';

const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const near = (a, b, r) => dist(a.ch.feet, b.ch.feet) < r && Math.abs(a.ch.feet[1] - b.ch.feet[1]) < 4;
const center = (f) => [f.ch.feet[0], f.ch.feet[1] + f.ch.T.height * 0.55, f.ch.feet[2]];
const hide = (f) => { f.gone = true; f.ch.collider.setEnabled(false); };
const moveTo = (f, at) => { f.ch.teleport(at); f.ch.collider.setEnabled(true); f.dormant = f.gone = false; };
const rested = (f) => activeActor(f) && !f.asleep && !(f.dazed > 0);

export function createPets({ level, world, hero, combat, react, tune = {} }) {
  if (!world || !combat) throw new Error('伙伴需要战斗和世界');
  const cfg = { ...PETS, ...level.pets, ...tune };
  const kinds = cfg.kinds; const nameOf = (t) => level.foeKinds[t].name;
  const crew = cleanCrew(world.state.crew, kinds); world.state.crew = crew;
  const wild = combat.foes.filter((f) => f.pet);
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
    f.obscured = search && !inSight;
    if (!f.obscured) bearings.delete(f);
    if (f.obscured && combat.lock === f) combat.lock = null;
    return inSight;
  }
  const rivals = combat.foes.filter((f) => Object.hasOwn(kinds, f.type));
  const units = new Map(); const seen = new Set(crew.seen);
  const team = () => [...units.values()].filter((u) => u.record);
  const book = () => new Set(crew.roster.map((r) => r.type));
  const events = []; const pending = []; const flashes = new Map();
  let line = null; let waves = null; let page = null; let done = false; let tracking = null;
  const notice = (text) => pending.push({ type: 'command', text });
  const updateSeen = (type) => { if (!seen.has(type)) { seen.add(type); crew.seen.push(type); } };
  const here = (i) => [hero.feet[0] + Math.cos(i * 2.4) * 1.1, hero.feet[1], hero.feet[2] + Math.sin(i * 2.4) * 1.1];
  const stats = (u) => petStats(u.kind, u.record, cfg);
  function refresh(u, full = false) {
    const { hp } = stats(u);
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
    units.set(id, u); return u;
  }
  function enlist(record, at) {
    const u = reserve(record.id, record.type);
    u.record = record;
    refresh(u, true); moveTo(u.f, at || here(u.n));
    updateSeen(u.type);
  }
  for (const r of crew.roster) enlist(r);
  for (const f of wild) {
    if (units.has(f.id)) { hide(f); continue; }
    f.obscured = search;
    reserve(f.id, f.type);
  }
  function recruit(f) {
    const u = units.get(f.id);
    if (done || !u || u.record || u.type !== f.type || !f.pet || f.obscured || !activeFoe(f) || !react.has(f, 'catchable')
        || !(f.asleep || f.dazed > 0) || !near(combat.hero, f, CATCH.reach)) return false;
    const record = { id: f.id, type: f.type, xp: 0, training: 0, learned: [], skill: u.kind.skills[0].id };
    crew.roster.push(record); enlist(record, f.ch.feet);
    if (cfg.welcome === 'choose' && (!waves || waves.waitingForCall())) page = { id: f.id, joined: true };
    if (tracking === f.type) tracking = null;
    if (cfg.gift) { world.state.wallet.gold += cfg.gift; world.emit('earned', { gold: cfg.gift, by: 'catch' }); }
    return true;
  }
  function welcome(id) {
    const u = units.get(id);
    if (!u?.record) return null;
    const { lv, skill } = stats(u);
    return `${u.f.name}入队 · ${u.kind.element}系 ${lv} 级 · ${skill.name}` + (page?.joined ? '' : ' · 点伙伴下令');
  }
  const spend = (u, gold) => {
    if (world.state.wallet.gold < gold) { notice(`还差 ${gold - world.state.wallet.gold} 金`); return false; }
    if (gold) { world.state.wallet.gold -= gold; world.emit('spent', { on: u.id, gold, use: 'pets' }); }
    return true;
  };
  function train(id) {
    const u = units.get(id);
    if (done || !u?.record || !spend(u, cfg.cost)) return false;
    u.record.training++; refresh(u);
    notice(`${u.f.name}升到了 ${stats(u).lv} 级`); return true;
  }
  function equip(id, move) {
    const u = units.get(id); if (done || !u?.record) return false;
    const s = u.kind.skills.find((sk) => sk.id === move);
    if (!s || u.record.skill === move) return false;
    if (s.cost && !u.record.learned.includes(move)) {
      if (!spend(u, s.cost)) return false;
      u.record.learned.push(move);
    }
    u.record.skill = move; notice(`${u.f.name}用上了${s.name}`); return true;
  }
  function free(u) {
    u.leave?.(); u.at = null; u.leave = null; u.target = null;
    combat.order([u.f.id], null); flashes.delete(u.f.id);
  }
  function recall(id) {
    const u = units.get(id);
    if (done || !u?.record || !activeActor(u.f)) return false;
    free(u); moveTo(u.f, here(u.n)); return true;
  }
  function deployables() {
    if (done) return [];
    return team().filter((u) => activeActor(u.f) && !u.at).map((u) => ({
      id: u.id, name: u.f.name, foot: u.f.ch.T.radius,
      about: `${stats(u).lv} 级 · ${u.kind.element} · ${stats(u).skill.name} · 召回可腾出位置`,
      station(t, leave) {
        u.target = null; u.at = t; u.leave = leave;
        moveTo(u.f, t.at); combat.order([u.f.id], t.at); flashes.delete(u.f.id);
      },
      recall: () => recall(u.id),
    }));
  }
  const visible = (f) => !f.obscured && (line ? line.seen(f) : !react.has(f, 'hidden') || near(combat.hero, f, cfg.sight));
  const attackable = (f) => activeFoe(f) && !(f.pet && (f.dazed > 0 || f.asleep)) && visible(f);
  function focus(id, target) {
    const u = units.get(id); const f = combat.foes.find((x) => x.id === target);
    if (done || !u?.record || !activeActor(u.f) || !attackable(f)) return false;
    if (u.at && (!near(u.f, f, stats(u).skill.r) || !combat.clearLine(u.f, f))) { notice('目标太远，先召回再追'); return false; }
    u.target = f; notice(`${u.f.name}锁定了${f.name}`); return true;
  }
  const element = (f) => kinds[f.type]?.element || f.def.element;
  const ready = (a, t, s) => near(a, t, s.r) && combat.clearLine(a, t);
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
    const before = stats(u).lv;
    u.record.xp++;
    if (stats(u).lv !== before) {
      refresh(u);
      events.push({ type: 'partner-up', id: u.id, text: `${u.f.name}战斗升到 ${stats(u).lv} 级` });
    }
  }
  function cast(a, target, possible, skill, dmg, owner = null) {
    const hits = skill.splash ? [target, ...possible.filter((f) => f !== target && near(f, target, skill.splash) && combat.clearLine(a, f))] : [target];
    a.ch.yaw = Math.atan2(target.ch.feet[0] - a.ch.feet[0], target.ch.feet[2] - a.ch.feet[2]);
    a.barkT = 0;
    flashes.set(a.id, { id: `cast:${a.id}`, type: 'cast', at: center(a), to: center(target), t: 0.26, color: skill.color || '#7ceaff', radius: skill.splash || 0.6 });
    for (const f of hits) {
      const strong = !!skill.beats && skill.beats === element(f);
      const power = dmg * (strong ? cfg.advantage : 1);
      const raw = line ? line.shotDmg({ ...skill, dmg: power }, f)
        : skill.pierce ? power : Math.max(0, power - (f.def.plate || 0));
      const old = f.hp;
      const res = raw > 0 ? combat.strike(f.id, { dmg: raw, poise: 1 }, a.ch.feet, a.id) : 'armor';
      const actual = Math.max(0, old - f.hp);
      if (skill.slow && activeActor(f) && res !== 'block') {
        f.slowT = Math.max(f.slowT || 0, skill.slow.secs);
        f.slowBy = Math.min(f.slowBy ?? 1, skill.slow.by);
      }
      events.push({ type: 'skill', by: a.id, to: f.id, skill: skill.id, strong, dmg: actual, res });
      if (!owner || !actual) continue;
      owner.hits++; owner.damage += actual;
      if (!owner.faced.has(f.id)) { owner.faced.add(f.id); gain(owner); }
      if (f.hp <= 0) owner.kills++; else owner.helping.add(f);
    }
  }
  function stepUnit(u, dt, targets) {
    const a = u.f;
    if (a.hp <= 0) {
      if (!u.rest) {
        free(u); hide(a); u.rest = cfg.rest;
        events.push({ type: 'rest', id: u.id, text: `${a.name}暂时退场，${cfg.rest} 秒后归队` });
      }
      u.rest = Math.max(0, u.rest - dt);
      if (!u.rest) {
        Object.assign(a, { act: null, freeze: 0, poise: a.poiseMax, slowT: 0, slowBy: 1 });
        refresh(u, true); moveTo(a, here(u.n));
      }
      return;
    }
    if (!rested(a)) return;
    const { skill, dmg } = stats(u);
    if (u.target && (!targets.includes(u.target) || (u.at && !ready(a, u.target, skill)))) {
      u.target = null; if (!u.at) combat.order([a.id], null);
    }
    if (u.target && !u.at) combat.order([a.id], ready(a, u.target, skill) ? a.ch.feet : u.target.ch.feet);
    if (!u.at && !u.target && dist(a.ch.feet, hero.feet) > 24) moveTo(a, here(u.n));
    u.cool = Math.max(0, u.cool - dt);
    if (u.cool || a.freeze > 0 || a.act?.kind === 'stagger') return;
    const possible = targets.filter((f) => !f.pet || f === u.target || f.aware || f.hp < f.hpMax || near(a, f, f.def.notice || 0));
    const t = u.target || aim(a, possible, skill);
    if (t && ready(a, t, skill)) {
      u.cool = skill.every; cast(a, t, possible, skill, dmg, u);
    }
  }
  function step(dt) {
    events.length = 0;
    events.push(...pending.splice(0));
    if (done) return;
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
      } else if (stunned.delete(f.id)) {
        events.push({ type: 'escaped', id: f.id, text: `${f.name}醒了，打晕后再试` });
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
      for (const u of group) {
        for (const f of u.helping) if (f.hp <= 0 || f.gone) { u.helping.delete(f); if (f.downBy && f.downBy !== u.f.id) u.assists++; }
        stepUnit(u, dt, targets.filter(attackable));
      }
    }
    if (over()) {
      done = true; page = null; flashes.clear();
      if (waves?.held) crew.results = group.map(({ id, hits, assists }) => ({ id, hits, assists }));
    }
  }
  const status = (u) => u.rest ? `休息 ${Math.ceil(u.rest)} 秒` : u.at ? `驻守 · ${u.at.name || '空地'}` : u.target ? `追击${u.target.name}` : '跟随';
  const money = () => world.state.wallet.gold;
  const knownDistance = (f) => dist(hero.feet, f.obscured ? f.home : f.ch.feet);
  const nearest = (choices) => choices.sort((a, b) => knownDistance(a) - knownDistance(b))[0];
  function guide() {
    if (done || (waves && !waves.waitingForCall()) || (!tracking && (line || (!search && !crew.roster.length)))) return null;
    const have = book();
    const f = nearest(wild.filter((f) => activeFoe(f) && (tracking ? tracking === f.type : !have.has(f.type))));
    if (!f) return null;
    const place = kinds[f.type].home;
    if (f.obscured) return { text: `往${bearing(f)}找 · ${place}`, why: 'habitat' };
    const verb = f.asleep || f.dazed > 0 ? '靠近捉住' : '打晕再捉';
    return { text: seen.has(f.type) ? `${f.name} · ${verb}` : `去${place}`, at: f.ch.feet, why: 'wild' };
  }
  function choices() {
    if (!page) return null;
    const options = [];
    const add = (name, text, press) => options.push({ name, text, press });
    const u = units.get(page.id);
    const back = () => { page = {}; };
    if (page.enemy) {
      const f = combat.foes.find((x) => x.id === page.enemy);
      if (!attackable(f)) return { title: '目标已离开', options, skip: '返回' };
      for (const a of team()) if (activeActor(a.f)) add(`让${a.f.name}打它`, `${status(a)} · ${stats(a).skill.name}`, () => focus(a.id, f.id));
      return { title: `指挥攻击 · ${f.name}${element(f) ? ' · ' + element(f) : ''}`, options, skip: '取消' };
    }
    if (u?.record) {
      const r = u.record; const v = stats(u);
      const skill = skillWords(v.skill, v.dmg);
      if (page.joined) add('跟随出战', `跟在身边，用${v.skill.name}迎敌`, () => notice(`${u.f.name}跟随你`));
      if (activeActor(u.f)) {
        if (u.at || u.target) add('召回跟随', '回到身边，原来的位置可以再用', () => recall(u.id));
        const targets = combat.foes.filter(attackable).sort((a, b) => Number(b === combat.lock) - Number(a === combat.lock)
          || dist(a.ch.feet, hero.feet) - dist(b.ch.feet, hero.feet));
        if (targets.length) {
          const f = targets[0];
          const match = v.skill.beats && element(f) === v.skill.beats;
          add(`攻击${f.name}`, [element(f) && element(f) + '系', match ? `克制 ×${cfg.advantage}` : '', f === combat.lock ? '已对准' : dirWord(hero.feet, f.ch.feet), `${Math.round(dist(f.ch.feet, hero.feet))} 米`].filter(Boolean).join(' · '), () => focus(u.id, f.id));
        }
      }
      add(`培养一级　${cfg.cost} 金`, `出战 ${Math.ceil(u.f.hp)}/${u.f.hpMax} 血 · 当前伤害 ${+v.dmg.toFixed(1)} · 经验 ${r.xp % cfg.xpStep}/${cfg.xpStep}`, () => train(u.id));
      for (const s of u.kind.skills) if (s.id !== r.skill) {
        const cost = r.learned.includes(s.id) ? 0 : s.cost;
        const power = petStats(u.kind, { ...r, skill: s.id }, cfg).dmg;
        add(`${cost ? '学会' : '换用'}${s.name}${cost ? '　' + cost + ' 金' : ''}`, skillWords(s, power), () => equip(u.id, s.id));
      }
      if (page.joined) return { title: `新伙伴 · ${u.f.name} · ${u.kind.element}系 · ${v.lv} 级　${money()} 金`,
        about: `${v.skill.name} · ${skill}`, options, skip: '继续游戏' };
      add('返回图鉴', `现用${v.skill.name} · ${skill}`, back);
      return { title: `${u.f.name} · ${u.kind.element}系 · ${v.lv} 级 · ${v.skill.name}　${money()} 金`, options, skip: '继续游戏' };
    }
    if (waves?.waitingForCall?.()) add('开始守夜', '伙伴跟你下场，或在俯视时点空位派它驻守', () => waves.call());
    for (const a of team()) {
      const v = stats(a);
      add(`${a.f.name} · ${a.kind.element} · ${v.lv} 级`, `${status(a)} · ${v.skill.name} · 培养或下令`, () => { page = { id: a.id }; });
    }
    const owned = book();
    for (const [type, d] of Object.entries(kinds)) if (!owned.has(type)) {
      const f = nearest(wild.filter((g) => g.type === type && activeFoe(g)));
      const track = f && level.terrains?.length && (!waves || waves.waitingForCall());
      const where = !f ? '在别的地区' : f.obscured ? `${bearing(f)} · 到附近观察`
        : `${dirWord(hero.feet, f.ch.feet)} ${Math.round(dist(hero.feet, f.ch.feet))} 米 · ${f.asleep || f.dazed > 0 ? '走近就能捉' : '打晕后靠近捉'}`;
      add(`${seen.has(type) ? '已见 · ' + nameOf(type) : '未见 · ' + d.element + '系'}`,
        `${d.home} · ${where}${track ? (tracking === type ? (line || !crew.roster.length ? ' · 取消指路' : ' · 改跟最近一只') : ' · 点此指路') : ''}`,
        () => { if (track) tracking = tracking === type ? null : type; else notice(`${d.home} · ${where}`); });
    }
    return { title: `伙伴图鉴　${owned.size}/${Object.keys(kinds).length}　${money()} 金`, options, skip: '继续游戏' };
  }
  function roster() {
    return team().map((u) => {
      const v = stats(u);
      return { ...u.record, learned: [...u.record.learned], name: u.f.name, element: u.kind.element, hp: u.f.hp, hpMax: u.f.hpMax,
        lv: v.lv, dmg: v.dmg, every: v.skill.every, at: [...u.f.ch.feet], post: u.at?.spot || (u.at ? u.at.id : null),
        target: u.target?.id || null, rest: u.rest, hits: u.hits, kills: u.kills, assists: u.assists, damage: u.damage };
    });
  }
  function readout() {
    const owned = book();
    return { seen: [...seen], caught: [...owned], roster: roster(), goal: cfg.goal || 1,
      complete: owned.size >= (cfg.goal || 1) && crew.roster.some((r) => r.training > 0 || r.learned.length || r.xp >= cfg.xpStep),
      open: !!page };
  }
  const over = () => !!(line?.lost || (level.plays?.includes('td') && waves?.held));
  return {
    events, step, recruit, welcome, deployables, train, equip, recall, focus, readout, guide,
    join(mods) {
      line = mods.find((m) => m.id === 'line'); waves = mods.find((m) => m.id === 'waves');
      done = over();
      if (done) for (const result of crew.results || []) {
        const u = units.get(result.id);
        if (u) { u.hits = result.hits; u.assists = result.assists; }
      }
    },
    shortcut: '伙伴', open() { if (!done) page = {}; },
    phaseHint(phase, mode) {
      if (mode !== 'body' || (phase !== 'prep' && phase !== 'hunt')) return '';
      const f = wild.find((f) => activeFoe(f) && !f.obscured && f.asleep && near(combat.hero, f, CATCH.reach));
      if (f) return '睡着时能直接捉，醒着要先打晕';
      if (line && crew.roster.length) return '点「俯视」选空位，让伙伴驻守';
      return '打开「伙伴」找栖息地';
    },
    choice: choices,
    choose(i) { const pick = choices()?.options[i]; if (pick) { page = null; pick.press(); } },
    cancel() { page = null; },
    targets() {
      if (done || !crew.roster.length) return [];
      return combat.foes.filter(attackable).map((f) => ({ id: f.id, at: f.ch.feet, name: f.name, word: `打${f.name}` }));
    },
    point(id) { if (!done && !page && combat.foes.some((f) => f.id === id && attackable(f))) page = { enemy: id }; },
    text() { return `伙伴 ${crew.roster.length}`; },
    chips() {
      if (done) return [];
      const close = nearest(wild.filter((f) => activeFoe(f) && !f.obscured && near(combat.hero, f, cfg.sight)));
      const hint = close ? `${close.name} · ${close.asleep ? '靠近捉住' : close.dazed > 0 ? '快捉 · ' + Math.ceil(close.dazed) + ' 秒' : '打晕再捉'}`
        : !crew.roster.length ? '打开伙伴找栖息地'
          : !line && !crew.roster.some((r) => r.training || r.learned.length || r.xp >= cfg.xpStep) ? '打开伙伴培养一次' : '';
      return [{ id: 'crew', text: `图鉴 ${book().size}/${Object.keys(kinds).length}` }, ...(hint ? [{ id: 'wild', text: hint }] : [])];
    },
    summary() { return roster().map((r) => `${r.name} ${r.lv} 级 · ${r.hits} 次命中 · ${r.assists} 次助攻`); },
    reset() { page = null; flashes.clear(); stunned.clear(); bearings.clear(); for (const u of team()) if (u.at || u.target) recall(u.id); },
    shapes() {
      return [...flashes.values(), ...team().filter((u) => activeActor(u.f)).map((u) => ({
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
