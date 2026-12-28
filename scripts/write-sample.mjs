// A level made by a script, put into a built site: its own named level, the same as a work file that opens in the studio,
// and its ways baked (bake-nav.mjs) so that it opens at once.
import fs from 'node:fs';
import path from 'node:path';
import { publishRoutes } from './bake-nav.mjs';
import { ORIGINAL } from '../platform/src/entries.js';
import { workFile } from '../platform/src/works.js';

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
