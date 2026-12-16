// Gameplays (plan SB.5; docs/28 §1: "玩法定下的是这一局为什么玩、怎么算赢、我是谁、从哪看、怎么操作"). The layer above
// the modules: a gameplay is not a module but a declaration of what a game is played for — its goal and how it is won
// and lost, its loop (a run, and the long line), the ways of playing it switches between and when (modes.js), the
// pieces of the base it stands on — and a small runtime that reads the game's modules for the win and the loss, by
// what they say of themselves (readout), and moves the view between its modes as the run goes.
// The first one is tower defence; the next ones (catching, surviving, farming…) are more entries in PLAYS.
//
//   PLAYS[id] = {
//     id, name, about,
//     goal:  { win, lose, won: { mod, is }, lost: { mod, is } }   the words, and which module's readout says it
//     loop:  { run, long }                                         a run of it, and what is kept from run to run
//     modes: { join, phases: { <phase>: modeId } }                  how its modes join (switch: any time, the switch
//            key), and the mode each phase of a run starts in (the player may switch away)
//     phase: { mod, of: (readout) => phase }                       which phase the run is in, read from a module
//     needs: [base]                                                the pieces of the base it stands on (BASES)
//     mods:  [modId]                                               the modules that carry it in a game
//     fuse:  { <play or 'action'>: how they meet }                 what it is with another (docs/28 §2's last column)
//   }
//   a game: level.plays = [id]  (checked by level.js: every module it needs is in the game)
// No imports of the modules: the studio's page reads the declarations without the runtime.

/** The pieces of the base a gameplay may stand on (docs/28 §4): the plan item that made each, where it is. */
export const BASES = {
  react: { name: '性质和反应', by: 'SB.1', file: 'react.js' },
  modes: { name: '操作模式', by: 'SB.2', file: 'modes.js' },
  nav: { name: '寻路和行为', by: 'SB.3', file: 'nav.js, behave.js' },
  place: { name: '放置', by: 'SB.4', file: 'place.js' },
  spawns: { name: '生成和导演', by: 'SB.4', file: 'spawns.js' },
};

export const PLAYS = {
  td: {
    id: 'td', name: '塔防',
    about: '守住一样东西：敌人一波波沿路冲过来，开打前从上面看着摆东西挡、射、烧，开打了下场去打',
    goal: { win: '守住每一波', lose: '守的东西被打穿', won: { mod: 'waves', is: 'held' }, lost: { mod: 'line', is: 'lost' } },
    loop: { run: '一夜：布防，一波波来，守住', long: '攒钱解锁、升级摆的东西' },
    modes: { join: 'switch', phases: { prep: 'top', fight: 'body' } },
    // before the first wave: placing; from it on: the fight (between waves the player switches up to place, if they want)
    phase: { mod: 'waves', of: (r) => (r.held ? 'done' : r.wave > 0 ? 'fight' : 'prep') },
    needs: ['modes', 'nav', 'place', 'spawns', 'react'],
    mods: ['line', 'waves'],
    fuse: { action: '开打时下场补刀；开打前潜到敌人出口，偷袭守在那里的' },
  },
};

// what a phase asks of the player, said when it comes (how to switch is on the mode chip: modes.js modeWords, by device)
const PHASE_SAY = {
  prep: { top: '布防：敌人来之前，从上面看着把东西摆好', body: '布防：敌人来之前，走到地方把东西摆好' },
  fight: { body: '敌人来了：下场去打', top: '敌人来了：从上面盯着' },
};

