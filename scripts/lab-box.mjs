// All untrusted commands, compilers and browser checks run inside one disposable
// container. No bind mounts, host file writes, host shell evaluation or sockets.
import {spawn,execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {generateMotion,requestFields} from './motion-service.mjs';

const repo=fileURLToPath(new URL('..',import.meta.url)),imageDir=path.join(repo,'scripts/lab-image');
const MB=1024*1024;
export const limits=['--network=none','--read-only','--init','--cap-drop=ALL','--security-opt=no-new-privileges',
  '--user=1000:1000','--cpus=3','--memory=2g','--memory-swap=2g','--pids-limit=256','--shm-size=128m',
  '--tmpfs=/work:rw,nosuid,nodev,uid=1000,gid=1000,mode=0700,size=128m',
  '--tmpfs=/tmp:rw,nosuid,nodev,uid=1000,gid=1000,mode=0700,size=384m'];
function docker(args,{input,signal,timeout=90000,limit=MB,progress,soft=false}={}){
  return new Promise((resolve,reject)=>{
    if(signal?.aborted)return reject(Error('已停止'));
    const child=spawn('docker',args,{cwd:repo,signal,timeout,killSignal:'SIGKILL',stdio:['pipe','pipe','pipe']});
    let out='',err='',overflow=false;
    for(const [stream,isErr] of [[child.stdout,false],[child.stderr,true]]){
      stream.setEncoding('utf8');
      stream.on('data',chunk=>{
        progress?.(chunk);
        if(out.length+err.length+chunk.length<=limit){if(isErr)err+=chunk;else out+=chunk;}
        else overflow=true;
      });
    }
    child.on('error',e=>reject(Error(signal?.aborted?'已停止':e.code==='ENOENT'?'未找到 Docker，请启动本机 Docker。':e.message)));
    child.stdin.on('error',()=>{});child.stdin.end(input);
    child.on('close',(code,killed)=>{
      if(killed||code==null)return reject(Error('隔离任务超时或中断，已终止环境'));
      if(overflow&&!soft)return reject(Error('隔离输出超过上限'));
      if(code!==0&&!soft)return reject(Error((err||out||'Docker 未能执行').slice(-1500)));
      resolve({code,out,err:err+(overflow?'\n[输出过长，已截断]':'')});
    });
  });
}
const asText=entry=>entry?.body??'';
function difference(a,b){
  if(a?.binary||b?.binary)return '二进制文件 '+(a?.size||0)+' → '+(b?.size||0)+' 字节';
  if((a?.size||0)+(b?.size||0)>2*MB)return '大文件，见完整源码';
  if(!a||!b)return asText(a||b).split('\n').map(line=>(b?'+':'-')+line).join('\n');
  // Use fixed names. Neither file names nor source become host command lines.
  const dir=mkdtempSync(path.join(tmpdir(),'glf-diff-'));
  try{
    writeFileSync(path.join(dir,'before'),a.body);writeFileSync(path.join(dir,'after'),b.body);
    try{return execFileSync('diff',['-u','before','after'],{cwd:dir,encoding:'utf8',timeout:3500,maxBuffer:5*MB});}
    catch(e){return e.status===1?String(e.stdout).split('\n').slice(2).join('\n'):'见完整源码';}
  }finally{rmSync(dir,{recursive:true,force:true});}
}
export function changes(before,after){
  const result=[];
  for(const file of new Set([...Object.keys(before),...Object.keys(after)])){
    const a=Object.hasOwn(before,file)?before[file]:null,b=Object.hasOwn(after,file)?after[file]:null;
    if(a?.hash===b?.hash)continue;
    result.push({file,op:!b?'删除':!a?'新增':'修改',patch:difference(a,b),hash:b?.hash});
  }
  return result;
}

// Emitted bytes are different from observed calls. Neither proves that a
// particular rule caused a player-visible result. Keep new files separate.
export function dependencyReport(modules,calls,initial,current){
  const report={base:[],own:[],packages:[],calls:null};
  for(const {file,bytes} of modules){
    const original=Object.hasOwn(initial,file);
    if(original&&file.startsWith('src/act/')){
      const same=Object.hasOwn(current,file)&&initial[file].hash===current[file].hash;
      report.base.push({file,bytes,changed:!same});
    }else if(file.includes('node_modules/'))report.packages.push({file,bytes});
    else report.own.push({file,bytes});
  }
  const included=new Set(report.base.map(m=>m.file));
  if(calls)report.calls=calls.filter(c=>included.has(c.file));
  return report;
}

export async function openBox({emit,signal,base,source,needs,commandTimeoutMs=360000}){
  const id='glf-'+randomUUID();
  const close=()=>docker(['rm','-f',id],{timeout:15000,soft:true}).catch(()=>{});
  const run=(args,options={})=>docker(['exec','-i',id,...args],{signal,...options});
  const snapshot=async(prev={})=>{
    const input=JSON.stringify(Object.fromEntries(Object.entries(prev).map(([k,v])=>[k,v.hash])));
    const {out}=await run(['node','/kit/files.cjs'],{input,limit:60*MB});
    const next=JSON.parse(out);
    for(const [k,v] of Object.entries(next))if(v.body==null){
      if(!Object.hasOwn(prev,k)||prev[k].hash!==v.hash)throw Error('文件快照无效');
      next[k]=prev[k];
    }
    return next;
  };
  try{
    emit('docker build','准备隔离镜像，仅由工坊的固定工具目录构建');
    const {out}=await docker(['build','--quiet',imageDir],{signal,timeout:900000});
    const image=out.trim().split('\n').at(-1);
    if(!/^sha256:[\da-f]{64}$/.test(image))throw Error('镜像构建失败');
    emit('docker run',limits.join(' ')+' '+image);
    await docker(['run','-d','--rm','--name',id,...limits,image,'sleep','7200'],{signal});
    signal.addEventListener('abort',close,{once:true});
    const input=execFileSync('git',['archive',base,'src/act','LICENSE'],{cwd:repo,maxBuffer:64*MB});
    await run(['tar','-xf','-'],{input});
    const project=await run(['node','/kit/project.mjs',...(needs?['--needs']:[])],{input:JSON.stringify(needs)});
    emit('project',project.err+project.out);
    await run(['sh','-c','git init -q && git add . && git -c user.name=Studio -c user.email=studio@localhost commit -qm base']);
    const initial=await snapshot();
    if(source){
      const {files,delta}=source.game;
      const input=JSON.stringify({files,delta:delta.map(({file,op,hash})=>({file,op,hash}))});
      await run(['node','/kit/restore.cjs'],{input});
      if(source.game.original&&!source.game.pack){
        const original=await run(['node','/kit/build.mjs','--export'],{limit:18*MB});
        source.game.pack=JSON.parse(original.out);
      }
      // Let git diff in the box compare against the supplied work, too.
      await run(['sh','-c','git add -f . && git -c user.name=Studio -c user.email=studio@localhost commit --allow-empty -qm original']);
      emit('restore','已校验并还原《'+source.game.title+'》独立副本 · '+Object.keys(files).length+' 份文件');
    }
    const start=source?await snapshot(initial):initial;
    let prev=start,seq=0;
    emit('snapshot','独立工作目录 /work · 底座 '+base.slice(0,8)+' · '+Object.keys(initial).length+' 个文件');
    async function record(number){
      const next=await snapshot(prev),changed=changes(prev,next);
      prev=next;
      if(changed.length)emit('diff',changed.map(c=>c.op+' '+c.file).join('，'),{number,changed});
    }
    async function execute(command,by='Codex'){
      if(typeof command!=='string'||!command.trim()||command.includes('\0')||Buffer.byteLength(command)>120000)
        return {code:2,text:'命令为空或过长，请分段执行（每次小于 120 KB）。'};
      const number=++seq;
      emit('exec',command,{number,by});
      // Leave time to collect the in-box timeout, partial output and file diff.
      const r=await run(['node','/kit/command.cjs',String(commandTimeoutMs),command],
        {soft:true,limit:256*1024,timeout:commandTimeoutMs+15000});
      const text=[r.out,r.err].filter(Boolean).join('\n');
      emit('exit',text,{number,code:r.code,by});
      await record(number);
      return {code:r.code,text};
    }
    return {execute,close,
      async preview(check,keepSource=false){
        if(typeof check!=='string'||!check.trim()||check.length>8000)throw Error('请提供不超过 8000 字的操作检查');
        const number=++seq,by='Codex';
        emit('exec','workbox_preview\n'+check,{number,by});
        try{
          // The check uses the same offline privileges as workbox_exec.
          const input="import {preview} from '/kit/preview.mjs'\nawait preview(async ({page,ui,frame,assert,save,waitSave,reload})=>{\n"+check+"\n})";
          const r=await run(['node','--input-type=module','-'],{input,limit:18*MB,timeout:90000});
          const pack=JSON.parse(r.out);
          if(pack?.format!=='esm'||typeof pack.js!=='string'||!pack.js||typeof pack.css!=='string')
            throw Error('草稿运行包无效');
          if(source?.game.pack?.js===pack.js&&source.game.pack.css===pack.css)
            throw Error('草稿与原版相同');
          // The parent may be gone when the creator returns to this point.
          // Require the checked tree to remain unchanged throughout the test.
          let snapshotData;
          if(keepSource){
            const next=await snapshot(prev);
            if(changes(prev,next).length)throw Error('操作检查期间工作区发生变化，请重新提交此阶段');
            const delta=changes(initial,next).map(({file,op,hash})=>({file,op,hash}));
            const files=Object.fromEntries(delta.filter(c=>c.op!=='删除').map(c=>[c.file,next[c.file]]));
            if(!files['game.js'])throw Error('没有可继续修改的入口');
            snapshotData={files,delta};
          }
          emit('exit',keepSource?'阶段操作通过':'草稿操作通过',{number,by,code:0});
          return {pack,number,...snapshotData};
        }catch(e){
          emit('exit',e.message,{number,by,code:1});throw e;
        }finally{await record(number);}
      },
      async motion(args){
        const request=requestFields(args),number=++seq,by='Codex';
        emit('exec','workbox_motion '+JSON.stringify(request),{number,by});
        try{
          const {meta,take}=await generateMotion(request,signal);
          signal.throwIfAborted();
          const file='motion-'+randomUUID()+'.json';
          await run(['node','-e',"const f=require('node:fs'); f.writeFileSync(process.argv[1],f.readFileSync(0),{flag:'wx'})",file],{input:JSON.stringify(take)});
          const report={file,...meta,duration:take.dur,points:Object.keys(take.points),
            axes:'path[i] 为相对起点的 [左,前]。points[部位][i] 为本帧相对脚下的 [左,上,前] 米。时间 i/fps。grip 和 tip 是白模单手剑的参考挂点。',
            height:'clearance[i] 为原片最低脚离地高度，仅供设计。实际起落由 flight 和物理控制器决定。samples 为 [帧,左,前,原离地高度]。',
            samples:take.path.flatMap((p,i)=>i%Math.round(meta.fps/5)===0||i===meta.frames-1?[[i,...p,take.clearance[i]]]:[])};
          await record(number);
          emit('exit',JSON.stringify(report),{number,by,code:0});
          return report;
        }catch(e){
          emit('exit',e.message,{number,by,code:1});throw e;
        }
      },
      async view(file){
        if(typeof file!=='string'||file.length>500||file.includes('\0'))throw Error('图片路径无效');
        let imageUrl;
        try{
          imageUrl=(await run(['node','/kit/files.cjs','image',file],{limit:6*MB})).out;
          return imageUrl;
        }finally{emit('view',file,{imageUrl});}
      },
      async finish(){
        const number=++seq,by='工坊';
        emit('exec','node /kit/check.mjs --export',{number,by});
        let result;
        try{
          const r=await run(['node','/kit/check.mjs','--export'],{limit:19*MB});
          result=JSON.parse(r.out);
          emit('exit',JSON.stringify(result.state)+' /tmp/preview.png\n'+r.err,{number,by,code:0});
        }catch(e){
          emit('exit',e.message,{number,by,code:1});throw e;
        }finally{await record(number);}
        const {pack,modules,calls}=result;
        const delta=changes(initial,prev);
        const files=Object.fromEntries(delta.filter(c=>c.op!=='删除').map(c=>[c.file,prev[c.file]]));
        if(!Object.hasOwn(files,'game.js'))throw Error('未交付 game.js');
        const revision=source?changes(start,prev):undefined;
        if(revision){
          const inputs=new Set(modules.map(m=>m.file));
          if(!revision.some(c=>inputs.has(c.file)||c.op==='删除'&&/\.(?:m?js|css|json)$/.test(c.file)))
            throw Error('没有发现能进入作品的修改。请在现有源码副本实际完成所要求的改动。');
        }
        const evidence=dependencyReport(modules,calls,initial,prev);
        emit('dependencies',evidence.base.length+' 个底座文件进入包，'+
          (evidence.calls===null?'启动调用未能采集':evidence.calls.length+' 处底座函数在启动检查中运行'));
        return {pack,delta,files,evidence,revision};
      }};
  }catch(e){await close();throw e;}
}
