// The roster is read from the live wave. No saved unit indices or second
// battle clock. Sheets pause the simulation while the player decides.
import {commandField} from './command-field.js';
import {commands} from './tactics.js';

const el=(p,tag,cls,text)=>{
  const e=document.createElement(tag);
  if(cls)e.className=cls;
  if(text!=null)e.textContent=text;
  p.append(e);
  return e;
};
function button(p,text,press,on,cls=''){
  const b=el(p,'button',cls,text);
  b.type='button';b.onclick=press;
  if(on!=null)b.setAttribute('aria-pressed',String(on));
  return b;
}
const vitality=f=>Math.ceil(Math.max(0,f.hp))+'/'+Math.ceil(f.hpMax);
const skill=i=>i?.canCharge?'冲锋':i?.canRally?'鼓舞':'';
const caption=f=>f.side==='hero'?'主角':f.name;
function orderName(o){
  if(o?.via)return '途经标记点';
  if(o?.guide)return '护卫'+caption(o.guide);
  if(o?.kind==='siege')return '攻打'+o.target.def.name;
  return commands[o?.kind || 'auto'];
}

export function createBattleUI({current,sync,exit,retry,start,settings,resumeOrders}) {
  const sheet=el(document.body,'dialog','war-table');
  const strip=el(document.body,'div','war-strip');
  const read=el(strip,'div','unit-read'),buttons=el(strip,'div','war-row');
  const aim=el(document.body,'div','war-aim');
  let steered=false;
  const guardButton=document.querySelector('.touch-btn.guard');
  let last='',panel='',previous=null;
  strip.hidden=aim.hidden=true;
  let field;
  const close=()=>{field?.destroy();field=null;sheet.close();panel='';};
  const back=()=>{close();sync();};
  function open(id){
    if(field)close();
    panel=id;sheet.dataset.panel=id;sheet.replaceChildren();
    if(document.pointerLockElement)document.exitPointerLock();
    if(!sheet.open)sheet.showModal();
  }
  function leave(){close();exit();}
  let receipt='',receiptEnd=0;
  function done(message){
    close();resumeOrders(message);
    receipt=message || '';receiptEnd=current().cb.time+2.5;
    update();
  }
  function command(){
    const state=current(),b=state.battle;
    if(field || sheet.open || !b.orders || b.plan || b.result || state.line.lost ||
      !(b.exercise?b.orders.active().length:state.line.threats.length))return;
    showField('orders');
  }
  function dismiss(){
    if(panel==='orders')done();
    else if(panel==='troops')back();
    else if(panel!=='busy')leave();
  }
  sheet.oncancel=e=>{e.preventDefault();dismiss();};
  function stages(){
    const {level,line}=current(),chapters=level.waves.watch.chapters || [];
    const profiles=[{name:'常规',hint:'按本夜的兵力和进路交战'},...(level.line.squad.challenges || [])];
    let night=settings()?.night ?? Math.min(level.cycle,Math.max(0,chapters.length-1));
    let difficulty=settings()?.difficulty || 0;
    function render(){
      open('stages');
      const head=el(sheet,'header');
      el(head,'h2','','沙盘演练');
      button(head,'返回营地',leave);
      el(sheet,'small','','沿用当前伙伴与 '+line.placements().length+' 座设施，胜负和消耗不写入营地');
      const row=el(sheet,'div','stage-grid');
      chapters.forEach(({name,table},i)=>{
        const pick=button(row,'第 '+(i+1)+' 夜',()=>{night=i;render();},night===i);
        el(pick,'strong','',name);
        el(pick,'small','',(table || level.waves.table).length+' 波');
      });
      const enemy=level.harder?.drills?.filter(t=>t.name&&night>=t.at).at(-1);
      const note=el(sheet,'div','stage-scout');
      el(note,'b','',enemy?.name || '先遣部队');
      el(note,'span','',enemy?.hint || chapters[night]?.brief);
      const choice=el(sheet,'div','stage-grid');
      profiles.forEach(({name},i)=>button(choice,name,()=>{difficulty=i;render();},difficulty===i));
      el(sheet,'p','war-tip',profiles[difficulty].hint);
      const foot=el(sheet,'footer');
      const enter=defence=>start({night,difficulty,defence,name:profiles[difficulty].name});
      button(foot,'守方挑战',()=>enter(true));
      button(foot,'进攻布阵',()=>enter(false),null,'primary');
    }
    render();
  }
  function showField(kind,fallen){
    close();
    panel=kind;
    if(document.pointerLockElement)document.exitPointerLock();
    field=commandField(current(),{done,back,stages,settings:settings(),leave,picking:kind==='troops',fallen});
  }
  function troops(fallen) {
    const {battle,cb}=current();
    if(!battle.exercise || battle.result || battle.plan)return;
    showField('troops',fallen);
  }
  function result(){
    const {battle,line,waves,level}=current();
    const won=battle.result==='attack';
    open('result');
    el(sheet,'small','',(battle.defending?'守方挑战':'进攻演练')+' · '+settings().name+' · 第 '+(level.cycle+1)+' 夜，第 '+waves.readout().wave+' 波');
    el(sheet,'h2','',won?'攻破了'+level.line.guard.name:'守方守住了'+level.line.guard.name);
    el(sheet,'p','', '守点耐久 '+Math.ceil(line.durability)+'　·　剩余设施 '+line.placements().length+' 座');
    el(sheet,'small','','回营后保留演练前的布防、物资和时间。');
    const foot=el(sheet,'footer');
    button(foot,'选关',stages);
    button(foot,battle.defending?'再次挑战':'重排再战',retry);
    button(foot,'返回营地',leave,null,'primary');
  }
  function update(){
    const {battle:b,line,cb,waves,above,device,level,project}=current();
    const f=b?.focus,manual=b?.controlled,i=b?.info;
    const action=manual && skill(i);
    const role=!b?.delegated?'':manual?'pilot':'watch';
    if(role!==last){
      last=role;strip.hidden=!role;
      if(role)document.body.dataset.war=role;
      else delete document.body.dataset.war;
    }
    document.body.toggleAttribute('data-drill',!!b?.exercise);
    document.body.toggleAttribute('data-special',!!action);
    // someone else's body in hand: the button is its skill, or a guard; the hero's own word is main.js's
    const skillName=action || '格挡';
    if(guardButton && (manual || steered) && guardButton.textContent!==skillName)guardButton.textContent=skillName;
    steered=!!manual;
    aim.hidden=!!field || !manual || !i?.gun || sheet.open;
    if(!aim.hidden){
      const t=i.target;
      const at=t && [...(t.ch?.feet || t.at)];
      if(at)at[1]+=(t.ch?.T.height || t.def?.solid || t.solid || 1)*.57;
      const xy=at && project(at);
      aim.classList.toggle('found',!!xy);
      aim.style.left=xy?xy[0]+'px':'50%';
      aim.style.top=xy?xy[1]+'px':'42%';
    }
    if(!f){previous=null;receipt='';return;}
    const w=waves.readout(),hero=f===cb.hero;
    const tag=manual?'手操':above?'俯视':'旁观';
    const keys=device==='touch'?'':device==='pad'?'X ':'J ';
    const special=device==='touch'?'':device==='pad'?'RB ':'K ';
    const state=f.charge?'冲锋中':f.siegeDraw?'蓄力 '+Math.floor(f.siegeDraw*100)+'%':
      f.gnawT?'破坏 '+Math.round(f.gnawT*100)+'%':i?.cool>0?'冷却 '+i.cool.toFixed(1)+'s':'';
    const control=manual?'　'+keys+(i.gun?'射击':i.pinned?'近身反击':'攻击 / 按住破坏')+(action?'　'+special+action:''):'　AI 接管';
    const hp=b.exercise?'　'+level.line.guard.name+' '+Math.ceil(line.durability):'';
    const target=i?.target;
    const mark=target && (target===cb.hero?'主角':target.name || target.def?.name);
    const task=b.orders?.get(f);
    const order=task && !manual ? orderName(task)+(task.until?' '+Math.ceil(task.until-cb.time)+'s':'') : '';
    const notice=b.orders?.team(f)?.notice;
    const label=receipt && cb.time<receiptEnd?receipt:notice && cb.time<notice.until?notice.text:order;
    const compact=device==='touch' || innerWidth<760;
    const brief=label || [state,mark && '→ '+mark].filter(Boolean).join(' ') || tag;
    const text=compact && !b.exercise ? '主角旁观'+(label?' · '+label:'') :
      compact?caption(f)+' '+(f.hp>0?vitality(f):'等待复起')+' · '+brief:(label?label+'　':'')+tag+' · '+caption(f)+' '+(f.hp<=0?'等待复起':vitality(f))+hp+control+(mark?' → '+mark:'')+(state?'　'+state:'');
    if(read.textContent!==text)read.textContent=text;
    const canOrder=b.orders && (b.exercise || line.threats.length>0);
    const key=[role,f.id,above,compact,b.defending,w.wave,waves.intermission,!!waves.canCall(),!!canOrder].join('/');
    if(previous===key)return;
    previous=key;buttons.replaceChildren();
    if(canOrder)button(buttons,b.exercise?'军令':'截击',command,null,'war-orders-button');
    if(!b.exercise){
      if(waves.canCall())button(buttons,waves.intermission?'下一波':'开战',()=>{
        waves.requestCall();
        if(waves.choice()){b.resume();sync();}
      });
      button(buttons,'接手主角',()=>{b.resume();sync();},null,'primary');
      button(buttons,'俯视守营',()=>sync(true));
      if(b.defending)button(buttons,'退出挑战',leave);
    }else{
      if(!hero)button(buttons,manual?'交给 AI':'接手此人',()=>{b.choose(f,!manual);sync();},null,'primary');
      button(buttons,'换人',()=>troops());
      button(buttons,above?'跟随':'俯视',()=>{if(manual)b.choose(f,false);sync(!above);});
      button(buttons,'退出演练',leave);
    }
  }
  return {
    update,close,troops,result,command,stages,
    dismiss,
    get field(){return field;},
    get open(){return !!field || sheet.open;},
    busy(){open('busy');el(sheet,'h2','','正在集结部队…');},
    deploy(){showField('plan');}
  };
}