/** What is wrong with a gameplay's declaration: [] when nothing. modes: mode ids; mods: module ids. */
export function checkPlay(p, { modes = [], mods = [] } = {}) {
  const bad = []; const n = p?.name || p?.id || '玩法';
  if (!p?.id || !p.name) bad.push('玩法要有编号和名字');
  if (!p?.goal?.win || !p.goal.lose) bad.push(`${n}：要写怎么算赢、怎么算输`);
  for (const k of ['won', 'lost']) if (p?.goal?.[k] && !mods.includes(p.goal[k].mod)) bad.push(`${n}：${k === 'won' ? '赢' : '输'}由 ${p.goal[k].mod} 说，没有这个模块`);
  if (!p?.loop?.run) bad.push(`${n}：要写一趟是什么`);
  for (const [ph, m] of Object.entries(p?.modes?.phases || {})) if (!modes.includes(m)) bad.push(`${n}：${ph} 时的操作模式 ${m} 没有`);
  for (const b of p?.needs || []) if (!BASES[b]) bad.push(`${n}：没有叫 ${b} 的底座`);
  for (const m of p?.mods || []) if (!mods.includes(m)) bad.push(`${n}：没有 ${m} 这个模块`);
  return bad;
}

/** The gameplays a level says it is: [declaration]; what is wrong with that ([] when nothing) is in checkPlaysOf. */
export const playsOf = (level) => (level?.plays || []).map((id) => PLAYS[id]).filter(Boolean);

/** What is wrong with a level's gameplays: an unknown one; one whose modules the level does not have. used: module ids on. */
export function checkPlaysOf(ids = [], used = null) {
  const bad = [];
  for (const id of ids) {
    const p = PLAYS[id];
    if (!p) { bad.push(`没有叫 ${id} 的玩法（有：${Object.keys(PLAYS).join('、')}）`); continue; }
    if (used) for (const m of p.mods) if (!used.includes(m)) bad.push(`${p.name}要有模块 ${m}，这个游戏没有`);
  }
  return bad;
}

/** A gameplay in words, for a person and for the model: one paragraph. */
export function playWords(p) {
  return `${p.name}：${p.about}。赢：${p.goal.win}；输：${p.goal.lose}。一趟：${p.loop.run}；长线：${p.loop.long}。`
    + `底座：${p.needs.map((b) => BASES[b].name).join('、')}。和动作冒险：${p.fuse.action || '—'}。`;
}

/**
 * A game's gameplays at play (sim.js, main.js): each step reads its modules; when a run's phase changes, the mode that
 * phase starts in is asked for (wantMode) and what to do now is said; the win and the loss are said once.
 * mods: the scene's modules; modes: the mode state (modes.js).
 */
export function createPlays(level, mods, modes) {
  const list = playsOf(level).filter((p) => p.mods.every((m) => mods.some((x) => x.id === m)));
  const events = [];
  const at = new Map(list.map((p) => [p.id, { phase: null, end: null }]));
  const read = (w) => { const m = mods.find((x) => x.id === w?.mod); return m ? !!m.readout?.()?.[w.is] : false; };
  return {
    list, events,
    wantMode: null, // a mode to go to (the runtime does it: main.js enterMode; sim.js just sets it)
    step() {
      events.length = 0; this.wantMode = null;
      for (const p of list) {
        const s = at.get(p.id);
        if (s.end) continue;
        if (read(p.goal.lost)) { s.end = 'lost'; events.push({ type: 'play-lost', play: p.id, text: `${p.name}输了：${p.goal.lose}` }); continue; }
        if (read(p.goal.won)) { s.end = 'won'; events.push({ type: 'play-won', play: p.id, text: `${p.name}赢了：${p.goal.win}` }); continue; }
        const m = mods.find((x) => x.id === p.phase.mod);
        const ph = m ? p.phase.of(m.readout()) : null;
        if (ph && ph !== s.phase) {
          s.phase = ph;
          const want = p.modes.phases[ph];
          if (want && modes?.list.some((x) => x.id === want)) this.wantMode = want;
          const say = PHASE_SAY[ph]?.[want && modes?.list.some((x) => x.id === want) ? want : 'body'];
          if (say) events.push({ type: 'play-phase', play: p.id, phase: ph, text: say });
        }
      }
    },
    // after a fall the run goes on where it was (the modules keep their own state)
    reset() {},
    readout() { return Object.fromEntries(list.map((p) => [p.id, { ...at.get(p.id) }])); },
  };
}
