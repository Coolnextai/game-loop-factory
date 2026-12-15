// All rows below are produced by controllers driving the same tick function as the shipped game.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { checkBook, importBook } from '../src/canvas/check.ts'
import { newBook, begin, execute, portableBook, roleNote } from '../src/canvas/flow.ts'
import { follow } from '../src/canvas/after.ts'
import { explore, split } from '../src/canvas/decisions.ts'
import { suite, summarize, decide, personalResults, proposals } from '../src/bell/review.ts'
import { area, choices, defaults, signature } from '../src/bell/rules.ts'
import { attempt, witness, playerNames, cue, replay } from '../src/bell/pilot.ts'
import { saveTake } from '../src/bell/session.ts'
import { verifyRoutes, repairDraft, issue } from '../src/bell/verification.ts'
import { hashGame, DASH, CAST, RIGHT } from '../src/bell/game.ts'
import { friction } from '../src/bell/incident.ts'
const b = JSON.parse(readFileSync('src/canvas/example.json', 'utf8'))
checkBook(b)
assert(!b.sessions.length && !b.votes?.length)
const base = b.draft
assert.equal(signature(defaults), signature(base))
const r = b.reviews[0]
const rows = [],
  seeds = new Map()
for (const [lane, c] of r.candidates.entries()) {
  const train = suite(c.spec, r.seed),
    hold = suite(c.spec, r.seed, true)
  const used = new Set(train.map(t => t.seed))
  assert(hold.every(t => !used.has(t.seed)))
  for (const [stage, trials] of [
    ['train', train],
    ['hold', hold],
  ]) {
    const keys = JSON.stringify(trials.map(t => [t.seed, t.style, t.hard]))
    if (seeds.has(stage)) assert.equal(keys, seeds.get(stage))
    else seeds.set(stage, keys)
    assert.deepEqual(summarize(trials, r.goal, c[stage].proof), c[stage])
    assert(verifyRoutes(c.spec, c[stage].proof))
    for (const [n, t] of trials.entries()) {
      const game = attempt(c.spec, t.seed, t.style, { record: true, hard: t.hard })
      const g = replay(c.spec, t.seed, game.trace, game.trace.length, t.hard)
      assert.equal(hashGame(g), game.hash)
      assert.deepEqual(game.result, t.result)
      const z = t.result
      rows.push([
        'ABC'[lane],
        choices.voice[c.spec.voice],
        stage === 'train' ? '初筛' : '独立复验',
        n + 1,
        t.hard ? '逆潮' : ['one', 'tap', 'noCast', 'noBack'].includes(t.style) ? '删减对照' : '常规',
        playerNames[t.style],
        t.style,
        t.seed,
        z.route === 'garden' ? '上行' : '下行',
        z.gift ?? '',
        Number(z.won),
        area(c.spec, z.stage, z.route).name,
        t.step,
        z.completed,
        z.frames,
        z.hits,
        z.falls,
        z.misses,
        z.wrong,
        z.forward,
        z.back,
        z.duos,
        z.borrowed,
        z.stills,
        z.birds,
        z.score,
        t.longest,
        t.error?.kind ?? '',
        game.hash,
      ])
    }
  }
}
assert.deepEqual(decide(r.candidates, r.goal, r.lever, r.cycle, r.seed, r.start), r)
assert.equal(rows.length, r.tests)
assert.equal(rows.length, 270)
const csv =
  [
    [
      '方案',
      '收弦规则',
      '阶段',
      '阶段内局序',
      '组别',
      '脚本类型',
      '控制器',
      '种子',
      '路线变量',
      '能力变量',
      '通关',
      '结束区域',
      '当前区域点亮组数',
      '全程完成组数',
      '模拟帧数',
      '受击',
      '坠落',
      '落空',
      '错拍或错招',
      '拨弦成功',
      '回身成功',
      '交替次数',
      '借潮',
      '静潮',
      '纸鸟',
      '游戏分数',
      '最长停滞帧',
      '未解决事件',
      '终态校验值',
    ],
    ...rows,
  ]
    .map(line => line.map(x => '"' + String(x).replaceAll('"', '""') + '"').join(','))
    .join('\r\n') + '\r\n'
