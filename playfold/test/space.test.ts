import test from 'node:test'
import assert from 'node:assert/strict'
import {
  makeSpec,
  kinds,
  toggle,
  verify,
  has,
  pinLayout,
  diff,
  key,
  allowed,
  type Spec,
} from '../src/core/spec.ts'
import { stateHash, start, tick, replay, ACTION, EXTRA, BRAKE } from '../src/core/play.ts'
import { demonstrations } from '../src/core/choice.ts'
import {
  tune,
  region,
  SCAN,
  SERVICE,
  STRETCH,
  flarePeriod,
  FORWARD,
  riding,
  railFrames,
  railPad,
  railWindow,
  railReward,
  railFare,
  coil,
} from '../src/core/orbit.ts'
import { logic, parseRule, checkRules, emit, type Rule } from '../src/core/logic.ts'
import { createProject, active, adopt, newSpace } from '../src/core/project.ts'
import { checkProject, portable, importProject } from '../src/core/validate.ts'
import { compileCampaign, initialPlan } from '../src/core/campaign.ts'
import { upgrades, validateCampaign, debrief } from '../src/runtime/campaign.ts'
import { proposal, localAnswer, inferKind } from '../src/core/producer.ts'
import { directory, combine, measurePitches, lenses, localPitches } from '../src/core/designer.ts'
import { translate, payload } from '../server/astra.ts'
import { robotTrace, indexTrace } from '../src/core/replay.ts'
import { sample } from '../src/core/evaluate.ts'
import { configureAuto, runAuto, applyAuto, signal, ticket } from '../src/core/autopilot.ts'

