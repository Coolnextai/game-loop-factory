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

// Which provider to use when --provider is not given: GLF_PROVIDER, else
// DeepSeek when its key is set (the only provider run on the real API so far),
// else anthropic (a key, or an `ant auth login` profile).
export function defaultProviderName(env = process.env) {
  if (env.GLF_PROVIDER) return env.GLF_PROVIDER;
  if (env.DEEPSEEK_API_KEY) return 'deepseek';
  return 'anthropic';
}

// An error that no retry can fix (no key, a wrong key, no balance): the Chinese
// sentence to show instead, or null for an error worth another try.
export function accessError(e) {
  const m = String(e?.message || e);
  if (e?.status === 402 || /insufficient balance/i.test(m)) return '模型账户余额不足：充值后再试';
  if (e?.status === 401 || e?.status === 403 || /authentication|api[ _-]?key|unauthori[sz]ed|permission denied|credentials/i.test(m)) {
    return '没有可用的模型 key：设 DEEPSEEK_API_KEY（DeepSeek）或 ANTHROPIC_API_KEY（Claude，或用 ant auth login 登录）后再许愿；'
      + '只想离线看流程，加 --fake。glf doctor 可以检查 key 是否可用。（原始错误：' + m.slice(0, 160) + '）';
  }
  return null;
}
