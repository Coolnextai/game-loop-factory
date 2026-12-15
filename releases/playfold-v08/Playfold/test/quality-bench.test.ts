import test from 'node:test'
import assert from 'node:assert/strict'
import { checkLine, portable, importLine } from '../src/pipeline/check.ts'
import { type Line, decide, pending, produce, pause, resume, setMode } from '../src/pipeline/line.ts'
import {
  type Book,
  type Receipt,
  briefSpec,
  currentBook,
  inspectReceipt,
  saveBook,
  edition,
  productionReport,
  issueProduction,
} from '../src/pipeline/production.ts'
import { recheck } from '../src/pipeline/evolve.ts'
import { fingerprint } from '../src/tide/design.ts'
import { encodeBytes, makeAsset } from '../src/tide/media.ts'
import { toWave } from '../src/tide/wave.ts'
import { bindVoice, voiceLine } from '../src/tide/voice.ts'
import {
  qualityBench,
  prototypeBench,
  domains,
  releaseManifest,
  briefing,
  latestReading,
} from '../src/pipeline/bench/report.ts'
import { benchIntent, evolveFromBench, recordBench } from '../src/pipeline/bench/actions.ts'
import {
  gateRisks,
  knownFailures,
  repeatLosses,
  prototypeRegressions,
  recommend,
  protocol,
} from '../src/pipeline/bench/gate.ts'
import { guard } from '../src/pipeline/bench/policy.ts'
import { audioFiles, inspectWave } from '../src/pipeline/bench/audio.ts'
import {
  type Sight,
  type LocalReading,
  contrast,
  sightKey,
  suggestedSignal,
  validateReading,
  validateSight,
} from '../src/pipeline/bench/sight.ts'
import example from '../src/pipeline/voyage.json' with { type: 'json' }
const p = example as unknown as Line
const latest = p.versions[0]
const source = fingerprint(p.d)
const sample = (testValue = 46): LocalReading => ({
  id: source,
  warm: { frames: 120, frame: 17.2 },
  sight: {
    scene: sightKey(p.d),
    train: [
      [266, 0, 48, 1, 10, 42],
      [290, 0, 48, 2, 16, 45],
    ],
    test: [
      [316, 0, 48, 3, 12, testValue],
      [332, 0, 48, 2, 16, testValue],
    ],
  },
})
const collect = (line = p, local = sample()) => recordBench(line, qualityBench(line, undefined, local))
const runArt = (line = p, local = sample()) => produce(evolveFromBench(line, edition(line), local, 'art'))
// All manual entries below are synthetic boundary cases, never saved in a project or report.
const entry: Receipt = {
  people: 5,
  retry: 3,
  understood: 4,
  read: 'pass',
  style: 'pass',
  sound: 'pass',
  stable: 'pass',
  frame: 20,
  load: 1.5,
  memory: 72,
  hours: 1,
  fees: 2,
  rework: 0,
  pixels: 93,
  shots: 10,
}
const signed: Book = {
  spec: { budget: 101, rate: 80, device: '测试机' },
  original: { ...entry },
  repeat: { ...entry },
  setup: 12,
}

test('two stages share a protocol, never infer willingness or production readiness from scripts', () => {
  const proto = prototypeBench(p),
    report = qualityBench(p)
  assert.equal(proto.protocol, protocol)
  assert.deepEqual(
    proto.rows.map(x => x.code),
    ['A', 'B', 'C'],
  )
  assert.equal(proto.route, true)
  assert.equal(proto.observed, 0)
  assert.equal(report.stage, 'slice')
  assert.equal(report.productionReady, false)
  assert.equal(report.blind.returned, 0)
  assert.equal(report.local, undefined)
  assert.equal(report.calibration, undefined)
  assert.deepEqual(
    domains.map(k => report.findings[k].state),
    Array(6).fill('pending'),
  )
  assert.equal(report.pair.after.played, 42)
  assert(report.pair.better.length && !report.pair.worse.length)
  assert.equal(report.base?.consistent, 18)
  assert.equal(report.repeat?.consistent, 18)
  assert.equal(report.base?.audio.events, report.base?.audio.routed)
  assert(report.base!.audio.events > 0)
  assert(!JSON.stringify(report).includes(p.media![0].data))
  assert.match(briefing(report), /暂缓正式生产/)
  assert.deepEqual(releaseManifest(p).bench, report)
  assert.deepEqual(qualityBench(p, undefined, undefined, true), report)
  const from = p.versions[1]
  assert.equal(qualityBench(p, from).baseline.version, from.no)
  assert.throws(() => qualityBench(p, { ...from, d: p.d }), /合成/)
  assert.throws(() => qualityBench({ ...p, d: { ...p.d, signal: 'stage' } }), /合成/)
})

