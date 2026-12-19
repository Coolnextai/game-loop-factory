// Boots the whitebox runtime in the browser: level -> physics -> hero (and
// the fight: the foes, combat.js; the mechanisms: doors, keys, crates...,
// mechs.js) -> camera -> view, stepped at a fixed 60 Hz
// and drawn every frame with every body's position interpolated between steps.
//   ?level=gym      which levels/<name>.json to load (a level, or a dungeon: dungeon.js); #level=... too
//                   (the test field has every module in it; the menu also lists the camp, levels/camp.json)
//   #level=dungeon-1&game=camp&home=camp   a dungeon entered from a camp (trip.js): the camp's game and save
//   ?view=stairs    start at an anchor
//   #spec=...       a level or dungeon spec handed over in the link, base64url of its UTF-8 JSON
//   ?stage=fight    a part of the game on its own stage (stage.js, SU.19): ?level=<game>&stage=<part>[&as=<draft>][&name=<what the game calls it>]
import RAPIER from '@dimforge/rapier3d-compat';
import { published } from './release.js';
import { buildLevel } from './level.js';
import { createPhysics } from './physics.js';
import { createCharacter } from './controller.js';
import { createCombat, WEAPONS, timeScaleOf } from './combat.js';
import { createMechs } from './mechs.js';
import { createMods, stepMods, fAction, fSpot } from './mods/index.js';
import { kindOf, roomAt, titleCard } from './ui.js';
import { createWorld, startMeta, newCycle, nextRun, HARDER } from './world.js';
import { itemTable } from './items.js';
import { readSave, createSaver } from './save.js';
import { withGame, createTrip, BACK_TEXT, tripHash } from './trip.js';
import { withParts } from './parts.js';
import { stageOf, createDirector } from './stage.js';
import { createStageBar } from './stagebar.js';
import { readEdits, editAndKeep, undoLast } from './edit.js';
import { createChat } from './chat.js';
import { gameOf, remakeAndKeep, ask, hintsOf, apply as applyChanges } from './remake.js';
import { runMap } from './campaign.js';
import { trialRun, sceneOf } from './trial.js';
import { tryOf, tryMeta } from './tries.js';
import { resolveLevel } from './dungeon.js';
import { createFollowCamera } from './camera.js';
import { createView } from './view.js';
import { wornLooks, looksOf } from './looks.js';
import { createInput } from './input.js';
import { createHud } from './hud.js';
import { FN } from './props.js';
import { createFeelPanel } from './feel.js';
import { createConsole, consoleOn, wearIn } from './console.js';
import { loadLibrary } from './clips.js';
import { createMoveBench } from './bench.js';
import { createPanel, bagPanel, shopPanel, questPanel, restartPanel, runPanel } from './panel.js';
import { whyNotNode, buyNode, nextMapOf } from './mods/grow.js';
import { createWheel, createWheelView, wheelOf, applyChoice } from './wheel.js';
import { usedOf } from './sources.js';
import { actorsForMap, createMapView } from './mapview.js';
import { nextThing } from './guide.js';
import { createAudio, moodOf } from './audio.js';
import { actionFor, available, holds, createPress, management } from './actions.js';
import { createPlays, nextWords } from './plays.js';
import { createModeState, createTopView, targetsOf, nearestTarget, groundTargetOf, modeWords } from './modes.js';

const DT = 1 / 60;
const params = new URLSearchParams(location.search);
const hashLevel = new URLSearchParams(location.hash.slice(1)).get('level');
const boot = document.getElementById('boot');
const say = (t) => { if (boot) boot.textContent = t; };
say('加载关卡…');
const loadLevel = async (name) => {
  const r = await fetch(published(`levels/${encodeURIComponent(name)}.json`));
  if (!r.ok) throw new Error(`读不到关卡 ${name}（${r.status}）`);
  return r.json();
};
// #spec=<base64 of a level or dungeon spec, UTF-8>: one handed over in the link (the platform's 生成 page)
const handed = new URLSearchParams(location.hash.slice(1)).get('spec');
const fromLink = (b64) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))));
// a dungeon (rooms and links, dungeon.js) is built into a level; a level can include dungeons
// which version this is (written by the bundle; absent when served by glf act); its start: the level opened first
const build = await fetch(published('build.json')).then((r) => (r.ok ? r.json() : null)).catch(() => null);
let levelName = hashLevel || params.get('level') || build?.start || 'gym';
let store = null; try { store = localStorage; } catch { /* no save on this device */ }
// a camp and its dungeons (trip.js, W2.12): #level=<dungeon>&game=<camp>&home=<camp>; a camp is its own game.
// A camp's game as changed by sentences in the chat (edit.js, W2.20) is kept in the browser: its levels come from there
const tripQ = new URLSearchParams(location.hash.slice(1));
// ?try=<id>: one gameplay to try (tries.js, SC.9): its level on a game and a save of its own, <level>~<try>; one a
// sentence adds comes with that sentence's changes, in every level of that game (unless the chat has changed the
// game since: then that is kept as it is)
const tryOfGame = (g) => { const [camp, id] = String(g).split('~'); const t = id ? tryOf(id) : null; return t && t.level === camp ? t : null; };
const triedGames = {}; // a try's game with its changes, made once
const fromGame = async (g, name) => {
  const e = handed ? null : readEdits(store, g); const camp = rootOf(g);
  let made = e?.game;
  const t = !e && !handed ? tryOfGame(g) : null;
  if (t?.changes) made = await (triedGames[g] ||= gameOf(camp, loadLevel).then((base) => { const a = applyChanges(camp, base, t.changes); if (a.why) console.warn(`试玩「${t.name}」加不上：${a.why}`); return a.why ? null : a.game; }));
  return structuredClone(made && (name === camp ? made.camp : made.dungeons?.[name])) || loadLevel(name);
};
const tried = !handed && levelName === tryOf(params.get('try'))?.level ? tryOf(params.get('try')) : null;
const tryGame = tried ? `${tried.level}~${tried.id}` : null;
// ?as=<name>: the game under a name of its own, its levels and save kept under it (the studio's versions side by side
// and its blind test, plan SU.3: the page that opens it writes the game there first). Not changed by the chat
const asName = !handed && /^[\w~@.-]{1,80}$/.test(params.get('as') || '') ? params.get('as') : null;
// Comparison and blind-test slots need not be named after the root map.
const rootOf = (g) => (g && g === asName && params.get('level')) || String(g).split(/[~@]/)[0];
let raw = handed ? fromLink(handed) : await fromGame(tripQ.get('game') || asName || tryGame || levelName, levelName);
if (raw.camp && !handed && tripQ.get('game') && tripQ.get('home') && tripQ.get('game') !== (asName || tryGame || levelName)) raw = await fromGame(levelName, levelName); // a gate from elsewhere into a camp
const home = raw.camp ? null : tripQ.get('home');
const ownName = handed ? `link:${raw.name || 'game'}` : asName || tryGame || levelName;
const game = raw.camp && tripQ.get('home') ? ownName : tripQ.get('game') || ownName;
const root = handed ? levelName : rootOf(game);
const trial = !handed && trialRun(params, game, (() => { try { return sessionStorage; } catch { return null; } })());
const progress = trial ? trial.store : store;
const campSpec = levelName === root ? (raw.camp ? raw : null) : await fromGame(game, root);
// Reopening a game from its card has no trip hash. Follow the saved wins before cleaning the bag
// against the active map's items. Switching a map is a new night, never a dungeon trip back on death.
if (!handed && !params.has('stage') && !home && levelName === root && raw.grow?.next) {
  const cycle = readSave(progress, game).meta?.stats?.cycle ?? (trial ? trial.night - 1 : 0);
  const there = await runMap(root, cycle, (id) => id === root ? raw : fromGame(game, id));
  if (there !== root) {
    raw = await fromGame(game, there); levelName = there;
    tripQ.set('level', there); tripQ.set('game', game);
    history.replaceState(null, '', '#' + tripQ);
  }
}
const resolved = await resolveLevel(raw, loadLevel);
// a part's stage (stage.js, SU.19): made from the whole game as it is now (every level behind its gates, without the
// parts it turned off), nothing kept from it: no save, no chat, no going elsewhere
const stageId = !handed && params.get('stage');
const staged = stageId ? await (async () => {
  const g = await gameOf(levelName, (n) => fromGame(asName || levelName, n));
  const parts = g.camp.parts;
  const levels = await Promise.all([g.camp, ...Object.values(g.dungeons).filter(Boolean)].map(async (x) => withParts(await resolveLevel(x, loadLevel), parts)));
  const st = stageOf(stageId, levels, { kind: params.get('kind') || undefined, name: params.get('name') || undefined, map: params.get('stageMap') });
  return st.none ? { ...st, spec: { name: 'stage', title: '展台', spawn: [0, 0, 0], pieces: [{ kind: 'box', at: [0, -0.5, 0], size: [30, 1, 30] }], stage: { part: stageId, kind: 'try' } } } : st;
})() : null;
const spec = staged ? staged.spec : withParts(campSpec && levelName !== root ? withGame(resolved, campSpec) : resolved);
// the game a sentence changes: the camp and the dungeons behind its gates (as they are now)
const campGame = campSpec && !handed ? await gameOf(root, (n) => fromGame(game, n), { camp: structuredClone(campSpec) }) : null;
say('加载动作…');
const lib = loadLibrary(await (await fetch(published('anim/ual.json'))).json());
say('启动物理引擎…');
await RAPIER.init();

