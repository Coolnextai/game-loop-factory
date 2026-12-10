# Game Loop Factory（glf）：许愿玩游戏

说一句想玩什么，模型写出这个世界的规则、地形和全部游戏代码，引擎把它跑成浏览器里的 3D 游戏；再说一句，就改它。

![许愿网页：左边许愿、列出自己的游戏和范例，右边在玩模型做的《冰潮送热》](docs/img/showcase/wish-page-play.jpg)

**不用 key，先玩范例**（需要 Node ≥ 22.13）：

```bash
git clone https://github.com/JunyeZzzz/game-loop-factory.git && cd game-loop-factory
npm install
node bin/glf.js serve        # 打开 http://127.0.0.1:4400 ，点左下角的"范例"
```

## 范例：一句话做出来的游戏

下面四个游戏都是 DeepSeek 从一句话做出来的：设计书、世界蓝图和 1200\~2000 行规则代码都由模型写成，原样放在 [examples/wishes](examples/wishes/)。每个都附了生成时的每一步，以及我只看屏幕试玩的报告，问题照实写，没有替模型修过。

<table>
<tr>
<td width="50%" valign="top">
<a href="examples/wishes/bingchao/"><img src="docs/img/showcase/bingchao.jpg" alt="冰潮送热"></a>
<p><b><a href="examples/wishes/bingchao/">《冰潮送热》</a></b>　开放世界 · 960 × 960 米</p>
<p>愿望：<i>地表冻成冰原，木星越来越近，要在暴风雪里把燃料送到熄火的行星发动机</i></p>
<p>木星每 95 秒把冰原撕开一条涌着温盐水的缝，35 秒后冻死；风一直在刮走你背着的热；化开的水又冻成蓝冰，路造得出来，也会自己消失。</p>
<p><sub>5 次调用 · 11.9 分钟 · ¥0.80</sub></p>
</td>
<td width="50%" valign="top">
<a href="examples/wishes/baolu/"><img src="docs/img/showcase/baolu.jpg" alt="孢路"></a>
<p><b><a href="examples/wishes/baolu/">《孢路》</a></b>　开放世界 · 960 × 960 米</p>
<p>愿望：<i>巨型蘑菇森林，孢子随风飘，落到哪里就长出新的路</i></p>
<p>风把孢子吹到哪里，哪里就长出一朵能站的伞，几分钟后塌成腐土；你撒的孢子既是桥也是诱饵；脚步沿菌毯发出回声，缠丝蛛循声而来。</p>
<p><sub>5 次调用 · 15.6 分钟 · ¥1.00</sub></p>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="examples/wishes/shahai/"><img src="docs/img/showcase/shahai.jpg" alt="刹海"></a>
<p><b><a href="examples/wishes/shahai/">《刹海》</a></b>　3D 动作冒险</p>
<p>愿望：<i>流浪地球</i></p>
<p>行星发动机把自转拨成了四档：转得越快，海越往赤道堆。每拨一档，各片盆地换一个水位，浪头能把人托上 22 米高的墙，退水后露出的盐壳一踩就塌。</p>
<p><sub>4 次调用 · 14.9 分钟 · ¥0.77</sub></p>
</td>
<td width="50%" valign="top">
<a href="examples/wishes/huoliu/"><img src="docs/img/showcase/huoliu.jpg" alt="活流：烛龙补燃"></a>
<p><b><a href="examples/wishes/huoliu/">《活流：烛龙补燃》</a></b>　3D 动作冒险</p>
<p>愿望：<i>和《冰潮送热》同一句</i></p>
<p>燃料只有在你不停移动时才是液态，停下 6 秒就冻实；三条风道每 30 秒换向；木星的影子一次比一次长，长到 30 秒，太阳就被吞掉。</p>
<p><sub>6 次调用 · 35.0 分钟 · ¥1.09</sub></p>
</td>
</tr>
</table>

开放世界的游戏，每个都是一公里见方，几十个可去的地方，没有任务清单。下面是《冰潮送热》《孢路》和手写对照《燎原》的地图（就是网页"地图"页签里的那张）：

| 冰潮送热 | 孢路 | 燎原（手写） |
|---|---|---|
| ![冰潮送热的地图](docs/img/showcase/bingchao-map.jpg) | ![孢路的地图](docs/img/showcase/baolu-map.jpg) | ![燎原的地图](docs/img/showcase/liaoyuan-map.jpg) |

还有两类例子：

- 《燎原》：一座一公里宽的干草岛，火是唯一的工具。它是手写的，生成规则代码时拿来给模型看格式（提示里写明不许照搬）。
- [examples/phase0](examples/phase0/)：第一阶段用 10 句话做出的 10 个 2D 网格小游戏。

## 网页上能看什么

