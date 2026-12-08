// Uses the Claude Code CLI already logged in on this machine, in headless
// print mode. EXPERIMENTAL and meant for interactive use on your own computer:
// model version and limits follow your CLI account, calls are not parallel,
// and token accounting is whatever the CLI reports.
import { spawn } from 'node:child_process';
import { extractJson } from './json.js';

export function createClaudeCliProvider({ command = 'claude', timeoutMs = 600000 } = {}) {
  return {
    name: 'claude-cli',
    model: 'claude-cli (account default)',
    currency: 'USD',
    typicalCallCost: 0.25,
    json({ system, prompt, schema }) {
      const full = `${system}\n\n${prompt}\n\nReply with ONLY one JSON object matching this JSON Schema, no prose:\n${JSON.stringify(schema)}`;
      return new Promise((resolve, reject) => {
        const child = spawn(command, ['-p', '--output-format', 'json'], { stdio: ['pipe', 'pipe', 'pipe'] });
        let out = '';
        let err = '';
        const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('claude CLI timed out')); }, timeoutMs);
        child.stdout.on('data', (d) => { out += d; });
        child.stderr.on('data', (d) => { err += d; });
        child.on('error', (e) => { clearTimeout(timer); reject(new Error(`cannot start "${command}": ${e.message}`)); });
        child.on('close', (code) => {
          clearTimeout(timer);
          if (code !== 0) return reject(new Error(`claude CLI exited ${code}: ${err.slice(0, 300)}`));
          try {
            const envelope = JSON.parse(out);
            const data = extractJson(String(envelope.result ?? ''));
            resolve({
              data,
              usage: {
                inputTokens: envelope.usage?.input_tokens ?? 0,
                outputTokens: envelope.usage?.output_tokens ?? 0,
                cost: envelope.total_cost_usd ?? 0,
                currency: 'USD',
              },
              model: 'claude-cli',
            });
          } catch (e) {
            reject(new Error(`could not parse claude CLI output: ${e.message}`));
          }
        });
        child.stdin.end(full);
      });
    },
  };
}
