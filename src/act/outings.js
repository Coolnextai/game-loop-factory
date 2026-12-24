// An outing is optional, has a physical entrance and one reward. Its
// checkpoints belong to this morning, just like a restocking chest.
// Older courses only named their visual. New clues may specify how the
// player completes them independently of the marker used to show them.
const legacyTrigger = { bloom:'jump', ore:'shoot', tracks:'reach' };
export function outingsToday(level) {
  return (level.waves?.watch?.outings || []).map(({days,...area}) => {
    const day=days[(level.cycle || 0) % days.length];
    const item=level.items?.find(d=>d.id===area.item);
    const hire=level.line?.builds?.find(b=>b.contract===area.item);
    const use=hire ? '再付 '+hire.cost+' 金招'+hire.name : area.use;
    const reward=use && item ? item.name+(area.count>1?' ×'+area.count:'')+' · '+use : area.reward;
    const trigger=day.trigger || area.trigger || legacyTrigger[area.kind];
    return { ...area, ...day, trigger, reward, total:day.steps.length };
  });
}

// Enclose the actual approaches, caches and return point of this day's
// routes. Do not bake any one map's origin, number of sites or extent in.
export function outingBounds(areas,home) {
  const points=[home,...areas.flatMap(a=>[...a.steps,a.hide,a.guard])].filter(Boolean);
  const x=points.map(p=>p[0]),z=points.map(p=>p[1]);
  const x0=Math.min(...x),x1=Math.max(...x),z0=Math.min(...z),z1=Math.max(...z);
  return [(x0+x1)/2,(z0+z1)/2,Math.max(x1-x0,z1-z0,20)*1.5+4];
}

