import { capabilityBook, findPages, dataFields, pieceKinds } from './capabilities.js';
import { FIRST_LEVEL } from './first-example.js';
import { safeTree } from './data-tree.js';
import { levelId } from './campaign.js';
import { buildDungeon, withDungeons } from './dungeon.js';
import { buildGraph } from './graph-build.js';
import { apply } from './remake.js';

// The creative brief is deliberately independent of the implementation,
// the examples, the game registries and even the retrieval results.
export const creativeBrief=`你要从零发明一款原创 3D 小游戏。优先遵循创作者的愿望。玩法交给你时，先想一个你自己觉得新奇的互动。玩家操纵角色，亲手对场景中的某个物体做了什么？这个物体的变化怎样又改变了玩家下一步能做的事？围绕这个互动自由设计一次短小、有输赢的挑战。去掉分数和文字后也要看得出自己做到了什么。构思一定要具体到动作的对象和真实后果。题材、操作、世界与规则完全由你决定。不要介绍故事或罗列系统。
只回中文 JSON。play 写两句，分别描述玩家怎样改变物体、这个变化怎样影响接下来的操作。needs 是下一步你要查询的关键词数组，每个词写通用的物体名、动作名或事件名。至少一个词是玩家操作的动词。只写三至五个短词，别写主题或故事。ending 要写一个清楚的获胜条件，可以再写如何失败，最后写 title 游戏名。不要写代码或地图。`;
const strings=(a,n=12)=>Array.isArray(a)?a.filter(x=>typeof x==='string'&&x.trim()).slice(0,n):[];
const prose=v=>typeof v==='string' && v.trim();
const vec=(x,n=3)=>Array.isArray(x)&&x.length===n&&x.every(Number.isFinite);
const record=x=>!!x && typeof x==='object' && !Array.isArray(x);
const unique=a=>[...new Set(a)];

function nativeLevel(input,id,design,guide) {
  const rooms=input?.rooms;
  if (rooms || input?.include) {
    for(const d of [rooms && input,...(input.include||[]).map(i=>i.dungeon)].filter(Boolean))
      if(!Array.isArray(d.rooms)||d.rooms.length>128||d.rooms.some(r=>!vec(r.at,2)||r.at.some(n=>Math.abs(n)>128)||r.size&&(!vec(r.size,2)||r.size.some(n=>n<1||n>32))))throw Error('房间需要网格坐标和有效大小');
    if(rooms){
      const {rooms,links,goal,start,id:mapId,pieces=[],...other}=input;
      const built=buildDungeon(input).level;
      input={...built,...other,pieces:[...built.pieces,...pieces]};
    }
    input=withDungeons(input);
    if(Array.isArray(input.include)&&!input.include.length){const {include,...plain}=input;input=plain;}
  }
  if (!record(input) || !Array.isArray(input.pieces) || input.pieces.length>6000) throw Error(id+' 需要 pieces 数组，最多6000个对象');
  const unknown=Object.keys(input).filter(k=>!dataFields.has(k));
  if (unknown.length) throw Error('关卡没有字段 '+unknown.join(' ')+'。查 scene 获取字段。');
  const s=structuredClone(input);
  s.name=id;
  s.title ||= design.title;
  s.spawn ??= [0,0,0];
  if (!prose(s.title) || s.title.length>36 || !vec(s.spawn)) throw Error('标题限36字，spawn 写三个坐标 [x,y,z]');
  const ids=new Set();
  let extent=Math.max(Math.abs(s.spawn[0]),Math.abs(s.spawn[2]));
  for (const p of s.pieces) {
    if (!pieceKinds.has(p?.kind)) throw Error('未知 kind '+p?.kind+'。查物件页，勿自造类型。');
    if (p.id!=null && (!prose(p.id)|| ids.has(p.id) || Object.hasOwn(Object.prototype,p.id))) throw Error('物件编号缺失、重复或无效 '+p.id);
    if (p.id) ids.add(p.id);
    if (['pier','wall'].includes(p.kind)) {
      if (!vec(p.from,2)||!vec(p.to,2)) throw Error(p.kind+' 需要 from 和 to 两个 [x,z] 端点');
      extent=Math.max(extent,...[...p.from,...p.to].map(Math.abs));
      continue;
    }
    if (!vec(p.at)) throw Error(p.kind+' 的 at 需要三个坐标 [x,y,z]');
    extent=Math.max(extent,Math.abs(p.at[0]),Math.abs(p.at[2]));
    if (['box','ramp','water','mover','terrain'].includes(p.kind) &&
        (!vec(p.size,p.kind==='terrain'?2:3) || p.size.some(n=>n<=0))) throw Error(p.kind+' 的 size 尺寸错误，查 '+p.kind);
    if (p.kind==='goal' && !p.when && Math.hypot(...p.at.map((v,i)=>v-s.spawn[i]))<1.3 && !s.spawnGround)throw Error('出生时已经碰到无条件终点，检查起点和结局');
    if (p.kind==='stairs' && (!Number.isInteger(p.steps)||p.steps<1||p.steps>512)) throw Error('楼梯 steps 限 1 到 512');
    if (p.kind==='terrain' && p.size.some(n=>!(n/(p.cell??2)>=1 && n/(p.cell??2)<=512))) throw Error('地形单边格数限1至512');
    if (p.kind==='mover' && (!p.path?.length || !p.path.every(v=>vec(v)) || (p.period??6)<=0)) throw Error('移动平台 path 写三维相对偏移数组，period 为正秒数');
    if (['actions','events','responses','onTouch','trigger','script','onEnter'].some(k=>Object.hasOwn(p,k))) throw Error(p.kind+' 不读取自定义事件字段，请在 camp.responses 写事件和效果');
    if (p.kind==='pickup' && !p.item && !p.gold) throw Error('pickup 需要 item 或 gold');
    if (p.kind==='foe' && !p.type) throw Error('foe 需要 type，查 foe');
  }
  // A blank sheet can be explicitly removed (voids, vertical worlds). Never
  // add objectives, paths, landmarks, controls or actors to the proposal.
  const floor=!rooms && !s.pieces.some(p=>p.kind==='terrain') && guide.floor!==false;
  if(floor){
    for(const m of s.field?.cargo||[]) if(vec(m.at,2))extent=Math.max(extent,...m.at.map(Math.abs));
    const size=Math.max(32,Math.ceil(extent+6)*2);
    if(size>1024)throw Error('场景超过默认地面范围，请写地形或设置 floor:false');
    s.spawnGround ??= true;
    s.pieces.unshift({kind:'terrain',at:[0,0,0],size:[size,size],base:0,cell:2,features:[]});
  }
  if(!s.invention)s.creation={how:guide.how,gaps:guide.cannot||[],floor};
  s.about ||= guide.how;
  if (id===FIRST_LEVEL) Object.assign(s,{camp:true,chat:'model',keep:true});
  return s;
}

