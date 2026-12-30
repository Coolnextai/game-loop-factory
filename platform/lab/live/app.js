import {stageBrowser,playTimeline} from './stages.js';
import {player} from './play.js';

const $=s=>document.querySelector(s);
const thread=$('#thread'),input=$('textarea'),follow=$('#follow');
const desktop='http://127.0.0.1:4781',local=location.origin===desktop;
const params=new URLSearchParams(location.search),draft=new URLSearchParams(location.hash.slice(1));
const validId=s=>/^[a-f0-9-]{36}$/.test(s);
const slug=s=>/^[a-z0-9-]{1,48}$/.test(s||'');
const example=slug(params.get('example'))?params.get('example'):'';
let exampleTitle='';
const base={ref:'project:plain',title:'白模起点',level:'plain',how:'点进画面就能走。也可以让脚本试跑，按键或点一下随时接手。'};
const versions=[],commands=new Map(),feedback=new Map();
let selected=base,latest=base,current,requested,running=false,busy=false,driving=false,loading=false,trial=false;
let start=0,lastHash,activity='',cursor=0,attempt,auto=false;
let run=local&&validId(params.get('run'))?params.get('run'):'';
let stopReplay,commandCount=0,reviewFirst=!!example&&params.get('play')!=='1'&&!run;
const seenShots=new Set();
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
  input.placeholder=running?'试过之后，接下来想改什么？':selected===base?'说说你想做的游戏…':'想在这一版上改什么？';
  $('#account').textContent=running?'下一次工具返回或本轮收尾时交给 Codex。停止后可另选起点。':
    local?'发送后由本机 Codex 在副本上开发，使用已登录账号额度。':'线上可玩每一版。发起修改需先打开本机工坊。';
  if(!local){
    const a=link('打开本机 ↗',desktop+'/lab/live/'+(example?'?example='+example+'&at='+encodeURIComponent(selected.ref):''));
    a.target='_blank';a.rel='noopener noreferrer';$('#account').append(a);
  }
  $('#signal').textContent=driving?'演示中':trial?'临时试玩':current?'可操作':'载入中';
  $('#signal').classList.toggle('online',!!current);
  $('#demo').disabled=!current||loading;
  $('#resume').hidden=!trial;
  $('#resume').disabled=loading;
  $('#reload').hidden=trial;
  $('#helpBtn').disabled=!current;
  $('#demo span').textContent=driving?'接手':trial?'再演示':current&&!current.demo&&!current.level?'试走':'脚本试玩';
  $('#demo').title=driving?'接手操作':current?.level?'用脚本在白模中试走':'从头演示，接手后也不会改动个人存档';
  $('#demo').classList.toggle('on',driving);
}
function banner(){
  $('#arrived').hidden=!latest||latest===current||loading;
  if(latest)$('#arrived').textContent='试最新版  →';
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
const stages=stageBrowser({versions,select:v=>show(v),focusGame:()=>current&&game.focus()});
const game=player($('#scene'),{
  loaded(v,temporary){
    trial=temporary;
    current=selected=v;requested=null;auto=false;
    stages.loaded(v);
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
    if(!current&&requested!==base&&!base.tried){base.tried=true;game.show(base);}
  }
});
function show(v,automatic=false,force=false){
  if(automatic&&(!follow.checked||!current||loading||current===v))return;
  if(!automatic){pin='';follow.checked=false;}
  selected=v;remember();
  if(!force&&current===v){game.cancel();requested=null;ui();banner();game.focus();return;}
  auto=automatic;requested=v;game.show(v);
}
function version(v){
  const old=versions.find(x=>x.ref===v.ref);
  latest=old||v;
  if(old){banner();return old;}
  stages.add(v);
  if(v===base){
    if(!reviewFirst){requested=v;game.show(v);}
  }else if(!reviewFirst){
    if(pin===v.ref)show(v);
    else if(!pin)show(v,true);
  }
  banner();return v;
}
follow.checked=!pin;
follow.onchange=()=>{
  pin='';remember();
  if(follow.checked)show(latest,true);
  else take();
};
$('#arrived').onclick=()=>show(latest);
$('#dismissIssue').onclick=()=>{$('#issue').hidden=true;game.focus();};
$('#demo').onclick=()=>{
  take();
  if(driving||current.level)game.demo(!driving);
  else{requested=current;game.show(current,true);}
};
$('#resume').onclick=$('#reload').onclick=()=>show(current||selected,false,true);
const manual=$('#manual');
$('#helpBtn').onclick=()=>{
  $('#manualTitle').textContent=current.title;
  $('#instructions').textContent=$('#how').textContent;
  $('#practice').textContent=current.level?'点进画面后用 WASD 行走，Shift 奔跑，空格跳跃，拖动转向。':
    (current.demo?'脚本会从头示范这版的操作。':'这版可用试走看看移动，具体操作请自己试。')+
    '按键或点进画面就能接手。演示和接手时使用临时进度，点「回到存档」恢复自己的游戏。';
  manual.showModal();
};
$('#closeHelp').onclick=$('#backToPlay').onclick=()=>manual.close();
manual.onclose=()=>game.focus();
$('#fold').onclick=()=>{
  const atEnd=nearEnd();
  const folded=thread.classList.toggle('quiet');
  $('#fold').setAttribute('aria-pressed',String(folded));
  $('#fold').title=folded?'显示执行记录':'收起执行记录';
  if(atEnd)bottom();
};
function nearEnd(){return thread.scrollHeight-thread.clientHeight-thread.scrollTop<72;}
function bottom(){thread.scrollTop=thread.scrollHeight;$('#bottom').hidden=true;}
$('#bottom').onclick=bottom;
thread.onscroll=()=>{$('#bottom').hidden=nearEnd();};
function entry(text,cls='info'){
  const div=node('div',text,'entry '+cls);
  if(text.length>260&&['user','reply'].includes(cls)){
    const cut=node('span',text.slice(0,192)+'…'),btn=node('button','展开全文','unfold');
    btn.onclick=()=>{
      const expand=btn.textContent==='展开全文';
      cut.textContent=expand?text:text.slice(0,192)+'…';btn.textContent=expand?'收起':'展开全文';
    };
    div.replaceChildren(cut,btn);
  }
  thread.append(div);return div;
}
function detail(label,text,log=false){
  let parent=thread;
  if(log){
    if(!thread.lastElementChild?.classList.contains('log'))thread.append(node('div','','log'));
    parent=thread.lastElementChild;
  }
  const d=node('details'),s=node('summary',label);
  d.append(s);parent.append(d);
  if(log&&parent.childElementCount===5){
    const toggle=node('button','展开之前的记录','earlier');
    toggle.onclick=()=>{
      toggle.textContent=parent.classList.toggle('opened')?'收起之前的记录':'展开之前的记录';
    };
    parent.prepend(toggle);
  }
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
function still(name){
  return !run&&example&&/^[a-z0-9-]{1,64}\.(?:jpg|png|webp)$/.test(name||'')?'./examples/'+example+'/'+name:'';
}
function record(e){
  const text=e.detail||'',n=e.number,time=clock(e.ms);
  switch(e.command){
    case 'start':
      start=e.started;activity='正在连接桌面版';
      $('.opening')?.remove();$('.library-list')?.remove();
      parentVersion(e.from,e.source);entry(text,'user');
      break;
    case 'prompt': detail('查看发给 Codex 的原文',text);break;
    case 'design':{
      // The plan can predate later changes. Keep the published work's name stable.
      const title=(!run&&exampleTitle)||e.title;
      if(title){
        $('#project').textContent=title;
        document.title=title+' · 玩法工坊';
      }
      entry(text,'reply');
      if(e.steps?.length){
        const list=node('details','','plans');list.append(node('summary','创作计划 · '+e.steps.length+' 步'));
        for(const [idx,item] of e.steps.entries())list.append(node('p',(idx+1)+'  '+item));
        thread.append(list);
      }
      break;
    }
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
      commandCount++;$('#fold').hidden=false;$('#fold span').textContent='命令 '+commandCount;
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
      detail('改动 · '+text,(e.changed||[]).map(c=>c.file+'\n'+c.patch).join('\n'),true).d.classList.add('patch');
      activity=text;break;
    case 'view':{
      const source=run&&/^[a-f0-9]{64}\.(png|jpeg)$/.test(e.screen)?
        '../api/'+run+'/screen/'+e.screen:still(e.screen);
      if(!source||seenShots.has(source))break;
      seenShots.add(source);
      const shot=link(time+'  查看画面 · '+text.split('/').at(-1),source);
      const thumb=new Image();thumb.loading='lazy';thumb.decoding='async';thumb.alt='';thumb.src=shot.href;
      shot.className='inspection';shot.prepend(thumb);
      shot.target='_blank';shot.rel='noopener';thread.append(shot);
      break;
    }
    case 'stage':{
      const ref=run?'step:'+run+':'+e.step:'sample:'+example+':'+e.step;
      const issue=!run&&example&&typeof e.issue==='string'?e.issue:'';
      const photos=(Array.isArray(e.photos)?e.photos:[]).map(p=>({src:still(p?.image),caption:p?.caption}))
        .filter(p=>p.src&&typeof p.caption==='string');
      const v=version({ref,title:e.title,how:text,demo:e.demo,url:refUrl(ref),image:still(e.cover),note:e.note,issue,photos});
      lastHash=e.hash;
      const b=node('button',time+'  ·  试玩 '+e.title+'  →','phase');
      v.log=b;b.onclick=()=>show(v);thread.append(b);entry(text);
      if(v.image){
        const open=node('button','查看实拍与试玩笔记  ↗','open-shot');
        open.onclick=()=>stages.inspect(versions.indexOf(v));thread.append(open);
      }
      stages.update();activity='已交付阶段 '+e.step;break;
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
    case 'thread/read':if(text.includes('仍在执行'))activity='桌面端仍在执行 · '+time;break;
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
  $('#pulse span').textContent=activity;$('#pulse span').title=activity;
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
  stopReplay?.();run=id;running=true;cursor=0;start=0;lastHash=null;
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
  panel.replaceChildren();$('#history').showModal();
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
$('#close').onclick=()=>$('#history').close();
async function replay(){
  const [data,catalog]=await Promise.all([json('./examples/'+example+'/record.json'),samples]);
  exampleTitle=catalog.find(s=>s.key===example)?.title||'';
  if(still(data.startImage)){
    base.image=still(data.startImage);
    base.note='作者在改动前看到的白模。可以和后续任一版并排对照。';
  }
  $('#trace').href='./examples/'+example+'/record.json';$('#trace').hidden=false;
  const info=node('div',data.state==='running'?'阶段实录 · 截至已发布版本':'开发实录 · 每一版都可以操作','entry info');
  thread.prepend(info);
  const starts=data.events.filter(e=>e.command==='start');
  const playback='?example='+example+'&play=1';
  if(params.get('play')!=='1'||pin){
    events(data.events);
    if(reviewFirst){
      reviewFirst=false;
      const target=versions.find(v=>v.ref===pin)||latest;
      requested=target;game.show(target);
      const other=versions.find(v=>v.ref===params.get('compare'));
      if(other?.image&&target.image&&other!==target)stages.compare(target,other,params);
    }
    if(starts.length>1)info.append(link('回放最近一次追改 ↗',playback+'&round='+starts.length));
    info.append(link(starts.length>1?'完整回放 ↗':'回放过程  ↗',playback));
    thread.scrollTop=0;ui();return;
  }
  const round=Number(params.get('round'));
  const origin=starts[round-1];
  let list=data.events;
  if(round>1&&origin){
    list=list.slice(list.indexOf(origin)).map(e=>({...e,ms:e.ms-origin.ms}));
    info.textContent='第 '+round+' 轮起 · 从已有工程继续修改';
    info.append(link('完整回放 ↗',playback));
  }
  stopReplay=playTimeline(list,events,ui);
}
version(base);ui();
if(run)openRun(run);
else if(example)replay().catch(e=>{notice(e.message);if(reviewFirst){reviewFirst=false;game.show(base);}});
else{
  samples.then(list=>{
    if(!list.length||run)return;
    const panel=node('div','','library-list');
    panel.append(node('h3','从真实创作开始'));
    for(const s of list){
      if(!slug(s.key))continue;
      const a=link('','?example='+s.key+(s.cover?'':'&play=1'));
      if(s.cover&&/^[a-z0-9-]{1,64}\.(jpg|png|webp)$/.test(s.cover)){
        const img=new Image();img.src='./examples/'+s.key+'/'+s.cover;img.alt='';img.decoding='async';
        a.className='featured';a.append(img);
      }
      const caption=node('span',s.title);
      if(s.subtitle)caption.append(node('small',s.subtitle));
      a.append(caption,node('b','↗'));panel.append(a);
    }
    thread.append(panel);
  });
  if(local)json('../api/live').then(list=>{
    const job=list.find(x=>x.running);
    if(job&&!run){
      const a=link('回到正在开发的项目 →','?run='+job.id);
      a.className='phase';thread.prepend(a);
    }
  }).catch(e=>notice(e.message));
}
