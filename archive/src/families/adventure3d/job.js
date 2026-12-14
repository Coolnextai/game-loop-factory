// One wish job for an adventure3d game, in stages. Each stage asks the model,
// repairs the answer mechanically, checks it, and on problems asks again with
// the problems, up to `attempts` times:
//   design  -> checkDesign (principles, consistency, differs from other games)
//   world   -> checkWorld  (builds, fits the design, objectives reachable with the
//              movement the design promises)
//   code    -> checkLogic, build, play checks in the sandbox, browser check
// A failed play check goes back to the code stage, except when every required
// objective is out of reach although the rules deliver the promised movement:
// then the world is rebuilt with the measured movement. Same result shape as
// the single-stage pipeline (src/wish/pipeline.js), so the service treats every
// family alike.
import fs from 'node:fs';
import path from 'node:path';
import { git } from '../../core/git.js';
import { accessError } from '../../providers/index.js';
import * as prompts from './prompts.js';
import { normalizeDesign, normalizeWorld, normalizeCode } from './normalize.js';
import { checkDesign, checkWorld, checkLogic } from './checks.js';
import { buildGame } from './build.js';
import { runPlayChecks, browserCheck } from './gates.js';
import { writeGameFiles, sourcesOf, controlsLine } from './files.js';
import { patchSchema, patchSystem, patchPrompt, patchedAnswer, designChanges } from './patch.js';
import { judge, unmetExpectations, againstNow } from '../../core/expect.js';

// Objectives out of reach although the rules deliver the promised movement: the world is at fault.
// Returns null (the rules are at fault) or { measured, problems } to rebuild the world with.
function adventureWorldFault(r, design) {
  const mv = r.play?.metrics?.movement;
  const delivers = (got, want) => got && got.climb >= want.climb - 0.15 && got.gap?.[0] >= want.gap * 0.85 && (got.swim || !want.swim);
  // a link fails where other links of its verb carry the player: the world put its ends too far apart
  const linkRes = r.play?.metrics?.links || [];
  const misplaced = linkRes.filter((l) => !l.ok && l.span && linkRes.some((o) => o.ok && o.verb === l.verb));
  const linksOnlyWorld = !r.failed?.some((c) => c.name === 'links carry the player')
    || linkRes.filter((l) => !l.ok).every((l) => misplaced.includes(l));
  if (!(r.stage === 'play'
    && r.failed.every((c) => ['objectives reachable', 'a first objective is reachable at the start', 'links carry the player'].includes(c.name))
    && linksOnlyWorld
    && delivers(mv?.start, design.movement) && delivers(mv?.unlocked, design.movement.unlocked || design.movement))) return null;
  const linkProblems = misplaced.map((l) => {
    const good = linkRes.filter((o) => o.ok && o.verb === l.verb);
    return `link ${l.id} (${l.verb}): the rules carry the player on ${good.map((o) => `${o.id} (${o.span.across} m across, ${o.span.rise} m up)`).join(', ')}, but not on this one (${l.span.across} m across, ${l.span.rise} m up)${l.near ? `; playing it: ${l.near}` : ''}. Move its ends to a span like the working ones, or replace it with ground the player can walk.`;
  });
  return { measured: mv, problems: [...r.failed.filter((c) => c.name !== 'links carry the player').map((c) => `${c.name}: ${c.detail}`), ...linkProblems] };
}

/**
 * What a family gives the staged job: its prompts and schemas, repairs, checks, gates, files,
 * the designs a new game must differ from, when a failed play check is the world's fault,
 * and what of the result to show.
 */
export const ADVENTURE_KIT = {
  prompts,
  normalizeDesign, normalizeWorld, normalizeCode,
  checkDesign, checkWorld, checkLogic,
  runPlayChecks, browserCheck,
  writeGameFiles, sourcesOf, controlsLine,
  avoid: () => [prompts.example.design(), prompts.exampleIgnite.design()],
  worldFault: adventureWorldFault,
  designSummary: (d) => ({ verbs: d.verbs.map((v) => v.id), direction: d.direction, core: (d.core || []).map((c) => c.id) }),
  reviewSummary: (r) => ({ verdict: r.verdict, generic: r.generic, missing: r.missing, action: r.action, adventure: r.adventure }),
  checkSummary: (m) => ({ movement: m.movement?.start, reach: m.reach?.unlocked, seeker: m.seeker, verbs: m.verbs?.seen, perf: m.perf?.msPerTickP95 }),
};