每个游戏有四个页签：

- **玩**；
- **设计**：模型写的设计书，以及检查实测出来的数；
- **地图**：整个世界的俯视图；
- **过程**：每一步做了什么、模型用了多久、花了多少钱，没通过的原因用中文写出。

自己许愿做的游戏和范例都一样有这四页。

| 设计 | 过程 |
|---|---|
| ![设计页签：一句话、世界规则、动作、组合、资源、群落、地方……和自动检查量到的数](docs/img/showcase/wish-page-design.jpg) | ![过程页签：每一步、模型用时和花费，第一次没做成和重试都在](docs/img/showcase/wish-page-log.jpg) |

## 它是怎么做出来的

```mermaid
flowchart LR
  W["一句愿望"] --> D["设计<br>审稿做换皮检查"] --> S["世界蓝图"] --> C["规则代码"] --> P["构建，沙箱里试玩、检查，<br>浏览器里再开一次"] --> OK["可以玩 v1"]
  P -- "没通过：把问题写回去，重写" --> C
```

| 部分 | 谁写的 |
|---|---|
| 每个游戏的设计书、世界蓝图、规则代码（`logic.js`，1000\~2000 行） | 模型，每个愿望现写（现在用的是 DeepSeek） |
| 引擎（地形、物理、确定性）、画面（Three.js、HUD、罗盘、地图、手记）、各项检查、整条流水线 | 固定的，就是这个仓库 |

- **这是一条固定的流水线，不是会自己用工具的 agent。** 模型不调用工具，每一步按 JSON 交回一整个文件。每一步最多试 3 次，没通过的原因写进下一次的提示。
- **"换皮检查"**：另开一次模型调用，问"把题材换掉，这个玩法还成立吗"，防止又做成"走到几个点、做一件事"的任务清单。
- **模型自己不玩。** 在沙箱里玩的是检查程序，它会量这些：
  - 每块地走不走得到，最近的地方离多远，站在哪都看不看得见地标；
  - 放着不动 5 分钟，世界会不会自己变；
  - 乱按会不会崩，会不会连着死；
  - 每个动作用不用得上，设计里说的技巧时机准不准。

  最后再在真浏览器里打开一次。

## 现在能做到什么程度（2026-12-10）

