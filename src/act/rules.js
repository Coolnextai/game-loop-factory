// Conditions and effects (docs/21 3.3; plan W2.3): one small JSON way to say "if ... then ...", for
// altars and the goal now, and doors, talk, shops, bounties and spawns later. A condition or a list
// of effects is checked when the level is built (what it names must exist; a mistake says what is
// wrong), tested and applied against an env made of the parts at hand:
//   env = { state?   the world's state (world.js): wallet, bag, flags, counts, quests
//           felled?  (foe id) => true once that foe is down for good (combat)
//           bag?     the world's bag (items.js): count, fits, give, take
//           open?    (door id), addMod? (card id), heal? (n), emit? (type, fields) }
//
// Conditions:
//   { all: [c...] }  { any: [c...] }  { not: c }
//   { has: item, n? }               at least n (1) of an item in the bag
//   { gold: n }                     at least n in the wallet
//   { flag: name }                  a flag is set
//   { count: name, n }              the bus has counted name at least n times this run ("foe-down:archer")
//   { quest: id, state }            a bounty is in that state (offered, active, ready, done)
//   { down: [foe ids] }             all those foes are down for good
//   { stat: name, n?, below? }      a kept number (state.stats: wanted, night, act...) is at least n / below `below`
//   { wears: slot | item }          something is worn in that slot (weapon, body, charm), or that item is worn;
//                                   { not: { wears: "weapon" } } is bare-handed
// Effects, in order; all or nothing (a pay or take there is not enough for changes nothing):
//   { give: item, n? }  { take: item, n? }  { earn: n }  { pay: n }  { flag: name }
//   { open: door }  { mod: card }  { heal: n }  { say: text }
//   { blast: true | { r?, dmg?, daze?, fuse?, hear? } }   throws something that goes off after a fuse in front of the
//                                   hero (react.js): what it reaches reacts by its properties (SB.1)
/** The env a system tests and applies with: the world's state, the fight's felled foes, the bus. */
export const envOf = ({ world = null, combat = null } = {}) => ({
  state: world?.state, felled: (id) => !!combat?.isDown(id), emit: world?.emit, bag: world?.bag, heal: world?.heal,
});

const QUEST_STATES = ['offered', 'active', 'ready', 'done'];
const WEAR_SLOTS = ['weapon', 'off', 'body', 'charm']; // items.js SLOTS
const posInt = (n) => Number.isInteger(n) && n > 0;

/** What is wrong with a condition ([] when it is right); ctx: { items, foes, quests } (Sets) to check names against. */
export function checkCond(c, ctx = {}, where = 'condition') {
  const out = [];
  const name = (set, id, what) => { if (set && !set.has(id)) out.push(`${where}: no ${what} ${id}`); };
  if (!c || typeof c !== 'object' || Array.isArray(c)) return [`${where}: a condition is an object like { "has": "potion" }`];
  const keys = Object.keys(c);
  const head = keys.find((k) => ['all', 'any', 'not', 'has', 'gold', 'flag', 'count', 'quest', 'down', 'stat', 'wears', 'object'].includes(k));
  if (!head) return [`${where}: ${JSON.stringify(c)} is no condition (all, any, not, has, gold, flag, count, quest, down, stat, wears)`];
  if (head === 'all' || head === 'any') {
    if (!Array.isArray(c[head]) || !c[head].length) out.push(`${where}: ${head} needs a list of conditions`);
    else c[head].forEach((x, i) => out.push(...checkCond(x, ctx, `${where}.${head}[${i}]`)));
  } else if (head === 'not') out.push(...checkCond(c.not, ctx, `${where}.not`));
  else if (head === 'object') {
    if(!ctx.objects?.get(c.object)?.states.has(c.state))out.push(`${where}: 找不到对象或状态 ${c.object} → ${c.state}，只在 responses 中使用`);
  }
  else if (head === 'has') { name(ctx.items, c.has, 'item'); if (c.n !== undefined && !posInt(c.n)) out.push(`${where}: n must be a whole number above 0`); }
  else if (head === 'gold') { if (!posInt(c.gold)) out.push(`${where}: gold must be a whole number above 0`); }
  else if (head === 'flag') { if (typeof c.flag !== 'string' || !c.flag) out.push(`${where}: flag needs a name`); }
  else if (head === 'count') { if (typeof c.count !== 'string' || !posInt(c.n)) out.push(`${where}: count needs a name and n above 0`); }
  else if (head === 'quest') { name(ctx.quests, c.quest, 'bounty'); if (!QUEST_STATES.includes(c.state)) out.push(`${where}: a bounty's state is one of ${QUEST_STATES.join(', ')}`); }
  else if (head === 'stat') { if (typeof c.stat !== 'string' || (c.n === undefined && c.below === undefined)) out.push(`${where}: stat needs a name and n or below`); }
  else if (head === 'wears') { if (!WEAR_SLOTS.includes(c.wears)) name(ctx.items, c.wears, 'item'); }
  else if (head === 'down') {
    if (!Array.isArray(c.down) || !c.down.length) out.push(`${where}: down needs a list of foe ids`);
    else for (const id of c.down) name(ctx.foes, id, 'foe');
  }
  return out;
}

