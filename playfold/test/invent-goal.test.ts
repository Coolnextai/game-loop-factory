import test from 'node:test'
import assert from 'node:assert/strict'
import { type Line, start, produce, revise, restore } from '../src/pipeline/line.ts'
import { importLine, portable, checkLine } from '../src/pipeline/check.ts'
import { fingerprint, withSigil, withWind } from '../src/tide/design.ts'
import { flightStudy, solveCourse, exampleTracks } from '../src/tide/aerobatics.ts'
import { type Law, trackShape, structure, checkWind, replayFlight, windID } from '../src/tide/wind.ts'
import { composeCourse } from '../src/tide/choreography.ts'
import { inventAir, airIntent, family, airRevision, obeyAir, checkAirLab } from '../src/pipeline/flightLab.ts'
import { constraints, checkIntent, fits } from '../src/pipeline/intent.ts'
import { synthesize, checkLab } from '../src/pipeline/synthesize.ts'
import { behaviouralID } from '../src/pipeline/trial.ts'
import {
  installLab,
  oldLogic,
  oldWings,
  offersOf,
  nextGeneration,
  recalledDraft,
} from '../src/pipeline/concepts.ts'
import { complies, matched, contractOf, gain, protect } from '../src/pipeline/contract.ts'
import {
  measure,
  traits,
  askedAim,
  challenges,
  aimFor,
  verifyAim,
  allTraits,
  explainAim,
} from '../src/pipeline/experience.ts'
import { askedTest, resolveTest, testsOf, pairMention, openTest } from '../src/pipeline/experiments.ts'
import { recordControl, designControl, singleFactor } from '../src/pipeline/hypothesis.ts'
import { openDirection, directions, rememberOther, screening } from '../src/pipeline/directions.ts'
import { wantsDiscussion, combined } from '../src/pipeline/intake.ts'
import {
  requestFrom,
  question,
  proposalInput,
  commissioned,
  dialogue,
  selection,
} from '../src/pipeline/producer.ts'
import raw from '../src/pipeline/wind.json' with { type: 'json' }
import board from '../src/pipeline/spire.json' with { type: 'json' }
const sky = raw as unknown as Line
const p = board as unknown as Line

test('new ideas can be conversational or explicit. No hardcoded assumption is needed for a clear brief', () => {
  assert(wantsDiscussion('我想做一款游戏'))
  assert(wantsDiscussion('你先问我，别急着做'))
  assert(!wantsDiscussion('你决定，直接开始'))
  assert(!wantsDiscussion('做一款星台解谜'))
  const text = combined('先聊，我想做一款《万里归途》。', '让玩家预判，走错了还能补救')
  assert.equal(requestFrom(text).title, '万里归途')
  assert.deepEqual(askedAim(text), ['craft', 'rescue'])
  assert.deepEqual(aimFor('换一批规则', ['craft']), ['craft'])
  assert.deepEqual(aimFor('换目标，给两种解法', ['craft']), ['freedom'])
  assert.deepEqual(aimFor('清空原有目标', ['craft']), [])
  for (const k of allTraits) assert.deepEqual(askedAim(challenges[k]), [k])
  assert.throws(() => verifyAim(['craft', 'craft']))
  assert.throws(() => verifyAim(['hacked'] as any))
  assert(constraints('想要影子，不喜欢换位').avoid.includes('exchange'))
  assert(airIntent('空中连招不喜欢悬停').avoid.includes('link.hold'))
  assert.equal(selection('把第一步改成向左'), -1)
  assert.equal(selection('想用一个三步连锁'), -1)
})

