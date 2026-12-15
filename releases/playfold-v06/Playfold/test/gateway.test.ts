import test from 'node:test'
import assert from 'node:assert/strict'
import { payload, generate, translate } from '../server/astra.ts'
import { proposal } from '../src/core/producer.ts'
import { ruleSeeds } from '../src/core/logic.ts'

const t = proposal('只把能量池设为共享。', 'rally')
const base = {
  title: '两条路',
  reply: '调整能量使用。',
  hypothesis: '在两种近路前做出不同选择。',
  risk: '近路可能始终占优。',
  unmet: [],
  rules: null,
  edits: [
    {
      op: 'effects',
      effectList: [...t.base.effects, 'shared'],
      value: null,
      island: null,
      offsetX: null,
      offsetY: null,
    },
  ],
}
const fake =
  (data: unknown, status = 200): typeof fetch =>
  async () =>
    new Response(JSON.stringify(data), { status })
const ok = (response: unknown) => ({
  status: 'completed',
  output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(response) }] }],
  usage: { total_tokens: 456 },
})
const signal = new AbortController().signal
test('Astra adapter builds a bounded request; a valid simulated structured response produces a typed candidate', async () => {
  let calls = 0
  const inspect: typeof fetch = async (url, init) => {
    calls++
    assert.equal(url, 'https://api.openai.com/v1/responses')
    const body = JSON.parse(String(init?.body))
    assert.equal(body.model, 'gpt-6.3-astra')
    assert.equal(body.store, false)
    assert.equal(body.text.format.type, 'json_schema')
    assert.equal(body.text.format.strict, true)
    assert.equal(body.max_output_tokens, 1800)
    assert(!body.input.includes('NOT_A_REAL_KEY'))
    return new Response(JSON.stringify(ok(base)))
  }
  const res = await generate(t, 'NOT_A_REAL_KEY', 1800, signal, inspect)
  assert.equal(calls, 1)
  assert(res.idea?.spec.effects.includes('shared'))
  assert.equal(res.tokens, 456)
  assert.equal(t.base.effects.includes('shared'), false)
})
test('unsupported operations, locked edits and malformed structures are rejected atomically', () => {
  assert.throws(() => translate({ ...t, locks: ['effects'] }, base), /锁定/)
  assert.throws(() => translate(t, { ...base, command: 'bad' }))
  for (const edit of [
    { op: 'speed', value: 999, effectList: [] },
    { op: 'run', value: 'script', effectList: [] },
    { op: 'effects', effectList: ['glide'] },
    { op: 'offset', island: 2, offsetX: 1, offsetY: 0 },
  ]) {
    assert.throws(() => translate(t, { ...base, edits: [{ ...base.edits[0], ...edit }] }))
  }
  assert.throws(() => translate(t, { ...base, edits: [...base.edits, ...base.edits] }))
  assert.throws(() => translate(t, { ...base, rules: [ruleSeeds.grow] }))
  const withRule = translate(t, { ...base, rules: [ruleSeeds.rally] })
  assert.equal(withRule.idea?.spec.rules.length, 1)
  assert.throws(() => payload(t, 8000))
})
test('API failures, incomplete output, refusal and missing credentials never fabricate a result', async () => {
  await assert.rejects(() => generate(t, '', 1400, signal, fake(ok(base))), /未配置/)
  await assert.rejects(() => generate(t, 'x', 1400, signal, fake({}, 401)), /无效/)
  await assert.rejects(() => generate(t, 'x', 1400, signal, fake({}, 429)), /额度/)
  await assert.rejects(() => generate(t, 'x', 1400, signal, fake({ status: 'incomplete' })), /未完成/)
  await assert.rejects(
    () =>
      generate(
        t,
        'x',
        1400,
        signal,
        fake({ status: 'completed', output: [{ type: 'message', content: [{ type: 'refusal' }] }] }),
      ),
    /拒绝/,
  )
  await assert.rejects(() => generate(t, 'x', 1400, signal, fake(ok({ bad: 'result' }))))
})
test('the model cannot attach arbitrary text to a locked island or change music by smuggling an extra key', () => {
  const j = proposal('调整第二座岛', 'jump')
  const result = {
    ...base,
    edits: [{ op: 'offset', island: 2, offsetX: 22, offsetY: 10, effectList: [], value: null }],
  }
  assert.equal(translate(j, result).idea?.spec.offsets[1].x, 22)
  assert.throws(() => translate({ ...j, locks: ['seed'] }, result))
  assert.throws(() => translate(j, { ...result, edits: [{ ...result.edits[0], music: 'bells' }] }))
  assert.throws(() => translate(j, { ...result, edits: [{ ...result.edits[0], island: 24 }] }))
})
