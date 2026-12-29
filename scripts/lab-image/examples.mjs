// Annotations for measured behaviours, not an allow-list. All other exports
// remain discoverable. Snippets run only when requested, in a throwaway frame.
export const examples={
  'avatar.js#createAvatar':{
    terms:'地面角色|地面行走|地面控制器|ground movement',
    saves:'组装地面身体和跟拍，也可替换身体。',
    signature:'createAvatar(phys,{pos,yaw,tune,body?,makeBody?,makeCamera?}) → {body,follow(options)}',
    title:'地面角色移动与镜头组装，可传自有身体。单独跟拍查 createFollowCamera',
    limits:'默认用 createCharacter 结算地面移动和碰撞。已有位置来源时，传自有 body 可保留移动控制权。follow 用 feet 和 yaw 初始化，不会自动更新镜头。每帧先更新身体，再用 camera.update(dt,{target:body.feet,look}) 跟随。默认镜头需要物理遮挡查询，战斗可省略。',
    code:`const body={feet:[1,0,2],yaw:.5};
const hero=createAvatar({sweepBall:(_from,_dir,distance)=>distance},{body});
const camera=hero.follow();
check(hero.body===body && camera.yaw===.5);
return camera.focus;`},
  'avatar-binding.js#bindAvatar':{
    terms:'身体和镜头|身体与镜头|连接镜头|自定义镜头|camera binding',
    saves:'从已有身体读取跟拍所需状态，避免接入默认控制器。',
    signature:'bindAvatar(context,{body,makeCamera}) → {body,follow(options)}',
    title:'把已有的身体和自定义镜头接起来，无默认控制器和镜头依赖',
    limits:'body 提供当前 feet [x,y,z]、yaw 弧度和可选 collider。每次 follow 调用 makeCamera(context,{exclude:body.collider,...options})，以当时位置和朝向 reset 新镜头并返回。后续移动和镜头更新由调用者安排。',
    code:`const body={feet:[0,2,3],yaw:.5};
const rig=bindAvatar(null,{body,makeCamera:(_,options)=>({reset(start){this.start=start},options})});
const first=rig.follow();
body.feet=[3,2,5];
const second=rig.follow({side:1});
check(first.start.target[0]===0 && second.start.target[0]===3 && second.options.side===1);
return second.start;`},
  'camera.js#createFollowCamera':{
    terms:'跟拍|镜头跟随|跟随镜头|镜头避障|环绕镜头|相机跟随|follow camera|camera follow',
    saves:'处理目标平滑、环绕和被挡时的距离，作品提供场景距离查询。',
    signature:'createFollowCamera(phys,{tune?,exclude?}) → reset({target,yaw}), update(dt,{target,look?,zoom?}) → {pos,look,tooClose}',
    title:'独立第三人称镜头，任意移动目标、平滑跟随、环绕、遮挡拉近。零朝向 +Z，需距离查询，不改目标或视场角',
    limits:'target 是 [x,y,z]，Y 向上，yaw 从 +Z 转向 +X，单位弧度。dt 用秒，输入 look 是 [偏航增量,俯仰增量]，返回 look 是世界坐标。先 reset，传送后再 reset。tune.leash 控制横向移动引起的自动转向。第三人称默认用 phys.sweepBall(from,dir,distance,radius,exclude) 查能走多远，遇阻收近再放出。可自行提供查询，不需要角色、战斗或渲染库。镜臂绕同一个焦点转动，视场角交给渲染端。',
    code:`let clearance=10;
const phys={sweepBall:(_from,_dir,d)=>Math.min(d,clearance)};
const cam=createFollowCamera(phys,{tune:{leash:0}});
cam.reset({target:[2,0,0],yaw:0});
const target=[3,0,0], step=()=>cam.update(1/60,{target});
const wide=step();
clearance=2;
const near=step();
clearance=10;
const after=step();
check(wide.pos[0]>2 && wide.pos[0]<3 && wide.pos[2]<near.pos[2]);
check(wide.pos[2]<after.pos[2] && after.pos[2]<near.pos[2] && target[0]===3);
return [wide.pos,near.pos,after.pos];`},
  'camera-math.js#frameCamera':{
    terms:'取景|机位偏移|注视点|相机位置|镜头构图|camera framing',
    saves:'分开算机位和注视点，保留自己的运动与渲染。',
    signature:'frameCamera({anchor,forward,eye,aim?,resolve?}) → {pos,look}',
    title:'独立镜头取景，机位与注视点分别偏移，自定跟拍和遮挡响应。无物理、渲染或移动依赖',
    limits:'世界 Y 向上。anchor 是世界坐标 [x,y,z]，forward 是任意非零水平前向 [x,z]，保留已归一的方向。eye 和 aim 是相对锚点的 [右,上,前]，aim 缺省看向锚点。可选 resolve({pos,look}) 拿到世界坐标，按场景查询返回要替换的 {pos?,look?}。只算当前帧，视场角、输入和状态由调用者控制。',
    code:`const room={anchor:[2,0,1],forward:[4,0],eye:[2,3,-6],aim:[0,1,2]};
const wide=frameCamera(room);
const inside=frameCamera({...room,resolve:({pos:[x,y,z]})=>({pos:[Math.max(x,0),y,z]})});
check(wide.pos.join()==='-4,3,3' && inside.pos.join()==='0,3,3');
check(inside.look.join()==='4,1,1' && wide.look.join()===inside.look.join());
return inside;`},
  'camera-math.js#damp':{
    terms:'指数平滑|平滑跟随|平滑过渡|平滑插值|相机平滑|镜头平滑|camera smoothing|exponential smoothing',
    saves:'按真实帧长算一步标量平滑，已有相同公式时收益可能很小。',
    signature:'damp(value,goal,rate,dt) → number',
    title:'单独使用标量指数平滑，适用于镜头、音量或任意连续量',
    limits:'dt 为秒，rate 是非负响应速率，单位每秒。只算当前一步，调用者持有状态。角度走最短弧查 dampAngle。',
    code:`const a=damp(2,5,6,1/60);
check(a>2 && a<5 && Math.abs(damp(a,5,6,1/60)-damp(2,5,6,1/30))<1e-12);
return a;`},
  'camera-math.js#dampAngle':{
    terms:'朝向平滑|角度平滑|平滑转向|最短弧|角度跟随|镜头回正|angular smoothing|shortest arc',
    saves:'跨过正负 π 时走短弧，作品持有朝向和手感参数。',
    signature:'dampAngle(value,goal,rate,dt) → radians',
    title:'单独使用朝向跟随，弧度最短弧指数平滑，不约束坐标系',
    limits:'dt 为秒，rate 是非负响应速率，单位每秒。返回连续角度，跨越 ±π 不跳变。角差按 atan2(sin Δ, cos Δ) 计算。输入和输出都是绝对角度。',
    code:`const a=dampAngle(3,-3,10,.1);
check(a>Math.PI && a<2*Math.PI-3);
return a;`},
  'armaments.js#heldShape':{
    terms:'武器形状|武器外形|握点|握柄|刃口|weapon shape',
    saves:'统一持握点和武器接触几何。',
    signature:'heldShape({id,name,armament:{parts,edge,radius,grip2?,lie?}}) → 装备形体',
    title:'自定义武器外形、握点、偏心刃口和实物碰撞',
    limits:'在 items 添加 kind 为 gear、slot 为 weapon 的新物品，id 在本作内唯一。armament.parts 每块为 {at,size,color}，中心、尺寸用米，颜色为十六进制。右掌在本地原点，+Y 沿握持轴，正的 grip2 是左掌沿轴的固定距离，省略为单手。edge 是实体上两个局部坐标，radius 是该段接触半径。两掌、刃口须落在实物上。形体不存动作，另查 bindArmaments。',
    code:`const armament={parts:[{at:[0,.1,0],size:[.06,.32,.06],color:'#708888'}],edge:[[0,.18,0],[0,.26,0]],radius:.03};
const shape=heldShape({id:'tool',name:'工具',armament});
check(!shape.grip2 && shape.edge===armament.edge);
return shape.edge;`},
  'armaments.js#bindArmaments':{
    terms:'换装|切换武器|武器切换|双手握持|动作集|weapon swap',
    saves:'按装备绑定动作集，减少重复接线。',
    signature:'bindArmaments({items,looks?,actionSets,strikes}) → {weapons,looks,strikes}',
    title:'武器动作解耦、双手握持、独立换装和复用连招动作集',
    limits:'关卡 actionSets[自定名称] 存整套动作，strikes[物品编号] 填名称即可共用。标准近战可直接填原武器编号。a1 起手，a2 至 a4 连续轻击，h1 为蓄力收招。每招写 name、motion:{take,from?,to?}、timing、contact、impact，可选 travel 等见 strikeSpec。武器用 contact:{from:"grip",to:"tip"} 跟随实装 edge 与半径，填 radius 只能缩小。身体接触选实际骨骼名和半径。套用其他武器前检查双手可达、刃口扫过目标的时段与收招。start.equip.weapon 和 start.bag 沿用物品编号。换装终止上一把武器的攻击。',
    code:`const move={motion:{take:{dur:1}},timing:{windup:.4,active:.1,recover:.5},contact:{from:'grip',to:'tip'}};
const library=bindArmaments({actionSets:{sample:{a1:move}},strikes:{blade:'sample',cutlass:'sample'}});
check(library.strikes.blade===library.strikes.cutlass && library.looks.blade!==library.looks.cutlass);
return Object.keys(library.strikes);`},
  'motion.js#motionClip':{
    terms:'骨骼动画|动作片段|动作采样|动作选段|motion clip',
    saves:'按时间读取生成的动作片段。',
    signature:'motionClip(take,lib.bones) → 可直接 sample 的全身动作',
    title:'workbox_motion 生成骨骼动画、自定义动作、选段与播放',
    limits:'隔离工具按英文描述生成 2–10 秒动作，返回可 import 的 JSON 文件。文件即 take，含 fps、dur、每帧 path 和 points，局部 +X 左、+Y 上、+Z 前，单位米。新片段的 bind 是骨骼绑定数据，clearance[i] 是原片第 i 帧最低脚离地米数，仅供选帧，身体高度由物理决定。用 clips.js 的 sample 自由采样，或给人物近战 strikes[武器名][招式名].motion 传 {take,from?,to?}，起止单位为源动作秒。水平位移查 motionDelta，起跳查 flightDrive，命中查 strikeSpec。',
    code:`const take={format:'act-motion-1',fps:30,frames:1,dur:0,bones:['root'],rot:'AAAAAAAA/38=',pel:'AAAAAAAA'};
const clip=motionClip(take,[{name:'root'}]);
check(clip.q[3]===1 && clip.p.length===3);
return {frames:clip.frames,fps:clip.fps};`},
  'motion.js#motionDelta':{
    terms:'根运动|动作位移|位移曲线|root motion',
    saves:'把片段位移换算为每步水平移动。',
    signature:'motionDelta({travel,motion?},start,end,duration,yaw) → [dx,dz]',
    title:'根运动、动作位移曲线和物理阻挡',
    limits:'单步世界水平米数，时间为秒，朝向为弧度。travel 用从原点开始的 [游戏秒,累计左移,累计前进] 序列或用 "root" 跟随 motion.take 的选段。近战出手直接填 travel，实际移动经原角色控制器。起落独立填 flight、landing，碰撞响应查 resolveFlight。',
    code:`const delta=motionDelta({travel:[[0,0,0],[1,2,4]]},.25,.75,1,0);
check(delta[0]===1 && delta[1]===2);
return delta;`},
  'strikes.js#strikeSpec':{
    terms:'判定窗口|近战出手|武器轨迹|melee strike',
    saves:'从动作声明解析攻击段和武器判定。',
    signature:'strikeSpec(spec,{timing?,contact?,motion?,travel?,flight?,collision?,landing?}) → 校验后应用时长和范围的出手参数',
    title:'自定义近战出手、武器轨迹、骨骼碰撞、判定窗口与范围',
    limits:'各项直接写在关卡 strikes[武器名][招式名]，保留原配置供运行时使用。timing 为 windup、active、recover 三个正秒数，选段按总时长匀速播放。可选 motion.aim 为 [游戏秒,水平角度,仰角度数] 的多帧数组，时间从 0 严格递增到三段总时长。0 度朝前，水平正左负右，仰角正上负下。插值后驱动肩膀与握点，保持自身和场景约束，普通目标不拦停挥击。contact 用 {from,to,radius} 指定两个挂点名和半径米，或 {reach,arc} 指定米与角度。点可重合。新片段用 solveHeldMotion 约束持械轨迹，实际挂点查 act.frame.points，grip、tip 的判定半径受武器限制。显式接触替代旧多段判定，active 内每目标只命中一次，仍检查遮挡和防御。contact.when 查 canContact，命中后果查 strikeImpact。起落和碰撞查 flightDrive、resolveFlight。',
    code:`const base={windup:1,active:1,recover:1};
const next=strikeSpec(base,{contact:{reach:2,arc:90}});
check(next.arc===90 && base.arc===undefined);
return next;`},
  'strikes.js#flightDrive':{
    terms:'垂直位移|下落速度|动作腾空|腾空动作|垂直速度|vertical velocity',
    saves:'按动作时间计算每步起落。',
    signature:'flightDrive(action,body,drive) → 写入一次起跳速度和空中重力的 drive',
    title:'动作起跳、腾空、垂直位移、重力和下落速度',
    limits:'近战在 strikes[武器名][招式名] 填 flight:{at,speed,gravity,fallGravity?}。at 是从出手起算的游戏秒，须在动作时长内。speed 为向上初速米/秒，gravity、fallGravity 是上升、下落的正加速度大小（米/秒²），省略后者沿用前者。只在地面起跳一次。直接调用时传可变动作状态和含 vel 的驱动，交给角色 step，再用 resolveFlight 读实际碰撞。无需把原片 clearance 叠加到位置。',
    code:`const action={t:.1,strike:{flight:{at:.1,speed:4,gravity:12}}};
const first=flightDrive(action,{mode:'ground',grounded:true},{vel:[0,0]});
const next=flightDrive(action,{mode:'air',grounded:false},{vel:[0,0]});
check(first.launch===4 && next.launch===undefined && next.gravity===12);
return {first,next};`},
  'strikes.js#resolveFlight':{
    terms:'撞顶|碰墙滑动|撞墙制动|落地恢复|ceiling collision',
    saves:'处理受阻和着地后的运动状态。',
    signature:'resolveFlight(action,body) → 将碰墙、撞顶和落地结果记入动作状态',
    title:'身体物理碰撞、碰墙滑动或撞墙制动、撞顶和落地恢复',
    limits:'近战 collision.wall 用 slide 沿墙滑动或 stop 刹住水平位移，collision.ceiling 用 fall 受阻下落或 cancel 取消后续命中，默认 slide、fall。landing:{lock,stop?} 从真实落地开始锁定恢复至少 lock 秒，非负，stop 为 true 时停止剩余水平位移。单独调用时在每步移动后传入同一 action，body 提供 grounded、hitWall、hitCeiling。',
    code:`const action={strike:{landing:{lock:.1,stop:true}}};
resolveFlight(action,{grounded:false});
check(action.airborne && !action.landed);
resolveFlight(action,{grounded:true});
check(action.landed && action.braked && action.lock===.1);
return action;`},
  'strikes.js#canContact':{
    terms:'空中命中|落地命中|地面命中|命中条件|contact condition',
    saves:'按当前离地和受阻状态筛选命中窗口。',
    signature:'canContact(action,body) → 当前身体状态是否允许命中',
    title:'空中命中、地面命中、落地命中和撞顶后的接触条件',
    limits:'contact.when 可省略，默认 any。air 仅离地且处于空中，ground 只要着地，land 要求本次动作先离地再着地，着地后持续有效。还须在 active 时段内并通过实际接触检测。撞顶取消后均不可命中。',
    code:`const action={strike:{contact:{when:'land'}}};
const before=canContact(action,{grounded:true});
action.landed=true;
const after=canContact(action,{grounded:true});
check(!before && after && !canContact({...action,cancelled:true},{grounded:true}));
return {before,after};`},
  'strikes.js#strikePose':{
    terms:'人物姿势|出手动作|攻击姿态|strike pose',
    saves:'将出手时序映射到表现，和移动、碰撞分离。',
    signature:'strikePose({spec,t,step},motion?) → 动作姿态、阶段和进度',
    title:'人物姿势、战斗手感、出手动作和动画时序',
    limits:'仅输出表现，不移动角色或判定命中。时间单位秒。可换已有动画片段。关卡主角近战使用 strikes[武器名][招式名].motion。',
    code:`const spec={windup:.2,active:.1,recover:.3,anim:'a'};
const pose=strikePose({spec,t:.25,step:0},{anim:'b'});
check(pose.phase==='active' && pose.anim==='b' && spec.anim==='a');
return pose;`},
  'strikes.js#strikeImpact':{
    terms:'命中效果|击退|击飞|削韧|挑飞|knockback',
    saves:'集中读取命中后的伤害和受力参数。',
    signature:'strikeImpact(blow,{dmg?,knock?,poise?,lift?,hitstop?}) → 命中结果参数',
    title:'命中效果、伤害、击退、削韧和挑飞',
    limits:'只覆盖命中参数，值为非负数。hitstop 为命中停顿秒数，0 表示贯穿不停，同一挥击连续命中多人只给出手者停一次。关卡主角近战用 strikes[武器名][招式名].impact。闪避、格挡在前，身体能否移动和碰撞在后。',
    code:`const hit={dmg:2,knock:3};
const changed=strikeImpact(hit,{dmg:0});
check(changed.dmg===0 && changed.knock===3 && hit.dmg===2);
return changed;`},
  'bag.js#createBag':{
    terms:'背包|物品堆叠|满包|inventory|item stack',
    saves:'复用堆叠、容量判断和增减物品。',
    signature:'createBag({state,items:Map,size}) → {give(id,n),take(id,n),count(id),fits(changes)}',
    title:'背包、物品堆叠、库存、空间和满包检查',
    limits:'直接修改 state.bag 槽位数组。items 是定义 Map，stack 为每格上限。fits 只预检，give/take 返回成功与否。未知物品可能抛错。无需装备、角色或场景。',
    code:`const state={bag:[]};
const bag=createBag({state,size:1,items:new Map([['a',{stack:2}]])});
check(bag.give('a',2) && !bag.give('a') && bag.count('a')===2);
return state.bag;`},
  'exchange.js#quoteTrade':{
    terms:'部分成交|动态定价|交易预检|报价|trade quote',
    saves:'先算可成交数量和金额，不直接动账。',
    signature:'quoteTrade({quantity,stock,funds,price,fits,partial}) → {n,total,reason}，只预检',
    title:'交易预检、逐件动态定价、部分成交、满包时别扣钱',
    limits:'只算候选，作品负责一次提交和通知。价格为非负整数或纯函数，参数为从 0 开始的件序。fits 接受累计件数。默认整单，partial 可只买下前几件。reason 表示停在哪里。',
    code:`const quote=partial=>quoteTrade({quantity:4,stock:4,funds:10,price:i=>3+i,fits:n=>n<=2,partial});
check(quote(false).n===0 && quote(true).n===2 && quote(true).total===7);
return quote(true);`},
  'shop.js#createShop':{
    terms:'商店|买卖|整单购买|shop|shopkeeper',
    saves:'核对余额和容量再交割，整单失败不扣款。',
    signature:'createShop({person,world}) → {buy(id,n),sell(id),stock()}',
    title:'商店买卖、扣钱、库存、背包满时整单拒绝',
    limits:'物品表、钱包和背包由作品提供。整单同价，失败返回原因。跨期保存另需 kept/period。按件浮价、部分成交可单独查 quoteTrade。',
    imports:`import {createBag} from './src/act/bag.js';`,
    code:`const state={bag:[],wallet:{gold:20}}, items=new Map([['a',{value:4,stack:2}]]);
const bag=createBag({state,items,size:1});
const shop=createShop({person:{id:'s',shop:{stock:[{item:'a',n:4}]}},world:{state,items,bag,emit(){}}});
check(!shop.buy('a',2) && shop.buy('a') && state.wallet.gold===12 && bag.count('a')===2 && shop.stock()[0].n===2);
return {state,stock:shop.stock()};`},
  'rules.js#apply':{
    terms:'条件与效果|扣除物资|物资扣除|规则效果|rule effects',
    saves:'执行已校验的规则效果，校验和事务另处理。',
    signature:'apply(list,{state,bag?}) → boolean，依次写入',
    title:'条件与效果、物资扣除、标记和奖励',
    limits:'已通过 checkEffects 的效果按顺序写入。canApply 可预检。give/take 要传背包，缺失会抛错。回调需要自己保证成功，不回滚外部副作用。',
    code:`const state={wallet:{gold:5},flags:{}};
check(!apply([{pay:3},{pay:3}],{state}) && state.wallet.gold===5);
check(apply([{pay:2},{flag:'a'}],{state}) && state.flags.a);
return state;`},
  'storage.js#jsonSlot':{
    terms:'存档|保存进度|保存失败|读档|旧档|落盘|持久化|保存状态|save data|save game|save progress|persistence|localstorage',
    saves:'read() 区分 empty / invalid / storage，await slot.commit(value) 返回 {ok,error?}，封装序列化、写入异常和可选的 flush 确认。迁移、校验策略、重试与并发顺序由调用方决定。',
    signature:'jsonSlot(store,key,{validate?,migrate?}?) → {read() → {ok,value?,error?},write(value) → {ok,error?},commit(value) → Promise<{ok,error?}>}，有 store.flush 时 commit 等待落盘确认',
    title:'自定义进度、存档读档、保存恢复、旧档迁移、多个槽位',
    limits:'保留原 JSON 键值和形状。构造时可传 migrate 和 validate。write 同步，commit 等待父页写入确认，失败检查 ok 和 error。限制为 JSON 可表示的数据。',
    code:`const s=jsonSlot(localStorage,'probe',{validate:v=>Number.isInteger(v.n)});
check((await s.commit({n:7})).ok && !s.write({}).ok && s.read().value.n===7);
return s.read();`},
  'save.js#readSave':{
    terms:'动作世界存档|动作世界旧档|物品和任务恢复|meta 存档|act save',
    saves:'按动作世界的既有结构清洗物品和任务。',
    signature:'readSave(store,game,ctx?) → {meta,note}，使用动作世界格式',
    title:'动作世界旧存档清洗、物品和任务恢复',
    limits:'按底座的 meta 结构清洗，需传 items 和 quests。自定义字段请放在 meta.world，任意 JSON 查 jsonSlot。',
    imports:`import {writeSave} from './src/act/save.js';`,
    code:`check(writeSave(localStorage,'a',{world:{n:5}}));
const {meta}=readSave(localStorage,'a');
check(meta.world.n===5);
return meta.world;`},
  'composition.js#createComposition':{
    terms:'跨系统|事件联动|条件触发|事务|失败回滚|transaction|rollback',
    saves:'在副本上同步预演，整批校验后再提交。',
    signature:'createComposition({read,write,validate?}) → {use({id,on?,select?,run}),dispatch(type,fields,{preview?}?),on(type,fn)}，on 或 select 二选一，同步副本',
    title:'自由组合、事件联动、状态变化、条件触发、跨系统事务、预览、失败回滚',
    limits:'只在任意数据副本上同步计算，read 读当前状态，write 最后同步替换一次。use 按 on 事件或 select 值变化注册，返回移除函数。select 建议取标量，按每条消息的净变化比较。run 可调用已有函数、emit 排队或 reject 取消。循环超出 limit 取消。on 只收到成功事件。外部副作用、异步保存放在提交后，不能回滚外部 I/O。每次复制状态，避免把整套引擎或每帧物理塞进来。',
    code:`let data={x:1,y:0};
const c=createComposition({read:()=>data,write:next=>{data=next}});
c.use({id:'a',on:'input',run:({state,event})=>{state.x+=event.delta}});
const off=c.use({id:'b',select:s=>s.x,run:({state,value,emit})=>{state.y=value*2;emit('updated')}});
const receipt=c.dispatch('input',{delta:2});
check(receipt.committed && data.y===6);
off();c.dispatch('input',{delta:1});check(data.y===6);
return receipt.trace;`},
  'events.js#createEvents':{
    terms:'事件通知|订阅|事件监听|取消监听|事件总线|event bus|subscribe',
    saves:'统一派发、记录和取消事件监听。',
    signature:'createEvents(record?) → {on(type,fn) → off,emit(type,fields?)}，同步',
    title:'自定义事件通知、订阅、监听和取消',
    limits:'同步派发，先记录再通知。监听器可重入，on 返回取消订阅函数。不会自动存历史。',
    code:`const seen=[],bus=createEvents();
const off=bus.on('*',e=>seen.push(e.type));
bus.emit('a');off();bus.emit('b');
check(seen.join()==='a');return seen;`},
  'actions.js#createPress':{
    terms:'长按|短按|点按|按住时长|long press|tap and hold',
    saves:'同一套计时识别短按和长按。',
    signature:'createPress(holdSeconds?) → {step(isDown,dtSeconds) → tap | hold | null,cancel(isDown)}',
    title:'按键或触摸的短按、点击与长按判定',
    limits:'一个实例处理一个按键。每帧传布尔值和秒，返回 tap、hold 或 null。无 DOM 绑定。',
    code:`const p=createPress(.2);
const events=[p.step(true,0),p.step(true,.21),p.step(false,.01)];
check(events[1]==='hold' && events[2]===null);return events;`},
  'polygon.js#pointInPolygon':{
    terms:'多边形|轮廓内|区域内判定|点在圈内|point in polygon',
    saves:'判定一个点是否落在任意轮廓内。',
    signature:'pointInPolygon(vertices, point) 或 (vertices,x,y) → boolean',
    title:'点在多边形内、任意轮廓的命中检测与区域选择',
    limits:'顶点和点可用 [x,y] 或 {x,y}，使用同一坐标系。自动闭合，交叠按奇偶判断。向右计交点，矩形含左上边、不含右下边。无效输入返回 false。只判断点。',
    code:`const ring=[[0,0],[6,0],[6,2],[2,2],[2,5],[0,5]];
check(pointInPolygon(ring,{x:1,y:4}) && !pointInPolygon(ring,[4,4]));return true;`},
  'physics-view.js#mapPointer':{
    terms:'画布坐标|指针坐标|触摸坐标|坐标映射|pointer mapping',
    saves:'处理画布缩放与越界点。',
    signature:'mapPointer(rect,[width,height],clientX,clientY,clamp=false) → [x,y] | null',
    title:'鼠标和触摸、点击与拖拽、拖动坐标映射到画布',
    limits:'传内容矩形和 clientX/Y，CSS 像素转换为自定二维单位，左上角原点。默认越界返回 null，末参 true 钳制。不区分手势。',
    code:`const rect={left:10,top:20,width:200,height:100};
const center=mapPointer(rect,[20,10],110,70);
check(center.join()==='10,5' && mapPointer(rect,[20,10],0,0)===null);return center;`},
  'dynamics.js#createDynamics':{
    terms:'二维物理|2d 物理|平面刚体|刚体运动|2d physics|rigid body',
    saves:'推进二维刚体与接触，作品控制显示与单位换算。',
    signature:'createDynamics(Rapier,{size:[width,height],bodies,...}) → {advance(seconds),byId,dispose()}，平面尺寸 1 到 500',
    title:'连续物理、刚体运动、力、冲量和碰撞',
    limits:'二维平面，宽高各 1 到 500 场景单位，时间用秒。显示尺寸不同可统一换算长度和速度。初始化 Rapier，advance 按 120 Hz 步进，不自带绘制。结束调用 dispose()。完整三维场景另查 createPhysics。',
    imports:`import R from '@dimforge/rapier3d-compat';`,
    code:`await R.init();
const sim=createDynamics(R,{size:[10,10],bodies:[{id:'a',type:'dynamic',at:[2,2],r:.3,velocity:[1,0]}]});
try{sim.advance(.2);const pos=sim.byId.get('a').at;check(pos[0]>2);return pos;}finally{sim.dispose();}`},
  'physics.js#createPhysics':{
    terms:'三维物理|3d 物理|射线命中|碰撞体|射线检测|3d physics|raycast',
    saves:'统一三维场景碰撞和射线查询。',
    signature:'createPhysics(Rapier,level) → {ray(origin,direction,distance),world}，米，Y 向上，释放 world.free()',
    title:'三维物理、碰撞体、地面、射线命中与遮挡',
    limits:'Rapier 三维查询，米和秒，Y 轴朝上。静态盒子的 at 为底面中心，half 为半尺寸。重力由调用者处理。释放 world.free()。',
    imports:`import R from '@dimforge/rapier3d-compat';`,
    code:`await R.init();
const p=createPhysics(R,{solids:[{id:'a',shape:'box',at:[0,-1,0],half:[3,.5,3]}],movers:[]});
try{const hit=p.ray([0,2,0],[0,-1,0],4);check(hit.id==='a' && Math.abs(hit.dist-2)<.001);return hit.point;}finally{p.world.free();}`},
  'nav2d.js#createNav2D':{
    terms:'二维寻路|平面寻路|圆形障碍|2d pathfinding',
    saves:'规划平面路径并处理可移动的圆形障碍。',
    signature:'createNav2D({bounds:[x0,y0,x1,y1],radius,obstacles:[{x,y,r}]}) → {path(a,b) → {x,y}[] | null,pathWithin(a,center,range) → {x,y}[] | null,clear(a,b),put(key,disc),remove(key),dispose()}',
    title:'二维平面寻路、靠近目标到互动距离、线段能否通过、绕开可移动的圆形障碍',
    limits:'平面坐标单位自定，矩形边界，圆形物体。沿用三维导航库，打包有体积成本。障碍用数组下标或 Map 键，改变时调用 put。只在查询时规划，不代为移动。path 和 pathWithin 返回 {x,y}[]，不含起点。path 要到达精确终点，pathWithin 可接近被占据的中心，range 是允许的最大中心距。已在范围内返回 []。窄道可能漏解，未找到安全路线返回 null。用完释放。',
    code:`const a={x:1,y:5},b={x:9,y:5};
const nav=createNav2D({bounds:[0,0,10,10],radius:.4,obstacles:[{x:5,y:5,r:1}]});
try{
  const route=nav.path(a,b);
  check(!nav.clear(a,b)&&route?.length>1&&route.every((v,i)=>nav.clear(i?route[i-1]:a,v)));
  const center={x:5,y:5}, near=nav.pathWithin(a,center,2)?.at(-1);
  check(nav.path(a,center)===null&&near&&Math.hypot(near.x-center.x,near.y-center.y)<=2);
  nav.put(0,{x:5,y:1,r:1});
  check(nav.path(a,b)?.length===1);
  return route;
}finally{nav.dispose();}`},
  'nav.js#createNav':{
    terms:'三维寻路|路径规划|绕障|3d pathfinding|navigation mesh',
    saves:'按三角网格和身体尺寸规划静态场景路径。',
    signature:'createNav(tris,level,size) → {path(from,to) → {points,reached} | null,dispose()}，三维',
    title:'三维寻路、路径规划与绕障',
    limits:'静态场景三角形、身体尺寸和坡度，米和角度。模块加载时初始化导航。路径可能只到最近位置，检查 reached。调用 dispose() 释放。',
    imports:`import {trianglesOf,navProfile} from './src/act/nav.js';`,
    code:`const level={solids:[{shape:'box',at:[0,-1,0],half:[8,.5,8]}]};
const {size}=navProfile({radius:.3,height:1.8,stepUp:.3,maxSlope:40});
const nav=createNav(trianglesOf(level),level,size);
try{const path=nav.path([0,0,0],[2,0,2]);check(path.reached);return path.points;}finally{nav.dispose();}`},
  'terrain.js#sample':{
    terms:'地形高度|高度采样|地表高度|terrain height',
    saves:'用已有高度场查询地面高度。',
    signature:'sample(terrain,x,z) → height，输入 makeTerrain 的结果',
    title:'地形生成、高度采样与地图表面',
    limits:'以米指定 X、Z 位置，返回地面高度。传入 makeTerrain 生成的高度场。无需物理或绘制。',
    imports:`import {makeTerrain} from './src/act/terrain.js';`,
    code:`const t=makeTerrain({size:[8,8],base:2});
const y=sample(t,1.5,-1);check(y===2);return y;`},
  'ballistics.js#shotVelocity':{
    terms:'抛物线|弹道|发射速度|提前量|projectile velocity',
    saves:'计算三维初速度，作品负责推进和碰撞。',
    signature:'shotVelocity(origin,point,speed,gravity=0,motion=null) → [vx,vy,vz]',
    title:'抛物线、弹道、发射速度与提前量',
    limits:'三维位置、初速度和重力加速度使用一致的距离和时间单位。返回初速度向量，不推进时间或判断碰撞。',
    code:`const v=shotVelocity([0,0,0],[4,0,0],5);
check(Math.abs(v[0]-5)<.001);return v;`},
  'random.js#seededRange':{
    terms:'区间随机|随机区间|随机小数|seeded range',
    saves:'在给定范围中重现同一串随机值。',
    signature:'seededRange(seed) → (from=0,to=1) → number',
    title:'按种子在指定区间取随机小数，重现位置与尺寸',
    limits:'传入整数种子，每个实例独立。无参数取 [0,1)，按两个端点缩放，可反向，端点相同也消耗一次。序列与 rng 不同。',
    code:`const a=seededRange(7),b=seededRange(7);
const x=a(-12,12);check(x===-12+24*b() && a()===b());return x;`},
  'loot.js#rng':{
    terms:'随机序列|随机种子|伪随机|带种子|seeded random',
    saves:'生成可重复的随机序列。',
    signature:'rng(seed) → () → number ∈ [0,1)，可重复',
    title:'带种子的伪随机数、可重放的随机序列',
    limits:'同样的种子和调用顺序获得相同结果。要重放须保存种子与调用进度。',
    code:`const a=rng(7),b=rng(7);check(a()===b());return a();`},
  'world.js#createWorld':{
    terms:'动作世界状态|动作世界初始化|动作世界事件|act world',
    saves:'初始化动作世界数据与事件统计。',
    signature:'createWorld({meta?,items?,seed?,...}?) → {state,emit(type,fields?),...}',
    title:'动作世界状态、事件计数、装备和物品',
    limits:'创建一份独立的运行状态，会复制传入的 meta。这里只验证事件与计数，不初始化战斗和场景。需要自有数据结构可单用 createEvents。',
    code:`const w=createWorld();
w.emit('got',{item:'a',n:3});check(w.state.counts['got:a']===3);return w.state.counts;`}
};
