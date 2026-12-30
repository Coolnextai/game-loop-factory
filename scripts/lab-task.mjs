import {randomUUID,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {openBox} from './lab-box.mjs';
import {projectSource} from './lab-project.mjs';
import {motionTool} from './motion-service.mjs';
import {authorOutput} from '../platform/lab/trace.js';
import {desktopSession} from './codex-desktop.mjs';
import {digest,watchOriginal} from './lab-review.mjs';
import {demoOf,livePlan,liveRequest,liveRoom,packId,readStage,sampleRef,stageTool,stepRef} from './lab-live.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
export const emptyBrief='从零创作一款全新的原创游戏。请做一部内容充实、值得长时间投入的完整作品，不做小游戏。所有创意由你决定。';
const designBrief='先独立完成构思。这一轮不用工具，只返回一个 JSON 对象，title 写游戏名，design 写你的完整构思。';
const rankedBrief='请先独立构思四份原创方案。由你自己决定优先想实现哪一个，按你的偏好从高到低排序。只会开发其中一款。这一轮不用工具，只返回 JSON 对象，choices 为四项数组，每项的 title 是游戏名，design 是该方案的完整设计。';
const original='现在把你自己设计的游戏真正做出来。独立负责底层代码、作品内容、界面与测试，直接使用隔离工具写入文件、运行命令并自查修复。请实现完整作品，别停在演示、计划或小样。面向中文玩家。';
const revision='现在实际修改 /work 里的原作副本，先看原有实现和操作，按真实源码调整方案。只改这次要求的体验，不从头重做，不替换原来的验证脚本。请自行写入文件，运行并检查修改前后玩家能观察到的结果，修好发现的问题。';
const environment=`工程环境：workbox_exec 在断网的 /work 执行 sh 命令。每条命令从 /work 开始，文件保留。可用 heredoc 写文件。可以直接改写和增加底座源码（src/act），也可以自行编写所需的新模块，按需查阅。没有人替你补内容。
按自己的构思决定实现。可选用 node /kit/find.mjs search "需求" 搜索现有代码，show 标识 查看接口和限制，try 标识 在隔离浏览器实测，list 浏览目录。可以完全跳过、修改副本或自行编写，不需要为了现成代码改变设计。
交付入口 game.js。打包后在空白浏览器 body 中运行，可用本地 ES 模块、导入 CSS 和内嵌资源。只打包入口可达的依赖，无外部请求。独立存档使用 localStorage.getItem/setItem，合计上限 524288 个 JSON 字符，需要确认落盘可 await localStorage.flush()。已装 Node、esbuild、Playwright Core 和浏览器，工程的可选模块及调用方式见 /work/package.json，已装依赖见 /kit/package.json。
构建用 node /kit/build.mjs，输出 play.html。启动检查用 node /kit/check.mjs，截图 /tmp/preview.png 可用 workbox_view 查看。可自写测试，浏览器路径 process.env.CHROME_BIN，在容器中用 --no-sandbox。不能使用其他环境。最后报告实际实现、操作、测试和不足。`;
const tool=(name,description,key)=>({type:'function',name,description,
  inputSchema:{type:'object',properties:{[key]:{type:'string'}},required:[key],additionalProperties:false}});
export const toolSpecs=[tool('workbox_exec','在本次隔离工作区中执行一条 sh 命令。返回退出码和输出。','command'),
  tool('workbox_view','查看隔离工作区中的 PNG 或 JPEG。','file'),motionTool];
const previewTool={type:'function',name:'workbox_preview',
  description:'把当前改动交给本机创作者提前试玩。how 写怎样操作和预期结果。check 写异步 Playwright 函数体，可用 page、ui（游戏 FrameLocator）、frame()、assert、save()、waitSave、reload()，详见 /kit/playtest.mjs。用真实输入操作本次改动，观察结果符合要求才返回 true。不要输出日志。失败可重试。',
  inputSchema:{type:'object',properties:{how:{type:'string'},check:{type:'string'}},required:['how','check'],additionalProperties:false}};
const textResult=(text,success=true)=>({contentItems:[{type:'inputText',text}],success});

export async function workboxCall(box,name,args){
  if(name==='workbox_motion'){
    try{return textResult(JSON.stringify(await box.motion(args)));}
    catch(e){return textResult(e.message,false);}
  }
  if(name==='workbox_view'){
    try{return {contentItems:[{type:'inputImage',imageUrl:await box.view(args.file)}],success:true};}
    catch(e){return textResult(e.message,false);}
  }
  if(name!=='workbox_exec')throw Error('未授权的工具');
  const {code,text}=await box.execute(args.command);
  return textResult('exit '+code+'\n'+authorOutput(text),code===0);
}

export function revisionBrief(title,brief){
  return '只追改现有作品《'+title+'》，不生成新游戏。创作者的要求：'+brief+
    '\n先独立考虑怎样改好这一次体验。第一轮不用工具，只返回 JSON 对象，title 写本次修改的简短名称，design 写你的构思。下一轮会提供原作副本。';
}

export async function develop({wish='',source,emit,signal,boxFactory=openBox,sessionFactory=desktopSession,beforeBuild,choose,onDraft,room,
  guidance=true,sharedPlan}){
  const base=room&&/^[0-9a-f]{40}$/.test(source?.game.base)?source.game.base:
    execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
  if(source&&!wish.trim())throw Error('请写明要修改的内容');
  const brief=wish.trim()||emptyBrief;
  const originalProject=source?.game.original||source?.game.parent?.project;
  const parent=source?{title:source.game.title,digest:source.digest,base:source.game.base,
    ...(originalProject?{project:originalProject}:{})}:undefined;
  let box,session,plan,title,build,sent=false,chain=Promise.resolve();
  const ask=async content=>{
    emit('prompt',content);
    return session.ask([{role:'user',content}],{signal,onTrace:({command,detail,...meta})=>emit(command,detail,meta)});
  };
  async function dispatch(name,args){
    if(!build)return textResult('请先完成本轮的独立构思。',false);
    if(signal.aborted)throw Error('已停止');
    if(name==='workbox_preview'&&(onDraft||room)){
      if(sent&&!room)return textResult('首份草稿已保留，请继续完成正式交付。');
      if(typeof args?.how!=='string'||!args.how.trim()||args.how.length>240)
        return textResult('请用 240 字以内说明怎样试这次变化。',false);
      try{
        const {pack,number,files,delta}=await box.preview(args.check,!!room);
        signal.throwIfAborted();
        if(room){
          const label=typeof args.title==='string'&&args.title.trim()?args.title.trim().slice(0,48):title;
          room.publish({base,brief,title:label,how:args.how.trim(),demo:demoOf(args.demo),pack,number,files,delta,parent});
          sent=true;
          return textResult('本阶段已独立保存并交给创作者试玩。请继续未完成的要求。');
        }
        onDraft({title,how:args.how.trim(),pack,number,...(originalProject?{parent}:{})});
        sent=true;
        return textResult('草稿已可独立试玩，请继续完成正式交付。');
      }catch(e){return textResult(e.message,false);}
    }
    return workboxCall(box,name,args);
  }
  try{
    session=sessionFactory({lab:{tools:room?[...toolSpecs,stageTool]:onDraft?[...toolSpecs,previewTool]:toolSpecs,instructions:'只遵循本次创作要求。所有执行和文件操作只可通过提供的隔离工具完成，不能访问宿主。仅输出公开进展和结果。',
      call(name,args){const task=chain.then(async()=>{
        const result=await dispatch(name,args);
        const feedback=build&&room?.take();
        if(feedback)result.contentItems.push({type:'inputText',text:feedback});
        return result;
      });chain=task.catch(()=>{});return task;}}});
    const context=originalProject?'\n原工程介绍：'+(source.game.about||parent.title)+'。拿到工程后先核对实际实现，可根据发现调整初步方案。':'';
    const request=source?revisionBrief(parent.title,brief)+context+(room?'\n'+livePlan:''):brief+'\n'+(choose?rankedBrief:designBrief);
    // Research only. Replaying one public change plan in fresh workboxes
    // keeps the design fixed. No reviewer or previous implementation travels.
    if(sharedPlan){
      if(!source||choose||sharedPlan.request!==request||sharedPlan.parent!==source.digest||
        !JSON.parse(sharedPlan.reply)?.design?.trim())throw Error('对照方案、原稿或要求不一致');
      emit('design/request',request);
      emit('comparison','沿用同一份追改方案，独立实现。方案原文如下。\n'+sharedPlan.reply);
    }
    let design=sharedPlan?sharedPlan.reply:await ask(request);
    let pick='';
    if(choose){
      const {choices}=JSON.parse(design);
      if(!Array.isArray(choices)||choices.length!==4||
        !choices.every(c=>typeof c?.title==='string'&&c.title.trim()&&typeof c.design==='string'&&c.design.trim()))
        throw Error('无法核实候选构思及作者排序，已保留原始回复');
      const rank=await choose(choices);
      design=JSON.stringify(choices[rank]);
      pick='这次开发你排在第 '+(rank+1)+' 位的方案。\n';
    }
    try{plan=JSON.parse(design);}catch{plan={design};}
    title=typeof plan?.title==='string'?plan.title.slice(0,80):'原创作品';
    const steps=room&&Array.isArray(plan?.steps)?plan.steps.filter(s=>typeof s==='string').slice(0,24).map(s=>s.slice(0,100)):null;
    emit('design',String(plan?.design??design),{title,...(steps?{steps}:{})});
    signal.throwIfAborted();
    box=await boxFactory({signal,emit,base,source,needs:guidance?{wish:brief,design:String(plan?.design??design)}:undefined});
    if(beforeBuild)await beforeBuild();
    signal.throwIfAborted();
    build=true;
    const inherited=sharedPlan?'只修改《'+parent.title+'》的副本。创作者要求：'+brief+
      '\n已确定的追改方案原文：\n'+sharedPlan.reply+'\n':'';
    const preview=room?liveRequest+room.take():onDraft?'\n本次要求的变化刚能实际操作时，请尽早用 workbox_preview 交一份独立草稿，然后继续开发。只保留首份通过的草稿，预览失败不妨碍最后交付。':'';
    const project=originalProject?'\n这是完整工程副本，game.js 连接原始关卡 '+originalProject.levelFile+
      '、resources.js、src/act/main.js 和原有素材。只在副本内修改，保留独立运行。':'';
    let report=await ask(inherited+pick+(source?revision:original)+'\n'+environment+project+preview);
    let requested=false,attempt=0;
    for(;;){
      await chain;
      if(signal.aborted)throw Error('已停止');
      const feedback=room?.take();
      if(feedback){
        report=await ask(feedback+'\n在同一副本继续修改，并交付可操作的阶段。');
        continue;
      }
      if(room&&!sent&&!requested){
        requested=true;
        report=await ask('还没有交出可玩的阶段。请现在用 workbox_preview 真实操作并保存本次改动。');
        continue;
      }
      try{
        const result=await box.finish();
        if(signal.aborted)throw Error('已停止');
        const late=room?.take();
        if(late){
          report=await ask(late+'\n请根据这条补充继续开发，再交付。');
          continue;
        }
        room?.seal();
        emit('ready','构建与启动检查通过',{title});
        return {base,brief,title,design,report,parent,...result};
      }catch(e){
        if(signal.aborted||attempt++>=2)throw e;
        emit('reject',e.message);
        report=await ask('本次构建或启动没有通过。请在同一工作区自行修复并重新验证。原始报错如下。\n'+e.message);
      }
    }
  }finally{session?.close();await box?.close();}
}

export const labRoot=path.join(os.homedir(),'.local','share','game-loop-factory','runs');
const valid=id=>/^[0-9a-f-]{36}$/.test(id);

// Keep the exact bytes returned by workbox_view. Do not re-read a mutable
// path, duplicate the image in the event stream, or publish it with a work.
function localScreens(dir){
  let remaining=64*1024*1024;
  return imageUrl=>{
    const match=typeof imageUrl==='string'&&imageUrl.match(/^data:image\/(png|jpeg);base64,/);
    if(!match||imageUrl.length>6*1024*1024)return {screenError:'图片读取失败'};
    const bytes=Buffer.from(imageUrl.slice(match[0].length),'base64');
    if(!bytes.length||bytes.length>4*1024*1024)return {screenError:'图片大小无效'};
    const png=match[1]==='png';
    if((png?bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a':
      bytes.subarray(0,3).toString('hex')!=='ffd8ff'))return {screenError:'图片格式无效'};
    const screen=createHash('sha256').update(bytes).digest('hex')+'.'+match[1];
    const file=path.join(dir,screen);
    if(!fs.existsSync(file)){
      if(bytes.length>remaining)return {screenError:'本次截图已达 64 MiB，保留查看记录'};
      try{fs.writeFileSync(file,bytes,{mode:0o600,flag:'wx'});}
      catch{return {screenError:'本机未能存下截图'};}
      remaining-=bytes.length;
    }
    return {screen};
  };
}
// The browser chooses only a published key, saved stage or completed local run. No
// source code, paths, git references or build commands cross the HTTP API.
export function revisionSource(ref,get,site,step){
  let game;
  if(typeof ref!=='string')throw Error('原作编号无效');
  if(/^project:[a-z0-9-]{1,48}$/.test(ref)){
    game=projectSource(ref.slice(8),site);
  }else if(/^work:[a-z0-9-]{1,48}$/.test(ref)){
    const key=ref.slice(5),dir=path.join(root,'platform/lab/works');
    const published=JSON.parse(fs.readFileSync(path.join(dir,'index.json'),'utf8'));
    if(published.some(entry=>entry.key===key))game=JSON.parse(fs.readFileSync(path.join(dir,key+'.json'),'utf8')).game;
  }else if(sampleRef.test(ref)){
    const [,key,n]=sampleRef.exec(ref),dir=path.join(root,'platform/lab/live/examples');
    const published=JSON.parse(fs.readFileSync(path.join(dir,'index.json'),'utf8'));
    if(published.some(entry=>entry.key===key)){
      const file=path.join(dir,key,'step-'+n+'.json');
      if(fs.existsSync(file))game=JSON.parse(fs.readFileSync(file,'utf8'));
    }
  }else if(stepRef.test(ref)){
    const [,id,n]=stepRef.exec(ref);
    game=step?.(id,n);
  }else if(ref.startsWith('run:')&&valid(ref.slice(4))){
    const id=ref.slice(4);
    if(get(id,0)?.state==='completed')game=get(id,0,true);
  }
  if(!game?.files?.['game.js']||!Array.isArray(game.delta))throw Error('没有找到已完成的原作');
  const digest=createHash('sha256').update(JSON.stringify(game.delta.map(d=>[d.file,d.op,d.hash]))).digest('hex');
  return {game,digest};
}

export function labJobs({site,directory=labRoot,run=develop,reviewFactory=watchOriginal,screenOriginals=false,ranked=false}={}){
  let active;
  const readers=new Map();
  const runDir=id=>path.join(directory,id);
  const stage=(id,n)=>readStage(directory,id,n);
  function create(wish,ref,review=false,screen=screenOriginals&&review,ordered=ranked&&review,live=false){
    if(active)throw Error('已有开发任务正在进行');
    if(review&&ref!==undefined)throw Error('对照只适用于独立构思');
    if(screen&&!review)throw Error('先对照构思才能选择重合时停稿');
    if(ordered&&!review)throw Error('选稿需要独立对照');
    const source=ref===undefined?undefined:revisionSource(ref,get,site,stage);
    if(live&&!(source?.game.original||source?.game.parent?.project))throw Error('请选择白模或它的已有阶段');
    if(source&&!wish.trim())throw Error('请写明要修改的内容');
    const id=randomUUID(),dir=runDir(id),controller=new AbortController(),started=Date.now();
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    const log=path.join(dir,'events.jsonl');
    const storeScreen=localScreens(dir);
    const observer=review?reviewFactory({directory:dir,done:()=>readers.delete(id)}):null;
    if(observer)readers.set(id,observer);
    let comparison;
    const job=active={id,controller,events:[],state:'running',started};
    let bytes=0;
    function emit(command,detail='',meta={}){
      if(command==='view')meta=storeScreen(meta.imageUrl);
      if(command==='item/agentMessage/delta'&&job.events.at(-1)?.command===command&&Date.now()-started-job.events.at(-1).ms<2500)return;
      const event={ms:Date.now()-started,command,detail,...meta},line=JSON.stringify(event)+'\n';
      bytes+=Buffer.byteLength(line);
      if(bytes>48*1024*1024){controller.abort();return;}
      fs.appendFileSync(log,line,{mode:0o600});job.events.push(event);
      if(command==='design'&&!comparison)comparison=observer?.design(meta.title,detail);
      if(command==='failed')observer?.stop();
    }
    const brief=wish.trim()||emptyBrief;
    const room=live?(job.room=liveRoom(dir,emit,controller.signal)):undefined;
    if(live)fs.writeFileSync(path.join(dir,'live.json'),JSON.stringify({started,wish:brief,from:ref}),{mode:0o600});
    const origin=live?{live:true,from:ref,source:{title:source.game.title,how:source.game.how,demo:demoOf(source.game.demo)}}:{};
    emit('start',brief,{started,...origin,...(review?{review:true}:{}),...(screen?{screenOriginals:true}:{})});
    if(source)emit('original','修改《'+source.game.title+'》的独立副本 · 原稿 '+source.digest);
    if(source?.game.original)emit('project/source',source.game.original.levelFile+' · SHA-256 '+source.game.original.sha256);
    const timer=setTimeout(()=>controller.abort(),7200000);timer.unref();
    const choose=ordered?async choices=>{
      controller.signal.throwIfAborted();
      emit('screen','整批匿名比较 '+choices.length+' 份候选，作者还未收到开发要求');
      const result=await observer.select(choices,brief);
      controller.signal.throwIfAborted();
      const winner=result?.rows.find(row=>row.id===result.pick);
      if(!winner)throw Error('没有可核实的选稿结果，保留全部候选，未进入开发');
      const index=choices.findIndex(c=>digest(c.design)===winner.ref&&c.title===winner.title);
      if(index<0)throw Error('选稿与作者原文不符，未进入开发');
      emit('selection',result.proof.input,{title:winner.title});
      emit('screen','选中《'+winner.title+'》\n'+result.why);
      return index;
    }:undefined;
    const beforeBuild=screen?async()=>{
      emit('screen','等待独立构思对照，作者还未收到开发要求');
      const result=await comparison;
      controller.signal.throwIfAborted();
      if(!result?.pairs?.length)
        throw Error('这次无法核实创意差异，原稿已保留');
      const hits=result.pairs.filter(p=>p.level==='核心重合').length;
      if(hits)throw Error('与 '+hits+' 份独立首稿的核心取舍重合，保留构思，不进入开发');
      if(result.pairs.some(p=>p.level==='证据不足'))throw Error('这次无法核实创意差异，原稿已保留');
      emit('screen','已对照 '+result.pairs.length+' 份独立首稿，未发现核心重合');
    }:undefined;
    function onDraft(draft){
      controller.signal.throwIfAborted();
      fs.writeFileSync(path.join(dir,'draft.json'),JSON.stringify(draft),{mode:0o600,flag:'wx'});
      emit('draft',draft.how,{number:draft.number});
    }
    Promise.resolve().then(()=>run({wish,source,signal:controller.signal,emit,beforeBuild,choose,onDraft,room})).then(result=>{
      if(controller.signal.aborted)throw Error('已停止');
      fs.writeFileSync(path.join(dir,'game.json'),JSON.stringify(result),{mode:0o600});
      emit('completed',result.title,live?{hash:packId(result.pack)}:{});
      observer?.complete(result,job.events);
    }).catch(e=>emit('failed',controller.signal.aborted?'开发停止，容器已关闭。':e.message))
      .finally(()=>{active=null;clearTimeout(timer);});
    return id;
  }
  function cancel(id){
    if(active?.id===id)active.controller.abort();
    readers.get(id)?.stop();
  }
  function feedback(id,key,text,watching){
    if(!active?.room||active.id!==id)throw Error('这轮已结束，请从当前版本再改');
    active.room.add(key,text,watching);
  }
  function review(id){
    if(!valid(id))return null;
    const file=path.join(runDir(id),'review.json');
    if(!fs.existsSync(file))return null;
    const state=JSON.parse(fs.readFileSync(file,'utf8'));
    if(state.pending.length&&!readers.has(id)){
      state.issues.push(...state.pending.map(kind=>({kind,reason:'上次评审中断'})));
      state.pending=[];
    }
    return state;
  }
  function list(){
    return fs.existsSync(directory)?fs.readdirSync(directory).filter(valid).map(id=>{
      const file=path.join(runDir(id),'events.jsonl');
      return {id,started:fs.existsSync(file)?fs.statSync(file).birthtimeMs:0};
    }).sort((a,b)=>b.started-a.started).slice(0,30):[];
  }
  function liveList(){
    if(!fs.existsSync(directory))return [];
    return fs.readdirSync(directory).filter(valid).flatMap(id=>{
      const file=path.join(runDir(id),'live.json');
      if(!fs.existsSync(file))return [];
      try{return [{...JSON.parse(fs.readFileSync(file,'utf8')),id,running:active?.id===id}];}
      catch{return [];}
    }).sort((a,b)=>b.started-a.started).slice(0,100);
  }
  function get(id,since=0,game=false){
    if(!valid(id))return null;
    const dir=runDir(id),file=path.join(dir,game?'game.json':'events.jsonl');
    if(!fs.existsSync(file))return null;
    if(game)return JSON.parse(fs.readFileSync(file,'utf8'));
    const events=active?.id===id?active.events:fs.readFileSync(file,'utf8').trim().split('\n').map(x=>JSON.parse(x));
    return {id,events:events.slice(since),state:active?.id===id?'running':events.at(-1)?.command==='completed'?'completed':'failed'};
  }
  function draft(id){
    if(!valid(id))return null;
    const file=path.join(runDir(id),'draft.json');
    return fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):null;
  }
  function screen(id,name){
    if(!valid(id)||!/^[a-f0-9]{64}\.(png|jpeg)$/.test(name))return null;
    const file=path.join(runDir(id),name);
    if(!fs.existsSync(file))return null;
    return fs.readFileSync(file);
  }
  return {create,cancel,get,draft,list,liveList,screen,review,stage,feedback,stopReview:id=>readers.get(id)?.stop(),close(){
    active?.controller.abort();
    for(const observer of readers.values())observer.stop();
  }};
}