test('producer answers use the actual selected versions, including an archived intervention and a switched order', () => {
  const choices = testsOf(sky)
  const [a, b, c] = choices
  assert.deepEqual(pairMention('AI 认为方案 B 和 C，哪版更好玩？'), [1, 2])
  assert.deepEqual(pairMention('Astra 现在如何判断乐趣'), [])
  assert(openTest('帮我发起 B 和 C 的盲测'))
  const bc = askedTest(sky, 'B 和 C 哪版更好玩？', 0)
  assert.equal(bc.l.key, b.key)
  assert.equal(bc.r?.key, c.key)
  const reply = question(sky, '这两个哪版更好玩？', 0, bc.focus)!
  assert.equal(reply.review?.left, b.key)
  assert(reply.reply.includes(b.d.wind!.name) && reply.reply.includes(c.d.wind!.name))
  assert(!reply.reply.includes(a.d.wind!.name))
  assert(reply.reply.includes('没有玩家证据'))
  const flip = resolveTest(choices, 0, { left: c.key, right: b.key })
  assert.equal(flip.l.key, c.key)
  const other = designControl(sky, b.d)!
  let z = recordControl(sky, { a: b.d, b: other })
  const f = { left: b.key, right: fingerprint(other) }
  const answer = question(z, '如何判断？', 0, f)!
  z = dialogue(z, '如何判断？', answer.reply, answer.to, 123456, answer.review)
  checkLine(z)
  assert.deepEqual(importLine(portable(z)).dialogue?.at(-1)?.review, f)
  assert.throws(() => askedTest(sky, 'A B C 比比谁更好玩', 0), /一次盲测/)
  assert.throws(() =>
    checkLine({ ...z, dialogue: [{ ...z.dialogue!.at(-1)!, review: { left: a.key, right: a.key } }] }),
  )
})
test('candidate ranking uses measurable goals, separates screening and rechecking, and retains valid causal controls', () => {
  for (const k of allTraits) {
    const brief = challenges[k]
    for (const seed of [95553, 37283, 973319]) {
      const b = synthesize({ ...proposalInput(brief, seed), wide: true })
      const a = inventAir({ intent: airIntent(brief), generation: 1, brief, seed })
      checkAirLab(a)
      checkLab(b)
      for (const lab of [a, b]) {
        assert.deepEqual(lab.aim, [k])
        for (const option of lab.options) {
          const m = measure(option, k),
            check = measure(option, k, true)
          assert(Number.isFinite(m.value) && Number.isFinite(check.value))
          assert(m.result.length > 0 && check.how.length > 0)
          assert.deepEqual(check, measure(structuredClone(option), k, true))
          assert(explainAim(option, [k]).includes(traits[k]))
        }
      }
      for (const w of a.options)
        for (const other of a.options) {
          const x = withWind(sky.d, w),
            y = withWind(sky.d, other)
          if (gain(x, y, [k])) {
            assert(!protect(x, y, [k]).length)
          }
          if (protect(x, y, [k]).length) {
            assert(!gain(x, y, [k]))
          }
        }
    }
  }
  const [a, b] = offersOf(sky)
  // A and B are exercised under identical gates. Only A beats the random agent
  // by the precommitted margin across both the screening and alternate scripts.
  assert(gain(b.d, a.d, ['craft']))
  assert(protect(a.d, b.d, ['craft']).length)
  assert(!gain(a.d, b.d, ['craft']))
})
test('the designer can derive non-overlapping gates from a law that cannot traverse the reference course', () => {
  const law: Law = { source: 'land', impulse: 'curve', trigger: 'crest', link: 'hold' }
  assert.equal(solveCourse(law, exampleTracks), undefined)
  const w = composeCourse(law, 4511)!
  assert(w)
  checkWind(w)
  assert.deepEqual(w, composeCourse(law, 4511))
  assert.notEqual(trackShape(w), trackShape(composeCourse(law, 81233)!))
  for (const [j, r] of w.routes.entries()) {
    assert(replayFlight(w, j).done)
    if (j) {
      const [a, b] = r.gates
      assert(Math.hypot(a[0] - b[0], a[1] - b[1]) > 2 * r.radius)
    }
  }
  assert(flightStudy(w).link >= 1)
  const brief = '落地蓄风，滑翔，最高点悬停。'
  const a = inventAir({ brief, intent: airIntent(brief), generation: 1, seed: 742 })
  assert(a.derived)
  assert(a.options.every(w => structure(w.law) === structure(law)))
  const selected = sky.air!.options[1]
  const rerouted = inventAir({
    brief: '按动作排关',
    intent: sky.air!.intent,
    generation: 2,
    seed: 44109,
    derive: true,
    exclude: sky.air!.options,
    parent: selected,
  })
  assert(rerouted.derived)
  assert.equal(structure(rerouted.options[0].law), structure(selected.law))
  assert.notEqual(trackShape(rerouted.options[0]), trackShape(selected))
  checkAirLab(rerouted)
  assert.throws(
    () =>
      inventAir({
        brief,
        intent: a.intent,
        generation: 2,
        seed: 33,
        same: true,
        parent: sky.air!.options[0],
        exclude: [sky.air!.options[0]],
      }),
    /没找到/,
  )
})
test('history follows projects and excludes repeats. Previewing a different family does not change a mainline contract', () => {
  let state = p
  const original = contractOf(state)
  const first = oldLogic(state).map(behaviouralID)
  for (let j = 0; j < 10; j++) {
    const ask = proposalInput('再试一批', 975110 + j * 73821, state)
    const lab = synthesize(ask)
    assert(lab.options.length)
    assert(!lab.options.some(x => first.includes(behaviouralID(x.logic))))
    state = installLab(state, lab)
  }
  assert.equal(state.drafts!.length, 8)
  checkLine(state, true)
  assert.equal(nextGeneration(state), 12)
  const next = installLab(state, sky.air!)
  assert.deepEqual(contractOf(next), original)
  assert.equal(oldWings(next).length, 3)
  assert(oldLogic(next).length > 10)
  assert(!next.lab && next.air)
  assert.equal(fingerprint(next.d), fingerprint(p.d))
  assert.deepEqual(importLine(portable(next)).drafts, next.drafts)
  assert.throws(() => checkLine({ ...next, drafts: [...next.drafts!, p.lab!] }))
})
test('commissioning C makes the chosen preview recoverable, including its goals. Revisions and restoration retain the correct brief.', async () => {
  const text = '想做一款星台解谜，慢两步跟随。希望乱按不能过，先做一轮。'
  const lab = synthesize(proposalInput(text, 3119))
  checkLab(lab)
  assert.equal(lab.options.length, 3)
  const draft = commissioned(requestFrom(text), lab, undefined, undefined, Date.now(), 2)
  assert.equal(draft.d.sigil?.name, lab.options[2].name)
  const game = await produce(draft)
  checkLine(game, true)
  assert.deepEqual(game.contract?.aim, ['craft'])
  assert(complies(game.d, game.contract))
  const flight = installLab(game, sky.air!)
  const changed = revise(flight, offersOf(flight)[1].d)
  assert(changed.contract?.sky)
  assert(!complies(changed.d, game.contract))
  const produced = await produce(start(changed, { limit: 1 }))
  checkLine(produced)
  const restored = restore(produced, 1)
  checkLine(restored)
  assert.deepEqual(restored.contract, game.contract)
  assert(!!restored.d.sigil)
  assert.throws(() => checkLine({ ...game, contract: changed.contract }))
})

