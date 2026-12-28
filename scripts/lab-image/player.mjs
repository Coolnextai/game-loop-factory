// The outer studio never imports or evaluates a game's code. Use an opaque,
// scripts-only iframe and exchange only a bounded save for this one build.
function boot(code,css,initial){
  const values=new Map(Object.entries(initial));
  const save=()=>{
    if(parent!==window)parent.postMessage({type:'glf-save',data:Object.fromEntries(values)},'*');
  };
  const storage={
    get length(){return values.size;},key:i=>[...values.keys()][i]??null,
    setItem(k,v){values.set(String(k),String(v));save();},
    getItem:k=>values.get(String(k))??null,removeItem(k){values.delete(String(k));save();},
    clear(){values.clear();save();}
  };
  Object.defineProperty(window,'localStorage',{value:storage});
  const read=s=>new TextDecoder().decode(Uint8Array.from(atob(s),c=>c.charCodeAt(0)));
  const style=document.createElement('style');style.textContent=read(css);document.head.append(style);
  const script=document.createElement('script');script.textContent=read(code);document.body.append(script);
}
export function playDocument({js,css},initial={}){
  const args=JSON.stringify([js,css,initial]).replaceAll('<','\\u003c');
  return `<!doctype html><html lang="zh"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'unsafe-inline'; img-src data: blob:; font-src data: blob:; media-src data: blob:; worker-src blob:; base-uri 'none'; form-action 'none'">
<style>html,body{margin:0;height:100%}</style></head><body><script>(${boot})(...${args})</script></body></html>`;
}
