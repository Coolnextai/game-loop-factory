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
import { openPhysics } from './physics-view.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { unpack, prepareRoutes, initial, initialName } from './packs.js';
import { published } from './release.js';
import { buildLevel } from './level.js';
import { practiceGuide } from './practice.js';
import { attireOf, pickAttire, outfitOfGear } from './attire.js';
import { wardrobePanel, keepOutfit, keptOutfit } from './wardrobe-panel.js';
import { outfitKey, OUTFITS } from './outfits.js';
import { createPhysics } from './physics.js';
import { createAvatar } from './avatar.js';
import { createCombat, WEAPONS, timeScaleOf } from './combat.js';
import { createMechs } from './mechs.js';
import { createMods, stepMods, fAction, fSpot } from './mods/index.js';
import { kindOf, roomAt, titleCard } from './ui.js';
import { createWorld, startMeta, newCycle, nextRun, campMorning, HARDER } from './world.js';
import { itemTable } from './items.js';
import {estateMenu} from './estate.js';
import {forgePage} from './forge-ui.js';
import { developerMenu, playtest } from './playtest.js';
import { readSave, createSaver } from './save.js';
import { carryOver, settled } from './dawn.js';
import { withGame, createTrip, BACK_TEXT, tripHash } from './trip.js';
import { directionOf, drawingOf } from './direction.js';
import { appearance } from './presentation.js';
import { playSaveSlot, withParts } from './parts.js';
import { stageOf, createDirector } from './stage.js';
import { createStageBar } from './stagebar.js';
import { createSteady } from './steady.js';
import { createPulse, pulseTag } from './pulse.js';
import { checkupPanel, measure, report, TRIAL } from './checkup.js';
import { readEdits, editAndKeep, undoLast } from './edit.js';
import { createChat } from './chat.js';
import { connectedDesktop } from './desktop.js';
import { gameOf, remakeAndKeep, ask, hintsOf, apply as applyChanges } from './remake.js';
import { runMap } from './campaign.js';
import { trialRun, sceneOf } from './trial.js';
import { tryOf, tryMeta } from './tries.js';
import { resolveLevel } from './dungeon.js';
import { createView } from './view.js';
import { wornLooks, looksOf, lookOf, weaponLook } from './looks.js';
import { createInput } from './input.js';
import { createHud } from './hud.js';
import { FN } from './props.js';
import { createFeelPanel } from './feel.js';
import { createConsole, consoleOn, wearIn } from './console.js';
import { loadLibrary } from './clips.js';
import { createMoveBench } from './bench.js';
import { createPanel, bagPanel, chestPanel, shopPanel, questPanel, restartPanel, runPanel } from './panel.js';
import { whyNotNode, buyNode, nextMapOf } from './mods/grow.js';
import { armsOf, nextArm, createArmsBar, NOTCH } from './armsbar.js';
import { itemIcon } from './loadout.js';
import { createWheel, createWheelView, wheelOf, applyChoice } from './wheel.js';
import { usedOf } from './sources.js';
import { CAMP_RADIUS } from './mods/waves.js';
import { actorsForMap, createMapView } from './mapview.js';
import { nextThing } from './guide.js';
import { createAudio, moodOf } from './audio.js';
import { createPerformance } from './performance.js';
import { artBar } from './artbar.js';
import { BUTTONS, actionFor, available, holds, createPress, management } from './actions.js';
import { createPlays, nextWords } from './plays.js';
import { createTally, createNumberLayer } from './numbers.js';
import { BODILY } from './ways.js';
import { tradePage } from './trade-ui.js';
import { battleSpec } from './battle.js';
import { createBattleUI } from './battle-ui.js';
import { createModeState, createTopView, targetsOf, nearestTarget, groundTargetOf, modeWords } from './modes.js';

