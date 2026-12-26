// The training hall is disposable. A demonstration sends ordinary inputs and
// orders to the same modules as the player. Taking over only stops issuing them.
export function rehearsal(steps,{mods,ch,level,overhead,narrate}) {
  const mod=id=>mods.find(m=>m.id===id);
  const field=mod('field'),line=mod('line'),waves=mod('waves'),pets=mod('pets');
  let index=-1,elapsed=0,active=true,issue=null;
  function stop(message) {
    active=false;
    issue=message;
    narrate(null,index,message);
  }
  function confirmed(key,count=1) {
    if(!key)return true;
    if(key==='caught')return !!pets.readout().roster.length;
    if(key==='lift')return !!field.held;
    if(key==='drop')return !field.held;
    return field.readout().pools.filter(q=>key==='charged'?q.charge>0:q.kind===key).length>=count;
  }
  function step(dt) {
    if(!active)return;
    elapsed+=dt;
    const current=steps[index];
    if(current) {
      if(current.op==='wave') {
        if(waves.intermission || waves.held)stop(null);
        else if(line.lost || elapsed>75)stop('没有守住，试试重新布防');
        return;
      }
      if(current.op==='walk') {
        if(elapsed>6)return stop('路被挡住了');
        const dir=current.back?-1:1;
        if(dir*(current.z-ch.feet[2])>0)return {move:[0,dir]};
        if(Math.abs(ch.vel[2])>.25)return {move:[0,0]};
      } else if(elapsed<(current.seconds || 1.5)) return;
    } else if(elapsed<1.4)return;
    const s=steps[++index];
    if(!s)return stop(null);
    elapsed=0;
    narrate(s,index);
    let ok=true;
    if(s.op==='talk')return {talk:true};
    if(s.op==='station')ok=line.station(pets.readout().roster[0]?.id,s.spot);
    if(s.op==='top')overhead();
    if(s.op==='build')ok=line.build(s.spot,s.build);
    if(s.op==='stock') {
      for(const [key,n] of Object.entries(s.buy))
        for(let i=0;i<n;i++)if(!field.buy(key))return stop('卷轴补给不足');
    }
    if(s.op==='cast') {
      field.open(true);
      const i=field.choice()?.options.findIndex(o=>o.mark===s.element);
      if(i==null || i<0) { field.cancel();return stop('元素还在恢复'); }
      field.choose(i);
      if(field.armed!==s.element){field.cancel();return stop('缺少对应卷轴');}
      const [x,z]=s.at;
      field.pointAt([x,level.groundAt(x,z)??0,z]);
    }
    if(s.op==='wave')ok=waves.call();
    if(!ok)stop(s.name+'没有生效');
  }
  // Observe after the modules have consumed input, including brief lightning.
  let checked=-1;
  function observe(){
    if(active && line.lost)return stop('没有守住，试试重新布防');
    const s=steps[index];
    if(!active || !s || checked===index || elapsed<.32)return;
    checked=index;
    if(!confirmed(s.check,s.count))stop(s.name+'没有生效');
  }
  return {step,observe,takeOver:()=>{active=false;},get active(){return active;},get issue(){return issue;}};
}