test('prototype cannot sacrifice a solved segment, and unlike seed sets cannot compete', () => {
  const baseline = { segments: [1, 1, 0], proven: [true, true, true] }
  assert.deepEqual(prototypeRegressions(baseline, { ...baseline, segments: [1, 2, 1] }), [])
  assert.equal(prototypeRegressions(baseline, { proven: [true, false, true], segments: [0, 1, 1] }).length, 2)
  assert(
    guard(latest.results, { ...latest.results, seeds: latest.results.seeds.slice(1) }).some(t =>
      t.includes('同组'),
    ),
  )
})
test('a lost clear is reported by scene and strategy, then replayed across seed rotations', async () => {
  const failed = p.rounds.find(r => r.no === 2)!
  assert.equal(failed.gate, 'blocked')
  assert.equal(failed.from, failed.accepted)
  assert.equal(failed.bench!.lost.length, 1)
  const prior = knownFailures(p.rounds)
  assert.deepEqual(prior, failed.bench!.lost)
  assert.deepEqual(repeatLosses(failed.candidates[0].d, failed.candidates[failed.best].d, prior), prior)
  assert.deepEqual(p.rounds[0].bench!.prior, prior)
  assert.deepEqual(knownFailures([...p.rounds, ...p.rounds]), prior)
  assert.equal(await recheck(failed, undefined, p.media), failed.tests)
  const tamper = structuredClone(p)
  tamper.rounds[0].bench!.prior = []
  assert.throws(() => checkLine(tamper), /历史回归/)
  const copy = structuredClone(failed)
  copy.bench!.candidate!.routed--
  await assert.rejects(recheck(copy, undefined, p.media), /Bench/)
})

test('replay mismatch, new audio faults and loss of a viable replica independently veto adoption', () => {
  const a = p.rounds[0].bench!.baseline
  assert.deepEqual(gateRisks(a, a), [])
  const errors = gateRisks(a, { ...a, replay: 17, audio: ['配音不匹配'], routed: 0, replica: undefined })
  for (const x of ['回放', '配音', '反馈', '复做']) assert(errors.some(t => t.includes(x)))
})
test('audio inspection binds actual clips to cue files, onset and the current voice line', () => {
  const blank = toWave(new Float32Array(4000), 16000)
  assert.equal(inspectWave(blank, 'sfx').peak, 0)
  const silent = makeAsset('sfx', '测试', encodeBytes(blank))
  const d = { ...p.d, materials: { ...p.d.materials, sfx: silent.id } }
  assert.match(audioFiles(d).problems[0], /缺失/)
  assert.match(audioFiles(d, [silent]).problems[0], /静音/)
  const samples = new DataView(blank.buffer)
  for (let i = 3200; i < 4000; i++) samples.setInt16(44 + i * 2, 32767, true)
  const loud = makeAsset('sfx', '测试', encodeBytes(blank))
  const check = audioFiles({ ...p.d, materials: { sfx: loud.id } }, [loud])
  assert.equal(check.tracks[0].onsetMs, 200)
  assert.equal(check.warnings.length, 2)
  const voice = makeAsset('voice', '测试', encodeBytes(bindVoice(blank, voiceLine(p.d)!)))
  const voiced = { ...p.d, materials: { voice: voice.id } }
  assert.equal(audioFiles(voiced, [voice]).problems.length, 0)
  assert.match(
    audioFiles({ ...voiced, episode: { ...p.d.episode!, ask: '另一句台词' } }, [voice]).problems[0],
    /台词/,
  )
})