const DT = 1 / 60;
const params = new URLSearchParams(location.search);
const hashLevel = new URLSearchParams(location.hash.slice(1)).get('level');
const boot = document.getElementById('boot');
const say = (t) => { if (boot) boot.textContent = t; };
say('加载关卡…');
const loadLevel = async (name) => {
  if (initial && name === initialName) {
    const early = await initial;
    if (early) return structuredClone(early);
  }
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
const session=playtest(trial ? trial.store : store);
const progress = raw.practice?.lessons ? null : session.store;
if(params.get('dev')==='1'){
  session.enter();session.state.hero=true;
}
const campSpec = levelName === root ? (raw.camp ? raw : null) : await fromGame(game, root);
const saveSlot = trial ? game : playSaveSlot(game, campSpec || raw);
// Reopening a game from its card has no trip hash. Follow the saved wins before cleaning the bag
// against the active map's items. Switching a map is a new night, never a dungeon trip back on death.
if (!handed && !params.has('stage') && !home && levelName === root && raw.grow?.next && withParts(raw).grow?.next) {
  const cycle = readSave(progress, saveSlot).meta?.stats?.cycle ?? (trial ? trial.night - 1 : 0);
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
if (spec.physics) {
  say('加载物理场景…');
  await RAPIER.init();
  openPhysics(RAPIER, spec, saveSlot, staged ? null : progress);
  boot?.remove();
} else {
// the game a sentence changes: the camp and the dungeons behind its gates (as they are now)
const campGame = campSpec && !handed ? await gameOf(root, (n) => fromGame(game, n), { camp: structuredClone(campSpec) }) : null;
// the save (save.js, W2.11): what is kept between runs, one per game (a level by its name, one handed over in the link
// by its name; a camp and the dungeons entered from it share the camp's: trip.js). Read before the level is built:
// what stands in it (a smithy paid for) and whether it is night (a raid under way) come from it (样板关 SP.4)
const saved = readSave(staged ? null : progress, saveSlot, { items: itemTable(spec.items || []), quests: (spec.quests || []).map((q) => q.id) });
const meta0 = staged ? startMeta(spec) : saved.meta || (trial ? trial.start(spec) : tried ? tryMeta(tried, startMeta(spec)) : spec.start ? startMeta(spec) : null);
// Let the player read the title during setup, with the loading status
// still visible. Keep the full transition for a changed day/night title.
const titleStart = spec.presentation?.trails?.frontier && spec.title && boot ? performance.now() : null;
if (titleStart != null) boot.dataset.title = spec.title;
const regroup=!!spec.waves?.watch?.regroup && !staged;
const routeBytes=regroup ? new Map() : null;
const routesFor=cycle=>!staged && spec.presentation?.trails?.frontier && build?.routes &&
  prepareRoutes(build.routes,handed ? null : levelName,cycle,routeBytes);
const prepare=routesFor(meta0?.stats?.cycle || 0);
// Fetch only the selected look in parallel with physics and world creation.
// Do not delay control for a slow or unavailable optional model.
const direction = directionOf(spec, params.get('cues'));
const drawing = params.get('drawing') || spec.parts?.artStyle;
const requestedArt = params.get('art') || direction.style || (drawing && drawing !== 'original' ? 'valley' : null);
const pack=appearance(requestedArt).world?.pack;
const models = new Map();
if(pack) {
  const id=drawingOf(drawing).id;
  for(const path of [pack, ...(id!=='original' ? ['assets/drawing-'+id+'.glb'] : [])]) {
    const entry = build?.models?.[path];
    if (entry) {
      models.set(published(path), unpack(published(entry.file),entry,'high').catch(() => null));
      continue;
    }
    const hint=document.createElement('link');
    hint.rel='preload'; hint.as='fetch'; hint.crossOrigin='anonymous';
    hint.href=published(path);
    document.head.append(hint);
  }
}
say('加载动作和物理引擎…');
const [animationData] = await Promise.all([
  typeof __ACT_CLIPS__ === 'undefined' ? fetch(published('anim/ual.json')).then(r => r.json()) : __ACT_CLIPS__,
  RAPIER.init(),
]);
const lib = loadLibrary(animationData);

// A watch reuses the browser, terrain and rendering resources. New rules,
// bodies and nav crowds are made together from one clean dawn checkpoint.
// ahead: { rest, settle }: made while the old one is still being played. It rests between the heavy parts, and
// settle gives the meta as it stands at the very end, from where nothing waits any more.
async function startWatch(meta,prepare,restore,terrains=null,source=spec,ahead=null) {
  let cb;
  const level = buildLevel(source, { meta, terrains, phase: meta?.stats?.raid ? 'night' : null });
  await ahead?.rest();
  const phys = createPhysics(RAPIER, level);
  try {
    // Reloading on the road at dusk must not teleport a traveller home.
    // Keep the actual spawn intact for respawns and the next morning.
    const trail=level.waves?.watch?.clock && meta?.world?.[level.name]?.traveller;
    const resume=Array.isArray(trail) && trail.length===3 && trail.every(Number.isFinite)
      && Math.abs(trail[1]-(level.groundAt(trail[0],trail[2]) ?? Infinity))<9;
    // The land may have been drawn anew since. Never stand him inside a hill.
    const { body: ch, follow: followBody } = createAvatar(phys, { pos: resume ? [trail[0],Math.max(trail[1],level.groundAt(trail[0],trail[2])+.05),trail[2]] : level.spawn, yaw: level.spawnYaw, tune: level.move || {} });
    await ahead?.rest();
    cb = createCombat(phys, level, { hero: ch });
    cb.testing=session.state;
    const navigation = prepare && prepare(cb.nav);
    if (restore) await navigation;
    if (ahead) meta = await ahead.settle();
    const world = createWorld({ ...(meta ? { meta } : {}), start: spec.start, items: level.items, loot: level.loot, quests: level.quests, seed: level.seed, hero: ch, combat: cb, forge: level.homes?.forge, place: level.name, phase: level.phase });
    const mx = createMechs(phys, level, { hero: ch, combat: cb, world });
    cb.strikables = mx.strikables;
    const mods = createMods({ phys, level, hero: ch, combat: cb, mechs: mx, world });
    world.attach({ combat: cb, mechs: mx, mods });
    const modes = createModeState(level, mods, cb, world);
    const plays = createPlays(level, mods, modes);
    return {level,phys,ch,cb,world,mx,mods,modes,plays,navigation,followBody};
  } catch(error) {
    cb?.nav?.dispose();
    phys.world.free();
    throw error;
  }
}
let {level,phys,ch,cb,world,mx,mods,modes,plays,navigation,followBody}=await startWatch(meta0,prepare,saved.meta);
const seamless=regroup && !level.mechs.length &&
  !level.movers.length && !home && !staged && !spec.grow?.next;
const topView = createTopView();
// the view the game picked (parts.js: camp.parts.view; SU.20): the first person puts the eye in the hero's head
const firstPerson = spec.parts?.view === 'first';
const cameraMelee = direction.camera;
const counters = new Set(level.spots.filter(p => p.counterRoom).map(p => p.counterRoom));
const cabins = new Set(spec.presentation?.trails?.cabins || []);
const framing=spec.line?.squad?.camera;
const followCamera=()=>followBody({first:firstPerson,tune:framing});
function troopFrame(f){
  const heavy=f.squadRole==='battery' || f.squadRole==='mortar';
  return {dist:heavy?framing?.gunDist ?? 6.6:framing?.troopDist ?? 6.6,
    focusHeight:f.ch.T.height*.79+(heavy?framing?.gunLift || 0:framing?.height ? .34:0)};
}
let cam=followCamera();
const canvas = document.getElementById('view');
const wearLooks = looksOf(level.looks); // the looks as this game has them (SU.7)
// What is worn, the weapon in the metal the smith has brought it to (temper.js).
let homes = mods.find((m) => m.id === 'homes'), smithed = homes?.forge; // a new day brings new ones (bindWatch)
const gearLooks = () => { const out = wornLooks(world.state.equip, world.items, cb.weapon, wearLooks); if (out.weapon && smithed) out.weapon = { ...out.weapon, tier: world.state.equip.weapon ? smithed.tier(world.state.equip.weapon) : 0 }; return out; };
/** An item as it looks by itself. */
const pieceLook = (d, tier = smithed && d?.slot === 'weapon' ? smithed.tier(d.id) : null) => { const L = d?.slot === 'weapon' ? weaponLook(d.fight?.weapon || 'blade', wearLooks) : lookOf(d, wearLooks); return L && tier != null && d.slot === 'weapon' ? { ...L, tier } : L; };
// The clothes (attire.js): what the hero shows as it is, with a piece of gear on, or with a look picked. A coat drawn in
// full, or one picked by hand, takes the place of the plain vest that stands for the body slot.
const dressed = (gear = null, look = null) => {
  const { state, items } = world, looks = gearLooks(), picked = look ? pickAttire(state.attire, look.slot, look.id) : state.attire;
  if (gear) looks[gear.slot] = pieceLook(gear);
  if (picked?.body) looks.body = undefined;
  return { looks, outfit: attireOf(picked, gear?.slot === 'body' ? gear : items.get(state.equip.body)) };
};
const view = createView(canvas, level, { combat: cb, lib, mechs: mx, mods, presentation: spec.presentation,
  low: params.get('detail') === 'low', autoDetail: !params.has('detail'), keepPicture: params.has('keep'), packedModels: models,
  initialDrawing: drawingOf(drawing).id,
  flowers: params.get('flowers') || spec.parts?.flowers,
  worn: () => (spec.wardrobe ? dressed().looks : gearLooks()) });
// B / I opens the bag where available, otherwise the active module's shortcut.
let { hasBag, command } = management(world, mods);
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
function goHome() { if(practice)return practice.restart(); ch.teleport(level.spawn, level.spawnYaw); mx.reset(); for (const m of mods) m.reset(); world.reset(); fresh(level.spawn, level.spawnYaw, true); prevFeet = [...ch.feet]; cam.reset({ target: ch.feet, yaw: ch.yaw }); }
// other levels in the menu, by reloading the page on them: the camp (a camp and its dungeons, W2.12)
const levels = [
  { id: 'ranch', name: '山谷牧场' }, { id: 'beacon', name: '星火兽谷（塔防 × 捉宠）' }, { id: 'grove', name: '风铃原野（捉宠）' },
  { id: 'snowpost', name: '雪夜驿站（第一人称守线）' }, { id: 'oasis', name: '沙泉守卫（塔防）' },
  { id: 'harbor', name: '海盗岛小镇（样板关）' }, { id: 'camp', name: '营地：营地和地牢来回' },
  // written out when the site is built (scripts/daybreak.mjs, rebuild.mjs): there only where it has been
  ...[{ id: 'twilight', name: '暮光营地（手做）' }, { id: 'rebuild', name: '暮光营地（按愿望重建）' }].filter(l => build?.routes?.[l.id]),
].filter(l => !build?.only || build.only.includes(l.id)); // a page that carries a few levels offers those
const openLevel = (id) => leave(`level=${id}`);
// the training yard, and back to this game by its own directory (practice.js)
const toYard = () => {
  if (leaving) return; leaving = true;
  const url = new URL(location.href); url.search = new URLSearchParams({ level: 'yard', view: 'chains', from: levelName }); url.hash = '';
  hud.curtainDown().then(() => location.assign(url));
};
let waves=mods.find(m=>m.id==='waves');
function watchSaver() {
  const defence=mods.find(m=>m.id==='line');
  let opening;
  function checkpoint(meta){
    if(!waves?.clock)return seamless && waves?.held?nextRun(meta,spec,{rest:true}).meta:meta;
    if(waves.clock.raid && opening){
      // A refresh restarts the night from dusk, never from the morning
      // purse plus repeatable spoils. A fallen companion still needs pickup.
      if(meta.crew && opening.crew)for(const r of meta.crew.roster){
        const prior=opening.crew.roster.find(p=>p.id===r.id);
        if(!prior)continue;
        if(r.fallen)Object.assign(prior,{life:0,fallen:[...r.fallen],stored:false});
        else if(prior.fallen && r.stored){
          delete prior.fallen;
          Object.assign(prior,{stored:true,life:0,recover:r.recover});
        }
      }
      return opening;
    }
    const snapshot=structuredClone(meta);
    (snapshot.world[level.name]??={}).forts=defence.fortRows();
    snapshot.world[level.name].garrison=defence.garrison();
    if(cb.hero.hp>0)snapshot.world[level.name].traveller=[...ch.feet];
    else delete snapshot.world[level.name].traveller;
    if(waves.clock.raid)opening=snapshot;
    return snapshot;
  }
  return createSaver({ store:staged || modes.battle?.exercise || modes.battle?.defending ? null : progress, game:saveSlot, world, canSave:()=>!!waves?.clock || plays.canSave,checkpoint });
}
let saver=watchSaver();
// where the hero goes next: a gate walked into, or (in a dungeon entered from the camp) the goal or a fall
let trip = createTrip({ world, level: levelName, game, home });
let leaving = false;
// going (a gate, night falling, a fresh start): the screen goes black first, then the page loads the other place;
// the next page comes up from black with that place's title card (ui.js, 质量 SQ.1)
const leave = (hash) => {
  if (leaving) return; leaving = true; saver.now();
  try { sessionStorage.setItem('glf-curtain', '1'); } catch { /* */ }
  hud.curtainDown().then(() => { location.hash = hash; location.reload(); });
};
addEventListener('pagehide', () => (campWatch?.saver || saver).now());
const wipe = () => { saver.wipe(); leaving = true; hud.curtainDown().then(() => {
  if (campSpec?.grow?.next && levelName !== root) location.hash = tripHash({ level: root, game });
  location.reload();
}); };
// one sentence changes the game (edit.js, chat.js, W2.20): kept, then the page loads the game again (the save goes along)
const again = (said) => { try { sessionStorage.setItem('glf-said', said); } catch { /* */ } const q = new URLSearchParams(location.hash.slice(1)); q.delete('back'); setTimeout(() => leave(q.toString()), 900); };
// a run won whose gameplay goes on (plays.js after.won: next; SB.5): what it brought and what the next run brings, then
// the same place again from its start, harder (world.js nextRun: the level's harder), a share of the gold carried
let finished = null;
const fieldOpen = () => !finished || (regroup && waves?.aftermath);
let advancing = false;
let resultOpened = false;
function openNextRun(e) {
  if (waiting() || leaving || advancing) return;
  resultOpened = true;
  const p = plays.list.find((x) => x.id === e.play); const unit = p?.loop.unit || '趟';
  const g = spec; const m = world.meta(); const run = e.run;
  const carry = regroup && !g.grow?.next ? nextRun(m,g,{rest:true}).carried :
    Math.floor((m.wallet.gold || 0) * (g.harder?.carry ?? HARDER.carry));
  const map = nextMapOf(g.grow, run); // the next run on another map (SB.5b T1)
  const there = map && campGame?.dungeons[map.to];
  const chapters=e.play==='td' && g.waves?.watch?.chapters;
  const chapter=chapters?.[run-1], finale=chapter && run===chapters.length;
  const ahead = chapter ? [chapters[run]?.brief || '自由守夜开放 · 已有伙伴、装备和留守设施保留'] : nextWords(there || g, run - 1, { unit });
  const lines = [`现在有 ${m.wallet.gold} 金${carry ? `，带 ${carry} 金进下一${unit}，加在开局的钱上` : ''}`, ...(map ? [`下一${unit}换个地方守：${map.name}（新的地形、新的口子、新的敌人；强化点数和强化树带过去）`] : []), ...ahead];
  if(chapter){
    const enemy=g.harder?.drills?.find(d=>d.at===run && d.name);
    if(enemy)lines.push(enemy.name+' · '+enemy.hint);
  }
  lines.push(...mods.flatMap((m) => m.summary?.() || []));
  if (g.line?.keepSupplies) {
    const supplies = m.bag.map(x => world.bag.def(x.item).name + ' ×' + x.n);
    const forts = world.kept().forts?.filter((r) => !r.ruin).length;
    if (supplies.length) lines.push('背包带回　' + supplies.join('、'));
    if (forts && !map) lines.push('留守设施　' + forts + ' 处 · 天亮后修复');
  }
  let issue;
  const retry = (text) => { advancing = false; lines[issue] = text; if (!panel.isOpen()) panel.open(result, { onClose: regroup ? null : () => result.act(null, 'go') }); else panel.refresh(); hud.notify(text, 'alert'); };
  // the tree (SB.5b T4): the points held well gave, spent here; what is bought is in the kept stats (world.js newCycle)
  const st = world.state.stats;
  const tree = g.grow?.tree?.length ? { nodes: () => g.grow.tree, points: () => st.points || 0, has: (id) => (st.tree || []).includes(id), why: (id) => whyNotNode(g.grow, st, id), buy: (id) => { const no = buyNode(g.grow, st, id); return no || `点了${g.grow.tree.find((n) => n.id === id).name}`; } } : null;
  const rest = e.play === 'td';
  const gathering=regroup && rest;
  if (gathering) {
    const count=thingsMod?.spoils.length || 0;
    if(count) lines.unshift('尚有 '+count+' 份战利品 · 回营自动收取，背包满时留在原地');
  }
  if (chapter) {
    lines.unshift(chapter.end);
    lines.push('回营自动存档 · 本夜等级重置，强化树保留');
  }
  else if (rest) lines.unshift(gathering ? '回营后可以探索、补给、布防，点「开战」才入夜。' : '天亮了。关闭结算后可以探索、补给、布防，点「开战」才入夜。');
  issue=lines.length;
  const result = runPanel({ rest, gathering, chapter, finale, progress:chapter && [run,chapters.length], title: finale && chapter.closing ? chapter.closing : chapter ? `第 ${run} 夜 · ${chapter.name}　已守住` : `第 ${run} ${unit}赢了`, info: `最好：第 ${Math.max(m.stats?.best || 0, run)} ${unit}`, next: finale ? chapter.returnTo || '自由守夜' : chapters?.[run] ? `下一夜 · ${chapters[run].name}` : `第 ${run + 1} ${unit}${map ? `（${map.name}）` : ''}`, lines, tree, go: async () => {
    if (leaving || advancing) return;
    advancing = true;
    let to;
    try { to = map ? withGame(there || await fromGame(game, map.to), campSpec || g) : null; }
    catch (err) { retry(`下一关没打开，可以重试。${err.message}`); return; }
    const meta=nextRun(world.meta(), g, { to, rest }).meta;
    if (seamless && gathering && !to) {
      try { await resumeWatch(meta,true); }
      catch(err) { retry(err.message); }
      return;
    }
    if (!saver.advance(meta)) {
      retry(`下一${unit}的进度没存下，仍在本次结算。请检查浏览器存储权限或空间后重试。`);
      return;
    }
    try { sessionStorage.setItem('glf-said', rest ? '白天整备 · 准备好再点开战' : `第 ${run + 1} ${unit}${ahead.length ? `：${ahead.join('；')}` : ''}`); } catch { /* */ }
    const q = new URLSearchParams(location.hash.slice(1)); q.delete('view'); q.delete('back'); if (!q.get('level')) q.set('level', levelName);
    if (map) { q.set('level', map.to); q.set('game', game); } // the same save (the game's), on the next map
    leave(q.toString());
  } });
  // During cleanup, closing the report returns to the field. Only an
  // explicit return to camp replaces this night's simulation.
  panel.open(result, { onClose: rest && !gathering ? () => result.act(null, 'go') : null });
}
// with the model (remake.js, 样板关 SP.19): the whole game (every level behind the gates) changes; the key stays in this browser
const keyStore = { get: () => { try { return store.getItem('glf-deepseek-key') || ''; } catch { return ''; } }, set: (k) => { try { if (k) store.setItem('glf-deepseek-key', k); else store.removeItem('glf-deepseek-key'); } catch { /* */ } } };
const ownWork = asName && readEdits(store, asName)?.work;
const chat = (asName && !ownWork) || staged || trial ? null : campSpec && !handed && store && campSpec.chat === 'model' ? createChat({
  key: { ...keyStore, get: () => connectedDesktop() || keyStore.get() }, hint: `比如：${hintsOf(campSpec).join(' / ')}`,
  send: async (text, onStep) => {
    const e = readEdits(store, game);
    // the game as it is now: a try's game has that try's changes in it (fromGame); the model sees the levels' own names
    const base = await gameOf(root, (n) => fromGame(game, n), e?.game || campGame);
    const r = await remakeAndKeep(RAPIER, store, root, base, e?.history || [], text, {
      answer: (m) => ask(connectedDesktop() || keyStore.get(), m), onStep, as: game, before: e,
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
let assetList;
const wb = {
  art: () => art.toggle(),
  tags: () => hud.setLegend(view.setWhitebox(!view.whitebox), FN),
  colliders: () => { flags.碰撞体 = !flags.碰撞体; view.setColliders(flags.碰撞体, phys); },
  assets: async () => {
    if (view.assets) { await view.setAssets(false); hud.notify('换回白模'); return; }
    assetList ??= fetch(published('assets/manifest.json')).then(r=>r.ok ? r.json() : {}).catch(()=>({}));
    const manifest = await assetList;
    if (view.presentation.id !== 'plain') art.show('plain', view.presentation.pin);
    const n = await view.setAssets(true, manifest);
    hud.notify(n ? `换上素材清单里的模型：${n} 个（碰撞、玩法不变）` : '素材清单里还没有这一关用到的模型');
  },
};
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches || params.get('detail') === 'low';
const dev=developerMenu({session,prepare:()=>saver.now(),
  current:()=>({world,combat:cb,fort:!!level.line,grants:level.line?.camp?.grants,clock:waves?.clock,pets:mods.find(m=>m.id==='pets'),notify:text=>hud.notify(text),tests:hud.tests,yard:hud.tests && toYard}),
  exit:()=>{ const url=new URL(location.href);url.searchParams.delete('dev');
    if(url.href===location.href) location.reload(); else location.replace(url.href);
  }});
const invention = mods.find(m=>m.id==='invention');
const instructions = invention || (level.creation && mods.find(m=>m.id==='responses'));
const hud = createHud(level, { onGuide:instructions && (()=>instructions.showGuide()), reduced,onTest:dev.open, onFrames: () => frames.toggle(), onCheckup: () => examine(),
  bindOrbit:input.bindOrbit, onBrowse: i => pets?.browse(i), preview: view.preview,
  onCollect: ok => { if (ok) audio.accent([523, 659, 784]); },
  whitebox: wb, onMute: () => hud.notify(audio.toggleMute() ? '静音' : '声音开了'), onChat: chat ? () => chat.open() : null, onMode: () => switchMode(), onWipe: store && !spec.practice?.lessons ? wipe : null, onView: goTo, onSpawn: goHome, build, levels, current: levelName, onLevel: openLevel, onChoose: chooseOption, onBuy: (key,n)=>{ if(chooser()===field)field.buy(key,n); }, onOrder: orderFort, onSkip: () => chooser()?.cancel?.(), onPick: (i) => { pickTap = shownFocus?.options[i]; }, onLeave: () => peopleMod?.dismiss(), device: () => input.device });
// a bounty taken, done, turned in: said on screen
let justSaid = null; try { justSaid = sessionStorage.getItem('glf-said'); sessionStorage.removeItem('glf-said'); } catch { /* */ }
const back = justSaid || BACK_TEXT[tripQ.get('back')];
const place = spec.title || null;
{
  let came = false; try { came = !!sessionStorage.getItem('glf-curtain'); sessionStorage.removeItem('glf-curtain'); } catch { /* */ }
  const night = level.phase === 'night';
  const card = hud.ui.debug ? {} : titleCard({ why: night && /夜|天黑/.test(back || '') ? 'night' : !night && /天亮/.test(back || '') ? 'day' : 'level', place, night, cycle: meta0?.stats?.cycle, nightName: level.night?.hud || null });
  if (titleStart != null && card.title === spec.title) {
    hud.curtainUp({...card, elapsed:performance.now()-titleStart, ready:() => view.drawing.calls>0});
  } else if (came || card.title) hud.curtainUp(card);
  else hud.curtainUp();
  const said = back || saved.note;
  if (said) setTimeout(() => hud.notify(said, 'banner'), (card.title ? hud.ui.fade.card + hud.ui.fade.in : 0.5) * 1000);
}
const feel = createFeelPanel({ T: ch.T, C: cam.C, B: cb.C, bar: hud.benches, onOpen: () => hud.fold(false) });
// the test console (console.js, 12-14): every state of the game, seen and changed while it runs; the same panel on a
// computer and a phone (the 台 button, or `). Off for players: on in a build without build.json, with the level's
// debug, or with ?console in the address (kept in this browser until ?console=0)
const recent = []; // what came over the bus lately, newest first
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
const bench = createMoveBench({ lib, bar: hud.benches, onOpen: () => { hud.fold(false); if (feel.open) feel.toggle(); } });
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

let wayHeard = 0; let acc = 0; let steps = 0; let last = performance.now(); const pulse = createPulse(), frames = pulseTag(pulse, { store: staged ? null : progress, shown: !staged });
const NO_EDGE = { special:false, guard: false, jump: false, crouch: false, attack: false, roll: false, lock: false, hook: false, hookUp: false, talk: false, power: false, slow: false, flick: 0, optMove: 0, optPick: null };
let edge = { ...NO_EDGE }; let bowUp = 0;
// The first showMode() builds the action bar synchronously, before frame one.
// Its capability and layout inputs must already be available at that point.
let hookMod = mods.find((m) => m.id === 'hook');
let powersMod = mods.find((m) => m.id === 'powers');
const neat = hasBag && !!level.waves?.watch?.clock;
let turning = false;
// the situation the action table reads (actions.js FLAGS): worked out each frame from the modules
const situation = () => ({
  hasThunder: !!powersMod?.has('thunder'), hasSlow: !!powersMod?.has('slow'), hasBag,
  otherWeapon: hasBag && !!world.equip.spareWeapon(), canUse: true, hasHook: !!hookMod,
  handThrows: !!WEAPONS[cb.weapon]?.throw,
  handAims: !!WEAPONS[cb.weapon]?.aim, hasShield: !!cb.hero?.shield,
  hasModes: modes.list.length > 1,
  hasOrders: !!command, hasField:!!level.field,
});
// going to the next way of playing (held F, or the bar's button): nothing is lost on the way; the hero waits where
// From above the world runs. The hero waits until the player delegates.
let pendingPoint = null; let hoverT = null; let modeShown = '';
let defendingLastFrame = false, hadSpot = false;
const openBag = () => panel.open(bagPanel(world, { used: usedItems, hero: cb.hero, portrait: view.portrait, progress:mods.find(m=>m.id==='grow')?.progress(), chains:()=>mods.find(m=>m.id==='grow')?.chains?.(), light:id=>mods.find(m=>m.id==='grow').light(id),
  piece:(c,d,how)=>{ const coat=spec.wardrobe && d.slot==='body' && outfitOfGear(d); return view.piece(c,coat ? {...pieceLook(d),coat} : pieceLook(d),how); }, tryOn:d=>spec.wardrobe ? dressed(d) : {looks:{...gearLooks(),[d.slot]:pieceLook(d)}}, ...(spec.wardrobe && {tryLook:l=>dressed(null,l), attire:{picked:()=>world.state.attire, pick:(slot,id)=>{ const p=pickAttire(world.state.attire,slot,id); if(p) world.state.attire=p; else delete world.state.attire; }}}), sound:(id,o)=>audio.sfx(id,o), reduced,
  grade:d=>{ const w=smithed && d?.slot==='weapon' && smithed.weapons().find(x=>x.id===d.id), g=w && smithed.plan.grades[w.t]; return g ? {name:g.name,color:g.color,t:w.t,of:smithed.plan.grades.length-1,words:w.w.map(id=>smithed.plan.words[id]).filter(Boolean)} : null; } }));
let line=mods.find(m=>m.id==='line');
let field=mods.find(m=>m.id==='field');
let focusingFire=false;
let drill=null,campWatch=null,overview=false,followed=null,freeLook=0;
const war=seamless && modes.battle ? createBattleUI({
  current:()=>({battle:modes.battle,level,cb,waves,line,above:overview,device:input.device,project:view.project,ray:view.ray}),
  sync:syncBattle,exit:returnToCamp,retry:()=>enterDrill(drill),start:enterDrill,settings:()=>drill,
  resumeOrders(message){
    focusingFire=false;
    input.handover();
    edge={...NO_EDGE};pendingPoint=hoverT=pickTap=null;
    modeShown='';pausedBackdrop=null;
    if(message && !modes.battle.delegated)hud.notify(message,'toast');
  }
}) : null;
function syncBattle(above=false) {
  const b=modes.battle;
  if(above && !b.exercise){
    modes.set('top');modes.setAssist(true);enterMode();
  }
  cam.first=firstPerson && !b.delegated;
  overview=above && b.exercise;
  followed=null;freeLook=0;
  if(overview){
    const p=b.focus?.ch.feet || ch.feet;
    topView.start(p,cam.yaw);topView.height=29;
  }
  if(document.pointerLockElement)document.exitPointerLock();
  input.handover();
  input.setMode(overview?'top':modes.now.id);
  if(!overview && b.focus && !war.open){
    followed=b.focus;
    const h=followed.ch;
    cam.reset({target:h.feet,yaw:h.yaw,...(followed===cb.hero?{}:troopFrame(followed))});
    for(const f of b.live())prevOf.set(f,[...f.ch.feet]);
  }
  if(!b.delegated && modes.now.id==='body')cam.reset({target:ch.feet,yaw:cam.yaw});
  edge={...NO_EDGE};pendingPoint=hoverT=shownFocus=pickTap=null;
  modeShown='';hud.dismiss();showMode();war.update();
}
function shoulder(){
  if(modes.now.id==='top'){modes.set('body');enterMode();}
  if(modes.battle.watch())syncBattle();
}
const estate=estateMenu({
  current:()=>line?.industry,preview:view.preview,news:()=>homes?.news,sound:id=>audio.sfx(id),
  notify:()=>audio.accent([523,659]),
  place(id){
    if(modes.now.id!=='top')switchMode();
    if(modes.now.id==='top' && line.industry.locate(id)){
      focusingFire=false;
      centreCamp();showMode();
    }
  }
});
const trades=homes ? tradePage({current:()=>homes,pets:()=>mods.find(m=>m.id==='pets'),preview:view.preview,sound:(id,o)=>audio.sfx(id,o),saved:()=>saver.now(),reduced}) : null;
const smithy=homes?.forge ? forgePage({current:()=>homes,icon:itemIcon,piece:(c,d,t,how)=>view.piece(c,pieceLook(d,t),how),sound:(id,o)=>audio.sfx(id,o),saved:()=>saver.now(),reduced}) : null;
function useElement() {
  if(!field || waiting() || turning || line?.moving || !fieldOpen())return;
  focusingFire=false;
  field.open(modes.now.id==='top');
}
const aimFlag=document.createElement('div');
if(regroup){
  aimFlag.className='watch-target'; aimFlag.hidden=true;
  document.body.append(aimFlag);
}
function orderFort(key,arg) {
  const issue=line?.order(key,arg);
  if(issue) hud.notify(issue,'toast');
  pausedBackdrop=null;
}
function centreCamp() {
  const [x,z]=level.waves.watch.focus;
  topView.start([x,level.groundAt(x,z) ?? 0,z],0);
  topView.height=Math.min(45,Math.max(29,37*innerHeight/innerWidth));
}
function targetUnder(x,y) {
  if(!focusingFire) return null;
  let closest, reach=input.device==='touch'?38:25;
  for (const f of line.threats) {
    const [a,b,c]=f.ch.feet;
    const p=view.project([a,b+(f.ch.T.hover || 0)+f.ch.T.height*.55,c]);
    if(!p)continue;
    const d=Math.hypot(p[0]-x,p[1]-y);
    if(d<reach){reach=d;closest=f;}
  }
  return closest && {at:closest.ch.feet,word:'集火 · '+closest.name, foe:closest};
}
const pointHint = () => mods.map(m => m.pointHint?.()).find(Boolean);
function showMode() {
  if(waves?.spectating || modes.battle?.delegated){
    if(modeShown!=='watch'){hud.setMode(null);modeShown='watch';}
    return;
  }
  if (finished && !regroup) {
    if (modeShown !== 'result/' + modes.now.id) {
      hud.setMode({ id: modes.now.id, go: '查看结算', line: '', press: () => openNextRun(finished) });
      modeShown = 'result/' + modes.now.id;
    }
    return;
  }
  const extras = mods.map((m) => m.extra?.()).filter(Boolean);
  if(line?.industry?.open && line.industry.sites.length && !field?.held && !field?.armed)extras.push({name:'营建',icon:'estate',press:()=>estate.open()});
  if (finished && regroup && waves?.canExplore()) extras.unshift({name:'战报 · 回营',icon:'advance',press:()=>openNextRun(finished)});
  if (command && fieldOpen()) extras.unshift({ name: (!hasBag && input.device === 'key' ? 'B · ' : '') + command.shortcut, icon: command.id, press: () => command.open() });
  // Hold for directional selection, or open the very same wheel by click.
  // Touch already has a 武器 button and the gamepad has LB.
  if (hasBag && input.device === 'key' && modes.now.id === 'body' && world.equip.spareWeapon())
    extras.push({name:BUTTONS.wheel.show+' · '+BUTTONS.wheel.touch,icon:'wheel',press:()=>{ wheelPinned=true; }});
  // Overhead hides the touch stick and all body buttons, including the bag.
  if (hasBag && (input.device === 'key' || modes.now.id === 'top'))
    extras.push({ name: (input.device === 'key' ? BUTTONS.bag.show+' · ' : '')+BUTTONS.bag.touch, icon: 'bag', press: openBag });
  if(field && fieldOpen() && !line?.moving){
    const bound=actionFor('power','tap',situation())?.id==='element';
    const key=input.device==='key' && bound ? BUTTONS.power.show+' · ' : '';
    if(field.held || field.armed)extras.length=0;
    const name=field.held ? (field.held.fill==='water'?'倒水':field.held.fill==='oil'?'泼油':null)
      : field.armed?'取消施放':field.load && modes.now.id!=='top'?field.load.name+(field.load.n!=null?' ×'+field.load.n:''):field.cooldown>0?'元素 '+Math.ceil(field.cooldown)+'s':'元素';
    if(name)extras.splice(2,0,{name:key+name,icon:'element',press:useElement});
  }
  if (modes.list.length < 2 && !extras.length) { hud.setMode(null); return; }
  const w = modeWords(modes.now, { touch: input.device === 'touch', next: modes.list.length > 1 ? modes.after() : null,
    point: modes.now.id === 'top' ? pointHint() : '' });
  if(modes.canAssist && modes.now.id==='top' && !finished && !line.moving && !field?.armed)extras.push({
    name:modes.assist?'停止托管':'AI 守卫',icon:'assist',active:modes.assist,
    press:()=>modes.setAssist(!modes.assist)
  });
  if(regroup && modes.now.id==='top' && line) {
    const move=line.moving;
    if(field?.armed) {
      w.line='点地面施放 · 以主角为中心';
    } else if(move) {
      extras.length=0;
      if(move.t.def.span && !move.t.def.edge)extras.push({name:'↻ '+(level.line.camp?.cell?90:45)+'°',press:()=>orderFort('turn')});
      if(move.row && (move.from || move.done?.length))extras.push({name:move.done?.length?'撤回这道':'重选起点',press:()=>orderFort('back')});
      extras.push({name:move.done?.length?'完成':move.freshBuild?'取消建造':move.t.unit?'取消派驻':'取消搬移',press:()=>orderFort('cancel')});
      w.line=move.row?line.pointHint()+' · 每段 '+move.t.def.cost+' 金':move.freshBuild?'点空地建造 · '+move.t.def.name+' '+move.t.def.cost+' 金':move.t.unit?'点空地派驻'+move.t.def.name:'点空位放下 · 等级保留';
    } else if(line.threats.length && !finished) {
      extras.push({name:focusingFire?'取消指定':line.marked?'取消集火':'指定集火',press:()=>{
        if(line.marked)orderFort('focus');
        else {
          focusingFire=!focusingFire;
          if(focusingFire)hud.notify('点选来敌 · 射程内的弩塔优先攻击它','toast');
        }
      }});
      w.line=focusingFire?'点选来敌':line.marked?'集火 · '+line.marked.name:'点空地布防';
    } else {
      focusingFire=false;
      w.line=finished?'':'点设施整理 · 拖动平移';
    }
    if(level.waves.watch.focus)extras.push({name:'看'+(level.waves.watch.focusName || '营火'),press:centreCamp});
    extras.push({name:'转视角',icon:'orbit',press:()=>{topView.yaw+=Math.PI/2;}});
  }
  if(war && !finished && !line.lost && !field?.priority && !line.moving && !turning){
    if(modes.battle.orders && line.threats.length)
      extras.push({name:line.intercept?'截击 · '+line.intercept.name:'截击',icon:'intercept',press:war.command});
    if(modes.battle.defending)extras.push({name:'退出挑战',icon:'withdraw',press:returnToCamp});
    if(waves.waitingForCall() || waves.hour==='night')extras.push({name:'主角旁观',icon:'watch',press:shoulder});
  }
  if(field?.held) w.go='';
  // Day-to-day actions stay with the hero. Construction, provisions
  // and automation live in the overhead view. Never fold a hidden menu.
  const direct=war && !line.moving && !field?.held && !field?.armed;
  const actions=direct ? extras.filter(({icon})=>{
    if(modes.now.id==='top')return !['wheel','pets','bag'].includes(icon);
    if(icon==='wheel' || icon==='bag')return input.device==='key' && (innerWidth>=1100 || neat);
    if(icon==='estate' || icon==='watch' && waves.waitingForCall() && !modes.battle.defending)return false;
    return true;
  }) : extras;
  const m = { id: modes.now.id, ...w,
    extras: actions.map((x) => ({ name: x.name, icon: x.icon, active:x.active, press: () => { if (!waiting() && !turning) x.press(); } })) };
  const k = JSON.stringify(m); if (k !== modeShown) { modeShown = k; hud.setMode(m); }
}
function enterMode() {
  field?.cancel();
  focusingFire=false;
  line?.order('cancel');
  if (modes.now.id === 'top') {
    // over the hero, or, with nothing to point at near him, over the nearest place (it is the places it is for)
    // (between the two when it is a little way off: both are seen)
    const near = nearestTarget(targetsOf(mods), ch.feet, Infinity); const d = near ? Math.hypot(near.at[0] - ch.feet[0], near.at[2] - ch.feet[2]) : 0;
    const focus=level.waves?.watch?.focus;
    const base=focus && Math.hypot(ch.feet[0]-focus[0],ch.feet[2]-focus[1])<CAMP_RADIUS
      ? [focus[0],level.groundAt(...focus) ?? 0,focus[1]] : null;
    topView.start(base || (d > 30 ? near.at : d > 8 ? ch.feet.map((v, i) => (v + near.at[i]) / 2) : ch.feet), base ? 0 : cam.yaw);
    topView.height = base ? Math.min(45,Math.max(29,37*innerHeight/innerWidth))
      : modes.now.view.height * (innerHeight > innerWidth ? 1.5 : 1); // a tall screen sees less across: higher
    if (document.pointerLockElement) document.exitPointerLock();
  }
  else cam.reset({ target: ch.feet, yaw: cam.yaw, pitch: cam.first ? cam.pitch / 0.3 : cam.pitch, dist: cam.dist });
  edge = { ...NO_EDGE }; input.setMode(modes.now.id); hoverT = null; pendingPoint = null; showMode();
}
function switchMode() {
  if (waiting() || waves?.spectating || modes.battle?.delegated) return;
  if(field?.held)return hud.notify('先放下'+field.held.name,'toast');
  const was = modes.now, guarding=modes.assist;
  if (modes.next() === was) return;
  // A delegated fighter may have turned and run far from the old camera.
  if(guarding)cam.yaw=ch.yaw;
  enterMode();
  const hint=input.device==='touch'?'双指平移转视角 · 捏合缩放':'右键拖动转视角 · 滚轮缩放';
  hud.modeHint(modes.now.id === 'body' ? '回到主角' : regroup ? hint : pointHint() || modes.now.name);
}
// the ground under a point of the screen (from above): the first thing the line through it meets
function groundAt(x, y) {
  const r = view.ray(x, y);
  const h = field?.armed ? phys.groundRay(r.from,r.dir,600) : phys.ray(r.from,r.dir,600);
  if (h) return h.point;
  if (r.dir[1] < -1e-3) { const k = (topView.focus[1] - r.from[1]) / r.dir[1]; return r.from.map((v, i) => v + r.dir[i] * k); }
  return null;
}
if (modes.now.id !== 'body') enterMode(); else showMode(); // a game (a stage) may start from above
const practice=spec.practice && !staged && !handed ? practiceGuide({
  config:spec.practice,current:levelName,params,scene:{mods,ch,level},
  overhead:()=>{
    if(!modes.set('top'))return;
    enterMode();
    const h=spec.practice.height;
    if(h>0)topView.height=Math.min(topView.height,Math.max(h,h*.77*innerHeight/innerWidth));
  }
}) : null;
// The clothes stands (rack.js): what is chosen there is what the hero shows, and stays on through the lessons.
const rack = mods.find((m) => m.id === 'rack');
rack?.put(keptOutfit());
const wardrobe = rack && practice?.lesson.wardrobe ? wardrobePanel({ get: () => rack.outfit, set: (o) => rack.put(o), draw: (c, yaw) => view.portrait?.(c, { yaw }) }) : null;
let dressedAs = '';
function dressing() {
  const key = outfitKey(rack.outfit), now = view.outfit(key === dressedAs ? null : rack.outfit);
  if (key !== dressedAs) {
    const whole = OUTFITS.find((o) => key === [o.id, o.id, o.id].join('.'));
    if (dressedAs && whole) hud.notify('换上' + whole.name);
    dressedAs = key; keepOutfit(rack.outfit);
  }
  wardrobe?.frame(now.shown && now.shown + document.body.dataset.drawn);
}
const presses = { bag: createPress(), power: createPress(), use: createPress() };
let peopleMod = mods.find((m) => m.id === 'people');
// The numbers over whatever is hurt or healed (numbers.js): everyone in the fight, and all that stands in the camp.
const tally = createTally(); let numberLayer = null;
function jumpNumbers(dt, events, more) {
  const things = [], marks = new Set();
  for (const e of events) if (e.type === 'takedown' || e.type === 'counter' || e.type === 'hit' && e.heavy) marks.add(e.to);
  for (const f of cb.fighters) if (!f.dormant && !f.gone && !(f.obscured && f.side === 'foe')) things.push({ id: f.id, hp: f.hp, hpMax: f.hpMax, side: f.side, at: [f.ch.feet[0], f.ch.feet[1] + f.ch.T.height + .25, f.ch.feet[2]] });
  if (line) {
    const top = (t, h) => [t.at[0], t.at[1] + h, t.at[2]];
    for (const t of line.standing()) things.push({ id: t.id || 'guard', hp: t.hp, hpMax: t.hpMax, side: 'fort', at: top(t, Math.min(2.6, (t.def || t).solid || 1) + .5) });
  }
  numberLayer ??= createNumberLayer({ project: view.project });
  for (const p of tally.look(things, dt, marks)) numberLayer.pop(p);
  for (const e of events) if (e.type === 'chain' || e.type === 'turn') numberLayer.pop({ word: e.name, at: [ch.feet[0], ch.feet[1] + ch.T.height + .55, ch.feet[2]] });
  for (const e of events) if (e.type === 'parry' && e.clash) numberLayer.pop({ word: '顶开！', at: [e.at[0], e.at[1] + 1.5, e.at[2]] });
  for (const e of events) if (e.type === 'slip') numberLayer.pop({ word: '闪过！', at: [e.at[0], e.at[1] + ch.T.height + .55, e.at[2]] });
  for (const e of more) if (e.type === 'join') numberLayer.pop({ word: '合击！', at: [e.at[0], e.at[1] + e.h + .9, e.at[2]] });
  for (const e of more) if (e.type === 'broken') { const p = tally.gone(e.id); if (p) numberLayer.pop(p); }
  numberLayer.step(dt);
}
let struckAt = 0; let shownFocus = null; let pickTap = null; // use the option the player saw, even between physics steps
// what something in the game uses up (a lock's pick, a wall's powder): the bag's 工具 page, against 货物 (SR.4)
const usedItems = usedOf([spec, campGame?.camp, ...Object.values(campGame?.dungeons || {})].filter(Boolean).map((sp) => ({ spec: sp })));
// the weapon wheel (SR.4, wheel.js): held open (Tab / LB); on a phone the 武器 button opens it, a tap on a slot
// shows it in the middle, a tap on the middle takes it up, a tap outside closes it
const wheel = createWheel(); let wheelPinned = false, suppressWheel = false;
const wheelTake = () => { const word = applyChoice(wheel.close(), { world, hero: cb.hero }); wheelPinned = false; if (word) hud.notify(word); };
// The camp's own screen: fewer things on it, each in its place (style.css, body.neat), weapons by number and by the wheel.
document.body.classList.toggle('neat', neat);
let notch = 0;
const armsNow = () => armsOf(world, mods.find((m) => m.id === 'things')?.readout?.().flung);
const takeUp = (arm) => { if (!arm || arm.worn) return; if (arm.flung) { hud.notify(arm.name + '投出去了 · 走过去捡回来'); return; } const said = applyChoice(arm, { world, hero: cb.hero }); if (said && input.device === 'touch') hud.notify(said); };
const armsBar = neat ? createArmsBar({ items: world.items, onPick: takeUp }) : null;
const wheelView = hasBag ? createWheelView({
  items: world.items,
  onCycle: dir => wheel.cycle(dir),
  onTap(i) {
    if (i == null) {
      wheel.close(); wheelPinned = false; suppressWheel = true;
    } else if (i < 0) {
      wheelTake(); suppressWheel = true;
    } else wheel.point(i);
  },
  onHover(i) {
    if (!wheelPinned && !document.pointerLockElement && input.device !== 'touch') wheel.point(i, { round: false });
  },
}) : null;
const MOUSE_PX = 0.0024; // input.js: radians of view per pixel of mouse
let cardsMod = mods.find((m) => m.id === 'cards');
let stormMod = mods.find((m) => m.id === 'storm');
let thingsMod = mods.find((m) => m.id === 'things');
// the minimap, the map (M) and the next thing (样板关 SP.13): only where the level has ground to show
const mapView = level.terrains?.length ? createMapView(level, { coarse: matchMedia('(pointer: coarse)').matches }) : null;
if (mapView) { hud.adopt('minimap', mapView.mini); hud.adoptTask(mapView.goal); }
let nextAt = 0; let next = null;
// music and sound (样板关 SP.14): made by the page; the browser lets it start only after a press; N mutes
const audio = createAudio({ drawing: () => view.drawing.active, store: (() => { try { return localStorage; } catch { return null; } })() });
const art = artBar({ view, audio, store, legacy: params.get('compare') === 'legacy', pets: !!level.pets, notify: (s) => hud.notify(s) });
const cues = direction.cues;
const performanceCues = direction.combat ? createPerformance({ cb, ch, mods, level, warm: !!(spec.presentation?.trails?.frontier && level.line) }, {
  audio, view, reduced, combatOnly: !cues, audit: params.get('trace') === 'cues',
}) : null;
let pets = mods.find(m => m.id === 'pets'), catcher = mods.find(m => m.id === 'catch');
pets?.useGallery(direction.gallery);
if (cues) document.body.dataset.cues = reduced ? 'reduced' : 'full';
for (const t of ['keydown', 'pointerdown', 'touchstart']) addEventListener(t, () => audio.unlock(), { passive: true });
function listen() {
  if (home) world.on('goal', () => hud.notify('走出地牢，回营地…', 'banner'));
  world.on('quest-step', (e) => { hud.dismiss('set'); hud.notify(world.quests.defs.get(e.id).name + '　' + e.n + '/' + e.of, 'toast', 'set'); });
  world.on('quest', (e) => { const q = world.quests.defs.get(e.id); if (q?.auto) { if (e.state === 'done') { hud.dismiss('set'); hud.notify(q.name + '到手 · 在背包里穿上', 'quest'); } return; } const n = world.quests.defs.get(e.id)?.name; const t = { active: `接了悬赏：${n}`, ready: `悬赏做完了，回去交：${n}`, done: `交了悬赏：${n}` }[e.state]; if (t) hud.notify(t, 'quest'); });
  world.on('setOn', (e) => hud.notify(`${e.name}穿齐了`, 'banner'));
  world.on('*', (e) => { recent.unshift({ 时间: +(performance.now() / 1000).toFixed(1), ...e }); recent.length = Math.min(recent.length, 40); });
  world.on('chest', () => audio.sfx('chest'));
  world.on('earned', () => audio.sfx('coin'));
  world.on('alarm', () => audio.sfx('bell'));
  world.on('bark', () => audio.sfx('bark'));
}
listen();

function releaseWatch({phys,cb}) {
  cb.nav.dispose();
  phys.world.free();
}
async function resumeWatch(meta,won) {
  const ready=await startWatch(meta,routesFor(meta.stats.cycle || 0),true,level.terrains);
  if (won && !saver.advance(meta)) {
    releaseWatch(ready);
    throw Error('进度没有存下，请检查浏览器存储权限或空间后重试');
  }
  const previous={cb,phys};
  bindWatch(ready);
  hud.notify(won?'白昼整备 · 已保存':'回到清晨 · 重新布防','toast');
  releaseWatch(previous);
}
// The night is held: the day comes up where he stands. Everything goes on while the new day is made, then it takes
// over with everybody in their places (dawn.js). Written down at once: closing the page now does not lose the night.
async function daybreak(){
  turning=true;
  const peaceful=waves.clock.peaceful, began=performance.now();
  const morning=()=>campMorning(world.meta(),spec,{lost:false,peaceful,forts:line.fortRows(),garrison:line.garrison()});
  const story=!peaceful && level.waves.watch.chapters?.[level.cycle]?.end;
  const rest=()=>new Promise(done=>requestAnimationFrame(()=>setTimeout(done)));
  line.withdraw?.();
  let m=morning();
  const stored=saver.advance(m);
  try{
    const ready=await startWatch(m,routesFor(m.stats.cycle),true,level.terrains,spec,{rest,async settle(){
      while(dialog() || !settled({ch,cb,line},(performance.now()-began)/1000))await rest();
      m=morning();if(stored)saver.amend(m);
      return m;
    }});
    const previous={cb,phys};
    bindWatch(ready,{ch,cb,mods,cam,mode:modes.now.id});releaseWatch(previous);
    hud.notify((story || (peaceful?'新的一天 · 休战结束':'守到天明 · 战利品已入包'))+(stored?'':' · 本次未写入存档'),story?'banner':'toast');
  }catch(err){
    console.warn('切换清晨失败',err);
    if(stored)location.reload();
    else{turning=false;hud.notify('无法保存，请检查存储空间','alert');}
  }
}
// Keep the campaign itself parked. Only the disposable physics world
// runs during a drill. No handoff through a save slot or page reload.
async function enterDrill(options) {
  const copy=campWatch?.copy || modes.battle.snapshot();
  if(!copy || advancing)return;
  advancing=true;
  war.busy();
  const previous={level,phys,ch,cb,world,mx,mods,modes,plays,followBody,cam,trip,saver,copy,top:{...topView}};
  let ready;
  try{
    const trial=structuredClone(copy);
    trial.meta.stats.cycle=options.night;
    const source=battleSpec(spec,options.difficulty);
    ready=await startWatch(trial.meta,routesFor(options.night),true,level.terrains,source);
    if(!ready.modes.battle.begin(trial,options.defence))throw Error('这条防线未能完整复制');
  }catch(error){
    if(ready)releaseWatch(ready);
    advancing=false;war.close();
    if(campWatch)returnToCamp();
    hud.notify('演练未开启 · '+error.message,'alert');return;
  }
  if(!campWatch)campWatch=previous;
  drill=options;
  overview=false;
  bindWatch(ready);
  if(previous!==campWatch)releaseWatch(previous);
  if(drill.defence)war.close();else war.deploy();
  syncBattle();
}
function returnToCamp(){
  if(!campWatch)return;
  const previous={cb,phys},home=campWatch;
  campWatch=null;drill=null;overview=false;
  bindWatch(home);
  Object.assign(topView,home.top);
  releaseWatch(previous);
  syncBattle();
  hud.notify('演练结束 · 已回到原来的营地','toast');
}
// before: the day that ends, when the new one goes on from it in place (dawn.js).
function bindWatch(ready,before=null){
  const stays=before && carryOver(before,ready);
  ({level,phys,ch,cb,world,mx,mods,modes,plays,followBody}=ready);
  cam=ready.cam || followCamera();
  if(stays){
    const {yaw,pitch,dist,cur}=before.cam;
    cam.reset({target:ch.feet,yaw,pitch,dist});cam.cur=cur;
  }
  ({hasBag,command}=management(world,mods));
  const mod=id=>mods.find(m=>m.id===id);
  hookMod=mod('hook');peopleMod=mod('people');cardsMod=mod('cards');powersMod=mod('powers');
  waves=mod('waves');line=mod('line');field=mod('field');
  stormMod=mod('storm');thingsMod=mod('things');pets=mod('pets');catcher=mod('catch');
  homes=mod('homes');smithed=homes?.forge;
  pets?.useGallery(direction.gallery);
  saver=ready.saver || watchSaver();
  trip=ready.trip || createTrip({world,level:levelName,game,home});
  if(!ready.saver)listen();
  view.rebind(ready,!!stays);
  mapView?.dawn(level);
  feel.rebind(ch.T,cam.C,cb.C);
  performanceCues?.rebind(ready);
  prevFeet=[...ch.feet];prevOf.clear();
  for(const f of cb.fighters)prevOf.set(f,[...f.ch.feet]);
  edge={...NO_EDGE}; acc=stepT=nextAt=0; last=performance.now();
  roomWas=shownFocus=pickTap=finished=next=pausedBackdrop=null;
  nightCheckpoint=wasSwim=advancing=turning=resultOpened=wheelPinned=false;
  modeShown='';
  panel.close();wheel.close();
  // The same place in another light: no opening line for the day, and no change of view on its account.
  if(stays){plays.step();plays.events.length=0;plays.wantMode=null;}
  if(stays && before.mode!==modes.now.id && modes.set(before.mode)){input.setMode(modes.now.id);showMode();}
  else if(stays)showMode();
  else enterMode();
  if(!stays)hud.dismiss(); // old damage, pickups and loss messages belong to the previous watch
  Object.assign(window.__act,{level,phys,ch,cb,world,mx,mods,modes,plays,cam});
}
let stepT = 0; let wasSwim = false;
let nightCheckpoint=false;
let roomWas = null;
// a choice open (an altar's cards, what to put on a post: mods/line.js): the game waits; 1/2/3 (or a click, a tap)
// picks, Escape walks away. A module with a choice says so with choice() (the cards with readout().choice)
const choiceOf = (m) => (m.choice ? m.choice() : m === cardsMod ? m.readout().choice : null);
const chooser = () => mods.find((m) => choiceOf(m)) || null;
function chooseOption(index) {
  const result = chooser()?.choose(index);
  if (result?.restartCreation) {wipe(); return;}
  if (result?.restartInvention) {goHome(); saver.now(); return;}
  if(result?.deploy && line) {
    if(modes.now.id!=='top' && modes.set('top')) enterMode();
    focusingFire=false;
    if(modes.now.id==='top' && line.dispatch(result.deploy))
      hud.modeHint('点哨位或空地派驻 · 绿色可用');
    else hud.notify('当前无法派驻','toast');
  }
  if (result?.drill && war) war.stages();
  if (result?.guideHome && mapView?.guideHome()) {
    if (modes.now.id === 'top' && modes.set('body')) enterMode();
    hud.notify('已标出回营路线 · 准备好再开战');
  }
}
const choosing = () => !!chooser();
// the game waits while a choice or a panel is open (one rule for both): nothing pressed meanwhile carries over
const dialog = () => war?.open || estate.visible || smithy?.visible || trades?.visible || dev.visible || (regroup && (hud.menuOpen || hud.reading)) || choosing() || panel.isOpen() || !!chat?.isOpen();
const waiting = () => practice?.paused || (seamless && advancing) || dialog() || !!(level.waves?.watch?.places && mapView?.open);
let pausedBackdrop = null;

function frame(now) {
  // Two embedded games can share a frame timestamp older than this game's
  // initialization. A negative step tints an unharmed party red and lifts it.
  const dt = Math.max(0, Math.min(0.1, (now - last) / 1000)); last = Math.max(last, now);
  pulse.part('计算');
  if (bench.open) { bench.frame(dt); last = now; return; }
  const inp = input.read(dt);
  const binding=inp.talkPressed && catcher?.meter();
  if(binding && binding.hits+1>=binding.need)steady.mark('收服');
  const battle=modes.battle;
  const delegated=battle?.delegated;
  const late=waves?.spectating;
  if(late){
    // Keep pan, orbit and zoom. No targeting, purchases, possession or movement.
    if(inp.pointer)inp.pointer.taps=[];
    for(const key of [...inp.pressed])if(key!=='Escape')inp.pressed.delete(key);
    inp.talkPressed=false;
  }
  if(war?.field && (inp.pressed.has('Escape') || inp.pressed.has('Pad9'))){war.dismiss();inp.pressed.clear();}
  if(war && !late && inp.pressed.has('KeyG') && !waiting() && !turning && !field?.priority && !line.moving && !wheel.isOpen)
    war.command();
  if(delegated && !waiting() && (inp.pressed.has('Tab') || inp.pressed.has('Escape') || inp.pressed.has('Pad9'))){
    if(battle.exercise)war.troops();
    else {battle.resume();syncBattle();}
  }
  if(delegated || war?.open || practice?.paused || dev.visible || estate.visible || smithy?.visible || trades?.visible){inp.pressed.clear();inp.talkPressed=false;}

  if (!inp.down.wheel) suppressWheel = false; // Escape cancels until the held key is released
  const hadPanel = panel.isOpen();
  for (const k of inp.pressed) {
    // a panel open takes every key; I (Back on a gamepad) opens the bag
    if (panel.isOpen()) { panel.key(k); continue; }
    if (wheel.isOpen && (k==='Escape' || (wheelPinned && k==='Tab'))) {
      wheel.close(); wheelPinned=false; suppressWheel=true; continue;
    }
    if (regroup && hud.reading) {
      if(k==='Escape' || k==='KeyH' || k==='Pad9')hud.toggleHelp();
      continue;
    }
    if (regroup && hud.menuOpen) {
      if(k==='Escape' || k==='Pad9')hud.fold(false);
      continue;
    }
    if (mapView?.open && (k === 'KeyM' || k === 'Escape')) { mapView.toggle(false); continue; }
    if (mapView?.open && level.waves?.watch?.places) continue;
    if (k === 'KeyM' && mapView && !dialog()) { mapView.toggle(); continue; }
    if (k === 'KeyN' && !flags.暂停) { hud.notify(audio.toggleMute() ? '静音' : '声音开了'); continue; }
    if(field?.armed && k==='Escape' && !dialog()){field.cancel();continue;}
    if(regroup && k==='Escape' && (line?.moving || focusingFire)) {
      focusingFire=false; orderFort('cancel');continue;
    }
    if (regroup && k==='KeyR' && (modes.now.id==='top' || line?.choice()?.deployment)) {
      if(line?.moving || line?.choice()?.deployment) orderFort('turn');
      else topView.yaw+=Math.PI/2;
      continue;
    }
    if (k === 'KeyR') goHome();
    if (k === 'KeyT') flags.慢放 = !flags.慢放;
    if (k === 'KeyP') flags.暂停 = !flags.暂停;
    if (k === 'Backslash') wb.colliders();
    if (k === 'KeyY') wb.tags();
    if (k === 'Quote') wb.assets();
    if (k === 'KeyH' && !dialog()) hud.toggleHelp();
    if (k === 'Escape' && !choosing() && peopleMod?.dismiss()) continue;
    if ((k === 'Escape' && !choosing() && !mapView?.open) || k === 'Pad9') hud.toggleMenu();
    if (k === 'Backquote') { if (con) con.toggle(); else feel.toggle(); }
    const m = /^Digit(\d)$/.exec(k);
    if (m) {
      const index = Number(m[1]) - 1, owner = chooser();
      if (owner) {
        // No digit shortcut on dismantle: the same slot used to be an
        // upgrade on the preceding menu. A repeated key must be harmless.
        const plan = choiceOf(owner).deployment;
        if (!plan || (!plan.confirm && index !== plan.remove?.i)) chooseOption(index);
      } else if (neat) { if (modes.now.id === 'body' && !delegated && !panel.isOpen()) takeUp(armsNow()[index]); }
      else goTo(hud.ids[(index + 10) % 10]);
    }
    if (k === 'Escape' && choosing()) chooser().cancel();
  }

  // the buttons with a tap and a hold (the bag, the great powers): which action a press is depends on the
  // situation (actions.js); a press begun while the game waited (a panel open, a choice) is not one
  const sit = situation();
  const fieldPower = actionFor('power','tap',sit)?.id==='element';
  for (const b of ['bag', 'power']) {
    const environment=b==='power' && fieldPower;
    if (late || delegated || hadPanel || (!environment && field?.priority) || wheel.isOpen || waiting() || (b === 'power' && !environment && modes.now.id !== 'body')) { presses[b].cancel(inp.down[b]); continue; }
    const p = presses[b].step(inp.down[b], dt, holds(b, sit), inp.hit[b]);
    const a = p && actionFor(b, p, sit);
    if (!a) continue;
    if (a.id === 'bag') openBag();
    else if (a.id === 'orders' && fieldOpen()) command.open();
    else if (a.id === 'swap') { const id = world.equip.swapWeapon(); hud.notify(id ? `拿起${world.items.get(id)?.name || id}` : '背包里没有别的武器'); }
    else if (a.id === 'element') useElement();
    else if (a.id === 'thunder') edge.power = true;
    else if (a.id === 'slow') edge.slow = true;
  }

  // the wheel: open while its button is held (a phone's tap opens it until a choice); the mouse or the right stick
  // points, the mouse wheel goes round a slot; let go takes it. The view does not turn meanwhile
  const wheelOk = !late && !delegated && !field?.priority && !suppressWheel && !!actionFor('wheel', 'held', sit) && !waiting() && modes.now.id === 'body'; // the hero's own: not from above
  if (wheelOk && inp.hit.wheel && input.device === 'touch') { if (wheel.isOpen) { wheel.close(); wheelPinned = false; } else wheelPinned = true; } // tapped again: closed, nothing changed
  if (!wheelOk) wheelPinned=false;
  const wheelHeld = wheelOk && ((inp.down.wheel && input.device !== 'touch') || wheelPinned);
  if (wheelHeld && !wheel.isOpen) wheel.open(wheelOf(world));
  if (wheel.isOpen) {
    wheel.aim(-inp.look[0] / MOUSE_PX, inp.look[1] / MOUSE_PX);
    if (inp.zoom) wheel.cycle(Math.sign(inp.zoom));
    inp.look = [0, 0]; inp.zoom = 0; inp.flick = 0;
    if (!wheelOk) { wheel.close(); wheelPinned = false; } else if (!wheelHeld) wheelTake();
  }
  wheelView?.show(wheel.readout(), { coarse: input.device === 'touch', pinned:wheelPinned, spare:sit.otherWeapon });

  // F in a game with more than one way of playing: a tap is F as ever (on its release), held it goes to the next mode
  if (sit.hasModes && !delegated && !late) {
    // Tightening is timed against the visible marker. Judge the down
    // edge, never the release of the long-press used to switch cameras.
    const binding=level.pets?.capture && mods.some(m=>m.id==='catch' && m.binding);
    const p = hadPanel || waiting() ? presses.use.cancel(inp.talkHeld) : presses.use.step(inp.talkHeld, dt, !binding, inp.talkPressed);
    if (!waiting()) inp.talkPressed = p === 'tap'; // (a panel or a choice open takes F as it always did)
    if (p === 'hold') switchMode();
  }
  // from above: the pointer points (a click, a tap; F at what is under it), drags the ground, the wheel zooms
  const commandField=war?.field;
  const fromAbove = !!commandField || overview || modes.now.id === 'top';
  if (fromAbove && !delegated && !commandField) {
    const ts = late?[]:targetsOf(mods); const reach = modes.now.view.reach;
    const ptr = inp.pointer || { taps: [], drag: [0, 0] };
    // under the mouse; with a gamepad (no pointer) the middle of the screen: the stick pans it over a place, F there
    const at = ptr.hover && input.device !== 'pad' ? ptr.hover : input.device === 'pad' ? [innerWidth / 2, innerHeight / 2] : null;
    const g = !late && at && !waiting() ? groundAt(at[0], at[1]) : null;
    // a place there, else the ground itself where things go anywhere (place.js): its word says why not, when not
    const under = (p,xy) => {
      if(field?.armed)return field.aim(p);
      if(focusingFire) return targetUnder(...xy);
      if(!p) return null;
      const target=nearestTarget(ts,p,reach);
      return line?.moving ? line.ground(p,target) : target || groundTargetOf(mods,p);
    };
    const point=t=>{
      if (!t || t.ok===false) return hud.notify(t?.word || (focusingFire?'点选可见的敌人':'这里没有能摆、能建的地方'),'toast');
      if(field?.armed){field.pointAt(t.at);input.clearHover();hoverT=null;return;}
      if (t.foe) {orderFort('focus',t.foe);focusingFire=false;return;}
      if (line?.moving) {orderFort('land',t);return;}
      pendingPoint=t;
    };
    hoverT=at && !waiting() ? under(g,at) : null;
    for (const xy of waiting() ? [] : ptr.taps) point(under(groundAt(...xy),xy));
    if (inp.talkPressed && hoverT) point(hoverT);
    inp.talkPressed = false;
  }
  // On a phone one thumb does both: held, 攻击 raises the bow and draws it, let go it flies; the sight stays up a
  // moment for the next.
  bowUp = input.device === 'touch' && cb.hero.wpn.aim && !delegated && !fromAbove ? (inp.attack ? 0.8 : Math.max(0, bowUp - dt)) : 0;
  if (bowUp > 0) inp.guard = true;
  // edges of held buttons go to exactly one physics step
  if (inp.jumpPressed) edge.jump = true;
  if (inp.crouchPressed) edge.crouch = true;
  if (inp.attackPressed) edge.attack = true;
  if (inp.hit.guard) { edge.guard = true; if (battle?.controlled) edge.special=true; } // (a press shorter than a frame too)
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
  notch = Math.max(0, notch - dt);
  if (neat && inp.zoom && !inp.nearer && !focusing && input.device === 'key' && modes.now.id === 'body' && !delegated && !commandField && !waiting() && !panel.isOpen()) {
    if (!notch) { notch = NOTCH; takeUp(nextArm(armsNow(), Math.sign(inp.zoom))); }
    inp.zoom = 0;
  }

  // aiming the hook off the ground (in the air, on the line) slows time down
  const hk = hookMod?.readout();
  const hookAim = !delegated && !!(hk?.has && inp.hook);
  // a gun raised (SR.2) aims the same way: the view over the shoulder, the crosshair
  const gunAim = !delegated && !!cb.readout().aiming;
  const aiming = hookAim || gunAim;
  // aiming in the air (the hook's or a gun's) slows time: the rule's in combat.js (timeScaleOf)
  const scale = (flags.慢放 ? 0.25 : 1) * timeScaleOf({ aiming, mode: ch.mode, wheel: wheel.isOpen });
  if (waiting()) { acc = 0; edge = { ...NO_EDGE }; if (document.pointerLockElement) document.exitPointerLock(); } else if (!flags.暂停) acc += dt * scale; else if (inp.pressed.has('KeyN')) acc += DT;
  const move = fromAbove ? [0, 0] : cam.toWorld(inp.stick);
  const events = []; const mechEvents = [];
  performanceCues?.buildings();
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
    const demonstration=practice?.player?.active ? practice.player.step(DT) : null;
    phys.step(DT);
    cb.step(auto ? autoIntent() : modes.body({
      move: demonstration?.move || move, jump: inp.jump, crouch: inp.crouch, sprint: inp.sprint, walk: inp.walk, jumpPressed: edge.jump, crouchPressed: edge.crouch,
      attack: !field?.armed && inp.attack, attackPressed: !field?.armed && edge.attack, guard: inp.guard || edge.special, guardPressed: edge.guard, rollPressed: edge.roll, lockPressed: edge.lock, lockSwitch: edge.flick, camYaw: cam.yaw, centerYaw: cam.viewYaw + inp.look[0],
      view: firstPerson ? 'first' : cameraMelee && !fromAbove ? 'shoulder' : null, aim: cam.aimRay(),
    }), DT);
    if(session.state.stamina)cb.hero.stamina=cb.hero.staminaMax;
    mx.step(DT);
    mechEvents.push(...mx.events);
    const point = pendingPoint; pendingPoint = null; // a place pointed at from above, to this step (modes.js)
    stepMods(mods, DT, delegated ? {} : auto ? { camYaw: cam.yaw, aim: cam.aimRay() } : fromAbove ? { camYaw: cam.yaw, aim: cam.aimRay(), point } : { hookHeld: inp.hook, hookPressed: edge.hook, hookReleased: edge.hookUp, talkPressed: edge.talk || !!demonstration?.talk, powerPressed: edge.power, slowPressed: edge.slow, aim: cam.aimRay(), lock: !!inp.lockHeld, camYaw: cam.yaw, viewYaw: cam.viewYaw, optMove: edge.optMove, optPick: edge.optPick });
    const site=line?.visitSite();
    if(site){estate.open(site);acc=0;}
    {const at=homes?.visit();if(at){if(at==='forge')smithy?.open();else trades?.open(at);acc=0;}}
    practice?.observe();
    events.push(...cb.events); // include real blows from the modules (towers, companions, world effects)
    for (const m of mods) {
      mechEvents.push(...m.events);
      if(m.id==='things')for(const e of m.events)if(e.type==='chest' && e.receipt)saver.claim(e.id,e.receipt);
    }
    performanceCues?.step();
    plays.step(); mechEvents.push(...plays.events);
    if (!delegated && plays.wantMode && plays.wantMode !== modes.now.id && !auto && modes.set(plays.wantMode)) {
      const aim=level.waves?.watch?.focus;
      if (aim && plays.wantMode==='body') {
        const dx=aim[0]-ch.feet[0],dz=aim[1]-ch.feet[2];
        if(Math.hypot(dx,dz)>3) cam.yaw=Math.atan2(dx,dz);
      }
      enterMode();
    }
    world.step();
    if(battle?.defending && battle.result){
      battle.settle();war.result();acc=0;edge={...NO_EDGE};break;
    }
    if(battle?.delegated){
      const focus=battle.focus;
      const fallen=battle.settle();
      if(battle.exercise){
        if(battle.result)war.result();
        else if(battle.plan)war.deploy();
        else if(fallen)war.troops(fallen);
        if(war.open){acc=0;edge={...NO_EDGE};break;}
        if(battle.focus!==focus)followed=null;
      }else if(!battle.delegated)syncBattle();
    }
    if(waves?.clock && !campWatch && !staged && !practice){
      if(waves.clock.raid && !nightCheckpoint){
        nightCheckpoint=true;
        if(waves.spectating){
          hud.dismiss();battle?.resume();overview=false;modes.setAssist(false);
          modes.set('top');enterMode();centreCamp();
        }
        saver.now();
      }
      if(!turning && !line.lost && waves.clock.ready)daybreak();
      if(!turning && line.lost){
        turning=advancing=true;
        const m=campMorning(world.meta(),spec,{lost:true,forts:line.fortRows(),garrison:line.garrison()});
        const message='营火已毁 · 明晚休战 · 工事成了废墟，营火旁可一键复原'+(level.waves.watch.mercy?' · 敌军也折了人，再来会少些':'');
        hud.dismiss();hud.notify(message,'phase');
        // Commit before switching scenes. No rollback to the old dawn on defeat.
        const stored=saver.advance(m);
        setTimeout(async()=>{
          try{
            const ready=await startWatch(m,routesFor(m.stats.cycle),true,level.terrains);
            const previous={cb,phys};
            overview=false;bindWatch(ready);releaseWatch(previous);
            hud.notify(message+(stored?'':' · 本次未写入存档'),'toast');
          }catch(err){
            console.warn('切换清晨失败',err);
            if(stored)location.reload();
            else{turning=advancing=false;hud.notify('无法保存，请检查存储空间','alert');}
          }
        },1400);
        edge={...NO_EDGE};acc=0;break;
      }
    }
    if(!campWatch)saver.tick();
    const to = staged || campWatch ? null : trip.step(DT);
    if (to) leave(to.hash);
    // day goes over to night and back (样板关 SP.6/SP.9): said, saved, and the page loads the other half
    // The hall offers a retry of the chosen exercise. A campaign dawn
    // would replace its actors and send a learner back to the wrong spawn.
    const turn = staged || practice || campWatch ? null : mods.map((m) => m.next?.()).find(Boolean);
    if (turn && !turning) {
      turning = true;
      if(seamless && turn.why==='lost') hud.dismiss();
      hud.notify(turn.say, 'phase');
      // The iframe reloads on defeat. Keep one local snapshot on the studio's frame until it changes.
      if (turn.why === 'lost' && window.frameElement?.hasAttribute('data-keep-loss')) {
        window.frameElement.dispatchEvent(new CustomEvent('workshop-loss', { detail: sceneOf({ levelName, level, world, mods }) }));
      }
      if (seamless && turn.why==='lost') {
        advancing=true;
        setTimeout(async ()=>{
          const opening=readSave(progress,saveSlot,{items:world.items,quests:level.quests.map(q=>q.id)}).meta;
          try { await resumeWatch(opening || meta0 || startMeta(spec),false); }
          catch(err) {
            console.warn('无法原场重试',err);
            leave(location.hash.slice(1));
          }
        },1200);
        acc=0;break;
      }
      try { sessionStorage.setItem('glf-said', turn.say); } catch { /* */ }
      // the same level again (night, day, a building up): where the trip came in from no longer counts
      const q = new URLSearchParams(location.hash.slice(1)); q.delete('view'); q.delete('back'); if (!q.get('level')) q.set('level', levelName);
      setTimeout(() => leave(q.toString()), 1200);
    }
    edge = { ...NO_EDGE };
    acc -= DT;
  }
  jumpNumbers(dt, events, mechEvents);
  for (const e of events) {
    if (e.type === 'arrowHit' && e.by === cb.hero.id) struckAt++; // the crosshair's cross (hud.js)
    if (e.type === 'hit') audio.sfx('hit', { big: e.dmg >= 4 });
    else if (e.type === 'block' || e.type === 'parry') audio.sfx('block');
    else if (e.type === 'beat') audio.sfx('beat');
    else if (e.type === 'turn' && e.embers) audio.sfx('blaze', { n: e.embers });
    else if (e.type === 'slip') audio.sfx('blaze', { n: 1 });
    else if (e.type === 'swing' && e.by === 'hero') audio.sfx('swing');
    else if (e.type === 'crack') audio.sfx('crash', { near: true });
    else if (e.type === 'shoot') audio.sfx(e.ball ? 'shot' : e.orb ? 'cast' : 'swing');
    else if (e.type === 'dry' && e.spent) hud.notify('体力不够 · 缓一缓再放','toast');
    else if (e.type === 'down') audio.sfx('down');
    // a guard grows unsure ("?") or is sure ("!"), near enough to matter (sense.js)
    else if ((e.type === 'mind' && e.mind === 'look') || e.type === 'spotted') {
      const g = cb.foes.find((f) => f.id === e.by);
      if (g && Math.hypot(g.ch.feet[0] - ch.feet[0], g.ch.feet[2] - ch.feet[2]) < hud.ui.marks.near) audio.sfx(e.type === 'spotted' ? 'spot' : 'hmm');
    }
  }
  for (const e of mechEvents) {
    if (e.type==='field' && e.small && e.kind)audio.sfx('spell',{kind:e.kind});
    else if (e.type==='field' && e.kind==='water')audio.sfx('splash');
    else if (e.type==='field' && e.kind==='thunder')audio.sfx('thunder',{near:true});
    else if (e.type === 'hook') audio.sfx('hook');
    else if (e.type === 'mend' && Math.hypot(e.at[0]-ch.feet[0],e.at[2]-ch.feet[2])<14) audio.sfx('mend');
    else if (e.type === 'flash') audio.sfx('thunder', { near: false });
    else if (e.type === 'wave') audio.sfx('wave');
    else if (e.type === 'power') audio.sfx(e.id === 'slow' ? 'slow' : 'thunder', { near: true });
  }
  for (const e of events) if (e.type === 'bolt') audio.sfx('thunder', { near: true });
    else if (e.type === 'lob' || e.type === 'lobLand' || e.type === 'quake') audio.sfx(e.type === 'lob' ? 'fling' : 'crash', { near: Math.hypot(e.at[0] - ch.feet[0], e.at[2] - ch.feet[2]) < 16 });
  for (const e of mechEvents) if (e.type === 'drum') audio.sfx('drum');
  {
    // footsteps by the hero's speed, soft crouching; a splash going into the water; the piece the world calls for
    const r = ch.readout(); const swim = ch.mode === 'swim';
    if (swim && !wasSwim) audio.sfx('splash'); wasSwim = swim;
    stepT -= dt * (r.grounded && !swim ? Math.min(2.6, r.speed / 2.2) : 0);
    if (stepT <= 0 && r.grounded && r.speed > 0.8 && !swim) { stepT = 0.5; audio.sfx('step', { soft: ch.crouch }); }
    const boss = cb.foes.some((f) => f.def?.boss && f.hp > 0 && f.aware && Math.hypot(f.ch.feet[0] - ch.feet[0], f.ch.feet[2] - ch.feet[2]) < 30);
    audio.setMood(moodOf({ phase: level.waves?.watch && mods.find(m => m.id === 'waves')?.hour === 'night' ? 'night' : level.phase, alarm: cb.alarm, boss, storm: level.weather === 'storm' }));
  }
  // what happened, said on screen by its weight (ui.js kinds: a banner, an alert that jumps the queue, a toast)
  const FIGHT_SAY = { bounced:e=>e.text, parry: (e) => e.by === 'hero' && !e.clash && '弹开！', rage: (e) => e.text, wardBreak: (e) => e.text, down: (e) => e.to === 'hero' && '倒下了…', guardBreak: (e) => e.to === 'hero' && '防被破了', drown: (e) => e.to === 'hero' && '淹没了…', takedown: () => '从背后放倒了', spotted: () => '被发现了！', bark: (e) => !e.wild && '狗叫了！', phase: (e) => e.text };
  for (const e of events) { const t = FIGHT_SAY[e.type]?.(e); if (!t) continue;
    const warning = (e.type==='rage' || e.type==='wardBreak') && level.waves?.watch?.chapters;
    if (warning && (finished || e.type==='wardBreak')) hud.dismiss('invasion');
    if (!finished || !warning) hud.notify(t, kindOf(hud.ui,e.type), warning ? 'invasion' : undefined); }
  // A companion's move is heard where it starts, not more than a few at a time.
  for (const e of mechEvents) if (e.type === 'way' && performance.now() - wayHeard > 160 && Math.hypot(e.at[0] - ch.feet[0], e.at[2] - ch.feet[2]) < 16) { wayHeard = performance.now(); audio.sfx(BODILY.has(e.way) || e.way === 'boomerang' ? 'swing' : 'cast'); }
  for (const e of mechEvents) if (e.type === 'join') audio.sfx('blaze', { n: 3 });
  // A respawn or ride crosses empty space in one step. Both cameras
  // must follow the new position without sweeping through the world.
  const revived = events.some(e => e.type === 'respawn' && e.to === 'hero');
  const ride = mechEvents.find(e => e.type === 'ride');
  if (revived || ride) {
    hud.dismiss('mode'); hud.dismiss('pet-search');
    if (revived && fieldOpen()) hud.notify('已回到复活点 · 生命已恢复');
    if (ride?.beacon) mapView?.clearTrail();
    prevFeet = [...ch.feet];
    cb.lock = null;
    if(!battle?.exercise || battle.focus===cb.hero)cam.reset({ target: ch.feet, yaw: ch.yaw });
    if (fromAbove && !battle?.exercise) topView.start(ch.feet, topView.yaw);
  }
  // a merchant opens the shop (a panel: the game waits)
  const inspect=mechEvents.find(e=>e.type==='inspect-chest');
  if(inspect && !panel.isOpen()) {
    const chest=thingsMod.chest(inspect.id);
    if(chest) panel.open(chestPanel(world,chest,(id,grants,remaining)=>{
      const drops=grants.map(d=>({...d,id:id+'-gift-'+remaining.length+'-'+(d.item || 'gold'),at:chest.at}));
      if(!saver.claim(id,drops,remaining)) hud.notify('未能保存领取记录，请保留当前页面','alert');
    }));
  }
  const shopEv = mechEvents.find((e) => e.type === 'shop');
  if (shopEv && !panel.isOpen() && peopleMod?.shop(shopEv.id)) {
    const fitting = view.fit && level.spots.some(p => p.id === shopEv.id && p.fitting);
    const preview = fitting ? (out, item, back) => {
      const looks = wornLooks(world.state.equip, world.items, cb.weapon, wearLooks);
      if (item?.kind === 'gear') looks[item.slot] = lookOf(item, wearLooks);
      view.fit(out, looks, back, item?.slot === 'weapon' && !back, spec.wardrobe ? dressed(item?.kind === 'gear' ? item : null).outfit : null);
    } : null;
    panel.open(shopPanel(world, peopleMod.shop(shopEv.id), shopEv.mode, { used: usedItems, preview, supplies: !!spec.presentation?.trails }));
  }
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
  const dawn = wonEv && regroup && waves?.aftermath;
  if (wonEv && !waves?.clock && !staged && !campWatch) {
    finished = wonEv;
    if(level.waves?.watch?.chapters)hud.dismiss('invasion');
    if (!regroup) setTimeout(() => { if (!resultOpened) openNextRun(wonEv); }, 1800);
    else {
      if (dawn) {
        const gold = mechEvents.find(e=>e.type==='held')?.gold;
        const points = mechEvents.find(e=>e.type==='points')?.n;
        const gains = [gold && '+'+gold+' 金', points && '+'+points+' 强化点'].filter(Boolean);
        if (gains.length) hud.notify(gains.join(' · '),'toast');
      }
      if(modes.now.id==='top') {
        if(modes.assist) cam.yaw=ch.yaw;
        modes.set('body'); enterMode();
      }
      saver.now();
    }
  }
  for (const e of mechEvents) {
    if(waves?.clock && (turning || e.type==='late'))continue;
    if (seamless && turning && (e.type==='lost' || e.type==='play-lost')) continue;
    if (dawn && (e===wonEv || e.type==='held' || e.type==='points')) continue;
    if (regroup && (e.type==='wave-next' || e.type==='wave' || e.type==='waves-start' ||
      (e.type==='play-phase' && e.phase==='fight'))) continue; // already in the wave strip
    // Never queue a toast for each new target or patch. Keep orders,
    // equipment changes, advancement and denied actions visible.
    if (direction.combat && (e.type==='field' && e.kind ||
        regroup && e.type==='assist-effect')) continue;
    const text = { pickup: `拿到${e.name}`, unlock: '用钥匙开了门', switch: '开关打开了', break: '墙碎了', crack: `墙裂了（还要 ${e.hp} 下）`, checkpoint: '到了存档点', goal: '通关！' }[e.type] || e.text;
    if (e.type==='caught' && finished && regroup) {steady.trace('存档');saver.now();}
    if (cues && pets && ['spotted-wild', 'escaped', 'caught'].includes(e.type)) {
      const group = 'wild:' + e.id;
      hud.dismiss(group);
      if (e.type !== 'caught' || !pets.arrival) hud.notify(text, kindOf(hud.ui, e.type), group);
    }
    else if (e.type === 'play-phase') {
      const search = cues && e.play === 'pets';
      if (!search || pets?.guide()?.why !== 'wild')
        hud.modeHint(text, kindOf(hud.ui, e.type), search ? 'pet-search' : 'mode');
    }
    else if (e.type === 'field') {
      // Keep only the current instruction. A pour can change three patches
      // in one step, replacing the same load's landing hint.
      hud.dismiss('field');
      hud.notify(text, 'toast', 'field');
    }
    // One vein, one line: the last blow's gold takes the place of the one before.
    else if (e.type === 'chip') { hud.dismiss('vein'); hud.notify(text, 'toast', 'vein'); }
    else if (text) hud.notify(text, kindOf(hud.ui, e.type));
  }
  const a = acc / DT;
  const lerp3 = (p, q) => [p[0] + (q[0] - p[0]) * a, p[1] + (q[1] - p[1]) * a, p[2] + (q[2] - p[2]) * a];
  const feet = ch.anim.fight?.solved ? [...ch.feet] : lerp3(prevFeet, ch.feet);
  const feetOf = (f) => lerp3(prevOf.get(f) || f.ch.feet, f.ch.feet);
  const focusHeight = ch.crouch ? 0.95 : ch.mode === 'swim' ? (ch.headUnder ? 0.9 : 1.25) : cam.first ? 1.55 : cam.C.height;
  // the camera frames a foe locked on, or a person 对准 picks (SR.3)
  const fo = !delegated && !field?.priority && peopleMod?.readout().focus; const foAt = fo ? peopleMod.shapes().find((x) => x.id === fo.id)?.at : null;
  const lk = cb.lock; const lockAt = lk ? feetOf(lk) : foAt ? [...foAt] : null;
  // a stage that is watched or walked round turns slowly round by itself while nobody turns it (stage.js)
  const turnBy = auto && !inp.look[0] && !inp.look[1] && !flags.暂停 ? [0.35 * dt, 0] : inp.look;
  if (auto && staged.kind === 'look' && turnBy !== inp.look) { lookT += turnBy[0]; if (lookT > Math.PI * 2 && !picked) showExhibit(lookAt + 1); }
  // walked round, the view goes round the thing itself and nothing stops it (it may stand inside a wall)
  const ex = auto && staged.kind === 'look' ? staged.exhibits[lookAt] : null;
  if (ex) { orbit.yaw += turnBy[0]; orbit.pitch = Math.max(-0.1, Math.min(1.2, orbit.pitch + turnBy[1])); orbit.dist = Math.max(3, Math.min(40, orbit.dist * (1 + (inp.zoom || 0) * 0.1))); }
  if (fromAbove && !waiting()) topView.step(dt, { pan: inp.stick, turn:inp.look, drag: inp.pointer ? [inp.pointer.drag[0] / innerHeight, inp.pointer.drag[1] / innerHeight] : null, zoom: inp.zoom });
  // Only the camera reads this: a blade in the hand puts no crosshair up.
  const blading = !delegated && cameraMelee && !auto && !fromAbove && !cb.hero.wpn.aim && ['swing', 'charge'].includes(cb.hero.act?.kind);
  const subject=battle?.focus;
  const soldier=subject && subject!==cb.hero ? subject : null;
  const room = roomAt(level.rooms, soldier?.ch.feet || ch.feet);
  const held=field?.held;
  const preview=!fromAbove && field?.preview(cam.yaw);
  const follow=soldier ? feetOf(soldier) : held && preview?.ok ? feet.map((v,i)=>v+(preview.at[i]-v)*.42) : feet;
  const soldierFrame=soldier && troopFrame(soldier);
  const height=soldierFrame ? soldierFrame.focusHeight : held?1.37:focusHeight;
  if(subject && !fromAbove && !waiting()){
    if(followed!==subject) {
      followed=subject;
      cam.reset({target:follow,yaw:subject.ch.yaw,focusHeight:height,dist:soldierFrame?.dist ?? cam.C.dist});
    }
    // The spectator can look around without turning the fighter. Ease
    // back towards its line of attack once the viewer stops turning.
    if(Math.hypot(...turnBy)>.001)freeLook=1.7;
    else if(!battle.controlled && (freeLook-=dt)<=0){
      const toward=subject===cb.hero && modes.guarding?.hp>0 ? modes.guarding.ch.feet : null;
      const yaw=toward ? Math.atan2(toward[0]-follow[0],toward[2]-follow[2]) : subject.ch.yaw;
      const diff=yaw-cam.yaw;
      turnBy[0]=Math.atan2(Math.sin(diff),Math.cos(diff))*(1-Math.exp(-5*dt));
    }
  }
  const c = commandField ? commandField.camera.where() : fromAbove ? topView.where() : ex ? orbitView(ex) : cam.update(dt, { target: follow, focusHeight:height, indoors: !!room, counter: counters.has(room?.id) || cabins.has(room?.id), look: turnBy, zoom: focusing ? 0 : inp.zoom, lockAt, aimHeight: lk && gunAim ? lk.ch.T.height*.6 : null, framePair: !lk && !!foAt, closeLock: !!lk && cameraMelee && !cb.hero.wpn.aim, aim: aiming, fighting: blading || !!subject });
  const st = stormMod?.readout();
  // on the deck the view rolls with it (half the deck's lean: enough to feel, not enough to sicken)
  const roll = st && stormMod.onDeck(ch.feet) ? st.roll * 0.5 : 0;
  if ((room?.id || null) !== roomWas) { roomWas = room?.id || null; document.body.toggleAttribute('data-counter', counters.has(roomWas)); if (room?.name) hud.notify(room.name, 'place'); }
  const freeCamera = !fromAbove && !firstPerson && !auto && !room && !aiming && !hookMod && cam.aimK < 0.001;
  const roaming = freeCamera && !lockAt;
  const ch0 = chooser();
  const cardsOut = ch0 && ch0 !== cardsMod ? { ...(cardsMod?.readout() || {}), choice: choiceOf(ch0) } : cardsMod?.readout();
  const welcome = cues && pets?.arrival && ch0 === pets ? pets.arrival : null;
  const arrival = performanceCues?.welcome(welcome);
  if (cues && pets && (arrival || (!fromAbove && pets.guide()?.why === 'wild'))) hud.dismiss('pet-search');
  // Modal panels own their previews. Reuse the field underneath while
  // simulation is paused. Leave dialogue and scripted arrivals animated.
  const still = commandField ? 'command'+commandField.serial : war?.open ? 'battle' : cardsOut?.choice?.deployment ? 'site' : cardsOut?.choice?.collection ? 'book'
    : regroup && !arrival && (panel.isOpen() || mapView?.open || hud.reading || hud.menuOpen || cardsOut?.choice?.elemental)
      ? 'overlay' : '';
  const backdrop = still && still + innerWidth + 'x' + innerHeight + '/' + view.drawing.active + '/' + view.presentation.id;
  // While the title card is opaque, avoid compiling and uploading a whole
  // temporary whitebox that the player will never see. Once uncovered the
  // playable base always draws, including when art is offline.
  const covered = view.awaitingLook && document.getElementById('curtain')?.classList.contains('on');
  if (!covered && (!backdrop || backdrop !== pausedBackdrop)) {
    if(!fromAbove && field)view.setPick(waiting()?null:preview);
    if (still === 'site') view.setPick(null);
    steady.trace('画面'); pulse.part('画面');
    if (rack) dressing(); else if (spec.wardrobe) view.outfit(dressed().outfit);
    steady.guard('画面', () => view.render(ch, c, flags.暂停 || commandField ? 0 : dt * scale, { staging:commandField?.staging, feet, soldier:!fromAbove && soldier, attacking:!!soldier, fromAbove, roaming, phys, feetOf, events, roll, flash: cb.flash || 0,
      room, roofTime: hud.ui.fade.roof, performanceCues, arrival, load: pulse.load, sheet: arrival && hud.arrivalRect, site: cardsOut?.choice?.deployment?.at, trace: steady.trace }));
    steady.trace('界面'); pulse.part('界面');
  }
  if(commandField && !covered)commandField.paint(backdrop!==pausedBackdrop);
  pausedBackdrop = covered ? null : backdrop;
  const fr = cb.readout();
  const talk = delegated || field?.priority ? null : peopleMod?.readout();
  shownFocus = talk?.open?.kind === 'person' || fromAbove ? null : talk?.focus;
  // Describe the equipped action. Weapon names and ownership come from the inventory.
  input.setGunUp?.(delegated ? !!battle.controlled : !!cb.hero?.wpn?.aim && !!fr.aiming);
  if(field){
    document.body.toggleAttribute('data-hauling',!!held);
    document.body.toggleAttribute('data-casting',!!field.armed);
  }
  const bow = sit.handAims && !!WEAPONS[cb.weapon].draw;
  const primary = fr.raised ? '投出' : !sit.handAims ? (WEAPONS[cb.weapon]?.cast?'施法':BUTTONS.attack.touch) : fr.reload>0 && !bow ? '装填' : fr.draw>0 || !bow && fr.aiming ? '松手' : bow ? '拉弓' : '瞄准';
  const keyName = (b) => input.device==='pad' ? BUTTONS[b].padShow : BUTTONS[b].show;
  if (hasBag) input.showWeapon(battle?.controlled ? (battle.info.gun?'射击':'攻击') : primary, battle?.controlled ? true : actionFor('guard','held',sit)?.id==='guard' && !sit.handAims ? actionFor('guard','held',sit).name : null);
  // the phone's bag and power buttons: what a tap and a hold do now (actions.js), lit when a power is ready
  input.showButtons(available(sit).filter(b=>b.button!=='power' || !fieldPower), { power: !!powersMod && (powersMod.ready('thunder') || powersMod.ready('slow')) });
  const act = late || delegated || panel.isOpen() || chat?.isOpen() || cardsOut?.choice || fromAbove ? null : fAction(mods);
  // A click on a foe leaves the pointer resting on its feet. Do not draw
  // the empty-ground building prompt over the target or its health bar.
  const focus=fromAbove ? line?.marked : line?.intercept;
  const hint=fromAbove && !(focus && hoverT?.ground && !line.moving) && hoverT;
  // In a fight empty ground only needs a placement tint. The actual
  // click still explains a rejected order, and active tools keep their text.
  const defending=!waves?.clock?.peaceful && level.waves?.watch && waves?.hour==='night' && !waves.intermission;
  // An explicit wave call can happen between ticks. A prep hint about
  // approach arrows must end even if the event queue has already cleared.
  if(regroup && defending && !defendingLastFrame)hud.dismiss('mode');
  defendingLastFrame=defending;
  const quietGround=regroup && defending && hint?.ground && !line?.moving && !field?.armed;
  hud.pointing(hint && !quietGround ? { ...hint, h: 1.4 } : null, view.project); showMode();
  if(fromAbove || !field)view.setPick(hint?.at && !waiting() ? { ...hint, ok:hint.ok!==false } : null);
  if(regroup){
    const pos=focus && !waiting() && view.project(focus.ch.feet.map((x,i)=>i===1?x+focus.ch.T.height+1.25:x));
    aimFlag.hidden=!pos;
    if(pos) aimFlag.style.transform='translate('+pos[0]+'px,'+pos[1]+'px)';
  } // green or red under the pointer
  // The destination picker pauses play. If an interaction takes over,
  // close the map so one dismissal goes straight back to the scene.
  const paused = dialog();
  if (mapView?.open && (paused || wheel.isOpen)) mapView.toggle(false);
  document.body.classList.toggle('dim', paused || !!mapView?.open);
  const spot = act ? fSpot(mods) : null;
  if (spot?.actor && !fromAbove) spot.caption = view.captionTop(spot.actor);
  if (regroup && spot && !fromAbove && !hadSpot) hud.dismiss('mode');
  hadSpot = !!spot && !fromAbove;
  input.showAct(act, !talk?.open && !talk?.focus ? spot?.name || cardsOut?.near?.name || '' : ''); // the F button, named for what F would do (opens a chest, talks…)
  // the status line: gold, the weapon in hand, the night's clock, who has seen the hero, the powers
  const rd = mods.find((m) => m.id === 'raid')?.readout(); const w = cb.watchOut?.() || {}; const pw = powersMod?.readout();
  const wpn = world.state.equip?.weapon;
  const wName = wpn ? world.items.get(wpn)?.name : cb.weapon === 'fists' ? '空手' : null;
  const status = {
    gold: hasBag || command || level.line ? world.state.wallet?.gold : null,
    // nothing in the hand says so; a gun reloading says so (SC.17: empty, it fires nothing)
    weapon: wName && (fr.reload > 0 && !bow && !WEAPONS[cb.weapon]?.cast ? `${wName}　装填 ${fr.reload.toFixed(1)} 秒` :
      input.device!=='touch' && sit.handAims && !fr.aiming ? wName+' · '+keyName('guard')+' 瞄准' : wName),
    night: rd?.night ? { left: rd.left } : null, alarm: !!cb.alarm, seen: !!w.seen, sus: w.sus || 0, wanted: rd?.wanted || 0,
    power: pw && (pw.thunder || pw.slow) ? { meter: pw.meter, ready: powersMod.ready('thunder') || powersMod.ready('slow') } : null,
    chips: waves?.spectating?[...waves.chips(),...line.chips()]:[...plays.chips().filter(p=>!(level.waves?.watch?.chapters && p.id==='play-td')), ...mods.flatMap((m) => m.chips?.() || [])], // which run it is (第 2 夜), and any module's own line on the status bar
  };
  if (neat) {
    const arms = armsNow();
    armsBar.show(input.device !== 'touch' && modes.now.id === 'body' && !delegated ? arms : null, dt);
    const held = arms.find((a) => a.worn);
    input.showWeaponIcon(held ? itemIcon(world.items.get(held.item)) : '', held?.name || '武器');
  }
  hud.update({ ...ch.readout(), fight: ch.anim.fight?.pose }, { fps: pulse.fps, flags, dt, fight: { ...fr, joint: pets?.joint?.() ?? null, lockName: lk?.name }, mechs: mx.readout(), mods: mods.map((m) => m.text?.()).filter(Boolean), tasks: world.quests.lines(), status, act, spot, fromAbove, project: view.project, aim: fromAbove ? null : hookAim ? { ok: !!hookMod.target()?.ok } : gunAim ? { ok: !!fr.aimOn && !bow, draw: fr.draw, on: !!fr.aimOn, wall: fr.aimWall, tone: field?.load?.color, struck: struckAt } : firstPerson && !cb.hero.act ? { ok: false } : null, talk, cards: cardsOut, minds: cb.minds?.(hud.ui.marks.near), loud: cb.heroLoud || 0 });
  if (mapView) {
    // The quest route may be cached. A live marker must disappear as soon
    // as its target is lost or recruited, including when a choice pauses play.
    const lost = thingsMod?.readout?.().flung?.length ? thingsMod.guide?.() : null; // a weapon thrown away and not yet fetched
    const live = lost || field?.guide() || mods.map((m) => m.guide?.()).find(Boolean);
    nextAt -= dt;
    if (live || nextAt <= 0) {
      nextAt = live ? 0 : 0.25;
      next = live || nextThing({ level, world, quests: spec.quests || [] });
    }
    const tr = thingsMod?.readout?.() || {}; const opened = new Set(tr.opened || []); const gates = tr.gates || {};
    const spots = level.spots.map((s) => ({ id:s.id, kind: s.kind, at: s.at, opened: opened.has(s.id), open: s.kind === 'gate' ? gates[s.id] === 'open' : undefined }));
    if (invention) for (const marker of invention.shapes()) spots.push({...marker,kind:marker.type});
    const foes = actorsForMap(cb, ch.feet, line?.seen);
    mapView.update({ sites:mods.find(m=>m.id==='wilds')?.sites(), feet, fallen:waves?.clock ? cb.allies.filter(f=>f.awaitRescue) : undefined, outings:tr.outings, lit: tr.lit, yaw: ch.yaw, camYaw: fromAbove ? topView.yaw : cam.viewYaw, next, spots, foes,
      overhead:fromAbove ? {focus:topView.focus,inside:view.onField} : null,
      defending, pressure:defending ? line?.pressure?.() : null });
  }
  war?.update();
  feel.sample(flags.暂停 ? 0 : dt * scale, ch);
  con?.frame(dt);
}
// The next frame is booked first. Whatever goes wrong in this one is said
// once on screen and dropped (steady.js); it can no longer stop the game.
const trouble = (text) => {
  const line = document.createElement('div');
  line.className = 'hud trouble';
  line.textContent = text;
  line.addEventListener('click', () => line.remove());
  document.body.append(line);
  setTimeout(() => line.remove(), 20000);
};
const steady = createSteady({ store: progress, say: (word, error) => { console.error(error); trouble('这一帧出错已跳过，可以接着玩 · 截图给作者：' + word); },
  recover: () => { acc = 0; } });
if (steady.stopped) trouble('上次停在「' + steady.stopped + '」这一步 · 截图给作者');
addEventListener('pagehide', () => steady.clear());
// Watch the game as it runs, then stop it and measure one picture (checkup.js). It goes on once the page of numbers is closed.
let examined = false;
async function examine() {
  if (document.querySelector('.checkup')) return;
  const box = checkupPanel(), next = () => new Promise(go => requestAnimationFrame(go));
  try {
    box.say('先看平时跑多快，照常玩两秒…'); await new Promise(go => setTimeout(go, TRIAL.live * 1000));
    const live = { fps: pulse.fps, own: pulse.load.own, gpu: view.load.gpu }, trial = view.trial(); let result;
    examined = true; result = await measure(trial, { next, say: share => box.say('正在量，游戏先停一下…', share) });
    document.exitPointerLock?.(); box.show(report(result, { ...trial.about, live, drawing: drawingOf(view.drawing.active).name, device: navigator.userAgent }), () => { examined = false; pulse.skip(); });
    window.__act.checkup = result;
  } catch (e) { console.error(e); examined = false; pulse.skip(); box.remove(); hud.notify('没量成，再试一次'); }
}
const beat = (now) => { requestAnimationFrame(beat); if (examined) return; pulse.open(now); steady.frame(() => frame(now)); pulse.close(); frames.show(view?.drawing?.fine, view?.load); };
document.addEventListener('visibilitychange', () => pulse.skip());
await navigation;
requestAnimationFrame(beat);
// A requested preview may decorate an already playable frame. Never await a model or a texture to start.
if (drawing) art.draw(drawing);
if (requestedArt) art.show(requestedArt, direction.companion);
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
window.__act = { ready: true, look: pieceLook, staged, ch, cb, mx, mods, plays, world, panel, wheel, cam, phys, level, levelName, goTo, openLevel, feel, build, modes, topView, switchMode, view, get steps() { return steps; } };
if (performanceCues?.trace) window.__act.cues = { ...performanceCues.trace, reduced, get instrument() { return audio.instrument; }, get muted() { return audio.muted; } };
}
