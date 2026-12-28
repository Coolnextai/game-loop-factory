// Bind the existing world bus to the same conditions and effects used by
// mechanisms and inventory. A response never calls another response recursively.
import { apply, checkCond, checkEffects, envOf, test } from './rules.js';
import { objectSignals } from './objects.js';
import { CARDS } from './mods/cards.js';

export const signals = {
  ...objectSignals,
  'foe-down':'击倒 id kind by', 'hero-down':'主角倒下', 'hero-respawn':'复活', 'ally-down':'队友倒下 id',
  'room-clear':'清空房间 room', rage:'激怒 id', phase:'阶段 id', spotted:'被发现 id', bark:'吠叫 id',
  alarm:'警报 id', calm:'平静 id', takedown:'背袭 id', shieldBreak:'破盾 id', asleep:'睡着 id', woke:'惊醒 id',
  swept:'冲走 id', braced:'站稳 id', thunder:'落雷 hits', raid:'夜袭 state', feat:'成就 id',
  got:'拾取 item n，钥匙 item=key 并带 id', talked:'对话 person', read:'读牌 id', card:'选卡 id',
  'altar-ready':'祭坛就绪 id', unlock:'解锁 id', open:'开门 id', close:'关门 id', press:'压下 id',
  release:'松开 id', switch:'打中开关 id', break:'击碎 id', checkpoint:'存档点 id', goal:'到终点 id',
  goalLocked:'终点条件未满足 id', used:'使用 item', dropped:'丢弃 item', equipped:'穿上 item slot',
  unequipped:'脱下 item slot', earned:'拾金 id n', chest:'开箱 id', board:'看板 id', travel:'传送 id to',
  gateLocked:'传送锁 id', locked:'上锁 id', picklock:'开锁 id', restart:'新一轮 id', shop:'商店 person',
  bought:'买 item from', sold:'卖 item to', quests:'悬赏 person', quest:'任务 id state', 'quest-step':'任务推进',
  caught:'捕获', held:'守住', hunted:'狩猎', invested:'投资', spent:'花费', wager:'下注', 'action-result':'行动结果',
  lift:'搬起货物 id',place:'成功放下货物 id',pour:'倾倒 id fill',jump:'起跳 id tag 为离开的表面',land:'落地 id tag 为实际踩到的表面',footing:'脚下支撑物改变 id tag',motion:'切换动作 mode',
  elapsed:'经过时间，另写 seconds 秒数，每局一次',
};

