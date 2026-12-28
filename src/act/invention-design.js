import { inventionPrompt, ideaSchema, rulesPrompt, rulesSchema } from './invention-prompts.js';
import { checkWorld, compileInvention, inspectInvention, LOOKS, TRIGGERS } from './invention.js';
import { FIRST_LEVEL } from './first-example.js';

const vocabulary = `
title 游戏标题，goal 给玩家一句具体指引，写清关键动作、数量和胜利目标。
state 资源初值表，格式 {"自取资源名":整数,"另一资源名":整数}。用一到五个中文短词。数值可为负数。
places 地点数组。每个 {"name":"地点名","x":整数,"z":整数,"look":"外观"}。玩家从(0,0)面向正z出发，移动速度约每秒5米。坐标建议x在-12到12，z在0到18，地点间隔至少5米。look可用 `+LOOKS.join('、')+`。静止地点不要加其他字段。只有移动的物体额外写 "to":[8,9],"seconds":4 表示往返于起点和一个终点，数字自行决定。可选 when 数组控制出现。
rules 规则数组。每个 {"name":"独有短动作名","at":"地点名","on":"互动","when":[],"effects":["资源名+1","另一资源名-2"],"once":false}。on 只能是 `+TRIGGERS.join('、')+`。地点两米内触发。除进入和离开，at 也可填 全场。互动由玩家按键选择。其余随走位、真实动作或时间自动发生。同一事件按书写顺序结算。once为true则整局只能生效一次。每次写明effects，用 名+整数、名-整数 或 名=整数，不会自动判断余额，必要时写前提。
endings 结局数组。每个 {"result":"胜","when":["资源名>=3"],"text":"具体结局"}。result只用胜或败，每次动作后按顺序取首个成立的结局。
when 是同时成立的条件，用 "名>=整数"、"名<=整数"、"名=整数" 等字符串。无条件用 []。资源名必须来自state。
可选 things 是独立物件的初始持有表 {"物名":"地点名或玩家"}。只在需要转移时使用。条件 "物名@所在处" 检查，效果 "物名@去处" 转移，可用玩家或地点名。物件与数值不可重名。`;

export const reviseInvention = `你在局部修改一款玩家创作的游戏。只回 JSON {"changes":[...],"cannot":[]}。只修改指定范围，不删除其他选择。使用 {"op":"invention","of":"state","id":"资源名","v":新初值}。修改 things 同理。修改已有规则、地点、结局使用 {"op":"invention","of":"rules","id":"精确动作名","v":{"effects":["名+1"]}}，v内只写要改的字段。同名规则在id旁补充at、on标明原地点和触发方式。of用rules、places、endings，地点按名字，结局按原文text定位。追加时省略id，v写完整一项。修改玩家指引用 {"op":"invention","of":"goal","v":"新指引"}。做不到写入cannot。
以下为实际运行语法。`+vocabulary;

export function changeInvention(camp,c) {
  const data = camp.invention;
  if (!data || Object.keys(c).some(k=>!['op','of','id','v'].includes(k) && !(c.of==='rules' && ['at','on'].includes(k)))) throw Error('无法修改该作品的规则，请核对操作');
  const {of,id,v} = c;
  if (of==='goal') {
    data.goal=camp.about=v;
  } else if (['state','things'].includes(of)) {
    if (typeof id!=='string' || Object.hasOwn(Object.prototype,id)) throw Error('缺少有效的名字');
    (data[of] ??= {})[id]=v;
  } else if (['places','rules','endings'].includes(of) && v && typeof v==='object' && !Array.isArray(v)) {
    const items=data[of], key=of==='endings'?'text':'name';
    if (id===undefined) items.push(v);
    else {
      const match=items.filter(r=>r[key]===id && (c.at===undefined || r.at===c.at) && (c.on===undefined || r.on===c.on));
      if (match.length!==1) throw Error('请指定唯一的原名或结局文本 '+id);
      items[items.indexOf(match[0])]={...match[0],...v};
    }
  } else throw Error('不认识这项玩法改动');
  return (id || (of==='goal'?'目标':v.name || v.text))+' · '+JSON.stringify(v);
}

export function buildInvention(data) {
  const book=compileInvention(data);
  // Land is sized to the authored locations. Surface details never choose
  // what a location does. Interactive objects live entirely in the rule data.
  const radius=Math.ceil(Math.max(10,...book.sites.flatMap(p=>[p.x,p.z,...(p.to||[])].map(Math.abs)))+8);
  const land={kind:'terrain',id:'ground',at:[0,0,0],size:[radius*2+16,radius*2+16],cell:1,
    base:-3,seed:19,noise:{amp:0.25,scale:5},features:[
      {type:'island',at:[0,0],size:[radius*2,radius*2],h:1.6,edge:5},
      ...book.sites.filter(p=>!p.to && !p.when.length).map(p=>({type:'flat',at:[p.x,p.z],r:2.5,h:1.6,edge:1,paint:'path'})),
    ]};
  return {camp:{name:FIRST_LEVEL,title:data.title,about:data.goal,camp:true,keep:true,chat:'model',
    spawn:[0,0,0],spawnGround:true,spawnYaw:0,killY:-10,start:{gold:0},plays:[],
    parts:{worldStyle:'valley',feedback:'on'},
    theme:{sky:'#8dd3f0',tint:'#fff2dc',colors:{grass:'#91c67a',sand:'#dfc282',path:'#ecd191',rock:'#798988'}},
    pieces:[land,...Array.from({length:36},(_,i)=>{
      const angle=i*Math.PI/18, x=Math.cos(angle),z=Math.sin(angle);
      const k=(radius-4-i%3)/Math.max(Math.abs(x),Math.abs(z));
      return {kind:'tree',ground:true,at:[x*k,0,z*k],h:4+i%5};
    })],invention:structuredClone(data)},dungeons:{}};
}