/**
 * @param {object} o
 * @param {object} o.provider     { json({ system, prompt, schema, label, signal }) -> { data, usage } }
 * @param {string} o.projectDir
 * @param {string} o.text         the wish
 * @param {string[]} [o.history]  earlier wishes (for a change)
 * @param {object} [o.current]    the current game (readCurrentAnswer) for a change; null for a new game.
 *                                With current.check (the current version's check summary), the
 *                                numbers the change says it moves (design revise.expect) are judged
 * @param {number} [o.attempts]   tries per stage
 * @param {boolean} [o.browser]
 * @param {object[]} [o.others]   designs ({ title, verbs }) a new game must differ from
 * @param {boolean} [o.mechanics] give the stages the how-to library (mechanics.js); default on,
 *                                GLF_MECHANICS=off turns it off (for comparisons)
 * @param {boolean} [o.review]    have a critic check a new design is the wish's own game and not a
 *                                skin on the usual skeleton; one redo if not. Default on (GLF_REVIEW=off)
 * @param {boolean} [o.patch]     a rules retry asks for edits to the previous module, and a change
 *                                to a game for edits to its current rules, not a whole new module
 *                                (patch.js). Default on (GLF_PATCH=off)
 * @param {string} [o.patchEffort] the thinking effort of a fix (GLF_PATCH_EFFORT, e.g. low); default
 *                                the provider's own
 * @param {string} [o.codeEffort] the thinking effort of a whole rules module (GLF_CODE_EFFORT, e.g. low);
 *                                default the provider's own
 * @param {(event:object)=>void} [o.emit]
 * @param {AbortSignal} [o.signal]
 */
export function runAdventureJob(opts) {
  return runStagedJob(ADVENTURE_KIT, opts);
}