export function assemble(out,design) {
  if (!record(out)||!safeTree(out)||JSON.stringify(out).length>1000000) throw Error('只接收完整、有限大小的安全作品数据');
  if (!prose(out.how) || out.how.length>320) throw Error('顶层 how 请用简短中文说明实际操作和目标');
  if (out.cannot!=null && (!Array.isArray(out.cannot)||!out.cannot.every(prose))) throw Error('cannot 是未实现部分的文字数组');
  if (out.plan && out.camp) throw Error('plan 和 camp 只选一个');
  const extra=Object.keys(out).filter(k=>!['camp','plan','dungeons','floor','how','changes','cannot','endless'].includes(k));
  if (extra.length) throw Error('不认识的顶层字段 '+extra.join(' ')+'，关卡字段请写到 camp 内');
  const dungeons=out.dungeons??{};
  if (!record(dungeons)||Object.keys(dungeons).length>=64 ||Object.keys(dungeons).some(k=>!levelId(k)||k===FIRST_LEVEL)) throw Error('dungeons 需要不同于主关名的关卡编号');
  const camp=out.plan?buildGraph(out.plan).camp:nativeLevel(out.camp,FIRST_LEVEL,design,out);
  let game={camp,dungeons:Object.fromEntries(Object.entries(dungeons).map(([id,s])=>[id,nativeLevel(s,id,design,out)]))};
  if (out.changes!=null) {
    if(!Array.isArray(out.changes)) throw Error('changes 要用数组');
    const edited=apply(FIRST_LEVEL,game,out.changes);
    if(edited.why)throw Error(edited.why);
    game=edited.game;
  }
  const levels=[game.camp,...Object.values(game.dungeons)];
  if(!levels.some(s=>s.plays?.length||s.invention||s.responses?.some(r=>r.result)||s.pieces.some(p=>p.kind==='goal')) && out.endless!==true)
    throw Error('缺少实际结局。查 events 自定义胜负或 goal 终点。明确设计为持续游玩的可写顶层 endless:true。');
  if(!levels.some(s=>s.invention||s.field?.cargo?.length||s.pieces.some(p=>!['terrain','label','goal'].includes(p.kind))||s.pieces.some(p=>p.features?.length)||s.responses?.length||s.move))
    throw Error('场上没有可玩的内容，请实现你设计的操作');
  return game;
}