export function createResponses({level,world,combat,mechs,hero,react,objects}) {
  const rules=level.responses || [], events=[], queue=[], used=new Set();
  const cards=new Map([...CARDS,...level.cards].map(c=>[c.id,c]));
  const foes=new Set(level.foes.map(f=>f.id)), doors=new Set(level.mechs.filter(m=>m.kind==='door').map(m=>m.id));
  const ctx={objects:objects?.byId,foes,doors,cards,items:world.items,quests:new Set(level.quests.map(q=>q.id))};
  const ids=new Set([...level.mechs,...level.foes,...level.spots].map(p=>p.id));
  const surfaces=new Set([...level.solids,...level.movers,...(level.objects||[]),...level.mechs,...(level.field?.cargo||[])].map(p=>p.id));
  if (!Array.isArray(rules) || rules.length>128) throw Error('responses 是不超过 128 条的数组');
  rules.forEach((r,i)=>{
    const key='responses['+i+']';
    if (!r || typeof r.on!=='string' || !r.on || (!r.source && !Object.hasOwn(signals,r.on))) throw Error(key+' 未知世界事件 '+r?.on+'，查 events');
    if (!r.source && ['lift','place','pour'].includes(r.on) && !level.field?.cargo?.some(c=>(!r.match?.id||c.id===r.match.id)&&(r.on!=='pour'||c.fill))) throw Error(key+' 缺少对应搬运物 camp.field.cargo');
    if (!r.source && r.on==='elapsed' && !(Number.isFinite(r.seconds) && r.seconds>0)) throw Error(key+' 需要正数 seconds');
    if (r.result!=null && !['won','lost'].includes(r.result)) throw Error(key+' result 只能是 won 或 lost');
    if (!r.result && !r.effects?.length) throw Error(key+' 缺少 effects 或 result');
    if (r.match && (typeof r.match!=='object' || Array.isArray(r.match))) throw Error(key+' match 必须是对象');
    if (r.match?.id && ['switch','break','press','release','goal','chest','read','open','checkpoint','foe-down','got'].includes(r.on) &&
        !ids.has(r.match.id)) throw Error(key+' 找不到对象 '+r.match.id);
    if (!r.source && r.match?.id && ['jump','land','footing'].includes(r.on) && !surfaces.has(r.match.id)) throw Error(key+' 找不到支撑物 '+r.match.id);
    if (r.match?.item && r.match.item!=='key' && !world.items.has(r.match.item)) throw Error(key+' 找不到物品 '+r.match.item);
    if(!r.source && Object.hasOwn(objectSignals,r.on)){
      if(!objects)throw Error(key+' 需要 kind 为 object 的物体');
      objects.checkRule(r,key);
    }
    ctx.checkChange=objects && (e=>objects.checkChange(e,r));
    const bad=[...(r.when?checkCond(r.when,ctx,key):[]),...checkEffects(r.effects??[],ctx,key)];
    if (bad.length) throw Error(bad.join('，'));
  });
  const env={...envOf({world,combat}),objects:objects?.byId,blast:o=>react.bomb(o),
    emit(type,fields){
      world.emit(type,fields);
      if(type==='say')events.push({type:'response',text:fields.text});
    },
    open:id=>{mechs.byId.get(id).forced=true;},
    addMod:id=>world.modifiers.add({...cards.get(id),from:'card'})};
  const guide=level.creation;
  const deadline=Math.min(...rules.filter(r=>r.on==='elapsed' && !r.source && !r.when && !r.match && r.result).map(r=>r.seconds));
  let outcome=null, menu=false, closed=false, time=0;
  const watched=new Map();
  const listened=new Set(rules.filter(r=>!r.source).map(r=>r.on));
  let mode=hero.mode, support=null;
  const tracksGround=['jump','land','footing'].some(k=>listened.has(k));
  if (guide && !level.plays?.length) listened.add('goal');
  world.on('*',e=>{if(!outcome && listened.has(e.type)) queue.push(e);});
  function step(dt) {
    events.length=0;
    if (outcome) return;
    time+=dt;
    if (tracksGround) {
      // Read the character controller's support, including moving bodies.
      // Proximity or horizontal overlap alone does not mean contact.
      const at=hero.grounded && hero.ground ? {id:hero.ground.id,tag:hero.ground.tag}:null;
      if (listened.has('jump') && hero.jumping && hero.jumpT<=dt+1e-6) world.emit('jump',support||{});
      if (listened.has('land') && mode==='air' && hero.grounded) world.emit('land',at||{});
      if (listened.has('footing') && at && (!support || at.id!==support.id || at.tag!==support.tag)) world.emit('footing',at);
      support=at;
    }
    if (hero.mode!==mode) {
      if (listened.has('motion')) world.emit('motion',{mode:hero.mode});
      mode=hero.mode;
    }
    for (const [source,system] of watched) for(const e of system.events) queue.push({...e,source});
    for (const r of rules) if (!r.source && r.on==='elapsed' && !used.has(r) && time>=r.seconds) queue.push({type:'elapsed',timer:r});
    for (const e of queue.splice(0)) {
      if(objects)env.change=effect=>objects.change(effect,e);
      for (const r of rules) {
        if (r.on!==e.type || (r.source||null)!==(e.source||null) || used.has(r) || (e.timer && e.timer!==r)) continue;
        if (!Object.entries(r.match||{}).every(([k,v])=>e[k]===v)) continue;
        if (r.when && !test(r.when,env)) continue;
        if (!apply(r.effects||[],env)) continue;
        if (r.once || e.timer) used.add(r);
        if (r.text) events.push({type:'response',text:r.text});
        if (r.result) { outcome=r; return; }
      }
      if (!e.source && e.type==='goal' && guide && !level.plays?.length) { outcome={result:'won',text:e.name}; return; }
    }
  }
  return {
    events,step,
    join(mods){
      for(const r of rules) if(r.source){
        const system=r.source==='combat'?combat:mods.find(m=>m.id===r.source && m.id!=='responses');
        if(!system)throw Error('当前场景没有事件来源 '+r.source);
        watched.set(r.source,system);
      }
    },
    get end(){return outcome?.result || null;},
    readout(){return {end:this.end,seconds:time};},
    chips(){
      if(outcome||!Number.isFinite(deadline)||deadline<=time)return [];
      return [{id:'deadline',text:'剩余 '+Math.ceil(deadline-time)+' 秒',tone:'time'}];
    },
    showGuide(){if (outcome) closed=false; else menu=true;},
    choice(){
      if(outcome && !closed)return {title:(this.end==='won'?'胜利':'失败')+' · '+level.title,
        about:outcome.text || guide?.how,options:[{name:'再来一局',text:'从开局重新开始'}],skip:'查看现场'};
      if(menu && guide)return {title:level.title,about:guide.how,guide:true,restart:true,
        options:[{name:'操作',text:'移动用方向摇杆或 WASD，跳跃用空格，互动用 F。打开菜单查看全部按键。'},
          ...(guide.gaps||[]).map(text=>({name:'未实现',text}))],skip:'返回游戏'};
      return null;
    },
    choose(i){if ((outcome && i===0) || (menu && i===-1)) return {restartCreation:true};},
    cancel(){menu=false; if(outcome) closed=true;},
    reset(){queue.length=events.length=0; used.clear(); outcome=null; time=0; mode=hero.mode; support=null; menu=closed=false;},
  };
}
