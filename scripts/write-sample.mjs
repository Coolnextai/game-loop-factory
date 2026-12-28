// A level made by a script, put into a built site: its own named level, the same as a work file that opens in the studio,
// and its ways baked (bake-nav.mjs) so that it opens at once.
import fs from 'node:fs';
import path from 'node:path';
import { publishRoutes } from './bake-nav.mjs';
import { ORIGINAL } from '../platform/src/entries.js';
import { workFile } from '../platform/src/works.js';

// Keep the unedited blueprint playable alongside a separately authored work.
// Only the latter includes the extra data. Neither run asks a model during publication.
export async function writeBlueprintPair(target, base, edited, version) {
  const { default: R } = await import('@dimforge/rapier3d-compat');
  const { makeFirst } = await import('../src/act/first.js');
  const { checkDraft } = await import('../src/act/remake.js');
  const read = id => JSON.parse(fs.readFileSync(new URL('../docs/data/gameplay/' + id + '.json', import.meta.url)));
  const { wish, input } = read(base);
  await R.init();
  const made = await makeFirst(R, { text: wish, plan: input });
  if (!made.game) throw new Error(made.why);
  const raw = made.game.camp;
  const extra = read(edited);
  const camp = { ...raw, ...extra, pieces: [...raw.pieces, ...extra.pieces] };
  const errors = checkDraft(R, camp.name, { camp, dungeons: {} });
  if (errors.length) throw new Error(errors.join('，'));
  writeSample(target, { ...raw, name: base }, version);
  writeSample(target, { ...camp, name: edited }, version);
}

export function writeSample(target, s, version) {
  // A portable work is an independent creation. Only the standalone URL uses
  // a named level, so its progress cannot collide with a studio import.
  const file = workFile({ name: s.title, base: ORIGINAL.id },
    { camp: { ...s, name: ORIGINAL.level }, dungeons: {} }, version);
  if (file.why) throw new Error(file.why);
  fs.mkdirSync(path.join(target, 'act/levels'), { recursive: true });
  fs.writeFileSync(path.join(target, 'act/levels', s.name + '.json'), JSON.stringify(s));
  fs.writeFileSync(path.join(target, s.name + '.glf.json'), file.body);
  const dir = path.join(target, 'act'), fileBuild = path.join(dir, 'build.json');
  if (s.presentation?.trails?.frontier && fs.existsSync(fileBuild)) {
    const build = JSON.parse(fs.readFileSync(fileBuild));
    (build.routes ??= {})[s.name] = publishRoutes(dir,s);
    fs.writeFileSync(fileBuild, JSON.stringify(build,null,2)+'\n');
  }
}
