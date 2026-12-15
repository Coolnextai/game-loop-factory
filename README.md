# Game Loop Factory（glf）：玩法工坊

在一个动作冒险底座上融合各种玩法。说一句话，就得到一个能在浏览器里玩的游戏；再在聊天里一句句改，把它改好。

- **来这个仓库干活的 agent（Claude Code、Codex……）**：先读 [CLAUDE.md](CLAUDE.md)（`AGENTS.md` 是同一份）：产品是什么、怎么做、动手前的检查表。
- **现在做到哪、在等什么、该读哪几篇**：[docs/现在.md](docs/现在.md)。它从计划生成，过期了测试就不过。
- **平台**：https://coolnextai.github.io/game-loop-factory/ ，打开就是创作台：说一句话改游戏、配置、看底座、并排玩两版、盲测；每种玩法也能单独玩（列表在 `src/act/tries.js`）。怎么做的见 [docs/18](docs/18-玩法工坊.md)。
- **《末日战役》V08 归航号**　[离线游戏与说明](releases/playfold-v08/) · [制作管线](releases/playfold-v08/Playfold/) · [八版可编辑工程](releases/playfold-v08/Playfold/examples/末日战役.playfold.json) · [独立 Game Quality Bench](releases/playfold-v08/Game-Quality-Bench/)。
- **《末日战役》V06 源码**　[制作管线](releases/playfold-v06/Playfold/从这里开始.md) · [独立 Game Quality Bench](releases/playfold-v06/Game-Quality-Bench/) · [工程、评测数据与复现说明](releases/playfold-v06/)。两套工程都可以单独运行。
- **路线**：[docs/20 路线](docs/20-路线.md)。从玩家想玩的游戏往下拆，先建地基，再一个个融合玩法；这条路是怎么来的，见它的第 11 节。新想法怎么加进来、怎么和已有的东西自兼容，见 [docs/24](docs/24-自兼容.md)。

## 三层

| 层 | 是什么 |
|---|---|
| **动作底座** | 白模运行时：移动、战斗、机关、镜头，以及和世界的交互。它是官方的基础模块，不是一款游戏 |
| **地基** | 世界状态和事件、条件和效果、实体和组件、物品、面板、行为、刷怪和局、存档。所有玩法共用（`docs/20` 第 5 节） |
| **玩法** | 肉鸽选卡、营地商店悬赏、夜袭（搜打撤）、守城、捉精灵、首领战、投资建房…… |

一个游戏 = 底座 + 一两个玩法 + 一份数据。数据由模型按愿望来写，程序负责检查、证明能通关，再把它搭出来。正式产品里不靠 AI 试玩把关。

## 玩法工坊（平台）

任何人说一句话得到一个游戏，在聊天里一句句改好；平台是给任何玩法的游戏用的。创作台（`platform/src`）的页：创作台画布、策划骨架、配置、底座、试玩、两版对比和盲测、记录。改游戏只有一条路：模型读组件自己声明的“给 AI 的说明”写改动，程序检查、求解器证明打得完才存；配置页只放开人常调的几样。创作台默认打开的是山谷牧场（捉团子兽 + 守羊圈）：第一个只写数据、没为它写代码的游戏（`src/act/levels/ranch.json`、`src/act/design/ranch.json`）。海盗岛（[docs/22](docs/22-样板关.md)）只是量“好”、找底座缺口的样本，不是平台的内容。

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

一个白方块人在测试场里跑、跳、打。故意不用任何美术素材和特效，先把手感和"人和世界怎么交互"做对。

- **移动**：走、跑、冲刺、蹲、跳、翻越、扒边、攀墙、蹚水、游泳、潜水（憋气 8 秒）、滑坡、站在移动平台上跟着走；跑得快时按蹲能滑出去。有惯性和分量，但第一步很快。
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
node bin/glf.js act check     # 改完以后跑一遍：测试、能力表、打包、手机和桌面页面检查
```

- **键盘鼠标**：WASD 走，空格跳，Shift 冲刺，C 蹲，J 或左键攻击，K 或右键格挡，L 翻滚，Q 锁定，按住 X 瞄准钩索，F 说话或选卡，R 回到开头，H 看全部按键。手柄和手机触屏也能玩。
- **用到的开源**：物理用 Rapier，画面用 three.js，动作片段来自 Quaternius 通用动画库第 1、2 版（CC0）。角色控制、战斗、动画器、动作台、机关、求解器、测试场都是这个项目自己写的。

## 给开发者

- **接手先看** [CLAUDE.md](CLAUDE.md)（方法、检查表、规矩），它会带你去 [docs/现在.md](docs/现在.md) 和 `node scripts/plan.mjs`。
- **改底座**：怎么接着改、检查、发布，见 [docs/14](docs/14-白模运行时.md) 第 11 节。改完跑 `node bin/glf.js act check`。
- **测试**：`npm test` 跑主线，`npm run test:archive` 跑存档那条路，全部离线，不需要 key。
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
