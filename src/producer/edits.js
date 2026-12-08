// Judge uncommitted edits (by a coding agent such as Claude Code or Codex, or
// by a person) against the last committed version, with the same frozen
// evaluator and paired judge the loop uses. This is how a local coding agent
// can act as a code-level generator without grading its own work:
//
//   agent edits game/ or params.json  ->  judgeEdits()  ->  verdict
//   (commit: true and the judge accepts  ->  committed and tagged glf/vN)
//
// The human's files are off limits here: experience goals and guardrails
// (eval.config.json, brief.md), locks, the questionnaire and the parameter
// ranges. Edits to them are refused, so an agent cannot pass by moving the
// goalposts; the human changes those and records it with `glf baseline`.
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { evaluate, evaluatorFingerprint, publicView, combineReports } from '../evaluator/index.js';
import { judge } from '../evaluator/judge.js';
import { generate, readSources, lockViolations } from '../generator/index.js';
import { writeJson, round, GlfError } from '../core/util.js';
import * as git from '../core/git.js';

export const HUMAN_OWNED = ['eval.config.json', 'brief.md', 'locks.json', 'rating.json', 'game/params.schema.json'];
export const EDITABLE = ['params.json', 'GAME.md', 'game/logic.js', 'game/view.js', 'game/level.json', 'game/main.js', 'game/index.html', 'game/style.css'];
const BUILD_FILES = ['logic.js', 'view.js', 'main.js', 'index.html', 'style.css', 'level.json', 'params.schema.json'];
const OVERRIDES = ['logic.js', 'view.js', 'level.json'];

// Build the version recorded at a git ref (a tag such as glf/v2, or HEAD):
// its params and its logic, view and level. Files byte-exact, because
// git.git() trims output and that would change the build's hashes.
export async function buildAt(project, ref) {
  if (!/^(HEAD|glf\/v\d+)$/.test(ref)) throw new GlfError('BAD_REF', `version must look like glf/v2 (got ${ref})`);
  const show = (f) => execFileSync('git', ['show', `${ref}:${f}`], { cwd: project.root, encoding: 'utf8', stdio: 'pipe', maxBuffer: 64 * 1024 * 1024 });
  let params;
  try { params = JSON.parse(show('params.json')); } catch { throw new GlfError('NO_SUCH_VERSION', `no version ${ref} in this project (glf history lists them)`); }
  const files = Object.fromEntries(BUILD_FILES.map((f) => [f, show(`game/${f}`)]));
  const cand = await generate({ project, params, overrides: Object.fromEntries(OVERRIDES.map((f) => [f, files[f]])), origin: { by: 'human', note: `version ${ref}` } });
  return { cand, params, files };
}

export async function judgeEdits(project, { commit = false, message = '' } = {}) {
  if (!git.isRepo(project.root)) throw new GlfError('NOT_A_REPO', 'the project is not a git repository');
  const changed = git.dirtyFiles(project.root);
  if (!changed.length) throw new GlfError('NO_EDITS', 'no uncommitted edits to judge');
  const humanOwned = changed.filter((f) => HUMAN_OWNED.includes(f));
  if (humanOwned.length) {
    throw new GlfError('HUMAN_OWNED', `edits to ${humanOwned.join(', ')} are the human's decision: undo them here, or ask the human to make them and record them with "glf baseline"`);
  }
  const other = changed.filter((f) => !EDITABLE.includes(f));
  if (other.length) throw new GlfError('NOT_IN_BUILD', `only ${EDITABLE.join(', ')} can be judged; also changed: ${other.join(', ')}`);

  // the last committed version, rebuilt from git
  const { cand: base, params: headParams, files: headFiles } = await buildAt(project, 'HEAD');
  if (!base.ok) throw new GlfError('BASELINE_BROKEN', 'the last committed version fails its self-check');
  // checked here as well as in generate(): a cached build (say, from an
  // earlier `glf eval` of the same edit) skips the generator's lock check
  const locked = lockViolations({ params: project.params, files: await readSources(project.gameDir) }, { params: headParams, files: headFiles }, project.locks);
  if (locked.length) throw new GlfError('LOCKED_EDIT', `${locked.join('; ')}: locked by the human (locks.json)`);
  const cand = await generate({ project, params: project.params, baseline: { params: headParams, files: headFiles }, parentKey: base.key, origin: { by: 'agent', note: message } });
  const result = { changed, base: base.id, candidate: cand.id };
  if (!cand.ok) {
    return { ...result, accept: false, committed: false, reason: 'self-check failed', problems: cand.selfCheck.checks.filter((c) => !c.pass).map((c) => `${c.name}: ${c.detail}`) };
  }

  const fingerprint = await evaluatorFingerprint(project.evalConfig);
  const evalOn = (candidate, seedSet) => evaluate({ candidate, evalConfig: project.evalConfig, seedSet, secret: project.secret, cacheDir: path.join(project.glfDir, 'evals'), expectFingerprint: fingerprint });
  const baseReport = await evalOn(base, 'dev');
  const report = await evalOn(cand, 'dev');
  let decision = judge(baseReport, report, project.evalConfig);
  if (decision.inconclusive) {
    const [baseExt, candExt] = [await evalOn(base, 'ext@0'), await evalOn(cand, 'ext@0')];
    const stage1 = { pImprove: round(decision.pImprove), reason: decision.reason };
    decision = judge(combineReports(baseReport, baseExt, project.evalConfig), combineReports(report, candExt, project.evalConfig), project.evalConfig, { stage: 2 });
    decision.stage1 = stage1;
  }

  const out = {
    ...result,
    accept: decision.accept,
    reason: decision.reason,
    stage: decision.stage,
    pImprove: decision.pImprove,
    improvement: decision.improvement,
    evaluatorFingerprint: fingerprint,
    guardrailFailures: decision.guardrailFailures,
    before: publicView(baseReport),
    after: publicView(report),
    committed: false,
  };
  if (commit && decision.accept) {
    const nums = git.listTags(project.root).map((t) => Number(t.split('/v')[1])).filter(Number.isFinite);
    const n = nums.length ? Math.max(...nums) + 1 : 1;
    const note = message || 'edits judged and accepted';
    await writeJson(path.join(project.root, 'history', `v${String(n).padStart(3, '0')}-${cand.id}.json`), {
      version: n, candidate: cand.id, key: cand.key, by: 'edits', note,
      decision: { reason: decision.reason, pImprove: round(decision.pImprove), improvement: round(decision.improvement), stage: decision.stage },
      lossBefore: round(baseReport.loss), lossAfter: round(report.loss), changed, evaluatorFingerprint: fingerprint, params: cand.params, manifest: cand.manifest,
    });
    git.commitAll(project.root, `glf: accept edits ${cand.id} as v${n} (${decision.reason}) — ${note}`);
    git.tag(project.root, `glf/v${n}`, `judged edits: ${decision.reason}`);
    out.committed = true;
    out.version = n;
  }
  return out;
}
