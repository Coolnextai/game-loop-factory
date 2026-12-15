import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { checkProject, portable, importProject } from '../src/core/validate.ts'
import {
  makeSpec,
  kinds,
  missionKinds,
  missionGoal,
  goal,
  verify,
  verifyChange,
  key,
  diff,
  has,
  deadline,
  playLoop,
  type Spec,
  type Kind,
  type Locked,
} from '../src/core/spec.ts'
import { active, createProject, idea, newSpace, type Project } from '../src/core/project.ts'
import { produce, briefFrom, axes, diverge, featuredVersions } from '../src/core/production.ts'
import { switchMission, reframe, pitch } from '../src/core/branches.ts'
import { probe, questionFor } from '../src/core/choice.ts'
import { demonstration, evidenceScene, shot } from '../src/core/footage.ts'
import { witness } from '../src/core/route.ts'
import { compare, firstChange, robotTrace, indexTrace } from '../src/core/replay.ts'
import { start, tick, replay, stateHash, progress, missionCount } from '../src/core/play.ts'
import { evaluate, utility } from '../src/core/evaluate.ts'
import { inferKind, localAnswer, proposal } from '../src/core/producer.ts'
import { applyAuto, ticket, runAuto, configureAuto } from '../src/core/autopilot.ts'
import { compileCampaign } from '../src/core/campaign.ts'
import { upgrades } from '../src/runtime/campaign.ts'
import { translate, payload } from '../server/astra.ts'