const s = makeSpec('space')
const script = (spec: Spec, style: number, seed = 0) => {
  const inputs: number[] = []
  const summary = sample(spec, seed, style, inputs)
  const g = replay(spec, inputs, inputs.length, seed)
  assert.equal(g.state.status, summary.win ? 'won' : 'lost')
  assert.equal(g.state.t, summary.frames)
  return g
}
test('space starts as a distinct third-person adventure with 15 editable mechanics', () => {
  assert.equal(allowed.space.length, 15)
  assert.equal(inferKind('做一款 3D 第三人称动作冒险，冰海空间站'), 'space')
  assert.equal(inferKind('做一个带二段跳的太空游戏'), 'space')
  const g = start(s)
  tick(g, FORWARD | SCAN)
  assert(g.state.y > 0)
  assert.equal(g.state.orbit!.scan, 1)
  assert.equal(g.state.orbit!.air, 60 * s.goal - 1)
  const v = toggle(toggle(s, 'charge'), 'siphon')
  const w = toggle(v, 'impulse', false)
  assert(!has(w, 'charge') && !has(w, 'siphon'))
  assert(has(toggle(w, 'siphon'), 'impulse'))
  assert.throws(() => verify({ ...s, effects: ['charge'] }))
})
test('replay verification tolerates WebKit walk phase ulps but keeps game state exact', () => {
  const g = start(s),
    o = g.state.orbit!
  o.steps = 146.13728295780382
  const expected = stateHash(g.state)
  o.steps = 146.13728295780385
  o.yaw += Number.EPSILON * 2
  assert.equal(stateHash(g.state), expected)
  assert.equal(o.steps, 146.13728295780385)
  assert.notEqual(stateHash({ ...g.state, y: g.state.y + 1e-10 }), expected)
  assert.notEqual(stateHash({ ...g.state, orbit: { ...o, air: o.air - 1 } }), expected)
  assert.notEqual(stateHash({ ...g.state, orbit: { ...o, steps: o.steps + 1e-6 } }), expected)
})
test('specific layout pins preserve their values across scenario and efficiency changes', () => {
  const fixed = pinLayout(s, 2, { side: 1, span: 41, supply: 12 })
  verify(fixed)
  for (const seed of [0, 31, 672, 823]) {
    for (const yieldPct of [60, 100, 140]) {
      const f = region({ ...fixed, yieldPct }, seed).areas[1]
      assert(f.side > f.main)
      assert.equal(f.gap, 4.1)
      assert.equal(f.supply, 12)
    }
  }
  assert.throws(() => verify(pinLayout(s, 1, { span: 45 })))
  assert.throws(() => verify(pinLayout(s, 8, { supply: 0 })))
  const edit = localAnswer(proposal('第 2 区断口 3.8 米，补氧 9 秒', 'space'))
  assert.equal(edit.idea?.spec.layout?.[2].span, 38)
  assert.equal(edit.idea?.spec.layout?.[2].supply, 9)
  assert.equal(edit.idea?.spec.goal, s.goal)
})
test('jet input is edge-triggered and limited to two ignitions, dash spends and cooldown blocks repetition', () => {
  const g = start(toggle(toggle(s, 'jets'), 'siphon'))
  tick(g, ACTION | FORWARD)
  assert.equal(g.state.jumps, 1)
  for (let i = 0; i < 10; i++) tick(g, ACTION)
  assert.equal(g.state.jumps, 1)
  tick(g, 0)
  tick(g, ACTION)
  assert.equal(g.state.jumps, 2)
  tick(g, 0)
  tick(g, ACTION)
  assert.equal(g.state.jumps, 2)
  const o = g.state.orbit!,
    air = o.air
  tick(g, EXTRA)
  assert.equal(o.air, air - 121)
  tick(g, 0)
  tick(g, EXTRA)
  assert.equal(o.air, air - 123)
  assert(o.cool > 0)
})
test('a fall damages armor once and returns to the last activated station', () => {
  const g = start(s)
  const z = g.state
  z.stage = 1
  z.y = STRETCH + 8
  z.x = -14
  z.orbit!.h = -3.17
  tick(g, 0)
  assert.equal(z.hearts, s.lives - 1)
  assert.equal(z.orbit!.fallCount, 1)
  assert.equal(z.y, STRETCH)
  z.hearts = 1
  z.y = STRETCH + STRETCH - 1
  z.x = g.region!.areas[1].end
  const old = z.orbit!.air
  tick(g, SERVICE)
  assert.equal(z.stage, 2)
  assert.equal(z.hearts, 2)
  assert.equal(z.orbit!.air, old - 481)
})
test('flare countdown, cache extension and protection resolve in simulation time', () => {
  const spec = toggle(s, 'flare')
  const g = start(spec)
  const z = g.state,
    o = z.orbit!,
    f = g.region!.areas[0]
  z.x = f.side
  z.y = f.start + 17
  const until = flarePeriod(spec)
  tick(g, 0)
  assert.equal(z.score, 1)
  assert.equal(o.solarAt, until + 240)
  tick(g, 0)
  assert.equal(o.solarAt, until + 240)
  o.solarAt = z.t + 1
  tick(g, 0)
  assert.equal(z.hearts, s.lives - 1)
  assert.equal(o.flareHits, 1)
  assert.equal(o.sectorFlares, 1)
  o.solarAt = z.t + 1
  o.guard = true
  tick(g, 0)
  assert.equal(o.guard, false)
  assert.equal(z.hearts, s.lives - 1)
})
test('calibration misses cost oxygen only once per press, scanning widens the dial and a log bypasses it', () => {
  const spec = toggle(s, 'sync')
  const g = start(spec),
    z = g.state,
    o = z.orbit!,
    f = g.region!.areas[0]
  z.x = f.end
  z.y = STRETCH
  while (tune(g, z.t + 1).ok) tick(g, 0)
  const air = o.air
  tick(g, BRAKE)
  tick(g, BRAKE)
  assert.equal(o.air, air - 122)
  assert.equal(z.stage, 0)
  assert.equal(o.syncMiss, 1)
  const radius = tune(g).radius
  tick(g, SCAN)
  assert(tune(g).radius > radius)
  while (!tune(g, z.t + 1).ok) tick(g, 0)
  tick(g, BRAKE)
  assert.equal(z.stage, 1)
  assert.equal(o.syncHits, 1)
  z.x = g.region!.areas[1].end
  z.y = STRETCH * 2
  z.picked.push(1)
  assert.equal(tune(g).needs, false)
  tick(g, BRAKE)
  assert.equal(z.stage, 2)
  assert.equal(o.syncHits, 1)
})
test('linked rewards can save and redeem points across different actions without charging for a capped reward', () => {
  const text = '每次完美闪避获得 1 奖励点，接通中继站时消耗 1 奖励点补充六秒氧气'
  const edit = localAnswer(proposal(text, 'space'))
  const rules = edit.idea!.spec.rules
  assert.equal(rules.length, 2)
  assert.equal(rules[0].on, 'evade')
  assert.equal(rules[1].when, 'spend1')
  const g = start(edit.idea!.spec)
  const z = g.state,
    o = z.orbit!
  emit(g, 'relay')
  assert.equal(o.air, s.goal * 60)
  for (let i = 0; i < 7; i++) emit(g, 'evade')
  assert.equal(z.tokens, 5)
  emit(g, 'relay')
  assert.equal(z.tokens, 4)
  assert.equal(o.air, (s.goal + 6) * 60)
  o.air = 150 * 60
  emit(g, 'relay')
  assert.equal(z.tokens, 4)
  assert.deepEqual(z.fired, [5, 1])
  for (const k of kinds) {
    assert(logic[k].give.includes('bank'))
    assert(logic[k].when.includes('spend2'))
  }
  assert.throws(() => checkRules('space', [{ on: 'relay', when: 'spend1', give: 'bank', every: 1 }]))
  const many: Rule[] = Array.from({ length: 8 }, (_, i) => ({
    on: 'relay',
    when: 'always',
    give: 'air',
    every: i + 1,
  }))
  assert.doesNotThrow(() => checkRules('space', many))
  assert.throws(() => checkRules('space', [...many, { ...many[0], every: 9 }]))
  assert.equal(parseRule('每次完美闪避刷新推进冷却', 'space')!.on, 'evade')
  assert.equal(parseRule('每次校准成功恢复一格装甲', 'space')!.on, 'tune')
})

