// The outer studio never imports or evaluates a game's code. Use an opaque,
// scripts-only iframe and exchange only a bounded save for this one build.
async function boot(code,css,initial,module,notifyInput,compression){
  const values=new Map(Object.entries(initial));
  let seq=0;
  const pending=new Map();
  addEventListener('message',e=>{
    if(e.source!==parent||e.data?.type!=='glf-saved')return;
    pending.get(e.data.id)?.(e.data.ok);
  });
  const save=id=>{
    const data=Object.fromEntries(values);
    if(JSON.stringify(data).length>524288)throw new DOMException('超过存档容量','QuotaExceededError');
    if(parent!==window)parent.postMessage({type:'glf-save',data,id},'*');
  };
  const storage={
    get length(){return values.size;},key:i=>[...values.keys()][i]??null,
    setItem(k,v){
      k=String(k);
      const before=values.get(k);
      values.set(k,String(v));
      try{save();}catch(error){
        if(before===undefined)values.delete(k);else values.set(k,before);
        throw error;
      }
    },
    flush(){
      return new Promise((resolve,reject)=>{
        const id=++seq;
        const done=ok=>{
          clearTimeout(timer);pending.delete(id);
          if(ok)resolve();else reject(Error('存档未确认'));
        };
        const timer=setTimeout(()=>done(false),3000);
        pending.set(id,done);
        try{save(id);}catch{done(false);}
      });
    },
    getItem:k=>values.get(String(k))??null,removeItem(k){values.delete(String(k));save();},
    clear(){values.clear();save();}
  };
  Object.defineProperty(window,'localStorage',{value:storage});
  if(notifyInput){
    const report=e=>{
      if(!e.isTrusted||!globalThis.__glfLoaded)return;
      for(const kind of kinds)removeEventListener(kind,report,true);
      parent.postMessage({type:'glf-first-input'},'*');
    };
    const kinds=['pointerdown','keydown','wheel','touchstart'];
    for(const kind of kinds)addEventListener(kind,report,true);
  }
  const read=s=>new TextDecoder().decode(Uint8Array.from(atob(s),c=>c.charCodeAt(0)));
  const style=document.createElement('style');style.textContent=read(css);document.head.append(style);
  const script=document.createElement('script');
  if(module)script.type='module';
  const source=compression==='gzip'
    ?await new Response(new Blob([Uint8Array.from(atob(code),c=>c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
    :read(code);
  script.textContent=source+(module?'\n;globalThis.__glfLoaded=true;\n//# sourceURL=glf-game.mjs':'');
  document.body.append(script);
}
// Also used by the offline browser check with a throwaway store.
export function receiveSave(e,frame,store,key){
  if(e.source!==frame.contentWindow||e.origin!=='null'||e.data?.type!=='glf-save')return;
  const {data,id}=e.data;
  let ok=false;
  try{
    if(data&&typeof data==='object'&&!Array.isArray(data)&&Object.values(data).every(v=>typeof v==='string')){
      const value=JSON.stringify(data);
      if(value.length<=524288){store.setItem(key,value);ok=true;}
    }
  }catch{}
  if(Number.isSafeInteger(id))e.source.postMessage({type:'glf-saved',id,ok},'*');
}
export function playDocument({js,css,format,compression},initial={},defer=false,notifyInput=false){
  const args=JSON.stringify([js,css,initial,format==='esm',...(compression?[notifyInput,compression]:notifyInput?[true]:[])]).replaceAll('<','\\u003c');
  return `<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'unsafe-inline'; img-src data: blob:; font-src data: blob:; media-src data: blob:; connect-src data: blob:; worker-src blob:; base-uri 'none'; form-action 'none'">
<style>html,body{margin:0;height:100%}</style></head><body><script>${defer?"addEventListener('glf-check',()=>":""}(${boot})(...${args})${defer?",{once:true})":""}</script></body></html>`;
}