test('matched view receipts are scoped to the actual assets and replay, with bounds on every cross-section', () => {
  const a = sample(),
    s = a.sight!
  validateReading(a)
  validateSight(s, p.d)
  assert.equal(contrast(s, p.d)?.percent, 3)
  assert.equal(suggestedSignal(p.d, s)?.signal, 'stage')
  assert.equal(contrast(s, { ...p.d, materials: undefined }), undefined)
  assert.throws(() => validateReading({ ...a, warm: { frames: 100, frame: 21 } }))
  const duplicate: Sight = { ...s, train: [s.train[0], s.train[0]] }
  assert.throws(() => validateSight(duplicate))
  assert.throws(() => validateSight({ ...s, train: [s.train[0], [293, 0, 48, 52, 0, 0]] }))
  assert.throws(() => validateSight({ ...s, test: [] }))
  assert.throws(() => qualityBench(p, undefined, { ...a, id: 'xxx' }))
  assert.throws(() => evolveFromBench(p, 'wrong', a))
  assert.notEqual(recommend(p.d, latest.results).axis, 'art')
  assert.equal(recommend(p.d, latest.results, s).axis, 'art')
})
test('RSI ranks only on its first view and keeps the original if independent contrast does not improve', async () => {
  const live = sample(1)
  assert.equal(suggestedSignal(p.d, live.sight)!.signal, 'stage')
  const result = await runArt(p, live)
  const r = result.rounds[0]
  assert.equal(r.gate, 'blocked')
  assert.equal(r.candidates[r.best].d.signal, 'stage')
  assert.equal(fingerprint(result.d), source)
  assert(r.bench!.veto.some(t => t.includes('预警')))
  assert.equal(await recheck(r, undefined, result.media), r.tests)
  checkLine(result, true)
})
test('custom visual RSI requires paired evidence, retains exactly that measurement but drops timings and signatures', async () => {
  const signedLine = saveBook(p, signed)
  const line = collect(signedLine)
  assert.equal(currentBook(line).original!.frame, 20)
  assert.equal(currentBook(line).local?.warm?.frame, 17.2)
  const result = await runArt(line)
  const r = result.rounds[0]
  assert.equal(r.gate, 'ready')
  assert.equal(r.accepted, r.from + 1)
  assert.deepEqual(result.d, { ...line.d, signal: 'stage' })
  assert.equal(latestReading(result)!.warm, undefined)
  assert.equal(currentBook(result).original, undefined)
  assert.equal(contrast(latestReading(result)?.sight, result.d, true)?.percent, 96)
  assert.throws(() => recordBench(result, qualityBench(line)), /复测/)
  assert.equal(await recheck(r, undefined, result.media), r.tests)
  assert(!productionReport(result).ready)
  checkLine(result, true)
  const port = importLine(portable(result))
  assert.deepEqual(qualityBench(port).local, latestReading(result))
  const unmeasured = await runArt(p, { id: source, warm: sample().warm })
  assert.equal(unmeasured.d.signal, p.d.signal)
})
test('professional mode waits for a decision and rechecks gate data before adoption', async () => {
  const draft = setMode(p, 'pro')
  const job = evolveFromBench(draft, edition(draft), sample(), 'art')
  assert.deepEqual(resume(pause(job)).job?.sight, sample().sight)
  const result = await produce(job)
  assert(pending(result))
  assert.equal(fingerprint(result.d), source)
  assert.equal(decide(result, true).d.signal, 'stage')
  const record = structuredClone(result)
  record.rounds[0].bench!.candidate!.events++
  assert.throws(() => decide(record, true))
  const blocked = structuredClone(result)
  blocked.rounds[0].bench!.veto.push('fixture')
  assert.throws(() => decide(blocked, true))
  assert.throws(() => checkLine(blocked))
})
test('new visual measurements never stand in for the target device or for budget, even under auto mode', () => {
  const line = collect()
  const book = currentBook(line)
  assert.equal(book.original?.pixels, 3)
  assert.equal(book.original?.frame, undefined)
  assert.equal(book.original?.load, undefined)
  assert.equal(book.setup, undefined)
  assert.equal(productionReport(line).engine, undefined)
  assert.equal(productionReport(line).ready, false)
  const changed = saveBook(line, { ...book, spec: { device: '变更后的设备' } })
  assert.equal(currentBook(changed).local?.warm, undefined)
  assert(currentBook(changed).local?.sight)
  assert.equal(briefSpec('设置预警轮廓达标率至少 80%')?.cue, 80)
  const strict = saveBook(p, { ...signed, spec: { ...signed.spec, cue: 85 } })
  assert.equal(qualityBench(strict).productionReady, true)
  const observed = qualityBench(strict, undefined, sample())
  assert.equal(observed.findings.visual.state, 'fail')
  assert.equal(observed.productionReady, false)
  const stored = recordBench(strict, observed)
  assert.equal(productionReport(stored).ready, false)
  assert.throws(() => issueProduction(stored))
})
test('real production requires both units and all six dimensions. Legacy combined reviews still work', () => {
  const accepted = saveBook(p, signed)
  const report = qualityBench(accepted)
  assert(report.productionReady)
  assert(domains.every(k => report.findings[k].state === 'pass'))
  assert(qualityBench(issueProduction(accepted)).stageDecision.includes('已进入'))
  assert(inspectReceipt({ original: { read: 'pass', quality: 'pass' } }, 'original').visual)
  const cases = [
    ['fun', { retry: 2, understood: undefined }],
    ['gameplay', { understood: 3, retry: undefined }],
    ['audio', { sound: 'fail' }],
    ['visual', { style: 'fail' }],
    ['engineering', { frame: 40 }],
    ['production', { fees: 99 }],
  ] as const
  for (const [axis, changes] of cases) {
    const bad = saveBook(p, { ...signed, repeat: { ...entry, ...changes } })
    const diagnostics = qualityBench(bad)
    assert.equal(diagnostics.findings[axis].state, 'fail')
    assert(!diagnostics.productionReady)
    assert.throws(() => issueProduction(bad))
  }
  const partial = saveBook(p, { ...signed, repeat: { ...entry, people: 4 } })
  assert.equal(qualityBench(partial).findings.fun.state, 'pending')
})
test('read-only questions and negations cannot start a Bench job via the producer', () => {
  for (const text of [
    '查看质量 Bench',
    '可以运行 Bench 吗？',
    '只看 Game Quality Bench',
    '不用 Bench 优化',
    '质量报告怎么样',
  ])
    assert.equal(benchIntent(text), 'read')
  assert.equal(benchIntent('运行 Bench'), 'measure')
  assert.equal(benchIntent('按 Game Quality Bench 进化一轮'), 'evolve')
  assert.equal(benchIntent('生成一个新角色'), undefined)
})

test('the lower visual result controls strict acceptance and failing observed behavior guides the next experiment', async () => {
  const weak = sample(1)
  weak.sight!.train = [
    [266, 0, 48, 45, 10, 46],
    [290, 0, 48, 45, 16, 45],
  ]
  const strict = saveBook(p, { ...signed, spec: { ...signed.spec, cue: 85 } })
  const pending = qualityBench(strict, undefined, weak)
  assert.equal(pending.findings.visual.state, 'fail')
  const saved = recordBench(strict, pending)
  assert.equal(saved.book?.original?.pixels, 5)
  assert(!productionReport(saved).ready)
  for (const [key, axis] of [
    ['retry', 'loop'],
    ['understood', 'level'],
  ] as const) {
    const failed = saveBook(p, { ...signed, original: { ...entry, [key]: 0 } })
    const report = qualityBench(failed)
    assert.equal(report.next.source, 'receipt')
    assert.equal(report.next.axis, axis)
    const result = await produce(evolveFromBench(failed, edition(failed)))
    assert.equal(result.rounds[0].focus, axis)
  }
})
