// Searchable documentation, not a map generator. A page describes native data
// and links to the declarations also used by the editor and the runtime.
import { physicsPages } from './physics-spec.js';
import { MECH_SIZES, SPOT_KINDS } from './level.js';
import { KIT_NAMES } from './kit.js';
import { PROPS } from './props.js';
import { FOES, WEAPONS } from './combat.js';
import { PARTS } from './parts.js';
import { COMPONENTS } from './config.js';
import { MODS } from './mods/index.js';
import { PLAYS } from './plays.js';
import { KITS } from './kits/catalog.js';
import { graphInstructions } from './graph-brief.js';
import { MODES } from './modes.js';
import { ACTIONS, BUTTONS } from './actions.js';
import { SENSE } from './sense.js';
import { MOVE } from './controller.js';
import { BODIES, MOVES, SHAPES, FRAMES } from './bodies.js';
import { LOOKS, SOCKETS } from './looks.js';
import { CARDS } from './mods/cards.js';
import { KINDS, SLOTS } from './items.js';
import { behaveContext } from './behave.js';
import { reactContext } from './react.js';
import { signals } from './responses.js';
import { TRIGGERS } from './invention.js';

const json=JSON.stringify;
const names=obj=>Object.keys(obj).join(' ');
const kinds=obj=>Object.entries(obj).map(([id,v])=>id+' '+(v.name||v)).join('，');

// Host metadata such as save keys, editor history and credentials is never a
// creative input. Test against the level loader and the actual component lists.
export const levelFields={
  scene:'name title camp about keep chat spawn spawnYaw spawnGround killY pieces views phase seed lit',
  settings:'parts tune modes ui move sense give', appearance:'theme weather storm wardrobe folk rack',
  actor:'foeKinds bodies looks chains turns joins', goods:'start items loot foeLoot quests cards',
  world:'field react responses physics', growth:'plays progression grow harder pets night waves line homes wilds',
  rules:'invention',
};
export const dataFields=new Set(Object.values(levelFields).join(' ').split(' '));