writeFileSync('docs/4.0-渡铃脚本局明细.csv', '\ufeff' + csv)
const branch = explore(base, 7)
const why = split(branch, branch.best)
const summary = {
  scope:
    '首轮、同种子、真实引擎脚本回放。包含复验、逆潮与删减对照，所有统计均为脚本。路线未选择前默认值为上行。没有计入真人数据。',
  humanSessions: 0,
  humanVotes: 0,
  review: r,
  choice: {
    seed: 7,
    before: why.chosen.at,
    alternatives: branch.list.length,
    example: why.chosen,
    outcomes: why.lanes.map(({ word, charge, next, fire, hits, score }) => ({
      word,
      charge,
      next,
      fire,
      hits,
      score,
    })),
  },
  followThrough: branch.list.map((m, i) => {
    const caseStudy = split(branch, i)
    const a = follow(caseStudy)
    return {
      place: m.place,
      line: m.line + 1,
      before: m.at,
      objective: a.target,
      separation: a.peak === undefined ? undefined : { frame: a.peak, px: a.distance },
      summary: a.note,
      results: a.lanes.map(l => {
        assert.equal(hashGame(replay(base, 7, l.reel.inputs)), hashGame(l.game))
        return {
          action: l.letter,
          elapsed: l.elapsed,
          arrived: l.arrived,
          damage: l.hits,
          score: l.score,
          charge: l.charge,
          endHash: hashGame(l.game),
        }
      }),
    }
  }),
  routes: [],
  cues: [],
}
for (const route of ['garden', 'canal']) {
  for (const all of [false, true]) {
    const t = witness(base, route, all)
    assert(t && t.result.won && !t.result.retries && (!all || t.result.birds === 6))
    summary.routes.push({ route, all, seed: t.seed, hash: t.hash, result: t.result })
  }
  for (let stage = 0; stage < 6; stage++) {
    if (route === 'canal' && stage !== 2) continue
    const zone = area(base, stage, route)
    for (let n = 0; n < zone.phrases.length; n++) {
      const setup = cue(base, route, stage, n)
      const g = replay(base, setup.seed, setup.trace)
      assert(g.stage === stage && g.step === n && g.phase === 'play')
      summary.cues.push({ zone: zone.name, line: n + 1, seed: setup.seed, frame: g.t })
    }
  }
}
assert.equal(summary.cues.length, 24)
const bad = { ...base, notes: [{ stage: 2, line: 0, dx: 0, dy: 78, route: 'canal' }] }
const fixed = repairDraft(bad, [])
assert(verifyRoutes(fixed.spec, fixed.proof))
assert(!repairDraft(bad, Object.keys(defaults)).proof)
summary.repair = {
  before: bad.notes,
  diagnosis: issue(bad),
  after: fixed.spec.notes,
  attempts: fixed.checked,
  proof: fixed.proof,
  locked: '保留规则并停止',
}
const keys = [
  ...Array(120).fill(0),
  DASH,
  ...Array(15).fill(0),
  CAST,
  ...Array(19).fill(0),
  DASH,
  ...Array(31).fill(RIGHT),
  CAST,
]
const fake = saveTake(replay(base, 7, keys), keys, false, 'stuck')
const suggestion = proposals(base, 'depth', 'adaptive', [], 2, r.candidates[0].hold, 'stuck', fake)[1]
assert.equal(personalResults(suggestion.spec, base, [fake]).improved, 1)
summary.regressionFixture = {
  source: '用于验证局部修正的固定脚本，排除在玩家数据与 270 局统计之外。',
  failure: friction(fake),
  notes: suggestion.spec.notes,
  completedBefore: fake.result.completed,
  completedAfter: replay(suggestion.spec, 7, keys).completed,
}
const scenario = await execute(
  begin(newBook('自动试制', '白发女主穿过晴空群岛，增加落点选择，自由收弦。', 'auto')),
)
checkBook(scenario)
summary.unattended = {
  brief: scenario.brief,
  rounds: scenario.reviews
    .slice()
    .reverse()
    .map(({ start, ...rest }) => rest),
  versions: scenario.versions.map(({ at, ...rest }) => rest),
}
assert.equal(scenario.head, 2)
assert.equal(
  scenario.reviews.reduce((total, x) => total + x.tests, 0),
  810,
)
writeFileSync('docs/4.0-双路线与复验.json', JSON.stringify(summary, null, 2) + '\n')
writeFileSync('docs/4.0-渡铃设计稿.md', roleNote(b) + '\n')
mkdirSync('build/bell-study', { recursive: true })
const portable = portableBook(b)
assert.deepEqual(importBook(portable).draft, b.draft)
writeFileSync('build/bell-study/渡铃.playfold.json', JSON.stringify(portable, null, 2) + '\n')
console.log(
  'Verified',
  rows.length,
  'controller replays,',
  summary.cues.length,
  'playable cues, both routes and both completion targets.',
)
console.log(
  'Auto:',
  summary.unattended.rounds.map(t => t.reason),
)
console.log('Counterfactual:', summary.choice.example.note)
