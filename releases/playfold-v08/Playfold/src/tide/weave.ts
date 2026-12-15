import type { Route } from './voyage.ts'

// A closed rule language, shared by the synthesiser, player, exported game and verifier.
// It can only change steering and the following row. No access to goals, maps, or scores.
export const triggers = {
  apart: '两船异道',
  aligned: '两船同道',
  edge: '任一船在边道',
  turned: '上步转向',
  coast: '上步直行',
  gold: '已收金灯',
  blue: '已收青灯',
  short: '收灯数少于步数',
  even: '金青等量',
} as const
export const shifts = {
  stay: '直行',
  match: '移到对船原道',
  reflect: '左右翻转',
  center: '归中',
  east: '循环右移',
  west: '循环左移',
} as const
export const firstTides = {
  calm: '下步照常',
  prism: '下行金青互换',
  tow: '下步方向键同向',
  veil: '下步可穿礁',
} as const
export const tides = {
  ...firstTides,
  orbit: '下步出界绕回另一侧',
  recall: '下步回原道再操舵',
  cross: '下步互换航道再操舵',
} as const
export type Clause = {
  when: keyof typeof triggers
  left: keyof typeof shifts
  right: keyof typeof shifts
  tide: keyof typeof tides
}
// The alternate can run only when the primary guard is false. A final
// recovery clause is considered only if that cast would hit a reef.
// A cast still costs one existing maneuver and can be used only once per board.
export type Weave = Clause & { otherwise?: Clause; reef?: Clause }
export const genes = ['when', 'left', 'right', 'tide'] as const
export const alphabetFor = { when: triggers, left: shifts, right: shifts, tide: tides }
export const clauseKey = (w: Clause) => genes.map(k => w[k]).join('.')
export const weaveKey = (w: Weave) =>
  clauseKey(w) + (w.otherwise ? '+' + clauseKey(w.otherwise) : '') + (w.reef ? '!' + clauseKey(w.reef) : '')
export const primary = (w: Weave): Clause => ({ when: w.when, left: w.left, right: w.right, tide: w.tide })
export function checkWeave(w: Weave) {
  const extra = w && Object.hasOwn(w, 'otherwise')
  const recovery = w && Object.hasOwn(w, 'reef')
  if (
    !w ||
    typeof w !== 'object' ||
    Array.isArray(w) ||
    Object.keys(w).length !== genes.length + Number(extra) + Number(recovery) ||
    !genes.every(
      k => Object.hasOwn(w, k) && typeof w[k] === 'string' && Object.hasOwn(alphabetFor[k], w[k]),
    ) ||
    (w.tide === 'calm' && w.left === 'stay' && w.right === 'stay')
  )
    throw Error('双航联动规则不完整。')
  if (extra) {
    if (
      !w.otherwise ||
      Object.hasOwn(w.otherwise, 'otherwise') ||
      Object.hasOwn(w.otherwise, 'reef') ||
      w.otherwise.when === w.when
    )
      throw Error('联动分支必须使用不同条件，且不能嵌套。')
    checkWeave(w.otherwise)
  }
  if (recovery) {
    if (!w.reef || !extra || Object.hasOwn(w.reef, 'otherwise') || Object.hasOwn(w.reef, 'reef'))
      throw Error('避礁分支必须跟随双条件规则，且不能嵌套。')
    checkWeave(w.reef)
  }
}
const whenNames = {
  apart: '离岸',
  aligned: '并航',
  edge: '临界',
  turned: '转舵',
  coast: '顺流',
  gold: '金灯',
  blue: '青灯',
  short: '逆流',
  even: '双衡',
}
const tideNames = {
  calm: '换轨',
  prism: '折光',
  tow: '牵引',
  veil: '穿礁',
  orbit: '环流',
  recall: '回潮',
  cross: '交错',
}
export const clauseName = (w: Clause) => whenNames[w.when] + tideNames[w.tide]
export const weaveName = (w: Weave) =>
  w.reef ? '避礁' + tideNames[w.reef.tide] : clauseName(w.otherwise ?? w)
export const shiftText = (w: Weave) =>
  w.left === w.right ? '双船' + shifts[w.left] : '左船' + shifts[w.left] + '，右船' + shifts[w.right]
export const clauseText = (w: Clause) =>
  triggers[w.when] + '时按 F，' + shiftText(w) + (w.tide === 'calm' ? '' : '，' + tides[w.tide]) + '。'
export const weaveText = (w: Weave) =>
  '起航后，' +
  clauseText(w) +
  (w.otherwise ? '若不满足此条件，' + clauseText(w.otherwise) : '') +
  (w.reef
    ? '联动将触礁且' +
      triggers[w.reef.when] +
      '时，改为' +
      shiftText(w.reef) +
      '，' +
      tides[w.reef.tide] +
      '。'
    : '') +
  '每段一次，消耗一次变轨。'
export function triggered(k: Weave['when'], r: Route) {
  const [x, y] = r.lanes
  switch (k) {
    case 'apart':
      return x !== y
    case 'aligned':
      return x === y
    case 'edge':
      return x !== 1 || y !== 1
    case 'turned':
      return r.keys.endsWith('<') || r.keys.endsWith('>')
    case 'coast':
      return r.keys.endsWith('J')
    case 'gold':
      return r.amber > 0
    case 'blue':
      return r.jade > 0
    case 'short':
      return r.amber + r.jade < r.keys.length
    case 'even':
      return r.amber === r.jade
  }
}
export const clauseFor = (w: Weave, r: Route) => (w.otherwise && !triggered(w.when, r) ? w.otherwise : w)
function shift(k: Weave['left'], x: number, y: number) {
  switch (k) {
    case 'stay':
      return x
    case 'match':
      return y
    case 'reflect':
      return 2 - x
    case 'center':
      return 1
    case 'east':
      return (x + 1) % 3
    case 'west':
      return (x + 2) % 3
  }
}
export function invoke(w: Clause, r: Route, turns: number, stock: number): [number, number] | string {
  if (!r.keys) return '先航行一步'
  if (r.keys.includes('F')) return '本段已发动'
  if (!stock) return '需要一次变轨'
  if (turns < 2 && w.tide !== 'calm') return '至少还需两步'
  if (!triggered(w.when, r)) return '需' + triggers[w.when]
  const [x, y] = r.lanes
  const a = shift(w.left, x, y),
    b = shift(w.right, y, x)
  if (x === a && y === b && w.tide === 'calm') return '本步没有位移'
  return [a, b]
}
export const following = (w: Weave | undefined, r: Route) =>
  w && r.keys.endsWith('F') ? ((r.deflected && w.reef) || (r.alternate && w.otherwise) || w).tide : 'calm'
export const invertLight = (cell: string) => (cell === 'a' ? 'j' : cell === 'j' ? 'a' : cell)