/** The staged job for any family that gives a kit (ADVENTURE_KIT is the shape). Options as runAdventureJob. */
export async function runStagedJob(kit, {
  provider, projectDir, text, history = [], current = null, attempts = 3, browser = true,
  others = [], emit = () => {}, signal, mechanics = process.env.GLF_MECHANICS !== 'off',
  review = process.env.GLF_REVIEW !== 'off', patch = process.env.GLF_PATCH !== 'off',
  patchEffort = process.env.GLF_PATCH_EFFORT || undefined,
  codeEffort = process.env.GLF_CODE_EFFORT || undefined,
}) {
  const P = kit.prompts;
  const result = { ok: false, attempts: [], cost: 0, currency: provider.currency, problems: [], stages: {} };
  const t0 = Date.now();
  const tries = {}; // attempts per stage, for events ("design, 2nd try")

  const cut = {}; // stages whose last answer was cut at the output limit
  // output limits per stage (thinking included): rules are long and are thought
  // through at length; 64K cut most first code answers in the first real runs
  const MAX_TOKENS = { design: 64000, review: 32000, world: 96000, code: 128000 };

  async function ask(stage, system, prompt, schema, mode, askEffort) {
    tries[stage] = (tries[stage] || 0) + 1;
    const a = { attempt: tries[stage], stage, problems: [], fixes: [], ...(mode ? { mode } : {}) };
    result.attempts.push(a);
    emit({ type: 'stage', stage, attempt: a.attempt, ...(mode ? { mode } : {}) });
    const ts = Date.now();
    // an answer cut at the output limit spent it thinking: ask the next one to think
    // one level less (each provider knows its own levels)
    const effort = cut[stage] ? (provider.lowerEffort ? provider.lowerEffort(cut[stage] === true ? undefined : cut[stage]) : 'medium') : askEffort;
    const usage = (u, ok) => {
      a.usage = u;
      a.modelSeconds = (Date.now() - ts) / 1000;
      result.cost += u?.cost || 0;
      emit({ type: 'usage', stage, attempt: a.attempt, ...(mode ? { mode } : {}), ok, seconds: a.modelSeconds, cost: u?.cost || 0, currency: u?.currency, inputTokens: u?.inputTokens, outputTokens: u?.outputTokens, reasoningTokens: u?.reasoningTokens, cacheHitTokens: u?.cacheHitTokens, effort: effort || 'default' });
    };
    try {
      const res = await provider.json({ system, prompt, schema, label: stage, signal, maxTokens: MAX_TOKENS[stage], ...(effort ? { effort } : {}) });
      usage(res.usage, true);
      cut[stage] = false;
      keep(stage, a.attempt, { answer: res.data });
      return { a, data: res.data };
    } catch (e) {
      usage(e.usage, false);
      if (/max_tokens/.test(e.message)) cut[stage] = effort || true;
      const fatal = accessError(e);
      if (fatal) noAccess = true;
      a.problems = [fatal || `model: ${e.message}`];
      keep(stage, a.attempt, { error: e.message, ...(e.raw ? { raw: e.raw } : {}) });
      emit({ type: 'problems', attempt: a.attempt, stage, problems: a.problems });
      return { a, data: null };
    }
  }
  // every answer as the model gave it, before repairs, to see later why a try failed
  let kept = 0;
  function keep(stage, attempt, body) {
    try {
      const dir = path.join(projectDir, '.glf', 'answers', String(t0));
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${String(++kept).padStart(2, '0')}-${stage}-${attempt}.json`), JSON.stringify(body, null, 1));
    } catch { /* a diagnostic only */ }
  }
  const fail = (a, stage, problems) => {
    a.problems = problems;
    emit({ type: 'problems', attempt: a.attempt, stage, problems });
  };
  // no key or no balance: no further try can succeed
  let noAccess = false;
  const stopped = () => signal?.aborted || noAccess;

  // ---------- design
  let design = null; let reviseWorld = true;
  let expect = []; // what a change says it moves (src/core/expect.js)
  // the offline provider answers with the example itself: nothing to be different from, nothing to review
  const avoid = current || provider.answersWithExample ? [] : [...kit.avoid(), ...others];
  async function designStage(previous = null, problems = []) {
    let made = null;
    for (let i = 0; i < attempts && !made && !stopped(); i++) {
      const { a, data } = await ask('design', P.designSystem({ mechanics }), P.designPrompt({ wish: text, history, current, previous, problems, others: avoid, mechanics }), P.designSchema);
      if (!data) { problems = a.problems; continue; }
      const norm = kit.normalizeDesign(data);
      if (!mechanics) delete norm.value.mechanics;
      a.fixes = norm.fixes;
      if (norm.fixes.length) emit({ type: 'fixes', attempt: a.attempt, fixes: norm.fixes });
      previous = norm.value;
      problems = kit.checkDesign(norm.value, { others: avoid });
      if (problems.length) { fail(a, 'design', problems); continue; }
      made = norm.value;
      if (current && norm.revise && norm.revise.world === false) reviseWorld = false;
      if (current) expect = againstNow(norm.revise?.expect || [], current.check);
    }
    return { made, problems };
  }
  // a critic's swap test: does the game survive the theme being swapped? (new games only)
  async function reviewStage(d) {
    const { a, data } = await ask('review', P.REVIEW_SYSTEM, P.reviewPrompt({ wish: text, design: d, others: avoid.filter((o) => o.title !== d.title) }), P.reviewSchema);
    if (!data) return null; // a failed review does not stop the game
    if (data.verdict === 'reskin') fail(a, 'review', P.reviewProblems(data));
    return data;
  }
  {
    const first = await designStage();
    if (!first.made) return finish(first.problems);
    design = first.made;
    if (review && !current && !provider.answersWithExample && !stopped()) {
      let verdict = await reviewStage(design);
      const reviews = [verdict];
      if (verdict?.verdict === 'reskin' && !stopped()) {
        const again = await designStage(design, P.reviewProblems(verdict));
        if (again.made) {
          design = again.made;
          verdict = await reviewStage(design);
          reviews.push(verdict);
        }
      }
      result.review = reviews.filter(Boolean).map(kit.reviewSummary);
    }
  }
  result.stages.design = { ...kit.designSummary(design), review: result.review?.at(-1)?.verdict || null };

  // ---------- world
  let world = null; let facts; // facts: what the engine built of the world, for the code stage
  async function worldStage(measured, startProblems = []) {
    let previous = measured ? world : null; let problems = startProblems; let made = null;
    for (let i = 0; i < attempts && !made && !stopped(); i++) {
      const { a, data } = await ask('world', P.WORLD_SYSTEM, P.worldPrompt({ wish: text, design, current, previous, problems, measured }), P.worldSchema);
      if (!data) { problems = a.problems; continue; }
      const norm = kit.normalizeWorld(data.world);
      a.fixes = norm.fixes;
      if (norm.fixes.length) emit({ type: 'fixes', attempt: a.attempt, fixes: norm.fixes });
      previous = norm.value;
      const chk = kit.checkWorld(norm.value, design);
      problems = chk.problems;
      if (problems.length) { fail(a, 'world', problems); continue; }
      made = norm.value;
      facts = chk.measure?.built;
    }
    return { made, problems };
  }
  if (current && !reviseWorld) {
    const chk = kit.checkWorld(current.world, design);
    if (chk.problems.length) reviseWorld = true; else { world = current.world; facts = chk.measure?.built; }
  }
  if (!world) {
    const w = await worldStage(null);
    if (!w.made) return finish(w.problems);
    world = w.made;
  }

  // ---------- code, build, play, browser
  async function evaluate(code, a) {
    const answer = { title: design.title, controls: kit.controlsLine(design), design, world, logic_js: code.logic_js, params: code.params, params_schema: code.params_schema, notes: code.notes || '' };
    a.stage = 'build';
    emit({ type: 'stage', stage: 'build', attempt: a.attempt });
    let built;
    try {
      built = await buildGame({ sources: kit.sourcesOf(answer), outRoot: path.join(projectDir, '.glf', 'builds'), origin: { by: 'wish', worker: provider.model, note: text.slice(0, 200) } });
    } catch (e) {
      return { ok: false, stage: 'build', problems: [`build: ${e.message}`] };
    }
    a.stage = 'play';
    emit({ type: 'stage', stage: 'play', attempt: a.attempt });
    const play = await kit.runPlayChecks({ buildDir: built.dir, design, world, params: answer.params });
    a.metrics = play.metrics;
    if (!play.ok) {
      const failed = play.checks.filter((c) => !c.pass);
      return { ok: false, stage: 'play', play, failed, problems: failed.map((c) => `${c.name}: ${c.detail}`) };
    }
    let bc = null;
    if (browser) {
      a.stage = 'browser';
      emit({ type: 'stage', stage: 'browser', attempt: a.attempt });
      try {
        bc = await kit.browserCheck(built.dir, { screenshot: path.join(projectDir, '.glf', 'wish-screenshot.png'), expectHash: play.metrics.parityHash });
      } catch (e) {
        bc = { ok: false, errors: [e.message], failedSelfTests: [], parity: false };
      }
      if (!bc.ok) {
        return {
          ok: false, stage: 'browser', play,
          problems: [
            ...bc.errors.map((e) => `browser: ${e}`),
            ...bc.failedSelfTests.map((t) => `browser self-test failed: ${t}`),
            ...(bc.parity ? [] : ['browser: the same inputs give a different state than in Node (non-determinism)']),
          ],
        };
      }
    }
    return { ok: true, answer, built, play, bc };
  }

  let previous = null; let problems = []; let reworkedWorld = false; let passed = [];
  // an answer cut at the output limit is the provider's failure, not the rules': it costs no try (once)
  let spare = 1;
  // a whole module costs one try, edits half: one module and up to four fixes. A change to
  // a game starts with edits to its current rules; a fix is asked after the checks found
  // problems in a module. After two answers whose edits did not apply, the next try is a
  // whole module again.
  let budget = attempts; let checked = false; let badPatches = 0;
  let working = null; // a try that passed every check but did not move all the change asked
  const currentCode = current?.logic_js ? { logic_js: current.logic_js, params: current.params, params_schema: current.params_schema, notes: '' } : null;
  while (budget > 0 && !stopped()) {
    const fromCurrent = patch && currentCode && !previous && badPatches < 2;
    const asPatch = fromCurrent || (patch && checked && previous && problems.length && badPatches < 2);
    const args = { wish: text, design, world, facts, current, previous, problems, passed };
    const { a, data } = asPatch
      ? await ask('code', patchSystem(P.CODE_SYSTEM), fromCurrent ? patchPrompt(P.codePrompt, args, { change: designChanges(current.design, design) }) : patchPrompt(P.codePrompt, args), patchSchema, fromCurrent ? 'change' : 'patch', patchEffort)
      : await ask('code', P.CODE_SYSTEM, P.codePrompt(args), P.codeSchema, undefined, codeEffort);
    if (!data) {
      // a fix that failed keeps the checks' problems for the next fix; a module that failed shows its error
      if (!asPatch) { problems = a.problems; checked = false; }
      if (cut.code && spare > 0) spare--; else budget -= asPatch ? 0.5 : 1;
      continue;
    }
    let answer = data;
    if (asPatch) {
      const p = patchedAnswer(fromCurrent ? currentCode : previous, data);
      budget -= p.whole ? 1 : 0.5;
      // asked for edits, answered with a whole module (or a recorded one, replayed): the bench counts it as one
      if (p.whole) { a.whole = true; emit({ type: 'answer', stage: 'code', attempt: a.attempt, whole: true }); }
      if (p.errors.length) {
        badPatches++;
        fail(a, 'code', p.errors.map((e) => `patch: ${e}`));
        problems = [...p.errors.map((e) => `your edits were not applied, ${e}`), ...problems.filter((x) => !/^your edits were not applied/.test(x))];
        continue;
      }
      answer = p.value;
    } else budget -= 1;
    const norm = kit.normalizeCode(answer);
    a.fixes = norm.fixes;
    if (norm.fixes.length) emit({ type: 'fixes', attempt: a.attempt, fixes: norm.fixes });
    previous = norm.value;
    checked = true;
    problems = kit.checkLogic(norm.value.logic_js);
    if (problems.length) { passed = []; fail(a, 'code', problems); continue; }

    let r = await evaluate(norm.value, a);
    // a play check the world fails although the rules do what the design promised: rebuild the world once
    const fault = !r.ok && !reworkedWorld ? kit.worldFault(r, design) : null;
    if (fault) {
      fail(a, 'play', r.problems);
      reworkedWorld = true;
      const w = await worldStage(fault.measured, fault.problems);
      if (w.made) {
        world = w.made;
        r = await evaluate(norm.value, a);
      }
    }
    if (!r.ok) { problems = r.problems; passed = r.play?.metrics?.selfTests?.passed || []; fail(a, r.stage, problems); continue; }

    // a change: did the new version move what the change says it moves?
    const check = { ...kit.checkSummary(r.play.metrics), browser: r.bc ? r.bc.ok : null };
    if (expect.length && current?.check) {
      emit({ type: 'expect', attempt: a.attempt, results: expect.map((e) => ({ path: e.path, op: e.op, value: e.value, says: e.says, ...judge(e, check, current.check) })) });
      const unmet = unmetExpectations(expect, check, current.check);
      if (unmet.length) {
        // it works but did not do all that was asked: keep it in case no try does, and fix it
        working = { r, a, check, unmet };
        problems = unmet.map((u) => u.line);
        passed = r.play?.metrics?.selfTests?.passed || [];
        fail(a, 'change', problems);
        continue;
      }
    }
    return succeed(r, a, check, []);
  }
  // no try did all the change asked, but one works: it is the new version, and says what did not take
  if (working && !signal?.aborted) return succeed(working.r, working.a, working.check, working.unmet);
  return finish(problems);

  async function succeed(r, a, check, unmet) {
    await kit.writeGameFiles(projectDir, r.answer);
    a.stage = 'done';
    a.seconds = (Date.now() - t0) / 1000;
    Object.assign(result, {
      ok: true, answer: r.answer, problems: [],
      candidate: { id: r.built.id, dir: r.built.dir },
      metrics: r.play.metrics,
      check,
      ...(unmet.length ? { unmet: unmet.map((u) => ({ path: u.path, says: u.says, got: u.got, want: u.want })) } : {}),
    });
    return result;
  }

  function finish(problems) {
    result.problems = signal?.aborted ? ['stopped'] : problems;
    git(projectDir, ['checkout', '-q', 'HEAD', '--', '.'], { allowFail: true });
    git(projectDir, ['clean', '-fdq', '-e', '.glf'], { allowFail: true });
    return result;
  }
}