test('all 45 named design patterns compile, combine safely and can be exercised by the original simulator', () => {
  let total = 0,
    paired = 0
  for (const k of kinds) {
    const home = makeSpec(k)
    const own = directory(home)
    total += own.length
    const ideas = own.map(({ title }) => combine(home, [], [title]))
    for (const [i, x] of ideas.entries()) {
      verify(x.spec)
      assert(diff(home, x.spec).length > 0)
      assert(sample(x.spec, 0, 1).frames > 0)
      for (const other of own.slice(i + 1)) {
        try {
          const item = combine(home, [], [x.title, other.title])
          verify(item.spec)
          paired++
        } catch (e) {
          assert.match((e as Error).message, /冲突|联动|需要/)
        }
      }
    }
    const measured = measurePitches(home, ideas.slice(0, 2), 'depth')
    assert(measured.every(x => x.lab?.total === 18))
    for (const lens of lenses) assert(localPitches(proposal('', k), lens, 0).pitches.length === 3)
  }
  assert.equal(total, 45)
  assert(paired > 200)
  assert.throws(() => combine(s, ['effects'], ['临界逃生']))
  assert.throws(() => combine(s, ['rules'], ['黑匣子护盾']))
  assert.doesNotThrow(() => combine(s, ['effects'], ['黑匣子护盾']))
  assert.throws(() => combine(s, [], ['临界逃生', '风眼']), /冲突/)
  assert.throws(() => combine(s, [], ['临界逃生', '临界逃生']))
  assert.equal(combine(s, [], ['闪避储能', '失联电台']).spec.rules.length, 3)
})
test('the designer model contract exposes space fields and enforces locks on returned changes', () => {
  const task = { ...proposal('第二段断口 3.4 米、补氧 9 秒', 'space'), role: 'designer' as const }
  const request = payload(task, 1800)
  assert.match(request.instructions, /AI 游戏设计师/)
  const changes = ['span', 'supply'].map((op, i) => ({
    op,
    island: 2,
    value: i ? 9 : 34,
    offsetX: null,
    offsetY: null,
    effectList: [],
  }))
  const reply = {
    title: '侧路接力',
    reply: '改动第二段。',
    hypothesis: '补给让绕行有价值。',
    risk: '直穿路线可能失去吸引力。',
    edits: changes,
    rules: null,
    unmet: [],
  }
  assert.deepEqual(translate(task, reply).idea!.spec.layout?.[2], { span: 34, supply: 9 })
  assert.throws(() => translate({ ...task, locks: ['seed'] }, reply))
  assert.throws(() => translate(task, { ...reply, edits: [{ ...changes[0], value: 45 }] }))
  assert.throws(() => translate(task, { ...reply, edits: [{ ...changes[0], island: 4 }] }))
  assert.throws(() => translate(task, { ...reply, edits: [{ ...changes[0], op: 'unexpected' }] }))
})
test('a full campaign has direct and log endings and all offered next-stage loadouts can complete it', () => {
  const p = createProject('space')
  const c = compileCampaign(p)
  const flags = JSON.stringify(p)
  assert.equal(c.episodes.length, 3)
  const rows = [0, 1].map(mode =>
    c.episodes.map(({ spec }) => {
      const g = script(spec, mode)
      assert.equal(g.state.status, 'won')
      assert(indexTrace(spec, robotTrace(spec, 0, mode)).hash)
      if (has(spec, 'sync')) assert.equal(g.state.orbit!.syncHits, mode ? 0 : spec.length)
      if (mode === 1) assert.equal(g.state.score, spec.length)
      return { logs: g.state.score, seconds: Math.ceil(g.state.t / 60), damage: g.state.crashes }
    }),
  )
  assert.equal(debrief(c, rows[0]).full, false)
  assert.equal(debrief(c, rows[0]).found, 0)
  assert.equal(debrief(c, rows[1]).full, true)
  assert.equal(debrief(c, rows[1]).possible, 9)
  for (const ep of c.episodes.slice(1)) {
    const kits = upgrades(ep.spec)
    assert(kits.length >= 2)
    for (const kit of kits) {
      verify(kit.spec)
      const g = script(kit.spec, 1)
      assert.equal(g.state.status, 'won')
      assert.equal(g.state.score, kit.spec.length)
    }
  }
  assert.equal(JSON.stringify(p), flags)
  assert.throws(() => validateCampaign({ ...c, episodes: c.episodes.slice(0, 1) }))
  assert.throws(() => validateCampaign({ ...c, episodes: [...c.episodes, ...c.episodes, c.episodes[0]] }))
  assert.throws(() => validateCampaign({ ...c, ending: '' }))
  assert.throws(() =>
    validateCampaign({ ...c, episodes: [{ ...c.episodes[0], spec: makeSpec('jump') }, c.episodes[1]] }),
  )
})
test('chapter references can be pinned or follow the main version without changing the current session', () => {
  const p = createProject('space')
  const plan = initialPlan(p)
  plan.stages[0].follow = true
  const stored = { ...p, plan }
  const c = compileCampaign(stored)
  const advanced = adopt(stored, p.versions[2].id)
  const next = compileCampaign(advanced)
  assert.equal(next.episodes[0].spec.theme, 'moon')
  assert.equal(c.episodes[0].spec.theme, 'sky')
  assert.equal(next.episodes[0].spec.seed, c.episodes[0].spec.seed)
  assert.deepEqual(next.episodes[1], c.episodes[1])
  checkProject(advanced, {})
  const imported = importProject(portable(advanced, {}), newSpace())
  assert.deepEqual(compileCampaign(imported.list[0]), next)
  assert.throws(() =>
    checkProject(
      { ...p, plan: { ...plan, stages: [{ ...plan.stages[0], version: 'unknown' }, ...plan.stages] } },
      {},
    ),
  )
  assert.throws(() =>
    checkProject({ ...p, plan: { ...plan, stages: [{ ...plan.stages[0], seed: 0 }, ...plan.stages] } }, {}),
  )
})
test('the automatic engine can run multiple groups without interaction, protects risk and records two untouched sets', async () => {
  const project = configureAuto(createProject('space'), true)
  const messages: string[] = []
  const job = await runAuto(project, async msg => {
    messages.push(msg)
  })
  assert.equal(job.result.mode, 'adopted')
  assert(job.log!.rounds.some(x => x.group === 3))
  assert(job.result.examined <= 3 * 9 * 3)
  assert(messages.some(m => m.includes('第二组全新场景')))
  const h = job.log!.holdout!,
    k = job.log!.auto!.second!
  assert.notEqual(h.base.offset, k.base.offset)
  for (const check of [h, k]) {
    assert(check.safe && check.gain > 0)
    assert(check.final.errors <= check.base.errors + 0.1)
    assert.equal(check.base.samples.length, 60)
    assert.equal(check.final.samples.length, 60)
    for (const r of job.log!.rounds) {
      assert(Math.abs(check.base.offset - r.test.offset) > 20)
      assert(Math.abs(check.base.offset - r.training.offset) > 20)
    }
  }
  const next = applyAuto(project, job)
  assert.equal(ticket(next), '')
  assert.equal(signal(next), next.auto!.cursor)
  assert.equal(key(active(next).spec), key(job.log!.winner))
  checkProject(next, {})
  const q = configureAuto(createProject('space'), true, {
    continuous: false,
    goal: 'depth',
    rounds: 1,
    scope: 'tuning',
  })
  const single = await runAuto(q, async () => {})
  assert(single.result.examined <= 9)
  assert.equal(single.log?.rounds.length, 1)
  for (const round of single.log!.rounds) assert.deepEqual(round.s.effects, s.effects)
})
test('version 1 projects import without adding synthetic feedback or enabling background work', () => {
  const data = portable(createProject('jump'), {})
  const old = importProject({ ...data, engine: 'pf-1.0' }, newSpace())
  assert.equal(old.list[0].versions[0].spec.kind, 'jump')
  assert(!old.list[0].auto)
  assert(!old.list[0].votes.length)
  assert.throws(() =>
    importProject({ ...portable(createProject('space'), {}), engine: 'pf-1.0' }, newSpace()),
  )
})

