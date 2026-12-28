// Probe the same no-card path as the studio through the desktop application.
// The record contains the wish and the verbatim responses, no credentials.
import fs from 'node:fs';
import { desktopSession } from './codex-desktop.mjs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import R from '@dimforge/rapier3d-compat';
import { firstGeneration } from '../src/act/first.js';
import { creativeBrief } from '../src/act/creation.js';
import { capabilityBook } from '../src/act/capabilities.js';
import { workFile } from '../platform/src/works.js';

const [wish,output]=process.argv.slice(2);
if (!wish?.trim() || !output) throw Error('用法 node scripts/invent-desktop.mjs "愿望" 新记录.json');
if (fs.existsSync(output) || fs.existsSync(output+'.glf.json')) throw Error('请另选新文件');
const raw=[],requests=[],activity=[];
const start=Date.now();
const onTrace=event=>{
  const line={ms:Date.now()-start,command:event.command,detail:event.detail};
  if(event.threadId)console.error('Codex',event.threadId,event.model,event.effort);
  if(event.command==='item/agentMessage/delta' && activity.at(-1)?.command===event.command)activity.pop();
  activity.push(line);
  console.error(line.ms,line.command,line.detail);
};
const sha = value=>createHash('sha256').update(value).digest('hex');
const files=['creation','capabilities','responses','objects','rules','first','dynamics','physics-spec','physics-view'].map(name=>fs.readFileSync(new URL('../src/act/'+name+'.js',import.meta.url)));
const source={provider:'desktop',base:execFileSync('git',['rev-parse','--short','HEAD'],{encoding:'utf8'}).trim(),
  prompt:sha(creativeBrief),catalog:sha(JSON.stringify([...capabilityBook()])),generator:sha(Buffer.concat(files))};
await R.init();
const session=desktopSession();
const answer=async (messages,{step})=>{
  const reply=await session.ask(messages,{onTrace});
  requests.push({step,hash:sha(JSON.stringify(messages))});
  raw.push(reply);
  console.error(step, reply.slice(0,300));
  return JSON.parse(reply);
};
const {game,why,calls,ms,cannot,checks,rejected,design,trace}=await firstGeneration(R,wish,{inventRules:true,answer,onTrace,onStep:console.error}).finally(()=>session.close());
const receipt={version:2,wish,source,requests,raw,design,trace,activity,why,calls,ms,cannot,checks,rejected};
fs.writeFileSync(output,JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
if (game) {
  const file=workFile({name:game.camp.title,id:game.camp.name},game);
  if (file.why) throw Error(file.why);
  fs.writeFileSync(output+'.glf.json',file.body,{flag:'wx'});
}
console.log(JSON.stringify({title:game?.camp.title,why,calls,ms,cannot,checks,rejected}));
if (!game) process.exitCode=1;
