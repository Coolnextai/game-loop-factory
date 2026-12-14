// Wish directions: a few broad kinds of action-adventure a player may want.
// A wish names its own theme in one sentence; when it says little, the design
// stage picks a direction and invents the rest. Directions name an emphasis,
// never a feature list, and each leans on different principles.
export const DIRECTIONS = [
  {
    id: 'heights',
    name: '高处与跨越',
    pitch: '世界的高低差就是玩法：爬上去、跨过去、从高处换一条路下来。',
    emphasis: 'Vertical world; traversal as the main pleasure; height as a resource to spend.',
    principles: ['traversal-is-play', 'shared-budget', 'landmarks-pull', 'combos-not-buttons'],
    example: '在漂浮的岛屿之间送信，越往上风越大',
  },
  {
    id: 'living-town',
    name: '活着的街区',
    pitch: '一片有人在生活的地方：你的所作所为会让它变得紧张，也能让它平静下来。',
    emphasis: 'A settlement with routines; the world responds to the player and the player controls the heat.',
    principles: ['living-world', 'player-sets-the-heat', 'more-than-one-way', 'one-rulebook'],
    example: '夜里的港口小镇，帮走私者把货送出去又不惊动守卫',
  },
  {
    id: 'ruins-and-elements',
    name: '遗迹与元素',
    pitch: '世界由几种会互相作用的东西构成，用动作去点燃、推动、连接它们。',
    emphasis: 'Materials and elements that interact; objectives solved through systems, not scripted puzzles.',
    principles: ['verbs-meet-materials', 'one-rulebook', 'enemies-use-the-world', 'abilities-open-the-map'],
    example: '沙漠下面的古代水渠，要让水重新流起来',
  },
  {
    id: 'wilds-and-creatures',
    name: '荒野与生灵',
    pitch: '野外有各自过日子的生物，读懂它们，躲开、引开或者对付它们。',
    emphasis: 'Creatures with behaviours and tells; reading and answering them in a dangerous landscape.',
    principles: ['living-world', 'commit-and-telegraph', 'enemies-use-the-world', 'cheap-failure'],
    example: '雪山上追踪一头会改变路线的巨兽',
  },
  {
    id: 'far-and-fast',
    name: '远方与载具',
    pitch: '走路太慢的地方：找到或造出能带你走更远的东西，然后世界变大了。',
    emphasis: 'A change of scale through a mount, craft or vehicle with its own verbs.',
    principles: ['change-of-scale', 'abilities-open-the-map', 'traversal-is-play', 'clear-goal-open-route'],
    example: '用拼起来的小筏子在群岛间找回散落的灯',
  },
];

export const DIRECTION_IDS = new Set(DIRECTIONS.map((d) => d.id));

export function directionsText() {
  return DIRECTIONS.map((d) => `- ${d.id} (${d.name}): ${d.emphasis} Leans on: ${d.principles.join(', ')}.`).join('\n');
}