const pieces={
  object:'自定义物体状态、变形移动、旋转、碰撞与连锁反应，id、at:[x,y,z]底面中心、size:[宽,高,深]、initial:初始状态名、states:{状态名:属性对象,…}。状态名由你取。可选 tag 表示一类物体的性质。每个状态只覆盖物体顶层的 at(绝对坐标)、size、yaw(度)、color("#rrggbb")、solid(默认true，false可穿过仍能感应)、visible(默认true)、use(操作短语，近身按F触发 interact，默认false)、hit(true可近战打中触发 struck，默认false)。未覆盖的属性从物体顶层继承。无变化写空对象。移动会载人。camp.responses 的 effects 写 {change:物体id,state:目标状态名,duration?:过渡秒数}，也能用 change:{tag:性质名} 同时影响同性质物体，限定距离可在 tag 旁加 near:物体id、radius:米。change 也能写 "$self" 指本次物体或 "$other" 指接触的另一物体。位置尺寸转角线性过渡，结束时其他属性生效并发 changed 事件，同状态不重发。中途改目标则取消上一次变化。match 按 id、tag、state 过滤，changed 还可匹配 from。contact 在两物体刚接触或碰到主角时触发，separate 在分开时触发，match 可加 other:另一物体id或"hero"、otherTag、otherState。用 contact 判断相遇，changed 判断已到位，footing 判断实际踩上。responses.when 可写 {object:物体id,state:状态名}。事件和胜负查 events。',
  box:'方块、墙和平台，实体障碍 size:[宽,高,深]，可选 yaw,color,tag,collide,nohook。底面 y 加高等于顶面。',
  cyl:'圆柱 r 半径 h 高度，可选 color。',
  ramp:'斜坡 size:[宽,高,长]，沿局部 +z 升高。',stairs:'楼梯 steps 阶数，rise 阶高，run 每阶进深，width 宽，可写 landing。',
  mover:'移动平台 size:[宽,高,深],path:[[dx,dy,dz],…] 终点相对起点的偏移，往返周期 period 秒。',
  water:'水域可游泳 size:[宽,深度,长]，水面在 y+深度。可加 tide:{low,high,period} 低高潮海拔及周期秒，或 tide:{low,high,by:[开关或压板id],speed}。',
  terrain:'地形 size:[宽,长],base:基础海拔,cell:格距,features:数组。每项 {type:plateau|dig|flat|island,at:[x,z],r:半径,h:目标海拔,edge:缓坡宽} 或 {type:road,from:[x,z],to:[x,z],w:宽}。可设 noise:{amp,scale},repose,colors。斜坡上的物件加 ground:true。',
  label:'空中文字 text，at 写在可见高度。',
  door:'门 key:钥匙id 或 by:[开关或压板id] 全部满足才开。无条件的门自动开。locked:true 则由 open 效果永久开启。size 可选 [宽,高,厚]。',
  key:'钥匙走近自动拿，用于 door.key，不进背包。',switch:'开关要攻击打中才打开，持续生效。',
  plate:'压力板，玩家或 crate 压住时生效，size 可选 [宽,深]。',crate:'推箱子，走过去沿一条轴推动，size 可选三个数。',
  breakable:'可打碎的墙，可写 hp,size:[宽,高,深],flag。bomb:true 限爆炸。',
  checkpoint:'通过时记录重生点。',goal:'实体终点，出口，靠近即获胜，限制条件写 when，未达成提示 lockedText。条件查 conditions。',
  ring:'空中钩索挂点，需 camp.give:["hook"]。',person:'人物 name,say:[台词]。靠近 F 对话。可写 then:[再次对话],give:{item,name} 交付钥匙或钩索，商店 shop:{stock:[{item,n}]}，quests:[任务id]。',
  sign:'石碑 text 靠近阅读。',altar:'选卡台 F 选取能力，pool:[卡id]，可选 once:true 和 when。查 cards。',
  pickup:'自动拾取，收集物品，写 item:物品id,n:数量 或 gold:金币数。item 必须在 camp.items 定义。',
  chest:'宝箱 F 打开，取出宝藏，掉到地上需走近拾取。drops:[{item,n} 或 {gold}]，或 loot:掉落表id。可选 lock:消耗品id,inventory:true。',
  board:'悬赏板 quests:[任务id]。', gate:'跨地图入口 to:目标关名，可写 view,when,lockedText。其他关放在顶层 dungeons 对象，主关名 original。',
  cask:'可下药的酒桶，guards:[守卫id],item:药品id。',boat:'日夜出发点，配合 night。',invest:'投资建设 name,flag,cost。',
  post:'布防位，配合 line。',spawner:'刷怪点，配合 waves.table，可选 lane 路线编号。',
  foe:'可行动敌人（怪物、生物） type 为英文种类或 camp.foeKinds 里的自创编号。可另写 behave,patrol:[[x,z],…],watch:true,loot,room,catch,pet,wave,lane。种类 '+kinds(FOES),
};
export const pieceKinds=new Set([...Object.keys(pieces),...Object.keys(KIT_NAMES),...Object.keys(PROPS)]);
const condition='每个条件一个对象。仅 camp.responses 的 when 可额外用 {object:物体id,state:状态名}。{has:物品id,n:数量} 查背包，{gold:数}，{flag:标记名}，{down:[敌人id]}，{count:事件名,n:次数}，{quest:任务id,state:offered|active|ready|done}，{stat:属性名,n:下限}，{wears:槽或物品id}。组合用 {all:[条件]}，{any:[条件]}，{not:条件}。count 可带后缀 got:物品id、foe-down:种类、chest:宝箱id、talked:人物id、read:标牌id、open:门id、checkpoint:存档点id、card:卡id。';
const effects='仅 camp.responses 可另用 {change:物体id,state:目标状态名,duration?:秒}，详查 object。effects 数组，每项单个效果 {give:物品id,n:数量}、{take:物品id,n:数量}、{earn:金数}、{pay:金数}、{heal:治疗量}、{flag:标记名}、{open:门id}、{mod:卡id}、{say:文字} 或 {blast:{r,dmg,daze,fuse}}。';
const eventHelp='camp.responses 数组，每条 {on:事件英文名,match?:事件字段等值对象,when?:条件,effects?:效果数组,once?:true,result?:"won"或"lost",text?:提示}。on 只写事件名，限定具体对象另写 match。可自由组合，不需要终点。也可指定 source 为 combat 或已启用模块的英文编号，on 改用其原生事件名，详查 actions。省略 source 时的事件有 '+json(signals);
const equipment='camp.items 数组每项 {id,name,kind,stack?,value?,text?}，kind 用 '+KINDS.join('/')+'。消耗品 use:[效果]，装备 slot 用 '+SLOTS.join('/')+'，可加 fight,move,set。开局 camp.start:{gold,bag:[{item,n}],equip:{槽:物品id},flags,stats}。物品 id 和场景对象 id 分开。';
const routes={
  hook:'give:["hook"]，ring 挂点，nohook 禁钩',tide:'water.tide',people:'person sign',things:'pickup chest board gate',cards:'altar cards',raid:'night boat',
  town:'invest person',tricks:'cask breakable',storm:'weather storm',powers:'items relic',waves:'waves spawner',catch:'foe.catch 或 pet',life:'items consumable',pets:'pets foe.pet',
  line:'line post',grow:'grow',wilds:'wilds foe.site',homes:'homes person',calm:'waves',
};
export function capabilityBook() {
  const pages=new Map();
  const add=(id,name,body)=>pages.set(id,{id,name,body});
  for(const [id,[name,help]] of Object.entries(physicsPages))add(id,name,help);
  add('scene','关卡与世界字段','camp 原生字段分组 '+json(levelFields)+'。可设 spawnYaw 朝向角度，spawnGround:true 贴地，killY 坠落高度，views:{地点id:{at,yaw,pitch,dist,camYaw}}，phase:day|night。其他关用同一结构。');
  for (const [id,desc] of Object.entries(pieces)) add(id,desc.split(/[，。 ]/)[0],'camp.pieces 中 kind="'+id+'"，'+desc+(MECH_SIZES[id]?' 默认尺寸 '+json(MECH_SIZES[id]):''));
  for(const id of [...SPOT_KINDS,...Object.keys(MECH_SIZES)]) if(!pages.has(id))throw Error('缺少物件说明 '+id);
  add('rooms','房间、迷宫和解谜通路','可选原生房间建造器。用 camp.start 起点房间id、camp.goal 终点房间id、camp.rooms 和 camp.links 代替 pieces，程序按你的布局砌墙和开口。rooms 每项 {id,at:[格x,格z],size?:[格宽,格深],floor?:高度,items?:[{kind,id}],foes?:[敌人种类]}，一格 12 米。items 可放 key、switch、hook、checkpoint、person、sign、pickup、chest。links 每项 {a:房间id,b:房间id,via:方式}，两房必须共边。via 选 open、key（另写 key:钥匙id）、switch（另写 switch:开关id）、plate、breakable、gap、ledge、crateLedge、drop、hook。也可在任意关写 include:[{at:[x,y,z],dungeon:房间规划}]。');
  add('props','场景装饰和建筑','camp.pieces 的 kind 还可以直接写建筑 '+kinds(KIT_NAMES)+' 或道具 '+kinds(PROPS)+'，放在 at，可写 yaw,ground,size。建筑 wall、pier 改用两个端点 from、to 各写 [x,z]。house 的 size 顺序为宽、深、高，tower 为宽、高。');
  for (const [id,p] of Object.entries(PROPS))add(id,p.name,'物件 kind="'+id+'"，'+p.name+'，可写 at,yaw,ground 和 size。尺寸 '+json(p.size)+'，性质 '+(p.tags||[]).join('、'));
  for (const [id,name] of Object.entries(KIT_NAMES)) add(id,name,'物件 kind="'+id+'"。'+(id==='wall'||id==='pier'?'from、to 各两个数 [x,z]，另可写 '+(id==='wall'?'h,thick,gate:{at:0到1,w},walk':'w,y'):'底部 at，选填 yaw、ground 及 '+({house:'size:[宽,深,高],door,floors',tower:'size:[宽,高],floors',lighthouse:'h,r',ship:'size:[宽,长],mast'}[id])));
  add('events','事件触发与胜负',eventHelp);
  add('conditions','世界条件和组合',condition);
  add('effects','改变物品能力机关',effects);
  add('items','背包物品、道具与装备',equipment+' 武器 '+names(WEAPONS));
  add('loot','随机掉落','camp.loot:[{id,rolls,entries:[{item,n,w} 或 {gold,w} 或 {table,w}]}]，w 为权重。camp.foeLoot:{种类:掉落表id}。');
  add('quests','任务与奖励','camp.quests:[{id,name,text,goal:条件,reward:效果数组,where?:对象id,auto?:true,when?:条件}]，非自动的要在 board 或 person 领取交付。');
  add('cards','能力卡与强化','camp.cards:[{id,name,text,move?,fight?}]，修改量用 "+数" 或 "x倍数"。内置 '+CARDS.map(c=>c.id+' '+c.name).join('，'));
  add('field','搬运、油水与元素','camp.field:{cargo:[{id,name,at:[x,z],stone:true} 或 {id,name,at:[x,z],fill:"water"或"oil"}]}。可推、F 搬放、改变可行走路线，水油可倾倒。事件为 lift 搬起、place 放下、pour 倾倒。另可配 scrolls:{fire,water,ice,thunder} 每项引用独立且有价的 material 物品id，vendor:商人id，arms:{per:每卷箭数}，range,cooldown。');
  add('behave','感知与自创行为',behaveContext()+' camp.sense 可覆盖 '+json(SENSE));
  add('react','性质和连锁反应',reactContext());
  add('actor','自创敌人和外形','camp.foeKinds:{自创id:{name,base:已有种类,hp,speed,notice,body,behave,attacks}}，按需覆盖。身体 '+names(BODIES)+'。camp.bodies:{编号:{name,frame,collider:{radius,height,crouch},states,move,parts}}。各骨架必填状态 '+json(FRAMES)+'。自建 made 的 parts 项写 {at:[x,y,z],shape,size,color,role}。fly 需 hover 和 wing，scuttle 需 leg。动作状态用 proc，走法 '+json(MOVES)+'，形状与尺寸个数 '+json(SHAPES)+'。');
  add('looks','装备外观和穿戴','camp.looks:{编号:{name,socket,sheath,parts:[{at,size,color}]}}，现有 '+names(LOOKS)+' 挂点 '+json(SOCKETS)+'。wardrobe、folk 为开关，rack:[{set,at,yaw}]。');
  add('move','移动与身体参数','camp.move 覆盖以下默认项 '+json(MOVE)+'。camp.chains:true 或连招数组，turns、joins 开启变招和协作。');
  add('actions','操作与输入',ACTIONS.map(a=>[a.id,a.name,a.press,BUTTONS[a.button]?.show].join(' ')).join('，')+'。由相应部件响应，无任意按键脚本。动作事件 jump 起跳、land 落地、footing 首次接触新支撑物，都可用 match.id 或 match.tag 限定脚下的实际物体。camp.responses 可用 source:combat 监听 swing 挥击、hit 命中、roll 翻滚、parry 招架、slip 闪避、block 格挡、shoot 射击、arrowHit 箭命中、drown 溺水等，match 的 by 是发起者、to 是目标，主角为 hero。source:hook 有 hook、hooked、miss。source:field 有 frozen 和 field。');
  add('modes','视角和操作模式','camp.modes:{start,off:[模式id],assist}，可选 '+MODES.map(m=>m.id+' '+m.name).join('，')+'。只有存在俯视可选目标或布置地面的模块时才启用 top，普通动作关卡使用 body，top 下 WASD 移动镜头。camp.ui 可覆盖界面设置。');
  add('theme','天气场景与氛围','camp.theme:{name,colors:{sand,grass,rock,low,path,stone},sky,fog,weather:"snow"}，camp.weather:"storm" 配 storm，lit:true 夜间补光。另查 part.worldStyle 和 part.artStyle。');
  add('growth','成长和世界节奏','camp.grow 管等级、boons、tree、next。harder:{hp,dmg,notice,more,carry,keep,swap:[{at,from,to}]}。waves:{at:[x,z],r,gap,flag,gold,name,table}，与 line、spawner 或 foe.wave 配合。其他见对应 mod 及 cfg。');
  add('config','组件参数修改','顶层 changes 数组可调用编辑器 {op:"set",of:组件id,id:条目编号,k:字段,v:新值,key?:子项} 或 {op:"part",id:部件id,v:值}，需先在 camp 配置对象。查 cfg.编号 和 part.编号。');
  add('invention','可选旧版地点状态规则','camp.invention:{title,goal,state:{名:整数},places:[{name,x,z,look}],rules:[{name,on,at,when,effects}],endings:[{result,when,text}]}。只支持 '+TRIGGERS.join('、')+'，有独立结局。');
  add('graph','可选区域规划器和成套内容','仅主动使用规划器时，以顶层 plan 代替 camp。plan 可含 kits:[编号]。规划器独有的要求如下。'+graphInstructions().split('\n').slice(2,-1).join('\n'));
  for(const m of MODS)add('mod.'+m.id,m.name,[m.part?.about,'数据入口 '+routes[m.id],m.hang?.choice,m.hang?.cost,m.hang?.answer].filter(Boolean).join('。'));
  for(const p of PARTS)add('part.'+p.id,p.name,[p.about, p.pick==='always'?'随数据生效':('camp.parts.'+p.id+' = '+(p.pick==='switch'?'true 或 false':p.pick.one.filter(o=>o.ready!==false).map(o=>o.id+' '+o.name).join('，'))),...(p.components||[]).map(c=>'cfg.'+c)].join('。'));
  for(const c of COMPONENTS)add('cfg.'+c.id,c.name,(c.about||'')+'。组件 '+c.id+' 对应 '+json(c.store)+'，用 changes 的 set 修改。'+c.fields.map(f=>[f.k,f.name,f.type,f.min,f.max,f.unit,f.about].filter(x=>x!=null).join(' ')).join('，'));
  for(const p of Object.values(PLAYS))add('play.'+p.id,p.name,'可选 camp.plays 中的 '+p.id+'，依赖 '+p.mods.join(' ')+'，'+json(p.world)+'。也可查 graph。');
  for(const k of KITS)add('kit.'+k.id,k.name,k.about+'。用 graph 的 plan.kits，编号 '+k.id+'，依赖 '+json({kits:k.needs,plays:k.plays,cycle:k.cycle,room:k.room}));
  return pages;
}

