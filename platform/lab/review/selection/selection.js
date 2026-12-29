import {message,verdict,named} from './record.js';

const $=q=>document.querySelector(q);
function el(tag,text,cls){
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  if(cls)node.className=cls;
  return node;
}
function fold(label,...content){
  const node=el('details');
  node.append(el('summary',label),...content);
  return node;
}
const letter=i=>String.fromCharCode(65+i);
const title=v=>v.pick?v.names[v.pick]:'证据不足，未选稿';
function pick(group,i,roundIndex,verdicts){
  const v=verdicts[roundIndex],other=verdicts[1-roundIndex];
  const box=el('section',null,'card');
  const heading=el('div',null,'heading');
  const same=v.index===other.index;
  heading.append(el('span',letter(i),'tag'),el('b',group.wish));
  const label=same?(v.pick?'两轮一致':'两轮均未选择'):(roundIndex?'首轮':'换序后')+(other.pick?'选了 '+title(other):'未选稿');
  const result=el('div',null,'winner');
  result.append(el('h3',title(v)),el('span',label,'pill '+(same&&v.pick?'ok':'warn')));
  box.append(heading,result,el('p',named(v.why,v.names)),fold('判断的局限',el('p',v.limit)));
  return box;
}
function analysis(group,i,v,id){
  const row=v.rows.find(r=>r.id===id),box=el('section',null,'card');
  const heading=el('div',null,'heading');
  heading.append(el('span',letter(i),'tag'),el('b',group.wish));
  box.append(heading,el('strong',v.pick===id?'选中':v.pick?'未选中':'未作选择'),el('p',named(row.fit,v.names)));
  const list=el('dl');
  for(const [label,value] of [['反复操作',row.action],['关键取舍',row.loop],['系统联系',row.systems]]){
    list.append(el('dt',label),el('dd',named(value,v.names)));
  }
  box.append(list,el('blockquote',row.quote));
  const notes=items=>items.map(({id,delta})=>{
    const p=el('p',named(delta,v.names));
    p.prepend(el('b',v.names[id]+'　'));
    return p;
  });
  const others=v.pairs.filter(p=>p.a===id||p.b===id).map(p=>({id:p.a===id?p.b:p.a,delta:p.delta}));
  box.append(fold('和其他候选的区别 · '+others.length,...notes(others)),
    fold('和旧作的区别 · '+row.vs.length,...notes(row.vs)));
  return box;
}
function display(report){
  const {groups,candidates,history}=report;
  const results=groups.map(g=>g.rounds.map(round=>verdict(report,round)));
  let turn=0,focus=results[0][0].index??0;
  $('#intro').textContent=candidates.length+' 份原稿，与 '+history.length+' 款旧作对照。评审看不到标题和作者排名。第二轮倒置候选顺序，重新编号。';
  const switches=[...$('#round').children],options=candidates.map(({title},i)=>{
    const button=el('button',title);
    button.onclick=()=>{focus=i;renderDetail();};
    return button;
  });
  $('#options').append(...options);
  function renderDetail(){
    options.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===focus)));
    const panel=el('div',null,'split');
    const order=groups[0].rounds[turn].order;
    const id='C'+(order.indexOf(focus)+1);
    panel.append(...groups.map((g,i)=>analysis(g,i,results[i][turn],id)));
    $('#analysis').replaceChildren(fold('查看《'+candidates[focus].title+'》原稿',el('p',candidates[focus].text)),panel);
  }
  function render(){
    switches.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===turn)));
    $('#picks').replaceChildren(...groups.map((g,i)=>pick(g,i,turn,results[i])));
    renderDetail();
  }
  switches.forEach((b,i)=>b.onclick=()=>{turn=i;render();});
  for(const [i,g] of groups.entries())for(const [j,r] of g.rounds.entries()){
    const label=letter(i)+'　'+(j?'换序':'首轮')+'　'+g.wish;
    const map=Object.entries(results[i][j].names).map(([id,name])=>id+' '+name).join('　');
    $('#records').append(fold(label,el('p',map),
      fold('发给评审的完整文字',el('pre',message(report,g,r))),
      fold('原始回复',el('pre',r.answer)),
      el('pre','输入 SHA-256　'+r.proof.input+'\n回复 SHA-256　'+r.proof.output)));
  }
  render();
  $('#results').hidden=false;
  if(location.hash==='#source')$('#source').scrollIntoView();
}
try{
  const response=await fetch('./report.json');
  if(!response.ok)throw Error();
  display(await response.json());
}catch{
  $('#intro').textContent='选稿记录未能加载，请稍后刷新。';
}
