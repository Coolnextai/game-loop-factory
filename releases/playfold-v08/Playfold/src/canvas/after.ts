import type { split } from './decisions.ts'
import { advance } from '../bell/fork.ts'
export { horizon } from '../bell/fork.ts'
import { tape } from './reel.ts'
export type Fork = NonNullable<ReturnType<typeof split>>
export const seconds = (n: number) => (n / 60).toFixed(2)
export function follow(scene: Fork) {
  const pre = scene.before
  const lanes = scene.lanes.map(l => {
    const result = advance(pre, l.reel.inputs[pre.t])
    const inputs = [...l.reel.inputs.slice(0, pre.t), ...result.inputs]
    const reel = tape(pre.spec, pre.seed, inputs, pre.hard)
    return { ...l, ...result, reel }
  })
  const { count, target } = lanes[0]
  const [j, k] = lanes
  const faster = j.elapsed < k.elapsed ? j : k,
    better = j.score > k.score ? j : k
  const gap = Math.abs(k.elapsed - j.elapsed),
    extra = Math.abs(k.score - j.score)
  const detail =
    j.arrived && k.arrived
      ? (gap ? faster.word + '快 ' + seconds(gap) + ' 秒' : '两边同时完成') +
        '，' +
        (extra ? better.word + '多得 ' + extra + ' 分' : '得分相同') +
        '。'
      : j.arrived || k.arrived
        ? '只有' + (j.arrived ? j : k).word + '在本次推演内达成目标。'
        : '本次两边都没有走到目标，可接管尝试其他路线。'
  const injury =
    j.hits !== k.hits ? (j.hits > k.hits ? j : k).word + '多受击 ' + Math.abs(j.hits - k.hits) + ' 次。' : ''
  const note = '两边使用同一套脚本，目标是' + target + '。' + detail + injury
  // The two branches can reconverge at the same objective. Open on their greatest separation
  // while both are still playing in this room, and keep the final figures explicitly labelled.
  let peak: number | undefined
  let distance = 0
  for (let at = scene.end; at < Math.min(j.game.t, k.game.t); at++) {
    const left = j.reel.read(at),
      right = k.reel.read(at)
    if (left.stage !== right.stage || left.phase !== 'play' || right.phase !== 'play') continue
    const spread = Math.round(Math.hypot(left.x - right.x, left.y - right.y))
    if (spread > distance) {
      distance = spread
      peak = at
    }
  }
  return { lanes, target, count, note, peak, distance, begin: scene.begin, end: Math.max(j.game.t, k.game.t) }
}
