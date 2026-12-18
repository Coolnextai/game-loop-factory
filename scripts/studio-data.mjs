// What the studio's canvas shows (plan SU.1, docs/18): for the sample level and every gameplay to try on its
// own (src/act/tries.js), the wish, the design skeleton and its checkup, the gameplay modules that are on, the
// data, where things come from, and the solver's play-through. Nothing here is typed in by hand: every number
// comes from running the same checks the tests and the chat run (platform/src/project.js: design.js, sources.js,
// remake.js, unlock.js); the studio's worker runs the same again after a sentence changes a game (SU.2).
//   node scripts/studio-data.mjs [out.json] [--fast]    --fast: no solver (it takes about 20 s a game)
// scripts/platform-build.mjs writes it as studio/data.json in the site.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import R from '@dimforge/rapier3d-compat';
import { gameOf } from '../src/act/remake.js';
import { projectOf, triedGame, solveOf } from '../platform/src/project.js';
import { ENTRIES } from '../platform/src/entries.js';
import { cardsOf, tradesOf } from '../src/act/deck.js';
import { MODS } from '../src/act/mods/index.js';
import { PARTS } from '../src/act/parts.js';
import { HANG } from '../src/act/design.js';

const ROOT = new URL('..', import.meta.url);
const read = (p) => JSON.parse(fs.readFileSync(new URL(p, ROOT), 'utf8'));
const load = async (n) => read(`src/act/levels/${n}.json`);
const has = (p) => fs.existsSync(new URL(p, ROOT));
// the design skeletons there are (src/act/design/<game>.json): the site has them too, for the studio's worker
export const DESIGNS = fs.readdirSync(new URL('src/act/design/', ROOT)).filter((f) => f.endsWith('.json')).map((f) => read(`src/act/design/${f}`));
const IMG = { harbor: 'harbor.jpg', gym: 'cards.jpg', 'rogue-1': 'rogue.jpg', base: 'fight.jpg' };
const BASE_WISH = '官方白模，不是一款游戏，是每个游戏都站在上面的动作基础：走、跑、冲刺、跳、蹲、攀爬、游泳潜水、滑行、钩索；轻重连击、翻滚、格挡弹开、锁定；机关、水、会说话的人物。一个游戏开哪些由它自己定。';

const git = (...a) => { try { return execFileSync('git', a, { cwd: new URL('.', ROOT), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };

export function studioVersion() {
  const dirty = git('status', '--porcelain', '--', 'src/act', 'platform', 'scripts', 'docs/img/act', 'package-lock.json');
  return (git('rev-parse', '--short', 'HEAD') || 'unknown') + (dirty ? '+' : '');
}

// A warm cache may be from a dirty preview, a different commit with identical
// gameplay or a build which still stored the old stamp. Keep the results only.
export function forPublication({ projects, deck }, build, commit = studioVersion()) {
  if (build.commit !== commit.replace(/\+$/, '')) throw new Error('打包期间提交发生变化，请重新打包。');
  return { data: { projects, deck, commit }, build: { ...build, dirty: commit.endsWith('+') } };
}

/** Every project the studio opens: the sample level first, then every try, then the base. */
export async function studioData({ solve = true, only = null } = {}) {
  await R.init();
  const games = new Map(); const solved = new Map();
  const projects = [];
  for (const e of ENTRIES.filter((x) => !only || only.includes(x.id))) {
    const base = await (games.get(e.level) || games.set(e.level, gameOf(e.level, load)).get(e.level));
    const { game, added, said } = triedGame(e, base);
    // the games that are the same (the sample and the tries that only start it differently) are solved once
    const key = e.t?.changes ? e.id : e.level;
    if (solve && !solved.has(key)) solved.set(key, solveOf(R, e.level, game, { added }));
    const img = [IMG[e.id], IMG[e.level], `${e.level}.jpg`].filter((f) => f && has(`docs/img/act/${f}`)).map((f) => `img/${f}`)[0] || null;
    projects.push(await projectOf({ ...e, wish: e.id === 'base' ? BASE_WISH : e.wish }, game, { R, designs: DESIGNS, load, added, said, solve: false, extra: { img, solve: solve ? solved.get(key) : null } }));
  }
  return { commit: studioVersion(), projects, deck: deckOf(projects) };
}

/**
 * The gameplay cards for the studio's first screen (SU.21, src/act/deck.js): each read from its module's
 * declarations, with where to play it now and the example games that have it; the base's trades, for the page's
 * hand check. Where to play it (play): a try made to show that gameplay as a level has it (tries.js, no changes),
 * else a game that has it, else a try that adds it by a sentence — the whole game, not the part's stage: a stage is
 * for looking at one part closely (step 6); picking what to play wants the gameplay where it happens.
 */
export function deckOf(projects) {
  const has = (p, id) => (p.parts || []).some((x) => x.id === id && !['none', 'off'].includes(x.state));
  const cards = cardsOf(MODS, { parts: PARTS, hang: HANG }).map((c) => {
    const tries = ENTRIES.filter((e) => e.t?.mod === c.id).map((e) => ({ e, p: projects.find((p) => p.id === e.id) })).filter((x) => x.p);
    const games = projects.filter((p) => p.kind === 'game' && has(p, c.id));
    const at = tries.find((x) => !x.e.t.changes)?.p || games[0] || tries[0]?.p || null;
    return { ...c, play: at ? { url: at.play, of: at.name, kind: at.kind } : null, games: games.map((p) => p.id) };
  });
  return { cards, trades: tradesOf(PARTS) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const out = args.find((a) => !a.startsWith('--'));
  const only = args.find((a) => a.startsWith('--only='))?.slice(7).split(',') || null;
  const data = await studioData({ solve: !args.includes('--fast'), only });
  const text = JSON.stringify(data, null, 1);
  if (out) fs.writeFileSync(out, text); else console.log(text);
  const said = (s) => (!s ? '没求解' : s.none ? s.none : s.done ? `求解 ${s.steps} 步打得完（${s.secs} 秒）` : `求解卡住：${[...s.stuck, ...(s.problems || [])].join('；')}`);
  for (const p of data.projects) console.log(`${p.name}：${p.modules.length} 个玩法；${said(p.solve)}`);
}