// Wait for the whole edit. A move may arrive together with references to
// the new place. Only replace terrain we can still reproduce exactly.
export function finishInventionEdit(before,after) {
  const data=after.invention;
  const book=compileInvention(data);
  const proof=inspectInvention(book);
  if (proof.exhausted && !proof.examples.胜) throw Error('改完以后所有动作都无法达成胜利条件');
  if (JSON.stringify(before.invention.places)===JSON.stringify(data.places)) return;
  const old=buildInvention(before.invention).camp.pieces;
  if (JSON.stringify(after.pieces.slice(0,old.length))!==JSON.stringify(old))
    throw Error('地面已有独立修改，移动地点会覆盖它，本次保留原作');
  after.pieces.splice(0,old.length,...buildInvention(data).camp.pieces);
}

// Do not infer a missing name, rule or initial value. The draft can only use
// the objects the model actually declared in the first pass.
function readIdea(out) {
  const {idea,state,things,...rest}=out;
  if (typeof idea!=='string' || !idea.trim() || idea.length>900) throw Error('idea 请写出玩法构想');
  function table(rows,key) {
    if (!Array.isArray(rows) || rows.some(r=>!r || typeof r.name!=='string' || Object.keys(r).some(k=>k!=='name' && k!==key)))
      throw Error('请提供数组，每项只填 name 与 '+key);
    const result=Object.fromEntries(rows.map(r=>[r.name,r[key]]));
    if (Object.keys(result).length!==rows.length) throw Error('名称不能重复');
    return result;
  }
  if (Object.keys(rest).some(k=>!['title','places','cannot'].includes(k))) throw Error('第一步只写 title、idea、state、places、things、cannot');
  const world={...rest,state:table(state,'value'),...(things!==undefined?{things:table(things,'holder')}:{})};
  checkWorld(world);
  return {idea,world};
}

export async function invent(text, {answer, rounds=2, onStep=()=>{}, check}) {
  const start=Date.now(), rejected=[];
  let calls=0, sketch, fix='', cannot=[];
  const report=()=>({calls,rejected,ms:Date.now()-start});
  for(let i=0;i<2+rounds;i++) {
    const phase=sketch?'rules':'idea';
    const stage=sketch?'行动和结局':'世界和初值';
    onStep((fix?'正在修正':'正在设计')+stage+'…');
    const system=sketch?rulesPrompt(sketch.world):inventionPrompt;
    const content=sketch?'原愿望：'+text+'\n你的设计：'+JSON.stringify(sketch):text;
    const messages=[{role:'system',content:system},{role:'user',content:content+fix}];
    let out;
    try {
      calls++;
      out=await answer(messages,{step:phase,schema:sketch?rulesSchema(sketch.world):ideaSchema});
    } catch(e) {
      if (!(e instanceof SyntaxError)) return {why:e.message,cannot,...report()};
    }
    try {
      if (!out || typeof out!=='object') throw Error('请返回完整 JSON');
      const gaps=Array.isArray(out.cannot)?out.cannot.filter(s=>typeof s==='string').slice(0,12):[];
      if (gaps.length && Object.keys(out).length===1) return {why:'这次的愿望还做不出来',cannot:[...cannot,...gaps],...report()};
      if (!sketch) {
        sketch=readIdea(out);
        cannot=gaps; fix='';
        continue;
      }
      if (Object.keys(out).some(k=>!['rules','endings','goal','cannot'].includes(k))) throw Error('第二步只写 rules、endings、goal、cannot');
      const data={...sketch.world,...out,cannot:[...new Set([...cannot,...gaps])]};
      const game=buildInvention(data);
      const proof=inspectInvention(compileInvention(data));
      if (proof.exhausted && !proof.examples.胜) throw Error('即使允许任意走位和时机，所有能做的动作也无法满足胜利条件。请核对增减、前提和一次性限制。'+
        (proof.unreachable.length?'永远不能触发：'+proof.unreachable.join('、'):''));
      if (proof.exhausted && !proof.examples.败 && data.endings.some(e=>e.result==='败'))
        throw Error('写了失败结局，但无论怎样组合行动都无法触发。检查前提、数值下限和结算顺序。');
      const contradiction=out.endings.find(e=>e.result==='胜' ? /(?:你|玩家|最终).{0,3}(?:败北|失败了|输了)[。！.!]?$/.test(e.text) : /(?:你|玩家|最终).{0,3}(?:获胜|胜利了|赢了)[。！.!]?$/.test(e.text));
      if (contradiction) throw Error('结局文字与判定「'+contradiction.result+'」可能矛盾，请只描述世界的变化。'+contradiction.text);
      onStep('正在检查场景和操作…');
      const errors=check(game);
      if (errors.length) throw Error(errors.slice(0,2).join('，'));
      return {game,cannot:data.cannot,said:[out.goal],partial:[],checks:'basic',...report()};
    } catch(e) {
      const reason=e.message.slice(0,420);
      rejected.push({stage,reason});
      fix='\n刚才的'+stage+'没通过。'+reason+' 请重新设计这一步，检查其他项，不再照抄错误。只回修正后的完整 JSON。'+
        (out && i<rounds?'\n待修正：'+JSON.stringify(out).slice(0,10000):'');
    }
  }
  return {why:'没有生成完整规则。'+(rejected.at(-1)?.reason || ''),cannot,...report()};
}
