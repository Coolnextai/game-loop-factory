// LLM providers behind one interface:
//   provider.json({ system, prompt, schema, label }) ->
//     { data, usage: { inputTokens, outputTokens, cost, currency }, model }
//   provider.currency, provider.typicalCallCost; optional provider.balance()
// Implementations:
//   anthropic  — Claude API with your key (or an `ant auth login` profile). The
//                default for unattended loops: pinned model, metered, parallel.
//   deepseek   — DeepSeek official API with DEEPSEEK_API_KEY (deepseek-flash /
//                deepseek-v4-pro); billed in CNY or USD from the price table.
//   claude-cli — your locally logged-in Claude Code CLI in headless mode.
//                Experimental; for interactive use on your own machine.
//   mock       — scripted answers for tests and offline demos.
import { createAnthropicProvider } from './anthropic.js';
import { createClaudeCliProvider } from './claude-cli.js';
import { createDeepSeekProvider } from './deepseek.js';
import { createMockProvider } from './mock.js';

export function createProvider(name, options = {}) {
  if (name === 'anthropic') return createAnthropicProvider(options);
  if (name === 'deepseek') return createDeepSeekProvider(options);
  if (name === 'claude-cli') return createClaudeCliProvider(options);
  if (name === 'mock') return createMockProvider(options);
  throw new Error(`unknown provider "${name}" (use deepseek | anthropic | claude-cli | mock)`);
}

export { extractJson } from './json.js';

// Which provider to use when --provider is not given: GLF_PROVIDER, else the
// first one with a key in the environment, else anthropic (which can also use
// an `ant auth login` profile).
export function defaultProviderName(env = process.env) {
  if (env.GLF_PROVIDER) return env.GLF_PROVIDER;
  if (env.DEEPSEEK_API_KEY && !env.ANTHROPIC_API_KEY) return 'deepseek';
  return 'anthropic';
}
