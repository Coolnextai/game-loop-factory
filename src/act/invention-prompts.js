// A provider may constrain spelling and JSON types. Never give it a list of
// gameplay types. Even the vocabulary of the second call comes from the first.
import { LOOKS, TRIGGERS } from './invention.js';
const string={type:'string'}, integer={type:'integer'};
const oneOf=values=>({type:'string',enum:values});
const array=(items,maxItems,minItems=0)=>({type:'array',items,minItems,maxItems});
const object=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false});
const conditions=array(string,6);
const gaps=array(string,8);

export const ideaSchema=object({
  title:string, idea:string, state:array(object({name:string,value:integer}),8),
  places:array(object({name:string,x:integer,z:integer,look:oneOf(LOOKS),
    to:array(integer,2,2),seconds:integer,when:conditions},['name','x','z','look']),16),
  things:array(object({name:string,holder:string}),6), cannot:gaps,
},['title','idea','state','places']);

export const inventionPrompt=`请独立发明一款可以反复玩的小型游戏。先想玩家真正要做的决定，每次选择如何改变接下来的局面，具体如何赢，怎么会输。只用以下基础能力，不要求选择游戏类型。
玩家能移动，能在任意地点跳跃、翻滚、进出范围、按键互动。行动和每秒流逝可以改变数值、物件持有人和结局。
请设计一个极简原型。建议用一两个会变化的数值、两三种有不同后果的行动。数值初始值要与输赢目标不同。不要罗列所有操作。只创建实际需要的地点，不需要特殊物品时省略 things。没有内置敌人、物品栏或障碍，没写成规则的事不会发生。
先给出你的原创构想和世界，只回 JSON：
title 游戏名。
idea 直接列出具体操作，每种增减多少，达到多少赢，达到多少输。写清数字。只描述操作和后果，不写故事背景。
state 数值初始表，数组，每项 {"name":"自取短名","value":整数}。建议一到三个，名称只用汉字。
places 场上对象数组，每项 {"name":"自取地点名","x":整数,"z":整数,"look":"外观"}。玩家在(0,0)面向正z，速度约每秒5米。坐标控制在正负16内，建议相距5米以上，避开出生点。外观选 `+LOOKS.join('、')+`。只在要移动时另加 to:[目标x,目标z] 及 seconds:单程秒数，物体会在两点往返。
可选 things 独立物件数组，每项 {"name":"物名","holder":"一个地点名或玩家"}。
不能做到的愿望放入 cannot 字符串数组。完全做不到只回 {"cannot":["原因"]}。禁止脚本。`;

export function rulesSchema(world) {
  const locations=world.places.map(p=>p.name);
  // checkWorld has already restricted identifiers to letters, digits and _.
  const names=Object.keys(world.state), items=Object.keys(world.things || {});
  function atom(write) {
    const choices=[];
    if (names.length) choices.push('('+names.join('|')+')'+(write?'([+-][1-9][0-9]{0,3}|=-?[0-9]{1,4})':'(>=|<=|=|!=|>|<)-?[0-9]{1,4}'));
    if (items.length) choices.push('('+items.join('|')+')@('+[...locations,'玩家'].join('|')+')');
    return {type:'string',pattern:'^('+choices.join('|')+')$'};
  }
  const ruleAt=(places,triggers)=>object({name:string,at:oneOf(places),on:oneOf(triggers),
    when:array(atom(false),6),effects:array(atom(true),8,1),once:{type:'boolean'}});
  const anywhere=ruleAt(['全场'],TRIGGERS.filter(t=>t!=='进入' && t!=='离开'));
  const rule=locations.length?{anyOf:[ruleAt(locations,TRIGGERS),anywhere]}:anywhere;
  return object({rules:array(rule,36,1),endings:array(object({result:oneOf(['胜','败']),when:array(atom(false),6,1),text:string}),12,1),
    goal:string,cannot:gaps},['rules','endings','goal']);
}

export function rulesPrompt(world) {
  const names=Object.keys(world.state);
  const tokens=Object.keys(world.things || {});
  return `把你自己的设计写成可执行的游戏规则。保留愿望。只回 JSON 对象，包含下面三个字段。尽量精简，建议先用二到四个动作做出能赢也能输的玩法。
rules 动作数组，每项写以下六项。
name 你取的独有动作名，不能重复，表示动作目的。
at 发生位置，只能从 `+[...world.places.map(p=>p.name),'全场'].join('、')+` 选择。
on 触发方式，只能从 `+TRIGGERS.join('、')+` 选择。进入和离开不能放在全场。玩家距物体两米内有效。需要按互动键的才写互动。跳跃或翻滚写在on。没有移动事件，普通走路不需要写规则。
when 前提数组，无前提填 []。
effects 改变量数组，至少一项。`+(names.length?`数值名只能用 `+names.join('、')+`。每一项写 "名+1" 或 "名-1" 或 "名=整数"。可自定数量。没有自动扣费，不会自动阻止负数。`:'')+
    (tokens.length?`物件 `+tokens.join('、')+` 用 "物名@地点名" 或 "物名@玩家"，在when里判断当前持有人，在effects里转移。`:'')+`
once 是否整局仅限一次，true 或 false。
endings 结局数组。每项 {"result":"胜或败","when":["数值名>=目标值"],"text":"结局描述"}。result 只填胜或败。每次行动后按顺序检查。每个结局必须有办法触发。
goal 严格限在六十字内，直接写怎么操作、目标多少，和规则一致。
所有 when 同时成立才生效。数值条件只用 "数值名>=整数" 或 "数值名<=整数" 或 "数值名=整数" 等字符串。初始值 `+JSON.stringify(world.state)+`。注意开局不能已满足任何结局。不能实现的部分另列 cannot 字符串数组。不写脚本。`;
}