test('single field requests hold the layout and all other fields, including on failure', () => {
  const base = p.lab!.options[0]
  const old = withSigil(p.d, base)
  const lab = synthesize(proposalInput('在 A 上只把延迟改为三步，其他不变', 903, p, base))
  checkLab(lab)
  const draft = lab.options[0]
  const revised = withSigil(p.d, draft)
  assert.equal(draft.logic.delay, 3)
  checkIntent(lab.intent)
  assert(fits(draft.logic, lab.intent))
  assert.deepEqual(singleFactor({ a: old, b: revised }), { name: '跟随延迟', left: '2 步', right: '3 步' })
  assert.equal(matched(installLab(p, lab), revised)?.board?.delay, 3)
  assert.throws(
    () => synthesize(proposalInput('只把跟随延迟改成一步', 1, p, p.lab!.options[1])),
    /保留原方案/,
  )
  assert.equal(family('别做解谜，改成跑酷'), 'wind')
  assert.equal(family('不想要风环，我想玩解谜', true), 'board')
  assert(constraints('利用时间差').want.includes('follow'))
  assert.deepEqual(askedAim('鼓励玩家发现规律'), ['craft'])
  const parent = sky.air!.options[1],
    brief = '以 B 为基准，只把触发时机改成松开方向，其他不变'
  const intent = airRevision(brief, sky.air!.intent, parent)
  const batch = inventAir({ brief, intent, parent, same: true, seed: 1, generation: 2 })
  const trial = batch.options[0]
  assert.equal(batch.options.length, 1)
  assert(obeyAir(trial.law, intent))
  assert.notEqual(windID(parent), windID(trial))
  assert.deepEqual(trial.law, { ...parent.law, trigger: 'free' })
  assert.equal(trackShape(trial), trackShape(parent))
  assert.throws(() => airRevision('只把触发时机改成最高点', sky.air!.intent, parent), /不同的条件/)
})

