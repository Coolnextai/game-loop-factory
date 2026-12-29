import {deviation,plot} from './paths.js';
import {named} from './selection/record.js';

const $=q=>document.querySelector(q);
const params=new URLSearchParams(location.search),run=params.get('run'),report=params.get('report');
const local=location.origin==='http://127.0.0.1:4781';
const endpoint='../api/'+run+'/';
const color={'核心重合':'warn','局部相通':'some','明显不同':'ok','部分保留':'warn','保留':'ok','偏离':'warn','明确变更':'some'};
const displayOrder=['核心重合','局部相通','明显不同','证据不足'];
let data,observations=[];
function el(tag,text,cls){
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  if(cls)node.className=cls;
  return node;
}
function link(label,url,external=false){
  const a=el('a',label);a.href=url;
  if(external){a.target='_blank';a.rel='noopener';}
  return a;
}
function details(label,content){
  const d=el('details');d.append(el('summary',label),el('pre',content));return d;
}
const title=k=>{
  const name=data.design?.works.find(w=>w.key===k)?.title||data.current?.title||k;
  if(!data.design?.works.some(w=>w.key!==k&&w.title===name))return name;
  return name+(k==='@current'||k===data.focus?'（本次）':'（'+k+'）');
};
const workURL=k=>'../?'+(k==='@current'?'run='+run:'work='+encodeURIComponent(k));
const measured=(r,choice)=>observations.find(o=>o.key===r.key&&o.snapshot===r.snapshot&&(!choice||o.promise===choice.promise));
const context=run?{run}:report?{report}:{};
const workLink=k=>'?'+new URLSearchParams({...context,work:k});
const pairLink=p=>'?'+new URLSearchParams({...context,pair:p.a+','+p.b});
function target(label,href,active,tag){
  const a=link('',href);a.append(el('small',tag,color[tag]||'quiet'),el('b',label));
  if(active)a.setAttribute('aria-current','page');
  return a;
}
function links(key,toReview){
  const url=workURL(key),node=el('div',null,'links');
  node.append(link('原始构思 ↗',url+'&tab=prompt',true));
  if(toReview&&data.reviews.some(w=>w.key===key))node.append(link('查看成品对照 →',workLink(key)));
  if(!toReview)node.append(link('最终源码 ↗',url+'&tab=files',true),link('试玩原作 ↗',url+'&play=1',true));
  return node;
}
function renderPair(p){
  const detail=$('#detail');
  detail.append(el('span',p.level,'pill '+(color[p.level]||'quiet')),el('h2',title(p.a)+' × '+title(p.b)));
  if(p.shared!=='无')detail.append(el('h3','共同的选择'),el('p',p.shared,'lead'));
  detail.append(el('h3','玩家的取舍有什么不同'),el('p',p.difference,'lead'));
  const split=el('div',null,'split');
  for(const [key,quote] of [[p.a,p.left],[p.b,p.right]]){
    const card=el('div',null,'card');
    const w=data.design.works.find(w=>w.key===key);
    card.append(el('h3',title(key)),el('p',w.decision),el('small','原稿摘录'),el('blockquote',quote),links(key,true));
    split.append(card);
  }
  detail.append(split,el('p','这组判断只依据独立构思。成品中的实际做法可能不同。','meta-note'));
}
function renderObservation(observation){
  const box=el('div',null,'finding');
  box.append(el('small','另行实测 · 未提供给评审'),el('h3',observation.title),el('p',observation.method));
  if(observation.image){
    const img=el('img');img.src=observation.image;img.alt=observation.caption;img.loading='lazy';
    const original=link('',observation.image,true);original.append(img);box.append(original);
  }
  if(observation.groups)renderChart(box,observation.groups);
  box.append(el('p',observation.scope,'meta-note'),link('查看实测数据 ↗','./observation.json',true));
  return box;
}
function renderChart(box,groups){
  const legend=el('div',null,'legend');
  for(const label of ['全程按住','短暂松手']){
    const span=el('span',label);span.prepend(el('i'));legend.append(span);
  }
  const split=el('div',null,'split chartgrid');
  for(const group of groups){
    const [a,repeat,b]=group.trials.map(t=>t.record.line);
    const diff=deviation(a,b),unit=n=>n<.00001?'0 米':n.toFixed(2)+' 米';
    const label='最大偏移 '+unit(diff);
    const chart=el('div',null,'chart');
    chart.append(el('b',group.label),plot(a,b,group.label+'，'+label),el('strong',unit(diff)),
      el('p','最大偏移 · 同按法复测 '+unit(deviation(a,repeat))));
    split.append(chart);
  }
  box.append(legend,split);
}
function renderWork(r){
  const detail=$('#detail');
  detail.append(el('h2',title(r.key)),links(r.key,false));
  for(const c of r.checks){
    const card=el('div',null,'finding');
    card.append(el('span',c.status,'pill '+(color[c.status]||'quiet')),el('blockquote',c.promise),
      el('p',c.control,'lead'),el('p',c.counter),el('h3','记录能证明什么'),el('p',c.test));
    const sources=el('div',null,'detailsources');
    sources.append(el('small','核对来源'));
    for(const s of c.sources)sources.append(details(s.file+' · '+s.from+'–'+s.to+' 行　'+s.why,s.code));
    if(c.record){
      sources.append(details('命令 #'+c.run+' 的输出摘录 · 退出码 '+c.record.status,c.record.output),
        link('打开完整命令与输出 ↗',workURL(r.key)+'&tab=cmd&step='+c.run,true));
    }
    card.append(sources);detail.append(card);
    const sample=measured(r,c);
    if(sample)detail.append(renderObservation(sample));
  }
}
function renderSelection(ballot){
  const box=$('#selection');
  box.hidden=!ballot;
  if(!ballot||box.dataset.input===ballot.proof.input)return;
  box.dataset.input=ballot.proof.input;
  const names=Object.fromEntries([...ballot.rows,...ballot.history].map(r=>[r.id,r.title]));
  const card=el('div',null,'finding');
  card.append(el('small','匿名选稿 · '+ballot.wish),el('h2',ballot.pick?'选中《'+names[ballot.pick]+'》':'未选稿'),
    el('p',named(ballot.why,names)),el('p',ballot.limit,'quiet'));
  for(const r of ballot.rows){
    const body=[r.fit,r.action,r.loop,r.systems,'「'+r.quote+'」',...r.vs.map(v=>names[v.id]+'　'+v.delta)];
    card.append(details(r.title,named(body.join('\n\n'),names)));
  }
  card.append(details('候选之间 · '+ballot.pairs.length+' 组',ballot.pairs.map(p=>
    names[p.a]+' × '+names[p.b]+'　'+named(p.delta,names)).join('\n\n')));
  box.replaceChildren(card);
}
function render(){
  renderSelection(data.selection);
  const query=new URLSearchParams(location.search);
  const pairs=[...(data.design?.pairs||[])].sort((a,b)=>displayOrder.indexOf(a.level)-displayOrder.indexOf(b.level));
  const works=data.reviews;
  const chosen=works.find(w=>w.key===query.get('work'));
  const pair=pairs.find(p=>p.a+','+p.b===query.get('pair'))||pairs[0];
  const selected=chosen||(!pair?works[0]:null);
  const tabs=$('#switches'),list=$('#list'),detail=$('#detail');
  for(const section of [tabs,list,detail])section.replaceChildren();
  $('#board').hidden=!pair&&!selected;
  for(const [item,label,href,active] of [[pair,'构思之间 · '+pairs.length+' 组',pair&&pairLink(pair),!selected],
    [works[0],'原稿与成品 · '+works.length+' 款',workLink((selected||works[0])?.key),!!selected]]){
    if(!item)continue;
    const a=link(label,href);if(active)a.setAttribute('aria-current','page');tabs.append(a);
  }
  if(selected){
    for(const r of works){
      const statuses=r.checks.map(c=>c.status);
      const status=['偏离','部分保留','证据不足','明确变更'].find(s=>statuses.includes(s))||'保留';
      const a=target(title(r.key),workLink(r.key),r===selected,status);
      a.firstChild.textContent=statuses.filter(s=>s===status).length+' / '+statuses.length+' 项'+status;
      list.append(a);
    }
    renderWork(selected);
  }else if(pair){
    for(const p of pairs)list.append(target(title(p.a)+' × '+title(p.b),pairLink(p),p===pair,p.level));
    renderPair(pair);
  }
  const active=list.querySelector('[aria-current]');
  if(active&&list.scrollWidth>list.clientWidth)list.scrollLeft=active.offsetLeft-list.offsetLeft-10;
  const method=$('#method div');method.replaceChildren();
  method.append(el('p','先按生成记录筛选独立首稿，排除继承构思、沿用代码和来源不明的版本。只把编号与原稿送去两两比较。另开独立只读会话，每次只看一款的原稿、交付脚本和最后的命令输出摘录。'));
  method.append(el('p','工厂核对原文、源码行号、配对和输出来源。语义判断来自模型，可能有误。检查只覆盖所列选择，不对整款作品打分，也不触发重做。'));
  for(const [key,instruction] of Object.entries(data.instructions)){
    method.append(details(({selection:'匿名选稿',comparison:'构思对照',implementation:'成品核对'})[key]+'的完整要求',instruction));
  }
  for(const reply of data.replies){
    const r=works.find(w=>w.proof.input===reply.id);
    const previous=data.earlier?.findIndex(d=>d.proof.input===reply.id);
    const label=r?title(r.key):data.selection?.proof.input===reply.id?'匿名选稿':data.design?.proof.input===reply.id?'构思比较':
      previous>=0?'已跳过的第 '+(previous+1)+' 份候选':run?'候选对照记录':'未通过校验';
    method.append(details('原始回复 · '+label,'输入 SHA-256 '+reply.id+'\n\n'+reply.answer));
  }
}

