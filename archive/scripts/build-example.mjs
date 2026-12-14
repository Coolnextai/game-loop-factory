#!/usr/bin/env node
// Build a family's hand-written example into a folder, to play it with scripts/play.cjs or a browser.
//   node scripts/build-example.mjs [openworld|adventure3d] <outRoot>
// Prints the build directory.
import { buildGame } from '../src/families/adventure3d/build.js';

const [family = 'openworld', outRoot = '.glf/example-builds'] = process.argv.slice(2);
const fam = await import(`../src/families/${family}/index.js`);
const ex = await fam.exampleAnswer();
const sources = {
  'logic.js': ex.logic_js,
  'world.json': JSON.stringify(ex.world, null, 2),
  'design.json': JSON.stringify(ex.design, null, 2),
  'params.json': JSON.stringify(ex.params, null, 2),
};
const b = await buildGame({ sources, outRoot, origin: { by: 'scripts/build-example.mjs' } });
console.log(b.dir);
