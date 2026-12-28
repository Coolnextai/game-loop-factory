// The desktop companion is always loopback. Never take a host, an executable
// or a credential from a work, its URL or model output.
export const DESKTOP='http://127.0.0.1:4781';
const slot='glf.desktop.session';
export function connectedDesktop(){
  if(globalThis.location?.origin===DESKTOP)return {desktop:true};
  try{
    const token=sessionStorage.getItem(slot);
    if(token)return {desktop:true,token};
  }catch{}
  return null;
}

export function disconnectDesktop(){
  try{sessionStorage.removeItem(slot);}catch{}
}

export function pairDesktop(){
  return new Promise((resolve,reject)=>{
    const popup=window.open(DESKTOP+'/connect','_blank','popup,width=490,height=460');
    if(!popup){reject(Error('请允许打开本机连接窗口。'));return;}
    function finish(error){
      clearInterval(timer);window.removeEventListener('message',receive);
      popup.close();
      if(error)reject(error);else resolve();
    }
    function receive(e){
      if(e.origin!==DESKTOP||e.source!==popup||e.data?.type!=='glf-connect'||!/^[a-f0-9]{64}$/.test(e.data.token))return;
      try{sessionStorage.setItem(slot,e.data.token);}catch{return finish(Error('请允许当前标签页使用会话存储。'));}
      finish();
    }
    window.addEventListener('message',receive);
    const stop=Date.now()+90000;
    const timer=setInterval(()=>{
      if(popup.closed||Date.now()>stop)finish(Error('没有连接到桌面版。在本机工坊目录运行 npm run desktop 后重试。'));
    },500);
  });
}

// Decode at line boundaries, including split multibyte characters. Success
// always requires a terminal answer; a truncated stream cannot become a draft.
async function streamReply(response,onTrace){
  const reader=response.body.getReader(), decoder=new TextDecoder();
  let pending='';
  try{
    while(true){
      const {value,done}=await reader.read();
      pending+=decoder.decode(value,{stream:!done});
      let end;
      while((end=pending.indexOf('\n'))>=0){
        const data=JSON.parse(pending.slice(0,end));
        pending=pending.slice(end+1);
        if(data.event)onTrace?.(data.event);
        else if(data.why||typeof data.answer==='string')return data;
      }
      if(done)throw Error('incomplete');
    }
  }finally{reader.releaseLock();}
}

export async function askDesktop(connection,messages,{fetchImpl=globalThis.fetch,onTrace}={}){
  let response;
  try{
    response=await fetchImpl(DESKTOP+'/answer',{method:'POST',credentials:'omit',redirect:'error',
      headers:{Accept:onTrace?'application/x-ndjson':'application/json','Content-Type':'application/json','X-GLF-Desktop':connection.token||'local'},
      body:JSON.stringify({messages,...(connection.series?connection.continuation?{continuation:connection.continuation}:{begin:true}:{})})});
  }catch{throw Error('连不上本机 Codex。请确认桌面连接正在运行，或直接在本机工坊打开。');}
  if(response.status===403)throw Error('桌面连接已失效，请重新连接。');
  let body;
  try{
    body=response.headers?.get('content-type')?.startsWith('application/x-ndjson')
      ?await streamReply(response,onTrace):await response.json();
  }catch{throw Error('桌面回复中断或无法读取，请重试。');}
  if(!response.ok||body.why)throw Error(body.why||'桌面创作请求未完成。');
  if(connection.series){
    if(!/^[a-f0-9]{64}$/.test(body.continuation||''))throw Error('请重启本机工坊服务以保留同一条桌面会话。');
    connection.continuation=body.continuation;
  }
  try{return JSON.parse(body.answer);}catch{throw new SyntaxError('桌面版没有返回完整的 JSON。');}
}
