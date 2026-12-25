// How the camp's companions fight (src/act/ways.js). Two moves each as before, and a third only the tamer teaches.
// A blow's worth over time stays near what it was: what changes is where they stand and whom it reaches.
export function moves(s) {
  const set = (kind, list) => {
    const old = s.pets.kinds[kind].skills;
    s.pets.kinds[kind].skills = list.map(({ like = 0, ...m }, i) => {
      const { id, name, r, dmg, every, cost, splash, pierce, slow, ...rest } = old[like];
      return { ...rest, id: 'move' + (i + 1), ...m };
    });
  };
  const cost = 24, slow = { by: .4, secs: 2.5 };
  set('kind1', [
    { name: '叶刃·回旋', way: 'boomerang', r: 11, dmg: 2.2, every: 1.3, slow },
    { like: 1, name: '风暴·吐息', way: 'cone', r: 6, dmg: 4.2, every: 1.8, cost },
    { like: 1, name: '落叶环', way: 'orbit', r: 3.4, dmg: 6.5, every: 4, cost: 40, taught: true },
  ]);
  set('kind2', [
    { name: '霜棱·地刺', way: 'spikes', r: 9, dmg: 4.6, every: 1.6, pierce: true },
    { like: 1, name: '冻雨·天降', way: 'rain', r: 11, dmg: 6, every: 2.1, cost },
    { name: '霜角·冲撞', way: 'charge', r: 9, dmg: 6, every: 1.9, pierce: true, cost: 40, taught: true },
  ]);
  set('kind3', [
    { name: '抛岩·爆裂', way: 'lob', r: 12, dmg: 3.8, every: 1.9, splash: 2.6 },
    { like: 1, name: '震地·贯穿', way: 'slam', r: 5.5, dmg: 6, every: 1.8, splash: 3.2, pierce: true, cost },
    { name: '滚石·冲撞', way: 'charge', r: 10, dmg: 6.8, every: 2, cost: 40, taught: true },
  ]);
  set('kind4', [
    { name: '雷爪·扑咬', way: 'pounce', r: 8, dmg: 2.2, every: 1.3, slow, color: '#f0b429' },
    { like: 1, name: '落雷·连锁', way: 'chain', r: 10, dmg: 4, every: 1.5, cost },
    { like: 1, name: '天雷·天降', way: 'rain', r: 12, dmg: 7, every: 2.2, cost: 40, taught: true },
  ]);
}
