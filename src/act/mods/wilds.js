// The day's places (wilds.js): what is left in each, the purse for clearing one,
// a light over those that pay so they can be found from the fire, and the word
// on the way to the nearest. What was beaten today stays beaten across a reload
// or a walk away and back; a new day brings it again.
//
// Tonight's army sends some of itself ahead (wilds.front). The one beaten by
// day IS one of tonight's, so mods/waves.js leaves it out (cut). At nightfall
// the rest march with the others, and the wild ones go to ground.
import { dirWord } from '../spawns.js';

export const WILDS = { near: 13, seen: 17, first: 15 }; // m: the light gives way to the thing itself; how near a place names what is left in it
const PAYS = new Set(['gold', 'camp', 'bounty']);
const COLORS = { gold: '#ffb81c', camp: '#ff4a36', bounty: '#c874ff', hunt: '#ff9a52', gather: '#7be3c2' };
const hyp = (a, b) => Math.sqrt(a * a + b * b);

export function createWilds({ level, hero, combat, world, tune = {} }) {
  if (!combat || !world) throw new Error('野外去处需要战斗和世界');
  const T = { ...WILDS, ...tune };
  const kept = level.keep ? world.kept() : {}, now = world.period();
  if (kept.hunt?.at !== now) kept.hunt = { at: now, down: [], paid: [] };
  const book = kept.hunt;
  const sites = level.wilds.sites.map((s) => ({ ...s,
    foes: level.foes.filter((f) => f.site === s.id).map((f) => combat.foes.find((x) => x.id === f.id)).filter(Boolean),
    yields: level.spots.filter((p) => p.kind === 'pickup' && p.site === s.id) }));
  const stands = new Map(level.foes.filter((f) => f.stands).map((f) => [f.id, f.stands]));
  const mine = new Map(sites.flatMap((s) => s.foes.map((f) => [f, s])));
  for (const f of mine.keys()) if (book.down.includes(f.id)) combat.retire(f);
  const events = [];
  let waves = null, things = null, target = null, hidden = false, awake = 0;
  const beaten = (f) => book.down.includes(f.id);
  const left = (s) => ({ foes: s.foes.filter((f) => !beaten(f)), yields: s.yields.filter((p) => !things?.spent(p.id)) });
  // A pack is over when the pack is. A place with veins or fruit is over when that is gathered, guards or no guards.
  const done = (s) => { const l = left(s); return s.yields.length && s.kind !== 'camp' && s.kind !== 'bounty' && s.kind !== 'hunt' ? !l.yields.length : !l.foes.length && (s.foes.length > 0 || !l.yields.length); };
  const range = (s) => hyp(s.at[0] - hero.feet[0], s.at[1] - hero.feet[2]);
  const focus = level.waves?.watch?.focus;
  const night = () => !!waves && waves.hour === 'night' && !waves.clock?.peaceful;
  const what = (s) => {
    const l = left(s);
    if (s.kind === 'gold') return '金脉 ' + l.yields.length;
    if (s.kind === 'gather') return '可采 ' + l.yields.length;
    return '剩 ' + l.foes.length;
  };
  const row = (s) => ({ id: s.id, name: s.name, kind: s.kind, pays: PAYS.has(s.kind), front: !!s.front, at: s.at, color: COLORS[s.kind], done: done(s), left: done(s) ? '' : what(s) });
  return {
    events,
    /** The foes of tonight that were already beaten today. */
    get cut() { return new Set(book.down.map((id) => stands.get(id)).filter(Boolean)); },
    join(mods) { waves = mods.find((m) => m.id === 'waves'); things = mods.find((m) => m.id === 'things'); },
    step(dt) {
      events.length = 0;
      if (night()) {
        // Those still standing come with the army. Nobody hunts at night.
        if (!hidden) { hidden = true; for (const f of mine.keys()) if (f.hp > 0) combat.retire(f); }
        return;
      }
      // Once a morning, after the curtain is up and he has looked about.
      if (!book.told && waves?.hour === 'day' && (awake += dt) > 2.5) {
        book.told = true;
        if (sites.some((s) => s.front && !done(s))) events.push({ type: 'wilds-day', text: '金光能挖金币 · 红光是敌营，打掉今晚就少来' });
      }
      for (const [f, s] of mine) {
        if (f.hp > 0 || f.dormant || beaten(f)) continue;
        book.down.push(f.id);
        world.emit('hunted', { id: f.id, site: s.id });
        if (left(s).foes.length || book.paid.includes(s.id)) continue;
        book.paid.push(s.id);
        if (s.purse) { world.state.wallet.gold += s.purse; world.emit('earned', { gold: s.purse, by: s.id }); }
        const fewer = s.foes.filter((g) => stands.has(g.id)).length;
        const gains = [fewer && !waves?.clock?.peaceful && '今晚少来 ' + fewer + ' 个', s.purse && '+' + s.purse + ' 金'].filter(Boolean);
        if (gains.length || PAYS.has(s.kind)) events.push({ type: 'wilds-clear', id: s.id, text: s.name + '清掉了' + (gains.length ? ' · ' + gains.join(' · ') : '') });
      }
    },
    /** Where to next, while nothing more pressing is: the nearest place that pays, home when the light goes. */
    guide() {
      if (night() || waves?.held) return null;
      if (focus && waves?.hour === 'dusk' && !waves.clock?.peaceful) {
        const d = hyp(focus[0] - hero.feet[0], focus[1] - hero.feet[2]);
        return d > (waves.clock?.radius ?? 0) * .6 ? { text: '日落了，回营火', at: [focus[0], 0, focus[1]], why: 'home' } : null;
      }
      const open = sites.filter((s) => PAYS.has(s.kind) && !done(s));
      if (!open.length) { target = null; return null; }
      // Coin lying in the rock is what an empty purse needs first: it counts as nearer than it is.
      const far = (s) => range(s) - (s.kind === 'gold' ? T.first : 0);
      const best = open.reduce((a, b) => (far(a) <= far(b) ? a : b));
      // Do not swing the arrow between two that are about as far.
      if (!open.includes(target) || far(best) < far(target) - 9) target = best;
      const l = left(target);
      const inside = range(target) < T.seen && [...l.yields.map((p) => p.at), ...l.foes.map((f) => f.ch.feet)]
        .sort((a, b) => hyp(a[0] - hero.feet[0], a[2] - hero.feet[2]) - hyp(b[0] - hero.feet[0], b[2] - hero.feet[2]))[0];
      return { text: target.name + ' · ' + what(target), at: inside || [target.at[0], 0, target.at[1]], why: 'site', color: COLORS[target.kind] };
    },
    sites: () => sites.map(row),
    readout: () => ({ sites: sites.map(row), beaten: book.down.length }),
    text() { return ''; },
    reset() { events.length = 0; },
    shapes() {
      if (night()) return [];
      return sites.filter((s) => PAYS.has(s.kind) && !done(s)).map((s) => ({ id: s.id, type: 'plume', color: COLORS[s.kind],
        at: [s.at[0], level.groundAt(...s.at) ?? 0, s.at[1]], fade: Math.max(0, Math.min(1, (range(s) - T.near * .5) / T.near)) }));
    },
    /** For a sentence: which way a place lies from the thing kept. */
    side: (s) => dirWord([focus?.[0] ?? 0, 0, focus?.[1] ?? 0], [s.at[0], 0, s.at[1]]),
  };
}

export const MOD = {
  id: 'wilds', name: '野外去处',
  hang: { loop: 'run', verbs: ['fight', 'run'], moves: ['gold', 'goods', 'risk'], choice: '白天先去哪一片，今晚想少来哪一路', cost: '白天的时间，路上的血', answer: '没打掉的敌营，天黑一起来' },
  part: { group: 'world', stage: 'look', about: '白天去哪、那里有什么：金脉、敌营、兽群、悬赏，和今晚会少来谁' },
  uses: (level) => !!level.wilds?.sites?.length,
  create: (ctx) => createWilds(ctx),
};
