// Claude API provider (official @anthropic-ai/sdk).
// Credentials: ANTHROPIC_API_KEY, or a profile from `ant auth login`; the
// zero-argument client resolves either.
//
// Defaults: claude-opus-5-5, adaptive thinking (always on for this model),
// effort set explicitly, streaming, JSON-schema constrained output, and the
// server-side refusal fallback ("fallbacks": "default") so a policy decline is
// retried on a fallback model inside the same call.
import Anthropic from '@anthropic-ai/sdk';

// USD per million tokens; keep in sync with the pricing page.
const PRICES = {
  'claude-opus-5-5': { in: 4, out: 20 },
  'claude-sonnet-5-5': { in: 2, out: 10 },
  'claude-haiku-5-5': { in: 0.1, out: 0.5 },
  'claude-fable-5-2': { in: 8, out: 40 },
};

export function createAnthropicProvider({ model = 'claude-opus-5-5', effort = 'medium', maxTokens = 32000 } = {}) {
  const client = new Anthropic({ maxRetries: 4 });
  const price = PRICES[model] || PRICES['claude-opus-5-5'];

  return {
    name: 'anthropic',
    model,
    currency: 'USD',
    typicalCallCost: 0.25,
    // the effort one step below `from` (default: this provider's)
    lowerEffort(from = effort) {
      const order = ['low', 'medium', 'high', 'max'];
      const i = order.indexOf(from);
      return i < 0 ? 'medium' : order[Math.max(0, i - 1)];
    },
    async json({ system, prompt, schema, effort: callEffort }) {
      let message;
      try {
        const stream = client.beta.messages.stream({
          model,
          max_tokens: maxTokens,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          thinking: { type: 'adaptive' },
          output_config: { effort: callEffort || effort, format: { type: 'json_schema', schema } },
          system,
          messages: [{ role: 'user', content: prompt }],
        });
        message = await stream.finalMessage();
      } catch (error) {
        if (error instanceof Anthropic.AuthenticationError) {
          throw new Error('Claude API: no valid credentials (run `ant auth login` or set ANTHROPIC_API_KEY)');
        } else if (error instanceof Anthropic.RateLimitError) {
          throw new Error('Claude API: rate limited after retries; lower --concurrency or try later');
        } else if (error instanceof Anthropic.APIError) {
          throw new Error(`Claude API error ${error.status}: ${error.message}`);
        }
        throw error;
      }
      const u = message.usage;
      const inputTokens = (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
      const usd = ((u.input_tokens || 0) * price.in
        + (u.cache_creation_input_tokens || 0) * price.in * 1.25
        + (u.cache_read_input_tokens || 0) * price.in * 0.1
        + (u.output_tokens || 0) * price.out) / 1e6;
      const usage = { inputTokens, outputTokens: u.output_tokens || 0, cost: usd, currency: 'USD' };
      // a declined or cut answer was still billed: carry its cost on the error so ledgers count it
      if (message.stop_reason === 'refusal') {
        throw Object.assign(new Error(`Claude declined (${message.stop_details?.category ?? 'unspecified'})`), { usage });
      }
      if (message.stop_reason === 'max_tokens') {
        throw Object.assign(new Error('Claude output hit max_tokens; raise maxTokens'), { usage });
      }
      const text = message.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      let data;
      try { data = JSON.parse(text); } catch (e) { throw Object.assign(new Error(`Claude answer is not valid JSON: ${e.message}`), { usage }); }
      return {
        data,
        usage,
        model: message.model,
      };
    },
  };
}
