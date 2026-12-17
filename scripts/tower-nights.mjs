// Reproduce docs/29 §2.6 on either game (actual movement, attacks, wallet, upgrades and next map).
// node scripts/tower-nights.mjs snowpost    or    node scripts/tower-nights.mjs oasis
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import R from '@dimforge/rapier3d-compat';
import { proveNights } from '../src/act/hold.js';

const PLANS = {
  oasis: [{ what: 'tower', at: [-8, 0, -10] }, { what: 'tower', at: [8, 0, -10] }, { t: 40, what: 'tar', at: [-4, 0, -20] }, { t: 40, what: 'tar', at: [4, 0, -20] },
    { t: 60, what: 'oil', at: [-5, 0, -18] }, { t: 70, what: 'oil', at: [5, 0, -18] }, { t: 90, what: 'ballista', at: [0, 0, -6] },
    { t: 100, what: 'tower', at: [-14, 0, 4] }, { t: 130, what: 'tower', at: [14, 0, 4] }, { t: 160, what: 'tower', at: [-4, 0, -14] }, { t: 190, what: 'tower', at: [4, 0, -14] },
    { t: 220, what: 'ballista', at: [-10, 0, -2] }, { t: 250, what: 'ballista', at: [10, 0, -2] }],
  oasis2: [{ what: 'tower', at: [-6, 0, -14] }, { what: 'tower', at: [6, 0, -14] }, { what: 'lamp', at: [0, 0, -18] }, { t: 30, what: 'tar', at: [0, 0, -22] },
    { t: 50, what: 'tower', at: [-3, 0, -8] }, { t: 60, what: 'ballista', at: [3, 0, -8] }, { t: 90, what: 'tower', at: [-10, 0, -4] }, { t: 120, what: 'tower', at: [10, 0, -4] },
    { t: 150, what: 'tower', at: [0, 0, 2] }, { t: 180, what: 'ballista', at: [-6, 0, -20] }, { t: 210, what: 'tower', at: [6, 0, -20] }, { t: 240, what: 'lamp', at: [0, 0, -4] },
    { t: 260, what: 'tower', at: [-12, 0, -16] }, { t: 280, what: 'tower', at: [12, 0, -16] }, { t: 290, what: 'ballista', at: [-16, 0, -8] }, { t: 300, what: 'ballista', at: [16, 0, -8] },
    { t: 310, what: 'tower', at: [-4, 0, 10] }, { t: 320, what: 'tower', at: [4, 0, 10] }, { t: 330, what: 'tar', at: [-6, 0, -26] }, { t: 340, what: 'tar', at: [6, 0, -26] }],
};
const upAll = (line, gold, keep, way) => { for (const p of line.readout().put) if (p.kind === 'tower' && gold() > keep) line.upgrade(p.id, p.lv >= 1 ? way : 0); };
const towers = { name: '多摆塔少管人物', plan: (s) => PLANS[s.name], tree: ['bolts', 'fort', 'winch', 'pitch', 'bolts2', 'glow', 'fort2', 'winch2', 'quick', 'arm', 'vigor', 'arm2', 'vigor2'],
  spend: ({ line, gold, planned, night, t }) => { if (planned || (night >= 3 && t > 60)) upAll(line, gold, 40, night >= 3 ? 1 : 0); } };
const hero = { name: '少摆塔多强化人物', plan: (s) => PLANS[s.name].map((p, i) => (i % 2 ? { ...p, t: (p.t || 0) + 120 } : p)), tree: ['arm', 'vigor', 'arm2', 'vigor2', 'bolts', 'fort', 'pitch', 'glow', 'bolts2', 'fort2', 'winch', 'quick', 'winch2'],
  spend: ({ grow, line, gold, planned, night, t }) => { if (!grow) return; for (const id of ['whet', 'mail']) if (gold() > 45) grow.buy(id); if (planned) upAll(line, gold, 30, 1); else if (night >= 3 && t > 60) upAll(line, gold, 60, 1); } };

const plan = (s) => {
  const gates = s.line.lanes.map((l) => ({ post: l.id + '-gate', what: 'brazier' }));
  const sides = s.line.lanes.map((l) => ({ post: l.id + '-side', what: 'crossbow' }));
  const fork = s.pieces.some((x) => x.id === 'fork');
  return [...gates, ...(fork ? [{ post: 'fork', what: 'brazier' }] : []), ...sides,
    { post: 'yard-e', what: 'crossbow' }, { post: 'yard-w', what: 'crossbow' },
    ...(fork ? [{ post: 'east-end', what: 'fence' }, { post: 'west-end', what: 'fence' },
      { post: 'ridge', what: 'torch' }] : [{ post: 'yard-ne', what: 'fence' }, { post: 'yard-nw', what: 'fence' }])];
};

function snowStrategy(trainHero) {
  const arms = ['grip', 'lunge', 'fur', 'fur2'];
  const forts = ['barb', 'ember', 'winder', 'kiln', 'salvo', 'frame'];
  return {
    tree: trainHero ? [...arms, ...forts] : [...forts, ...arms],
    plan: (s) => trainHero ? plan(s).filter((p, i) => i < 3 || p.post.startsWith('yard-') && p.what === 'crossbow') : plan(s),
    spend({ grow, line, planned, gold, waves, night }) {
      if (waves.canCall()) grow.call();
      if (trainHero) for (const id of ['tip', 'coat']) if (gold() >= 20) grow.buy(id);
      if (!planned) return;
      for (const p of line.readout().put) {
        if (p.way || gold() < 10) continue;
        const branch = p.kind === 'crossbow' ? (night >= 4 ? 1 : 0) : (trainHero ? 1 : 0);
        line.upgrade(p.id, p.lv ? branch : 0);
      }
    },
  };
}

export async function towerNights(id, { nights = 10 } = {}) {
  const styles = id === 'oasis' ? { towers, hero } : id === 'snowpost' ? { towers: snowStrategy(false), hero: snowStrategy(true) } : null;
  if (!styles) throw new Error('请选择 oasis 或 snowpost');
  await R.init();
  const load = (name) => JSON.parse(fs.readFileSync(new URL('../src/act/levels/' + name + '.json', import.meta.url)));
  const first = load(id);
  const next = first.grow.next.to;
  const levels = { [next]: load(next) };
  const run = (strategy) => proveNights(R, first, { levels, strategy, nights });
  return { towers: run(styles.towers), hero: run(styles.hero) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(await towerNights(process.argv[2])));
}
