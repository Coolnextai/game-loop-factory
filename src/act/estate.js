import {timingBar} from './forge-ui.js';
import {judge} from './forge.js';

// Management reads the same structures and previews as the placement picker.
// Nothing is spent when surveying a site or cancelling the ghost.
export function estateMenu({current,preview,place,notify,news=()=>null,sound=()=>{}}) {
  const dlg=document.createElement('dialog');
  dlg.className='estate';
  dlg.setAttribute('aria-label','营地经营');
  document.body.append(dlg);
  let selected=null;
  function node(parent,tag,text,cls) {
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(text)el.textContent=text;
    parent.append(el);
    return el;
  }
  function button(parent,text,act,why) {
    const el=node(parent,'button',text);
    el.disabled=!!why;
    if(why)el.title=why;
    el.onclick=act;
    return el;
  }
  function draw(message){
    const camp=current(),{sites,stock,bag}=camp;
    const {b,t,why}=sites.find(r=>r.b.id===selected) || sites[0];
    const name=([item,n])=>bag.def(item).name+' ×'+n;
    const requirement=([item,n])=>bag.def(item).name+' '+bag.count(item)+'/'+n;
    const finish=(error,text)=>{if(!error)notify();draw(error || text);};
    const scroll=dlg.scrollTop;
    dlg.replaceChildren();
    const head=node(dlg,'header');
    node(head,'h2','营地经营');
    node(head,'b','第 '+stock.day+' 天　'+stock.gold+' 金　工班 '+stock.shifts,'funds');
    button(head,'×',()=>dlg.close()).setAttribute('aria-label','关闭');
    const columns=node(dlg,'div',null,'columns');
    const left=node(columns,'section'), store=node(columns,'section');
    const cards=node(left,'div',null,'workshops');
    for(const row of sites){
      const {b:site,t:built}=row;
      const btn=button(cards,null,()=>{selected=site.id;draw();});
      btn.setAttribute('aria-pressed',String(site.id===b.id));
      const canvas=node(btn,'canvas');
      preview(canvas,site.id,{icon:true,parts:(built?.def||site).parts});
      node(btn,'b',site.name);
      const note=row.armed && camp.canBuild ? bag.count(row.armed)?' · 已备':' · 缺货' : '';
      const held=built && camp.held?.(site.id);
      node(btn,'small',built?(built.lv+1)+' 级'+note+(held?' · '+held.n+'/'+held.cap:''):site.cost+' 金');
    }
    const row=node(left,'div',null,'row');
    node(row,'h3',b.name);
    const next=b.upgrades?.[t?.lv];
    if(!t){
      button(row,camp.canBuild ? (why || '选址建造')+' · '+b.cost+' 金':'明日可建',()=>{
        dlg.close();place(b.id);
      },why);
    }else if(next){
      button(row,camp.canBuild?'扩建 · '+next.cost+' 金':'明日可扩建',()=>finish(camp.upgrade(b.id),next.done || '扩建完成，每班多产一份'),!camp.canBuild?'明日可建':next.cost>stock.gold?'金币不足':null);
    }else node(row,'b','已扩建');
    const about=node(left,'p',b.about+(t?' 耐久 '+Math.ceil(t.hp)+'/'+t.hpMax+(next?'。'+(next.about || '扩建每班多产一份')+'。':''):' 每种限建一座。'));
    const g=t?.def.grows || b.grows, held=camp.held?.(b.id);
    if(g){
      const goods=node(left,'div',null,'row goods'), product=node(goods,'div');
      node(product,'b',bag.def(g.item).name+(held?'　存了 '+held.n+'/'+held.cap:''));
      node(product,'small','每 '+g.every+' 秒 1 份，最多存 '+g.cap+' 份，走近自动收');
      node(product,'small',!held?'派伙伴来干活会更快':held.hand?held.hand.name+' 在干活 · 快 '+Math.round((held.pace-1)*100)+'%':'没人干活 · 到伙伴页派一只');
    }
    if(b.beds){
      const d=t?.def || b, goods=node(left,'div',null,'row goods'), product=node(goods,'div');
      node(product,'b','床位 +'+d.beds+'　巡逻 +'+d.patrol);
      node(product,'small','床位多才能多收伙伴。巡逻的夜里会迎击。');
    }
    for(const [i,r] of b.recipes.entries()){
      const q=camp.quote(b.id,i), out=q.out || r.make;
      const goods=node(left,'div',null,'row goods');
      const product=node(goods,'div');
      node(product,'b',name(out));
      if(t)node(product,'span','背包 '+bag.count(out[0]),'owned');
      node(product,'small',[...r.need.map(requirement),...(r.fee?[r.fee+' 金']:[])].join(' · '));
      // The bench is worked by hand: one tap to start, one as the pointer crosses the light, for one more of it.
      if(t && bag.def(out[0]).slot)button(goods,q.why || '开工',()=>finish(camp.work(b.id,i),'已入包　'+name(out)),q.why);
      else if(t){
        const begin=button(goods,q.why || '开工',()=>{
          const at=.3+Math.random()*.4, zone=.2, bar=timingBar(goods);
          goods.classList.add('working');bar.at(at,zone,1);
          begin.replaceWith(button(goods,'落锤',()=>{
            const fine=judge(bar.read(),at,zone)==='true';bar.stop();sound(fine?'block':'mend');
            finish(camp.work(b.id,i,fine),fine?'火候正好 · 多出一份　'+bag.def(out[0]).name+' ×'+(out[1]+1):'已入包　'+name(out));
          }));
          goods.querySelector('button').focus();
        },q.why);
      }
      else node(goods,'small','背包 '+bag.count(out[0]));
    }
    const r=b.support;
    const {armed,last}=sites.find(s=>s.b===b);
    if(r && (camp.canBuild || last)){
      const box=node(store,'div',null,'reserve');
      if(matchMedia('(max-width:670px)').matches)about.after(box);
      const to={hero:'主角',ally:'伙伴',fort:'其他建筑'}[r.to];
      node(box,'b',(camp.canBuild?'今夜支援 · '+r.radius+' 米内':'本夜支援')+(last?'　已用 '+last.count+' 次':''));
      if(last)node(box,'small','第 '+last.round+' 波 · '+bag.def(last.item).name+(last.amount?'　+'+Math.ceil(last.amount):' · 随弩箭落地'));
      if(camp.canBuild){
        node(box,'small',r.to==='shot'?'弩塔命中时，在落点用卷。':
          to+(r.to==='fort'?'耐久':'生命')+' ≤ '+Math.round(r.threshold*100)+'% 时，'+
          (r.to==='hero'?'按药效治疗。':'恢复 '+Math.round(r.fraction*100)+'%。'));
        node(box,'small','每波最多一次，触发时从背包扣一份。');
        const options=node(box,'div',null,'supplies');
        for(const item of r.items){
          const on=item===armed, title=bag.def(item).name;
          const btn=button(options,(on?'停用':'启用')+title+' · 余'+bag.count(item),
            ()=>finish(camp.assign(b.id,on?null:item),on?'已停用':'今夜已安排 · '+title),
            !t?'请先建造':!on && !bag.count(item)?'背包缺货':null);
          btn.setAttribute('aria-pressed',String(on));
        }
      }
    }
    const label=node(store,'div',null,'row');
    node(label,'h3','商队今日收购');
    node(label,'b',stock.traded+' 单已交');
    node(store,'p',stock.traded>=2?'商队常客 · 每天已多派一班人手':'累计交两单，今后每天多一班人手。');
    for(const [i,o] of camp.orders.entries()){
      const goods=node(store,'div',null,'row goods');
      const trade=node(goods,'div');
      node(trade,'b',o.name+'　+'+o.gold+' 金');
      for(const item of o.need)node(trade,'small',requirement(item));
      button(goods,o.why || '交货',()=>finish(camp.ship(i),'交给商队　+'+o.gold+' 金'),o.why);
    }
    node(store,'small','交货从背包扣货，不占工班。');
    if(camp.maintenance && r?.to==='fort')node(left,'small','战时靠近受损建筑，互动可花 1 份'+
      bag.def(camp.maintenance.item).name+'抢修 '+Math.round(camp.maintenance.fraction*100)+'%。');
    if(news())node(left,'p',news(),'news');
    const foot=node(dlg,'footer');
    node(foot,'strong',message || '开工一批用一班人手，守完一波补一班。').setAttribute('role','status');
    node(foot,'small',camp.canBuild?'可在营火周围 '+camp.radius+' 米内建造。俯视点工场可搬迁或拆除，守住就能留到明天。':'今天还可以开工和交货，明早再建新工场。');
    dlg.scrollTop=scroll;
  }
  return {
    get visible(){return dlg.open;},
    open(id){
      if(!current()?.open || document.querySelector('dialog[open]'))return;
      if(document.pointerLockElement)document.exitPointerLock();
      if(id)selected=id;
      draw();
      dlg.showModal();
      dlg.scrollTop=0;
    },
  };
}
