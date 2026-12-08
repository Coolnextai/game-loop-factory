// LLM improver: proposes param changes from the public report.
// It never sees evaluator code, seeds, per-run data or held-out results.
// Every proposal carries predictions so the improver can be scored later
// ("改进器记分卡": acceptance rate + prediction accuracy).

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    changes: {
      type: 'array',
      items: {
        type: 'object',
        properties: { param: { type: 'string' }, value: { type: 'integer' } },
        required: ['param', 'value'],
        additionalProperties: false,
      },
    },
    rationale: { type: 'string' },
    predictions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          metric: { type: 'string' },
          direction: { type: 'string', enum: ['up', 'down', 'same'] },
        },
        required: ['metric', 'direction'],
        additionalProperties: false,
      },
    },
  },
  required: ['changes', 'rationale', 'predictions'],
  additionalProperties: false,
};

const SYSTEM = [
  'You tune a small browser game by proposing parameter changes.',
  'An independent evaluator scores each proposal by having scripted bots play it; you only see its aggregate report.',
  'Goals come from the brief and are ranked: when they conflict, the earlier goal wins.',
  'Propose 1 to 3 parameter changes per turn, inside the allowed ranges, never touching locked parameters.',
  'Prefer changes whose effect you can explain from the game rules. Use the history: do not repeat a rejected change.',
  'For each target metric you expect to move, predict its direction (up, down or same).',
].join(' ');

function section(title, body) {
  return `## ${title}\n${body}\n`;
}

export function buildPrompt({ brief, gameMd, schema, locks, params, publicReport, history }) {
  const ranges = Object.entries(schema.params)
    .map(([k, s]) => `- ${k}: ${s.min}..${s.max} step ${s.step} (${s.unit}, module ${s.module})${(locks.params || []).includes(k) ? ' LOCKED' : ''}`)
    .join('\n');
  const hist = history.slice(-8).map((h) => (
    `- iter ${h.iteration}: ${JSON.stringify(h.changes)} -> ${h.accepted ? 'ACCEPTED' : 'rejected'} (${h.reason})`
  )).join('\n') || '- (none yet)';
  return [
    section('Brief (owned by the human; read-only)', brief),
    section('GAME.md (current design notes)', gameMd),
    section('Parameters and allowed ranges', ranges),
    section('Current parameters', JSON.stringify(params, null, 2)),
    section('Latest evaluation (public view)', JSON.stringify(publicReport, null, 2)),
    section('Your recent proposals', hist),
    'Propose the next change.',
  ].join('\n');
}

export function validateProposal(raw, { schema, locks, params }) {
  const errors = [];
  const changes = {};
  const locked = new Set(locks.params || []);
  for (const c of (raw.changes || []).slice(0, 3)) {
    const spec = schema.params[c.param];
    if (!spec) { errors.push(`unknown param ${c.param}`); continue; }
    if (locked.has(c.param)) { errors.push(`locked param ${c.param}`); continue; }
    const v = Math.max(spec.min, Math.min(spec.max, Math.round(c.value)));
    if (v !== params[c.param]) changes[c.param] = v;
  }
  return { changes, errors };
}

export function createLlmImprover({ provider, schema, locks, brief, gameMd }) {
  return {
    name: `llm:${provider.model}`,
    feedback() {},
    async propose({ params, publicReport, history }) {
      const prompt = buildPrompt({ brief, gameMd, schema, locks, params, publicReport, history });
      const res = await provider.json({ system: SYSTEM, prompt, schema: OUTPUT_SCHEMA, label: 'improver' });
      const { changes, errors } = validateProposal(res.data, { schema, locks, params });
      return {
        changes,
        rationale: res.data.rationale,
        predictions: res.data.predictions || [],
        violations: errors,
        worker: `llm:${res.model}`,
        usage: res.usage,
      };
    },
  };
}
