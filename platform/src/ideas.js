// Authored starter designs. They go through the same editor and checks as an author's own request.
// Only the data here knows a particular game's enemies, waves or starting map.
export const IDEAS = [
  { base: 'oasis', name: '独守东坡', text: '在沙泉把四波敌人都引到东边，让我把火力集中在一个入口。',
    changes: [1, 2, 3, 4].map((n) => ({ op: 'wave', level: 'oasis', n, from: ['dune-e'] })) },
  { base: 'snowpost', name: '飞蛾扑雪', text: '雪地守驿站，第一波就来三只会飞的蛾子，第二波换成地上的螃蟹。',
    changes: [{ op: 'wave', level: 'snowpost', n: 1, kinds: Array(3).fill('moth') },
      { op: 'wave', level: 'snowpost', n: 2, kinds: Array(6).fill('crab') }] },
  { base: 'oasis', name: '王先出阵', text: '把蝎王从最后一波调到第一波，让它带着沙匪从两侧进攻。',
    changes: [{ op: 'wave', level: 'oasis', n: 1, boss: 'scorpking', kinds: ['raider'], from: ['dune-e', 'dune-w'] },
      { op: 'wave', level: 'oasis', n: 4, boss: null }] },
];