export function createOutings({ level, hero, combat, world, events, waiting, home }) {
  const at = ([x,z]) => [x,level.groundAt(x,z),z];
  const distance = p => Math.hypot(p[0]-hero.feet[0],p[2]-hero.feet[2]);
  const saved = world.kept().outings ||= {};
  const announce = text => events.push({ type:'discovery', text });
  const areas = outingsToday(level).map(a => {
    const record = saved[a.id];
    const state = record?.cycle === level.cycle ? record :
      (saved[a.id] = { cycle:level.cycle, step:0, taken:false });
    const steps = a.steps.map(at), hide = at(a.hide);
    const sentry = combat.foes.find(f=>f.id===a.enemy);
    if (sentry?.dormant) sentry.home = at(a.guard);
    const stash = { id:a.id, at:hide, name:a.secret, kind:'stash', area:a, state };
    const ready = () => state.step === steps.length && (!sentry || state.defeated);
    const focus = () => ready() ? hide : steps[state.step] || sentry.ch.feet;
    const action = () => {
      if (ready()) return '取'+a.secret+'的'+world.bag.def(a.item).name;
      if (sentry && state.step===steps.length) return '锁定'+sentry.name+' · 横移躲避';
      if (a.trigger==='shoot') {
        const target=a.target || '目标';
        if (!combat.hero.wpn.aim) return '武器 → 远程 · 射'+target;
        return combat.hero.act?.kind==='aim' ? '拉弓射'+target : '瞄准'+target;
      }
      return a.action;
    };
    const completeStep = () => {
      state.step++;
      if (ready()) announce('发现'+a.secret+' · 靠近领取'+a.reward);
      else if (state.step===steps.length) announce(sentry.name+'出现了 · 横移或翻滚躲避');
      else announce((a.more || a.action)+' · '+state.step+'/'+steps.length);
    };
    const cores = a.trigger==='shoot' ? steps.map((p,i) => {
      const core = { id:a.id+i, at:[p[0],p[1]+.5,p[2]], radius:.71, height:1.48, active:false,
        aim:true, hit:ar=>{
          if (!core.active || !waiting() || ar.from !== combat.hero || !ar.aimed) return;
          core.active=false;
          completeStep();
        } };
      combat.projectileTargets.add(core);
      return core;
    }) : [];
    const sign = (id,model,p,yaw=0) => ({ id:a.id+'-'+id, type:'fieldSign', model, at:p, yaw });
    const to = (p,q) => Math.atan2(q[0]-p[0],q[2]-p[2]);
    const markers = steps.map((p,i) => ({
      ...sign(i,a.kind,p,to(p,steps[i+1]||hide)), aim:a.trigger==='shoot',
    }));
    const den = sign('den',a.kind+'-den',hide,to(hide,steps.at(-1)));
    const prize = sign('prize',a.kind+'-prize',hide);
    return { a,state,steps,hide,markers,prize,den,sentry,stash,cores,ready,focus,action,completeStep };
  });
  let landed = hero.grounded, launch = null, high = -Infinity, receipt = null, active = false;
  const open = r => active && !r.state.taken;
  const visible = r => open(r) && r.ready();
  function step() {
    active = waiting();
    if (landed && !hero.grounded && hero.vel[1]>0) launch = [...hero.feet];
    if (!hero.grounded) high = Math.max(high,hero.feet[1]);
    const jump = !landed && hero.grounded && high - hero.feet[1] > .34;
    landed = hero.grounded;
    if (landed) high = -Infinity;
    for (const r of areas) {
      const { state,steps,cores,sentry,a } = r;
      for (let i=0;i<cores.length;i++) cores[i].active = open(r) && i===state.step;
      if (!open(r) || r.ready()) continue;
      if (state.step<steps.length) {
        const p = steps[state.step];
        if (Math.abs(hero.feet[1]-p[1])>1.1) continue;
        const fromFlower = launch && Math.hypot(p[0]-launch[0],p[2]-launch[2])<1.75;
        if (a.trigger==='jump' && jump && (fromFlower || distance(p)<1.75)) r.completeStep();
        if (a.trigger==='reach' && distance(p)<2.65) r.completeStep();
      }
      if (sentry && state.step===steps.length) {
        if (sentry.dormant && distance(r.hide)<15) combat.wake(a.id);
        if (!sentry.dormant && sentry.hp<=0) {
          state.defeated=true;
          announce('发现'+a.secret+' · 靠近领取'+world.bag.def(a.item).name);
        }
      }
    }
    if (landed) launch=null;
  }
  return {
    step,
    nearby:() => active ? areas.filter(visible).map(r=>r.stash) : [],
    status:() => areas.map(r=>({ id:r.a.id, taken:r.state.taken, ready:!!r.ready(),
      at:r.focus(), text:r.action(), progress:r.state.step, total:r.steps.length })),
    guide() {
      const r=areas.find(r=>open(r) && distance(r.focus())<9);
      return r && {text:r.action(),at:r.focus()};
    },
    take(n) {
      if (n.state.taken || !waiting()) return;
      const {item,count,reward} = n.area;
      if(!world.bag.give(item,count,{ id:n.id })) {
        announce('背包已满 · 整理后再取，收获留在原处');
        return;
      }
      n.state.taken=true;
      receipt={ title:n.name+' · 已收入背包',about:reward+'。守夜后再来。',
        options:[{ name:'带收获回营', text:'跟随伙伴同行 · 回营后手动开战' }], skip:'留在这里' };
      events.push({type:'chest',id:n.id,text:reward});
    },
    choice:()=>receipt,
    cancel(){ receipt=null; },
    choose(i) {
      if (!receipt) return false;
      receipt=null;
      if (i===0 && waiting()) home();
      return true;
    },
    shapes() {
      const out=[];
      for (const r of areas) {
        if (distance(r.hide)>30) continue;
        out.push(r.den);
        if (!open(r)) continue;
        if (r.ready()) out.push(r.prize);
        else if (r.state.step<r.steps.length) out.push(r.markers[r.state.step]);
      }
      return out;
    },
  };
}