test('optional aerial passage is paid once, crosses its coil, and only one well-timed tap restores air', () => {
  const rule: Rule = { on: 'ride', give: 'bank', when: 'always', every: 1 }
  const spec = { ...toggle(s, 'rail'), rules: [rule] }
  for (const difficulty of [1, 3, 5]) {
    const level = { ...spec, difficulty }
    const w = railWindow(level)
    for (const tap of [0, w.from - 1, w.from, railFrames / 2, w.to, w.to + 1]) {
      const g = start(level),
        z = g.state,
        o = z.orbit!
      const point = coil(g.region!.areas[0])
      assert(railPad(g))
      tick(g, BRAKE)
      assert.equal(o.air, (s.goal - railFare) * 60 - 1)
      assert(riding(g))
      const good = tap >= w.from && tap <= w.to
      for (let j = 1; j <= railFrames; j++) {
        tick(g, j === tap || (tap > 0 && j === tap + 6) ? ACTION : 0)
        if (j === railFrames / 2) {
          assert.equal(z.x, point.x)
          assert.equal(z.y, point.y)
          assert.equal(o.h, point.h)
        }
      }
      assert.equal(o.air, (s.goal - railFare + (good ? railReward : 0)) * 60 - railFrames - 1)
      assert.equal(o.railHits, Number(good))
      assert.equal(z.tokens || 0, Number(good))
      assert(!riding(g))
      assert.equal(o.h, 0)
      assert(z.ground >= 0)
      assert.equal(z.score, 0)
      assert.equal(z.crashes, 0)
      z.x = z.y = 0
      assert(!railPad(g))
    }
  }
  const g = start(spec)
  g.state.orbit!.air = 300
  tick(g, BRAKE)
  assert(!riding(g))
  assert.equal(g.state.orbit!.air, 299)
  assert.equal(parseRule('每次完成磁环充能就获得护盾', 'space')?.on, 'ride')
  assert(has(localAnswer(proposal('开启空中磁轨', 'space', s, [])).idea!.spec, 'rail'))
})

