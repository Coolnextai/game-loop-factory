import {playDocument,receiveSave} from './player.mjs';
import {outputWarning,eventTab,authorOutput,projectMatches,runOrigin,briefLabel,revisionGroup} from './trace.js';
const $=q=>document.querySelector(q),param=new URLSearchParams(location.search);
const local=location.origin==='http://127.0.0.1:4781';
const id=param.get('run'),work=param.get('work'),edit=param.get('edit'),rows=[];
const draftClock='glf.firstInput.'+id;
const editURL=ref=>(local?'':'http://127.0.0.1:4781/lab/')+'?edit='+encodeURIComponent(ref);
let mode='all',game,packaged,state='running',started,model='';
const make=(name,text,cls)=>{const n=document.createElement(name);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const short=s=>String(s||'').trim().split('\n')[0].slice(0,132);
const time=ms=>{
  const seconds=Math.round(ms/1000);
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
};
function error(e){const p=$('[role=alert]');p.hidden=false;p.textContent=e.message;}
async function fetchData(url,body){
  const response=await fetch(url,body?{method:'POST',headers:{'content-type':'application/json','x-glf-desktop':'local'},body:JSON.stringify(body)}:{cache:'no-store'});
  if(!response.ok)throw Error((await response.json().catch(()=>({}))).why||'找不到记录，请检查工坊版本和本机连接。');
  return response.json();
}
function section(text,body,patch=false){
  const details=make('details');details.append(make('summary',text));
  if(body!=null)details.ontoggle=()=>{
    if(!details.open||details.children.length>1)return;
    const pre=make('pre');
    if(!patch||body.length>500000)pre.textContent=body;
    else for(const line of body.split('\n'))pre.append(make('span',line||' ',line.startsWith('+')?'plus':line.startsWith('-')?'minus':''));
    details.append(pre);
  };
  return details;
}
function jump(tab,n,label){
  const a=make('a',label,n==null?'':'jump'),url=new URL(location.href);
  url.searchParams.set('tab',tab);
  if(n==null)url.searchParams.delete('step');else url.searchParams.set('step',n);
  a.href=url.href;
  a.onclick=event=>{
    if(event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||event.button)return;
    event.preventDefault();change(tab,n);
  };
  return a;
}
function inTab(article){
  return mode==='all'||mode===article.dataset.type||mode==='prompt'&&article.hasAttribute('data-design');
}
function display(e){
  const {command:c,detail:d,number:n}=e;
  if(c==='item/agentMessage/delta'||c==='thread/read')return;
  const type=eventTab(c);
  const article=make('article',null,c==='exec'||c==='fileChange'?'shell':c==='diff'?'diff':c==='exit'?'exit':'meta');
  article.dataset.type=type;
  let choices;
  if(c==='message'&&!rows.some(e=>e.command==='design')){
    try{choices=JSON.parse(d).choices;}catch{}
    if(!Array.isArray(choices)||!choices.every(x=>typeof x?.title==='string'&&typeof x.design==='string'))choices=null;
  }
  if(c==='design'||choices||c==='screen'||c==='selection')article.dataset.design='';
  article.hidden=!inTab(article);
  const div=make('div');
  if(c==='exec'){
    div.append(section('#'+n+'　'+e.by+'　$ '+short(d),d));
  }else if(c==='fileChange'||c==='patch'){
    div.append(section('#'+n+'　'+(c==='fileChange'?short(d):'原生编辑记录'),d));
  }else if(c==='diff'){
    div.append(make('strong','#'+n+'　文件改动'));
    for(const change of e.changed)div.append(section(change.op+'　'+change.file,change.patch,true));
  }else if(c==='exit'){
    const warning=!e.code&&outputWarning(d);
    const label='#'+n+'　退出码 '+e.code+(warning?'　输出含 '+warning:'')+(d?'　'+short(d):'');
    const r=d?section(label,d):make('span',label);if(e.code||warning)r.className='bad';div.append(r);
    if(e.by==='Codex'&&!rows.some(row=>row.command==='native')&&d&&authorOutput(d)!==d)
      div.append(section('输出较长，查看实际回传给作者的片段','exit '+e.code+'\n'+authorOutput(d)));
  }else if(c==='view'&&local&&!work&&/^[a-f0-9]{64}\.(png|jpeg)$/.test(e.screen)){
    $('[data-mode=view]').hidden=false;
    const url='./api/'+id+'/screen/'+e.screen;
    const capture=make('details',null,'capture');
    capture.append(make('summary','查看截图　'+d));
    capture.ontoggle=()=>{
      if(!capture.open||capture.children.length>1)return;
      const link=make('a'),img=make('img');
      link.href=url;link.target='_blank';link.rel='noopener';
      img.alt=d+'，打开原图';img.src=url;
      link.append(img);capture.append(link);
    };
    div.append(capture);
  }else if(c==='selection'){
    div.append(section('匿名选稿 · '+e.title,'输入 SHA-256 '+d));
  }else if(choices){
    div.append(make('strong','作者的候选方案 · 按原始顺序'));
    choices.forEach(({title,design},i)=>div.append(section((i+1)+'　'+title,design)));
    div.append(section('整轮原始回复',d));
  }else if(type==='prompt'||c==='design'){
    const label=briefLabel(c,rows);
    const item=section(label+(c==='design'&&e.title?' · '+e.title:''),d);
    if(c==='design')$('#brief summary').textContent=label+'与交付说明';
    else if(!$('#timeline [data-type=prompt]')){
      article.dataset.firstInput='';
      if(mode==='prompt')item.open=true;
    }
    div.append(item);
  }else{
    const label=({native:'直接开发',original:'原作',restore:'还原副本',dependencies:'依赖与启动',message:'Codex 回复',project:'初始工程清单',
      comparison:'对照来源',location:'工程路径说明变动',extension:'续做来源','thread/fork':'另开会话','fork/verified':'核对原文',
      view:'查看截图',screen:'构思对照',failed:'任务中断',reject:'退回修复',start:'任务登记'})[c]||c;
    const r=String(d).length>124||String(d).includes('\n')?section(label+'　'+short(d),d):make('span',label+'　'+d);
    if(c==='failed'||c==='reject')r.className='bad';div.append(r);
    if(c==='view'&&e.screenError)div.append(make('span','　'+e.screenError,'bad'));
  }
  const line=make('div');line.append(make('time',time(e.ms)));
  if(Number.isSafeInteger(n)){
    article.dataset.step=n;
    if(c==='diff'){
      line.append(jump('cmd',n,'命令'));
      const source=$('#timeline .shell[data-step="'+n+'"]');
      source?.firstElementChild.append(jump('code',n,'改动'));
    }
  }
  article.append(line,div);$('#timeline').append(article);
}
function log(events){
  const view=$('#timeline'),follow=view.scrollHeight-view.scrollTop-view.clientHeight<50;
  for(const e of events){
    rows.push(e);display(e);
    if(e.started)started=e.started;
    if(e.command==='draft'&&((local&&id&&!work)||packaged?.preview===work&&work)){
      $('#draft div div').textContent=e.detail;
      $('#draft a').href=work?'?draft='+work:'?run='+id+'&draft=1';
      $('#draft').hidden=false;
      if(work){
        $('#draft strong').textContent='开发中交出的第一份草稿';
        $('#draft small').textContent='独立存档 · '+time(e.ms)+' 本机可试';
        continue;
      }
      const timing=()=>{
        let first;
        try{first=Number(localStorage.getItem(draftClock));}catch{}
        $('#draft small').textContent='独立存档 · '+time(e.ms)+' 可试'+
          (started&&first>=started+e.ms?' · 本机首次操作 '+time(first-started):'');
      };
      timing();
      window.addEventListener('storage',ev=>{if(ev.key===draftClock)timing();});
    }
    if(e.command==='thread/started'&&!rows.some(r=>r.title))$('#title').textContent=
      rows.some(r=>r.command==='original')?'正在拟定修改方案':'正在独立构思';
    if(e.title){$('#title').textContent=e.title;document.title=e.title+' · 生成记录';}
    if(e.threadId&&/^[0-9a-f-]{36}$/.test(e.threadId)){
      model=e.model+' · '+e.effort;
      $('#thread').href='codex://threads/'+e.threadId;$('#thread').hidden=false;
    }
    if(e.command==='screen'&&local&&id&&!work&&rows[0]?.review){
      $('#review').href='./review/?run='+id;$('#review').hidden=false;
      if(!rows.some(r=>r.command==='design'))$('#title').textContent='正在对照候选构思';
    }
    if(e.command==='design'){
      $('#brief').hidden=false;$('#brief div').textContent=e.detail;
      if(local&&id&&!work&&rows[0]?.review){
        $('#review').href='./review/?run='+id;$('#review').hidden=false;
      }else if(work&&packaged?.review){
        $('#review').href='./review/?report='+work;$('#review').hidden=false;
      }
    }
    if(e.command==='thread/read'||e.command==='item/agentMessage/delta'){
      $('#pulse').textContent='最近回报 '+time(e.ms)+'　'+e.detail;continue;
    }
    $('#last').textContent=e.command==='exec'?'执行中　'+short(e.detail):e.command==='exit'?'命令 #'+e.number+' 结束，退出码 '+e.code:short(e.detail)||e.command;
  }
  const origin=runOrigin(rows);
  const cmds=rows.filter(e=>e.command==='exec');
  const author=cmds.filter(e=>e.by==='Codex').length,studio=cmds.filter(e=>e.by==='工坊').length;
  const counts=rows.some(e=>e.command==='native')?'作者 '+author+' 条命令，原生编辑 '+rows.filter(e=>e.command==='fileChange').length+' 次':author+studio===cmds.length?'作者 '+author+' 条命令'+(studio?'，工坊 '+studio+' 条':''):cmds.length+' 条命令';
  $('#model').textContent=[origin,model||'Codex 桌面版',counts].filter(Boolean).join('　·　');
  if(follow&&!view.querySelector('.selected'))view.scrollTop=view.scrollHeight;
}
function change(next,step){
  mode=next;
  const url=new URL(location.href);
  if(next==='all')url.searchParams.delete('tab');else url.searchParams.set('tab',next);
  const target=Number.isSafeInteger(step)&&['cmd','code'].includes(mode)?
    $('#timeline '+(mode==='cmd'?'.shell':'.diff')+'[data-step="'+step+'"]'):null;
  if(target)url.searchParams.set('step',step);else url.searchParams.delete('step');
  history.replaceState(null,'',url);
  document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===mode));
  $('#timeline').hidden=mode==='files';$('#files').hidden=mode!=='files';
  for(const e of $('#timeline').children)e.hidden=!inTab(e);
  const first=$('#timeline [data-first-input] details');
  if(first&&mode==='prompt')first.open=true;
  $('#timeline .selected')?.classList.remove('selected');
  if(target){
    target.classList.add('selected');
    const details=target.querySelector('details');
    if(details)details.open=true;
    const warning=$('#timeline .exit[data-step="'+step+'"] details.bad');
    if(mode==='cmd'&&warning)warning.open=true;
  }
  $('#timeline').scrollTop=target?.offsetTop||0;
}
function files(){
  if(rows.some(e=>e.command==='native')){
    $('#brief').hidden=false;
    $('#brief summary').textContent='直接开发交付说明';
  }
  $('#brief div').append(make('p',game.report));
  const div=$('#files');
  const evidence=game.evidence;
  const summary=evidence?'作品包内有 '+evidence.base.length+' 个底座文件，'+evidence.own.length+' 个作品文件。':
    '这份旧记录没有采集底座文件清单。';
  $('#last').replaceChildren(summary+'　',jump('files',null,'查看源码'));
  const revise=make('a','修改副本 ↗');
  revise.href=editURL(work?'work:'+work:'run:'+id);
  $('#play').before(revise);
  if(game.parent){
    div.append(make('p','原作《'+game.parent.title+'》　·　本次改动 '+game.revision.length+' 个文件'));
    for(const c of game.revision)div.append(section(c.op+'　'+c.file+'　与上版比较',c.patch,true));
    div.append(section('原稿校验值',game.parent.digest));
    if(game.parent.project){
      const link=make('a','查看原工程 ↗');
      link.href='?edit='+encodeURIComponent('project:'+game.parent.project.key);
      div.append(link,section('原始关卡校验值',game.parent.project.sha256));
    }
  }
  div.append(make('p','底座 '+game.base.slice(0,8)+'　·　完整副本相对底座有 '+game.delta.length+' 个文件变化'));
  if(game.evidence){
    const {base,own,packages,calls}=game.evidence;
    const list=rows=>rows.map(r=>r.file+'　'+r.bytes+' B'+(r.changed?'　副本有修改':'')).join('\n');
    const seen=projectMatches(rows);
    if(seen){
      const box=make('div',null,'manifest');
      if(seen.offers){
        box.append(make('strong','构思后按需提供的说明'));
        for(const {line,returned} of seen.offers){
          const row=make('p',returned.length?'说明完整返回给作者　':'未在返回给作者的文字中找到完整说明');
          for(const number of returned)row.append(jump('cmd',number,'#'+number));
          box.append(make('p',line),row);
        }
      }
      box.append(make('strong','工程清单在命令输出中的记录'),
        make('p','初始清单有 '+seen.names+' 个独立导入名和 '+seen.docs+' 条调用说明。仅核对回传文字，是否使用另看打包和实际调用。'));
      if(!seen.matches.length)box.append(make('p','未匹配到初始清单的导入名或调用说明。'));
      for(const {number,paths,docs} of seen.matches){
        const row=make('p');
        row.append(jump('cmd',number,'查看 #'+number),make('span','导入名 '+paths.length+' 个，调用说明 '+docs.length+' 条'));
        box.append(row);
      }
      div.append(box);
    }
    const checks=rows.filter(e=>e.command==='exec'&&/\bnode\s+\/kit\/find\.mjs\b/.test(e.detail));
    if(checks.length)div.append(section('含查询工具的命令　'+checks.length,checks.map(e=>'#'+e.number+'　'+e.detail).join('\n\n')));
    div.append(section('包内底座文件　'+base.length,list(base)||'没有底座文件进入包。'));
    div.append(section('作品文件　'+own.length,list(own)),section('第三方依赖　'+packages.length,list(packages)||'无'));
    div.append(section('启动时运行过的底座函数　'+(calls?.length??'未采集'),
      '这里列出检查期间进入的具名函数，名称经过打包，行号对应源码。不能据此判断玩家之后的操作或玩法效果。\n'+
      (calls||[]).map(c=>c.file+':'+c.line+'　'+c.name).join('\n')));
    if(packaged?.activity){
      const {hash,steps,start,play}=packaged.activity;
      const show=rows=>rows.map(c=>c.file+':'+c.line+'　'+c.name).join('\n')||'未发现底座函数调用';
      div.append(section('实际操作期间运行过的底座函数　'+play.length,
        '交付包与复验包一致。单独记录开始操作前和操作期间的调用。期间包含自动运行的逻辑，未覆盖其他路线。\n'+
        '操作顺序　'+JSON.stringify(steps)+'\n\n操作前\n'+show(start)+'\n\n操作期间\n'+show(play)+'\n\n包校验值　'+hash));
    }
  }else div.append(make('p','这份旧记录没有采集打包依赖和启动调用。'));
  for(const item of game.delta){
    const f=game.files[item.file];
    const node=section(item.op+'　'+item.file+(f?'　'+f.size+' B':''));
    node.append(section('对照原始底座',item.patch,true));
    if(f&&!f.binary)node.append(section('完整源码',f.body));
    div.append(node);
  }
  $('[data-mode=files]').disabled=false;
  const dest=new URL(location.href);dest.searchParams.set('play','1');
  Object.assign($('#play'),{hidden:false,href:dest.href,target:'_blank',rel:'noopener'});
  $('#save').hidden=false;$('#save').onclick=()=>{
    const a=make('a');a.download='workshop-'+game.base.slice(0,8)+'.json';
    a.href=URL.createObjectURL(new Blob([JSON.stringify({events:rows,game},null,2)],{type:'application/json'}));
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
  };
}
function play(draft=false){
  const key=draft?'glf.draft.'+(work?work+'.'+param.get('draft'):id||'public.'+param.get('draft')):'glf.run.'+(work||id);
  let initial={};
  try{initial=JSON.parse(localStorage.getItem(key))||{};}catch{}
  const frame=make('iframe');frame.setAttribute('sandbox','allow-scripts');
  if(game.parent?.project)frame.sandbox.add('allow-pointer-lock');
  frame.title=(draft?(work?'历史复原 · ':'草稿 · '):'')+game.title;document.title=frame.title;
  window.addEventListener('message',e=>receiveSave(e,frame,{setItem:(k,v)=>localStorage.setItem(k,v)},key));
  const clock=draft&&local&&id&&!work;
  if(clock)window.addEventListener('message',e=>{
    if(e.source!==frame.contentWindow||e.origin!=='null'||e.data?.type!=='glf-first-input')return;
    try{if(!localStorage.getItem(draftClock))localStorage.setItem(draftClock,String(Date.now()));}catch{}
  });
  frame.srcdoc=playDocument(game.pack,initial,false,clock);
  document.body.classList.add('play');document.body.append(frame);frame.focus();
}
async function update(){
  const data=packaged||await fetchData('./api/'+id+'?since='+rows.length);
  state=data.state;log(data.events);
  const running=state==='running';
  $('#stop').hidden=!running;
  $('#status').textContent=running?'正在开发':state==='completed'?'已完成　/　实录':'已停止';
  $('#pulse').hidden=!running;
  if(state==='failed'&&!rows.some(e=>e.title))$('#title').textContent='开发已停止';
  if(running){setTimeout(()=>update().catch(error),1300);return;}
  if(state==='completed'){
    game=packaged?.game||await fetchData('./api/'+id+'/game');
    if(param.get('play')==='1')play();else files();
  }
}
// Replot recorded points, without running a game or touching a player's save.
function comparePaths(file){
  const view=make('details',null,'paths');
  view.append(make('summary','对照两种操作留下的线和重开后的滑行位置'));
  const draw=async()=>{
    if(!view.open)return;
    view.removeEventListener('toggle',draw);
    let data;
    try{data=await fetchData('./'+file+'.json');}
    catch{view.append(make('p','轨迹暂时没能加载。仍可打开下面的试玩和操作记录。'));return;}
    const grid=make('div',null,'trails'),position=make('output');
    const controls=make('div',null,'samples');
    const slider=make('input');slider.type='range';slider.min='0';
    slider.setAttribute('aria-label','重开后的滑行帧');
    const select=make('select');select.setAttribute('aria-label','修改轮次');
    for(const [i,set] of data.rounds.entries()){
      const option=make('option',set.name);option.value=i;select.append(option);
    }
    select.value=data.rounds.length-1;
    const legend=make('div',null,'legend');
    for(const label of data.labels)legend.append(make('span',label));
    controls.append(select,slider,position);
    view.append(make('p',data.description),legend,grid,controls);
    const colors=['#ffcf77','#84e9df'];
    const all=Object.values(data.trials).flatMap(t=>t.paths.flatMap(p=>p.line));
    const limits=[0,1].map(i=>all.map(p=>p[i]));
    const width=Math.max(...limits.map(v=>Math.max(...v)-Math.min(...v)));
    const center=limits.map(v=>(Math.max(...v)+Math.min(...v))/2);
    const point=p=>center.map((x,i)=>160+266*(p[i]-x)/width);
    function refresh(){
      const {keys}=data.rounds[select.value],plots=[];
      grid.replaceChildren();
      for(const key of keys){
        const {name,paths,note}=data.trials[key];
        const panel=make('div'),canvas=make('canvas');
        canvas.width=canvas.height=320;
        panel.append(make('strong',name),canvas,make('small',note));grid.append(panel);
        const ctx=canvas.getContext('2d');
        plots.push(n=>{
          ctx.clearRect(0,0,320,320);
          // Draw the dashed path on top so coincident traces remain legible.
          for(const i of [1,0]){
            ctx.lineWidth=4;ctx.strokeStyle=colors[i];ctx.setLineDash(i?[]:[10,7]);
            ctx.beginPath();for(const p of paths[i].line)ctx.lineTo(...point(p));
            ctx.stroke();
          }
          for(const i of [0,1]){
            ctx.beginPath();ctx.arc(...point(paths[i].samples[n]),i?8:15,0,2*Math.PI);
            ctx.fillStyle=colors[i];ctx.fill();ctx.setLineDash([]);ctx.strokeStyle='#10141d';ctx.lineWidth=2;ctx.stroke();
          }
        });
      }
      slider.max=data.trials[keys[0]].paths[0].samples.length-1;
      slider.value=slider.max;
      slider.oninput=()=>{
        position.textContent='第 '+(+slider.value+1)+' 帧';
        for(const plot of plots)plot(+slider.value);
      };
      slider.oninput();
    }
    select.onchange=refresh;refresh();
  };
  view.addEventListener('toggle',draw);
  view.open=param.get('trails')==='1';
  return view;
}
function showRounds(original,copies,group){
  const root=make('section',null,'effort rounds');
  root.append(make('h2','逐轮对照'));
  if(copies.some(item=>item.round>1)){
    const lanes=[...new Set(copies.map(item=>item.lane))];
    const sums=lanes.map(lane=>{
      const elapsed=copies.filter(item=>item.lane===lane).reduce((ms,item)=>ms+item.run.readyMs,0);
      return lane+' '+time(elapsed);
    });
    root.append(make('p','各轮到启动检查完成的用时合计　'+sums.join('　·　')));
  }
  if(group.summary)root.append(make('p',group.summary));
  if(group.trails)root.append(comparePaths(group.trails));
  for(const round of new Set(copies.map(item=>item.round))){
    const versions=copies.filter(item=>item.round===round);
    const request=make('details');
    request.append(make('summary','第 '+round+' 次 · '+group.rounds[round-1]),
      make('p',versions[0].run.brief));
    root.append(request);
    const table=make('table');
    const row=(title,cell,header=false)=>{
      const tr=table.insertRow(),label=make('th',title);
      label.scope=header?'col':'row';tr.append(label);
      for(const item of versions){
        const value=make(header?'th':'td');
        if(header)value.scope='col';
        value.append(cell(item.run,item));tr.append(value);
      }
    };
    const target=(key,label,query='play=1')=>{
      const a=make('a',label);a.href='?work='+key+'&'+query;return a;
    };
    row('版本',(_,item)=>target(item.key,'▶ '+item.lane),true);
    row('基于',(_,item)=>{
      const source=copies.find(s=>s.key===item.parent)||original;
      return target(source.key,source===original?'原作':source.short);
    });
    row('首改运行代码',(r,item)=>target(item.key,time(r.firstMs),'tab=code&step='+r.firstChange));
    if(versions.every(item=>item.replay))row('回放通过时间',(_,item)=>
      target(item.key,time(item.replay.ms)+' · #'+item.replay.number,'tab=code&step='+item.replay.number));
    if(versions.every(item=>item.replay?.sha256))row('历史复原',(_,item)=>
      target(item.key,'▶ 试当时的稿','draft='+item.replay.number));
    row('末改运行代码',(r,item)=>target(item.key,time(r.lastMs),'tab=code&step='+r.lastChange));
    if(versions.every(item=>item.run.deliveredMs!=null))row('作者交稿',r=>time(r.deliveredMs));
    row('启动检查完成',r=>time(r.readyMs));
    row('作者命令',(r,item)=>target(item.key,r.commands+' 条','tab=cmd'));
    if(versions.some(item=>item.run.nonzero?.length))row('退出码非零',(r,item)=>{
      if(!r.nonzero?.length)return '无';
      const links=make('span');
      for(const n of r.nonzero)links.append(target(item.key,'#'+n,'tab=cmd&step='+n),' ');
      return links;
    });
    if(versions.some(item=>item.run.patches))row('原生文件编辑',r=>r.patches?r.patches+' 次':'经命令修改');
    row('改动的运行文件',(r,item)=>target(item.key,r.files+' 个','tab=files'));
    row('成品增删行',(r,item)=>target(item.key,'+'+r.added+' / −'+r.deleted,'tab=code'));
    for(const check of group.results?.[round-1]||[])row(check.label,(_,item)=>check.values[item.key]||'未测');
    root.append(table);
  }
  root.append(make('p','从本次请求登记计时，包含读原作和自查。启动检查完成后还需独立试玩与发布。命令允许批量操作，原生文件编辑单列。成品只计前后任一运行包包含的文件，忽略空行。'));
  if(group.note)root.append(make('p',group.note));
  if(group.proof){
    const link=make('a','查看原版、各轮实测与局限 ↗');
    link.href='https://github.com/Coolnextai/game-loop-factory/blob/main/docs/31-工厂验收.md#'+group.proof;
    root.append(link);
  }
  $('#recent').append(root);
}
function compareEffort(copies){
  const measured=copies.filter(item=>item.effort);
  if(!measured.length)return;
  const box=make('section',null,'effort');
  box.append(make('h2','追改工作量'));
  const same=measured.length>1&&new Set(measured.map(r=>r.effort.input)).size===1;
  box.append(make('p',same?'原作、底座、追改方案和开发要求相同。两组都能看完整清单，也都可以自写。':
    '各次开发单独记录。条件不同的版本不能直接比较用时。'));
  if(same){
    const brief=make('details');
    brief.append(make('summary','查看共同的修改要求'),make('p',measured[0].effort.brief));
    box.append(brief);
  }
  const scroll=make('div'),table=make('table');
  function line(label,get,first=false){
    const tr=make('tr'),th=make('th',label);
    th.scope=first?'col':'row';
    tr.append(th);
    for(const item of measured){
      const td=make(first?'th':'td');
      if(first)td.scope='col';
      td.append(get(item.effort,item));tr.append(td);
    }
    table.append(tr);
  }
  const cmd=(item,number,label)=>{
    const a=make('a',label);
    a.href='?work='+item.key+'&tab=cmd&step='+number;
    return a;
  };
  line('开发记录',(_,item)=>item.title,true);
  line('按需说明',(e,item)=>e.returned.length?cmd(item,e.returned[0],'已返回 #'+e.returned[0]):e.offers?'未见完整返回':'未添加');
  line('源码查阅',(e,item)=>e.reads.length?cmd(item,e.reads[0].number,e.reads[0].name+' #'+e.reads[0].number):'未确认');
  line('进入包的底座文件',e=>e.base.length+' 个');
  line('启动时调用底座',e=>e.startup?e.startup.length+' 处':'未采集');
  if(measured.some(r=>r.effort.base.length)){
    line('原作包中没有的',e=>e.introduced.length+' 个');
    line('作者修改过的底座',e=>e.base.filter(m=>m.changed).length+' 个');
  }
  line('改动成品文件',e=>e.changes.length+' 个');
  line('成品增删行',e=>'+'+e.added+' / −'+e.deleted);
  line('作者命令',e=>e.commands+' 条');
  const elapsed=ms=>time(Math.round(ms/1000)*1000);
  line('首次改成品代码',(e,item)=>cmd(item,e.firstChange,elapsed(e.firstMs)));
  if(measured.some(r=>r.effort.checkedAt)){
    line('首个通过实测的版本',(e,item)=>e.checkedAt?cmd(item,e.checkedAt,elapsed(e.checkedMs)+' #'+e.checkedAt):'未测');
    line('此后作者命令',e=>e.checkedAt?e.after+' 条':'未测');
  }
  line('最后改成品代码',(e,item)=>cmd(item,e.lastChange,elapsed(e.lastMs)));
  line('通过启动检查',e=>elapsed(e.readyMs));
  scroll.append(table);box.append(scroll);
  const list=make('details');
  list.append(make('summary','逐文件看改动和测试'));
  for(const item of measured){
    const a=make('a',item.title+' · 看代码差异 ↗');
    a.href='?work='+item.key+'&tab=code';
    list.append(a);
    for(const f of item.effort.perFile){
      list.append(make('p',f.file+'　+'+f.added+' / −'+f.deleted+(f.included?'':'　未进入成品包')));
    }
    if(item.effort.missingOriginal.length)list.append(make('p','下列底座文件的旧源码未随作品保存，只核对了修改记录和成品代码。'+item.effort.missingOriginal.join('、')));
  }
  box.append(list);
  const note=make('details');
  note.append(make('summary','统计口径和局限'),make('p','从桌面服务接受开发要求开始计时（分和秒）。首个通过实测的版本取回放通过的那次改动的写入时间。成品只计前后任一版本进入包的文件，增删行忽略空白行。作者命令含阅读和自查，一条命令可做多件事。源码查阅只记明确提到源码路径且返回了函数定义的命令。进入包与玩家操作实际调用分开看。单次时间差还受作者选择、测试和运行速度影响。'));
  box.append(note);
  const proof=measured[0].measure;
  if(typeof proof==='string'&&/^[a-z0-9-]+$/.test(proof)&&measured.every(item=>item.measure===proof)){
    const a=make('a','实测步骤和结果 ↗');
    a.href='https://github.com/Coolnextai/game-loop-factory/blob/main/docs/31-工厂验收.md#'+proof;
    box.append(a);
  }
  $('#recent').append(box);
}
async function start(){
  if(!work&&!id&&param.has('draft')){
    const key=param.get('draft');
    if(!/^[a-z0-9-]{1,48}$/.test(key))throw Error('草稿编号无效');
    game=await fetchData('./drafts/'+key+'.json');
    return play(true);
  }
  if(work||id){
    if(work){
      if(!/^[a-z0-9-]{1,48}$/.test(work))throw Error('作品编号无效');
      if(param.has('draft')){
        const step=param.get('draft');
        if(!/^\d{1,8}$/.test(step))throw Error('历史版本编号无效');
        game=await fetchData('./replays/'+work+'-'+step+'.json');
        return play(true);
      }
      packaged=await fetchData('./works/'+work+'.json');
    }else if(!local||!/^[a-f0-9-]{36}$/.test(id))throw Error('开发记录只能从当前本机查看。');
    else if(param.get('draft')==='1'){
      game=await fetchData('./api/'+id+'/draft');
      return play(true);
    }
    $('#run').hidden=false;
    $('#stop').onclick=()=>fetchData('./api/'+id+'/stop',{}).catch(error);
    document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>change(b.dataset.mode));
    const tick=()=>{$('#duration').textContent=time(state==='running'&&started?Date.now()-started:rows.at(-1)?.ms||0);};
    await update();tick();setInterval(tick,1000);
    const tab=param.get('tab');
    if(['code','cmd','prompt'].includes(tab)||tab==='files'&&game||
      tab==='view'&&!$('[data-mode=view]').hidden)change(tab,Number(param.get('step')));
    return;
  }
  // Keep the new-work form hidden until we have resolved the requested copy.
  $('form').hidden=!local;$('#local').hidden=local;
  const releases=await fetchData('./works/index.json');
  const versions=param.get('versions');
  if(versions&&edit===null){
    const original=releases.find(item=>item.key===versions);
    if(!original)throw Error('找不到这份原作。');
    const {group,copies}=revisionGroup(releases,original,param.get('series')||'');
    $('form').hidden=$('#local').hidden=true;
    $('#create small').textContent=group?'原版与连续修改　/　'+copies.length+' 份交付':'原作与副本　/　'+copies.length+' 份独立修改';
    document.title=$('#create h1').textContent='《'+original.title+'》'+(group?.title||'版本对照');
    $('#create p').textContent=group?.description||original.comparison||'每份副本独立存档。点开试玩，或查看当时发出的要求、执行的命令和逐次改动。';
    for(const item of original.groups||[]){
      if(item===group)continue;
      const link=make('a',item.title+' ↗');
      link.href='?versions='+versions+'&series='+encodeURIComponent(item.key);$('#recent').before(link);
    }
    if(group||copies.some(item=>item.effort)){
      const links=make('div',null,'try-copies');
      for(const item of [original,...copies]){
        const a=make('a','▶ '+(item===original?'原作':item.short||item.title));
        a.href='?work='+item.key+'&play=1';
        links.append(a);
      }
      links.append(make('span','独立存档'));
      $('#recent').before(links);
    }
    if(group)showRounds(original,copies,group);
    compareEffort(copies);
    for(const item of [original,...copies]){
      const row=make('article',null,'version');
      row.append(make('strong',item===original?'原作':item.title));
      if(item.finding)row.append(make('p',item.finding));
      const links=make('div');
      for(const [label,query] of [['▶ 试玩','play=1'],['全过程',''],['提示词','tab=prompt'],['命令','tab=cmd'],['改动','tab=code'],['源码','tab=files']]){
        const a=make('a',label);
        a.href='?work='+item.key+(query?'&'+query:'');
        a.setAttribute('aria-label',item.title+' '+label);
        links.append(a);
      }
      row.append(links);$('#recent').append(row);
    }
    $('#create').hidden=false;
    return;
  }
  const projects=await fetchData('./projects.json');
  if(projects.length){
    $('#recent').append(make('h3','从完整工程开始'));
    for(const item of projects){
      const play=make('a',item.title+'　▶ 试玩原作');
      play.href='../act/?level='+encodeURIComponent(item.level);
      const copy=make('a','在本机修改独立副本 ↗');
      copy.href=editURL('project:'+item.key);
      $('#recent').append(play,copy);
      if(item.comparison){
        const report=make('a','对照直接开发和工厂开发的时间、用量与试玩 ↗');
        report.href='./compare/?report='+encodeURIComponent(item.comparison);
        $('#recent').append(report);
      }
    }
  }
  if(releases.length){
    $('#recent').append(make('h3','已发布作品'));
    for(const item of releases.filter(item=>!item.variantOf)){
      const play=make('a',item.title+'　▶ 试玩');play.href='?play=1&work='+item.key;
      const history=make('a','查看命令和源码 ↗');history.href='?work='+item.key;
      $('#recent').append(play,history);
      if(releases.some(copy=>copy.variantOf===item.key)){
        for(const group of item.groups||[]){
          const edits=make('a',group.title+' ↗');
          edits.href='?versions='+item.key+'&series='+encodeURIComponent(group.key);$('#recent').append(edits);
        }
        const link=make('a','对照原作与修改副本 ↗');
        link.href='?versions='+item.key;$('#recent').append(link);
      }
    }
  }
  if(edit!==null){
    $('#compare').hidden=$('#cost').hidden=true;
    if(!/^((?:project|work):[a-z0-9-]{1,48}|run:[0-9a-f-]{36})$/.test(edit))throw Error('原作编号无效');
    const key=edit.slice(edit.indexOf(':')+1);
    const workTitle=edit.startsWith('project:')?projects.find(item=>item.key===key)?.title:
      edit.startsWith('work:')?releases.find(item=>item.key===key)?.title:
      local?(await fetchData('./api/'+key+'/game')).title:null;
    if(!workTitle)throw Error('请在原作所在的本机工坊修改');
    $('#create h1').textContent='修改《'+workTitle+'》';
    $('#create p').textContent='只修改独立副本。原作、记录和存档都会保留。';
    $('textarea').setAttribute('aria-label','修改要求');
    $('textarea').placeholder='想把哪里改成什么样？';
    $('textarea').required=true;
    $('form button').textContent='开始修改副本　↗';
    $('#local').href=editURL(edit);
  }
  $('#create').hidden=false;
  if(!local)return;
  const compare=$('#compare input'),screen=$('#screen input');
  const toggleScreen=()=>{
    $('#screen').hidden=edit!==null||!compare.checked;
    $('#ranked').hidden=$('#screen').hidden;
  };
  for(const input of [compare,screen])input.addEventListener('change',toggleScreen);
  toggleScreen();
  $('form').onsubmit=async e=>{
    e.preventDefault();$('form button').disabled=true;
    const options=edit!==null?{from:edit}:compare.checked?{review:true}:{};
    if(options.review&&screen.checked)options.screen=true;
    if(options.review&&$('#ranked input').checked)options.ranked=true;
    try{const {id}=await fetchData('./api/start',{wish:$('textarea').value,...options});location.href='?run='+id;}
    catch(e){error(e);$('form button').disabled=false;}
  };
  const localRuns=await fetchData('./api/list');
  if(localRuns.length)$('#recent').append(make('h3','本机记录'));
  for(const r of localRuns){
    const anchor=make('a',new Date(r.started).toLocaleString('zh-CN')+'　·　查看开发记录　→');
    anchor.href='?run='+r.id;$('#recent').append(anchor);
  }
}
start().catch(error);
