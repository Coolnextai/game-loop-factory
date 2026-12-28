// SU.64. Offline diagnostic. The only compiled game is the recorded work.
// No generated code is imported or executed here. Run from the repository root.
import fs from 'node:fs';
import {build, version} from 'esbuild';
import {options as production} from './lab-image/build.mjs';
import {directory} from './lab-image/find.mjs';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {isDeepStrictEqual} from 'node:util';
import {apply,canApply} from '../src/act/rules.js';
import {capabilityBook,findPages} from '../src/act/capabilities.js';

const base='src/act/';
const options={...production,format:'iife',logLevel:'silent'};
const entries=fs.readdirSync(base,{recursive:true}).filter(n=>n.endsWith('.js')).sort().map(n=>base+n);
const local=p=>p.startsWith(base);
const name=p=>p.slice(base.length);
const {metafile:{inputs}}=await build({entryPoints:entries,bundle:true,splitting:true,packages:'external',
  platform:'browser',write:false,format:'esm',target:'es2022',metafile:true,logLevel:'silent',outdir:'/work/graph'});
// Source graph, before tree shaking. Shortest local paths include both ends.
function paths(entry){
  const result=new Map([[entry,[name(entry)]]]);
  for(const [file,via] of result){
    for(const edge of inputs[file].imports){
      if(!edge.external&&local(edge.path)&&!result.has(edge.path))
        result.set(edge.path,[...via,name(edge.path)]);
    }
  }
  return result;
}
const graph=new Map(entries.map(file=>[file,paths(file)]));
const components=new Map();
for(const [id,reachable] of graph){
  const group=[...reachable.keys()].filter(next=>graph.get(next).has(id)).map(name).sort();
  if(group.length>1)components.set(group.join(','),group);
}
const ns='* as subject';
async function compile(file,symbol=ns,format='iife'){
  const binding=symbol===ns?ns:'{ '+symbol+' as subject }';
  const contents='import '+binding+' from "./'+file+'"; globalThis.probe=subject;';
  try{
    const {metafile,outputFiles}=await build({...options,format,stdin:{contents,resolveDir:process.cwd()}});
    const out=Object.values(metafile.outputs).find(o=>o.entryPoint);
    return {ok:true,bytes:outputFiles.reduce((n,x)=>n+x.contents.length,0),
      contributing:Object.keys(out.inputs).filter(p=>local(p)&&out.inputs[p].bytesInOutput>0).length};
  }catch(e){
    if(!e.errors?.length)throw e;
    const errors=[...new Set(e.errors.map(x=>x.location?.file+':'+x.location?.line+' '+x.text))];
    return {ok:false,errors};
  }
}
const rows=[];
for(const file of entries){
  const closure=graph.get(file);
  const classic=await compile(file);
  const current=await compile(file,ns,production.format);
  rows.push({file:name(file),closure:closure.size,via:closure.get(base+'nav.js'),classic,current});
}
const blocked=rows.filter(r=>!r.classic.ok);
const failedNav=blocked.filter(r=>r.classic.errors.some(s=>s.includes('src/act/nav.js:')));
const summary={esbuild:version,files:rows.length,classicPass:rows.length-blocked.length,
  navErrors:failedNav.length,failedWithoutNav:blocked.filter(r=>!failedNav.includes(r)).map(r=>r.file),
  fixedCompilationOnly:blocked.filter(r=>r.current.ok).length,stillBlocked:blocked.filter(r=>!r.current.ok).map(r=>r.file),
  productionPass:rows.filter(r=>r.current.ok).length,
  localOnly:rows.filter(r=>r.closure===1).length,
  cycles:[...components.values()].sort((a,b)=>b.length-a.length)};
