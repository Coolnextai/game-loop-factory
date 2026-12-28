export const emptyMeta = () => ({ wallet: { gold: 0 }, bag: [], equip: { weapon: null, off: null, body: null, charm: null }, flags: {}, quests: {}, stats: {}, world: {} });

/**
 * What a fresh game starts with (样板关 SP.4): a level's start { gold?, bag?: [{ item, n }], equip?: { slot: item },
 * flags?, stats? } on an empty meta, so the hero's sword is in its slot from the first second.
 */
export function startMeta(spec = {}) {
  const m = emptyMeta(); const s = spec.start || {};
  m.wallet.gold = s.gold || 0;
  m.bag = (s.bag || []).map((x) => ({ item: x.item, n: x.n || 1 }));
  Object.assign(m.equip, s.equip || {}); Object.assign(m.flags, s.flags || {}); Object.assign(m.stats, s.stats || {});
  return m;
}
