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
  'How to read the judge: it accepts a change only when the improvement is clear across paired seeds.',
  '"not significant" with a positive delta usually means the direction is right but the step is too small: push further the same way, or combine it with a related parameter.',
  '"not better" means that direction does not help from here: try a different lever.',
  'A metric stuck at 0 or 1 gives no signal for small changes; make a decisive change to bring it into its band, then fine-tune.',
  'Each past proposal lists the metric values it produced; use them to estimate how strongly each parameter moves each metric.',
  'Base assumptions about how players behave on the brief (player profiles); do not assume behaviour it does not describe.',
  'Guardrails are hard limits that protect the intended experience: a proposal that breaks any guardrail is rejected however well it meets the targets.',
  'Meet the targets by game design, not by pushing a guardrail metric past its limit; the latest evaluation lists each guardrail with its limit and current value.',
].join(' ');

function section(title, body) {
  return `## ${title}\n${body}\n`;
}

export function buildPrompt({ brief, gameMd, schema, locks, params, publicReport, history }) {
  const ranges = Object.entries(schema.params)
    .map(([k, s]) => `- ${k}: ${s.min}..${s.max} step ${s.step} (${s.unit}, module ${s.module})${(locks.params || []).includes(k) ? ' LOCKED' : ''}`)
    .join('\n');
  const broken = (o) => (o.guardrailsBroken?.length ? `; BROKE ${o.guardrailsBroken.map((g) => `${g.metric}=${g.value}`).join(', ')}` : '');
  const outcome = (o) => (o ? ` | result: loss ${o.loss}; ${o.targets.map((t) => `${t.metric}=${t.value}`).join(', ')}${broken(o)}` : '');
  const hist = history.slice(-12).map((h) => (
    `- iter ${h.iteration}: ${JSON.stringify(h.changes)} -> ${h.accepted ? 'ACCEPTED' : 'rejected'} (${h.reason})${outcome(h.outcome)}`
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