const probes={};
for(const [file,symbol] of Object.entries({
  bag:'createBag',exchange:'quoteTrade',storage:'jsonSlot',events:'createEvents',loot:'rng',rules:'apply',quests:'createQuests',shop:'createShop',save:'readSave',world:'createWorld',
  dynamics:'createDynamics','physics-view':'mapPointer',input:'createInput',actions:'createPress',physics:'createPhysics',
  terrain:'sample',combat:'createCombat',nav:'createNav',capabilities:'findPages',industry:'createIndustry',
  responses:'createResponses',hud:'createHud',view:'createView',objects:'createObjects',mods:'createMods'
})){
  const entry=base+(file==='mods'?'mods/index':file)+'.js';
  const classic=await compile(entry,symbol);
  probes[symbol]={file:name(entry),classic,current:await compile(entry,symbol,production.format)};
}
const {events,game}=JSON.parse(fs.readFileSync('platform/lab/works/city.json','utf8'));
const commands=events.filter(e=>e.command==='exec'&&e.by==='Codex');
const listed=events.find(e=>e.command==='exit'&&e.number===1).detail.split('\n').filter(n=>entries.includes(base+n));
const design=events.find(e=>e.command==='design').detail;
const terms='存档 生产 航线 船队 航行 任务 地图 海域 经营 资源 岛屿 建造 航海 轨迹 天气 探索 潮汐 移动 材料 建筑 战斗 速度 视野 事件 结局'.split(' ');
const book=capabilityBook();
const index=await directory();
const discovery={
  modules:index.length,exports:index.reduce((n,r)=>n+r.names.length,0),nodeOnly:index.filter(r=>r.node).map(r=>name(r.file)),
  pageCount:book.size,
  pathOrImport:[...book.values()].filter(p=>/src\/act|\bimport\b/.test(p.body)).map(p=>p.id),
  terms:findPages(book,terms.filter(t=>design.includes(t))),
  // A separate engineering vocabulary, not questions the model asked.
  engineering:findPages(book,['交易','商店','库存','背包','读档','长按','随机','碰撞']),
};
const evidence={
  recordedTurns:events.filter(e=>e.command==='prompt').length,commands:commands.length,listed,
  references:commands.filter(e=>/(?:^|[\s/])src(?:\/|\s*\||$)/m.test(e.detail)).map(e=>e.number),
  work:await repack(game)
};
// Deliberately omit a required dependency to test failure at a public boundary.
// This is an invalid caller, never an assertion about a real player's save.
const env={state:{wallet:{gold:20}}},effects=[{pay:4},{give:'ore',n:1}];
const missingBag={before:env.state.wallet.gold};
try{
  missingBag.preflight=canApply(effects,env);
  missingBag.applied=apply(effects,env);
}catch(error){missingBag.error=error.message;}
missingBag.after=env.state.wallet.gold;
const results={summary,discovery,evidence,probes,missingBag,rows};
if(!evidence.work.identical||missingBag.preflight||missingBag.before!==missingBag.after||
   !isDeepStrictEqual(summary.stillBlocked,discovery.nodeOnly)||index.some(r=>r.error))process.exitCode=1;
if(process.argv.includes('--browser')){
  const {checkBrowser}=await import('./reuse-probes.mjs');
  const image=events.find(e=>e.command==='docker run').detail.split(' ').at(-1);
  const tests=await checkBrowser(options,image);
  results.browser=tests;
  const values=Object.fromEntries(tests.map(t=>[t.id,t.result]));
  results.behavior={
    input: isDeepStrictEqual(values.input,{press:[null,'hold',null],center:[10,5],outside:null}),
    trade: isDeepStrictEqual(values.trade?.after,[12,2,2])&&!!values.trade?.rejected&&
      isDeepStrictEqual(values.trade.after,values.trade.final)&&isDeepStrictEqual(values.trade,values.standaloneTradeESM)&&
      isDeepStrictEqual(values.trade,values.standaloneTrade),
    wrappedSave: isDeepStrictEqual(values.save?.kept,{fleet:[{name:'A'}],bag:{coin:170},story:[1,0],docked:true}),
    replay: isDeepStrictEqual(values.physics,{result:'won',lights:1,spent:1}),
  };
  if(tests.some(t=>t.errors.length||!t.result||t.result.error)||!Object.values(results.behavior).every(Boolean))process.exitCode=1;
}
if(process.argv.includes('--json'))console.log(JSON.stringify(results,null,2));
else{
  console.log(summary);console.log('缺少背包的错误调用',missingBag);
  console.log('记录共',evidence.commands,'条模型命令，首次列出',listed.length,'个 JS 文件。重打包',evidence.work);
  console.log('目录',book.size,'页。抽查词中没有返回条目的词',discovery.terms.filter(t=>!t.hits.length).map(t=>t.term));
  if(results.browser)console.log(JSON.stringify(results.browser,null,2),results.behavior);
  console.table(Object.entries(probes).map(([symbol,p])=>({symbol,file:p.file,
    localFilesBefore:graph.get(base+p.file).size,classicBytes:p.classic.bytes??'不通过',productionBytes:p.current.bytes??'—'})));
}

// Compile only the recorded JS and CSS as text. Do not run the bundle,
// follow paths from the work, or allow resolution into the host checkout.
async function repack({files,pack}){
  const root=fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(),'glf-audit-')));
  try{
    const allowed=new Map();
    for(const [file,entry] of Object.entries(files)){
      if(/^[a-z]+[.](?:css|js)$/.test(file))allowed.set(path.join(root,file),entry.body);
    }
    const b=await build({...options,absWorkingDir:root,entryPoints:['game.js'],plugins:[{
      name:'recorded-files',
      setup(api){
        api.onResolve({filter:/.*/},a=>{
          const p=path.resolve(root,a.path);
          if(!allowed.has(p))throw Error('未记录的依赖 '+a.path);
          return {path:p};
        });
        api.onLoad({filter:/.*/},a=>({contents:allowed.get(a.path),loader:path.extname(a.path).slice(1)}));
      },
    }]});
    const actual=Object.fromEntries(b.outputFiles.map(f=>[path.extname(f.path).slice(1),Buffer.from(f.contents).toString('base64')]));
    return {inputs:Object.keys(b.metafile.inputs),identical:isDeepStrictEqual(actual,pack)};
  }finally{fs.rmdirSync(root)}
}
