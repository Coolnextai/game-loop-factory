// Probe the same no-card path as the studio against a local chat service.
// The record contains the wish and the verbatim responses, no credentials.
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import R from '@dimforge/rapier3d-compat';
import { firstGeneration } from '../src/act/first.js';
import { creativeBrief } from '../src/act/creation.js';
import { capabilityBook } from '../src/act/capabilities.js';
import { workFile } from '../platform/src/works.js';

const [wish,output,number='42']=process.argv.slice(2);
const seed=Number(number);
if (!wish?.trim() || !output || !Number.isSafeInteger(seed)) throw Error('用法 node scripts/invent-local.mjs "愿望" 新记录.json [随机种子]');
if (fs.existsSync(output) || fs.existsSync(output+'.glf.json')) throw Error('请另选新文件');
const url='http://127.0.0.1:11434/api/';
const model=process.env.GLF_LOCAL_MODEL;
if (!model) throw Error('请用 GLF_LOCAL_MODEL 指定已安装的本地模型');
const raw=[],requests=[];
const options={seed,num_ctx:12288,temperature:0.55};
const sha = value=>createHash('sha256').update(value).digest('hex');
const files=['creation','creation-format','capabilities','responses','first'].map(name=>fs.readFileSync(new URL('../src/act/'+name+'.js',import.meta.url)));
const source={base:execFileSync('git',['rev-parse','--short','HEAD'],{encoding:'utf8'}).trim(),
  prompt:sha(creativeBrief),catalog:sha(JSON.stringify([...capabilityBook()])),generator:sha(Buffer.concat(files))};
await R.init();
const answer=async (messages,{schema,step})=>{
  const response=await fetch(url+'chat',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({model,messages,format:schema||'json',stream:false,options:{...options,num_predict:step==='assemble'?1050:500,seed:seed+raw.length}})});
  if (!response.ok) throw Error('本地服务不可用 '+response.status);
  const reply=await response.json();
  requests.push({step,hash:sha(JSON.stringify(messages)),input:reply.prompt_eval_count,output:reply.eval_count});
  raw.push(reply.message.content);
  console.error(step,reply.message.content);
  return JSON.parse(reply.message.content);
};
const {game,why,calls,ms,cannot,checks,rejected,design,trace}=await firstGeneration(R,wish,{inventRules:true,answer,onStep:console.error});
const receipt={version:2,wish,source,options,requests,raw,design,trace,why,calls,ms,cannot,checks,rejected};
fs.writeFileSync(output,JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
if (game) {
  const file=workFile({name:game.camp.title,id:game.camp.name},game);
  if (file.why) throw Error(file.why);
  fs.writeFileSync(output+'.glf.json',file.body,{flag:'wx'});
}
console.log(JSON.stringify({title:game?.camp.title,why,calls,ms,cannot,checks,rejected}));
if (!game) process.exitCode=1;
