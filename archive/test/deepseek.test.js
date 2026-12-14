import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createDeepSeekProvider, costOf, isPeak } from '../src/providers/deepseek.js';
import { createMockProvider } from '../src/providers/mock.js';
import { closeAndHoist } from '../src/providers/json.js';
import { runLoop } from '../src/producer/loop.js';
import { makeProject } from './helpers.js';

const SCHEMA = {
  type: 'object',
  properties: { answer: { type: 'integer' }, why: { type: 'string' } },
  required: ['answer', 'why'],
  additionalProperties: false,
};

// A fake DeepSeek: each request is answered by the next handler in `plan`.
async function fakeServer(plan) {
  const requests = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      requests.push({ url: req.url, auth: req.headers.authorization, body: body ? JSON.parse(body) : null });
      const step = plan[Math.min(requests.length - 1, plan.length - 1)];
      step(res);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  return { baseURL: `http://127.0.0.1:${port}`, requests, close: () => new Promise((r) => server.close(r)) };
}

const usage = { prompt_tokens: 1000, completion_tokens: 500, prompt_cache_hit_tokens: 600, prompt_cache_miss_tokens: 400, completion_tokens_details: { reasoning_tokens: 300 } };

function sse(content, { finish = 'stop', reasoning = 'thinking...', u = usage } = {}) {
  return (res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const chunk = (delta, extra = {}) => `data: ${JSON.stringify({ model: 'deepseek-flash', choices: [{ index: 0, delta, finish_reason: null }], usage: null, ...extra })}\n\n`;
    res.write(': keep-alive\n\n');
    res.write(chunk({ role: 'assistant', content: '', reasoning_content: reasoning }));
    const half = Math.floor(content.length / 2);
    res.write(chunk({ content: content.slice(0, half) }));
    res.write(chunk({ content: content.slice(half) }));
    res.write(`data: ${JSON.stringify({ model: 'deepseek-flash', choices: [{ index: 0, delta: { content: '' }, finish_reason: finish }], usage: u })}\n\n`);
    res.end('data: [DONE]\n\n');
  };
}
const status = (code, message) => (res) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: { message } })); };

const provider = (baseURL, extra = {}) => createDeepSeekProvider({ baseURL, apiKey: 'test-key', retryBaseMs: 1, currency: 'CNY', ...extra });

test('deepseek: price table and Beijing peak hours', () => {
  // Wed 2026-12-09 10:00 Beijing = 02:00 UTC (peak); 12:30 Beijing = 04:30 UTC (off-peak); Saturday off-peak.
  assert.equal(isPeak(new Date('2026-12-09T02:00:00Z')), true);
  assert.equal(isPeak(new Date('2026-12-09T04:30:00Z')), false);
  assert.equal(isPeak(new Date('2026-12-09T09:59:00Z')), true);
  assert.equal(isPeak(new Date('2026-12-12T02:00:00Z')), false);
  // flash peak CNY: 600*0.04 + 400*2 + 500*8 = 4824 per 1e6
  assert.ok(Math.abs(costOf(usage, { model: 'deepseek-flash', currency: 'CNY', peak: true }) - 0.004824) < 1e-12);
  assert.ok(Math.abs(costOf(usage, { model: 'deepseek-flash', currency: 'CNY', peak: false }) - 0.002412) < 1e-12);
  // pro peak USD: 600*0.044 + 400*1.32 + 500*3.96 = 2534.4 per 1e6
  assert.ok(Math.abs(costOf(usage, { model: 'deepseek-v4-pro', currency: 'USD', peak: true }) - 0.0025344) < 1e-12);
});