export function practiceGuide({config,current,params,scene,overhead}) {
  const root=document.createElement('aside');
  root.className='practice';
  const node=(type,text,cls,parent=root)=>{
    const n=document.createElement(type);
    if(cls)n.className=cls;
    if(text)n.textContent=text;
    parent.append(n);
    return n;
  };
  const open=(name,extra={})=>{
    const url=new URL(location.href);
    const route=new URLSearchParams({level:name,...extra});
    for(const key of ['detail','trace','cues','from'])if(params.has(key) && !(key==='from' && name===params.get('from')))route.set(key,params.get(key));
    url.search=route;url.hash='';
    location.assign(url);
  };
  function button(text,act,cls,parent){
    const b=node('button',text,cls,parent);
    b.onclick=act;
    return b;
  }
  document.body.append(root);
  if(config.hall){
    root.classList.add('entrance');
    node('b','训练场');
    button('看联合演示',()=>open(config.hall,{demo:1}),'start');
    button('分项练习',()=>open(config.hall,{lessons:1}));
    return null;
  }
  const {lessons,demo,home}=config;
  const practice=view=>open(current,{view});
  const replay=()=>open(current,{demo:1});
  const lesson=lessons.find(s=>s.view===params.get('view')) || lessons[0];
  const panel=node('div',null,'instruction');
  const line=node('header',null,null,panel);
  const title=node('strong',null,null,line);
  const actions=node('nav',null,null,line);
  const words=node('p',null,null,panel);
  const track=node('div',null,'progress',panel);
  const progress=node('i',null,null,track);
  const menu=node('dialog',null,'lesson-menu');
  // Let the native dialog handle Tab, Enter and Escape without firing
  // weapon, inventory or pause shortcuts in the world behind it.
  menu.addEventListener('keydown',e=>e.stopPropagation());
  const head=node('header',null,null,menu);
  node('strong','训练场',null,head);
  button('继续练习',()=>menu.close(),null,head);
  const auto=button('观看联合演示　›',replay,'start',menu);
  auto.title='演示中可以随时接手';
  const choices=node('section',null,null,menu);
  lessons.forEach((s,i)=>{
    const b=button('',()=>practice(s.view),null,choices);
    node('small',String(i+1).padStart(2,'0'),null,b);
    node('b',s.name,null,b);
    node('span',s.hint,null,b);
  });
  node('p','选分项会重开练习。训练进度独立，不写入作品存档。',null,menu);
  // Come from a game's developer options: the way out is back to that game, where it was left.
  const from=/^[\w-]+$/.test(params.get('from') || '')?params.get('from'):null;
  if(from)button('← 回到游戏',()=>open(from),null,menu);
  else button('← 基础区 · 地形、战斗、机关等',()=>open(home),null,menu);
  function directory(){if(!menu.open)menu.showModal();}
  let player;
  let toggle, struck=false, stood;
  const manual=(name,hint,collapsed=false)=>{
    root.classList.remove('showing');
    track.hidden=true;
    actions.replaceChildren();
    button('训练目录',directory,'start',actions);
    button('重练',()=>practice(lesson.view),null,actions);
    words.hidden=collapsed;
    toggle=button(collapsed?'提示':'收起',()=>{
      words.hidden=!words.hidden;toggle.textContent=words.hidden?'提示':'收起';
    },null,actions);
    title.textContent=name;words.textContent=hint;
  };
  function takeOver(){
    if(!player?.active)return;
    player.takeOver();
    manual('已接手','已保留摆放和手上物品。',true);
  }
  function narrate(s,i,error){
    if(!s) {
      manual(error?'演示中止':'第一波已守住',error || '现在由你接手。点已驻守的伙伴换岗，点弩塔升级或搬移。');
      button('重播',replay,null,actions);
      return;
    }
    title.textContent=(i+1)+' / '+demo.length+'　'+s.name;
    words.textContent=s.text;
    progress.style.width=(100*(i+1)/demo.length)+'%';
  }
  if(params.get('demo')==='1'){
    player=rehearsal(demo,{...scene,overhead,narrate});
    root.classList.add('showing');
    title.textContent='联合布防 · 实时演示';
    words.textContent='随时接手，继续当前防线。';
    button('我来操作',takeOver,'start',actions);
    button('目录',directory,null,actions);
    window.addEventListener('pointerdown',e=>{if(!root.contains(e.target))takeOver();},true);
    window.addEventListener('keydown',e=>{if(!menu.open && !e.repeat)takeOver();},true);
  }else{
    if(lesson.overhead)overhead();
    manual(lesson.name,lesson.hint);
    if(params.has('lessons'))directory();
  }
  // Follow the actual battle after takeover. Do not tell a player who
  // already started the next wave to click the button again.
  const waves=scene.mods.find(m=>m.id==='waves'),defense=scene.mods.find(m=>m.id==='line');
  let last='ready';
  const impacts=new Set();
  function observe(){
    player?.observe();
    // Where the words lie over the middle of the screen, the first blow or a few steps put them away. 提示 brings them back.
    stood??=[...scene.ch.feet];
    if(!struck && !player && (['swing','heavy'].includes(scene.ch.anim.fight?.pose) || Math.hypot(scene.ch.feet[0]-stood[0],scene.ch.feet[2]-stood[2])>1)){
      struck=true;
      if(!words.hidden && root.getBoundingClientRect().top>innerHeight*.2)toggle.click();
    }
    for(const e of defense.events)if(e.type==='shot')impacts.add(e.by);
    const state=defense.lost?'lost':waves.held?'won':waves.intermission?'pause':waves.waitingForCall()?'ready':'fight';
    if(state===last || player?.active)return;
    last=state;
    const {wave,of}=waves.readout();
    if(state==='fight'){
      title.textContent='守住'+scene.level.line.guard.name+' · '+wave+' / '+of;
      words.textContent='右键或双指转视角。红旗领队，后排弩手能拆塔。可点选集火。';
    }else if(state==='pause'){
      title.textContent='第'+(wave===1?'一':wave)+'波已守住';
      words.textContent='可补建、换岗。开启 AI 守卫，观察走射与近战，再切回主角。';
    }else if(state==='won'||state==='lost'){
      words.hidden=false; toggle.textContent='收起';
      const hits=scene.mods.find(m=>m.id==='pets').readout().roster.reduce((n,u)=>n+u.hits,0);
      title.textContent=state==='won'?'守住了 · '+of+' 波':'防线失守';
      words.textContent=impacts.size+' 座弩塔击中过敌人，伙伴命中 '+hits+' 次。可重练，或从训练目录换项目。';
    }
  }
  return {player,lesson,observe,get paused(){return menu.open || defense.lost;},restart:()=>practice(lesson.view)};
}
