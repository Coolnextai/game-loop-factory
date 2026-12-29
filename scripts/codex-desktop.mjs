// Use the app server shipped in the desktop application. The browser never
// sees a login, a filesystem, or the underlying bidirectional RPC transport.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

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

const studioRoot=fileURLToPath(new URL('..',import.meta.url)).replace(/[\\/]$/,'');
// Durable threads cannot use the temporary-thread-only dynamic tool catalog.
// Disable executors at launch, omit tool environments, check the thread itself.
const disabled=['shell_tool','unified_exec','apps','plugins','browser_use','hooks','multi_agent','multi_agent_v2','memories'];
const args=['app-server','--listen','stdio://',...disabled.flatMap(name=>['--disable',name])];

// One studio creation owns one thread. Both the login and the thread handle
// stay on this side of the transport. The browser never chooses a thread.
export function desktopSession({launch=spawn,lab,cwd=studioRoot,model=process.env.GLF_CODEX_MODEL,effort=process.env.GLF_CODEX_EFFORT||'max'}={}){
  const env={};
  for(const k of ['HOME','USER','PATH','TMPDIR','LANG','CODEX_HOME','SYSTEMROOT','USERPROFILE','APPDATA','LOCALAPPDATA','HTTPS_PROXY','NO_PROXY'])
    if(process.env[k])env[k]=process.env[k];
  const child=launch(desktopExecutable(),args,{stdio:['pipe','pipe','ignore'],cwd,env});
  const lines=createInterface({input:child.stdout,crlfDelay:Infinity});
  let seq=0,closed=false,turn,threadId,trace,initialized=false,named=false;
  const pending=new Map();
  function close(error=Error('桌面会话已断开。')){
    if(closed)return;
    closed=true;
    for(const {reject} of pending.values())reject(error);
    pending.clear();
    turn?.reject(error);
    lines.close();
    child.stdin.end();
    if(turn)child.kill();
    else setTimeout(()=>{if(child.exitCode==null)child.kill();},1500).unref();
  }
  child.on('close',()=>close(Error('桌面服务已退出，请检查登录。')));
  child.on('error',()=>close(Error('无法启动桌面应用的创作服务。')));
  child.stdin.on('error',()=>close(Error('与桌面应用的连接中断。')));
  const send=(method,params,id)=>child.stdin.write(JSON.stringify({method,params,id})+'\n');
  function call(method,params,detail){
    if(closed)throw Error('桌面会话已断开。');
    if(detail)trace(method,detail);
    return new Promise((resolve,reject)=>{
      pending.set(++seq,{method,resolve,reject});
      send(method,params,seq);
    });
  }
  // Keep arbitrary RPC payloads, account details and internal notifications
  // out of the stream. A public reply is delivered only at turn completion.
  lines.on('line',line=>{
    if(closed)return;
    let m;try{m=JSON.parse(line);}catch{return close(Error('无法读取桌面服务的回复。'));}
    const {params:p,method,id,result,error}=m;
    if(method && id!=null){
      // Only the local controller installs these tools. No app-server
      // approval, host shell or filesystem operation is forwarded.
      if(!lab||method!=='item/tool/call'||!turn||p?.threadId!==threadId||p.namespace||
        !lab.tools.some(t=>t.name===p.tool))return close(Error('本次创作拒绝了意外的工具请求。'));
      const current=turn;
      current.resetTimeout();
      Promise.resolve().then(()=>lab.call(p.tool,p.arguments)).then(result=>{
        if(closed||turn!==current)return;
        current.resetTimeout();
        child.stdin.write(JSON.stringify({id,result})+'\n');
      }).catch(e=>close(e));
      return;
    }
    if(id!=null){
      const req=pending.get(id);
      if(!req)return;
      pending.delete(id);
      if(error)req.reject(Error('桌面请求失败（'+req.method+'），请检查桌面版及登录状态。'+(lab&&req.method==='thread/start'?' '+String(error.message).slice(0,220):'')));
      else req.resolve(result);
      return;
    }
    if(!turn||!threadId||p?.threadId!==threadId)return;
    if(method==='item/started' && !(lab&&p.item?.type==='dynamicToolCall') && /toolCall|commandExecution|fileChange|webSearch|imageGeneration/i.test(p.item?.type))
      return close(Error('创作只接受数据回复，已停止工具请求。'));
    if(method==='turn/started')trace(method,lab?'桌面版已接收本轮开发请求':'已接收请求，等待返回作品数据');
    if(method==='item/agentMessage/delta' && typeof p.delta==='string'){
      // A long answer is still making progress. Only public response data
      // resets the timeout, never a status poll or a private notification.
      if(p.delta.length)turn.resetTimeout();
      turn.chars+=p.delta.length;
      if(Date.now()-turn.lastDelta>250){
        turn.lastDelta=Date.now();
        trace(method,'已收到 '+turn.chars+' 个字符');
      }
    }
    if(method==='item/completed' && p.item?.type==='agentMessage'){
      turn.answer=p.item.text;
      if(lab)trace('message',turn.answer);
    }
    if(method==='turn/completed'){
      if(p.turn?.status!=='completed'||!turn.answer)return close(Error('桌面版没有交回完整回复。请检查网络、登录和可用额度。'));
      trace(method,'收到完整回复 · '+turn.answer.length+' 个字符');
      turn.resolve(turn.answer);
      turn=null;
    }
  });
  async function selectModel(){
    let cursor;
    do{
      const page=await call('model/list',{limit:100,cursor},'检查可用模型与推理强度');
      const item=page.data.find(m=>model?m.model===model:m.isDefault);
      if(item)return item;
      cursor=page.nextCursor;
    }while(cursor);
  }
  async function connect(){
    trace(['codex',...args].join(' '),'启动桌面服务');
    await call('initialize',{clientInfo:{name:'glf_studio',title:'玩法工坊',version:'1.0.0'},capabilities:{experimentalApi:true}},'连接桌面版');
    send('initialized',{});
    const {account}=await call('account/read',{refreshToken:false},'检查登录');
    if(!account?.type?.startsWith('chatgpt'))throw Error('请先通过 ChatGPT 登录 Codex 桌面版。');
    const choice=await selectModel();
    if(!choice?.supportedReasoningEfforts.some(e=>e.reasoningEffort===effort))throw Error('当前桌面版不支持指定模型或推理强度，已停止，未换用其他模型。');
    model=choice.model;
    initialized=true;
  }
  async function start(){
    // Use the studio workspace. Standalone server project IDs can differ
    // from desktop sidebar IDs for the same local directory.
    const {config}=await call('config/read',{includeLayers:false,excludeOrigins:true,cwd},'停用本次创作不需要的外部工具');
    const mcp_servers=Object.fromEntries(Object.keys(config.mcp_servers||{}).map(name=>[name,{enabled:false}]));
    const result=await call('thread/start',{cwd,ephemeral:false,model,allowProviderModelFallback:false,
      approvalPolicy:'never',sandbox:'read-only',environments:[],selectedCapabilityRoots:[],
      config:{model_reasoning_effort:effort,project_doc_max_bytes:0,web_search:'disabled',mcp_servers},
      ...(lab?{dynamicTools:lab.tools,baseInstructions:lab.instructions,
        developerInstructions:'只使用工坊提供的隔离工具。'}:{
        baseInstructions:'只依据本会话收到的内容作答。不要执行命令、读取文件或使用工具。只返回完整 JSON 对象。',
        developerInstructions:'每轮遵循工坊给出的回复格式。'})},'新建保留历史的工坊会话');
    threadId=result.thread?.id;
    if(!threadId||result.thread.ephemeral!==false)throw Error('桌面版未能保存创作会话。');
    if(result.model!==model||result.reasoningEffort!==effort)throw Error('桌面会话的模型或推理强度不符，已停止。');
    if(result.instructionSources?.length)throw Error('会话载入了额外项目指令，已停止。');
    const tools=await call('mcpServerStatus/list',{threadId,limit:100,detail:'toolsAndAuthOnly'},'核对工具隔离');
    if(tools.nextCursor||tools.data.some(server=>Object.keys(server.tools??{}).length))throw Error('桌面会话仍有外部工具，已停止。');
    trace('thread/started','会话已建立',{threadId,model,effort});
  }
  function verify(thread){
    if(thread?.id!==threadId||thread.ephemeral!==false||thread.model!==model||thread.reasoningEffort!==effort)
      throw Error('无法核对桌面会话及模型设置，已停止。');
  }
  async function checkActive(current){
    if(current!==turn||current.checking||Date.now()-current.lastDelta<15000)return;
    current.checking=true;
    try{
      const {thread}=await call('thread/read',{threadId,includeTurns:false});
      if(turn!==current)return;
      verify(thread);
      if(thread.status?.type==='active')trace('thread/read',lab?'桌面服务确认本轮仍在执行':current.chars?'桌面服务仍在生成回复':'桌面服务确认本轮仍在运行，尚未输出正文');
    }catch(e){if(current===turn)close(e);}
    finally{current.checking=false;}
  }
  async function ask(messages,{signal,onTrace,probe=false,timeout=1800000}={}){
    if(trace)throw Error('请等待本轮创作结束。');
    if(closed||signal?.aborted)throw Error('已停止桌面创作。');
    trace=(command,detail,meta)=>onTrace?.({command,detail,...meta});
    let heartbeat,timer;
    const cancel=()=>close(Error('已停止桌面创作。'));
    const resetTimeout=()=>{
      clearTimeout(timer);
      timer=setTimeout(()=>close(Error('桌面创作超时，请稍后重试。')),timeout);
    };
    resetTimeout();
    signal?.addEventListener('abort',cancel,{once:true});
    try{
      if(!initialized)await connect();
      if(probe)return true;
      if(!threadId)await start();
      const text=[...messages.filter(m=>m.role!=='system'),...messages.filter(m=>m.role==='system')]
        .map(m=>m.role==='assistant'?'上次回答 '+m.content:m.content).join('\n');
      const done=new Promise((resolve,reject)=>{turn={resolve,reject,resetTimeout,chars:0,lastDelta:0};});
      heartbeat=setInterval(checkActive,15000,turn);
      const [,answer]=await Promise.all([call('turn/start',{threadId,model,effort,input:[{type:'text',text,text_elements:[]}]},'提交本轮创作请求'),done]);
      const {thread}=await call('thread/read',{threadId,includeTurns:false},'核对本轮会话、模型与推理强度');
      verify(thread);
      if(!named){
        let title;
        try{title=JSON.parse(answer)?.title;}catch{}
        const name=(lab?'工坊开发 · ':'玩法工坊 · ')+(typeof title==='string'?title.trim().replace(/\s+/g,' ').slice(0,36):'创作记录');
        await call('thread/name/set',{threadId,name});
        named=true;
        trace('thread/name/set',name);
      }
      return answer;
    }catch(e){close(e);throw e;}
    finally{clearInterval(heartbeat);clearTimeout(timer);signal?.removeEventListener('abort',cancel);trace=null;}
  }
  return {ask,close};
}

export async function desktopReply(messages,options={}){
  const session=desktopSession(options);
  try{return await session.ask(messages,options);}
  finally{session.close();}
}