test('deepseek: streams JSON, sends JSON mode + effort, prices the usage', async () => {
  const srv = await fakeServer([sse('{"answer": 42, "why": "because"}')]);
  try {
    const p = provider(srv.baseURL, { effort: 'max' });
    const res = await p.json({ system: 'You answer.', prompt: 'q', schema: SCHEMA, maxTokens: 128000 });
    assert.deepEqual(res.data, { answer: 42, why: 'because' });
    assert.equal(res.usage.currency, 'CNY');
    assert.equal(res.usage.reasoningTokens, 300);
    assert.ok(res.usage.cost === 0.004824 || res.usage.cost === 0.002412);
    const body = srv.requests[0].body;
    assert.equal(srv.requests[0].auth, 'Bearer test-key');
    assert.deepEqual(body.response_format, { type: 'json_object' });
    assert.equal(body.reasoning_effort, 'max');
    assert.equal(body.max_tokens, 128000); // this call's limit, not the provider's 64000
    assert.equal(body.stream, true);
    assert.match(body.messages[0].content, /json/i); // JSON mode requires the word in the prompt
    assert.match(body.messages[0].content, /"answer":0/); // and an example
  } finally { await srv.close(); }
});

test('deepseek: one effort level lower is a level DeepSeek really has', () => {
  const p = provider('http://127.0.0.1:1');
  assert.equal(p.lowerEffort(), 'low'); // default high -> low ("medium" would map back to high)
  assert.equal(p.lowerEffort('medium'), 'low');
  assert.equal(p.lowerEffort('max'), 'high');
  assert.equal(p.lowerEffort('low'), 'low');
});

test('deepseek: a connection dropped in the middle of the stream is retried', async () => {
  const drop = (res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    res.write(`data: ${JSON.stringify({ model: 'deepseek-flash', choices: [{ index: 0, delta: { reasoning_content: 'hm' }, finish_reason: null }] })}\n\n`);
    setTimeout(() => res.socket.destroy(), 20);
  };
  const srv = await fakeServer([drop, sse('{"answer":7,"why":"again"}')]);
  try {
    const res = await provider(srv.baseURL).json({ system: 's', prompt: 'p', schema: SCHEMA });
    assert.equal(res.data.answer, 7);
    assert.equal(srv.requests.length, 2);
  } finally { await srv.close(); }
});

test('deepseek: retries 503, does not retry 402 and marks it fatal', async () => {
  const a = await fakeServer([status(503, 'busy'), sse('{"answer":1,"why":"x"}')]);
  try {
    const res = await provider(a.baseURL).json({ system: 's', prompt: 'p', schema: SCHEMA });
    assert.equal(res.data.answer, 1);
    assert.equal(a.requests.length, 2);
  } finally { await a.close(); }

  const b = await fakeServer([status(402, 'Insufficient Balance')]);
  try {
    await assert.rejects(provider(b.baseURL).json({ system: 's', prompt: 'p', schema: SCHEMA }), (e) => e.fatal && /402/.test(e.message));
    assert.equal(b.requests.length, 1);
  } finally { await b.close(); }
});

test('deepseek: schema mismatch or blank answer is sent back once; both calls are billed', async () => {
  const srv = await fakeServer([sse('{"answer":"forty-two"}'), sse('{"answer":42,"why":"fixed"}')]);
  try {
    const res = await provider(srv.baseURL).json({ system: 's', prompt: 'p', schema: SCHEMA });
    assert.equal(res.data.why, 'fixed');
    assert.equal(res.usage.calls, 2);
    assert.equal(res.usage.outputTokens, 1000);
    const second = srv.requests[1].body.messages;
    assert.equal(second.at(-2).role, 'assistant');
    assert.match(second.at(-1).content, /answer: expected integer/);
  } finally { await srv.close(); }

  const blank = await fakeServer([sse('   '), sse('   ')]);
  try {
    await assert.rejects(provider(blank.baseURL).json({ system: 's', prompt: 'p', schema: SCHEMA }), (e) => /empty answer/.test(e.message) && e.usage.calls === 2 && e.usage.cost > 0);
  } finally { await blank.close(); }
});

test('deepseek: real newlines inside a JSON string are repaired; a broken answer says where and is kept', async () => {
  const srv = await fakeServer([sse('{"answer":42,"why":"line one\nline two"}')]);
  try {
    const res = await provider(srv.baseURL).json({ system: 's', prompt: 'p', schema: SCHEMA });
    assert.equal(res.data.why, 'line one\nline two');
    assert.equal(res.usage.calls, 1);
  } finally { await srv.close(); }

  const broken = await fakeServer([sse('{"answer":42,"why":"a" "b"}'), sse('{"answer":42,"why":"a" "b"}')]);
  try {
    await assert.rejects(provider(broken.baseURL).json({ system: 's', prompt: 'p', schema: SCHEMA }),
      (e) => /not valid JSON: .+/.test(e.message) && e.raw === '{"answer":42,"why":"a" "b"}');
    assert.match(broken.requests[1].body.messages.at(-1).content, /not valid JSON: \S/);
  } finally { await broken.close(); }
});

