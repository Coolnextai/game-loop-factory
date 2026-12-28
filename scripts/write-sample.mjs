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

// A studio save keeps the actual game and the command history, not the
// provider's wire format. Keep it distinct from a verbatim reply replay.
export async function writeStudioDraft(target,slot,{game,report,wish}){
  const {default:R}=await import('@dimforge/rapier3d-compat');
  const {checkDraft}=await import('../src/act/remake.js');
  await R.init();
  if(!/^invent-[a-z0-9-]+$/.test(slot)||report.provider!=='desktop'||!report.activity?.length)throw Error('桌面生成记录不完整');
  const errors=checkDraft(R,game.camp.name,game);
  if(errors.length)throw Error(errors.join('，'));
  writeSample(target,{...game.camp,name:slot},'SU.64');
  return {id:slot,title:game.camp.title,wish,desktop:true,how:game.camp.creation.how,
    idea:report.design.play,consulted:report.consulted,activity:report.activity.map(({ms,command,detail})=>({ms,command,detail}))};
}

// Rebuild public drafts solely from their recorded answers. A failed run
// stays in the ledger, never replaced by a hand-written sample.
export async function writeInventions(target, records) {
  const {default:R}=await import('@dimforge/rapier3d-compat');
  const {firstGeneration}=await import('../src/act/first.js');
  const drafts=[];
  await R.init();
  for (const [slot,record] of Object.entries(records)) {
    if (!/^invent-[a-z0-9-]+$/.test(slot)) throw Error('需要独立的自创作品编号');
    const {wish,raw,calls,why}=record;
    if (why || !calls || raw.length!==calls) throw Error(slot+' 记录不完整');
    let i=0;
    const r=await firstGeneration(R,wish,{inventRules:record.version===2?true:'v1',answer:async()=>JSON.parse(raw[i++])});
    if (!r.game || i!==calls) throw Error(slot+' 无法重放 '+(r.why || '调用次数变化'));
    writeSample(target,{...r.game.camp,name:slot},'SU.64');
    drafts.push({id:slot,title:r.game.camp.title,wish,...(r.design?{
      desktop:record.source?.provider==='desktop',physics:!!r.game.camp.physics,how:r.game.camp.creation?.how,idea:r.design.play,consulted:r.consulted,...(record.activity?{activity:record.activity,resumed:record.source?.resumed?.completed}:{}),
    }:{})});
  }
  return drafts;
}
