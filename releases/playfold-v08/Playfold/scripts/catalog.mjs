// Reproducible audit of the four example projects. Neither import nor write a saved workspace.
import assert from 'node:assert/strict'
import { writeFileSync, mkdirSync } from 'node:fs'
import { kinds, labels, makeSpec, verifyChange, diff } from '../src/core/spec.ts'
import { directory, combine } from '../src/core/designer.ts'
import { policies, sample } from '../src/core/evaluate.ts'
import { replay, stateHash } from '../src/core/play.ts'

import { choices } from '../src/core/catalog.ts'

const rows = [
  [
    '游戏类型',
    '选择数量',
    '组合（按选择次序）',
    '操作结果',
    '可回放通关',
    '脚本甲',
    '脚本乙',
    '脚本丙',
    '通关时步',
    '通关摘要',
    '规则变化或冲突原因',
    '玩法假设',
    '已知取舍',
  ],
]
const counts = []
for (const k of kinds) {
  const base = makeSpec(k),
    options = directory(base).map(x => x.title)
  const counter = { kind: k, singles: options.length, total: 0, accepted: 0, won: 0, played: 0, blocked: 0 }
  for (const names of choices(options)) {
    const label = [labels[k], names.length, names.join(' × ')]
    counter.total++
    let result
    try {
      result = combine(base, [], names)
    } catch (err) {
      if (
        !(err instanceof Error) ||
        err instanceof TypeError ||
        err instanceof RangeError ||
        names.length === 1
      )
        throw err
      counter.blocked++
      rows.push([...label, '阻止组合', '未运行', '', '', '', '', '', err.message, '', ''])
      continue
    }
    counter.accepted++
    const s = result.spec
    verifyChange(base, s, [])
    const edits = diff(base, s)
    assert(edits.length)
    let proof
    const statuses = policies[k].map((name, i) => {
      const inputs = []
      const r = sample(s, 0, i, inputs)
      assert(r.frames > 0)
      const game = replay(s, inputs, inputs.length, 0)
      assert.equal(game.state.status === 'won', r.win)
      assert.equal(game.state.t, r.frames)
      counter.played++
      if (!proof && r.win) proof = { frames: r.frames, hash: stateHash(game.state) }
      return name + ' · ' + (r.win ? '达成' : '未达成')
    })
    assert.equal(statuses.length, 3)
    if (proof) counter.won++
    rows.push([
      ...label,
      '生成成功',
      proof ? '是' : '未找到',
      ...statuses,
      proof?.frames ?? '',
      proof?.hash ?? '',
      edits.join(' / '),
      result.hypothesis,
      result.risk,
    ])
  }
  assert.equal(counter.blocked + counter.accepted, counter.total)
  assert.equal(counter.played, counter.accepted * 3)
  counts.push(counter)
}
const cell = value => {
  const s = String(value)
  return '"' + (/^[\s]*[=+@-]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"'
}
assert(rows.every(x => x.length === rows[0].length))
assert.equal(rows.length, 1375)
mkdirSync('build', { recursive: true })
writeFileSync('build/catalog.csv', '\uFEFF' + rows.map(row => row.map(cell).join(',')).join('\r\n') + '\r\n')
writeFileSync('build/catalog.json', JSON.stringify(counts, null, 2) + '\n')
console.table(counts)
console.log('Verified simulated playthroughs. See build/catalog.csv and build/catalog.json.')