test('each designer demonstration replays on the authored map, including all three ways to the first relay', () => {
  for (const k of kinds) {
    const base = makeSpec(k)
    const spec = k === 'space' ? toggle(toggle(base, 'rail'), 'sync') : base
    const before = key(spec)
    const demos = demonstrations(spec)
    assert.equal(demos.length, k === 'space' ? 3 : 2)
    assert.equal(key(spec), before)
    for (const [i, d] of demos.entries()) {
      const t = d.trace
      if (!t.inputs.length) {
        assert.equal(k, 'grow')
        continue
      }
      const g = replay(spec, t.inputs, t.inputs.length, t.seed)
      assert(g.state.t > 0)
      if (k === 'space') {
        const o = g.state.orbit!
        assert.equal(g.state.stage, 1)
        assert.equal(g.state.score, i === 1 ? 1 : 0)
        assert.equal(o.railHits, i === 2 ? 1 : 0)
        assert.equal(o.syncHits, i === 1 ? 0 : 1)
        assert.equal(d.value, (g.state.t / 60).toFixed(1) + ' s')
        assert(d.detail.includes((o.air / 60).toFixed(1)))
      }
    }
  }
})
test('all three space profiles reach the third chapter on the same runtime with stable results', () => {
  const { episodes } = compileCampaign(createProject('space'))
  const s = episodes[2].spec
  assert(has(s, 'rail'))
  for (let seed = 1; seed <= 20; seed++) {
    const g = script(s, 2, seed)
    assert.equal(g.state.orbit!.railHits, s.length)
    assert.equal(g.state.status, 'won')
    const b = script(s, 1, seed)
    assert.equal(b.state.score, s.length)
    assert.equal(b.state.orbit!.railHits, 0)
    assert.equal(script(s, 0, seed).state.orbit!.railHits, 0)
  }
})
