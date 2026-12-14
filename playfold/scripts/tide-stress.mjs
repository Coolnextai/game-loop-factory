// Deterministic, stratified coverage. These are varied cases, not a census of all designs.
import { base, verbs, variant, checkDesign, fingerprint } from '../src/tide/design.ts'
import { actors, drive, nextEntry, approaches } from '../src/tide/pilot.ts'
import { spin, maxTime } from '../src/tide/world.ts'
import { mkdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const out = 'build/tide-study/'
mkdirSync(out, { recursive: true })
const count = Number(process.argv[2] || 4096)
assert(Number.isInteger(count) && count >= 16 && count <= 100000)
const configurations = new Set(),
  styles = actors.filter(k => k !== 'spam')
const total = count * styles.length
const by = {},
  reasons = {},
  failures = [],
  unexpected = []
for (const k of styles) by[k] = { name: approaches[k], success: 0, loss: 0, stalled: 0 }
for (let n = 0; n < count; n++) {
  let key = 4
  const draw = arr => arr[Math.floor(spin(n, key++) * arr.length)]
  const pool = verbs.slice()
  const main = pool.splice(n % 4, 1)[0],
    side = []
  for (let i = 0; i < Math.floor(n / 4) % 4; i++)
    side.push(pool.splice(Math.floor(spin(n, 44 + i) * pool.length), 1)[0])
  const d = {
    ...base,
    main,
    side,
    pact: draw(['clean', 'light', 'off']),
    story: draw(['promise', 'promise', 'letter', 'aid']),
    cycle: draw(['forge', 'return', 'simple']),
    terrain: draw(['isles', 'terrace', 'isles', 'bank']),
    foe: draw(['both', 'ray', 'moth']),
    form: draw(['bond', 'link', 'bond', 'basic']),
    difficulty: draw(['gentle', 'normal', 'sharp']),
  }
  if (side.length && spin(n, 120) > 0.5) d.crossing = 'fork'
  for (const k in variant) d[k] = draw([base[k], variant[k]])
  checkDesign(d)
  const id = fingerprint(d)
  configurations.add(id)
  for (const a of styles) {
    const seed = n + 333
    const { game: g } = drive(d, seed, a)
    if (g.screen === 'won') {
      by[a].success++
      continue
    }
    const invalid = g.screen !== 'lost' || g.t >= maxTime || !g.reason
    const group = g.reason || '未在脚本上限内结束'
    reasons[group] = (reasons[group] || 0) + 1
    by[a][invalid ? 'stalled' : 'loss']++
    const row = [
      n,
      seed,
      id,
      approaches[a],
      g.stage.i,
      g.stage.verb,
      group,
      g.t,
      d.main,
      d.side.join('+'),
      d.terrain,
      d.difficulty,
      d.pact,
      d.crossing,
    ]
    failures.push(row)
    if (invalid || a === 'keeper') unexpected.push(row)
  }
}
const summary = {
  cases: count,
  distinctDesigns: configurations.size,
  total,
  losses: failures.length,
  unexpected: unexpected.length,
  by,
  reasons,
}
const table = [
  [
    '序号',
    '种子',
    '规则指纹',
    '策略',
    '段落序号',
    '当前玩法',
    '未通关原因',
    '帧数',
    '主玩法',
    '辅玩法',
    '地形',
    '节奏',
    '委托',
    '出场方式',
  ],
  ...failures,
]
writeFileSync(out + '归潮-组合压力实测.json', JSON.stringify(summary, null, 2) + '\n')
writeFileSync(out + '归潮-未通关明细.csv', '\ufeff' + table.map(xs => xs.join(',')).join('\r\n') + '\r\n')
console.log(summary)
assert.equal(unexpected.length, 0, '稳健通关路线中断或脚本停滞 ' + JSON.stringify(unexpected.slice(0, 4)))

// For the second pass we deliberately populate the conditions for a cross-run choice.
// Each tested inheritance is earned by a real first playthrough.
const branches = new Set()
const repeats = {
  cases: Math.ceil(count / 4),
  distinct: 0,
  starts: 0,
  again: 0,
  completed: 0,
  offers: 0,
  accepts: 0,
  delivered: 0,
  declinedSuccess: 0,
  errors: 0,
  stalled: 0,
  failures: 0,
}
const losses = [
  [
    '序号',
    '初始种子',
    '规则指纹',
    '策略',
    '周目',
    '结果',
    '段落',
    '玩法',
    '主玩法',
    '辅玩法',
    '地形',
    '难度',
    '委托',
    '动作组合',
    '首局渡口',
    '再战渡口',
  ],
]
for (let i = 0; i < repeats.cases; i++) {
  const n = i + 20811
  let k = 0
  const draw = arr => arr[Math.floor(spin(n, k++) * arr.length)]
  const main = verbs[i % 4]
  const pool = verbs.filter(v => v !== main)
  const side = []
  for (let j = 0; j < 1 + (Math.floor(i / 4) % 3); j++)
    side.push(pool.splice(Math.floor(spin(n, 50 + j) * pool.length), 1)[0])
  const d = {
    ...base,
    main,
    side,
    crossing: 'letters',
    pact: draw(['clean', 'light', 'off']),
    story: draw(['promise', 'aid']),
    cycle: 'return',
    terrain: draw(['bank', 'terrace', 'isles']),
    foe: draw(['both', 'ray', 'moth']),
    form: draw(['bond', 'link', 'bond', 'basic']),
    difficulty: draw(['gentle', 'normal', 'sharp']),
    hero: draw(['courier', 'warden']),
    sky: draw(['dawn', 'dusk', 'lunar']),
    signal: draw(['stage', 'ink', 'plain']),
  }
  for (const k in variant) d[k] = draw([base[k], variant[k]])
  checkDesign(d)
  branches.add(fingerprint(d))
  let mail = false
  for (const a of ['keeper', 'saver', 'artist', 'rookie']) {
    repeats.starts++
    const first = drive(d, n, a).game
    const entry = nextEntry(first, a)
    const last = entry ? drive(d, n + 97, a, entry).game : first
    if (entry) repeats.again++
    if (last.visited.includes('post')) repeats.offers++
    if (last.carryMail) repeats.accepts++
    if (last.screen === 'won' && entry) {
      repeats.completed++
      if (last.carryMail) {
        assert.notEqual(first.port, last.port)
        assert.equal(last.result, '双岸来信')
        mail = true
        repeats.delivered++
      } else if (last.visited.includes('post')) repeats.declinedSuccess++
    } else {
      repeats.failures++
      if (last.screen !== 'lost' || last.t >= maxTime || !last.reason) repeats.stalled++
      losses.push([
        i,
        n,
        fingerprint(d),
        approaches[a],
        entry ? 2 : 1,
        last.reason || '脚本上限',
        last.stage.i,
        last.stage.verb,
        main,
        side.join('+'),
        d.terrain,
        d.difficulty,
        d.pact,
        d.form,
        +first.port,
        entry ? +last.port : '',
      ])
    }
  }
  if (!mail) repeats.errors++
}
repeats.distinct = branches.size
console.log(repeats)
writeFileSync(out + '归潮-跨局压力实测.json', JSON.stringify(repeats, null, 2) + '\n')
writeFileSync(out + '归潮-跨局未通关.csv', '\ufeff' + losses.map(xs => xs.join(',')).join('\r\n') + '\r\n')
assert.equal(repeats.stalled, 0, '再战脚本停滞')
assert.equal(repeats.errors, 0, '两套送信脚本均未完成的设计，请检查明细')