// the save (save.js, W2.11): what is kept between runs, one per game (a level by its name, one handed over in the link
// by its name; a camp and the dungeons entered from it share the camp's: trip.js). Read before the level is built:
// what stands in it (a smithy paid for) and whether it is night (a raid under way) come from it (样板关 SP.4)
const saved = readSave(staged ? null : progress, game, { items: itemTable(spec.items || []), quests: (spec.quests || []).map((q) => q.id) });
const meta0 = staged ? startMeta(spec) : saved.meta || (trial ? trial.start(spec) : tried ? tryMeta(tried, startMeta(spec)) : spec.start ? startMeta(spec) : null);
const level = buildLevel(spec, { meta: meta0, phase: meta0?.stats?.raid ? 'night' : null });
const phys = createPhysics(RAPIER, level);
const ch = createCharacter(phys, { pos: level.spawn, yaw: level.spawnYaw });
const cb = createCombat(phys, level, { hero: ch });
const world = createWorld({ ...(meta0 ? { meta: meta0 } : {}), items: level.items, loot: level.loot, quests: level.quests, seed: level.seed, hero: ch, combat: cb, place: level.name, phase: level.phase }); // the one event bus and the state (docs/21 3.1); conditions read it
const mx = createMechs(phys, level, { hero: ch, combat: cb, world });
cb.strikables = mx.strikables;
const mods = createMods({ phys, level, hero: ch, combat: cb, mechs: mx, world });
world.attach({ combat: cb, mechs: mx, mods });
// the ways of playing (modes.js, SB.2): the body and, where something can be put or built, the view from above
const modes = createModeState(level, mods);
// the gameplays the game is (plays.js, SB.5): they read the modules for the run's phase, the win and the loss, and ask
// for the mode each phase starts in
const plays = createPlays(level, mods, modes);
const topView = createTopView();
// the view the game picked (parts.js: camp.parts.view; SU.20): the first person puts the eye in the hero's head
const firstPerson = spec.parts?.view === 'first';
const cam = createFollowCamera(phys, { exclude: ch.collider, first: firstPerson });
const canvas = document.getElementById('view');
const wearLooks = looksOf(level.looks); // the looks as this game has them (SU.7)
const view = createView(canvas, level, { combat: cb, lib, mechs: mx, mods, worn: () => wornLooks(world.state.equip, world.items, cb.weapon, wearLooks) });
// B / I opens the bag where available, otherwise the active module's shortcut.
const { hasBag, command } = management(world, mods);
const input = createInput(canvas, { hook: mods.some((m) => m.id === 'hook'), talk: mods.some((m) => m.reach), bag: hasBag });
const panel = createPanel({ coarse: matchMedia('(pointer: coarse)').matches });
const flags = { 慢放: false, 暂停: false, 碰撞体: false };
let prevFeet = [...ch.feet];
const prevOf = new Map(cb.fighters.map((f) => [f, [...f.ch.feet]]));

