// M1-5: `glf mcp` speaks MCP (JSON-RPC 2.0 over stdio) so Claude Code, Codex or
// another agent can drive a project. Tested end to end through a real child
// process: stdout must carry protocol messages only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeProject } from './helpers.js';
import { checkArgs } from '../src/mcp/server.js';

const GLF = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin', 'glf.js');

function startServer(projectDir) {
  const child = spawn(process.execPath, [GLF, 'mcp', '--project', projectDir], { stdio: ['pipe', 'pipe', 'pipe'] });
  const waiting = new Map();
  const stdoutLines = [];
  let buf = '';
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d; });
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      stdoutLines.push(line);
      const msg = JSON.parse(line); // throws if anything but JSON reaches stdout
      waiting.get(msg.id)?.(msg);
      waiting.delete(msg.id);
    }
  });
  let next = 1;
  const request = (method, params) => new Promise((resolve) => {
    const id = next++;
    waiting.set(id, resolve);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
  });
  const notify = (method, params) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method, params })}\n`);
  const raw = (line, id) => new Promise((resolve) => { waiting.set(id, resolve); child.stdin.write(`${line}\n`); });
  const call = async (name, args = {}) => {
    const res = await request('tools/call', { name, arguments: args });
    assert.ok(res.result, JSON.stringify(res));
    const body = res.result.content[0].text;
    let data = body;
    try { data = JSON.parse(body); } catch { /* plain text */ }
    return { isError: !!res.result.isError, data };
  };
  const close = () => new Promise((resolve) => { child.once('exit', resolve); child.stdin.end(); });
  return { request, notify, raw, call, close, stdoutLines, stderr: () => stderr };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('mcp: argument checks follow the tool schemas', () => {
  const schema = { type: 'object', properties: { n: { type: 'integer', minimum: 1 }, tag: { type: 'string', pattern: '^glf/v[0-9]+$' } }, required: ['tag'], additionalProperties: false };
  assert.deepEqual(checkArgs(schema, { tag: 'glf/v2', n: 3 }), []);
  assert.deepEqual(checkArgs(schema, { n: 1.5, tag: '../x', extra: 1 }), ['n must be integer', 'tag must match ^glf/v[0-9]+$', 'unknown argument extra']);
  assert.deepEqual(checkArgs(schema, {}), ['tag is required']);
});

test('mcp: handshake, tools, eval, a background loop and its report', { timeout: 120000 }, async () => {
  const project = await makeProject();
  const s = startServer(project.root);
  try {
    const init = await s.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '0' } });
    assert.equal(init.result.protocolVersion, '2025-06-18');
    assert.equal(init.result.serverInfo.name, 'glf');
    assert.ok(init.result.capabilities.tools);
    s.notify('notifications/initialized');
    const odd = await s.request('initialize', { protocolVersion: '1999-01-01' });
    assert.match(odd.result.protocolVersion, /^20\d\d-/);

    const list = await s.request('tools/list', {});
    const names = list.result.tools.map((t) => t.name);
    for (const n of ['glf_status', 'glf_eval', 'glf_judge_edits', 'glf_loop_start', 'glf_loop_status', 'glf_loop_stop', 'glf_report', 'glf_history', 'glf_baseline', 'glf_rollback', 'glf_rate_summary']) assert.ok(names.includes(n), n);
    for (const t of list.result.tools) assert.equal(t.inputSchema.type, 'object');
    assert.ok(!names.some((n) => /heldout/.test(n)), 'held-out seeds are not offered to agents');

    assert.equal((await s.request('ping')).result && true, true);
    assert.equal((await s.request('nope/method')).error.code, -32601);
    assert.equal((await s.request('tools/call', { name: 'nope' })).error.code, -32602);
    assert.equal((await s.raw('{"jsonrpc":"2.0","id":99,', null)).error.code, -32700);

    const status = await s.call('glf_status');
    assert.equal(status.isError, false);
    assert.equal(status.data.params.cells_required, project.params.cells_required);
    assert.equal(status.data.loopRunning, null);

    const ev = await s.call('glf_eval');
    assert.ok(ev.data.loss > 0);
    assert.ok(ev.data.targets.length >= 3 && ev.data.guardrails.length >= 1);

    // refusals the agent should see as tool errors, not crashes
    assert.match((await s.call('glf_loop_start', { improver: 'llm', provider: 'mock' })).data, /budget/);
    assert.match((await s.call('glf_loop_start', { iterations: 0 })).data, /iterations must be >= 1/);
    assert.match((await s.call('glf_rollback', { tag: '; rm -rf /' })).data, /must match/);
    assert.match((await s.call('glf_report')).data, /no finished runs/);
    assert.match((await s.call('glf_loop_stop')).data, /no loop is running/);

    const start = await s.call('glf_loop_start', { iterations: 3, improver: 'rule' });
    assert.equal(start.isError, false, JSON.stringify(start.data));
    assert.equal(start.data.started, true);
    // start returns once the loop holds its lock, so a second start is refused
    assert.match((await s.call('glf_loop_start', { iterations: 1 })).data, /already running/);
    let st;
    for (let i = 0; i < 400; i++) {
      st = (await s.call('glf_loop_status')).data;
      if (!st.running && st.finished) break;
      await sleep(200);
    }
    assert.equal(st.finished, true, JSON.stringify(st));
    assert.equal(st.rounds.length, 3);

    const rep = await s.call('glf_report');
    assert.equal(rep.isError, false, JSON.stringify(rep.data));
    assert.equal(rep.data.rounds, 3);
    assert.equal(rep.data.stopReason, 'iteration limit reached');
    assert.ok(rep.data.loss.devFinal <= rep.data.loss.devInitial);
    assert.ok(existsSync(path.join(project.root, rep.data.reportHtml)));
    assert.equal((await s.call('glf_report', { runId: rep.data.runId })).data.runId, rep.data.runId);

    const hist = await s.call('glf_history');
    assert.equal(hist.data.length, rep.data.accepted);
    for (const h of hist.data) assert.match(h.tag, /^glf\/v\d+$/);

    // an agent's own edit goes through the judge
    assert.match((await s.call('glf_judge_edits')).data, /no uncommitted edits/);
    const paramsFile = path.join(project.root, 'params.json');
    const cur = JSON.parse(await readFile(paramsFile, 'utf8'));
    await writeFile(paramsFile, JSON.stringify({ ...cur, player_hp: 9, invuln_ticks: 90 }));
    const gamed = await s.call('glf_judge_edits', { commit: true, message: 'tanky player' });
    assert.equal(gamed.isError, false, JSON.stringify(gamed.data));
    assert.equal(gamed.data.accept, false);
    assert.ok(gamed.data.guardrailFailures.length > 0);
    assert.equal(gamed.data.committed, false);
    await writeFile(paramsFile, `${JSON.stringify(cur, null, 2)}\n`);

    const rs = await s.call('glf_rate_summary');
    assert.equal(rs.isError, false);
    assert.deepEqual(rs.data.builds, []);
  } finally {
    await s.close();
  }
  for (const line of s.stdoutLines) assert.doesNotThrow(() => JSON.parse(line));
  assert.match(s.stderr(), /glf mcp: serving/);
});
