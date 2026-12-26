// The first test action forks the existing checkpoint in this document.
// All later checkpoints, including a seamless next night, stay in RAM.
export function playtest(storage) {
  const fork=new Map(), state={active:false, hero:false, party:false, fort:false, stamina:false};
  const store={
    getItem:k=>fork.has(k)?fork.get(k):storage?.getItem(k)??null,
    setItem(k,v){ if(state.active || !storage)fork.set(k,v);else storage.setItem(k,v); },
    removeItem(k){ if(state.active || !storage)fork.set(k,null);else storage.removeItem(k); },
  };
  return {state,store,enter(){state.active=true;}};
}

export function developerMenu({session,prepare,current,exit}) {
  const {state}=session;
  const dlg=document.createElement('dialog');
  dlg.className='dev-options';
  dlg.setAttribute('aria-label','开发者选项');
  const tag=document.createElement('button');
  tag.className='dev-tag';
  tag.title='开发者选项 · 测试进度不会保存';
  document.body.append(dlg,tag);
  const badge=()=>{
    tag.hidden=!state.active;
    tag.textContent='测试中'+(state.hero?' · 无敌':'');
  };
  const putAway=e=>{ if(e.target.closest('button:not(.wipe)'))dlg.close(); };
  const fork=()=>{
    if(!state.active){prepare();session.enter();}
  };
  const draw=()=>{
    badge();
    const {world,combat,fort}=current(),hero=combat.hero;
    dlg.innerHTML='<header><h2>开发者选项</h2><button aria-label="关闭">×</button></header><p></p><section></section><footer></footer>';
    dlg.querySelector('header button').onclick=()=>dlg.close();
    dlg.querySelector('p').textContent=state.active?'测试进度只在本页有效。退出测试或刷新后回到正常存档。':'首次使用会隔离测试进度。直接关掉这里不会改变游戏。';
    const group=dlg.querySelector('section');
    function button(title,detail,fn,key=null) {
      const b=document.createElement('button');
      const name=document.createElement('b'),desc=document.createElement('span');
      name.textContent=title;desc.textContent=detail;b.append(name,desc);
      if(key)b.setAttribute('aria-pressed',String(state[key]));
      b.onclick=()=>{fork();fn();draw();};
      group.append(b);
    }
    const {yard}=current();
    if(yard)button('去训练场练连招','左攻右变、顶刀、处决、伙伴合击。营地存好，练完从训练目录回来',yard);
    const toggle=(title,key,detail)=>button(title,detail,()=>{state[key]=!state[key];},key);
    toggle('主角无敌','hero','免疫战斗与地表伤害');
    toggle('无限体力','stamina','持续冲刺、格挡和翻滚');
    if(combat.allies.length || world.state.crew)toggle('伙伴无敌','party','保护随行和驻守的伙伴');
    if(fort)toggle('守护设施','fort','营火、炮台和防线免伤');
    button('回复主角',Math.ceil(hero.hp)+' / '+hero.hpMax+' 生命',()=>{
      if(hero.hp>0) {hero.hp=hero.hpMax;hero.stamina=hero.staminaMax;}
    });
    const clock=current().clock;
    if(clock)button('直接到日落',clock.daylight()?'先回到营火附近':'天已经黑了',()=>{
      if(!clock.sleep())current().notify('要在白天，并且站在营火附近');
    });
    button('增加 100 金','持有 '+world.state.wallet.gold+' 金',()=>world.state.wallet.gold+=100);
    for(const grant of current().grants || []){
      const d=grant.items.filter(p=>world.items.has(p.item));
      // Things to wear are given once; what is used up, as often as asked.
      const own=p=>world.bag.count(p.item)>0 || Object.values(world.equip.slots).includes(p.item);
      if(d.length)button(grant.name,grant.once?(d.every(own)?'都有了 · 在背包里穿上':grant.about):d.map(p=>world.items.get(p.item).name+' '+world.bag.count(p.item)).join(' · '),()=>{
        const rejected=[];
        for(const p of d)if(!(grant.once && own(p)) && !world.bag.give(p.item,p.n,{quiet:true}))rejected.push(world.items.get(p.item).name);
        if(rejected.length)current().notify('背包已满，未加入 '+rejected.join('、'));
      });
    }
    const pets=current().pets;
    if(pets?.befriend)button('野生伙伴各来一只',pets.full() || '不用打晕，直接入队',()=>{
      if(!pets.befriend())current().notify('今天的野生伙伴都在营里了');
    });
    // The menu's own test buttons (hud.js). One of them shows its work in the world, so the sheet is put away first.
    const {tests}=current();
    if(tests){
      dlg.querySelector('footer').before(tests);
      tests.addEventListener('click',putAway,true);
    }
    const foot=dlg.querySelector('footer');
    if(state.active){
      const leave=document.createElement('button');leave.textContent='退出测试，读回正常存档';leave.onclick=exit;foot.append(leave);
    }
    const resume=document.createElement('button');resume.textContent='继续游戏';resume.onclick=()=>dlg.close();foot.append(resume);
  };
  const open=()=>{
    if(dlg.open || document.querySelector('dialog[open]'))return;
    if(document.pointerLockElement)document.exitPointerLock();
    draw();dlg.showModal();
  };
  dlg.addEventListener('keydown',e=>e.stopPropagation());
  tag.onclick=open;badge();
  return {open,get visible(){return dlg.open;}};
}
