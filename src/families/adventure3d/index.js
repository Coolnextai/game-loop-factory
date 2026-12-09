// adventure3d family: small 3D action-adventure games. Each wish gets its own
// complete system (verbs, combos, resources, actors, interactions, world
// response, progression, goal) designed from the principle library, a world
// built for it, and rules written on the shared engine (engine/), drawn by the
// generic three.js shell (shell/). Generation runs in three stages with their
// own checks (job.js); the gates run the rules in a sandbox and a browser.
import { example, exampleIgnite } from './prompts.js';
import { controlsLine } from './files.js';
import { DIRECTIONS } from './directions.js';

export const id = 'adventure3d';
export const label = '3D 动作冒险';
export const description = '第三人称 3D 小世界：每个愿望都有自己的一套动作、组合、资源、生物、互动和目标，从优秀动作冒险游戏的原则里长出来，不照搬任何一款游戏的功能。';
export const STAGES = ['design', 'world', 'code', 'build', 'play', 'browser'];
// one example wish per direction (directions.js), shown as chips on the wish page
export const examples = DIRECTIONS.map((d) => ({ label: d.name, text: d.example }));

export { runAdventureJob as runJob } from './job.js';
export { initGameProject, writeGameFiles, readCurrentAnswer, controlsLine, gameMd } from './files.js';
export { DIRECTIONS } from './directions.js';
export { PRINCIPLES } from './principles.js';

/** A hand-written example game as a full answer: 'windchime' (default) or 'ignite'. */
export async function exampleAnswer(which = 'windchime') {
  const ex = which === 'ignite' ? exampleIgnite : example;
  const design = ex.design();
  return {
    title: design.title,
    controls: controlsLine(design),
    design,
    world: ex.world(),
    logic_js: ex.logic(),
    params: ex.params(),
    params_schema: ex.paramsSchema(),
  };
}

/** What a stage's model call returns in offline mode: the example game's part. */
export async function fakeStageAnswer(stage) {
  const ex = await exampleAnswer();
  if (stage === 'design') return ex.design;
  if (stage === 'world') return { world: ex.world, notes: 'fake: the example world' };
  if (stage === 'code') return { logic_js: ex.logic_js, params: ex.params, params_schema: ex.params_schema, notes: 'fake: the example rules' };
  if (stage === 'review') return { verdict: 'own', generic: [], missing: [], sameAs: '', action: 'fake: the example', adventure: 'fake: the example', fix: '' };
  return null;
}
