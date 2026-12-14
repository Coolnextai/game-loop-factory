// Code path of the generator (EXPERIMENTAL): ask a model to rewrite logic.js
// for an instruction, then run the same contract self-check as every build.
// Failures are fed back for a limited number of attempts; after that the
// candidate is returned as failed instead of being "fixed" forever.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { readSources, generate } from './index.js';

const SCHEMA = {
  type: 'object',
  properties: {
    logic_js: { type: 'string', description: 'complete new contents of game/logic.js' },
    notes: { type: 'string' },
  },
  required: ['logic_js', 'notes'],
  additionalProperties: false,
};

const CONTRACT = `You edit game/logic.js of a small deterministic browser game.
Hard rules (a build that breaks any of them is rejected automatically):
- No imports, no DOM, no Math.random, no Date/performance time, no timers, no eval, no network, no globals.
- All randomness through the existing state.rng helpers; integer math for anything that affects gameplay.
- Keep the exports and their signatures: meta, init(params, level, seed), step(state, action), observe(state), status(state), hashState(state), selfTests().
- observe() must keep its field names: other tools read it.
- Keep every existing selfTests() case passing; add a case for the behaviour you add.
- Parameter names and ranges are fixed by params.schema.json; do not add new params.
Return the COMPLETE file, not a diff.`;

export async function generateCode({ project, provider, instruction, baseline, maxAttempts = 2, onUsage = async () => {} }) {
  const files = await readSources(project.gameDir);
  let feedback = '';
  let last = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const prompt = [
      `## Instruction\n${instruction}`,
      `## GAME.md\n${project.gameMd}`,
      `## params.schema.json\n${files['params.schema.json']}`,
      `## Current game/logic.js\n\`\`\`js\n${files['logic.js']}\n\`\`\``,
      feedback ? `## Your previous attempt was rejected\n${feedback}\nFix these problems.` : '',
    ].filter(Boolean).join('\n\n');
    let res;
    try {
      res = await provider.json({ system: CONTRACT, prompt, schema: SCHEMA, label: 'codegen' });
    } catch (e) {
      if (e.usage) await onUsage({ ...e.usage, failed: true }, provider.model); // failed calls still cost money
      throw e;
    }
    await onUsage(res.usage, res.model);
    const cand = await generate({
      project,
      params: project.params,
      overrides: { 'logic.js': res.data.logic_js },
      baseline,
      origin: { by: 'codegen', worker: res.model, note: instruction },
    });
    last = { cand, attempts: attempt, notes: res.data.notes };
    if (cand.ok) return last;
    feedback = cand.selfCheck.checks.filter((c) => !c.pass).map((c) => `- ${c.name}: ${c.detail}`).join('\n');
  }
  return last;
}

export async function adoptLogic(project, cand) {
  const src = await fs.readFile(path.join(cand.dir, 'logic.js'), 'utf8');
  await fs.writeFile(path.join(project.gameDir, 'logic.js'), src);
}
