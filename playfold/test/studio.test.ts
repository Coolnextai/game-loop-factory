import test from 'node:test'
import assert from 'node:assert/strict'
import {
  newSpace,
  direction,
  active,
  adopt,
  addRevision,
  idea,
  createProject,
  lookup,
  uid,
  marker,
  gdd,
  type Vote,
} from '../src/core/project.ts'
import { makeSpec, verify, verifyChange, diff, toggle, has, kinds } from '../src/core/spec.ts'
import { checkLibrary, checkSpace, portable, importProject } from '../src/core/validate.ts'
import { pairing, preference, experience } from '../src/core/feedback.ts'
import { circuitExamples, checkRules, parseRule, ruleSeeds, ruleHint } from '../src/core/logic.ts'
import { localAnswer, proposal, examples } from '../src/core/producer.ts'
import { evaluate, experiment } from '../src/core/evaluate.ts'
import { portableGame } from '../src/runtime/package.ts'
import { replay } from '../src/core/play.ts'

test('all shipped prompt examples compile to bounded specifications', () => {
  for (const k of kinds)
    for (const q of examples[k]) {
      const r = localAnswer(proposal(q, k), true)
      assert(r.idea, q)
      verify(r.idea.spec)
      assert(!r.idea.unmet.length, q)
      const created = createProject(k, '首作', q, r.idea, false)
      assert.equal(created.versions.length, 3)
      for (const v of created.versions) verify(v.spec)
    }
})
test('a multi-part instruction changes only named knobs, including numerical goals', () => {
  const t = proposal('让狐狸在月夜滑翔，加入二段跳和自动吸附，收集 8 枚金币再投递，生命改为5颗', 'jump')
  const r = localAnswer(t)
  assert(r.idea)
  const { spec: s } = r.idea
  assert.equal(s.goal, 8)
  assert.equal(s.lives, 5)
  assert.equal(s.theme, 'moon')
  assert.equal(s.hero, 'fox')
  assert(has(s, 'magnet') && has(s, 'glide') && has(s, 'double'))
  assert(has(s, 'save'))
  assert.equal(s.gravity, t.base.gravity)
  assert.equal(s.seed, t.base.seed)
})
test('spoken rule examples map to different typed signals with no unrelated price or life changes', () => {
  for (const k of kinds) {
    const q = circuitExamples[k],
      s = makeSpec(k)
    const d = localAnswer(proposal(q, k))
    assert.deepEqual(parseRule(q, k), ruleSeeds[k])
    assert(d.idea)
    assert.equal(diff(s, d.idea.spec).length, 1)
    assert.equal(d.idea.spec.rules.length, 1)
    assert.doesNotThrow(() => verify(d.idea!.spec))
    assert.match(ruleHint(d.idea.spec.rules[0]), /每/)
  }
  const rule = ruleSeeds.grow
  assert.throws(() => checkRules('jump', [rule]))
  assert.throws(() => checkRules('grow', [{ ...rule, every: 0 }]))
  assert.throws(() => checkRules('grow', [rule, rule]))
})
test('commands locked by creators, unknown components and invalid values produce explicit feedback', () => {
  assert.match(localAnswer(proposal('做成实时多人联机', 'jump')).reply, /扩展组件/)
  const t = proposal('把画面换成月夜，加入二段跳', 'jump', makeSpec(), ['theme'])
  const d = localAnswer(t)
  assert.equal(d.idea?.spec.theme, 'sky')
  assert(d.idea?.unmet.includes('场景已锁定'))
  assert(!localAnswer(proposal('重力改成900', 'jump')).idea)
  assert(!localAnswer(proposal('怎么操作？', 'jump')).idea)
  assert(!localAnswer(proposal('换成赛车玩法', 'jump')).idea)
  const q = localAnswer(proposal('不要二段跳，增加冲刺', 'jump', toggle(makeSpec(), 'double')))
  assert(q.idea && has(q.idea.spec, 'dash') && !has(q.idea.spec, 'double'))
})
test('selected frame targets selected island instead of moving the map seed', () => {
  const t = proposal('把这座岛向左移20像素', 'jump')
  t.position = '选中第 4 座岛 · 位于第 1 座岛 · 0 枚金币'
  const s = localAnswer(t).idea!.spec
  assert.deepEqual(s.offsets, { 3: { x: -20, y: 0 } })
  assert.equal(s.seed, t.base.seed)
  assert.throws(() => verifyChange(t.base, s, ['seed']))
})
test('static constraints reject extra code, out-of-range and cross-genre fields', () => {
  const s = makeSpec()
  for (const item of [
    { script: 'alert(1)' },
    { kind: 'evil' },
    { theme: '__proto__' },
    { seed: 0 },
    { art: '../x' },
    { effects: ['order'] },
    { effects: ['save', 'save'] },
    { offsets: { 2: { x: 90, y: 0 } } },
    { rules: [{ on: 'pickup', when: 'always', every: 1, give: 'cash' }] },
  ]) {
    assert.throws(() => verify({ ...s, ...item }))
  }
  assert.throws(() => verifyChange(s, { ...s, art: 'private' }, ['theme']))
  assert.throws(() => verifyChange(s, { ...s, rules: [ruleSeeds.jump] }, ['rules']))
  assert.throws(() => verifyChange(s, { ...s, gravity: 90 }, ['gravity']))
  assert.throws(() => verifyChange(s, makeSpec('grow'), []))
})
test('creating, accepting and rolling back a branch is non-destructive', () => {
  const p = newSpace().list[0],
    rev = active(p)
  const q = idea(toggle(rev.spec, 'double'), '候选', '测试候选')
  const next = addRevision(p, p.head, q, '制作人')
  assert.notEqual(next.head, next.active)
  assert.equal(p.versions.length + 1, next.versions.length)
  assert.equal(active(next).parent, p.head)
  assert.deepEqual(lookup(next, p.head), rev)
  assert.throws(() => addRevision(next, p.head, q, '制作人'))
  const accepted = adopt(next, next.active)
  assert.equal(accepted.head, next.active)
  const restored = adopt(accepted, p.head)
  assert.equal(restored.head, p.head)
  assert.equal(restored.versions.length, next.versions.length)
  assert(gdd(restored, active(restored)).includes('设计'))
})
test('unknown and malformed project files are rejected without changing the current workspace', () => {
  const w = newSpace()
  checkSpace(w)
  const before = structuredClone(w)
  const file = portable(w.list[0], {})
  const clone = importProject(file, w)
  checkSpace(clone)
  assert.notEqual(clone.current, w.current)
  assert.deepEqual(before, w)
  assert.throws(() => importProject({ ...file, engine: 'not-supported' }, w))
  assert.throws(() => checkLibrary({ bad: 'data:text/html,invalid' }))
  assert.throws(() => checkLibrary({ sky: 'data:image/webp;base64,QQ==' }))
  assert.throws(() => checkSpace({ ...w, current: 'absent' }))
  const corrupt = structuredClone(w)
  corrupt.list[0].versions[1].parent = corrupt.list[0].versions[1].id
  assert.throws(() => checkSpace(corrupt))
})
test('anonymous preference, quit, neither and creator data stay disjoint', () => {
  const w = newSpace(),
    p = w.list[0]
  const [a, b] = p.versions
  const v = (pick: string): Vote => ({
    id: uid(),
    at: 0,
    pair: pairing(p.votes, a.id, b.id, () => 0.7),
    comment: 'PRIVATE_FEEDBACK',
    pick,
    stats: [],
  })
  const first = v(a.id)
  p.votes.push(first)
  const next = v(b.id)
  p.votes.push(next)
  assert.equal(first.pair[0], next.pair[1])
  p.votes.push(v('exit'), v('none'))
  const r = preference(p, a.id, b.id)
  assert.deepEqual([r.valid, r.av, r.bv, r.exit, r.none], [3, 1, 1, 1, 1])
  const m = marker(replay(a.spec, [2, 4, 2]), { inputs: [2, 4, 2], seed: 0 })
  first.moments = [
    {
      beat: 'stuck',
      frame: 3,
      revision: a.id,
      point: 2,
      position: 'PRIVATE_MOMENT',
      trace: { inputs: m.trace, seed: 0 },
    },
  ]
  assert.equal(experience(r.votes, a).peak?.index, 2)
  checkSpace(w)
  const data = JSON.stringify(portable(p, {}))
  assert.doesNotMatch(data, /PRIVATE_FEEDBACK|PRIVATE_MOMENT/)
  assert.equal(importProject(JSON.parse(data), w).list[0].votes.length, 0)
})
test('HTML delivery escapes creator-provided names and only includes the release contract', () => {
  const bad = '</script><script>window.wrong=true</script><img src="">'
  const html = portableGame('void 0', { name: bad, spec: makeSpec(), images: {} })
  assert.equal(html.match(/<script>/g)?.length, 1)
  assert.equal(html.match(/<\/script>/g)?.length, 1)
  assert(!html.includes(bad))
  assert(!html.includes('OPENAI_API_KEY'))
  assert(html.includes('__RELEASE__'))
})
test('an experiment can be archived and carried into an editable project', async () => {
  const w = newSpace(),
    p = w.list[1],
    r = active(p)
  const e = await experiment(r.id, r.spec, ['theme'], 'depth', 3, async () => {})
  p.experiments.push({ ...e, locks: ['theme'] })
  p.lab[r.id] = evaluate(r.spec)
  checkSpace(w)
  const next = importProject(JSON.parse(JSON.stringify(portable(p, {}))), newSpace())
  checkSpace(next)
  assert.equal(next.list[0].experiments[0].holdout?.gain, e.holdout?.gain)
})
test('an ordinal in a map edit must not truncate the remaining level', () => {
  const x = localAnswer(proposal('第八座岛向左移动10像素', 'jump'))
  assert(x.idea)
  assert.equal(x.idea.spec.length, 12)
  assert.deepEqual(x.idea.spec.offsets[7], { x: -10, y: 0 })
  assert.equal(x.idea.unmet.length, 0)
  const y = localAnswer(proposal('关卡改成八座岛', 'jump'))
  assert.equal(y.idea?.spec.length, 8)
})

test('controlled variants keep map, audio and visuals identical, with exactly one independent rule change', () => {
  for (const k of kinds) {
    const brief = {
      ...direction(k),
      audience: '初次体验者',
      intent: '第一次就能理解目标',
      priority: 'master' as const,
      controlled: true,
    }
    const p = createProject(
      k,
      '实验',
      '保持美术不变',
      idea(makeSpec(k), '基准', '原版玩法'),
      false,
      '原始版本',
      brief,
    )
    checkSpace({ ...newSpace(), list: [p], current: p.id })
    const [a, b, c] = p.versions
    assert.equal(diff(a.spec, b.spec).length, 1)
    assert.equal(diff(a.spec, c.spec).length, 1)
    assert.notDeepEqual(b.spec.effects, c.spec.effects)
    assert.deepEqual({ ...a.spec, effects: [] }, { ...b.spec, effects: [] })
    assert.deepEqual({ ...a.spec, effects: [] }, { ...c.spec, effects: [] })
    assert.match(gdd(p, b), /初次体验者/)
    assert.match(gdd(p, b), /提高挑战/)
  }
})
