import {player} from './play.js';

const $=s=>document.querySelector(s);
const thread=$('#thread'),input=$('textarea'),follow=$('#follow');
const desktop='http://127.0.0.1:4781',local=location.origin===desktop;
const params=new URLSearchParams(location.search),draft=new URLSearchParams(location.hash.slice(1));
const validId=s=>/^[a-f0-9-]{36}$/.test(s);
const slug=s=>/^[a-z0-9-]{1,48}$/.test(s||'');
const example=slug(params.get('example'))?params.get('example'):'';
const base={ref:'project:plain',title:'白模起点',level:'plain',how:'点进画面就能走。也可以让脚本试跑，按键或点一下随时接手。'};
const versions=[],commands=new Map(),feedback=new Map();
let selected=base,latest=base,current,requested,running=false,busy=false,driving=false,loading=false;
let start=0,lastHash,activity='',cursor=0,attempt,auto=false;
let run=local&&validId(params.get('run'))?params.get('run'):'';
let pin=params.get('at')||draft.get('from');
if(location.hash){
  input.value=(draft.get('wish')||'').slice(0,input.maxLength);
  history.replaceState(null,'',location.pathname+location.search);
}
function node(tag,text,cls){
  const el=document.createElement(tag);
  if(cls)el.className=cls;
  if(text)el.textContent=text;
  return el;
}
function link(label,url){
  const a=node('a',label);a.href=url;return a;
}
async function json(url,body){
  const res=await fetch(url,body?{method:'POST',headers:{'Content-Type':'application/json','x-glf-desktop':'local'},body:JSON.stringify(body)}:{cache:'no-store'});
  const data=await res.json().catch(()=>null);
  if(!res.ok||!data)throw Error(data?.why||'没有读到记录，请检查本机工坊。');
  return data;
}
function notice(text=''){
  $('#notice').textContent=text;$('#notice').hidden=!text;
}
function ui(){
  $('#connection').textContent=running?'开发中':run?'本机记录':example?'实录回放':local?'本机':'在线试玩';
  $('#connection').classList.toggle('online',running||local&&!run&&!example);
  $('#pulse').hidden=!running;
  $('#anchor').textContent=(running?'补充到本轮 · 正在看「':'从这里继续 · ')+selected.title+(running?'」':'');
  $('#post span').textContent=local?running?'补充':'发送':'带到本机 ↗';
  $('#post').disabled=busy||!input.value.trim()||(!running&&loading);
  $('#account').textContent=running?'下一次工具返回或本轮收尾时交给 Codex。停止后可另选起点。':
    local?'发送后由本机 Codex 在副本上开发，使用已登录账号额度。':'线上可玩每一版。发起修改需先打开本机工坊。';
  if(!local){
    const a=link('打开本机 ↗',desktop+'/lab/live/'+(example?'?example='+example+'&at='+encodeURIComponent(selected.ref):''));
    a.target='_blank';a.rel='noopener noreferrer';$('#account').append(a);
  }
  $('#signal').textContent=driving?'演示中':current?'可操作':'载入中';
  $('#signal').classList.toggle('online',!!current);
  $('#demo').disabled=!current||loading;
  $('#demo span').textContent=driving?'接手':'脚本试玩';
  $('#demo').classList.toggle('on',driving);
}
function banner(){
  $('#arrived').hidden=!latest||latest===current||loading;
  if(latest)$('#arrived').textContent='试最新一版 · '+latest.title+' →';
}
function remember(){
  const url=new URL(location.href);
  if(follow.checked)url.searchParams.delete('at');
  else url.searchParams.set('at',selected.ref);
  history.replaceState(null,'',url);
}
function take(){
  if(auto&&loading&&current){game.cancel();requested=null;auto=false;}
  if(follow.checked){follow.checked=false;remember();}
  banner();
}
const game=player($('#scene'),{
  loaded(v){
    current=selected=v;requested=null;auto=false;
    $('#title').textContent=v.title;
    $('#how').textContent=v.how||base.how;
    versions.forEach(x=>x.button.setAttribute('aria-pressed',String(v===x)));
    v.button.scrollIntoView({block:'nearest',inline:'nearest'});
    ui();banner();
    if(follow.checked&&v!==latest)show(latest,true);
  },
  playing:take,
  state(on){driving=on;ui();},
  loading(on){
    loading=on;$('#loading').hidden=!on;
    $('#loading').textContent='正在打开'+(requested?.title||'白模')+'…';
    ui();banner();
  },
  problem(text){
    requested=null;auto=false;selected=current||base;follow.checked=false;
    remember();notice(text);ui();banner();
  }
});
function show(v,automatic=false,force=false){
  if(automatic&&(!follow.checked||!current||loading||current===v))return;
  if(!automatic){pin='';follow.checked=false;}
  selected=v;remember();
  if(!force&&current===v){game.cancel();requested=null;ui();banner();return;}
  auto=automatic;requested=v;game.show(v);
}
function version(v){
  const old=versions.find(x=>x.ref===v.ref);
  latest=old||v;
  if(old){banner();return old;}
  const b=v.button=node('button');
  b.append(node('em',String(versions.length).padStart(2,'0')),v.title);
  b.onclick=()=>show(v);
  b.setAttribute('aria-pressed','false');
  versions.push(v);$('#rail').append(b);$('#total').textContent=versions.length+' 版';
  if(v===base){requested=v;game.show(v);}
  else if(pin===v.ref)show(v);
  else if(!pin)show(v,true);
  banner();return v;
}
follow.checked=!pin;
follow.onchange=()=>{
  pin='';remember();
  if(follow.checked)show(latest,true);
  else take();
};
$('#arrived').onclick=()=>show(latest);
$('#demo').onclick=()=>{take();game.demo(!driving);};
$('#reload').onclick=()=>show(current||selected,false,true);
$('#full').onclick=()=>document.body.classList.toggle('wide');
addEventListener('keydown',e=>{if(e.key==='Escape')document.body.classList.remove('wide');});
function nearEnd(){return thread.scrollHeight-thread.clientHeight-thread.scrollTop<72;}
function bottom(){thread.scrollTop=thread.scrollHeight;$('#bottom').hidden=true;}
$('#bottom').onclick=bottom;
thread.onscroll=()=>{$('#bottom').hidden=nearEnd();};
function entry(text,cls='info'){
  const div=node('div',text,'entry '+cls);thread.append(div);return div;
}
function detail(label,text,log=false){
  let parent=thread;
  if(log){
    if(!thread.lastElementChild?.classList.contains('log'))thread.append(node('div','','log'));
    parent=thread.lastElementChild;
  }
  const d=node('details'),s=node('summary',label);
  d.append(s);parent.append(d);
  const data={d,s,text};
  d.ontoggle=()=>{if(d.open&&!d.querySelector('pre'))d.append(node('pre',data.text));};
  return data;
}
const clock=ms=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0');
function refUrl(ref){
  const [kind,id,n]=ref.split(':');
  if(kind==='sample'&&slug(id)&&/^[1-9][0-9]?$/.test(n))return './examples/'+id+'/step-'+n+'.json';
  if(!local||!validId(id))return;
  if(kind==='step'&&/^[1-9][0-9]?$/.test(n))return '../api/'+id+'/step/'+n;
  if(kind==='run')return '../api/'+id+'/game';
}
function parentVersion(ref,source){
  if(!ref||ref===base.ref){latest=base;banner();return;}
  const url=refUrl(ref);if(!url)return;
  const [kind,id,n]=ref.split(':');
  const target=kind==='sample'?'?example='+id:'?run='+id;
  const a=link('回看上轮对话与阶段 ↗',target+'&at='+encodeURIComponent(ref));
  a.target='_blank';a.rel='noopener';
  entry('').append(a);
  version({ref,title:source?.title||'上轮'+(n?' · 阶段 '+n:' · 完成版'),how:source?.how,demo:source?.demo,url});
}
function record(e){
  const text=e.detail||'',n=e.number,time=clock(e.ms);
  switch(e.command){
    case 'start':
      start=e.started;activity='正在连接桌面版';
      $('.opening')?.remove();
      parentVersion(e.from,e.source);entry(text,'user');
      break;
    case 'prompt': detail('查看发给 Codex 的原文',text);break;
    case 'design':
      entry(text,'reply');
      if(e.steps?.length)entry('初步安排\n'+e.steps.map((s,i)=>(i+1)+'  '+s).join('\n'));
      break;
    case 'message':
      if(!text.trim().startsWith('{')||!text.includes('"design"'))entry(text.replaceAll('**',''),'reply');
      activity='正在开发';break;
    case 'feedback':{
      const el=node('small','已排队 · '+e.watching);feedback.set(e.key,el);
      entry(text,'user').append(el);break;
    }
    case 'feedback/sent':
      for(const key of e.keys||[]){
        const el=feedback.get(key);if(el)el.textContent='已交给 Codex · '+time;
      }
      break;
    case 'exec':{
      const title=time+'  #'+n+'  '+text.split('\n')[0];
      const data=detail('… '+title,text,true);data.title=title;commands.set(n,data);
      activity='执行 #'+n+' · '+text.slice(0,90);break;
    }
    case 'exit':{
      const data=commands.get(n);
      if(data){
        data.s.textContent=(e.code?'× ':'✓ ')+data.title;
        data.d.classList.toggle('bad',!!e.code);
        data.text+='\n\n退出码 '+e.code+'\n'+text;
        if(data.d.open)data.d.querySelector('pre')?.remove();
        if(data.d.open)data.d.append(node('pre',data.text));
      }
      activity='命令 #'+n+(e.code?' 返回异常':' 已结束');break;
    }
    case 'diff':
      detail('改动 · '+text,(e.changed||[]).map(c=>c.file+'\n'+c.patch).join('\n'),true);break;
    case 'view':
      if(run&&/^[a-f0-9]{64}\.(png|jpeg)$/.test(e.screen)){
        const shot=link(time+'  查看画面 · '+text,'../api/'+run+'/screen/'+e.screen);
        shot.target='_blank';shot.rel='noopener';thread.append(shot);
      }
      break;
    case 'stage':{
      const ref=run?'step:'+run+':'+e.step:'sample:'+example+':'+e.step;
      const v=version({ref,title:e.title,how:text,demo:e.demo,url:refUrl(ref)});
      lastHash=e.hash;
      const b=node('button',time+'  ·  试玩 '+e.title+'  →','phase');
      b.onclick=()=>show(v);thread.append(b);entry(text);activity='已交付阶段 '+e.step;break;
    }
    case 'completed':
      if(run&&(!lastHash||lastHash!==e.hash)){
        const ref='run:'+run;version({ref,title:text,how:'本轮完成版',url:refUrl(ref)});
      }
      entry(time+' · 本轮完成，可选择任一版继续。','done');break;
    case 'failed':case 'reject':case 'cancelled':entry(text||'开发已中断，已交付阶段仍可玩。','problem');break;
    case 'item/agentMessage/delta':activity='正在回复 · '+text;break;
    case 'turn/started':activity='Codex 正在处理';break;
    case 'thread/started':activity='已连接 Codex';break;
    case 'docker build':case 'docker run':case 'restore':case 'dependencies':case 'ready':
      detail(time+'  '+({'docker build':'准备环境','docker run':'启动副本',restore:'还原工程',dependencies:'检查依赖',ready:'完成启动检查'})[e.command],text,true);
      activity=text;break;
  }
}
function events(list){
  const tail=nearEnd();
  for(const e of list)record(e);
  if(tail)bottom();
  else $('#bottom').hidden=nearEnd();
  $('#pulse span').textContent=activity;
}
setInterval(()=>{
  if(running&&start)$('#pulse time').textContent=clock(Math.max(0,Date.now()-start));
},500);
async function poll(id){
  try{
    const data=await json('../api/'+id+'?since='+cursor);
    if(id!==run)return;
    running=data.state==='running';
    if(cursor===0&&!data.events[0]?.live){
      running=false;notice('这个项目请在隔离开发中打开。');ui();return;
    }
    events(data.events);cursor+=data.events.length;
    if(!running&&data.state==='failed'&&!thread.lastElementChild?.classList.contains('problem'))
      entry('本轮已中止。已交付的阶段可以接着改。','problem');
    ui();
    if(running)setTimeout(()=>poll(id),850);
  }catch(err){
    if(id!==run)return;
    $('#pulse span').textContent='连接中断，正在重试';
    if(running)setTimeout(()=>poll(id),3000);
    else notice(err.message);
  }
}
function openRun(id){
  run=id;running=true;cursor=0;start=0;lastHash=null;
  feedback.clear();commands.clear();
  $('#trace').href='../?run='+id;$('#trace').hidden=false;
  $('#stop').disabled=false;
  ui();poll(id);
}
$('#stop').onclick=async()=>{
  $('#stop').disabled=true;
  try{await json('../api/'+run+'/stop',{});$('#pulse span').textContent='正在停止';}
  catch(err){notice(err.message);$('#stop').disabled=false;}
};
input.oninput=ui;
input.onkeydown=e=>{
  if(e.key==='Enter'&&!e.isComposing&&!e.shiftKey){e.preventDefault();if(!$('#post').disabled)$('form').requestSubmit();}
};
$('form').onsubmit=async e=>{
  e.preventDefault();
  const wish=input.value.trim(),from=selected.ref;
  if(!wish||busy||(!running&&loading))return;
  if(!local){
    const url=new URL(desktop+'/lab/live/');
    if(example)url.searchParams.set('example',example);
    url.hash=new URLSearchParams({wish,from}).toString();
    window.open(url,'_blank','noopener,noreferrer');return;
  }
  busy=true;notice();ui();
  try{
    if(running){
      const watching=selected.title.slice(0,100);
      if(!attempt||attempt.text!==wish||attempt.watching!==watching||attempt.run!==run)
        attempt={key:crypto.randomUUID(),text:wish,watching,run};
      await json('../api/'+run+'/feedback',{key:attempt.key,text:wish,watching});
      attempt=null;
    }else{
      const {id}=await json('../api/start',{from,wish,live:true});
      history.pushState(null,'','?run='+id);
      pin='';follow.checked=true;latest=selected;banner();
      openRun(id);
    }
    if(input.value.trim()===wish)input.value='';
    bottom();
  }catch(err){notice(err.message);}
  finally{busy=false;ui();}
};
window.onpopstate=()=>location.reload();
const samples=json('./examples/index.json').catch(()=>[]);
$('#recent').onclick=async()=>{
  const panel=$('#records');
  panel.replaceChildren();$('dialog').showModal();
  if(local){
    try{
      for(const job of await json('../api/live')){
        const a=link(job.wish.slice(0,66),'?run='+job.id);
        a.prepend(node('small',(job.running?'开发中 · ':'')+new Date(job.started).toLocaleString()));
        panel.append(a);
      }
    }catch(err){panel.append(node('p',err.message));}
  }
  for(const s of await samples)panel.append(link('实录 · '+s.title,'?example='+s.key));
};
$('#close').onclick=()=>$('dialog').close();
async function replay(){
  const data=await json('./examples/'+example+'/record.json');
  $('#trace').href='./examples/'+example+'/record.json';$('#trace').hidden=false;
  const info=node('div','已完成的开发实录 · 可直接试玩每一版','entry info');
  thread.prepend(info);
  if(params.get('play')!=='1'||pin){
    events(data.events);
    info.append(link('按 8 倍速回看过程 ↗','?example='+example+'&play=1'));
    thread.scrollTop=0;ui();return;
  }
  const end=link('直接看全部阶段 →','?example='+example);
  info.append(end);
  $('#connection').textContent='实录 · 8 倍速';
  let index=0;
  const begin=performance.now();
  function advance(){
    if(run)return;
    const ms=(performance.now()-begin)*8,first=index;
    while(index<data.events.length&&data.events[index].ms<=ms)index++;
    if(index>first)events(data.events.slice(first,index));
    if(index<data.events.length)setTimeout(advance,100);
    else{end.remove();ui();}
  }
  advance();
}
version(base);ui();
if(run)openRun(run);
else if(example)replay().catch(e=>notice(e.message));
else{
  samples.then(list=>{
    for(const s of list){
      const a=link('看一次真实开发  ·  '+s.title+' →','?example='+s.key+'&play=1');
      if(!run){a.className='phase';thread.append(a);}
    }
  });
  if(local)json('../api/live').then(list=>{
    const job=list.find(x=>x.running);
    if(job&&!run){
      const a=link('回到正在开发的项目 →','?run='+job.id);
      a.className='phase';thread.prepend(a);
    }
  }).catch(e=>notice(e.message));
}