// going somewhere: the hero comes back there when knocked down, full; foes standing go home, healed;
// felled foes stay felled until the level is reset (R: revive)
function fresh(at, yaw, revive = false) {
  cb.respawnAt = { at: [...at], yaw };
  cb.resetFoes(revive);
  Object.assign(cb.hero, { hp: cb.hero.hpMax, stamina: cb.hero.staminaMax, act: null, guard: false, armed: false, calmT: 0 });
  cb.lock = null;
  for (const f of cb.fighters) prevOf.set(f, [...f.ch.feet]);
}
// an anchor of the level by id, or (scripts) any { at, yaw, name } with the yaw in radians
function goTo(id) {
  const v = typeof id === 'string' ? level.views[id] : id;
  if (!v) return;
  if (modes.now.id === 'top') { topView.start(v.at, topView.yaw); hud.notify(v.name); return; } // from above the view goes, the hero waits
  ch.teleport(v.at, v.yaw);
  fresh(v.at, v.yaw);
  prevFeet = [...ch.feet];
  cam.reset({ target: ch.feet, yaw: v.camYaw ?? v.yaw, pitch: v.pitch ?? cam.C.pitch, dist: v.dist ?? cam.C.dist });
  hud.notify(v.name);
}
// home: the level as it starts, mechanisms too (doors shut, keys and crates back)
function goHome() { ch.teleport(level.spawn, level.spawnYaw); mx.reset(); for (const m of mods) m.reset(); world.reset(); fresh(level.spawn, level.spawnYaw, true); prevFeet = [...ch.feet]; cam.reset({ target: ch.feet, yaw: ch.yaw }); }
// other levels in the menu, by reloading the page on them: the camp (a camp and its dungeons, W2.12)
const levels = [
  { id: 'ranch', name: '山谷牧场' }, { id: 'beacon', name: '星火兽谷（塔防 × 捉宠）' }, { id: 'grove', name: '风铃原野（捉宠）' },
  { id: 'snowpost', name: '雪夜驿站（第一人称守线）' }, { id: 'oasis', name: '沙泉守卫（塔防）' },
  { id: 'harbor', name: '海盗岛小镇（样板关）' }, { id: 'camp', name: '营地：营地和地牢来回' },
];
const openLevel = (id) => leave(`level=${id}`);
const saver = createSaver({ store: staged ? null : progress, game, world, canSave: () => plays.canSave });
// where the hero goes next: a gate walked into, or (in a dungeon entered from the camp) the goal or a fall
const trip = createTrip({ world, level: levelName, game, home });
let leaving = false;
// going (a gate, night falling, a fresh start): the screen goes black first, then the page loads the other place;
// the next page comes up from black with that place's title card (ui.js, 质量 SQ.1)
const leave = (hash) => {
  if (leaving) return; leaving = true; saver.now();
  try { sessionStorage.setItem('glf-curtain', '1'); } catch { /* */ }
  hud.curtainDown().then(() => { location.hash = hash; location.reload(); });
};
addEventListener('pagehide', () => saver.now());
const wipe = () => { saver.wipe(); leaving = true; hud.curtainDown().then(() => {
  if (campSpec?.grow?.next && levelName !== root) location.hash = tripHash({ level: root, game });
  location.reload();
}); };
// one sentence changes the game (edit.js, chat.js, W2.20): kept, then the page loads the game again (the save goes along)
const again = (said) => { try { sessionStorage.setItem('glf-said', said); } catch { /* */ } const q = new URLSearchParams(location.hash.slice(1)); q.delete('back'); setTimeout(() => leave(q.toString()), 900); };
// a run won whose gameplay goes on (plays.js after.won: next; SB.5): what it brought and what the next run brings, then
// the same place again from its start, harder (world.js nextRun: the level's harder), a share of the gold carried
let finished = null;
let advancing = false;
let resultOpened = false;
function openNextRun(e) {
  if (waiting() || leaving || advancing) return;
  resultOpened = true;
  const p = plays.list.find((x) => x.id === e.play); const unit = p?.loop.unit || '趟';
  const g = spec; const m = world.meta(); const run = e.run;
  const carry = Math.floor((m.wallet.gold || 0) * (g.harder?.carry ?? HARDER.carry));
  const map = nextMapOf(g.grow, run); // the next run on another map (SB.5b T1)
  const there = map && campGame?.dungeons[map.to];
  const ahead = nextWords(there || g, run - 1, { unit });
  const lines = [`现在有 ${m.wallet.gold} 金${carry ? `，带 ${carry} 金进下一${unit}，加在开局的钱上` : ''}`, ...(map ? [`下一${unit}换个地方守：${map.name}（新的地形、新的口子、新的敌人；强化点数和强化树带过去）`] : []), ...ahead];
  lines.push(...mods.flatMap((m) => m.summary?.() || []));
  const issue = lines.length;
  const retry = (text) => { advancing = false; lines[issue] = text; panel.refresh(); hud.notify(text, 'alert'); };
  // the tree (SB.5b T4): the points held well gave, spent here; what is bought is in the kept stats (world.js newCycle)
  const st = world.state.stats;
  const tree = g.grow?.tree?.length ? { nodes: () => g.grow.tree, points: () => st.points || 0, has: (id) => (st.tree || []).includes(id), why: (id) => whyNotNode(g.grow, st, id), buy: (id) => { const no = buyNode(g.grow, st, id); return no || `点了${g.grow.tree.find((n) => n.id === id).name}`; } } : null;
  panel.open(runPanel({ title: `第 ${run} ${unit}赢了`, info: `最好：第 ${Math.max(m.stats?.best || 0, run)} ${unit}`, next: `第 ${run + 1} ${unit}${map ? `（${map.name}）` : ''}`, lines, tree, go: async () => {
    if (leaving || advancing) return;
    advancing = true;
    let to;
    try { to = map ? withGame(there || await fromGame(game, map.to), campSpec || g) : null; }
    catch (err) { retry(`下一关没打开，可以重试。${err.message}`); return; }
    if (!saver.advance(nextRun(world.meta(), g, { to }).meta)) {
      retry(`下一${unit}的进度没存下，仍在本次结算。请检查浏览器存储权限或空间后重试。`);
      return;
    }
    try { sessionStorage.setItem('glf-said', `第 ${run + 1} ${unit}${ahead.length ? `：${ahead.join('；')}` : ''}`); } catch { /* */ }
    const q = new URLSearchParams(location.hash.slice(1)); q.delete('view'); q.delete('back'); if (!q.get('level')) q.set('level', levelName);
    if (map) { q.set('level', map.to); q.set('game', game); } // the same save (the game's), on the next map
    leave(q.toString());
  } }));
}
// with the model (remake.js, 样板关 SP.19): the whole game (every level behind the gates) changes; the key stays in this browser
const keyStore = { get: () => { try { return store.getItem('glf-deepseek-key') || ''; } catch { return ''; } }, set: (k) => { try { if (k) store.setItem('glf-deepseek-key', k); else store.removeItem('glf-deepseek-key'); } catch { /* */ } } };
const ownWork = asName && readEdits(store, asName)?.work;
const chat = (asName && !ownWork) || staged || trial ? null : campSpec && !handed && store && campSpec.chat === 'model' ? createChat({
  key: keyStore, hint: `比如：${hintsOf(campSpec).join(' / ')}`,
  send: async (text, onStep) => {
    const e = readEdits(store, game);
    // the game as it is now: a try's game has that try's changes in it (fromGame); the model sees the levels' own names
    const base = await gameOf(root, (n) => fromGame(game, n), e?.game || campGame);
    const r = await remakeAndKeep(RAPIER, store, root, base, e?.history || [], text, {
      answer: (m) => ask(keyStore.get(), m), onStep, as: game, before: e,
      review: (summary) => window.confirm(`${summary}\n\n要保存这些改动吗？`),
    });
    if (!r.why) again(`改好了：${r.said.join('；')}`);
    return r;
  },
  undo: () => { const r = undoLast(store, game); if (!r.why) again(`撤销了：${r.said.join('；')}`); return r; },
  history: () => readEdits(store, game)?.history || [],
}) : campGame && store && campSpec.chat !== false ? createChat({
  send: (text) => { const e = readEdits(store, game); const r = editAndKeep(store, game, e?.game || campGame, e?.history || [], text); if (!r.why) again(`改好了：${r.said.join('；')}`); return r; },
  undo: () => { const r = undoLast(store, game); if (!r.why) again(`撤销了：${r.said.join('；')}`); return r; },
  history: () => readEdits(store, game)?.history || [],
}) : null;
// the whitebox's three looks (props.js): names and what things are for (B), colliders (G), the asset list's models (O)
const assetList = fetch(published('assets/manifest.json')).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
const wb = {
  tags: () => hud.setLegend(view.setWhitebox(!view.whitebox), FN),
  colliders: () => { flags.碰撞体 = !flags.碰撞体; view.setColliders(flags.碰撞体, phys); },
  assets: async () => {
    if (view.assets) { await view.setAssets(false); hud.notify('换回白模'); return; }
    const n = await view.setAssets(true, await assetList);
    hud.notify(n ? `换上素材清单里的模型：${n} 个（碰撞、玩法不变）` : '素材清单里还没有这一关用到的模型');
  },
};
const hud = createHud(level, { whitebox: wb, onMute: () => hud.notify(audio.toggleMute() ? '静音' : '声音开了'), onChat: chat ? () => chat.open() : null, onMode: () => switchMode(), onWipe: store ? wipe : null, onView: goTo, onSpawn: goHome, build, levels, current: levelName, onLevel: openLevel, onChoose: (i) => chooser()?.choose(i), onSkip: () => chooser()?.cancel?.(), onPick: (i) => { pickTap = shownFocus?.options[i]; }, onLeave: () => peopleMod?.dismiss(), device: () => input.device });
// a bounty taken, done, turned in: said on screen
let justSaid = null; try { justSaid = sessionStorage.getItem('glf-said'); sessionStorage.removeItem('glf-said'); } catch { /* */ }
const back = justSaid || BACK_TEXT[tripQ.get('back')];
const place = spec.title || null;
{
  let came = false; try { came = !!sessionStorage.getItem('glf-curtain'); sessionStorage.removeItem('glf-curtain'); } catch { /* */ }
  const night = level.phase === 'night';
  const card = hud.ui.debug ? {} : titleCard({ why: night && /夜|天黑/.test(back || '') ? 'night' : !night && /天亮/.test(back || '') ? 'day' : 'level', place, night, cycle: meta0?.stats?.cycle, nightName: level.night?.hud || null });
  if (came || card.title) hud.curtainUp(card); else hud.curtainUp();
  const said = back || saved.note;
  if (said) setTimeout(() => hud.notify(said, 'banner'), (card.title ? hud.ui.fade.card + hud.ui.fade.in : 0.5) * 1000);
}
if (home) world.on('goal', () => hud.notify('走出地牢，回营地…', 'banner'));
world.on('quest', (e) => { const n = world.quests.defs.get(e.id)?.name; const t = { active: `接了悬赏：${n}`, ready: `悬赏做完了，回去交：${n}`, done: `交了悬赏：${n}` }[e.state]; if (t) hud.notify(t, 'quest'); });
world.on('setOn', (e) => hud.notify(`${e.name}穿齐了`, 'banner'));
const feel = createFeelPanel({ T: ch.T, C: cam.C, B: cb.C, bar: hud.bar, onOpen: () => hud.fold(false) });
// the test console (console.js, 12-14): every state of the game, seen and changed while it runs; the same panel on a
// computer and a phone (the 台 button, or `). Off for players: on in a build without build.json, with the level's
// debug, or with ?console in the address (kept in this browser until ?console=0)
const recent = []; // what came over the bus lately, newest first
world.on('*', (e) => { recent.unshift({ 时间: +(performance.now() / 1000).toFixed(1), ...e }); recent.length = Math.min(recent.length, 40); });
const gearIds = () => [...world.items.values()].filter((d) => d.kind === 'gear').map((d) => [d.id, `${d.name}（${d.id}）`]);
const con = consoleOn({ search: location.search, hash: location.hash, build, debug: hud.ui.debug, store }) ? createConsole({
  sources: [
    // the save: what is kept (money, bag, what is worn, flags, bounties, kept numbers like wanted and night, the places);
    // what is worn goes on and off through the equip, so the fight follows
    { id: 'state', name: '存档', get: () => world.state, depth: 4, set: (path, text) => (path[0] === 'equip' && path.length === 2 ? wearIn(world, path[1], text) : undefined) },
    { id: 'hero', name: '主角', get: () => ({ 战斗: cb.hero, 位置: ch.feet, 速度: ch.vel, 朝向: ch.yaw, 状态: ch.mode }), depth: 3, skip: ['ch', 'col', 'collider', 'body'] },
    { id: 'move', name: '移动手感', get: () => ch.T },
    { id: 'fight', name: '战斗参数', get: () => cb.C },
    { id: 'camera', name: '镜头', get: () => cam.C },
    { id: 'foes', name: '敌人', get: () => Object.fromEntries(cb.foes.map((f) => [f.id, f])), depth: 2, skip: ['ch', 'col', 'collider', 'body', 'path', 'seen'] },
    { id: 'mods', name: '模块', get: () => Object.fromEntries(mods.map((m) => [m.id, m.readout?.() ?? {}])), readOnly: true, depth: 3 },
    { id: 'mechs', name: '机关', get: () => mx.readout(), readOnly: true },
    { id: 'items', name: '物品表', get: () => Object.fromEntries(world.items), depth: 3 },
    { id: 'events', name: '最近事件', get: () => recent, readOnly: true, depth: 2 },
    { id: 'ui', name: '界面', get: () => hud.ui, depth: 2 },
  ],
  actions: [
    { id: 'give', name: '给', fields: [{ key: 'id', label: '物品', options: () => [...world.items.values()].map((d) => [d.id, `${d.name}（${d.id}）`]) }, { key: 'n', label: '几个', value: 1 }],
      run: ({ id, n }) => (world.bag.give(id, Math.max(1, Number(n) || 1)) ? `给了 ${world.items.get(id)?.name}` : '没给成：背包满了') },
    { id: 'wear', name: '穿上', fields: [{ key: 'id', label: '装备', options: gearIds }],
      run: ({ id }) => { const d = world.items.get(id); const why = d ? wearIn(world, d.slot, id) : '没有这件'; return why ? `没穿上：${why}` : `穿上了 ${d.name}`; } },
    { id: 'strip', name: '全脱了', run: () => { for (const sl of Object.keys(world.state.equip)) wearIn(world, sl, ''); return '全脱了，手里空的'; } },
    { id: 'heal', name: '回满', run: () => { const H = cb.hero; H.hp = H.hpMax; H.stamina = H.staminaMax; return '血和体力满了'; } },
    { id: 'gold', name: '加钱', fields: [{ key: 'n', label: '多少', value: 100 }], run: ({ n }) => { world.state.wallet.gold = Math.max(0, (world.state.wallet.gold || 0) + (Number(n) || 0)); return `钱 ${world.state.wallet.gold}`; } },
    { id: 'pause', name: '暂停/继续', run: () => { flags.暂停 = !flags.暂停; return flags.暂停 ? '暂停了' : '继续'; } },
    { id: 'go', name: '传送', fields: [{ key: 'at', label: 'x y z' }], run: ({ at }) => { const p = String(at).split(/[\s,，]+/).filter(Boolean).map(Number); if (p.length !== 3 || !p.every(Number.isFinite)) return '不行：要三个数 x y z'; goTo({ at: p, yaw: ch.yaw }); return `到了 ${p.join(' ')}`; } },
    // what needs the level built again (night or day, a changed save): saved, and the page loads again
    { id: 'night', name: '换成夜里', run: () => { world.state.stats.raid = 1; leave(location.hash.slice(1)); return '存好了，重新进入夜里'; } },
    { id: 'day', name: '换成白天', run: () => { delete world.state.stats.raid; leave(location.hash.slice(1)); return '存好了，重新进入白天'; } },
    { id: 'reload', name: '存档并重进', run: () => { leave(location.hash.slice(1)); return '存好了，重新进入'; } },
    { id: 'feel', name: '手感面板', run: () => { feel.toggle(); return ''; } },
  ],
}) : null;
const bench = createMoveBench({ lib, bar: hud.bar, onOpen: () => { hud.fold(false); if (feel.open) feel.toggle(); } });
cam.reset({ target: ch.feet, yaw: ch.yaw });
const viewAt = params.get('view') || tripQ.get('view') || (tried && !saved.meta ? tried.view : null); // a try opens where its gameplay is, the first time
if (viewAt) goTo(viewAt);
if (params.get('moves')) bench.show(params.get('moves'), { sheet: params.get('sheet') === '1', t: params.has('t') ? Number(params.get('t')) : null });