const samples = JSON.parse(readFileSync('src/starters.json', 'utf8')) as Project[]
const sample = samples.find(p => active(p).spec.kind === 'space')!
const game = (k: Kind) => createProject(k, '测试', '', idea(makeSpec(k), '初稿', '测试'), false)
const initial = (brief: string, k: Kind, automatic: boolean, controlled = false) => {
  const request = proposal(brief, k),
    d = localAnswer(request, true).idea!
  return produce({
    name: '新作',
    brief,
    idea: d,
    guide: { ...briefFrom(d.spec, brief), controlled },
    automatic,
    source: 'local',
  })
}
test('every starter includes three verified objectives in the same world with different controls or win conditions', () => {
  for (const k of kinds) {
    const p = game(k)
    const vs = p.versions
    assert.deepEqual(
      vs.map(x => x.spec.mission),
      [undefined, ...missionKinds[k]],
    )
    assert.equal(new Set(vs.map(x => goal(x.spec))).size, 3)
    assert.equal(new Set(vs.map(x => playLoop(x.spec).join())).size, 3)
    assert.equal(new Set(vs.map(x => pitch(x.spec).verb)).size, 3)
    assert.equal(new Set(vs.map(x => stateHash(shot(x.spec).state))).size, 3)
    for (const { spec: s } of vs) {
      verify(s)
      verifyChange(vs[0].spec, s, ['theme', 'hero', 'music'])
      const t = demonstration(s)
      assert(t.meta.win, s.mission || s.kind)
      const done = replay(s, t.inputs, t.inputs.length, t.seed)
      assert.equal(done.state.status, 'won')
      assert.equal(progress(done), 1)
      assert(missionCount(done) >= missionGoal(s))
      assert.equal(indexTrace(s, t).hash, stateHash(done.state))
      const mid = Math.floor(t.inputs.length / 2)
      assert.equal(
        stateHash(indexTrace(s, t).at(mid).state),
        stateHash(replay(s, t.inputs, mid, t.seed).state),
      )
    }
  }
})
test('bundled design receipts regenerate from controller inputs on every map, without player history or active jobs', () => {
  assert.equal(samples.length, 4)
  for (const p of samples) {
    checkProject(p, {})
    assert(p.production?.sample)
    assert.equal(p.production.tested, 180)
    assert(!ticket(p) && !p.runs.length && !p.votes.length && !p.auto?.enabled)
    for (const [i, o] of p.production.options.entries()) {
      const v = p.versions[i]
      assert.equal(v.id, o.id)
      assert.equal(key(v.spec), o.hash)
      assert.equal(o.proof?.frames, witness(v.spec).proof?.frames)
      const fresh = evaluate(v.spec, 20, 4001)
      assert.equal(utility(fresh, p.production.goal), o.goalScore)
      assert.deepEqual(JSON.parse(JSON.stringify(fresh)), p.lab[v.id])
    }
  }
})
test('escape has a moving failure condition and flight requires steering and altitude, with two viable tradeoffs', () => {
  const [normal, ice, wing] = game('space').versions.map(v => v.spec)
  for (const s of [ice, wing]) {
    const g = start(s)
    for (let i = 0; i < 4800 && g.state.status === 'playing'; i++) tick(g, 0)
    assert.equal(g.state.status, 'lost')
    assert(g.state.orbit!.air > 0, 'failure before running out of oxygen')
    if (s === ice) assert.match(g.state.event, /冰裂/)
    else {
      assert.equal(g.state.hearts, 0)
      assert.equal(g.state.stage, 0)
    }
    const split = probe(s, 20, 4001)
    assert(split.first > 0 && split.second > 0)
    assert.notEqual(questionFor(s).title, questionFor(normal).title)
    const t = demonstration(s),
      d = compare(normal, s, t)
    assert(d.change && d.frame > 0)
    assert.deepEqual({ change: d.change, frame: d.frame }, firstChange(normal, s, t))
    assert.equal(firstChange(s, { ...s, theme: 'moon' }, t).change, '')
  }
  const direct = robotTrace(wing, 0, 2)
  assert(direct.inputs.some(x => x & 32) && direct.inputs.some(x => x & 64))
  assert(start(wing).region?.decks.length === 0)
  assert.equal(compileCampaign(sample).episodes[0].spec.yieldPct, active(sample).spec.yieldPct)
  assert(upgrades(wing).every(x => !has(x.spec, 'jets')))
})
test('racing, timed delivery, elevated coins and farming objectives can fail even with enough money or distance', () => {
  const [, stamps, fast] = game('jump').versions.map(v => v.spec)
  const t = demonstration(stamps)
  const x = replay(stamps, t.inputs)
  assert(x.state.score >= stamps.goal)
  const f = start(fast)
  for (let i = 0; i < deadline(fast); i++) tick(f, 0)
  assert.equal(f.state.status, 'lost')
  for (const { spec } of game('grow').versions.slice(1)) {
    const g = start(spec)
    Object.assign(g.state, { day: spec.length, cash: 900, soil: 0, bypasses: 0 })
    tick(g, 8)
    assert.equal(g.state.status, 'lost')
    assert(g.state.cash > spec.goal)
  }
  for (const { spec } of game('rally').versions.slice(1)) {
    const trace = demonstration(spec)
    const g = replay(spec, trace.inputs, trace.inputs.length - 1)
    g.state.bypasses = 0
    g.state.drifts = 0
    tick(g, trace.inputs.at(-1)!)
    assert.equal(g.state.status, 'lost')
    assert.match(g.state.event, /不足/)
  }
})
test('exploration has four functional axes, respects creation locks and the newest sibling group on every mission', () => {
  for (const k of kinds) {
    const p = game(k)
    for (const v of p.versions) {
      for (const a of Object.keys(axes) as (keyof typeof axes)[]) {
        const x = diverge({ ...p, active: v.id }, a)
        checkProject(x, {})
        assert.equal(x.head, p.head)
        const group = featuredVersions(x)
        assert.deepEqual(group, [v, ...x.versions.slice(-2)])
        assert.equal(new Set(x.versions.map(x => key(x.spec))).size, 5)
        for (const b of group.slice(1)) {
          assert.equal(b.parent, v.id)
          assert.deepEqual(featuredVersions({ ...x, active: b.id }), group)
          assert(witness(b.spec).proof)
          verifyChange(v.spec, b.spec, ['theme', 'hero', 'music'])
          if (a === 'isolate') assert.equal(diff(v.spec, b.spec).length, 1)
          if (a === 'mission') assert.notEqual(b.spec.mission, v.spec.mission)
          else assert.equal(b.spec.mission, v.spec.mission)
        }
      }
    }
    for (const lock of ['goal', 'seed', 'effects'] as Locked[])
      assert.throws(() => diverge({ ...p, locks: [lock] }, 'mission'), /锁定/)
    assert.throws(() => diverge({ ...p, controlled: true }, 'choice'), /单变量/)
  }
})
test('a brief with a specific objective wins over cross-genre scores and numeric requirements survive automation', async () => {
  const p = await initial('穿越四座引力环的太空飞行，初始氧气 85 秒，玩家可以绕路拿补给。', 'space', true)
  checkProject(p, {})
  assert(ticket(p))
  assert.equal(active(p).spec.mission, 'flight')
  assert.equal(active(p).spec.length, 4)
  assert.equal(active(p).spec.goal, 85)
  assert.deepEqual(
    p.production?.options.map(x => !!x.reason),
    [false, true, true],
  )
  for (const field of ['length', 'goal'] as const) assert(p.locks.includes(field))
  const batch = await runAuto(p, async () => {})
  const q = applyAuto(p, batch)
  checkProject(q, {})
  verifyChange(active(p).spec, active(q).spec, p.locks)
  assert.equal(active(q).spec.mission, 'flight')
  assert(!ticket(q))
  assert.equal(applyAuto(configureAuto(p, false), batch).versions.length, 3)
})
test('manual generation and single-variable projects remain author-controlled', async () => {
  for (const k of kinds) {
    const p = await initial(
      { space: '太空飞行穿环', jump: '浮岛投递', rally: '海岸拉力', grow: '经营果园' }[k],
      k,
      false,
      true,
    )
    checkProject(p, {})
    assert(!ticket(p) && !p.auto?.enabled)
    assert.equal(p.head, p.versions[0].id)
    for (const b of p.versions.slice(1)) assert.equal(diff(p.versions[0].spec, b.spec).length, 1)
  }
  for (const q of ['二段跳', '跳跃', '做个滑翔投递的游戏', '高空集邮'])
    assert.equal(inferKind(q, 'space'), 'jump')
  assert.equal(inferKind('流浪地球主题的太空动作冒险'), 'space')
})
test('a scene chosen from real holdout data stops exactly on the divergent controller frame', () => {
  const e = sample.experiments[0],
    scene = evidenceScene(sample, e)
  assert(scene.trace && scene.startAt && scene.explanation)
  assert(e.holdout?.safe && e.auto?.second?.safe)
  const a = sample.versions.find(v => v.id === scene.a)!,
    b = sample.versions.find(v => v.id === scene.b)!
  assert.equal(b.id, sample.head)
  assert.equal(firstChange(a.spec, b.spec, scene.trace).frame, scene.startAt)
  const m = scene.trace.seed
  assert(m >= e.holdout.base.offset && m < e.holdout.base.offset + 20)
  assert.match(scene.explanation, /占优/)
  const d = portable(sample, {})
  const imported = importProject(d, newSpace())
  assert(!imported.list[0].auto)
  const tampered = structuredClone(sample)
  tampered.versions[0].spec.goal++
  assert.throws(() => checkProject(tampered, {}), /筛选记录/)
})
test('mission recipes check required effects, alternate layouts, asset retention and the model translation boundary', () => {
  const s = makeSpec('space')
  const t = proposal('飞行穿环', 'space')
  const edit = { op: 'mission', value: 'flight', effectList: [], island: null, offsetX: null, offsetY: null }
  const answer = {
    title: '飞行',
    reply: '穿过引力环',
    hypothesis: '偏航收集',
    risk: '漏环',
    unmet: [],
    rules: null,
    edits: [edit],
  }
  assert.equal(translate(t, answer).idea?.spec.mission, 'flight')
  assert.throws(() => translate({ ...t, locks: ['goal'] }, answer), /锁定/)
  assert.throws(() => translate(t, { ...answer, edits: [{ ...edit, value: 'garden' }] }))
  assert.throws(() => translate(t, { ...answer, edits: [edit, edit] }))
  assert.match(JSON.stringify(payload(t, 1200)), /flight/)
  for (const k of kinds)
    for (const m of missionKinds[k]) {
      const alt = switchMission(makeSpec(k), m)
      verify(alt)
      if (['shortcut', 'orders', 'garden'].includes(m)) assert.throws(() => verify({ ...alt, effects: [] }))
    }
  const a: Spec = { ...s, art: 'custom-art', theme: 'moon', hero: 'fox', music: 'bells' }
  for (const n of [1, 2] as const) verifyChange(a, reframe(a, n), ['theme', 'hero', 'music'])
})

