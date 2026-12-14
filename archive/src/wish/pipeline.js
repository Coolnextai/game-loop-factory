// One job: turn a wish into a working game in a project, or say why not.
// The same loop makes a new game and changes an existing one:
//   prompt -> model answer -> mechanical repairs -> files -> gates
// and a rejected attempt goes back to the model with the problems the gates
// found, up to `attempts` times. Nothing is committed here; the service
// commits and tags a version when the job succeeds.
import path from 'node:path';
import { loadProject } from '../project.js';
import { git } from '../core/git.js';
import { accessError } from '../providers/index.js';

/**
 * @param {object} o
 * @param {object} o.family         a family module (src/families)
 * @param {object} o.provider       { json({system, prompt, schema, label}) -> {data, usage} }
 * @param {string} o.projectDir
 * @param {string} o.text           the wish this job is for
 * @param {string[]} [o.history]    earlier wishes (for a change)
 * @param {object} [o.current]      the current game as an answer (for a change); null for a new game
 * @param {number} [o.attempts]
 * @param {boolean} [o.browser]
 * @param {(event:object)=>void} [o.emit]
 * @param {AbortSignal} [o.signal]
 */
export async function runWishJob({
  family, provider, projectDir, text, history = [], current = null, others = [],
  attempts = 3, browser = true, emit = () => {}, signal,
}) {
  // a family with its own staged job (adventure3d) runs it; the rest use the loop below
  if (family.runJob) return family.runJob({ provider, projectDir, text, history, current, others, attempts, browser, emit, signal });
  const result = { ok: false, attempts: [], cost: 0, currency: provider.currency, problems: [] };
  let previous = null;
  let problems = [];
  for (let n = 1; n <= attempts; n++) {
    if (signal?.aborted) { result.problems = ['stopped']; break; }
    const a = { attempt: n, stage: 'generating', problems: [], fixes: [] };
    result.attempts.push(a);
    emit({ type: 'stage', stage: 'generating', attempt: n });
    const t0 = Date.now();
    let answer;
    try {
      const prompt = await family.buildPrompt({ wish: text, history, current, previous, problems });
      const res = await provider.json({ system: family.system, prompt, schema: family.schema, label: 'wish', signal });
      answer = res.data;
      a.usage = res.usage;
      result.cost += res.usage?.cost || 0;
    } catch (e) {
      if (e.usage) { a.usage = e.usage; result.cost += e.usage.cost || 0; }
      const fatal = accessError(e);
      a.problems = problems = [fatal || `model: ${e.message}`];
      a.seconds = (Date.now() - t0) / 1000;
      emit({ type: 'problems', attempt: n, stage: 'generating', problems });
      if (fatal) { result.problems = problems; break; }
      continue;
    }
    a.modelSeconds = (Date.now() - t0) / 1000;

    const norm = family.normalizeAnswer(answer);
    answer = norm.answer;
    a.fixes = norm.fixes;
    if (norm.fixes.length) emit({ type: 'fixes', attempt: n, fixes: norm.fixes });
    previous = answer;

    a.stage = 'files';
    emit({ type: 'stage', stage: 'files', attempt: n });
    problems = await family.writeGameFiles(projectDir, answer);
    if (problems.length) {
      a.problems = problems;
      emit({ type: 'problems', attempt: n, stage: 'files', problems });
      continue;
    }

    const project = await loadProject(projectDir);
    const check = await family.checkGame(project, {
      browser,
      screenshot: path.join(projectDir, '.glf', 'wish-screenshot.png'),
      origin: { by: 'wish', worker: provider.model, note: text.slice(0, 200) },
      onStage: (stage) => { a.stage = stage; emit({ type: 'stage', stage, attempt: n }); },
    });
    a.seconds = (Date.now() - t0) / 1000;
    if (!check.ok) {
      a.problems = problems = check.problems;
      emit({ type: 'problems', attempt: n, stage: check.stage, problems });
      continue;
    }
    a.stage = 'done';
    Object.assign(result, { ok: true, answer, candidate: check.candidate, metrics: check.metrics, problems: [] });
    return result;
  }
  result.problems = problems;
  // leave the project as it was before the job: last committed version
  git(projectDir, ['checkout', '-q', 'HEAD', '--', '.']);
  git(projectDir, ['clean', '-fdq']);
  return result;
}