async function read(url,options){
  const res=await fetch(url,{cache:'no-store',...options});
  if(!res.ok)throw Error('没有找到这份对照记录。');
  return res.json();
}
async function refresh(){
  try{
    if(run&&(!local||!/^[a-f0-9-]{36}$/.test(run)))throw Error('本机评审只能在发起评审的工坊打开。');
    if(report&&!/^[a-z0-9-]{1,48}$/.test(report))throw Error('作品编号无效');
    const next=report?(await read('../works/'+report+'.json')).review:await read(run?endpoint+'review':'./report.json');
    if(report&&(!next||next.focus!==report))throw Error('这份作品没有独立对照记录。');
    if(!data&&!run&&!report)observations=await read('./observation.json').catch(()=>[]);
    if(JSON.stringify(next)!==JSON.stringify(data)){
      data=next;
      $('#intro').textContent=run?'独立评审不会把结论发给创作会话。':report?
        '《'+title(report)+'》与 '+data.design.pairs.length+' 份已有独立构思比较。'+
        (data.designOnly?'这份构思已停止，没有交付游戏。':'成品对照依据这一版的源码和运行记录。'):
        data.design.works.length+' 份独立构思，排除 '+data.excluded.length+' 份非独立或来源未核实的版本。比较玩家做的决定，再看哪些选择留到了成品里。';
      const progress=$('#progress');progress.replaceChildren();
      if(report){
        progress.append(link('查看本次完整记录 ↗',workURL(report),true));
        if(!data.designOnly)progress.append(link('直接试玩 ↗',workURL(report)+'&play=1',true));
      }
      const stage=k=>k==='selection'?'匿名选稿':k==='comparison'?'构思对照':'原稿与成品';
      if(data.pending?.length){
        progress.append(el('span',data.pending.map(stage).join('、')+'等待结果'));
        const cancel=el('button','停止评审');
        cancel.onclick=async()=>{
          cancel.disabled=true;
          try{
            await read(endpoint+'stop-review',{method:'POST',headers:{'x-glf-desktop':'local','content-type':'application/json'},body:'{}'});
          }catch{progress.append(el('span','停止请求失败，请重试。','bad'));}
          finally{cancel.disabled=false;}
        };
        progress.append(cancel);
      }
      for(const issue of data.issues||[])progress.append(el('span',stage(issue.kind)+' · '+issue.reason,'bad'));
      if(run)for(const thread of data.threads||[]){
        if(/^[0-9a-f-]{36}$/.test(thread.id))progress.append(link(stage(thread.kind)+'会话 ↗','codex://threads/'+thread.id));
      }
      render();
    }
    if(run&&next.pending?.length)setTimeout(refresh,2500);
  }catch(error){$('#intro').textContent=error.message;}
}
$('#about').onclick=()=>$('#method').open=true;
$('#board').addEventListener('click',navigate);
$('#switches').addEventListener('click',navigate);
function navigate(event){
  const a=event.target.closest('a');
  if(!a||a.target||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button)return;
  const fromDetail=$('#detail').contains(a);
  event.preventDefault();history.pushState(null,'',a.href);render();
  if(fromDetail)$('#switches').scrollIntoView({block:'start'});
}
addEventListener('popstate',()=>{if(data)render()});
refresh();
