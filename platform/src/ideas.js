// Authored starter designs. They go through the same editor and checks as an author's own request.
// Only the data here knows a particular game's enemies, waves or starting map.
export const canStart = (spec) => spec.plays?.some((id) => id === 'td' || id === 'pets') ?? false;

export const IDEAS = [
  { base: 'oasis', name: '独守东坡', text: '在沙泉把四波敌人都引到东边，让我把火力集中在一个入口。',
    changes: [1, 2, 3, 4].map((n) => ({ op: 'wave', level: 'oasis', n, from: ['dune-e'] })) },
  { base: 'snowpost', name: '飞蛾扑雪', text: '雪地守驿站，第一波就来三只会飞的蛾子，第二波换成地上的螃蟹。',
    changes: [{ op: 'wave', level: 'snowpost', n: 1, kinds: Array(3).fill('moth') },
      { op: 'wave', level: 'snowpost', n: 2, kinds: Array(6).fill('crab') }] },
  { base: 'oasis', name: '王先出阵', text: '把蝎王从最后一波调到第一波，让它带着沙匪从两侧进攻。',
    changes: [{ op: 'wave', level: 'oasis', n: 1, boss: 'scorpking', kinds: ['raider'], from: ['dune-e', 'dune-w'] },
      { op: 'wave', level: 'oasis', n: 4, boss: null }] },
  { base: 'beacon', name: '冰珠守谷', text: '在星火兽谷，把铃雪团的冰珠变成范围技，打中一只就冻慢周围五米的对手。',
    changes: [{ op: 'set', of: 'skill', id: 'beacon|bell|hail', k: 'splash', v: 5 }] },
  { base: 'grove', name: '原野同行', text: '在风铃原野，培养一次只花 5 金，让跟着我的铃雪团跑得更快。',
    changes: [{ op: 'set', of: 'pets', id: 'grove', k: 'cost', v: 5 },
      { op: 'set', of: 'species', id: 'grove|bell', k: 'speed', v: 8 }] },
];