test('an experience without controls explores both rule families, then preserves the unselected lab', async () => {
  const brief = '不用我指定操作。想让玩家能自己找到两种解法，走错一步也能补救。'
  assert(openDirection(brief))
  assert(!openDirection('做一个全新的实时动作游戏，滑翔后悬停'))
  assert(!openDirection('我想做个游戏'))
  const r = await directions(brief, 123)
  assert(r.alternative)
  assert(screening(r.lab) >= screening(r.alternative))
  assert.notEqual('stats' in r.lab, 'stats' in r.alternative)
  const saved = rememberOther(commissioned(requestFrom(brief), r.alternative), {
    lab: r.alternative,
    alternative: r.lab,
  })
  assert.equal(saved.drafts?.length, 1)
  assert.equal(saved.drafts?.[0], r.lab)
  assert.equal(recalledDraft(saved, '换到另一个方向'), r.lab)
  assert.equal(recalledDraft(saved, '找回第 1 轮草稿'), r.lab)
  assert.equal(recalledDraft(saved, '恢复版本 V01'), undefined)
  assert.equal(recalledDraft(saved, '再发明一套新规则'), undefined)
  assert.match(question(sky, 'AI 如何判断好不好玩？')!.reply, /16 份明确偏好/)
  assert.match(question(p, 'A 和 B 练习有没有用？')!.reply, /机器迁移测试/)
  assert.equal(saved.air || saved.lab, r.alternative)
  assert.deepEqual(contractOf(saved)?.aim, ['freedom', 'rescue'])
  assert(saved.dialogue?.at(-1)?.text.includes('第 1 轮'))
  checkLine(saved, true)
  const controller = new AbortController()
  controller.abort()
  await assert.rejects(() => directions(brief, 123, controller.signal), /已停止/)
})

import { testTransfer } from '../src/pipeline/practice.ts'
test('using practice rooms to select tactics never accesses the reference solution or the held playfield', () => {
  for (const z of [p.lab!.options[1], sky.air!.options[1]]) {
    const s = structuredClone(z)
    const before = testTransfer(s)
    if ('law' in s)
      for (const r of s.routes)
        Object.defineProperty(r, 'plan', {
          get() {
            throw Error('used reference plan')
          },
        })
    else
      for (const r of s.rooms)
        Object.defineProperty(r, 'witness', {
          get() {
            throw Error('used solution')
          },
        })
    const result = testTransfer(s)
    assert.deepEqual(before, result)
    assert(result.before <= 18 && result.after <= 18)
    const newSample = structuredClone(z)
    if ('law' in newSample) newSample.routes[0].gates = [[466, 241]]
    else newSample.rooms[0].hero = 6
    const changed = testTransfer(newSample)
    assert.deepEqual(changed.folds[0].training, before.folds[0].training)
    for (const f of result.folds) {
      assert(!f.practice.includes(f.held))
      assert.equal(f.attempts.length, 6)
      assert.equal(f.training[result.policies.indexOf(f.champion)], Math.max(...f.training))
    }
  }
})