test('json: a brace the answer left open is put back, without losing what came after it', () => {
  const schema = {
    type: 'object', required: ['logic_js', 'params_schema', 'params'],
    properties: { logic_js: { type: 'string' }, params_schema: { type: 'object' }, params: { type: 'object' }, notes: { type: 'string' } },
  };
  // a real break: params_schema wrapped its entries in "params", then never closed, so the values' "params" sat inside it
  const real = '{"logic_js":"a, b {","params_schema":{"params":{"speed":{"min":1,"max":9}},"params":{"speed":4},"notes":"one, \\"two\\""}';
  assert.deepEqual(closeAndHoist(real, schema), {
    logic_js: 'a, b {', params_schema: { params: { speed: { min: 1, max: 9 } } }, params: { speed: 4 }, notes: 'one, "two"',
  });
  // the closing brace missing at the very end
  assert.deepEqual(closeAndHoist('{"logic_js":"x","params_schema":{"k":1},"params":{"k":2}', schema),
    { logic_js: 'x', params_schema: { k: 1 }, params: { k: 2 } });
  // a required key that ended up one level down is moved back up
  assert.deepEqual(closeAndHoist('{"logic_js":"x","params_schema":{"k":1,"params":{"k":2}', schema),
    { logic_js: 'x', params_schema: { k: 1 }, params: { k: 2 } });
  // whole JSON, or a break of another kind, is not this repair's business
  assert.equal(closeAndHoist('{"logic_js":"x"}', schema), null);
  assert.equal(closeAndHoist('{"answer":42,"why":"a" "b"}', schema), null);
});

test('deepseek: output cut at max_tokens is an error, not a parse attempt', async () => {
  const srv = await fakeServer([sse('{"answer":4', { finish: 'length' })]);
  try {
    // the cut answer was billed: its cost travels on the error so ledgers count it
    await assert.rejects(provider(srv.baseURL).json({ system: 's', prompt: 'p', schema: SCHEMA }),
      (e) => /max_tokens/.test(e.message) && e.usage.calls === 1 && e.usage.outputTokens === 500 && e.usage.cost > 0);
    assert.equal(srv.requests.length, 1);
  } finally { await srv.close(); }
});

test('deepseek: balance() reads the account and follows its currency', async () => {
  const srv = await fakeServer([(res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ is_available: true, balance_infos: [{ currency: 'USD', total_balance: '12.50' }] })); }]);
  const saved = process.env.DEEPSEEK_CURRENCY;
  delete process.env.DEEPSEEK_CURRENCY;
  try {
    const p = provider(srv.baseURL);
    assert.equal(p.currency, 'CNY');
    const b = await p.balance();
    assert.deepEqual(b, { available: true, currency: 'USD', total: 12.5 });
    assert.equal(p.currency, 'USD');
    assert.equal(srv.requests[0].url, '/user/balance');
  } finally {
    if (saved !== undefined) process.env.DEEPSEEK_CURRENCY = saved;
    await srv.close();
  }
});

test('loop: a fatal provider error stops the run at once, failed-call cost is still booked', async () => {
  const project = await makeProject();
  const fatal = Object.assign(new Error('DeepSeek 402 insufficient balance'), { fatal: true, usage: { cost: 0.01, currency: 'CNY' } });
  const p = createMockProvider({ script: [fatal], currency: 'CNY', costPerCall: 0.01 });
  const { summary } = await runLoop(project, { improver: 'llm', providerInstance: p, iterations: 10 });
  assert.match(summary.stopReason, /402/);
  assert.equal(summary.iterations, 1);
  assert.equal(summary.cost.currency, 'CNY');
  assert.equal(summary.cost.amount, 0.01);
});
