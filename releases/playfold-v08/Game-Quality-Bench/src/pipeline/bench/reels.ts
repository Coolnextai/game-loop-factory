import type { Design } from '../../tide/design.ts'
import { J, K, LEFT, RIGHT } from '../../tide/world.ts'
import { replay, type Take } from '../../tide/pilot.ts'
import { impulses, planInput, replayFlight } from '../../tide/wind.ts'
import { solves } from '../../tide/sigil.ts'
import { rewardNames, rewards, switchKeys, switchTest, toggleGrace, voyagePair } from './choice.ts'

export type Shot = { name: string; reel: Take; passed: boolean; caption: string }
export type Experiment = {
  title: string
  shots: Shot[]
  note: string
  result: string
  waits?: number[]
  active?: boolean
}
const take = (d: Design, seed: number, trace: number[]): Take => ({
  d,
  seed,
  trace,
  entry: {},
  style: 'keeper',
  game: replay(d, seed, trace),
})

export function experiment(d: Design, index = 1, alter = false, seed = 17): Experiment | undefined {
  const trial = alter ? toggleGrace(d) : d
  const x = switchTest(trial, seed)
  if (x) {
    const row = x.rows[index] ?? x.rows[1]
    const shots = rewards.map(reward => {
      const reel = take(trial, seed, switchKeys(x.keys[reward], row.hold))
      const { opened, dust } = row[reward]
      return {
        name: rewardNames[reward],
        reel,
        passed: opened,
        caption: opened ? '开门 · 余 ' + dust + ' 份' : '本次未开门',
      }
    })
    const actions = (s: string) => s.replaceAll('<', '←').replaceAll('>', '→')
    return {
      title: '停多久，才值得换护幕？',
      shots,
      active: !!trial.voyage?.grace,
      waits: x.rows.map(t => t.hold / 60),
      result:
        row.winner === 'dust'
          ? '两路都开门，星砂路线结余更多。'
          : row.winner === 'shield'
            ? '护幕多争取了 2 秒，只有这条路开门。'
            : row.winner === 'tie'
              ? '两路都开门，结余相同。'
              : '两路都没能在本次连印开门，可以重试。',
      note:
        '同一张航图，分别用 ' +
        actions(x.keys.dust) +
        ' 和 ' +
        actions(x.keys.shield) +
        '。上岸后按键相同，第一枚印记后停手。',
    }
  }
  if (d.voyage) {
    const keys = voyagePair(d)
    if (!keys) return
    const shots = rewards.map(k => {
      const reel = take(d, seed, switchKeys(keys[k], 0).slice(0, 121))
      const passed = reel.game.passages[0]?.reward === k
      return { name: rewardNames[k], reel, passed, caption: passed ? '已到港' : '尚未入港' }
    })
    return {
      title: '航线会改变靠岸时的补给吗？',
      shots,
      result: shots.every(x => x.passed) ? '两条路线带回不同的补给。' : '两类补给未能复现。',
      note: '同一张航图，分别用 ' + keys.dust + ' 和 ' + keys.shield + '。只核对靠岸补给，未测试续时。',
    }
  }
  if (d.wind) {
    const w = d.wind
    const p = w.routes[0].plan
    const full = replayFlight(w, 0)
    // The player input is removed, without modifying the wind law or gate positions.
    const shots = [true, false].map(press => {
      const trace = Array.from({ length: full.frame }, (_, i) => planInput(w.law, p, i, press ? 0 : 1000))
      const reel = take(d, seed, trace)
      const passed = !!reel.game.flight?.done || reel.game.flights.length > 0
      return { name: press ? '空中发力' : '只起跳', reel, passed, caption: passed ? '已穿环' : '同帧未穿环' }
    })
    return {
      title: '少按一次，还能穿过风环吗？',
      shots,
      result:
        shots[0].passed && !shots[1].passed
          ? '这条航迹靠' + impulses[w.law.impulse] + '穿环。'
          : '当前输入未证明发力的必要性。',
      note: '首段保持助跑、起跳和转向相同，右侧只省略空中发力。下方另测完整航迹。',
    }
  }
  if (d.sigil) {
    const { logic, rooms } = d.sigil,
      r = rooms[0]
    const key = ['J', 'K', '<', '>'].find(
      k => r.witness.includes(k) && !solves(logic, r, r.witness.replaceAll(k, '')),
    )
    if (!key) return
    const masks: Record<string, number> = { J, K, '<': LEFT, '>': RIGHT }
    const shots = [false, true].map(remove => {
      const trace = Array<number>(18 * r.witness.length).fill(0)
      for (const [i, k] of [...r.witness].entries()) if (!remove || k !== key) trace[17 + i * 18] = masks[k]
      const reel = take(d, seed, trace)
      const passed = !!reel.game.board?.won || !!reel.game.sigils.length
      return {
        name: remove ? '拿掉 ' + key : '完整操作',
        reel,
        passed,
        caption: passed ? '已解开' : '本次未解开',
      }
    })
    return {
      title: '这条解法依赖哪一步？',
      shots,
      result: shots[0].passed && !shots[1].passed ? '省略 ' + key + ' 后，原解失效。' : '尚未复现按键差异。',
      note: '在第一段星台复走 ' + r.witness + '，省略同一类按键，其余动作时刻保持不变。其他解法需另验。',
    }
  }
  return
}
