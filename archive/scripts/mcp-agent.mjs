// A minimal MCP agent: one natural-language instruction, DeepSeek with tool
// calling, glf's tools over `glf mcp` (stdio). It stands in for Claude Code or
// Codex when checking "one sentence -> run the loop -> read the report ->
// explain", and shows what any MCP client sees. No dependencies.
//
//   NODE_USE_ENV_PROXY=1 DEEPSEEK_API_KEY=... node scripts/mcp-agent.mjs <project> "<instruction>" [--model deepseek-flash] [--steps 30]
//
// Prints each tool call and the final answer; writes the full transcript to
// <project>/.glf/mcp/agent-<ts>.json.
import { spawn } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { costOf, isPeak } from '../src/providers/deepseek.js';

const GLF = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'glf.js');
const argv = process.argv.slice(2);
const flag = (name, dflt) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv.splice(i, 2)[1] : dflt; };
const model = flag('model', 'deepseek-flash');
const maxSteps = Number(flag('steps', 30));
const [projectDir, instruction] = argv;
if (!projectDir || !instruction) {
  console.error('usage: node scripts/mcp-agent.mjs <project> "<instruction>" [--model deepseek-flash] [--steps 30]');
  process.exit(1);
}
const key = process.env.DEEPSEEK_API_KEY;
if (!key) { console.error('DEEPSEEK_API_KEY is not set'); process.exit(1); }
const baseURL = process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com';

// ------------------------------------------------------------ MCP client
const server = spawn(process.execPath, [GLF, 'mcp', '--project', path.resolve(projectDir)], { stdio: ['pipe', 'pipe', 'inherit'] });
const pending = new Map();
let buf = '';
let nextId = 1;
server.stdout.on('data', (d) => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const msg = JSON.parse(buf.slice(0, i));
    buf = buf.slice(i + 1);
    pending.get(msg.id)?.(msg);
    pending.delete(msg.id);
  }
});
const rpc = (method, params) => new Promise((resolve, reject) => {
  const id = nextId++;
  pending.set(id, (m) => (m.error ? reject(new Error(m.error.message)) : resolve(m.result)));
  server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
});

const init = await rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'glf-mcp-agent', version: '0.1.0' } });
server.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
const { tools } = await rpc('tools/list', {});

// ------------------------------------------------------------ agent loop
const messages = [
  {
    role: 'system',
    content: `你是用户电脑上的编程助手（类似 Claude Code）。用户通过 MCP 接入了 glf 工具，用来自动调一个网页游戏。\n${init.instructions}\n循环在后台运行；查进度时不要一秒查一次，每次查询之间可以先做别的事。最后用中文、用普通人能懂的话回答用户。`,
  },
  { role: 'user', content: instruction },
];
const fnTools = tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.inputSchema } }));
const peak = isPeak();
const spend = { calls: 0, cost: 0, inTok: 0, outTok: 0 };
const log = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function chat() {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${baseURL}/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, messages, tools: fnTools, max_tokens: 8000 }),
      signal: AbortSignal.timeout(300000),
    });
    if ((res.status === 429 || res.status >= 500) && attempt < 3) { await sleep(2000 * 2 ** attempt); continue; }
    if (!res.ok) throw new Error(`DeepSeek HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
    const data = await res.json();
    spend.calls++;
    spend.cost += costOf(data.usage, { model, currency: 'CNY', peak });
    spend.inTok += data.usage.prompt_tokens;
    spend.outTok += data.usage.completion_tokens;
    return data.choices[0];
  }
}

let answer = null;
let lastPoll = 0;
for (let step = 0; step < maxSteps; step++) {
  const choice = await chat();
  const m = choice.message;
  // thinking models need their reasoning passed back within a tool-calling turn
  messages.push({ role: 'assistant', content: m.content || '', ...(m.reasoning_content ? { reasoning_content: m.reasoning_content } : {}), ...(m.tool_calls ? { tool_calls: m.tool_calls } : {}) });
  if (!m.tool_calls?.length) { answer = m.content; break; }
  for (const call of m.tool_calls) {
    let args = {};
    try { args = JSON.parse(call.function.arguments || '{}'); } catch { /* sent as is; the server reports it */ }
    if (call.function.name === 'glf_loop_status') {
      // pace status polls the way a person would (and a model left alone would not)
      const wait = 10000 - (Date.now() - lastPoll);
      if (wait > 0) await sleep(wait);
      lastPoll = Date.now();
    }
    const t0 = Date.now();
    const result = await rpc('tools/call', { name: call.function.name, arguments: args });
    const textOut = result.content.map((c) => c.text).join('\n');
    log.push({ step, tool: call.function.name, args, isError: !!result.isError, ms: Date.now() - t0, chars: textOut.length });
    console.log(`→ ${call.function.name} ${JSON.stringify(args)}${result.isError ? '  [error] ' + textOut.slice(0, 160) : ''}`);
    messages.push({ role: 'tool', tool_call_id: call.id, content: textOut.slice(0, 12000) });
  }
}
server.stdin.end();

console.log(`\n${answer ?? `(no answer within ${maxSteps} steps)`}`);
console.log(`\n[${spend.calls} model calls · ${spend.inTok} in / ${spend.outTok} out tokens · ¥${spend.cost.toFixed(4)}${peak ? '' : ' (off-peak)'} · model ${model}]`);
const out = path.join(path.resolve(projectDir), '.glf', 'mcp', `agent-${Date.now()}.json`);
await fs.mkdir(path.dirname(out), { recursive: true });
await fs.writeFile(out, JSON.stringify({ instruction, model, toolCalls: log, answer, spend, messages }, null, 1));
console.log(`transcript: ${out}`);
