// Use the app server shipped in the desktop application. The browser never
// sees a login, a filesystem, or the underlying bidirectional RPC transport.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';

export function desktopExecutable() {
  const roots=['/Applications',path.join(os.homedir(),'Applications')];
  const files=process.env.GLF_CODEX_DESKTOP ? [process.env.GLF_CODEX_DESKTOP] :
    roots.flatMap(root=>['ChatGPT.app','Codex.app'].flatMap(app=>
      ['codex-cli/CodexCLI.app/Contents/MacOS/codex','codex'].map(f=>path.join(root,app,'Contents/Resources',f))));
  for (const file of files) {
    if(!path.isAbsolute(file))continue;
    try {fs.accessSync(file,fs.constants.X_OK); if(fs.statSync(file).isFile())return file;} catch{}
  }
  throw Error('找不到桌面应用附带的 Codex 服务。请安装桌面版，或设置 GLF_CODEX_DESKTOP 指向应用内的可执行文件。');
}

export function desktopReply(messages,{signal,onTrace,probe=false,timeout=180000,launch=spawn}={}) {
  const exe=desktopExecutable();
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'glf-session-'));
  const env={};
  for(const k of ['HOME','USER','PATH','TMPDIR','LANG','CODEX_HOME','SYSTEMROOT','USERPROFILE','APPDATA','LOCALAPPDATA','HTTPS_PROXY','NO_PROXY'])
    if(process.env[k])env[k]=process.env[k];
  return new Promise((resolve,reject)=>{
    const args=['app-server','--listen','stdio://'];
    const child=launch(exe,args,{stdio:['pipe','pipe','ignore'],cwd,env});
    const lines=createInterface({input:child.stdout,crlfDelay:Infinity});
    const timer=setTimeout(()=>fail('桌面创作超时，请缩短愿望或稍后重试。'),timeout);
    const cancel=()=>fail('已停止桌面创作。');
    let closed=false,threadId,answer='',phase='';
    // Only expose known calls and public answer counts, never RPC parameters,
    // account details, notification bodies, reasoning, or diagnostic output.
    const trace=(command,detail)=>onTrace?.({command,detail});
    trace(['codex',...args].join(' '),'启动桌面服务');
    let chars=0,lastDelta=0;
    const send=(method,params,id)=>{
      child.stdin.write(JSON.stringify({method,params,id})+'\n');
      const label={initialize:'连接桌面版','account/read':'检查登录','thread/start':'创建隔离会话','turn/start':'提交本轮创作请求'};
      if(label[method])trace(method,label[method]);
    };
    const finish=(error,value)=>{
      if(closed)return;
      closed=true;
      clearTimeout(timer);signal?.removeEventListener('abort',cancel);
      lines.close();
      child.stdin.end();
      child.kill();
      if(error)reject(error);else resolve(value);
    };
    function fail(info){finish(new Error(info));}
    child.on('close',()=>{
      fs.rmSync(cwd,{recursive:true,force:true});
      if(!closed)fail('桌面服务已退出，请重新打开桌面版并检查登录。');
    });
    child.on('error',()=>fail('无法启动桌面应用的创作服务。'));
    child.stdin.on('error',()=>fail('与桌面应用的连接中断。'));
    if (signal?.aborted)return cancel();
    signal?.addEventListener('abort',cancel,{once:true});
    lines.on('line',line=>{
      if(closed)return;
      let m;try{m=JSON.parse(line);}catch{return fail('桌面服务返回了无法识别的消息。');}
      const {params:p,method,id,result}=m;
      // No remote command, approval, or tool request is ever forwarded.
      if(method && id!=null)return fail('本次创作仅允许返回作品数据。');
      if(m.error){
        const reason=String(m.error.message||'');
        if(/isolatedDynamicTools|isolated_dynamic_tools|dynamic tools/i.test(reason))return fail('请使用支持隔离创作会话的桌面版。');
        return fail('无法完成桌面'+phase+'，请核对桌面版及登录状态。');
      }
      if(id===1){
        send('initialized',{});
        phase='登录检查';send('account/read',{refreshToken:false},2);
      } else if(id===2){
        if(!result?.account?.type?.startsWith('chatgpt'))return fail('请先通过 ChatGPT 登录 Codex 桌面版。');
        if(probe)return finish(null,true);
        phase='会话创建';
        const instructions=messages.filter(m=>m.role==='system').map(m=>m.content).join('\n');
        send('thread/start',{cwd,ephemeral:true,approvalPolicy:'never',sandbox:'read-only',
          isolatedDynamicTools:true,dynamicTools:[],environments:[],
          baseInstructions:'你在玩法工坊内负责设计和编写游戏数据。不要执行命令、访问文件、调用外部工具或输出 Markdown。只输出完整的 JSON 对象。',developerInstructions:instructions||'仅根据输入的游戏需求输出 JSON。'},3);
      } else if(id===3){
        threadId=result?.thread?.id;
        if(!threadId)return fail('桌面版未能创建创作会话。');
        phase='创作';
        const text=messages.filter(m=>m.role!=='system').map(m=>m.role==='assistant'?'上次回答 '+m.content:m.content).join('\n');
        send('turn/start',{threadId,input:[{type:'text',text,text_elements:[]}],effort:'medium'},4);
      } else if(method==='turn/started' && threadId && p.threadId===threadId){
        trace(method,'已接收请求，等待返回作品数据');
      } else if(method==='item/agentMessage/delta' && threadId && p.threadId===threadId && typeof p.delta==='string'){
        chars+=p.delta.length;
        if(Date.now()-lastDelta>250){
          lastDelta=Date.now();
          trace(method,'已收到 '+chars+' 个字符');
        }
      } else if(method==='item/completed' && threadId && p.threadId===threadId && p.item?.type==='agentMessage'){
        answer=p.item.text;
      } else if(method==='turn/completed' && p.threadId===threadId){
        if(p.turn?.status!=='completed'||!answer)return fail('桌面版没有交回完整回复。请检查网络、登录和可用额度。');
        trace(method,'收到完整回复 · '+answer.length+' 个字符');
        finish(null,answer);
      }
    });
    phase='连接';send('initialize',{clientInfo:{name:'glf_studio',title:'玩法工坊',version:'1.0.0'},capabilities:{experimentalApi:true}},1);
  });
}
