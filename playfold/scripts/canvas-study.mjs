// Build and verify a second, independently runnable starter. Never read a user's workspace.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { newBook, execute, begin, portableBook } from '../src/canvas/flow.ts'
import { checkBook, importBook } from '../src/canvas/check.ts'
import {
  batchStory,
  gain,
  resultIndex,
  defaultMoment,
  pairFor,
  cueSet,
  evidence,
  proposalName,
} from '../src/canvas/lens.ts'
import { projectReel } from '../src/canvas/reel.ts'
import { verifyRoutes } from '../src/bell/verification.ts'
import { area, choices } from '../src/bell/rules.ts'
import { decide, diffText, nominate, suite, summarize } from '../src/bell/review.ts'
import { attempt, playerNames, replay } from '../src/bell/pilot.ts'
import { hashGame } from '../src/bell/game.ts'
const path = 'src/canvas/evolution.json'
const out = 'build/canvas-study'
const initial = newBook(
  '渡铃 · 月下回响',
  '月夜的鲸海上，澄音能自由选择落点。让回身和拨弦各有用武之地。',
  'auto',
  'depth',
)
initial.id = 'bell-auto'
initial.origin = 'sample'
const logs = []
const project = await execute(begin(initial), async state => {
  if (state.batch) logs.push(state)
})
checkBook(project)
if (process.argv.includes('--seed')) writeFileSync(path, JSON.stringify(project, null, 2) + '\n')
const saved = JSON.parse(readFileSync(path, 'utf8'))
checkBook(saved)
const stripTimes = i => JSON.parse(JSON.stringify(i, (k, v) => (k === 'at' || k === 'start' ? 0 : v)))
assert.deepEqual(stripTimes(project), stripTimes(saved))
assert(saved.versions.every(v => verifyRoutes(v.spec, v.proof)))
const { batch, wins, tests, summary } = batchStory(saved.reviews, saved.reviews[0])
assert.equal(wins.length, 1)
assert.equal(batch.length, 3)
assert.equal(gain(batch[0]), 9.3)
assert.equal(logs.at(-1).tests, tests)
assert.equal(saved.versions[1].spec.voice, 'free')
assert.equal(saved.draft.voice, 'duet')
assert.equal(saved.votes?.length || 0, 0)
assert.equal(saved.sessions.length, 0)
const file = portableBook(saved)
checkBook(importBook(file))
mkdirSync(out, { recursive: true })
writeFileSync(out + '/渡铃-月下回响.playfold.json', JSON.stringify(file, null, 2) + '\n')
const rows = [
  [
    '轮次',
    '方案',
    '候选名',
    '与本轮对照的差异',
    '检验目的',
    '收弦规则',
    '种子起点',
    '初筛脚本',
    '复验脚本',
    '初筛目标分',
    '初筛提名',
    '复验目标分',
    '复验常规通关局数',
    '复验常规总数',
    '只拨弦成功数',
    '只拨弦总数',
    '复验平均换招',
    '复验卡关局数',
    '自动采用',
    '复验结论',
  ],
]
const attempts = [
  [
    '轮次',
    '方案',
    '候选名',
    '阶段',
    '序号',
    '分组',
    '脚本',
    '脚本标识',
    '场景种子',
    '是否通关',
    '到达区域',
    '完成铃组',
    '帧数',
    '损失心火',
    '坠落',
    '落空或超时',
    '错拍或错招',
    '拨弦成功',
    '回身成功',
    '换招',
    '积分',
    '最长未推进帧',
    '未解决事件',
    '终局指纹',
  ],
]
const samples = batch.map(r => {
  const matched = new Map()
  const winner = nominate(r.candidates)
  const decision = decide(r.candidates, r.goal, r.lever, r.cycle, r.seed, r.start)
  assert.equal(r.pick, decision.pick)
  assert.equal(r.reason, decision.reason)
  for (const [i, c] of r.candidates.entries()) {
    const label = proposalName(r, c, i)
    const train = suite(c.spec, r.seed),
      hold = suite(c.spec, r.seed, true)
    const used = new Set(train.map(x => x.seed))
    assert(hold.every(t => !used.has(t.seed)))
    for (const [phase, games] of [
      ['train', train],
      ['hold', hold],
    ]) {
      const cases = games.map(t => [t.seed, t.style, t.hard])
      if (matched.has(phase)) assert.deepEqual(cases, matched.get(phase))
      else matched.set(phase, cases)
      assert.deepEqual(summarize(games, r.goal, c[phase].proof), c[phase])
      assert(verifyRoutes(c.spec, c[phase].proof))
      for (const [n, t] of games.entries()) {
        const record = attempt(c.spec, t.seed, t.style, { hard: t.hard, record: true })
        assert.deepEqual(record.result, t.result)
        assert.equal(hashGame(replay(c.spec, t.seed, record.trace, record.trace.length, t.hard)), record.hash)
        const z = t.result
        attempts.push([
          r.cycle,
          'ABC'[i],
          label,
          phase === 'train' ? '初筛' : '独立复验',
          n + 1,
          t.hard ? '逆潮' : ['one', 'tap', 'noBack', 'noCast'].includes(t.style) ? '删减对照' : '常规',
          playerNames[t.style],
          t.style,
          t.seed,
          Number(z.won),
          area(c.spec, z.stage, z.route).name,
          z.completed,
          z.frames,
          z.hits,
          z.falls,
          z.misses,
          z.wrong,
          z.forward,
          z.back,
          z.duos,
          z.score,
          t.longest,
          t.error?.kind ?? '',
          record.hash,
        ])
      }
    }
    rows.push([
      r.cycle,
      'ABC'[i],
      label,
      diffText(r.candidates[0].spec, c.spec) || '对照',
      c.note,
      choices.voice[c.spec.voice],
      r.seed,
      c.train.trained,
      c.hold.trained,
      c.train.score,
      c === winner ? '是' : '否',
      c.hold.score,
      c.hold.completed,
      c.hold.samples,
      c.hold.noBack,
      c.hold.controlCount,
      c.hold.changes,
      c.hold.stalled,
      r.applied && resultIndex(r) === i ? '是' : '否',
      c.gates.join('，') || (!i ? '本轮对照' : c === winner ? r.reason : '初筛未提名'),
    ])
  }
  const base = r.candidates[0]
  const chosen = r.candidates[resultIndex(r)]
  return {
    cycle: r.cycle,
    tests: r.tests,
    prior: base.spec.voice,
    after: chosen.spec.voice,
    adopted: r.applied,
    holdDelta: gain(r),
    reason: r.reason,
  }
})
assert.equal(attempts.length, tests + 1)
for (const [name, table] of [
  ['月下回响-三轮复验', rows],
  ['月下回响-810局明细', attempts],
]) {
  assert(table.every(line => line.length === table[0].length && line.every(x => x !== undefined)))
  writeFileSync(
    out + '/' + name + '.csv',
    '\uFEFF' +
      table.map(r => r.map(x => '"' + String(x).replaceAll('"', '""') + '"').join(',')).join('\r\n') +
      '\r\n',
  )
}
const regular = JSON.parse(readFileSync('src/canvas/example.json', 'utf8'))
const reference = regular.reviews[0]
const proof = evidence(reference)
const tape = projectReel(reference, true, proof.key)
assert.deepEqual(
  tape.list.map(x => x.save.completed),
  [3, 3, 21],
)
const moments = reference.candidates.map(c => {
  const pair = pairFor(cueSet(c.spec, 'garden'), defaultMoment)
  assert(pair?.exact)
  return { rule: c.spec.voice, frames: pair.steps.map(x => x.frame), finding: pair.finding }
})
const evidenceFile = {
  brief: initial.brief,
  engine: 'bell',
  goal: initial.goal,
  humanSessions: 0,
  humanVotes: 0,
  summary,
  rounds: samples,
  reference: {
    singleMove: tape.note,
    frames: tape.total,
    completed: tape.list.map(x => x.save.completed),
    moments,
  },
}
writeFileSync(out + '/画布实测.json', JSON.stringify(evidenceFile, null, 2) + '\n')
console.log(
  summary,
  samples.map(x => x.reason),
)