- **能用**：设一个 DeepSeek key，就能许愿、生成、在浏览器里玩、再许愿改它。
- **主角有身体了**（引擎 0.4.0，[docs/11](docs/11-主角套件.md)）：跑、跳、攀爬、游泳，轻击连段、蓄力重击、翻滚、格挡弹开，五类兵器、护甲、饰物、吃的、背包，四类会前摇的敌人。新生成的开放世界都在这套身体上写规则。
- **开放世界**：真跑过 3 次，2 次一次做成，1 次失败后重试做成。每次 12\~25 分钟、¥0.8\~1.4（[docs/09 第 7 节](docs/09-开放世界家族.md#7-实测deepseek-flash2026-12-09)）。
- **3D 动作冒险**：开发过程中真跑过三十多次，大约三分之二做成；这期间流程一直在改（[docs/08](docs/08-3D动作冒险家族.md)）。
- **做成不等于好玩**：做成的游戏都能跑、都过了检查，但新手常会卡住：
  - 要按住的键没说清楚；
  - 东西长得分不出来；
  - 主线能绕开核心规则；
  - 走着走着被墙挡住；
  - 没有结局。

  这些都写在各个范例的说明里。能补的检查一项项在补；下一步在考虑让一个会用工具的 agent 自己试玩、自己修。
- **只在 DeepSeek 上真跑过。** `--provider anthropic`（Claude API）和 `--provider claude-cli` 照文档写好了，但只用模拟提供方测过。
- 不设 key 时，`--fake` 也能走完整个流程，但不管许什么愿，答案都是《燎原》。

## 许愿：快速开始

```bash
npm install && npm link                      # 之后可以直接用 glf
export DEEPSEEK_API_KEY=sk-...               # 你自己的 DeepSeek key
glf doctor                                   # 检查 Node、git、Playwright、key 和余额
glf serve                                    # http://127.0.0.1:4400 许愿网页：许愿、看进度、玩、看设计和地图、再许愿改它
glf wish "沙漠下面的古代水渠，要让水重新流起来"   # 或者用命令行许愿
glf wish revise <愿望id> "守卫慢一点"
glf wishes
glf serve --fake                             # 不调模型，用《燎原》当答案，离线看流程
```

- 浏览器检查需要 Playwright（`npm i -D playwright && npx playwright install chromium`）；没装会自动跳过这一项。
- 需要走 HTTP(S) 代理的机器，运行前设 `NODE_USE_ENV_PROXY=1`。
- 没有 key 就许愿，会马上用中文说明缺什么、去哪设置，不会白等。

三种游戏（网页上选，命令行用 `--family`）：

- **开放世界**（`openworld`，默认）：约一公里见方的大世界。这个愿望自己的规则跑遍全图（天气、会蔓延的东西、有作息的生物），十几到几十个可去的地方，远处看得见的地标，能改变能力的发现物；主角能打、能穿戴、会被打倒；没有任务清单，最多一个远处的目标。见 [docs/09](docs/09-开放世界家族.md)。
- **3D 动作冒险**（`adventure3d`）：一个小型 3D 世界，第三人称。每个愿望有自己的一套动作、组合、资源、生物、互动和目标，按一个 18 条的原则库设计，不照搬任何一款游戏的功能。见 [docs/08](docs/08-3D动作冒险家族.md)。
- **网格小游戏**（`grid`）：俯视角网格上的实时小游戏。

## 给开发者

- 每个愿望生成的游戏都是一个 git 项目，每个版本打一个 `wish/vN` 标签，放在 `~/.glf/wishes/<愿望id>/project`。工程结构见 [docs/07](docs/07-许愿：工程结构.md)。
- glf 最早是一个"改进器 → 生成器 → 评测器 → 判定"的自动迭代循环，用在网格小游戏上；它也能在 Claude Code / Codex 里通过 MCP 驱动。这部分和全部命令见 [docs/10](docs/10-开发者循环与MCP.md)。
- `npm test`：全部离线测试，不需要 key，约两分钟。

## 目录

```
bin/glf.js                 命令行
examples/wishes/           模型从一句话做出来的游戏（范例），各附生成记录和试玩报告
examples/phase0/           第一阶段的 10 个网格小游戏
src/wish/                  许愿服务：排队、版本（wish/vN）、事件；范例的读取和构建
src/web/                   许愿网页服务器和玩家页面（玩 / 设计 / 地图 / 过程）
src/families/openworld/    开放世界家族：提示词、蓝图检查、大小/可达/密度/地平线测量、沙箱试玩、手写范例《燎原》
src/families/adventure3d/  3D 动作冒险家族；引擎底座和画面外壳两个家族共用
src/families/grid/         网格小游戏家族
src/providers/             DeepSeek / Claude API / Claude CLI / 模拟
src/producer/ src/improver/ src/generator/ src/evaluator/ src/rating/ src/report/ src/mcp/
                           开发者循环：制作人、改进器、构建、冻结的评测器、评分、报告、MCP 服务器
templates/                 开发者循环的两个原创模板：火花信使、影子窃贼
scripts/                   改进器对比实验；play.cjs 一条条命令试玩并截图；mcp-agent.mjs 最小 MCP agent
docs/                      方案与工程文档；docs/reference/ 是人提供的参考资料
test/                      测试
```

## 文档

- [07 许愿：工程结构](docs/07-许愿：工程结构.md)：一句话 → 能玩的游戏 → 再一句改它。分层、数据流、磁盘布局、接口、还空着的部分。
- [08 3D 动作冒险家族](docs/08-3D动作冒险家族.md)：原则库、引擎底座、分阶段生成、检查门、真实模型的实测和新手试玩报告。
- [09 开放世界家族](docs/09-开放世界家族.md)：大世界蓝图、没有任务清单的设计、各项检查、实测和试玩。
- [11 主角套件](docs/11-主角套件.md)：主角的身体、动作、装备和战斗；生成流程怎么用它；真实许愿和还没做的。
- [12 越许越大的一个世界](docs/12-越许越大的一个世界.md)（设计稿）：基础世界加一层层叠上去，每层只写新增的部分，旧的不动、回归检查；要人定的问题。
- [10 开发者循环、MCP 和全部命令](docs/10-开发者循环与MCP.md)
- [06 生成器方案](docs/06-生成器方案.md)：从一句话到能调的游戏；第 10 节是第一阶段的实测。
- [05 素材与动作，以及做 3A 要什么](docs/05-素材与动作，以及做3A要什么.md)
- [01 产品形态与使用方式](docs/01-产品形态与使用方式.md) · [02 工程施工组织设计](docs/02-工程施工组织设计.md) · [03 里程碑与验收标准](docs/03-里程碑与验收标准.md) · [04 风险登记册](docs/04-风险登记册.md)
- [契约](docs/contracts.md) · [交接笔记](docs/HANDOFF.md) · [参考资料](docs/reference/)（人提供的玩法实现手册，原样保存）

## 许可

- 代码：Apache-2.0，全文见 [LICENSE](LICENSE)。
- three.js 为 MIT，随构建一起分发，清单里有记录。
- `examples/wishes` 里的游戏内容由模型生成，随仓库一起提供。
