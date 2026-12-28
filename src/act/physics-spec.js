// Public authoring contract for the optional coordinate-driven view. No sample,
// actor names, objectives, layouts or bindings enter the capability directory.
export const physicsPages = {
  physics:['二维画布 · 连续刚体物理、触摸与鼠标坐标、向量、碰撞、动态规则、关卡存档',
    'camp.physics 是可独立玩的平面世界，固定俯视正交镜头，使用同一 Rapier 引擎。顶层交付 {camp:{pieces:[],physics:{...}},how, cannot}。平面世界内全部位置、向量、尺寸用二维 [x,y]，左上原点，右下 [宽,高]，秒制，和三维 pieces、人物、responses 分开。请同时查 dynamics, input2d, logic2d, paint2d 获取完整接口。'+
    'physics:{size:[宽,高],gravity?:[ax,ay],walls?:弹性0到1,vars?:{你起的名字:初始数值},bodies:刚体数组,rules:规则数组,levels?:关卡数组,hud?:{变量名:"显示名"},best?:变量名,title?:本关标题,tip?:简短操作提示}。推荐世界宽 8 到 30 单位。默认无重力、无边墙。walls 有值才在四边建墙。画面等比适配手机电脑。'+
    'levels 可省略。每关 {title,tip?,vars?,bodies?,rules?,gravity?,walls?,background?}。与公共 bodies 按 id 合并，同名只覆盖写出的字段，新增直接追加，omit:true 删除。vars 合并，rules 追加。各关初始状态独立。成功会开放下一关，末关通关，失败可重试。自动记录解锁、上次所在、每关最佳成绩（best 指定的变量越小越好），可选关重玩。'],
  dynamics:['物理 · 质量、速度、力、冲量、重力、阻尼、摩擦、弹性反射、运动与感应器',
    'physics.bodies 每个 {id,tag?,type,at:[x,y],r:半径 或 size:[宽,高],angle?:度}，中心位置，正角顺时针。type 为 dynamic 动态、fixed 固定、sensor 仅接触不挡路、decor 仅绘制。每个 id 唯一，tag 是同类共享的字符串。圆或有向矩形。可选 drift:{by:[dx,dy],period:秒} 让非动态体按正弦来回运动。'+
    'dynamic 可设 mass（默认1）、velocity:[vx,vy]、damping（线性速度衰减系数，每秒，默认0）、spin（度每秒）、rotate:true（开放角运动）、angularDamping、force:[fx,fy] 持续力。碰撞双方可设 bounce（恢复系数 0..1，取较大）、friction（默认0）。固定步长 1/120 秒，动态体连续碰撞检测。速度小于 physics.rest（默认0.035）会停稳，受力可重启。body 可设 marked:true 初始标记。'+
    '可给任意体设 zone:[fx,fy] 表示覆盖范围内的持续力，通常用 sensor，zoneTarget:"组或id" 指定受力对象，默认全部动态体。接触是形状相交，触碰方向与冲量由物理引擎解算。'],
  input2d:['点按与拖拽 · 触屏、指针世界坐标、键盘、逐帧更新、接触与分离事件',
    'physics.rules 每项 {on, a?, b?, key?, when?, once?, do:[动作,...]} 按顺序执行。on 为 start 开始、down 按下、up 松开、move 按住移动、tap 点按松开、drag 拖拽松开、key 键盘按下、hold 持续按键、keyup 抬起、enter 初次接触、exit 分开、step 每物理步末、idle 所有动态体静止且没有待发动作或传播中的冲量。idle 持续检查。once:true 每关只触发一次。按键 key 写 KeyboardEvent.code。'+
    '指针事件可设 a 只在命中某 id 或 tag 时触发，不写则画布内任意点。接触 enter/exit 可设 a,b（id 或 tag），自动匹配两种顺序。self 和 other 指匹配的两体。点的位置写 "point"，按下处 "origin"。位置也可写 [x,y] 或单个物体 id。向量可写 [x,y]、"drag"（松开减按下）、"aim"（目标中心指向指针）。动作目标可以写 id、tag、"self"、"other" 或 "*"。'],
  logic2d:['规则 · 条件、计数、受力、方向、延迟、范围冲击、传播速度、胜负',
    'when 可省略，条件每个只用一种形式 {and:[条件,...]}、{or:[条件,...]}、{not:条件}、{eq:[值,值]}、{gt:[值,值]}、{gte:[值,值]}、{lt:[值,值]}、{lte:[值,值]}、{marked:单体}、{allMarked:组或id}、{touch:[选择器,选择器]} 当前相交、{quiet:true} 全静止、{inside:[x,y,宽,高]} 指针在矩形内。数值可用数字、"$变量名"、"time"、"stage"（从1开始）、{speed:单体}、{count:选择器}、{markedCount:选择器}。'+
    'do 数组每项一个动作。{set:[变量名,值]}、{add:[变量名,值]}、{mark:目标,value?:true或false}、{remove:目标}、{say:"提示"}、{result:"won"或"lost",text?:结算文字}。所有动作可加 delay:秒，延迟执行并保留原事件。'+
    '运动动作 {impulse:目标,vector:向量,scale?:系数} 一次冲量、{force:目标,vector:向量,scale?:系数} 一步力（配 hold/step）、{velocity:目标,vector:向量,scale?:系数} 设速度、{torque:目标,amount:角冲量}、{place:目标,at:位置}。'+
    '范围冲量 {pulse:目标,from:位置,radius:最大半径,strength:冲量大小,speed?:传播速度,falloff?:0到1,color?:色}。从中心向外，负数吸引。省略 speed 立即生效，否则波前扫过每个动态目标时只施加一次。falloff 默认0，1为线性衰减到0。可在任何事件发出，不自动消耗资源。'],
  paint2d:['二维绘制 · 图形、颜色、发光、轨迹、粒子、音效和变化反馈',
    'physics 可设 background:["#色","#色"] 上下渐变、accent:"#色"、specks:背景微光数量、art:{自取名:[图元,...]}。所有颜色写 #rrggbb。body 可设 color、stroke、glow:发光半径、trail:轨迹长度秒、faceVelocity:true 朝速度方向（原形向右）、layer:绘制顺序数值、art:图元组名、label:短字、active:{color,stroke,glow,art,label} 标记后覆盖外观。decor 可加 unlock:数字，通关对应关后自动呈现 active 外观。'+
    '有 art 时用图元组替代默认形状，顺序叠画。局部坐标以中心为原点，横纵 -1 到 1 覆盖整个物体包围盒。图元 {points:[[x,y],...],fill?,stroke?,width?,alpha?} 多边形，或 {at:[x,y],r:半径或[rx,ry],fill?,stroke?,width?,alpha?} 椭圆。省略填充和描边用物体色。'+
    'do 还支持 {flash:位置,color?,radius?:物理单位} 发光粒子，{sound:"tap"或"hit"或"chime"} 触发短音效。重试、选关、记录、标题和操作提示由界面显示，不需要额外绘制。']
};
export const physicsHelp=Object.values(physicsPages).map(([,text])=>text).join('\n');
export const physicsEdit='只改指定属性。返回 JSON {changes:[{op:"physics",path:[字段名或数组下标,...],value:新值}]}，path 从 physics 内开始，数组下标从0起。替换已有字段、元素或完整数组。'+physicsHelp;

export function editPhysics(spec,change){
  const keys=change.path;
  if(!spec.physics || !Array.isArray(keys)|| !keys.length || !Object.hasOwn(change,'value'))throw Error('需要 physics 路径和新值');
  let parent=spec.physics;
  for(const [i,k] of keys.entries()){
    if(!parent||typeof parent!=='object'||(Array.isArray(parent)?!Number.isInteger(k)||k<0||k>=parent.length:typeof k!=='string'||Object.hasOwn(Object.prototype,k)) ||
       (i<keys.length-1&&!Object.hasOwn(parent,k)))throw Error('物理场景路径无效');
    if(i<keys.length-1)parent=parent[k];
    else parent[k]=structuredClone(change.value);
  }
  return '调整物理场景 '+keys.join(' / ');
}
