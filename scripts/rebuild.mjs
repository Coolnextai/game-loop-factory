// The camp made again from its wish (SU.62): the plan in docs/data/gameplay/rebuild.json goes through the same door
// as one a model writes (first.js), and nothing here or anywhere else touches this level by name.
//   node scripts/rebuild.mjs <site folder>
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import R from '@dimforge/rapier3d-compat';
import { makeFirst } from '../src/act/first.js';
import { writeSample } from './write-sample.mjs';

export const plan = () => JSON.parse(fs.readFileSync(new URL('../docs/data/gameplay/rebuild.json', import.meta.url), 'utf8'));
export async function rebuild({ wish, input } = plan()) {
  await R.init();
  const made = await makeFirst(R, { text: wish, plan: input });
  if (made.why) throw new Error(made.why);
  return { ...made, camp: { ...made.game.camp, name: 'rebuild' } };
}
export async function writeRebuild(target) { writeSample(target, (await rebuild()).camp, 'SU.62'); }
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await writeRebuild(process.argv[2]);
