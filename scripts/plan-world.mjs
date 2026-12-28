// Take only the raw wish. The checks file is deliberately not an input.
// --local points at user-supplied GGUF weights. The optional CPU runtime
// can be installed alongside the weights, outside the deployed platform.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';
import R from '@dimforge/rapier3d-compat';
import { generationGrammar } from './world-grammar.mjs';
import { firstGeneration } from '../src/act/first.js';
import { ask } from '../src/act/remake.js';
import { workFile } from '../platform/src/works.js';

const { values:{local,design,kits,resume,prefix,seed='42'},positionals:[file,dir] }=parseArgs({allowPositionals:true,options:{
  resume:{type:'string'},prefix:{type:'string'},design:{type:'boolean'},kits:{type:'boolean'},local:{type:'string'},seed:{type:'string'},
}});
if(!file || !dir) throw new Error('node scripts/plan-world.mjs 愿望.txt 新目录 [--design [--kits]] [--local 权重.gguf] [--seed 整数]');
if(!local&&!process.env.DEEPSEEK_API_KEY) throw new Error('请选择本地权重，或配置在线服务。');
const wish=(await fs.readFile(file,'utf8')).trim();
if (!wish || wish.length>800 || !Number.isSafeInteger(Number(seed))) throw new Error('愿望限 1 到 800 字，种子为整数');
await fs.mkdir(dir);
const save=(name,data)=>fs.writeFile(path.join(dir,name+'.json'),JSON.stringify(data,null,2)+'\n');
const trace={wish,source:local?'local-inference':'online',...(local?{seed:Number(seed)}:{}),attempts:[]};
const digest=value=>createHash('sha256').update(value).digest('hex');
const previous=resume?JSON.parse(await fs.readFile(resume,'utf8')):null;
if(previous && (!design || !local || previous.wish!==wish || previous.seed!==trace.seed)) throw new Error('只能从同一原话和种子的本地规划续接');
if(prefix!==undefined) {
  const n=Number(prefix);
  if(!previous||!Number.isSafeInteger(n)||n<1||n>previous.attempts.length) throw new Error('--prefix 需要指定可续接的回复条数');
  previous.attempts=previous.attempts.slice(0,n);
}
if(previous) trace.resumed=0;
await R.init();

async function localAnswer(filename) {
  const require=createRequire(import.meta.url);
  const module=require.resolve('node-llama-cpp',{paths:[path.dirname(filename),process.cwd()]});
  const { getLlama, LlamaChatSession }=await import(pathToFileURL(module));
  const llama=await getLlama({gpu:false,build:'never'});
  const model=await llama.loadModel({modelPath:filename});
  const context=await model.createContext({contextSize:6144,threads:4});

  const session=new LlamaChatSession({contextSequence:context.getSequence()});
  return async (messages,shape)=>{
    const grammar=await llama.createGrammar({grammar:shape});
    session.setChatHistory(messages.slice(0,-1).map(({role,content})=>
      role==='assistant'?{type:'model',response:[content]}:{type:role,text:content}));
    return session.prompt(messages.at(-1).content,{grammar,seed:Number(seed),temperature:.32,topP:.85,maxTokens:1450});
  };
}
const infer=local ? await localAnswer(path.resolve(local)) :
  async messages=>JSON.stringify(await ask(process.env.DEEPSEEK_API_KEY,messages));

const result=await firstGeneration(R,wish,{graphOnly:true,directed:design,kits:design&&kits,onStep:msg=>console.log(msg),
  answer:async (messages,phase)=>{
    trace.system=messages[0].content;
    const request=messages.at(-1).content;
    const shape=local?generationGrammar(phase,design):null;
    if(local) trace.grammarDigest=digest(shape);
    const saved=previous?.attempts[trace.attempts.length];
    if(saved && (saved.step!==phase.step||saved.system!==trace.system||saved.request!==request||saved.grammarDigest!==trace.grammarDigest))
      throw new Error('提示或结构已改变，无法续接');
    if(saved) trace.resumed++;
    const raw=saved?saved.raw:await infer(messages,shape);
    trace.attempts.push({...(design?{step:phase.step,system:trace.system,grammarDigest:trace.grammarDigest}:{}),request,raw});
    if(design) console.log(phase.step,raw.slice(0,100));
    await save('trace',trace);
    console.log('收到第',trace.attempts.length,'次回复，长度',raw.length);
    return JSON.parse(raw);
  }});
Object.assign(trace,{ms:result.ms,calls:result.calls,rejected:result.rejected,cannot:result.cannot,why:result.why});
if (result.game) {
  const input=result.design??JSON.parse(trace.attempts.at(-1).raw);
  trace.adjustments=result.game.camp.worldPlan.adjustments;
  const snapshot=workFile({name:input.title,base:'original'},result.game,design?'SU.58':'SU.57');
  if (snapshot.why) throw new Error(snapshot.why);
  trace.campDigest=digest(JSON.stringify(result.game.camp));
  await save('brief',{wish,input});
  await fs.writeFile(path.join(dir,'result.glf.json'),snapshot.body);
  console.log(input.title,result.ms+' ms',result.cannot);
} else { console.error(result.why); process.exitCode=1; }
await save('trace',trace);