/** Whether the condition holds now. */
export function test(c, env = {}) {
  const st = env.state || {};
  if (c.all) return c.all.every((x) => test(x, env));
  if (c.any) return c.any.some((x) => test(x, env));
  if (c.not) return !test(c.not, env);
  if (c.object !== undefined) return env.objects?.get(c.object)?.state===c.state;
  if (c.has !== undefined) return count(env, c.has) >= (c.n || 1);
  if (c.gold !== undefined) return (st.wallet?.gold || 0) >= c.gold;
  if (c.flag !== undefined) return !!st.flags?.[c.flag];
  if (c.count !== undefined) return (st.counts?.[c.count] || 0) >= c.n;
  if (c.quest !== undefined) return (st.quests?.[c.quest]?.state || 'offered') === c.state;
  if (c.stat !== undefined) { const v = st.stats?.[c.stat] || 0; return (c.n === undefined || v >= c.n) && (c.below === undefined || v < c.below); }
  if (c.wears !== undefined) { const eq = st.equip || {}; return WEAR_SLOTS.includes(c.wears) ? !!eq[c.wears] : Object.values(eq).includes(c.wears); }
  if (c.down) return c.down.every((id) => !!env.felled?.(id));
  throw new Error(`no condition ${JSON.stringify(c)}`);
}
const count = (env, item) => (env.bag ? env.bag.count(item) : (env.state?.bag || []).filter((s) => s.item === item).reduce((a, s) => a + s.n, 0));

const EFFECTS = ['give', 'take', 'earn', 'pay', 'flag', 'open', 'mod', 'heal', 'say', 'blast', 'change'];
const BLAST_KEYS = ['r', 'dmg', 'daze', 'fuse', 'hear'];
/** What is wrong with a list of effects; ctx: { items, doors, cards } (Sets) to check names against. */
export function checkEffects(list, ctx = {}, where = 'effects') {
  if (!Array.isArray(list)) return [`${where}: effects are a list like [{ "earn": 30 }]`];
  const out = [];
  list.forEach((e, i) => {
    const w = `${where}[${i}]`;
    const head = e && typeof e === 'object' && Object.keys(e).find((k) => EFFECTS.includes(k));
    if (!head) { out.push(`${w}: ${JSON.stringify(e)} is no effect (${EFFECTS.join(', ')})`); return; }
    const v = e[head];
    if (head === 'give' || head === 'take') {
      if (ctx.items && !ctx.items.has(v)) out.push(`${w}: no item ${v}`);
      if (e.n !== undefined && !posInt(e.n)) out.push(`${w}: n must be a whole number above 0`);
    } else if (head === 'earn' || head === 'pay' || head === 'heal') { if (!posInt(v)) out.push(`${w}: ${head} must be a whole number above 0`); }
    else if (head === 'flag' || head === 'say') { if (typeof v !== 'string' || !v) out.push(`${w}: ${head} needs a text`); }
    else if (head === 'open') { if (ctx.doors && !ctx.doors.has(v)) out.push(`${w}: no door ${v}`); }
    else if (head === 'mod') { if (ctx.cards && !ctx.cards.has(v)) out.push(`${w}: no card ${v}`); }
    else if (head === 'change') {
      const problem=ctx.checkChange ? ctx.checkChange(e) : 'change 需要在 responses 中声明，并提供 kind 为 object 的物体';
      if(problem)out.push(w+': '+problem);
    }
    else if (head === 'blast') {
      if (v !== true && (typeof v !== 'object' || !v)) out.push(`${w}: blast is true or { r, dmg, daze, fuse, hear }`);
      else if (v !== true) for (const [k, n] of Object.entries(v)) if (!BLAST_KEYS.includes(k) || !(typeof n === 'number' && n >= 0)) out.push(`${w}: blast.${k} must be one of ${BLAST_KEYS.join(', ')}, a number`);
    }
  });
  return out;
}

