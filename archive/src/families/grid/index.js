// Grid family: small real-time top-down grid games (one level, WASD + one
// action button), drawn by the generic 2D shell. The only family so far.
// A family is what the wish pipeline needs to know about one kind of game:
//   system, schema, buildPrompt   what the model is asked
//   normalizeAnswer               mechanical repairs of an answer
//   initGameProject, writeGameFiles, readCurrentAnswer   answer <-> project files
//   checkGame, STAGES             the gates before a player sees it
//   exampleAnswer                 a known-good answer (offline provider, tests)
export const id = 'grid';
export const label = '网格动作小游戏';
export const description = '俯视角网格上的实时小游戏：方向键移动，一个动作键，一张关卡，收集够了走到出口。';
export const examples = [
  { text: '躲开巡逻的狗，偷光院子里的骨头' },
  { text: '地板会塌，捡完金币前别踩同一块砖两次' },
  { text: '黑暗迷宫里只有提灯照亮一小圈' },
];

export { system, schema, buildPrompt, exampleAnswer } from './prompt.js';
export { normalizeAnswer, normalizeLevel, normalizeParams } from './normalize.js';
export { initGameProject, writeGameFiles, readCurrentAnswer, shellFiles } from './files.js';
export { checkGame, STAGES } from './gates.js';
