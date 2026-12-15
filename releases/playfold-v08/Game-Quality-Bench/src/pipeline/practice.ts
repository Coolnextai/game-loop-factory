// Leave one room completely out of tactic selection. No reference solution is
// read by the pilot. This probes transfer of a reusable tactic, not enjoyment.
import type { Design } from '../tide/design.ts'
import { type Sigil, solves } from '../tide/sigil.ts'
import { type Wind } from '../tide/wind.ts'
import { naive } from '../tide/aerobatics.ts'
import { reactive } from '../tide/seek.ts'
type Core = Wind | Sigil
const habits = [
  { seen: 2, pair: 0, noise: 0.76 },
  { seen: 2, pair: 0.65, noise: 0.94 },
  { seen: 0.3, pair: 0.14, noise: 1.4 },
  { seen: 3.7, pair: 0.12, noise: 0.51 },
  { seen: 1.2, pair: -0.41, noise: 0.99 },
  { seen: 2, pair: 0.37, noise: 1.6 },
]
const pilotNames = ['近环快发力', '近环稍等', '中距快发力', '中距稍等', '远环稍等', '远环晚发力']
const moveNames = ['紧跟目标', '靠拢灯灵', '多试动作', '减少折返', '拉开距离', '游走配合']
const warmup = [
  [-12, -2, -1],
  [7, 1, 0],
  [-3, 2, 1],
  [14, -1, 2],
]
const retest = [
  [-19, 1, -2],
  [-7, 3, 1],
  [-2, -3, 2],
  [4, 0, -1],
  [9, -1, 1],
  [17, 2, -2],
]
const ids = habits.map((_, i) => i)
function run(s: Core, room: number, habit: number, index: number, unseen: boolean) {
  if ('law' in s) {
    const [takeoff, late, release] = (unseen ? retest : warmup)[index]
    return Number(naive(s, room, habit, 'adapt', 0, { takeoff, late, release }).done)
  }
  const a = s.rooms[room]
  const seed = (unseen ? 9744367 : 1770137) + room * 170229 + index * 1709
  const route = reactive(s.logic, a, a.limit, 'goal', seed, habits[habit])
  return Number(solves(s.logic, a, route))
}
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)
export function testTransfer(s: Core) {
  const rooms = [0, 1, 2]
  const names = 'law' in s ? pilotNames : moveNames
  const folds = rooms.map(held => {
    const learn = rooms.filter(i => i !== held)
    const training = ids.map(h => sum(learn.map(i => sum(warmup.map((_, n) => run(s, i, h, n, false))))))
    // Ties retain the first policy of a preassigned rotation.
    const order = ids.map(i => (held * 2 + i) % ids.length)
    const champion = order.find(k => training[k] === Math.max(...training))!
    const attempts = retest.map((_, n) => {
      const original = order[n]
      return {
        policy: names[original],
        before: run(s, held, original, n, true),
        after: run(s, held, champion, n, true),
      }
    })
    return {
      held: held + 1,
      practice: learn.map(i => i + 1),
      training,
      champion: names[champion],
      attempts,
      before: sum(attempts.map(x => x.before)),
      after: sum(attempts.map(x => x.after)),
    }
  })
  const before = sum(folds.map(f => f.before)),
    after = sum(folds.map(f => f.after))
  const gain = folds.filter(x => x.after > x.before).length
  const loss = folds.filter(x => x.after < x.before).length
  const text =
    after > before && gain >= 2 && !loss
      ? '选出的打法在至少两关带来提升。'
      : after < before
        ? '练过的打法在未练关卡反而失分。'
        : gain && loss
          ? '不同关卡的收益有升有降。'
          : before === after
            ? '练过的打法没有净收益。'
            : '暂时看不到跨关的一致提升。'
  return { before, after, gain, loss, text, policies: names, folds }
}
type Transfer = ReturnType<typeof testTransfer>
const computed = new WeakMap<Core, Transfer>()
export function practice(d: Design) {
  const s = d.wind || d.sigil
  if (!s) return
  if (!computed.has(s)) computed.set(s, testTransfer(s))
  return computed.get(s)!
}