// Search both names and instructions. The full directory remains available
// even when a concept has no literal match. Only opened pages give instructions.
export function findPages(book,terms) {
  const rows=[...book.values()];
  const related={树林:'树',森林:'树',宝物:'宝箱',宝藏:'宝箱',收集:'拾取',机关:'开关',物理:'连续刚体',推动:'推箱子',推开:'推箱子',搬动:'搬运',攀爬:'移动',抓取:'搬运',打破:'打碎',破坏:'打碎',摧毁:'打碎',敲击:'打中',切换:'开关',拾起:'背包',跳台:'平台',挡路:'墙',击败:'击倒',追击:'行为',逃跑:'行为',颜色:'主题',攻击:'战斗',战士:'敌人',阻挡:'墙',照明:'光',装扮:'装备',投掷:'投',开门:'门',通关:'胜负',风景:'场景'};
  return terms.map(term=>{
    const word=term.trim().toLowerCase().slice(0,80);
    const chunks=[...new Set(Array.from(word,(_,i)=>word.slice(i,i+2)).filter(c=>/^[一-龥]{2}$/.test(c)))];
    const score=({id,name,body})=>{
      if(id.toLowerCase()===word)return 100;
      if(related[word] && name.includes(related[word]))return 90;
      if(name.toLowerCase().includes(word))return 80;
      if(id.toLowerCase().includes(word))return 60;
      const content=body.toLowerCase();
      if(content.includes(word))return 40;
      return chunks.reduce((n,s)=>n+(name.includes(s)?6:content.includes(s)?1:0),0);
    };
    const ranked=rows.map(p=>({id:p.id,points:score(p)})).filter(x=>x.points);
    return {term,hits:ranked.sort((a,b)=>b.points-a.points).slice(0,8).map(p=>p.id)};
  });
}
