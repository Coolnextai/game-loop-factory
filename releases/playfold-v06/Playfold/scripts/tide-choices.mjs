// Independent, paired forks with one intervened choice. A shared policy resumes after the fork.
import { mkdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import sample from '../src/pipeline/example.json' with { type: 'json' }
import { control, input, take, nextEntry, hash, replay, approaches } from '../src/tide/pilot.ts'
import { J, K, tick, create, tickRate } from '../src/tide/world.ts'
import { decisions, forkAt } from '../src/pipeline/forks.ts'
import { playbooks } from '../src/tide/design.ts'
const dir = 'build/tide-study/'
mkdirSync(dir, { recursive: true })
const designs = new Map(sample.versions.map(v => [v.no, v.d]))
const V5 = designs.get(5),
  V6 = designs.get(6)
assert.equal(V5.crossing, 'fork')
assert.equal(V6.crossing, 'letters')
assert.deepEqual({ ...V5, crossing: 'letters' }, V6)
const people = ['keeper', 'artist', 'saver']
const seeds = Array.from({ length: 64 }, (_, i) => 100003 + 9973 * i)
const oldSeeds = new Set(
  sample.rounds.flatMap(x => [...x.candidates.map(c => c.sample), ...x.check].flatMap(m => m.seeds)),
)
assert.ok(seeds.every(n => !oldSeeds.has(n) && !oldSeeds.has(n + 97)))
const results = []
const won = g => g.screen === 'won'
const play = g => !won(g) && g.screen !== 'lost' && g.t < 5150 && g.local <= 1800
function split(seed, style, entry, screen, hesitate = false) {
  const g = create(V6, seed, entry),
    c = control(style, seed),
    trace = []
  while (play(g)) {
    const key = input(g, c)
    if (g.screen === screen && key & (J | K)) break
    trace.push(key)
    tick(g, key)
  }
  if (g.screen !== screen) return
  const mark = hash(g)
  const prefix = createHash('sha256').update(Buffer.from(trace)).digest('hex')
  function outcome(answer) {
    const w = replay(V6, seed, trace, entry)
    assert.equal(hash(w), mark)
    assert.equal(w.screen, screen)
    assert(!(w.prior & (J | K)))
    tick(w, answer)
    assert.notEqual(w.screen, screen)
    const script = control(style, seed)
    let encounter,
      initialHp,
      initialDust,
      opening,
      idleFrames = 0
    const keys = [...trace, answer]
    while (play(w)) {
      if (w.stage.i === 5 && !encounter) {
        encounter = w.stage.verb
        initialHp = w.health
        initialDust = w.dust
      }
      // Neither branch is allowed to move, protect or attack before the first impact.
      const pause = hesitate && w.stage.i === 5 && !w.duet && w.screen === 'play' && w.wave === 0
      const safe = w.safe,
        assists = w.assists,
        damage = w.damage
      if (pause) idleFrames++
      const mask = pause ? 0 : input(w, script)
      keys.push(mask)
      tick(w, mask)
      if (pause && w.wave === 1) {
        assert.equal(opening, undefined)
        opening =
          w.damage > damage
            ? '损失心火'
            : w.assists > assists
              ? '消耗阿璃援护'
              : w.safe > safe
                ? '护幕挡潮'
                : '未受影响'
      }
    }
    if (screen === 'route') assert.equal(w.port, answer === J)
    if (screen === 'post') assert.equal(w.carryMail, answer === J)
    assert.equal(hash(replay(V6, seed, keys, entry)), hash(w))
    return {
      won: won(w),
      time: w.t,
      damage: w.damage - g.damage,
      health: w.health,
      dust: w.dust,
      encounter,
      initialHp,
      initialDust,
      opening,
      idleFrames,
      contract: w.contract,
      vow: w.vow,
      guard: w.flows.includes('栈道护幕'),
      gold: w.flows.includes('星港加赠'),
      result: w.result || w.reason || '超时',
      hash: hash(w),
    }
  }
  const yes = outcome(J),
    no = outcome(K)
  // Independently replay both exported branches with the implementation used by the UI.
  const point = decisions(take(V6, style, seed, entry)).find(x => x.id === screen)
  assert.ok(point?.canAfford)
  assert.equal(point.frame, g.t)
  const shown = forkAt(point, hesitate)
  for (const [observation, branch] of [
    [yes, shown.a],
    [no, shown.b],
  ]) {
    assert.equal(observation.hash, hash(branch.reel.game))
    assert.equal(observation.time, branch.reel.game.t)
    if (hesitate) assert.equal(observation.opening, branch.wave?.result)
  }
  if (hesitate && yes.opening && no.opening) assert.equal(yes.idleFrames, no.idleFrames)
  results.push({
    seed,
    style,
    screen: hesitate ? 'wait' : screen,
    entry,
    at: g.t,
    hash: mark,
    prefix,
    yes,
    no,
  })
}
const skipped = []
let sameFirst = 0
for (const seed of seeds)
  for (const style of people) {
    const a = take(V5, style, seed),
      b = take(V6, style, seed)
    assert.deepEqual(a.trace, b.trace)
    assert.equal(hash(a.game), hash(b.game))
    sameFirst++
    const add = (n, entry, target) => {
      const count = results.length
      split(n, style, entry, target)
      if (results.length === count) skipped.push({ seed: n, style, target })
    }
    add(seed, {}, 'route')
    const entry = nextEntry(b.game, style)
    if (entry) add(seed + 97, entry, 'post')
    else skipped.push({ seed: seed + 97, style, target: 'post' })
  }
const stressPeople = [...people, 'sprinter', 'trader']
for (const seed of seeds)
  for (const style of stressPeople) {
    const before = results.length
    split(seed, style, {}, 'route', true)
    if (before === results.length) skipped.push({ seed, style, target: 'wait' })
  }
const sum = (xs, fn) => xs.reduce((s, v) => s + Number(fn(v)), 0)
const count = (xs, fn) => xs.filter(fn).length
const summary = items => {
  const matched = items.filter(x => x.yes.won && x.no.won)
  function part(key) {
    const all = items.map(x => x[key])
    return {
      clears: count(all, v => v.won),
      damage: sum(all, v => v.damage),
      contracts: count(all, v => v.contract === 'complete'),
      weaken: count(all, v => v.vow),
      extraGold: count(all, v => v.gold),
      ward: count(all, v => v.guard),
      blocked: count(all, v => v.opening === '护幕挡潮'),
      savedByAlly: count(all, v => v.opening === '消耗阿璃援护'),
      lostHeart: count(all, v => v.opening === '损失心火'),
      other: count(all, v => v.opening === '未受影响'),
      letters: count(all, v => v.result === '双岸来信'),
      dustAtBoss: sum(all, v => v.initialDust || 0),
    }
  }
  return {
    pairs: items.length,
    bothClear: matched.length,
    yes: part('yes'),
    no: part('no'),
    yesFaster: count(matched, x => x.yes.time < x.no.time),
    noFaster: count(matched, x => x.no.time < x.yes.time),
    changedBoss: count(matched, x => x.yes.encounter !== x.no.encounter),
    changedEnding: count(matched, x => x.yes.result !== x.no.result),
    yesMinusNoSeconds: matched.length
      ? Number((sum(matched, x => x.yes.time - x.no.time) / matched.length / tickRate).toFixed(3))
      : null,
  }
}
const report = {
  source: 'paired scripted intervention',
  humanPlayers: 0,
  seeds,
  strategies: people,
  hesitationStrategies: stressPeople,
  branches: results.length * 2,
  choices: { route: ['星落港', '回音栈道'], post: ['接信', '留信'], wait: ['星落港', '回音栈道'] },
  instruction: '每组同输入至选择帧，分别用 J 和 K，之后按原策略响应。wait 在首领首次来潮前和该帧强制零输入。',
  sameFirst,
  skipped,
  route: summary(results.filter(e => e.screen === 'route')),
  post: summary(results.filter(e => e.screen === 'post')),
  wait: summary(results.filter(e => e.screen === 'wait')),
  hesitationBy: stressPeople.map(style => ({
    style,
    wait: summary(results.filter(x => x.screen === 'wait' && x.style === style)),
  })),
  by: people.map(style => ({
    style,
    route: summary(results.filter(x => x.style === style && x.screen === 'route')),
    post: summary(results.filter(x => x.style === style && x.screen === 'post')),
  })),
}
const csv = [
  [
    '对照',
    '场景种子',
    '策略',
    '选择帧前',
    '输入前缀 SHA256',
    '选择前状态',
    '上局渡口',
    '继承加护',
    '选项',
    '通关',
    '总逻辑帧',
    '选择后受击',
    '终幕入场心火',
    '终幕入场星砂',
    '终幕首段玩法',
    '归还名字',
    '完成委托',
    '星港加赠',
    '栈道护幕',
    '首领第一次来潮',
    '停手帧数',
    '结局或原因',
    '结果指纹',
  ],
]
for (const r of results) {
  for (const yes of [true, false]) {
    const v = yes ? r.yes : r.no
    csv.push([
      r.screen === 'wait' ? '渡口·首浪不操作' : r.screen === 'route' ? '渡口' : '来信',
      r.seed,
      approaches[r.style],
      r.at,
      r.prefix,
      r.hash,
      r.entry.shore || '',
      r.entry.gift || '',
      r.screen !== 'post' ? (yes ? '星落港' : '回音栈道') : yes ? '接信' : '留信',
      +v.won,
      v.time,
      v.damage,
      v.initialHp ?? '',
      v.initialDust ?? '',
      v.encounter ? playbooks[v.encounter].name : '',
      +v.vow,
      +(v.contract === 'complete'),
      +v.gold,
      +v.guard,
      v.opening ?? '',
      v.idleFrames || '',
      v.result,
      v.hash,
    ])
  }
}
writeFileSync(
  dir + '归潮-选择对照明细.csv',
  '\ufeff' +
    csv.map(r => r.map(x => '"' + String(x).replaceAll('"', '""') + '"').join(',')).join('\r\n') +
    '\r\n',
)
writeFileSync(dir + '归潮-决策对照.json', JSON.stringify(report, null, 2) + '\n')
console.log('首局成对', sameFirst, '未到达', skipped.length, '两路共', results.length * 2)
console.log(JSON.stringify(report.route))
console.log(JSON.stringify(report.post))
console.log(JSON.stringify(report.wait))
for (const v of report.by)
  console.log(v.style, v.route.pairs, v.route.yesMinusNoSeconds, v.post.pairs, v.post.yesMinusNoSeconds)