const delivery=`用你亲自查到的能力实现一款真实可玩的小游戏。区分玩家尝试的动作和场景里发生的结果。请用结果判断成功，检查能不能跳过你设计的关键动作。保留最初构思里最重要的操作，做出最小的一幕。只输出一个 JSON 对象，不写代码。
你已查过资料，现在请用下面的格式交付一关。缺少资料可单独返回 open 说明编号数组或 search 搜索词数组补查。要使用还没查过的物件或字段，可打开对应页或 scene（全部原生字段和物件）。
顶层 how 用一句中文告诉玩家实际做什么、怎样结束。cannot 为没能实现的原设计细节字符串数组。camp 是主关对象，camp.pieces 是场景物件数组，camp.spawn 是出生点。按资料直接写 camp 的其他字段。只写引擎能执行的东西。不要把设计说明或伪代码放进 camp。
物件的数量、位置、组合由你决定。给出能真正玩到的挑战。利用空间和相互作用，检查能否绕过核心操作。每件物件必须写 kind（英文编号）、独一的 id、at:[x,y,z] 三个数字，参数直接写在物件上。y 是底面高度，平地 y=0。主角从 [0,0,0] 面朝 +z，此时画面左侧是 +x、右侧是 -x。WASD 移动，空格跳，鼠标左键攻击，F 互动。不写地形时自动给一块平地，顶层 floor:false 可以取消。不要把出生点放进障碍。
可按需写 camp.responses 自创事件和结局（查 events），也能用 kind 为 goal 的实体终点（可加 when 条件），没有自动胜负。只有原设计为持续游玩才写顶层 endless:true。不能靠文字宣称规则，输赢必须有对应数据。务必保留核心动作，必要时用可执行的近似实现并在 cannot 列出差异。不必重写主角已有操作。只写游戏真正需要的字段，不要抄目录。when 中 has 仅指背包里的物品编号，不能写文字或条件。如果没有额外条件就不写 when。需要限制终点时先查 conditions。确认有可操作的对象和胜负判定。先写 camp，再根据实际有的东西写 how，最后写 cannot。how 用一句短句，不能声称还没做出的效果。JSON 不换行。`;
const lookup='请按你的原始构思决定需要查询的底座能力。在 open 选择说明的英文编号，然后在 plan 写明这些能力如何结合。只返回 JSON。编号严格照目录，不限制组合，要选出用于玩家动手的场景物件和判断结局的方法，按需查清具体用法，plan 简述结合方法。打开说明之后仍可换关键词查询。先查询，不要生成游戏数据。';