// a stage (stage.js): watched, the hero plays itself (the director); walked round, nobody moves and the view goes
// from one thing to the next, once round each; the bar says what this is and goes to each thing
const auto = !!staged && !staged.none && staged.kind !== 'try';
const director = auto && staged.kind === 'watch' ? createDirector({ routine: spec.stage.routine || undefined, hold: spec.stage.hold, untilDown: spec.stage.untilDown ?? spec.stage.live }) : null;
let lookAt = 0; let lookT = 0; let picked = false; let prevDrive = { attack: false, roll: false }; let drive = {};
const stageBar = staged ? createStageBar(staged.none ? { name: stageId, kindName: staged.none, exhibits: [] } : staged, {
  onMap: (id) => { const url = new URL(location.href); url.searchParams.set('stageMap', id); location.assign(url); },
  onPick: (i) => { picked = true; showExhibit(i); },
  onSlow: () => (flags.慢放 = !flags.慢放),
  onPause: () => (flags.暂停 = !flags.暂停),
  onAgain: () => { goHome(); lookT = 0; },
}) : null;
function showExhibit(i) {
  const xs = staged.exhibits; if (!xs.length) return;
  lookAt = ((i % xs.length) + xs.length) % xs.length; lookT = 0; stageBar.at(lookAt);
  const x = xs[lookAt]; goTo(x.view); orbit.dist = x.dist;
}
const orbit = { yaw: 0.5, pitch: 0.3, dist: 8 };
function orbitView(x) {
  const [cx, cy, cz] = x.center; const k = Math.cos(orbit.pitch);
  return { pos: [cx - Math.sin(orbit.yaw) * k * orbit.dist, cy + Math.sin(orbit.pitch) * orbit.dist, cz - Math.cos(orbit.yaw) * k * orbit.dist], look: [cx, cy, cz], tooClose: false };
}
function autoIntent() {
  const d = drive; const it = {
    move: d.move || [0, 0], jump: false, crouch: false, sprint: false, walk: !!d.walk, jumpPressed: false, crouchPressed: false,
    attack: !!d.attack, attackPressed: !!d.attack && !prevDrive.attack, guard: !!d.guard, rollPressed: !!d.roll && !prevDrive.roll, lockPressed: false, lockSwitch: 0, camYaw: cam.yaw, view: firstPerson ? 'first' : null, aim: cam.aimRay(),
  };
  prevDrive = { attack: !!d.attack, roll: !!d.roll };
  return it;
}
if (staged && !staged.none && staged.kind === 'look') showExhibit(0);
if (staged?.none) hud.notify(staged.none, 'banner');

