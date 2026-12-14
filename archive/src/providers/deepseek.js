// DeepSeek provider (official API, OpenAI-format Chat Completions over fetch).
//
// Credentials: DEEPSEEK_API_KEY. Base URL: DEEPSEEK_BASE_URL (default
// https://api.deepseek.com). Behind an HTTP(S) proxy, start Node with
// NODE_USE_ENV_PROXY=1 so fetch honours HTTPS_PROXY.
//
// Structured output: DeepSeek's JSON mode guarantees valid JSON, not a schema,
// so the schema and an example go into the system prompt and every answer is
// checked against the schema; a mismatch is sent back once for correction.
//
// Cost: computed from the usage block with the official price table
// (per 1M tokens, cache hit / cache miss / output). Off-peak is half price;
// peak is Mon-Fri 09:00-12:00 and 14:00-18:00 Beijing time. Chinese public
// holidays are off-peak but are not known here, so they are billed as peak in
// the ledger (an overestimate). balance() reads the real account balance so a
// run can be reconciled against what was actually deducted.
import { checkSchema, exampleFromSchema, extractJson, closeAndHoist } from './json.js';

// Keep in sync with https://api-docs.deepseek.com/quick_start/pricing (peak rates).
export const PRICES = {
  CNY: {
    'deepseek-flash': { hit: 0.04, miss: 2, out: 8 },
    'deepseek-v4-pro': { hit: 0.3, miss: 9, out: 27 },
  },
  USD: {
    'deepseek-flash': { hit: 0.006, miss: 0.3, out: 1.2 },
    'deepseek-v4-pro': { hit: 0.044, miss: 1.32, out: 3.96 },
  },
};
const ALIASES = { 'deepseek-v4-flash': 'deepseek-flash', 'deepseek-v4-flash-vision-exp': 'deepseek-flash' };
const EFFORTS = new Set(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']);
const RETRY_STATUS = new Set([429, 500, 502, 503, 504]);

// Beijing time (UTC+8, no DST): weekdays 09:00-12:00 and 14:00-18:00.
export function isPeak(date = new Date()) {
  const bj = new Date(date.getTime() + 8 * 3600e3);
  const day = bj.getUTCDay();
  if (day === 0 || day === 6) return false;
  const m = bj.getUTCHours() * 60 + bj.getUTCMinutes();
  return (m >= 540 && m < 720) || (m >= 840 && m < 1080);
}

export function costOf(usage, { model, currency = 'CNY', peak = true }) {
  const table = PRICES[currency] || PRICES.CNY;
  const p = table[ALIASES[model] || model] || table['deepseek-v4-pro']; // unknown model: price as the dearer one
  const f = peak ? 1 : 0.5;
  const hit = usage.prompt_cache_hit_tokens ?? usage.prompt_tokens_details?.cached_tokens ?? 0;
  const miss = usage.prompt_cache_miss_tokens ?? Math.max(0, (usage.prompt_tokens || 0) - hit);
  return (hit * p.hit + miss * p.miss + (usage.completion_tokens || 0) * p.out) * f / 1e6;
}

class DeepSeekError extends Error {
  constructor(message, { status, retryable = false, fatal = false } = {}) {
    super(message);
    this.status = status;
    this.retryable = retryable;
    this.fatal = fatal; // the loop stops at once instead of retrying next iteration
  }
}

function errorFor(status, detail) {
  const d = detail ? `: ${detail}` : '';
  switch (status) {
    case 401: return new DeepSeekError(`DeepSeek 401 authentication failed (check DEEPSEEK_API_KEY)${d}`, { status, fatal: true });
    case 402: return new DeepSeekError(`DeepSeek 402 insufficient balance; top up and rerun${d}`, { status, fatal: true });
    case 400: return new DeepSeekError(`DeepSeek 400 invalid request format${d}`, { status });
    case 422: return new DeepSeekError(`DeepSeek 422 invalid parameters${d}`, { status });
    case 429: return new DeepSeekError(`DeepSeek 429 rate limit reached after retries${d}`, { status });
    default: return new DeepSeekError(`DeepSeek HTTP ${status}${d}`, { status });
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createDeepSeekProvider({
  model = 'deepseek-flash',
  effort = 'high',
  maxTokens = 64000,
  currency = process.env.DEEPSEEK_CURRENCY || 'CNY',
  apiKey = process.env.DEEPSEEK_API_KEY,
  baseURL = process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com',
  maxRetries = 4,
  schemaRetries = 1,
  timeoutMs = 10 * 60 * 1000,
  retryBaseMs = 1000,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (!EFFORTS.has(effort)) throw new Error(`DeepSeek effort must be one of ${[...EFFORTS].join(', ')}`);
  if (!PRICES[currency]) throw new Error(`DEEPSEEK_CURRENCY must be CNY or USD, got ${currency}`);
  const root = baseURL.replace(/\/+$/, '');
  let priceCurrency = currency;

  function headers() {
    if (!apiKey) throw new DeepSeekError('DeepSeek: no API key (set DEEPSEEK_API_KEY)', { fatal: true });
    return { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` };
  }

  async function readStream(res) {
    const decoder = new TextDecoder();
    let buf = '';
    const out = { content: '', reasoning: '', finish: null, usage: null, model: null };
    for await (const chunk of res.body) {
      buf += decoder.decode(chunk, { stream: true });
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line.startsWith('data:')) continue; // blank lines and ": keep-alive" comments
        const payload = line.slice(5).trim();
        if (payload === '[DONE]') return out;
        const ev = JSON.parse(payload);
        if (ev.error) throw new DeepSeekError(`DeepSeek stream error: ${ev.error.message || JSON.stringify(ev.error)}`, { retryable: true });
        out.model = ev.model || out.model;
        const ch = ev.choices?.[0];
        if (ch?.delta?.content) out.content += ch.delta.content;
        if (ch?.delta?.reasoning_content) out.reasoning += ch.delta.reasoning_content;
        if (ch?.finish_reason) out.finish = ch.finish_reason;
        if (ev.usage) out.usage = ev.usage;
      }
    }
    if (!out.finish) throw new DeepSeekError('DeepSeek stream ended before the answer finished', { retryable: true });
    return out;
  }

  // One completion with transport-level retries (429/5xx/network/interrupted).
  async function complete(messages, callEffort = effort, callMax = maxTokens) {
    const body = {
      model,
      messages,
      stream: true,
      stream_options: { include_usage: true },
      response_format: { type: 'json_object' },
      max_tokens: callMax,
      reasoning_effort: callEffort,
    };
    for (let attempt = 0; ; attempt++) {
      const backoff = retryBaseMs * 2 ** attempt * (0.75 + Math.random() * 0.5);
      const startedAt = new Date();
      let res;
      try {
        // a long answer streams for longer (about 200 tokens/s): 8 ms per token of the limit
        res = await fetchImpl(`${root}/chat/completions`, {
          method: 'POST', headers: headers(), body: JSON.stringify(body), signal: AbortSignal.timeout(Math.max(timeoutMs, callMax * 8)),
        });
      } catch (e) {
        if (e instanceof DeepSeekError) throw e;
        if (attempt < maxRetries) { await sleep(backoff); continue; }
        throw new DeepSeekError(`DeepSeek network error: ${e.cause?.code || e.message}`);
      }
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        let detail = text.slice(0, 300);
        try { detail = JSON.parse(text).error?.message || detail; } catch { /* plain text */ }
        if (RETRY_STATUS.has(res.status) && attempt < maxRetries) {
          const ra = Number(res.headers.get('retry-after'));
          await sleep(Number.isFinite(ra) && ra > 0 ? ra * 1000 : backoff);
          continue;
        }
        throw errorFor(res.status, detail);
      }
      let out;
      try {
        out = await readStream(res);
      } catch (e) {
        // anything the runtime throws while reading (a dropped connection is a TypeError
        // "terminated", a cut line a SyntaxError, a timeout) is transport, worth a retry
        const retryable = e.retryable || !(e instanceof DeepSeekError);
        if (retryable && attempt < maxRetries) { await sleep(backoff); continue; }
        throw e instanceof DeepSeekError ? e : new DeepSeekError(`DeepSeek stream failed: ${e.message}`);
      }
      if (['insufficient_system_resource', 'aborted'].includes(out.finish) && attempt < maxRetries) {
        await sleep(backoff);
        continue;
      }
      out.peak = isPeak(startedAt) || isPeak(new Date());
      return out;
    }
  }

  return {
    name: 'deepseek',
    model,
    get currency() { return priceCurrency; },
    // The effort one step below `from` (default: this provider's). DeepSeek has
    // three real levels: minimal/low -> low, medium/high/xhigh -> high, max -> max,
    // so "medium" after high would change nothing.
    lowerEffort(from = effort) {
      const real = { none: 'none', minimal: 'low', low: 'low', medium: 'high', high: 'high', xhigh: 'high', max: 'max' }[from] || 'high';
      return { max: 'high', high: 'low', low: 'low', none: 'none' }[real];
    },
    // First-call guess for the budget check, before any real cost is known.
    get typicalCallCost() { return priceCurrency === 'USD' ? 0.01 : 0.05; },

    // effort, maxTokens: this call only (e.g. lower effort after an answer was cut;
    // a larger output limit for a long answer). The API allows up to 384K output tokens.
    async json({ system, prompt, schema, effort: callEffort, maxTokens: callMaxTokens }) {
      if (callEffort !== undefined && !EFFORTS.has(callEffort)) throw new Error(`DeepSeek effort must be one of ${[...EFFORTS].join(', ')}`);
      const callMax = Math.min(384000, Math.max(1, Math.round(callMaxTokens || maxTokens)));
      const sys = `${system}

Output format: reply with one JSON object only (no prose, no code fences). It must conform to this JSON Schema:
${JSON.stringify(schema)}
Example json shape (placeholder values):
${JSON.stringify(exampleFromSchema(schema))}`;
      const messages = [{ role: 'system', content: sys }, { role: 'user', content: prompt }];
      const total = { inputTokens: 0, outputTokens: 0, cacheHitTokens: 0, reasoningTokens: 0, cost: 0, calls: 0, peak: false };
      let last = null;

      for (let round = 0; round <= schemaRetries; round++) {
        const out = await complete(messages, callEffort || effort, callMax);
        const u = out.usage || {};
        total.calls++;
        total.inputTokens += u.prompt_tokens || 0;
        total.outputTokens += u.completion_tokens || 0;
        total.cacheHitTokens += u.prompt_cache_hit_tokens || 0;
        total.reasoningTokens += u.completion_tokens_details?.reasoning_tokens || 0;
        total.cost += costOf(u, { model, currency: priceCurrency, peak: out.peak });
        total.peak ||= out.peak;
        last = out;

        // a cut or withheld answer was still generated and billed: carry its cost on the error
        const billed = (err) => Object.assign(err, { usage: { ...total, currency: priceCurrency } });
        if (out.finish === 'length') throw billed(new DeepSeekError(`DeepSeek output hit max_tokens (${callMax}); raise maxTokens`));
        if (out.finish === 'content_filter') throw billed(new DeepSeekError('DeepSeek withheld the answer (content_filter)'));

        let data = null;
        let problems;
        const text = out.content.trim();
        if (!text) problems = ['empty answer (JSON mode blanks out non-JSON output)'];
        else {
          try { data = JSON.parse(text); } catch {
            try { data = extractJson(text); } catch (e) {
              // a brace left open is mended here rather than by a whole new answer
              data = closeAndHoist(text, schema);
              if (data === null) problems = [`not valid JSON: ${e.message}`.slice(0, 400)];
            }
          }
          if (data !== null) problems = checkSchema(data, schema);
        }
        if (!problems.length) {
          return { data, usage: { ...total, currency: priceCurrency }, model: out.model || model };
        }
        if (round < schemaRetries) {
          messages.push({ role: 'assistant', content: out.content || '{}' });
          messages.push({ role: 'user', content: `That json does not match the schema: ${problems.slice(0, 8).join('; ')}. Reply again with the corrected JSON object only.` });
        } else {
          const err = new DeepSeekError(`DeepSeek answer does not match the schema: ${problems.slice(0, 5).join('; ')}`);
          err.usage = { ...total, currency: priceCurrency };
          err.raw = out.content; // the last answer as sent, for a look afterwards
          throw err;
        }
      }
      throw new Error(`unreachable (${last?.finish})`);
    },

    // Real account balance, for doctor and for reconciling a run's ledger.
    async balance() {
      const res = await fetchImpl(`${root}/user/balance`, { headers: headers(), signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw errorFor(res.status, (await res.text().catch(() => '')).slice(0, 200));
      const j = await res.json();
      const info = (j.balance_infos || []).find((b) => b.currency === priceCurrency) || j.balance_infos?.[0];
      if (info && PRICES[info.currency] && info.currency !== priceCurrency && !process.env.DEEPSEEK_CURRENCY) {
        priceCurrency = info.currency; // bill in the account's own currency
      }
      return { available: !!j.is_available, currency: info?.currency, total: Number(info?.total_balance ?? NaN) };
    },
  };
}
