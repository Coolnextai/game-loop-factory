# Game Loop Factory（glf）：玩法工坊

让喜欢游戏、想亲手创造却不会开发的人，尽快玩到自己的第一版。有点子就说，没想好就抽卡、试示例，边玩边改。玩法由创作者自己取舍。想了解目标、来路和下一步，先看[主线](docs/00-主线.md)。设计依据见 [CORE.md](CORE.md)。

**[直接骑马进入《烽原》](https://coolnextai.github.io/game-loop-factory/lab/live/?example=embers&game=1)**　单人键鼠游戏。点「脚本试玩」看两军攻关，按 W 接手，退出临时试玩后回到自己的存档。手动开局按 M、6、空格前往断霞关，依次按 1、6 让枪盾兵争旗，3、C 让骑兵走侧道，5 俯看。

按 V 打野战，1、2、3 分别选枪盾、长弓和骑兵，X 变阵，C 冲锋，V 召回。战前按 N 再按 V 扩军。想带近卫小队攻烬石堡，先在箭靶旁停下按 1、2 招兵，M 打开行军图。

[逐版试玩和对照截图](https://coolnextai.github.io/game-loop-factory/lab/live/?example=embers) · [从白模回放创作过程](https://coolnextai.github.io/game-loop-factory/lab/live/?example=embers&play=1) · [从守城问题开始看追改](https://coolnextai.github.io/game-loop-factory/lab/live/?example=embers&play=1&round=2) · [实测记录](docs/31-工厂验收.md#live-ride-follow)。

**[边玩边做](https://coolnextai.github.io/game-loop-factory/lab/live/)**　打开就能操作已有白模，或让脚本试跑。[看真实开发的三个阶段](https://coolnextai.github.io/game-loop-factory/lab/live/?example=slope&play=1) · [从第一版重新分出来的修改](https://coolnextai.github.io/game-loop-factory/lab/live/?example=wide)。在线版可回看和试玩。启动 `npm run desktop` 后，在[本机同一页](http://127.0.0.1:4781/lab/live/)发起开发、看操作、提补充或选旧版继续。原来的[示例与作品](https://coolnextai.github.io/game-loop-factory/?start=first)保留。见[实测和边界](docs/31-工厂验收.md#live-studio)。

**[工厂、成熟引擎和每一款游戏，各自负责什么](docs/39-工厂与引擎的边界.md)**　停止按品类预造玩法，以创作者多久能玩、需要接管几次、连续修改能保住什么衡量工厂。已有白模继续可用，自由项目沿用自己的工程和工具。本机开发中可以先试操作通过的独立草稿。[试历史稿和查看验证范围](docs/31-工厂验收.md#early-preview)。[《缝海人》两路连续修改与轨迹](https://coolnextai.github.io/game-loop-factory/lab/?versions=sea-stitch&series=edits&trails=1)已交付。两轮中工厂多用 73 秒，自动还原了两个开发起点。各版可独立试玩、核对提示词、命令和逐次改动。详见[共同实测和计时口径](docs/31-工厂验收.md#same-work)。

**从完整工程开始**　[选《暮光营地 · 原版》](https://coolnextai.github.io/game-loop-factory/lab/)，可在本机修改独立副本。[对照两份草稿、成品和开发过程](https://coolnextai.github.io/game-loop-factory/lab/compare/?report=camp)。两边从相同原版开始，都能提前试玩。工厂组本机草稿晚 52 秒，成品早 57 秒。见[实测范围与用量](docs/31-工厂验收.md#camp-pair)和[首次单独追改](docs/31-工厂验收.md#project-copy)。各版独立存档。

**当前开发仓库**　[Coolnextai/game-loop-factory](https://github.com/Coolnextai/game-loop-factory)。推到 `main` 会自动发布到下文的在线平台。原版《暮光营地》可以[在线试玩](https://coolnextai.github.io/game-loop-factory/act/?level=twilight)，也可按[本地运行步骤](#暮光营地试玩)进入。个人仓库 JunyeZzzz/game-loop-factory 不再更新。

**[《鲸背特快》存档追改对照](https://coolnextai.github.io/game-loop-factory/lab/?versions=whale-express)**　两份独立副本沿用同一套修改要求和方案。A 看完整清单，B 额外收到一条按需说明。可查两边实际返回的接口、命令、代码改动和时间。[故障实测与统计口径](docs/31-工厂验收.md#need-guide)

**[整批匿名选稿对照](https://coolnextai.github.io/game-loop-factory/lab/review/selection/)**　同一批旧稿，只限定第三人称，两轮都选《影子木匠》。要求保留滑行手感、换玩法，两轮都选《鲸背特快》。可切到换序复验，查看每份构思的玩法差异、实发原文与回复。[方法与边界](docs/31-工厂验收.md#blind-selection)

**[试玩《鲸背特快》](https://coolnextai.github.io/game-loop-factory/lab/?work=whale-express&play=1)**　借浪滑翔，向移动中的鲸背城镇送信。W 加速、A/D 转向、空格起跳、E 投递，按 M 自选下一单。三片海域共六个航班。[四个原始方案和实际要求](https://coolnextai.github.io/game-loop-factory/lab/?work=whale-express&tab=prompt) · [逐条命令](https://coolnextai.github.io/game-loop-factory/lab/?work=whale-express&tab=cmd) · [改动](https://coolnextai.github.io/game-loop-factory/lab/?work=whale-express&tab=code) · [交付源码和依赖](https://coolnextai.github.io/game-loop-factory/lab/?work=whale-express&tab=files) · [首稿查重](https://coolnextai.github.io/game-loop-factory/lab/review/?report=whale-express) · [原稿与成品](https://coolnextai.github.io/game-loop-factory/lab/review/?report=whale-express&work=whale-express) · [实测对照](docs/31-工厂验收.md#original-screen)

**[四款作品的玩法对照](https://coolnextai.github.io/game-loop-factory/lab/review/)**　哪些选择重复了，哪些到了成品里变了？点开[《缝海人》的原稿、源码和实测轨迹](https://coolnextai.github.io/game-loop-factory/lab/review/?work=sea-stitch)。本机隔离开发时可勾选「独立构思后，对照旧作和成品」。默认关闭。可选整批匿名选稿，额外使用一次只读会话，作者只收到自己要实现的方案序号。也可另选等待对照，核心重合或无法核实时保留构思、停止开发。[三份停稿和核对依据](docs/31-工厂验收.md#original-screen) · [为何反复滑行，底座为何未被采用](docs/37-底座复用审计.md#third-person-audit) · [检查范围和离线回放](docs/31-工厂验收.md#choice-review)

**[《缝海人》原作与跟拍副本](https://coolnextai.github.io/game-loop-factory/lab/?versions=sea-stitch)**　同一份原作独立修改，保留滑行和镜头手感。每版可试玩、查命令和逐次改动，存档分开。

**[试玩《缝海人》](https://coolnextai.github.io/game-loop-factory/lab/?work=sea-stitch&play=1)**　第三人称海湾冒险。按 R 到旗边，按 F 起针，按住 D 绕回金线。[原始要求与构思](https://coolnextai.github.io/game-loop-factory/lab/?work=sea-stitch&tab=prompt) · [逐条命令](https://coolnextai.github.io/game-loop-factory/lab/?work=sea-stitch&tab=cmd) · [源码与复用](docs/31-工厂验收.md#third-person-original) · [首版独立存档](https://coolnextai.github.io/game-loop-factory/lab/sea-stitch-first.html)。

**[一挥扫过三靶](https://coolnextai.github.io/game-loop-factory/act/?level=strike-sweep)** · [同场换武器 · 潮门钺与单手剑](https://coolnextai.github.io/game-loop-factory/act/?level=strike-kit)　轻点 J 横扫，按住约一秒再松开接下劈。长按 B 换装。[只换武器，沿用同一套动作](https://coolnextai.github.io/game-loop-factory/act/?level=strike-same) · [生成与验证记录](docs/31-工厂验收.md#weapon-actions)。

**[试玩持剑腾空 · 掠地飞肩](https://coolnextai.github.io/game-loop-factory/act/?level=strike-flight)**　开场轻点 J，持剑跃起，用左肩撞击。原测试场，同一镜头与操作。[实际生成、物理约束与同场验证](docs/31-工厂验收.md#physical-motion)。

**[试玩生成动作 · 沉步挑月](https://coolnextai.github.io/game-loop-factory/act/?level=strike-generated)**　开场轻点 J，观察跨步、剑刃接触和木桩腾空。沿用原测试场与镜头。[生成过程和桌面接入](docs/31-工厂验收.md#motion-service)。

**第三人称第一刀对照**　[原招横斩](https://coolnextai.github.io/game-loop-factory/act/?level=strike-base) · [只换纵劈](https://coolnextai.github.io/game-loop-factory/act/?level=strike-motion) · [只换推开](https://coolnextai.github.io/game-loop-factory/act/?level=strike-impact)。开场轻点 J 或攻击键，刷新重试。三份都在原测试场的可移动木桩前。

**[试玩《猫湾捞星记》](https://coolnextai.github.io/game-loop-factory/lab/?work=star-net&play=1)**　按住画圈，松开收网。[首次构建](https://coolnextai.github.io/game-loop-factory/lab/star-net-first.html) · [提示原文](https://coolnextai.github.io/game-loop-factory/lab/?work=star-net&tab=prompt) · [执行命令](https://coolnextai.github.io/game-loop-factory/lab/?work=star-net&tab=cmd) · [源码和改动](https://coolnextai.github.io/game-loop-factory/lab/?work=star-net&tab=files) · [底座回归](docs/31-工厂验收.md#mini-check)。

**[试玩《白浪街·四季街约》](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang-summer&play=1)**　原作者另存修复，已同档走到三个结局。可按 N 领航、E 互动，第一港竣工后按 K 办街约。旧版进度保留，各入口单独存档。[修复要求](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang-summer&tab=prompt) · [命令](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang-summer&tab=cmd) · [实际改动](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang-summer&tab=code&step=57) · [实测](docs/31-工厂验收.md#summer-fix) · [六份独立实现实际复用了什么](docs/31-工厂验收.md#save-ack)

**[保留《白浪街·四季街约》修复前版本，夏信会停画](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang-depth&play=1)**　作者从《第八次出航》继续开发，进度单独保存。N 领航、E 互动，第一座母港竣工后按 K 办街约。[追改原文](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang-depth&tab=prompt) · [命令](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang-depth&tab=cmd) · [代码](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang-depth&tab=code) · [体量和复用实测](docs/31-工厂验收.md#four-seasons)

**[《白浪街》空白创作首稿](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang&play=1)**　[一次构思，六份实现](docs/31-工厂验收.md#design-origin)。按 N 领航，E 挂缆或系泊。[两轮输入](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang&tab=prompt) · [命令与输出](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang&tab=cmd) · [代码差异](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang&tab=code) · [交付源码](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang&tab=files)。[作者续做《第八次出航》](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang-full&play=1)保留首稿另存，V 看街务，G 操缆。[续做命令与差异](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang-full&tab=cmd)。首稿使用了工坊开发和存档服务，没有把共享底座代码打进游戏。已从线上新档跑通三个结局。[复用与体量实测](docs/31-工厂验收.md#blank-measurement) · [同构思目录对照](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang-index&play=1)，按 G 领航，已从新档走到「随鲸远航」。[同构思工程清单对照](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang-imports&play=1)点「引航」，按 E 拖曳和安置。[核对作者实际看到的清单和交付文件](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang-imports&tab=files)。[同构思调用说明对照](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang-api&play=1)点「自动领航」，到建议点按 E 系泊。[该版原作者修复护航画面](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang-repair&play=1)，[首次使用浏览器测试工具的命令](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang-repair&tab=cmd&step=12)。[路径说明对照](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang-locations&play=1)选「开始航行」，点海图领航，E 挂索和停泊。[对照的第一条命令](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang-locations&tab=cmd&step=1)已返回 17 项用法。前五份均从新档走到结局。[工具接入对照](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang-tools&play=1)点左上角任务卡领航，E 挂缆与系泊。作者[查阅二维寻路](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang-tools&tab=cmd&step=5)后自己写路线，主动用[工坊试玩工具验存档](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang-tools&tab=cmd&step=41)。六份都未打入共享游戏源码。第六份的领航会撞礁。[作者另存的修复版](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang-navigation&play=1)可在海图选晚钟渡口前往。[命令和失败记录](https://coolnextai.github.io/game-loop-factory/lab/?work=bailang-navigation&tab=cmd) · [前后对照](docs/31-工厂验收.md#pilot-repair)。新工程[先列参数和用法](docs/31-工厂验收.md#preview-calls)，再列路径。其后新增的[按距离接近](docs/31-工厂验收.md#nav-distance)已独立复测，两版地图各 42 个目标都能进入互动范围。工坊的[隔离浏览器测试与交付检查](docs/31-工厂验收.md#browser-slot)会在同一工作区内依次启动。

**[先构思，再按需查底座](docs/31-工厂验收.md#independent-code)**　隔离开发可以查源码、用例和资源，也可以完全自己写。可选[浏览器试玩工具](docs/31-工厂验收.md#browser-tests)能在隔离页操作、读档和重开。[平面寻路](docs/31-工厂验收.md#planar-nav)可直接用自己的坐标和圆形障碍。[按种子取区间值](docs/31-工厂验收.md#mini-check)能复现位置和大小。作者主动列目录时，开头能看到带行为用例的接口用途和约束，接着是完整源码表。保留原稿、命令、文件差异、入包文件和启动调用。沿用的输入单独标出，命令中途报错也可展开核对。可对照[改造前的审计](docs/37-底座复用审计.md)和[同一视角下哪些能力值得复用](docs/38-同一视角与底座复用.md)。本机打开已有作品，点「修改副本」，可从原稿再改一版。[组合能力与旧作实改记录](docs/31-工厂验收.md#composition) · [《长街入海》修改前](https://coolnextai.github.io/game-loop-factory/lab/?work=city&play=1) · [对照 A](https://coolnextai.github.io/game-loop-factory/lab/?work=city-a&play=1) · [对照 B](https://coolnextai.github.io/game-loop-factory/lab/?work=city-b&play=1)。[从空白创作时会主动用什么](docs/31-工厂验收.md#blank-measurement)。

**《长街入海》原始草稿**　[直接试玩](https://coolnextai.github.io/game-loop-factory/lab/?work=city&play=1) · [两轮提示词](https://coolnextai.github.io/game-loop-factory/lab/?work=city&tab=prompt) · [执行命令](https://coolnextai.github.io/game-loop-factory/lab/?work=city&tab=cmd) · [逐次改动](https://coolnextai.github.io/game-loop-factory/lab/?work=city&tab=code) · [最终源码](https://coolnextai.github.io/game-loop-factory/lab/?work=city&tab=files)。从空白开始，桌面会话自行设计、实现和测试，未人工补写作品。

**让桌面应用独立开发完整游戏**　启动 Docker 和本机工坊，打开[隔离开发](http://127.0.0.1:4781/lab/)。留空让它设计，或写下自己的要求。可以看命令、退出码、每次文件差异和最终源码。新记录里作者实际看过的开发截图，可在同一台电脑上点“截图”展开。工坊只交付副本中的作品，不合并到共享引擎。[环境和验收](docs/31-工厂验收.md#isolated)。

**自由输入和物理**　[试玩《六滴雨的邮局》物理版](https://coolnextai.github.io/game-loop-factory/act/?level=invent-h)，在纸船后方的水面点一下，看波纹抵达后船怎样滑行。创作台能让模型按需查找鼠标、触摸、拖拽、按键、刚体和受力区，自定平面作品的规则、绘图和关卡。[能力范围与实测](docs/31-工厂验收.md#physics)。

**用桌面版从空白开始**　先登录 Codex 桌面版，在仓库运行 `npm run desktop`，打开[本机创作台](http://127.0.0.1:4781/?start=first)。也可以从[在线工坊](https://coolnextai.github.io/game-loop-factory/?start=first)点「连接本机 Codex」。留空点「交给 AI 创作」，数据创作首句只说「从零想一款内容充实、值得长时间玩的完整原创游戏，玩法完全由你决定。」和返回格式。也可写自己的愿望。创作台实时显示原文、模型、推理强度、命令、返回字数、构思、检索与检查。整次自由创作保留在同一条[桌面会话](docs/18-玩法工坊.md#desktop)，存下后仍可回看。使用桌面账号额度，无需另填密钥。旧版[《六滴雨的邮局》](https://coolnextai.github.io/game-loop-factory/act/?level=invent-g)是空白创作的未改草稿。开局按 F 向前推船，按方向台分格移动。原设想的自由落雨和惯性没实现。[首轮原文与实测](docs/31-工厂验收.md#free-desktop)。旧版可试玩[《樱桃上座》](https://coolnextai.github.io/game-loop-factory/act/?level=invent-f)，看准时机跳上勺子，再跳到蛋糕上。也可以试[《早餐连锁反应》](https://coolnextai.github.io/game-loop-factory/act/?level=invent-e)，调整两张蓝牌，敲红牌，看吐司能否入盘。[原始回复与实测](docs/31-工厂验收.md#objects)。上一次的作品是[《咬一座桥》原稿](https://coolnextai.github.io/game-loop-factory/act/?level=invent-d)，选一侧打穿缺口、过桥，搭浮木上岛救援。见[桌面版实测和限制](docs/31-工厂验收.md#desktop)。

**陌生创意试作（未通过）**　《失物夜班》原话生成失败，手动补数据后，作者试玩认为仍是带答题的塔防。两版保留作对照。[《失物夜班》柜台版](https://coolnextai.github.io/game-loop-factory/act/?level=lostfound)在出生点按 F，比较同一件失物的两份口供，选人后点「接」和「交」，关闭面板结算，再布防、开战。可对照[只用蓝图的夜袭版](https://coolnextai.github.io/game-loop-factory/act/?level=nightwatch)。两版补了哪些数据见[试作记录](docs/31-工厂验收.md#fresh-wish)，生成和追改为什么受限见[架构分析与复验](docs/36-自由创作架构.md)。

**今天能做什么**　抽卡、留换、试玩法，从示例开始改，试部件、比两个版本。现有抽卡页用旧的模块卡判断关联。新版玩法卡会从玩法声明里生成，帮人找出怎么融合。选卡直接生成全新游戏仍在计划中。

**从零搭一张图**　在「说个想法 → 从头做一关」选择「捉宠与守城」，说清想去哪里、要在那里做什么、何时回来。模型先设计伙伴怎么应战、入队能做什么、金币怎么花或敌军怎样进攻，再决定区域、连接、栖息地、补给和来敌方向，工坊把它们建成能玩的白模。在线生成需要自己的调用密钥。也可免费用「地形预设」里的山谷、海堤或高地，或「导入蓝图」另建一份作品。试玩后可锁定区域，单改另一处。见[规划、局部修改和复现](docs/18-玩法工坊.md#free-world)。

已有单玩法作品可以在「部件 → 再加玩法」里试组合。打开《沙泉守卫》说“加捉宠”，或打开《风铃原野》说“加塔防”。这两句可直接预览改动，无需密钥。应用后可关掉新增玩法，继续原来的存档。[适用范围和操作](docs/18-玩法工坊.md#再加一种玩法su54)

想让人和伙伴自己守夜，试试“去掉防御设施” → “换成 16 位像素” → “恢复防御设施”。第一句收起塔和路障，最后一句恢复原配置，保留刚选的画风。[连续修改和存档](docs/18-玩法工坊.md#保留守夜单独开关防御设施su55)

在「捉宠与守城」和「详细参数」里可以选特别想保留的体验。第一版和修改预览里打开「试玩前先看」，能看到这版缺了什么、实测试到了哪一步、哪些还要自己玩过才知道。可直接存下试玩。用 `node scripts/plan.mjs --review` 查看工程验收，用 `node scripts/experience-audit.mjs` 离线复查[《雾原守灯》的三版记录](docs/29-范本拆解.md#7-雾原守灯反验su31)。这款游戏本人试玩未通过。

**怎么判断工坊在进步**　[当前优先项和能力表](docs/现在.md)列出每段玩家经历能否生成、追改和复用。按[工厂验收](docs/31-工厂验收.md)回查试样，核对单玩、组合、分别移除一方后的选择，以及新愿望和人工介入。运行 `node scripts/factory-check.mjs` 可以离线检查三份作品的连续修改、重新导入与逐版撤销。

- **来这个仓库干活的 agent（Claude Code、Codex……）**：先读 [CLAUDE.md](CLAUDE.md)（`AGENTS.md` 是同一份）：产品是什么、怎么做、动手前的检查表。
- **现在做到哪、在等什么、该读哪几篇**：[docs/现在.md](docs/现在.md)。它从计划生成，过期了测试就不过。
- 打开[玩法工坊](https://coolnextai.github.io/game-loop-factory/)，抽玩法卡、从示例游戏开始，或者点「说个想法」做一款带伙伴守城的游戏。点部件就能单独试，也可以在聊天里一句句改。改过以后能和原版并排玩、做盲测。详见[平台说明](docs/18-玩法工坊.md)。
- **《末日战役》V08 归航号**　[离线游戏与说明](releases/playfold-v08/) · [制作管线](releases/playfold-v08/Playfold/) · [八版可编辑工程](releases/playfold-v08/Playfold/examples/末日战役.playfold.json) · [独立 Game Quality Bench](releases/playfold-v08/Game-Quality-Bench/)。
- **《末日战役》V06 源码**　[制作管线](releases/playfold-v06/Playfold/从这里开始.md) · [独立 Game Quality Bench](releases/playfold-v06/Game-Quality-Bench/) · [工程、评测数据与复现说明](releases/playfold-v06/)。两套工程都可以单独运行。
- **路线**：做一个游戏的八步（[docs/20 第 1.1 节](docs/20-路线.md)）：起点（抽玩法卡、选示例游戏、或说一句话）→ 玩法 → 部件 → 第一版 → 整局试玩 → 落到部件上改 → 再加玩法 → 存版本；每一步先定“要不要、选哪种”，再调“好不好”。这条路是怎么来的，见 docs/20 第 11 节。新想法怎么加进来、怎么和已有的东西自兼容，见 [docs/24](docs/24-自兼容.md)。

## 工坊由哪些部分组成

| 层 | 是什么 |
|---|---|
| **动作底座** | 白模运行时：移动、战斗、机关、镜头，以及和世界的交互。它是官方的基础模块，不是一款游戏 |
| **地基** | 世界状态和事件、条件和效果、实体和组件、物品、面板、行为、刷怪和局、存档。所有玩法共用（`docs/20` 第 5 节） |
| **玩法** | 玩法决定目标、循环、操作和成长，例如塔防。潜行是手段，首领是遭遇。现行分类见 [docs/28](docs/28-玩法底座.md) |
| **素材与表现** | [白模定义底座](docs/33-成品表现.md#whitebox)，换画风沿用原有的镜头、骨架动作、挂点和判定。试刀、捉宠和守炉可以在[同一个山谷对照画风](docs/33-成品表现.md#drawings)，试动画赛璐璐、墨线漫画、像素 2.5D 和 16 位像素。俯看可单选，见[像素版操作复盘](docs/33-成品表现.md#pixel-play)。可[对照四套角色、装备、图鉴和声音](docs/33-成品表现.md#art-sets)。另选[山谷、海湾、月夜等场景主题](docs/33-成品表现.md#worlds)。新作品默认山谷和原版低多边形。旧作、白模和伙伴装扮锁定保留。花草可在[素材部件](docs/32-素材与表现.md)单独换。 |
| **连续操作的表现** | 第三人称近战默认朝镜头中心出刀。白模和普通作品自带[打击反馈](docs/33-成品表现.md#impact)，剑光跟随武器，命中火花贴着受击者。白模站立和蹲伏时会呼吸，跑动时挥刀会站稳，收招后按住方向键就能接着跑。打开「伙伴」能旋转模型、看技能和培养前后数值、下达指令。画风、伙伴外观、图鉴、攻击方向和演出可以逐项改。见[三段实玩与复查](docs/33-成品表现.md)。工程记录与本人试玩分开 |

一个游戏 = 底座 + 创作者选的玩法 + 一份数据。目标是让模型按愿望写数据，由程序检查，按需用求解器验证已经建模的通关条件。正式产品里不靠 AI 试玩把关。

## 玩法工坊（平台）

在[创作台](https://coolnextai.github.io/game-loop-factory/)点「说个想法」。选「从头做一关」，说说是直接交手，还是想先翻山找伙伴。捉宠和塔防都能单独玩，也能带伙伴一起守。选「从示例改」可以从已有地图开始。在线输入要用自己的调用密钥，现成点子无需密钥。

**暮光营地 · 三夜守灯**　构建平台后打开 `act/?level=twilight`，也可以导入发布目录里的 `twilight.glf.json`。白天可以直接点「开战」，或者按 M 选一条近郊短途。河谷在亮花上起跳收星莓，晶矿用远程武器射金芯取琥珀晶，林地沿脚印击退盗猎者拿雇佣令。发现藏处后走近按 F，选「带收获回营」。按住 Tab 指向武器后松开，或点「武器」选格子再点中央确认。滚轮或再点同一格可选同类装备，长按 B 快换，短按开背包。装备远程武器后按 J 或攻击键瞄准，再按一次发射。对敌可以用 Q 锁定，射出后仍会落空或被挡。

点「元素」或按 U 买卷轴，也可在杉木镇补给商处买。泼水、凝冰、引火、落雷各为 2、4、4、6 金。每次可以买一张或五张，冷却时也可囤货。每种一格最多 99 张，过夜保留。点上半张卡选用，在主角视角朝目标按 F，俯视时点地面。有效落点才用一张。倒水箱、泼油和地阵反应都不花卷轴。

俯视下左键拖动平移，右键拖动调方向和俯仰，滚轮缩放。触屏单指平移，双指同向拖动调角度，捏合缩放。「转视角」可拖动，点一下快转 90°。点「AI 守卫」让主角在附近巡逻，有敌人时用随身武器走射、贴身拔刀，点「停止托管」可留在俯视，「回到主角」直接接手。[操作与验收](docs/31-工厂验收.md#twilight-control)

红旗标出领队。前排会拆拒马和弩塔，侧翼会绕袭，后排弩手会拉弦射击。点敌人集火，利用石头或拒马拦截来箭，波间可在原位补建。布防时看金色路段判断射程。水、冰、火、雷的落点各有图案。 [编队与攻城走查](docs/31-工厂验收.md#twilight-siege)

赶路不再自动收材料。离开主路，在河谷和林地找挂果的灌木，在晶矿和雪岭找岩石旁的金色矿脉。靠近后按 F 或点采集提示。采过的枝叶和矿基会留下，次日补充。战斗掉落可以直接捡，守住营地会收回未捡的战利品。[进场与采集走查](docs/31-工厂验收.md#twilight-entry)

想远行可在地图切到「全部地点」，点地名沿路走，点空地插旗，也可先点「加途经点」。芦湾栈桥末端有货箱，沿路南下到潮火灯塔按 F 点火。也可以翻山进赤石关，从西侧上城墙开军需箱，再到星环观台点火。整备时在已点亮的驿火旁按 F，可带跟随的伙伴往返。过木桥上雪岭，或从北关进哨所取林卫雇佣令。点「伙伴」可切换宠物背包和图鉴。找车夫进杉木镇，靠近柜台直接买卖。白天点「俯视」选位置，再点模型换方案。金色虚线标出射程内的来路，点价格才花钱。升级可用金币或琥珀晶。离营较远时，点「开战」可先引路回营。铁棘王张开棘盾时，用剑、伙伴或火油阵破盾。每次结算回营都存下一个清晨。第三夜后还有商队谢礼和自由守夜。[三夜走查](docs/31-工厂验收.md#twilight) · [支线与大地图](docs/31-工厂验收.md#twilight-side) · [布防与回营](docs/31-工厂验收.md#twilight-watch) · [外圈与改道](docs/31-工厂验收.md#twilight-frontier)

**[工坊主线草稿 · 松岭驿站](https://coolnextai.github.io/game-loop-factory/act/?level=waypost)**　沿着土路跑一趟，靠近阿禾接事，试试穿戴和交付。WASD 移动，F 互动，B 打开背包，M 看地图。收起武器后按住 Q，用滚轮选中动作再按 F。手机用摇杆和屏幕按钮，也能按住「对准」再用另一指点选。这份关卡数据运行在动作底座上，进度独立。

**[试玩《风栖岛·灯港守夜》](https://coolnextai.github.io/game-loop-factory/isle/#harbor)**　白天和小岚一起备战，入夜守住港口信号灯，接回三艘船。第一块缺的蓝晶，花钱买还是去雾狼出没的西崖挖？镇里能买卖、存取、打造、接委托。入夜前可以去灯下主动迎战，打开菜单会暂停。WASD 移动，拖动转向，F 互动，Tab 换目标，G 前往，B 背包，P 伙伴，M 地图，按住 J 攻击，R 翻滚。触屏可点标记或用摇杆。独立试样无需密钥，暂未开放给工坊生成。

[原来的三趟](https://coolnextai.github.io/game-loop-factory/isle/)仍能各自续玩。[风车醒来](https://coolnextai.github.io/game-loop-factory/isle/#mill)去林地和矿坡备料，[林深见鹿](https://coolnextai.github.io/game-loop-factory/isle/#trail)带新伙伴去北峰，[雾灯之夜](https://coolnextai.github.io/game-loop-factory/isle/#watch)从海岸找回灯芯。这三趟可以在结算时点「同岛继续」。灯港单独存档，四份进度都保存在当前浏览器。

**[基础体验怎么选](docs/30-基础体验.md#6-从一趟出门重新选方向)**　对照《幻兽帕鲁》等七款游戏，看看玩家为什么想绕路、开背包、带伙伴出门。旧样例[松风渡](https://coolnextai.github.io/game-loop-factory/walk/)保留作比较，尚未获认可。按 F 接触、B 查看行囊，或直接点屏幕。点「对照」能转动镜头比较新旧血条。无需密钥，不读写你的作品。

**盲玩三组真实作品。** [雾原守灯、折岭寻羽、铜锣擂台](docs/18-玩法工坊.md#2026-12-18-三种愿望的真实复验)可以分别试玩首版和两次追改之后的版本，不用密钥。试着先按图鉴绕山找伙伴，再看学招和多建一座塔怎么选。想玩小场地，就选只守铜锣。

**试两种开局。** 在[从头做一关](https://coolnextai.github.io/game-loop-factory/?start=first)点「晚霞练习场」，按 F 或点「捉住」，看电栗的等级和技能，选跟随、攻击、培养或学跳电。再试「风脊寻踪」，打开「伙伴」看栖息地，在山脊间找会跑的伙伴，打晕后趁它醒来前靠近捉住。只想守城就选「燕尾关」。

**试试新关。** 打开[从头做一关](https://coolnextai.github.io/game-loop-factory/?start=first)，点「赤岩暮钟」。按 F 或点「捉住」带走电栗，点「伙伴」花 30 金学跳电。切到俯视，在红石哨派它驻守，钟前和分水岭各放一座流火铳。开战看看第一群甲虫聚在弯道上的时候会发生什么。点子用预先写好的数据，经过基础检查就能玩。通关、捉宠和十夜模拟按需执行。详见[生成范围和验证](docs/18-玩法工坊.md#34-从头做一关su22a)。

手机上默认展开「试玩」，切到「部件」或「说一句改它」时原来那局还在。游戏上方可以单独试某一夜，切回「继续进度」就回到自己的存档。用「点位置」标记画面，或选「上次失守」把那一波带入下一句话。详见[第一版与试玩现场](docs/18-玩法工坊.md#33-从一个想法到试玩现场su26)。

**带伙伴守城。** [星火兽谷](https://coolnextai.github.io/game-loop-factory/act/?level=beacon)的铃雪团就在身边。按 F 或点「捉住」，打开「伙伴」学落雪阵，切到「俯视」点东岗派它驻守。西岗和谷口各建一座竹弩，再点「开战」。也可以把它召回身边，原来的位置就能建塔。守过第三夜，到紫晶坡再捉巡雷甲。

**只想捉宠。** [风铃原野](https://coolnextai.github.io/game-loop-factory/act/?level=grove)没有守夜倒计时。带铃雪团去赤枫林，试试霜系打炎系。趁对方晕着走近捉住，再去紫晶坡。集齐三种、培养一次后，还能留下来继续玩。[两套玩法的实测和边界](docs/29-范本拆解.md#35-实测与复现)。

**试试两种塔防。** [雪夜驿站](https://coolnextai.github.io/game-loop-factory/act/?level=snowpost)点固定塔位放弩台，升到顶选连射或碎甲。人物三级学会沙漏，能放慢敌群。第四夜到双峡关，可以分守两个谷口，也可以把火力集中在岔路口。[沙泉守卫](https://coolnextai.github.io/game-loop-factory/act/?level=oasis)可以在空地上自由布防，用雷击补刀，第四夜换到盐湖。两款都能花钱升塔、强化人物，或提前叫波赚金。想直接看第二张图，在[创作台](https://coolnextai.github.io/game-loop-factory/)选这个游戏，单独试第四夜。想看强化怎样带过去，从第一夜连续守。

点左上角游戏名，选「另存为我的作品」，就能从当前版本开一份独立的游戏。可在聊天框下方写「创作方向」。改动会先列给你看，选「应用改动」才保存。要换设备，在同一个菜单导出或导入作品文件。文件只带游戏设计，个人进度、对话和密钥留在本机。详见[连续创作和作品文件](docs/18-玩法工坊.md#32-连续创作和作品文件su25)。

平台面向不同玩法。先从一个游戏出发，试玩后在聊天里说出想改的地方。创作台（`platform/src`）是一屏：聊天 | 游戏 | 部件，点部件就在中间试它的展台；制作过程、策划骨架、底座清单、AI 读到的说明收在“给开发者”。聊天和手调共用检查和保存流程。可以指定地图和波次，例如只改盐湖第一波，保留沙泉的敌人和路线。程序检查每张地图的引用，在起始场景试一次移动。通关和可达性按需诊断。能否实际守住另用战斗模拟和试玩验证。示例里的山谷牧场（捉团子兽 + 守羊圈）是第一个只写数据、没为它写代码的游戏（`src/act/levels/ranch.json`、`src/act/design/ranch.json`）。《雪夜驿站》（`snowpost`）是第一人称守线：怪是游戏自己用零件拼的身体（滚的雪滚子、飞的冰蛾、爬的霜壳蟹），守卫是玩家在布防位上花钱摆的（弩台、火盆、木栅），炉火灭了这一夜重来；这些都写成认性质的规则和声明，换个游戏写数据就能用（[docs/18](docs/18-玩法工坊.md) 第 2.4 节）。《沙泉守卫》（`oasis`）是第一个按“玩法”做的游戏：用 `plays: ['td']` 声明塔防，关卡数据决定如何玩。开打前镜头在上面、点空地随处摆东西，敌人一来镜头落回主角下场去打，最后一波首领压阵，还能先潜到敌营偷袭换钱；守住一夜出结算、接着打更难的下一夜（钱带一半，第几夜起多一样能摆的、换新敌人，全是关卡数据）；玩法这一层的声明在 `src/act/plays.js`，为什么这样分（玩法、手段、遭遇、成长）见 [docs/28](docs/28-玩法底座.md)。海盗岛（[docs/22](docs/22-样板关.md)）只是量“好”、找底座缺口的样本，不是平台的内容。

<table>
<tr>
<td width="50%"><img src="docs/img/act/rogue.jpg" alt="肉鸽地牢：试炼之路的首领"></td>
<td width="50%"><img src="docs/img/act/fight.jpg" alt="白模底座：三连击的第三刀"></td>
</tr>
</table>

推到 `main` 时由 GitHub Pages 自动发布，细节见 [docs/18](docs/18-玩法工坊.md)。在本地看：

```bash
node scripts/platform-build.mjs site --serve   # 打开 http://127.0.0.1:4600
```

## 动作底座：白模运行时

一个白方块人在测试场里跑、跳、打。默认用白模看清交互和手感。可以在同一局打开表现层对照，换回白模继续调试。

**白模训练场**　在运行时打开 `?level=gym`。原有的地形、战斗、机关等十个区继续开放。点「看联合演示」或直接进 `?level=yard&demo=1`，看收服、派驻、搬石、布弩、购买卷轴和地阵如何一起守路。第一波看石头两侧的脚印、水面结冰和弩臂转向。俯视开战保留镜头，点「看标塔」回到守点上空。随时点「我来操作」接手，第一波结束也会交给你。点「分项练习」或进 `?level=yard&lessons=1`，还可单练推搬、倒水泼油、旋转拒马、切换武器和箱包存取。换练习会重开白模场地，不写入作品存档。

- **移动**：走、跑、冲刺、蹲、跳、翻越、扒边、攀墙、蹚水、游泳、潜水（憋气 8 秒）、滑坡、站在移动平台上跟着走；跑得快时按蹲能滑出去。陡坡上按住上坡方向，接触坡面时点跳跃可以逐次跳上去。滑落被挡时能横移或跳离。
- **钩索**：什么都能钩（深色的面除外）。按住瞄准，松开射出，拉的途中随时能松手，速度留着，能接跳、空中劈、再钩下一处。
- **镜头**：自由第三人称，碰到墙自动拉近。
- **战斗**：三连击、蓄力重击、冲刺斩、跳劈、翻滚（带着当前速度）、格挡和弹开、锁定和换目标、收刀拔刀。四种敌人加一个首领（半血会发怒），同时最多两个对你出招。打倒的敌人不会自己回来。
- **动作**：骨骼白模，动作来自 CC0 动画库。出手的时机对齐动画里挥得最快的那一刻，受击按挨打的方向反应，脚贴着坡面和台阶。还有一个动作台，能把每个动作慢放、分解成一排、换角度看。
- **机关和地牢**：门、钥匙、开关、压板、推箱、可破坏的墙、存档点、终点、会说话给东西的人物、碑文。一座地牢写成一份小小的说明（房间和连接），程序检查它、证明它能通关而且每道锁都绕不过去，然后搭出来，再让测试玩家照着路线真走一遍。
- **修改器和选卡**：卡就是修改器，改主角或敌人的参数，比如羽落、月面、二段跳、重手。可以叠加，拿掉就还原。以后的装备、药水、区域效果都用这一套（`docs/19`）。
- **能力表**：角色实际能上多高的台阶、跳多远、翻多高的墙、刀够多远，都是真跑出来的（`src/act/abilities.json`）。生成关卡按它来，在生成时就保证走得通。
- **测试场**：每种原子能力一块地方、一项测试，只用来证明这些能力能这样做、能拼在一起用，生成不依赖它。

钩索、水、人物、机关都是**底座能力**：每个游戏按需要开或不开，由模型按愿望决定。它们不是"玩法"。

需要 Node ≥ 22.13：

```bash
git clone https://github.com/Coolnextai/game-loop-factory.git && cd game-loop-factory
npm install
node bin/glf.js act           # 打开 http://127.0.0.1:4500 ，不需要 key
node bin/glf.js act check     # 按需完整回归，已含 npm test、能力表、打包、页面检查和姿势图
```

- **键盘鼠标**：WASD 走，空格跳，Shift 冲刺，C 蹲，J 或左键攻击，K 或右键格挡（拿弓时：按住右键举弓，按住左键拉，松手射），L 翻滚，Q 锁定，按住 X 瞄准钩索，F 说话或选卡，R 回到开头，H 看全部按键。手柄和手机触屏也能玩。
- **用到的开源**：物理用 Rapier，画面用 three.js，动作片段来自 Quaternius 通用动画库第 1、2 版（CC0）。角色控制、战斗、动画器、动作台、机关、求解器、测试场都是这个项目自己写的。

### 暮光营地试玩

安装依赖后，在仓库根目录构建到一个空目录。这个版本使用同一份山谷地图和战斗数据，进入演练会保留原营地。

```bash
node bin/glf.js act bundle .local-camp/act
node scripts/daybreak.mjs .local-camp
python3 -m http.server 8095 --bind 127.0.0.1 --directory .local-camp
```

打开 [暮光营地](http://127.0.0.1:8095/act/?level=twilight)，走到营火旁打开整备，点「沙盘演练」。选好夜次和攻势后可试两边。进攻时拖队旗移阵，拖兵种在队内挪位，点「分队」再点空地拆出一队，点工事指定首攻。守方在交战中点「截击」选择来敌。详见[战场操作与复查](docs/31-工厂验收.md)第 8.5.22、8.5.27 节。

## 给开发者

- 用 `node scripts/play-audit.mjs` 重放一次探索、收服和驻守。也可以在后面加导出的 `.glf.json` 文件，查看这个游戏的开场、展台和创作能力。[怎样解读这些观察](docs/29-范本拆解.md)。
- **接手先看** [CLAUDE.md](CLAUDE.md)（方法、检查表、规矩），它会带你去 [docs/现在.md](docs/现在.md) 和 `node scripts/plan.mjs`。
- **开发中**按影响选测。单个文件用 `node --test test/文件名.test.js`，跨局成长用 `npm run test:growth`，翻滚动作用 `npm run test:roll`。更多例子见 [docs/14 第 11 节](docs/14-白模运行时.md#11-怎么接着做)。
- **先交线上试玩**。构建与引用正常、场景可见且能操作，保留旧进度就发草稿直链。专项按反馈或风险选，完整回归按需二选一，底座用 `node bin/glf.js act check`（含主线），其他用 `npm test`。存档兼容按需用 `npm run test:archive`。
  - 在 macOS 上，若旧示例报 `realpathSync` 读取被拒绝，用 `TMPDIR="$(cd "${TMPDIR:-/tmp}" && pwd -P)" npm run test:archive`。这样临时文件的路径和子进程允许读取的路径一致，不必扩大权限。若只在全局安装了 Playwright，可在同一个命令的 `npm run` 前加 `NODE_PATH="$(npm root -g)"`，一并检查浏览器与离线模拟的结果。
- **一个系统怎样才算做完**：见 `docs/20` 第 6.3 节，包括数据格式、运行时、面板、无头测试、平台演示、教给模型、10 句愿望试跑、人试玩。

## 目录

```
src/act/                   主线：动作底座（白模运行时：物理、角色、战斗、骨骼白模和动画、镜头、机关）、地基
                           （世界状态、条件和效果、物品、面板、感知、摆设目录、卡关检查）、玩法模块（mods/：夜袭、
                           守城、捉精灵、选卡、投资建房、人物、钩索、潮水……）、关卡（levels/：海盗岛、测试场、营地、地牢）
src/act/specgen.js         一句话 → 地牢说明的提示词和检查，平台和脚本共用
platform/                  玩法工坊的创作台（React，`platform/src`；`scripts/platform-build.mjs` 打包，见 docs/18）
scripts/                   打包、页面检查、截图、无浏览器画图、计划表；platform-build.mjs 拼出平台网站
docs/                      路线和设计文档；docs/data/ 是试验数据和对照表；docs/reference/ 是人提供的参考资料
test/                      主线的测试（npm test）
bin/glf.js                 命令行：glf act … 是主线，别的命令转给存档里的 archive/bin/glf.js
archive/                   存档：模型写规则代码那条路（许愿、评测、迭代、基准、旧引擎、范例、模板），保持原来的结构，
                           命令照样能用，测试用 npm run test:archive 跑
```

## 文档

哪些现行、哪些是历史，见 [docs/现在.md](docs/现在.md)（从计划生成，每篇文档都必须归类，否则测试不过）。

## 许可

- 代码：Apache-2.0，全文见 [LICENSE](LICENSE)。
- three.js 为 MIT，Rapier（`@dimforge/rapier3d-compat`）为 Apache-2.0，随构建一起分发。
- 动作片段（`src/act/anim/ual.json`）取自 Quaternius 的 Universal Animation Library 1 和 2，CC0 1.0。
- `archive/examples/wishes` 里的游戏内容由模型生成，随仓库一起提供。