let acc = 0; let steps = 0; let last = performance.now(); let frames = 0; let fpsT = 0; let fps = 0;
const NO_EDGE = { jump: false, crouch: false, attack: false, roll: false, lock: false, hook: false, hookUp: false, talk: false, power: false, slow: false, flick: 0, optMove: 0, optPick: null };
let edge = { ...NO_EDGE };
const hookMod = mods.find((m) => m.id === 'hook');
// the situation the action table reads (actions.js FLAGS): worked out each frame from the modules
const situation = () => ({
  hasThunder: !!powersMod?.has('thunder'), hasSlow: !!powersMod?.has('slow'), hasBag,
  otherWeapon: hasBag && !!world.equip.spareWeapon(), canUse: true, hasHook: !!hookMod,
  handThrows: !!WEAPONS[cb.weapon]?.throw,
  handAims: !!WEAPONS[cb.weapon]?.aim,
  hasModes: modes.list.length > 1,
  hasOrders: !!command,
});
// going to the next way of playing (held F, or the bar's button): nothing is lost on the way; the hero waits where
// he stands, the world goes on; back in the body the view is where it was
let pendingPoint = null; let hoverT = null; let modeShown = '';
const openBag = () => panel.open(bagPanel(world, { used: usedItems, hero: cb.hero, portrait: view.portrait }));
const pointHint = () => mods.map(m => m.pointHint?.()).find(Boolean);
function showMode() {
  if (finished) {
    if (modeShown !== 'result/' + modes.now.id) {
      hud.setMode({ id: modes.now.id, go: '查看结算', line: '', press: () => openNextRun(finished) });
      modeShown = 'result/' + modes.now.id;
    }
    return;
  }
  const extras = mods.map((m) => m.extra?.()).filter(Boolean);
  if (command) extras.unshift({ name: (!hasBag && input.device === 'key' ? 'B · ' : '') + command.shortcut, press: () => command.open() });
  // Overhead hides the touch stick and all body buttons, including the bag.
  if (hasBag && (input.device === 'key' || modes.now.id === 'top'))
    extras.push({ name: input.device === 'key' ? 'B · 背包' : '背包', press: openBag });
  if (modes.list.length < 2 && !extras.length) { hud.setMode(null); return; }
  const w = modeWords(modes.now, { touch: input.device === 'touch', next: modes.list.length > 1 ? modes.after() : null,
    point: modes.now.id === 'top' ? pointHint() : '' });
  const m = { id: modes.now.id, ...w,
    extras: extras.map((x) => ({ name: x.name, press: () => { if (!waiting() && !turning) x.press(); } })) };
  const k = JSON.stringify(m); if (k !== modeShown) { modeShown = k; hud.setMode(m); }
}
function enterMode() {
  if (modes.now.id === 'top') {
    // over the hero, or, with nothing to point at near him, over the nearest place (it is the places it is for)
    // (between the two when it is a little way off: both are seen)
    const near = nearestTarget(targetsOf(mods), ch.feet, Infinity); const d = near ? Math.hypot(near.at[0] - ch.feet[0], near.at[2] - ch.feet[2]) : 0;
    topView.start(d > 30 ? near.at : d > 8 ? ch.feet.map((v, i) => (v + near.at[i]) / 2) : ch.feet, cam.yaw);
    topView.height = modes.now.view.height * (innerHeight > innerWidth ? 1.5 : 1); // a tall screen sees less across: higher
    if (document.pointerLockElement) document.exitPointerLock();
  }
  else cam.reset({ target: ch.feet, yaw: cam.yaw, pitch: cam.first ? cam.pitch / 0.3 : cam.pitch, dist: cam.dist });
  input.setMode(modes.now.id); hoverT = null; pendingPoint = null; showMode();
}
function switchMode() {
  if (waiting()) return;
  const was = modes.now; if (modes.next() === was) return;
  enterMode(); hud.modeHint(modes.now.id === 'body' ? '回到主角' : pointHint() || modes.now.name);
}
// the ground under a point of the screen (from above): the first thing the line through it meets
function groundAt(x, y) {
  const r = view.ray(x, y); const h = phys.ray(r.from, r.dir, 600);
  if (h) return h.point;
  if (r.dir[1] < -1e-3) { const k = (topView.focus[1] - r.from[1]) / r.dir[1]; return r.from.map((v, i) => v + r.dir[i] * k); }
  return null;
}
if (modes.now.id !== 'body') enterMode(); else showMode(); // a game (a stage) may start from above
const presses = { bag: createPress(), power: createPress(), use: createPress() };
const peopleMod = mods.find((m) => m.id === 'people');
let shownFocus = null; let pickTap = null; // use the option the player saw, even between physics steps
// what something in the game uses up (a lock's pick, a wall's powder): the bag's 工具 page, against 货物 (SR.4)
const usedItems = usedOf([spec, campGame?.camp, ...Object.values(campGame?.dungeons || {})].filter(Boolean).map((sp) => ({ spec: sp })));
// the weapon wheel (SR.4, wheel.js): held open (Tab / LB); on a phone the 武器 button opens it, a tap on a slot
// shows it in the middle, a tap on the middle takes it up, a tap outside closes it
const wheel = createWheel(); let wheelTouch = false;
const wheelTake = () => { const word = applyChoice(wheel.close(), { world, hero: cb.hero }); wheelTouch = false; if (word) hud.notify(word); };
const wheelView = hasBag ? createWheelView({ onTap: (i) => { if (i == null) { wheel.close(); wheelTouch = false; } else if (i < 0) wheelTake(); else wheel.point(i); }, onHover: (i) => { if (!document.pointerLockElement && input.device !== 'touch') wheel.point(i, { round: false }); } }) : null;
const MOUSE_PX = 0.0024; // input.js: radians of view per pixel of mouse
const cardsMod = mods.find((m) => m.id === 'cards');
const powersMod = mods.find((m) => m.id === 'powers');
const stormMod = mods.find((m) => m.id === 'storm');
const thingsMod = mods.find((m) => m.id === 'things');
// the minimap, the map (M) and the next thing (样板关 SP.13): only where the level has ground to show
const mapView = level.terrains?.length ? createMapView(level, { coarse: matchMedia('(pointer: coarse)').matches }) : null;
if (mapView) { hud.adopt('minimap', mapView.mini); hud.adoptTask(mapView.goal); }
let nextAt = 0; let next = null;
// music and sound (样板关 SP.14): made by the page; the browser lets it start only after a press; N mutes
const audio = createAudio({ store: (() => { try { return localStorage; } catch { return null; } })() });
for (const t of ['keydown', 'pointerdown', 'touchstart']) addEventListener(t, () => audio.unlock(), { passive: true });
world.on('chest', () => audio.sfx('chest'));
world.on('earned', () => audio.sfx('coin'));
world.on('alarm', () => audio.sfx('bell'));
world.on('bark', () => audio.sfx('bark'));
let stepT = 0; let wasSwim = false;
let turning = false; let roomWas = null;
// a choice open (an altar's cards, what to put on a post: mods/line.js): the game waits; 1/2/3 (or a click, a tap)
// picks, Escape walks away. A module with a choice says so with choice() (the cards with readout().choice)
const choiceOf = (m) => (m.choice ? m.choice() : m === cardsMod ? m.readout().choice : null);
const chooser = () => mods.find((m) => choiceOf(m)) || null;
const choosing = () => !!chooser();
// the game waits while a choice or a panel is open (one rule for both): nothing pressed meanwhile carries over
const waiting = () => choosing() || panel.isOpen() || !!chat?.isOpen();

