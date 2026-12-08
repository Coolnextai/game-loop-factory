// LLM providers behind one interface:
//   provider.json({ system, prompt, schema, label }) ->
//     { data, usage: { inputTokens, outputTokens, usd }, model }
// Implementations:
//   anthropic  — Claude API with your key (or an `ant auth login` profile). The
//                default for unattended loops: pinned model, metered, parallel.
//   claude-cli — your locally logged-in Claude Code CLI in headless mode.
//                Experimental; for interactive use on your own machine.
//   mock       — scripted answers for tests and offline demos.
import { createAnthropicProvider } from './anthropic.js';
import { createClaudeCliProvider } from './claude-cli.js';
import { createMockProvider } from './mock.js';

export function createProvider(name, options = {}) {
  if (name === 'anthropic') return createAnthropicProvider(options);
  if (name === 'claude-cli') return createClaudeCliProvider(options);
  if (name === 'mock') return createMockProvider(options);
  throw new Error(`unknown provider "${name}" (use anthropic | claude-cli | mock)`);
}

export { extractJson } from './json.js';