export async function createFreely(wish,{answer,rounds=2,onStep=()=>{},onTrace,check}) {
  const log=(command,detail)=>onTrace?.({command,detail:String(detail).slice(0,620)});
  let calls=0,design,book,ideaPlan='',fix='',failures=0,lookups=0,terms=[],pages=[],cannot=[];
  const start=Date.now(), rejected=[],trace=[];
  const report=()=>({calls,ms:Date.now()-start,rejected,design,trace,cannot,consulted:pages.map(id=>book.get(id).name)});
  // Design, inspect, build, up to two extra research calls and two repairs.
  while(calls<5+rounds){
    const step=!design?'design':!pages.length?'lookup':'assemble';
    const stage={design:'独立构思玩法',lookup:'查找所需能力',assemble:'组装可玩的世界'}[step];
    const results=book?findPages(book,terms.filter(t=>t!=='*')):[];
    const found=unique(results.flatMap(r=>r.hits));
    if(results.length)log('findPages',results.map(r=>r.term+' → '+(r.hits.join('、')||'无匹配')).join(' · '));
    const directory=book?[...book.values()].map(p=>p.id+' '+p.name).join('，'):'';
    const matches=found.map(id=>book.get(id).name+' «'+id+'»').join('，');
    const index=terms.includes('*')||!matches?directory:matches+'。完整目录 '+directory;
    const context=design?'原愿望 '+wish+'\n你的最初构思 '+JSON.stringify(design)+'\n'+(ideaPlan?'你的实施想法 '+ideaPlan+'\n':''):'';
    const refs=pages.map(id=>id+' '+book.get(id).body).join('\n');
    const syntax=step==='assemble'?'世界事件写 camp.responses 数组。每条 {on:英文事件名,match:限定字段,result:"won"或"lost",text:提示}。按需省略 match 和 text，或以 effects 数组代替 result。不要给完全相同的事件和条件写两个相反结果。判断条件 when 必须是对象，不能写句子。':'';
    const system=step==='design'?creativeBrief:step==='lookup'?lookup:delivery;
    const user=step==='design'?wish:context+(step==='lookup'||terms.length?'根据你查的词找到的说明（可按编号打开任何页） '+index+'。通用说明有 events 世界事件与结局，conditions 条件，effects 效果。物体需要自行变化或影响其他物体时查 object，goal 实体终点，scene 关卡字段。\n':'')+
      (refs?'你查到的说明（?表示可选）\n'+refs+'\n'+syntax:'');
    const messages=[{role:'system',content:system},{role:'user',content:user+fix}];
    const entry={step,...(book?{results,read:pages,all:index===directory && (step==='lookup'||terms.length>0)}:{})};
    trace.push(entry);
    onStep((fix?'正在修正':'正在')+stage+'…');
    log('createFreely / '+step,'第 '+(calls+1)+' 次请求 · '+(fix?'修正 · ':'')+stage);
    let out;
    try {
      calls++;
      try {out=await answer(messages,{step});}
      catch(e){if(!(e instanceof SyntaxError))return {why:e.message,...report()};}
      if (!record(out) || !safeTree(out)) throw Error('请只回完整、安全的 JSON 对象。');
      cannot=strings(out.cannot);
      if(cannot.length && Object.keys(out).length===1)return {why:'没有实现这次的设计',...report()};
      if(step==='design'){
        if(![out.title,out.play,out.ending].every(prose)||!strings(out.needs).length||!out.needs.every(prose))throw Error('请写清 title、play、ending 和 needs');
        log('design','《'+out.title+'》'+out.play+' '+out.ending);
        design=out; terms=strings(out.needs); book=capabilityBook(); fix=''; continue;
      }
      if(step==='lookup'||out.open||out.search){
        const search=strings(out.search);
        // Looking up an exact page id is equivalent to opening that page.
        const ids=unique([...strings(out.open,32),...search.filter(id=>book.has(id))]);
        const missing=ids.filter(id=>!book.has(id));
        if(missing.length)throw Error('目录中没有 '+missing.join('、')+'，请按英文编号查询。');
        const query=search.filter(id=>!book.has(id));
        if(!ids.length&&!query.length)throw Error('open 需要说明编号数组');
        if(lookups>=3)throw Error('已查三次，请用已有资料交付作品');
        lookups++;
        entry.open=ids; entry.search=search; if(prose(out.plan))entry.plan=out.plan;
        pages=unique([...pages,...ids]);
        if(ids.length)log('open',ids.join(' · '));
        if(prose(out.plan))log('plan',out.plan);
        terms=query;
        if (prose(out.plan)) ideaPlan=out.plan;
        fix=''; continue;
      }
      log('assemble','组装场景和规则');
      const game=assemble(out,design);
      log('checkDraft','检查 '+game.camp.pieces.length+' 个物件、'+(game.camp.responses?.length||0)+' 条回应，启动场景并移动');
      onStep('正在检查场景、引用和操作…');
      const problems=check(game);
      if(problems.length)throw Error(problems.slice(0,3).join('，'));
      log('checkDraft','启动检查通过 · '+out.how);
      return {game,said:[out.how],partial:[],checks:'basic',...report()};
    } catch(e) {
      const reason=e.message.slice(0,420);
      log('reject',stage+'未通过 · '+reason);
      rejected.push({stage,reason});
      if(++failures>rounds)break;
      if(step==='lookup')terms=['*'];
      const hints=[];
      if(out?.camp && book){
        const {pieces=[],items=[]}=out.camp;
        const keys=list=>Array.isArray(list)?list.map(i=>i?.id).filter(Boolean).join('、'):'';
        if(/no item|找不到物品|item:|物品编号|物品写错了/.test(reason)) hints.push('has 只能查询 camp.items 中定义的物品。当前可用的物品编号为 '+(keys(items)||'空，没有可用的 has')+'。需要其他判定请改用下面的条件。',book.get('items').body);
        if(/no item|condition|when|no foe|找不到对象/.test(reason))hints.push('当前场景物件编号 '+(keys(pieces)||'无')+'。'+book.get('conditions').body);
        if(/object|物体|状态|change/.test(reason))hints.push(book.get('object').body);
        if(/responses|缺少实际结局|未知世界事件/.test(reason))hints.push(book.get('events').body);
      }
      fix='\n上一次没有通过：'+reason+'。'+hints.join('\n')+'保留构思，修正后重新返回完整 JSON。'+
        (out&&safeTree(out)&&!out.open&&JSON.stringify(out).length<64000?'\n待修正数据 '+JSON.stringify(out):'');
    }
  }
  return {why:'没有生成可运行的游戏。'+(rejected.at(-1)?.reason||''),...report()};
}
