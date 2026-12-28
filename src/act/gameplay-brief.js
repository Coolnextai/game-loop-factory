// The planner chooses what a player can do before it places the locations.
// Keep the legacy geography-only prompt byte-for-byte replayable.
import { PLAYS } from './plays.js';
import { kitsFor } from './kits/catalog.js';
import { graphInstructions, ELEMENTS } from './graph-brief.js';

import { abilities, reactions, threats } from './tactics-rules.js';
export const MOVES = Object.keys(abilities);
export const HABITS = Object.keys(reactions);
export const RAIDS = Object.keys(threats);

export function gameplayInstructions() {
  const rules = Object.values(PLAYS).filter(p=>p.world).map(p =>
    p.id + ' ' + p.loop.run + '。' + p.grow.web.join('，')).join('\n');
  return `只回一行 JSON。先按原话选择玩法，再写 tactics 策划玩家的行动与下一步，最后写 graph 兑现地点和路线。不要抄固定关卡。愿望优先，允许简单和轻松。
${rules}
tactics 对象先填 funds 开局金币，再按玩法写下面的字段。让第一段所得能改变下一场的打法，设计先去哪里、学招还是留钱布防。补给投放在值得绕行的地方，愿望没要时可以没有。
含 pets 时写 bond 数组 [入队奖励金,培养费用,学招费用,"收齐"或"成长"]，收齐只需集齐，成长还要培养、学招或战斗升级。建议奖励 4 到 10，花费 16 到 32。
hunts 只写远离出发处的遭遇，严禁在出生地放伙伴。按原话的种数和地点逐个写，不添不漏。每项 [地名,伙伴名,属性,野外行为,生命,入队首招,付费新招,克制属性]。属性选 ${ELEMENTS.join('/')}。克制必须选下一处的伙伴或夜袭敌人的实际属性。各地设计不同挑战，前面伙伴的招式帮打后面，先易后难。行为选 ${HABITS.join('/')}，熟睡仅限明确要直接抓。生命首只约 12，后续 20 到 45。招式选 ${MOVES.join('/')}，牵制减速，贯穿破甲，爆裂打群，连射打单体，付费招和首招不同。
含 td 时写 fort 数组 [建塔费用,每夜生命涨幅百分数,守住奖励金]，建议开局够一塔。army 数组两项各写 [敌名,属性,战法]，战法选 ${RAIDS.join('/')}。sorties 每波一项 [第几个入口(1起，0为全部),出兵(1或2或0混编),数量(1到12)]。按愿望改变战法、兵力和来路，给玩家预留布防和下一夜成长的余地。
graph 必须把上述每个地名原样建出来。无需重复写伙伴和波数。\n` +
    graphInstructions().split('\n').filter(l=>!l.startsWith('pets 是')).join('\n')
      .replace('和 waves（波次，1 到 4 的整数）','') + `
写之前核对原话。
1. 检查玩法。只给明确的栖息地写 hunts，不能在 origin 放任何一只。没有守城则绝不选 td。
2. 检查地貌。群岛必须用 water，跨水和岛间连接一律 bridge。港口用 harbor，营地用 camp，林地 grove，草地 grass，晶矿 ore，雪地 snow。起点半径至少 10。
3. 检查路线。按途经顺序连接相邻地点，环路的最后一段额外写在 bridges 或 paths。别全都直连起点。不同支路可独立。守点的来敌分散在不同方向。
4. 核对物资与时序。需要带回物资时把金币箱放在外出探索的地区。黄昏手动开战选 watch。按描述逐项填写波数、入口数。`;
}