function frame(now) {
  // Two embedded games can share a frame timestamp older than this game's
  // initialization. A negative step tints an unharmed party red and lifts it.
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = Math.max(last, now);
  frames++; fpsT += dt; if (fpsT >= 0.5) { fps = Math.round(frames / fpsT); frames = 0; fpsT = 0; }
  if (bench.open) { bench.frame(dt); last = now; requestAnimationFrame(frame); return; }
  const inp = input.read(dt);

  const hadPanel = panel.isOpen();
  for (const k of inp.pressed) {
    // a panel open takes every key; I (Back on a gamepad) opens the bag
    if (panel.isOpen()) { panel.key(k); continue; }
    if (mapView?.open && (k === 'KeyM' || k === 'Escape')) { mapView.toggle(false); continue; }
    if (k === 'KeyM' && mapView) { mapView.toggle(); continue; }
    if (k === 'KeyN' && !flags.暂停) { hud.notify(audio.toggleMute() ? '静音' : '声音开了'); continue; }
    if (k === 'KeyR') goHome();
    if (k === 'KeyT') flags.慢放 = !flags.慢放;
    if (k === 'KeyP') flags.暂停 = !flags.暂停;
    if (k === 'Backslash') wb.colliders();
    if (k === 'KeyY') wb.tags();
    if (k === 'Quote') wb.assets();
    if (k === 'KeyH') hud.toggleHelp();
    if (k === 'Escape' && !choosing() && peopleMod?.dismiss()) continue;
    if ((k === 'Escape' && !choosing() && !mapView?.open) || k === 'Pad9') hud.toggleMenu();
    if (k === 'Backquote') { if (con) con.toggle(); else feel.toggle(); }
    const m = /^Digit(\d)$/.exec(k);
    if (m) { if (choosing()) chooser().choose(Number(m[1]) - 1); else goTo(hud.ids[(Number(m[1]) + 9) % 10]); }
    if (k === 'Escape' && choosing()) chooser().cancel();
  }

  // the buttons with a tap and a hold (the bag, the great powers): which action a press is depends on the
  // situation (actions.js); a press begun while the game waited (a panel open, a choice) is not one
  const sit = situation();
  for (const b of ['bag', 'power']) {
    if (hadPanel || waiting() || (b === 'power' && modes.now.id !== 'body')) { presses[b].cancel(inp.down[b]); continue; }
    const p = presses[b].step(inp.down[b], dt, holds(b, sit), inp.hit[b]);
    const a = p && actionFor(b, p, sit);
    if (!a) continue;
    if (a.id === 'bag') openBag();
    else if (a.id === 'orders' && !finished) command.open();
    else if (a.id === 'swap') { const id = world.equip.swapWeapon(); hud.notify(id ? `拿起${world.items.get(id)?.name || id}` : '背包里没有别的武器'); }
    else if (a.id === 'thunder') edge.power = true;
    else if (a.id === 'slow') edge.slow = true;
  }

  // the wheel: open while its button is held (a phone's tap opens it until a choice); the mouse or the right stick
  // points, the mouse wheel goes round a slot; let go takes it. The view does not turn meanwhile
  const wheelOk = !!actionFor('wheel', 'held', sit) && !waiting() && modes.now.id === 'body'; // the hero's own: not from above
  if (wheelOk && inp.hit.wheel && input.device === 'touch') { if (wheel.isOpen) { wheel.close(); wheelTouch = false; } else wheelTouch = true; } // tapped again: closed, nothing changed
  const wheelHeld = wheelOk && ((inp.down.wheel && input.device !== 'touch') || wheelTouch);
  if (wheelHeld && !wheel.isOpen) wheel.open(wheelOf(world));
  if (wheel.isOpen) {
    wheel.aim(-inp.look[0] / MOUSE_PX, inp.look[1] / MOUSE_PX);
    if (inp.zoom) wheel.cycle(Math.sign(inp.zoom));
    inp.look = [0, 0]; inp.zoom = 0; inp.flick = 0;
    if (!wheelOk) { wheel.close(); wheelTouch = false; } else if (!wheelHeld) wheelTake();
  }
  wheelView?.show(wheel.readout(), { coarse: input.device === 'touch' });

  // F in a game with more than one way of playing: a tap is F as ever (on its release), held it goes to the next mode
  if (sit.hasModes) {
    const p = hadPanel || waiting() ? presses.use.cancel(inp.talkHeld) : presses.use.step(inp.talkHeld, dt, true, inp.talkPressed);
    if (!waiting()) inp.talkPressed = p === 'tap'; // (a panel or a choice open takes F as it always did)
    if (p === 'hold') switchMode();
  }
  // from above: the pointer points (a click, a tap; F at what is under it), drags the ground, the wheel zooms
  const fromAbove = modes.now.id === 'top';
  if (fromAbove) {
    const ts = targetsOf(mods); const reach = modes.now.view.reach;
    const ptr = inp.pointer || { taps: [], drag: [0, 0] };
    // under the mouse; with a gamepad (no pointer) the middle of the screen: the stick pans it over a place, F there
    const at = ptr.hover && input.device !== 'pad' ? ptr.hover : input.device === 'pad' ? [innerWidth / 2, innerHeight / 2] : null;
    const g = at && !waiting() ? groundAt(at[0], at[1]) : null;
    // a place there, else the ground itself where things go anywhere (place.js): its word says why not, when not
    const under = (p) => (p ? nearestTarget(ts, p, reach) || groundTargetOf(mods, p) : null);
    hoverT = under(g);
    for (const [x, y] of waiting() ? [] : ptr.taps) {
      const t = under(groundAt(x, y));
      if (t && t.ok !== false) pendingPoint = t; else hud.notify(t?.word || '这里没有能摆、能建的地方', 'toast');
    }
    if (inp.talkPressed && hoverT) { if (hoverT.ok !== false) pendingPoint = hoverT; else hud.notify(hoverT.word, 'toast'); }
    inp.talkPressed = false;
  }
  // edges of held buttons go to exactly one physics step
  if (inp.jumpPressed) edge.jump = true;
  if (inp.crouchPressed) edge.crouch = true;
  if (inp.attackPressed) edge.attack = true;
  if (inp.rollPressed) edge.roll = true;
  if (inp.lockPressed) edge.lock = true;
  if (inp.hookPressed) edge.hook = true;
  if (inp.hookReleased) edge.hookUp = true;
  if (inp.talkPressed) {
    if (shownFocus) edge.optPick = shownFocus.options[shownFocus.pick];
    else edge.talk = true;
  }
  // 对准 on a person (SR.3): the wheel or a flick of the right stick moves the pick in its list (not the view's zoom)
  const focusing = !!shownFocus;
  if (focusing && (inp.zoom || inp.flick)) edge.optMove = Math.sign(inp.zoom || inp.flick);
  if (pickTap != null) { edge.optPick = pickTap; pickTap = null; }
  if (inp.flick && !focusing) edge.flick = inp.flick;

  // aiming the hook off the ground (in the air, on the line) slows time down
  const hk = hookMod?.readout();
  const hookAim = !!(hk?.has && inp.hook);
  // a gun raised (SR.2) aims the same way: the view over the shoulder, the crosshair
  const gunAim = !!cb.readout().aiming;
  const aiming = hookAim || gunAim;
  // aiming in the air (the hook's or a gun's) slows time: the rule's in combat.js (timeScaleOf)
  const scale = (flags.慢放 ? 0.25 : 1) * timeScaleOf({ aiming, mode: ch.mode, wheel: wheel.isOpen });
  if (waiting()) { acc = 0; edge = { ...NO_EDGE }; if (document.pointerLockElement) document.exitPointerLock(); } else if (!flags.暂停) acc += dt * scale; else if (inp.pressed.has('KeyN')) acc += DT;
  const move = fromAbove ? [0, 0] : cam.toWorld(inp.stick);
  const events = []; const mechEvents = [];
  while (acc >= DT) {
    steps++;
    if (director) {
      const d = director.step(DT, { feet: ch.feet, foes: cb.foes.filter((f) => !f.gone || f.dormant).map((f) => ({ id: f.id, name: f.def?.name, at: f.ch.feet, asleep: !!f.dormant, up: !f.dormant && !f.asleep && f.hp > 0 && f.act?.kind !== 'down' })) });
      drive = d.input; if (d.say) stageBar.say(d.say);
      if (d.again) { goHome(); stageBar.say('再来一遍'); }
      cb.hero.hp = cb.hero.hpMax; // watched, the hero is never felled: the show goes on (it still reels when struck)
    }
    prevFeet = [...ch.feet];
    for (const f of cb.fighters) prevOf.set(f, [...f.ch.feet]);
    phys.step(DT);
    cb.step(auto ? autoIntent() : modes.body({
      move, jump: inp.jump, crouch: inp.crouch, sprint: inp.sprint, walk: inp.walk, jumpPressed: edge.jump, crouchPressed: edge.crouch,
      attack: inp.attack, attackPressed: edge.attack, guard: inp.guard, rollPressed: edge.roll, lockPressed: edge.lock, lockSwitch: edge.flick, camYaw: cam.yaw, view: firstPerson ? 'first' : null, aim: cam.aimRay(),
    }), DT);
    mx.step(DT);
    mechEvents.push(...mx.events);
    const point = pendingPoint; pendingPoint = null; // a place pointed at from above, to this step (modes.js)
    stepMods(mods, DT, auto ? { camYaw: cam.yaw, aim: cam.aimRay() } : fromAbove ? { camYaw: cam.yaw, aim: cam.aimRay(), point } : { hookHeld: inp.hook, hookPressed: edge.hook, hookReleased: edge.hookUp, talkPressed: edge.talk, powerPressed: edge.power, slowPressed: edge.slow, aim: cam.aimRay(), lock: !!inp.lockHeld, camYaw: cam.yaw, optMove: edge.optMove, optPick: edge.optPick });
    events.push(...cb.events); // include real blows from the modules (towers, companions, world effects)
    for (const m of mods) mechEvents.push(...m.events);
    plays.step(); mechEvents.push(...plays.events);
    if (plays.wantMode && plays.wantMode !== modes.now.id && !auto && modes.set(plays.wantMode)) enterMode();
    world.step();
    saver.tick();
    const to = staged ? null : trip.step(DT);
    if (to) leave(to.hash);
    // day goes over to night and back (样板关 SP.6/SP.9): said, saved, and the page loads the other half
    const turn = staged ? null : mods.map((m) => m.next?.()).find(Boolean);
    if (turn && !turning) {
      turning = true; hud.notify(turn.say, 'phase');
      // The iframe reloads on defeat. Keep one local snapshot on the studio's frame until it changes.
      if (turn.why === 'lost' && window.frameElement?.hasAttribute('data-keep-loss')) {
        window.frameElement.dispatchEvent(new CustomEvent('workshop-loss', { detail: sceneOf({ levelName, level, world, mods }) }));
      }
      try { sessionStorage.setItem('glf-said', turn.say); } catch { /* */ }
      // the same level again (night, day, a building up): where the trip came in from no longer counts
      const q = new URLSearchParams(location.hash.slice(1)); q.delete('view'); q.delete('back'); if (!q.get('level')) q.set('level', levelName);
      setTimeout(() => leave(q.toString()), 1200);
    }
    edge = { ...NO_EDGE };
    acc -= DT;
  }
  for (const e of events) {
    if (e.type === 'hit') audio.sfx('hit', { big: e.dmg >= 4 });
    else if (e.type === 'block' || e.type === 'parry') audio.sfx('block');
    else if (e.type === 'swing' && e.by === 'hero') audio.sfx('swing');
    else if (e.type === 'shoot') audio.sfx(e.ball ? 'shot' : 'swing');
    else if (e.type === 'down') audio.sfx('down');
    // a guard grows unsure ("?") or is sure ("!"), near enough to matter (sense.js)
    else if ((e.type === 'mind' && e.mind === 'look') || e.type === 'spotted') {
      const g = cb.foes.find((f) => f.id === e.by);
      if (g && Math.hypot(g.ch.feet[0] - ch.feet[0], g.ch.feet[2] - ch.feet[2]) < hud.ui.marks.near) audio.sfx(e.type === 'spotted' ? 'spot' : 'hmm');
    }
  }
  for (const e of mechEvents) {
    if (e.type === 'hook') audio.sfx('hook');
    else if (e.type === 'flash') audio.sfx('thunder', { near: false });
    else if (e.type === 'wave') audio.sfx('wave');
    else if (e.type === 'power') audio.sfx(e.id === 'slow' ? 'slow' : 'thunder', { near: true });
  }
  for (const e of events) if (e.type === 'bolt') audio.sfx('thunder', { near: true });
  {
    // footsteps by the hero's speed, soft crouching; a splash going into the water; the piece the world calls for
    const r = ch.readout(); const swim = ch.mode === 'swim';
    if (swim && !wasSwim) audio.sfx('splash'); wasSwim = swim;
    stepT -= dt * (r.grounded && !swim ? Math.min(2.6, r.speed / 2.2) : 0);
    if (stepT <= 0 && r.grounded && r.speed > 0.8 && !swim) { stepT = 0.5; audio.sfx('step', { soft: ch.crouch }); }
    const boss = cb.foes.some((f) => f.def?.boss && f.hp > 0 && f.aware && Math.hypot(f.ch.feet[0] - ch.feet[0], f.ch.feet[2] - ch.feet[2]) < 30);
    audio.setMood(moodOf({ phase: level.phase, alarm: cb.alarm, boss, storm: level.weather === 'storm' }));
  }
  // what happened, said on screen by its weight (ui.js kinds: a banner, an alert that jumps the queue, a toast)
  const FIGHT_SAY = { parry: (e) => e.by === 'hero' && '弹开！', rage: (e) => e.text, down: (e) => e.to === 'hero' && '倒下了…', guardBreak: (e) => e.to === 'hero' && '防被破了', drown: (e) => e.to === 'hero' && '淹没了…', takedown: () => '从背后放倒了', spotted: () => '被发现了！', bark: () => '狗叫了！', phase: (e) => e.text };
  for (const e of events) { const t = FIGHT_SAY[e.type]?.(e); if (t) hud.notify(t, kindOf(hud.ui, e.type)); }
  // a talk with a merchant ends: its shop opens (a panel: the game waits)
  const shopEv = mechEvents.find((e) => e.type === 'shop');
  if (shopEv && !panel.isOpen() && peopleMod?.shop(shopEv.id)) panel.open(shopPanel(world, peopleMod.shop(shopEv.id), shopEv.mode, { used: usedItems }));
  // a bounty board looked at, or a talk with a person who has bounties ends: the bounty panel
  const questEv = mechEvents.find((e) => e.type === 'board' || e.type === 'quests');
  if (questEv && !panel.isOpen() && questEv.quests.length) panel.open(questPanel(world, { title: questEv.type === 'board' ? questEv.name : `${questEv.name}的悬赏`, ids: questEv.quests }));
  // the helm at act 3's end (样板关 SP.17): choose the relics to carry, then the game again on a harder sea
  if (mechEvents.some((e) => e.type === 'restart') && !panel.isOpen() && campSpec) {
    panel.open(restartPanel(world, { keep: campSpec.harder?.keep ?? 3, go: (ids) => {
      world.replace(newCycle(world.meta(), campSpec, ids));
      try { sessionStorage.setItem('glf-said', `第 ${world.state.stats.cycle + 1} 轮：海更凶了，带着 ${ids.length} 件遗物回到外港镇`); } catch { /* */ }
      leave(tripHash({ level: home || levelName, game, back: 'restart' }));
    } }));
  }
  // a run won whose gameplay goes on to the next (plays.js after; SB.5): what it brought, then the next run, harder
  const wonEv = mechEvents.find((e) => e.type === 'play-won' && e.after === 'next');
  if (wonEv && !staged) {
    finished = wonEv;
    setTimeout(() => { if (!resultOpened) openNextRun(wonEv); }, 1800); // the banner first
  }
  for (const e of mechEvents) {
    const text = { pickup: `拿到${e.name}`, unlock: '用钥匙开了门', switch: '开关打开了', break: '墙碎了', crack: `墙裂了（还要 ${e.hp} 下）`, checkpoint: '到了存档点', goal: '通关！' }[e.type] || e.text;
    if (e.type === 'play-phase') hud.modeHint(text, kindOf(hud.ui, e.type));
    else if (text) hud.notify(text, kindOf(hud.ui, e.type));
  }
  const a = acc / DT;
  const lerp3 = (p, q) => [p[0] + (q[0] - p[0]) * a, p[1] + (q[1] - p[1]) * a, p[2] + (q[2] - p[2]) * a];
  const feet = lerp3(prevFeet, ch.feet);
  const feetOf = (f) => lerp3(prevOf.get(f) || f.ch.feet, f.ch.feet);
  const focusHeight = ch.crouch ? 0.95 : ch.mode === 'swim' ? (ch.headUnder ? 0.9 : 1.25) : 1.55;
  // the camera frames a foe locked on, or a person 对准 picks (SR.3)
  const fo = peopleMod?.readout().focus; const foAt = fo ? peopleMod.shapes().find((x) => x.id === fo.id)?.at : null;
  const lk = cb.lock; const lockAt = lk ? feetOf(lk) : foAt ? [...foAt] : null;
  // a stage that is watched or walked round turns slowly round by itself while nobody turns it (stage.js)
  const turnBy = auto && !inp.look[0] && !inp.look[1] && !flags.暂停 ? [0.35 * dt, 0] : inp.look;
  if (auto && staged.kind === 'look' && turnBy !== inp.look) { lookT += turnBy[0]; if (lookT > Math.PI * 2 && !picked) showExhibit(lookAt + 1); }
  // walked round, the view goes round the thing itself and nothing stops it (it may stand inside a wall)
  const ex = auto && staged.kind === 'look' ? staged.exhibits[lookAt] : null;
  if (ex) { orbit.yaw += turnBy[0]; orbit.pitch = Math.max(-0.1, Math.min(1.2, orbit.pitch + turnBy[1])); orbit.dist = Math.max(3, Math.min(40, orbit.dist * (1 + (inp.zoom || 0) * 0.1))); }
  if (fromAbove) topView.step(dt, { pan: inp.stick, drag: inp.pointer ? [inp.pointer.drag[0] / innerHeight, inp.pointer.drag[1] / innerHeight] : null, zoom: inp.zoom });
  const c = fromAbove ? topView.where() : ex ? orbitView(ex) : cam.update(dt, { target: feet, focusHeight, look: turnBy, zoom: focusing ? 0 : inp.zoom, lockAt, framePair: !lk && !!foAt, aim: aiming });
  const st = stormMod?.readout();
  // on the deck the view rolls with it (half the deck's lean: enough to feel, not enough to sicken)
  const roll = st && stormMod.onDeck(ch.feet) ? st.roll * 0.5 : 0;
  const room = roomAt(level.rooms, ch.feet);
  if ((room?.id || null) !== roomWas) { roomWas = room?.id || null; if (room?.name) hud.notify(room.name, 'place'); }
  view.render(ch, c, flags.暂停 ? 0 : dt * scale, { feet, fromAbove, phys, feetOf, events, roll, flash: cb.flash || 0, room, roofTime: hud.ui.fade.roof });
  const fr = cb.readout();
  const talk = peopleMod?.readout();
  shownFocus = talk?.open?.kind === 'person' || fromAbove ? null : talk?.focus;
  const ch0 = chooser(); const cardsOut = ch0 && ch0 !== cardsMod ? { ...(cardsMod?.readout() || {}), choice: choiceOf(ch0) } : cardsMod?.readout();
  // the attack button says what it does with the weapon in hand; 换武器 while there is another
  input.setGunUp?.(!!cb.hero?.wpn?.aim && !!cb.readout().aiming);
  if (hasBag) { const H = cb.hero; const gun = !!H?.wpn?.combo?.[0]?.shot; const up = !!cb.readout().aiming; input.showWeapon(gun ? (H.reloadT > 0 ? '装弹' : up ? '开枪' : '举枪') : '攻击'); }
  // the phone's bag and power buttons: what a tap and a hold do now (actions.js), lit when a power is ready
  input.showButtons(available(sit), { power: !!powersMod && (powersMod.ready('thunder') || powersMod.ready('slow')) });
  const act = panel.isOpen() || chat?.isOpen() || fromAbove ? null : fAction(mods);
  hud.pointing(fromAbove && hoverT ? { ...hoverT, h: 1.4 } : null, view.project); showMode();
  view.setPick(fromAbove && hoverT?.at && !waiting() ? { at: hoverT.at, ok: hoverT.ok !== false, r: hoverT.r } : null); // green or red under the pointer
  // Map navigation does not pause the world. If an interaction takes over,
  // close the map so one dismissal goes straight back to the scene.
  const paused = waiting();
  if (mapView?.open && (paused || wheel.isOpen)) mapView.toggle(false);
  document.body.classList.toggle('dim', paused || !!mapView?.open);
  const spot = act ? fSpot(mods) : null;
  input.showAct(act, !talk?.open && !talk?.focus ? spot?.name || cardsOut?.near?.name || '' : ''); // the F button, named for what F would do (opens a chest, talks…)
  // the status line: gold, the weapon in hand, the night's clock, who has seen the hero, the powers
  const rd = mods.find((m) => m.id === 'raid')?.readout(); const w = cb.watchOut?.() || {}; const pw = powersMod?.readout();
  const wpn = world.state.equip?.weapon;
  const wName = wpn ? world.items.get(wpn)?.name : cb.weapon === 'fists' ? '空手' : null;
  const status = {
    gold: hasBag || command || level.line ? world.state.wallet?.gold : null,
    // nothing in the hand says so; a gun reloading says so (SC.17: empty, it fires nothing)
    weapon: wName && (fr.reload > 0 ? `${wName}　装弹 ${fr.reload.toFixed(1)} 秒` : wName),
    night: rd?.night ? { left: rd.left } : null, alarm: !!cb.alarm, seen: !!w.seen, sus: w.sus || 0, wanted: rd?.wanted || 0,
    power: pw && (pw.thunder || pw.slow) ? { meter: pw.meter, ready: powersMod.ready('thunder') || powersMod.ready('slow') } : null,
    chips: [...plays.chips(), ...mods.flatMap((m) => m.chips?.() || [])], // which run it is (第 2 夜), and any module's own line on the status bar
  };
  hud.update({ ...ch.readout(), fight: ch.anim.fight?.pose }, { fps, flags, dt, fight: { ...fr, lockName: lk?.name }, mechs: mx.readout(), mods: mods.map((m) => m.text?.()).filter(Boolean), tasks: world.quests.lines(), status, act, spot, project: view.project, aim: fromAbove ? null : hookAim ? { ok: !!hookMod.target()?.ok } : gunAim ? { ok: !!fr.aimOn } : firstPerson ? { ok: false } : null, talk, cards: cardsOut, minds: cb.minds?.(hud.ui.marks.near), loud: cb.heroLoud || 0 });
  if (mapView) {
    // The quest route may be cached. A live marker must disappear as soon
    // as its target is lost or recruited, including when a choice pauses play.
    const live = mods.map((m) => m.guide?.()).find(Boolean);
    nextAt -= dt;
    if (live || nextAt <= 0) {
      nextAt = live ? 0 : 0.25;
      next = live || nextThing({ level, world, quests: spec.quests || [] });
    }
    const tr = thingsMod?.readout?.() || {}; const opened = new Set(tr.opened || []); const gates = tr.gates || {};
    const spots = level.spots.map((s) => ({ kind: s.kind, at: s.at, opened: opened.has(s.id), open: s.kind === 'gate' ? gates[s.id] === 'open' : undefined }));
    const foes = actorsForMap(cb, ch.feet);
    mapView.update({ feet, yaw: ch.yaw, camYaw: cam.viewYaw, next, spots, foes });
  }
  feel.sample(flags.暂停 ? 0 : dt * scale, ch);
  con?.frame(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
boot?.remove();

// Only the embedding studio reads this, on an explicit press. Use a real hit, not a fallback in the sky.
if (!staged && window.parent !== window) window.workshop = {
  capture(x, y) {
    if (x == null) return sceneOf({ levelName, level, world, mods });
    const r = view.ray(x, y);
    const hit = phys.ray(r.from, r.dir, 600);
    return hit ? sceneOf({ levelName, level, world, mods }, hit.point) : null;
  },
};
// for scripts (screenshots, checks): the live objects
window.__act = { ready: true, staged, ch, cb, mx, mods, plays, world, panel, wheel, cam, phys, level, levelName, goTo, openLevel, feel, build, modes, topView, switchMode, view, get steps() { return steps; } };