test('the twelve visible choices resolve to playable briefs, including base missions and shorter stamp routes', async () => {
  for (const k of kinds) {
    const options = game(k).versions
    for (const v of options) {
      const title = pitch(v.spec).title
      assert.equal(inferKind(title), k)
      const q = '指定玩法「' + title + '」。' + pitch(v.spec).short + '。'
      const p = await initial(q, k, true)
      assert.equal(p.versions[0].spec.mission, v.spec.mission)
      assert.equal(active(p).spec.mission, v.spec.mission)
      assert.deepEqual(
        p.production?.options.map(x => !!x.reason),
        [false, true, true],
      )
      assert(ticket(p))
      checkProject(p, {})
    }
    const base = localAnswer(proposal('切换到' + pitch(options[0].spec).title, k, options[1].spec))
    assert(base.idea && !base.idea.spec.mission)
  }
  const choice = localAnswer(
    proposal('不要飞行，改为失联搜救', 'space', switchMission(makeSpec('space'), 'flight')),
  )
  assert(choice.idea && !choice.idea.spec.mission)
  for (const request of ['高空集邮，共六座浮岛', '高空集邮，共六座浮岛，收集八枚金币']) {
    const plan = localAnswer(proposal(request, 'jump'), true).idea!
    assert.equal(plan.spec.goal, 5)
    assert.equal(plan.spec.length, 6)
    verify(plan.spec)
    assert.equal(plan.unmet.length, request.includes('八枚') ? 1 : 0)
  }
})