export const intentPrompt=`从玩家原话抽取创作选择。只回 JSON。逐个检查，收服伙伴和守卫据点完全可以同时选。捉、养、带伙伴属于收服。守城、守住夜袭、波次来袭或建塔属于守卫，明确不要守城就填否。昼夜不影响玩法选择。cover 是出生地，港口 harbor，灯塔 beacon，营地、营火 camp，林地 grove，雪地 snow，遗迹 ruins，矿区 ore，岩地 rock，草坡 grass。若要求从一个岛走到另一个岛，地貌选群岛。陆地或山谷上有河流和桥仍选陆地。只写 {"地貌":"群岛或陆地","收服":"是或否","守卫":"是或否","cover":"英文"}。`;
export function playsOfIntent(intent) {
  return [intent.收服==='是'&&'pets',intent.守卫==='是'&&'td'].filter(Boolean);
}
export function planPrompt(intent) {
  return gameplayInstructions()+'\n已选择玩法 '+JSON.stringify(playsOfIntent(intent))+'，起点环境 '+intent.cover+'，地表 '+intent.ground+'。所有已选玩法和地点都要保留。'+
    (intent.defence?'已选防守要求 '+JSON.stringify(intent.defence)+'。lanes 个独立入口各指向守点。waves 个波次，使用所有入口。精确使用给定的 funds。routes 为 false 时 paths 和 bridges 两个补充列表必须为空，过桥在 branches 里用 bridge 实现。':'');
}

// Resolve references only after both cards have names. A single-species
// collection need not have any such link. Never rewrite authored imports.
export function matchOptions(input) {
  const {hunts=[],army=[],sorties=[]}=input.tactics;
  return hunts.map(([home,name,element,habit,hp,basic,learn,beats])=>{
    const targets=[...hunts.filter(h=>h[1]!==name).map(h=>[h[1],h[2],h[0]]),
      ...army.filter((_,i)=>sorties.some(s=>!s[1]||s[1]===i+1))];
    return {name,home,basic,learn,beats,targets};
  }).filter(q=>q.targets.length&&!q.targets.some(([,e])=>e===q.beats));
}
export const linkPrompt='为伙伴安排下一次合适的对手。按给出的顺序，为每只伙伴选一个真实目标的属性。优先让先收服的伙伴帮忙打后面一只，或让不同伙伴分别克制来袭敌军。只回 {"beats":["属性",...]}，每项只能从本行 targets 的第二列选。';
export function matchPlan(input,options,choice) {
  if(!Array.isArray(choice?.beats)||choice.beats.length!==options.length) throw new Error('配合目标数量不符');
  const result=structuredClone(input);
  options.forEach(({name,targets},i)=>{
    if(!targets.some(([,e])=>e===choice.beats[i])) throw new Error(name+' 的配合目标不存在');
    result.tactics.hunts.find(h=>h[1]===name)[7]=choice.beats[i];
  });
  return result;
}

// Keep wave count separate from the number of approaches. Generating both
// from an unconstrained list frequently swaps the two.
export const guardPrompt='按原话单独规划守卫部分，回复 JSON。lanes 是进攻入口数量，waves 是敌人分几波，两者独立，整数 1 到 4。cycle 为黄昏、夜间守卫选 watch，否则 day。routes 指除树状道路和入侵通道外是否另需闭环捷径，明确要求环路、额外通道选 true，普通分支、单桥过河选 false。funds 为开局金币。普通建塔约 30 金，留给玩家在先造一塔、先培养或存钱之间选择。只写 {"lanes":整数,"waves":整数,"cycle":"watch或day","routes":布尔值,"funds":整数}。';
export function guardIntent(g) {
  if(!g||![g.lanes,g.waves].every(n=>Number.isInteger(n)&&n>=1&&n<=4)||typeof g.routes!=='boolean'||
    !['day','watch'].includes(g.cycle)||!Number.isInteger(g.funds)||g.funds<0||g.funds>9999) throw new Error('需要有效的入口数、波数、时序和开局金币');
  return g;
}