/** Whether the effects can all be done now (enough gold to pay, enough of what is taken, room in the bag for what is given). */
export function canApply(list, env = {}) {
  const need = new Map(); const changes = []; let pay = 0;
  for (const e of list) {
    if ((e.pay !== undefined || e.earn !== undefined) && !Number.isFinite(env.state?.wallet?.gold)) return false;
    if (e.flag && !env.state?.flags) return false;
    if (e.pay !== undefined && (!Number.isSafeInteger(e.pay) || e.pay < 0)) return false;
    if (e.earn !== undefined && (!Number.isSafeInteger(e.earn) || e.earn < 0)) return false;
    if (e.give !== undefined || e.take !== undefined) {
      const bag = env.bag;
      if (!bag || typeof bag.fits !== 'function' || !posInt(e.n ?? 1)) return false;
      if (e.give !== undefined && (!e.give || typeof bag.give !== 'function' || (bag.has && !bag.has(e.give)))) return false;
      if (e.take !== undefined && (!e.take || typeof bag.take !== 'function' || typeof bag.count !== 'function')) return false;
    }
    if (e.pay) pay += e.pay;
    if (e.take) { need.set(e.take, (need.get(e.take) || 0) + (e.n || 1)); changes.push([e.take, -(e.n || 1)]); }
    if (e.give) changes.push([e.give, e.n || 1]);
  }
  if (pay > (env.state?.wallet?.gold || 0)) return false;
  if (!env.change && list.some(e=>e.change))return false;
  if (list.some((e) => e.blast) && !env.blast) return false; // nothing here to throw it (no scene)
  for (const [item, n] of need) if (count(env, item) < n) return false;
  // A later take cannot make room for an earlier give. The bag simulates
  // takes first, so also check the prefix before any intervening removal.
  for (let i = 1; i < changes.length; i++) {
    if (changes[i][1] < 0 && changes[i-1][1] > 0 && !env.bag.fits(changes.slice(0,i))) return false;
  }
  if (changes.length && !env.bag.fits(changes)) return false;
  return true;
}

/** Does the effects in order; false (and nothing done) when they cannot all be done. */
export function apply(list, env = {}) {
  // Keep the public error for a missing adapter, before writing any effect.
  if (!env.bag && list.some(e => e.give !== undefined || e.take !== undefined)) throw new Error('give and take need a bag');
  if (!canApply(list, env)) return false;
  const st = env.state;
  for (const e of list) {
    if (e.give !== undefined || e.take !== undefined) {
      if (e.give !== undefined) env.bag.give(e.give, e.n || 1); else env.bag.take(e.take, e.n || 1);
    } else if (e.earn) st.wallet.gold += e.earn;
    else if (e.pay) st.wallet.gold -= e.pay;
    else if (e.flag) st.flags[e.flag] = true;
    else if (e.open) env.open?.(e.open);
    else if (e.mod) env.addMod?.(e.mod);
    else if (e.heal) env.heal?.(e.heal);
    else if (e.say) env.emit?.('say', { text: e.say });
    else if (e.change) env.change(e);
    else if (e.blast) env.blast(e.blast === true ? {} : e.blast);
  }
  return true;
}
