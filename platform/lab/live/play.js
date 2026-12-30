import {playDocument,receiveSave} from '../player.mjs';

// Runs inside the preview. The host provides only a short list of key holds.
// Use the same key handlers and simulation as a person. Never edit game state.
function controls(win){
  const notify=(name,info={})=>win.parent.postMessage({type:'studio/'+name,...info},'*');
  let timer,held=[],running=false,alive=true,ready=false;
  const key=(code,down)=>win.dispatchEvent(new win.KeyboardEvent(down?'keydown':'keyup',{code,bubbles:true,cancelable:true}));
  const release=()=>{held.forEach(code=>key(code,false));held=[];};
  function stop(){
    win.clearTimeout(timer);release();
    if(running){running=false;notify('idle');}
  }
  function take(e){
    if(!e.isTrusted)return;
    stop();notify('playing');
  }
  for(const kind of ['keydown','pointerdown','touchstart','wheel'])win.addEventListener(kind,take,true);
  win.addEventListener('pagehide',()=>{alive=false;stop();});
  win.document.addEventListener('visibilitychange',()=>{if(win.document.hidden)stop();});
  win.addEventListener('message',e=>{
    if(e.source!==win.parent||e.data?.type!=='studio/drive')return;
    stop();
    const list=e.data.keys;
    if(!Array.isArray(list)||!list.length||list.length>48||!ready)return;
    running=true;notify('running');
    let delay=0;
    function next(){
      const step=list.shift();
      if(!step||!Array.isArray(step.keys)||step.keys.length>4||!Number.isInteger(step.ms)||step.ms<35||(delay+=step.ms)>15000)return stop();
      const codes=step.keys.filter(k=>typeof k==='string'&&/^(Key[A-Z]|Digit[0-9]|Arrow(Up|Down|Left|Right)|Space|ShiftLeft)$/.test(k));
      held.filter(k=>!codes.includes(k)).forEach(k=>key(k,false));
      codes.filter(k=>!held.includes(k)).forEach(k=>key(k,true));
      held=codes;timer=win.setTimeout(next,step.ms);
    }
    next();
  });
  function check(){
    if(!alive)return;
    const curtain=win.document.querySelector('#curtain');
    if(win.__act?.steps>5&&(!curtain||Number(win.getComputedStyle(curtain).opacity)<0.05)){
      ready=true;notify('ready');
    }else win.requestAnimationFrame(check);
  }
  check();
}

const walk=[{keys:['KeyW'],ms:1150},{keys:['KeyW','ShiftLeft'],ms:780},
  {keys:['KeyW','Space'],ms:170},{keys:['KeyW'],ms:530},{keys:[],ms:440},
  {keys:['KeyA'],ms:820},{keys:['KeyS'],ms:1220}];

export function player(host,{loaded,playing,state,problem,loading}){
  let current,pending,request;
  // The sandbox keeps its working copy. A scripted visit must never write
  // into the player's wallet, party or checkpoint, even after a takeover.
  const temporary={setItem(){}};
  function abort(){
    request?.abort();
    if(pending){clearTimeout(pending.timeout);pending.frame.remove();pending=null;}
  }
  function fail(msg){
    abort();loading(false);problem(msg);
  }
  window.addEventListener('message',e=>{
    const slot=[pending,current].find(c=>c&&e.source===c.frame.contentWindow);
    if(!slot||e.origin!==(slot.version.level?location.origin:'null'))return;
    if(e.data?.type==='glf-save'){
      receiveSave(e,slot.frame,slot.trial?temporary:localStorage,slot.key);return;
    }
    if(slot===pending&&e.data?.type==='studio/ready'){
      clearTimeout(slot.timeout);
      current?.frame.remove();
      current=slot;pending=null;
      slot.frame.classList.remove('pending');
      loading(false);state(false);loaded(slot.version,slot.trial);
      if(slot.trial&&!pending)demo(true);
    }else if(slot===current){
      if(e.data?.type==='studio/playing')playing();
      if(e.data?.type==='studio/running')state(true);
      if(e.data?.type==='studio/idle')state(false);
    }
  });
  async function show(version,trial=false){
    abort();
    const ctrl=request=new AbortController();
    loading(true);
    try{
      const frame=document.createElement('iframe');
      frame.title='试玩 · '+version.title;
      frame.className='pending';
      const key='glf.live.'+version.ref;
      pending={frame,version,key,trial,timeout:setTimeout(()=>fail('这版未按时启动，原来的版本还在。可以重新载入。'),45000)};
      if(version.level){
        // Only the bundled, trusted whitebox may run with the studio origin.
        frame.addEventListener('load',()=>{
          const doc=frame.contentDocument;
          if(!doc)return;
          const script=doc.createElement('script');
          script.textContent='('+controls.toString()+')(window)';
          doc.head.append(script);
        },{once:true});
        frame.src='../../act/?level='+encodeURIComponent(version.level)+'&as=live-'+encodeURIComponent(version.level);
      }else{
        let pack=current?.version===version&&current.pack;
        if(!pack){
          const res=await fetch(version.url,{signal:ctrl.signal});
          if(!res.ok)throw Error('没有取到这一版，请检查本机工坊。');
          pack=(await res.json()).pack;
          if(ctrl.signal.aborted)return;
        }
        pending.pack=pack;
        let initial={};
        if(!trial)try{initial=JSON.parse(localStorage.getItem(key))||{};}catch{}
        frame.setAttribute('sandbox','allow-scripts allow-pointer-lock');
        const bridge='<script>('+controls.toString()+')(window)<\/script>';
        frame.srcdoc=playDocument(pack,initial).replace('</body>',()=>bridge+'</body>');
      }
      host.append(frame);
    }catch(e){if(!ctrl.signal.aborted)fail(e.message);}
  }
  function demo(enable){
    if(!current)return;
    const steps=current.version.demo;
    current.frame.contentWindow.postMessage({type:'studio/drive',keys:enable?(steps?.length?steps:walk):[]},'*');
    current.frame.focus();
  }
  return {show,demo,focus:()=>current?.frame.focus(),cancel(){abort();loading(false);}};
}