export const formationPrompt='你是关卡策划，入口和兵种已经落地。只回 JSON，names 为两个怪物按顺序分别起符合属性和战法的不同名字，每个两到五个字，不用属性本身当名字。lanes 数组每波一个整数，按位置编号从 1 开始，0 代表所有入口同时夹击。尊重原话指定的来路，没有指定时，前几波轮流进攻，每次选一个还没用过的入口编号，第一轮试探不要重复入口。最后一波用 0 全线夹击。只有一条路时每波填 1。特别检查开头两个入口不要相同。';
export function orderRaids(input,choice) {
  const out=structuredClone(input);
  const {names,lanes}=choice || {};
  if(!Array.isArray(names)||names.length!==2||new Set(names).size!==2||!names.every(n=>typeof n==='string'&&n.trim()))
    throw new Error('给两种敌军分别取名');
  if(!Array.isArray(lanes)||lanes.length!==out.tactics.sorties.length||
    !lanes.every(n=>Number.isInteger(n)&&n>=0&&n<=out.graph.entrances.length)) throw new Error('每波选择已存在的敌军入口');
  names.forEach((name,i)=>{out.tactics.army[i][0]=name;});
  lanes.forEach((lane,i)=>{out.tactics.sorties[i][0]=lane;});
  return out;
}

// Which kits a planned map is made with (kits/catalog.js). The list is what this plan can take, so a kit written down
// there is offered here with nothing to add.
export const kitsPrompt='地图和玩法已经定好，再挑这一版装上哪些成套内容。只回 JSON {"kits":[名字],"words":[[原叫法,新叫法]]}。kits 只能从「可选」里挑，按原话要经历的事来定。原话有白天外出、经营、守夜、多天成长时，相关的都装上。原话要简单、很快打完一局或只玩一样时，少装或写空数组。依赖的会自动带上。words 把「可改叫法」里和愿望不搭的名词换成贴合这个世界的叫法，每个二到五个字，合适的就不写。不要改变愿望里已有的名字。';
export function kitOffer(plan) {
  const list=kitsFor(plan);
  return list.length?{可选:list.map(k=>[k.name,k.about]),可改叫法:[...new Set(list.flatMap(k=>k.words||[]))]}:null;
}
export function chooseKits(input,offer,choice) {
  const {kits,words=[]}=choice||{}, names=new Set(offer.可选.map(k=>k[0])), old=new Set(offer.可改叫法);
  if(!Array.isArray(kits)||!kits.every(k=>names.has(k))) throw new Error('kits 只能从 '+[...names].join('、')+' 里选');
  if(!Array.isArray(words)||!words.every(w=>Array.isArray(w)&&w.length===2&&old.has(w[0])&&typeof w[1]==='string')) throw new Error('words 只能换 '+[...old].join('、'));
  const said=words.map(([a,b])=>[a,b.trim()]).filter(([a,b])=>b&&b!==a);
  if(new Set(said.map(w=>w[1])).size!==said.length) throw new Error('words 里的新叫法不能重复');
  return {...input,...(kits.length?{kits:[...new Set(kits)]}:{}),...(kits.length&&said.length?{words:said}:{})};
}

// Names are local references. A generated leaf can be distinguished by
// its authored direction only if no relationship refers to the old label.
// Never run this on a saved work, import or edit.
export function nameLeaves(plan,notes=[]) {
  const out=structuredClone(plan);
  const {origin,branches,entrances=[],paths=[],bridges=[],supplies=[]}=out.graph;
  const leaves=[...branches,...entrances];
  const used=new Set([origin[0],...leaves.map(a=>a[0])]);
  const referenced=new Set([origin[0],...leaves.map(a=>a[2]),...paths.flat(),...bridges.flat(),
    ...supplies.map(a=>a[0]),...(out.tactics.hunts||[]).map(a=>a[0])]);
  for(const name of used) {
    if(referenced.has(name)) continue;
    const rows=leaves.filter(a=>a[0]===name);
    if(rows.length<2) continue;
    const labels=rows.map(a=>name+'·'+a.at(-4));
    if(new Set(labels).size!==rows.length||labels.some(s=>used.has(s)||s.length>19)) continue;
    rows.forEach((row,i)=>{row[0]=labels[i];used.add(labels[i]);});
    notes.push('按原方位区分同名地点 · '+labels.join('、'));
  }
  return out;
}
