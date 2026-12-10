# Game Loop Factory（glf）：许愿玩游戏

说一句想玩什么，得到一个能在浏览器里玩的 3D 游戏；再说一句，就改它。工程结构见 [docs/07](docs/07-许愿：工程结构.md)。

## 现在能用到什么程度（2026-12-10）

- **能用**：装好 Node ≥ 22.13，设一个 DeepSeek key，就能许愿、生成、在浏览器里玩。实测两个愿望（[docs/09](docs/09-开放世界家族.md#7-实测deepseek-flash2026-12-09)）：一个一次成功，约 15 分钟、¥1；另一个第一次失败，重试成功，两次合计约 37 分钟、¥2.1。
- **每局的游戏规则代码是模型写的**（现在是 DeepSeek），引擎、画面和检查是固定的。模型写完不会自己去玩：游戏都能跑、都过了自动检查，但新手常会遇到看不懂的地方（消息刷屏、要按住的键没说、走着走着被墙挡住）。这些问题和修了哪些见 docs/09。
- **只在 DeepSeek 上真跑过**。`--provider anthropic`（Claude API）和 `--provider claude-cli` 照文档写了，但只用模拟提供方测过。
- 不设 key 也能离线看流程（`--fake`），但不管许什么愿，都拿范例游戏《燎原》当答案。

## 许愿：快速开始

```bash
git clone https://github.com/JunyeZzzz/game-loop-factory.git && cd game-loop-factory
npm install && npm link                      # 之后可以直接用 glf
export DEEPSEEK_API_KEY=sk-...               # 你自己的 DeepSeek key
glf doctor                                   # 检查 Node、git、Playwright、key 和余额
glf serve                                    # http://127.0.0.1:4400 许愿网页：许愿、看进度、玩、看设计和地图、再许愿改它
glf wish "沙漠下面的古代水渠，要让水重新流起来"   # 或者用命令行许愿
glf wish revise <愿望id> "守卫慢一点"
glf wishes
glf serve --fake                             # 不调模型，用范例游戏当答案，离线看流程
```

- 浏览器检查需要 Playwright（`npm i -D playwright && npx playwright install chromium`）；没装会自动跳过这一项。
- 需要走 HTTP(S) 代理的机器，运行前设 `NODE_USE_ENV_PROXY=1`。

三个家族：

- **开放世界**（`openworld`，默认）：每个愿望生成一个约一公里见方的大世界：这个愿望自己的规则跑遍全图（天气、会蔓延的东西、有作息的生物），十几到几十个可去的地方、远处看得见的地标、改变能力的发现物，没有任务清单，最多一个远处的目标。模型写几十行世界蓝图，引擎展开；检查门量大小、可达、地方密度、地标是否在视线内、放着不动世界会不会自己变、漫游的人找不找得到地方。见 [docs/09](docs/09-开放世界家族.md)。
- **3D 动作冒险**（`adventure3d`）：每个愿望生成一套自己的动作冒险体系（动作、组合、资源、角色、交互、世界反应、成长、目标）和一个小型 3D 世界，第三人称。不搬塞尔达、GTA 的功能，而是按一个 18 条的原则库设计，分“设计 → 世界 → 规则”三步生成，每步都有检查和回喂，最后在沙箱里用移动探针、可达性、随机玩家、确定性和浏览器检查。见 [docs/08](docs/08-3D动作冒险家族.md)。
- **网格小游戏**（`grid`，`--family grid`）：俯视角网格上的实时小游戏。

每个愿望生成的游戏也是一个 git 项目；网格家族的游戏能直接用下面的开发者命令（评测、循环、判定）。

## 开发者循环（最早的部分：网格小游戏）

把"改进器 → 生成器 → 评测器 → 判定"这个自动迭代循环用在网页游戏上的工具。
M0 实现的是架构图里**玩法列**的最小闭环：改参数、构建、让试玩 AI 玩、用配对种子判定、被接受的版本自动成为 git 提交。

- 不需要任何 API key 就能跑完整循环（规则改进器）。
- 有 API key 时可以用大模型当改进器（`--improver llm`）：DeepSeek（已在真实 API 上验证）或 Claude。
- 评测器在运行中冻结，改进器只能看到汇总数字；候选代码在权限受限的子进程里运行。
- 两个原创模板：火花信使（躲避、收集）和影子窃贼（潜行），共用同一个评测器、试玩 AI 和判定。
- 能在 Claude Code / Codex 里用一句中文驱动（MCP）；agent 自己改的代码也交给同一个判定。
- 实测（DeepSeek，2026-12-08）：大模型改进器 8 次运行中 7 次在 2~8 轮内达成全部体验目标，每次花费 ¥0.02~0.4；规则改进器 20 轮未达成。详见 [docs/03](docs/03-里程碑与验收标准.md#第-11-条验收记录deepseek-真实-api2026-12-08)。

### 快速开始

```bash
npm install
npm test                                     # 113 项测试
node bin/glf.js doctor                       # 环境检查（Node ≥ 22.13、git、可选 Playwright）
node bin/glf.js init ~/sc && cd ~/sc         # 从模板新建项目（自带 git 仓库；--template shadow-heist 换潜行模板）
node <本仓库>/bin/glf.js eval                # 当前版本离目标多远
node <本仓库>/bin/glf.js loop --iterations 40 --browser
node <本仓库>/bin/glf.js report              # 打印 HTML 报告路径
node <本仓库>/bin/glf.js play                # http://127.0.0.1:5180 试玩，玩完一局弹出问卷，答案记为真人评分
node <本仓库>/bin/glf.js status              # 一屏看全：当前版本、有没有未提交的修改、循环、评分、目标达成情况
```

命令行输出和 HTML 报告都是中文：体验目标用 `brief.md` 里的原话，参数用 `params.schema.json` 里的 `label`，以帧为单位的值同时给出秒数。

在本仓库目录执行一次 `npm link` 后，可以直接用 `glf`。浏览器检查需要 Playwright：`npm i -D playwright && npx playwright install chromium`。

### 用大模型当改进器

```bash
# DeepSeek（人民币计费；只设了这个 key 时默认用它）
export DEEPSEEK_API_KEY=sk-...
glf doctor                                           # 确认 key 可用并显示余额
glf loop --improver llm --budget 2                   # deepseek-flash，effort high，上限 ¥2
glf loop --improver llm --model deepseek-v4-pro --budget 5
glf codegen "无人机追击 3 秒后停顿 20 帧" --budget 1   # 实验：让模型改规则代码

# Claude（美元计费）
ant auth login            # 或 export ANTHROPIC_API_KEY=...
glf loop --improver llm --provider anthropic --budget 2   # 默认 claude-opus-5-5，effort medium

# 实验：用本机已登录的 Claude Code CLI
glf loop --improver llm --provider claude-cli
```

- 需要走 HTTP(S) 代理的机器，运行前设 `NODE_USE_ENV_PROXY=1`。
- DeepSeek 的计费、对账、JSON 模式等细节见 [docs/01](docs/01-产品形态与使用方式.md#deepseek-接入说明)。
- Claude 默认开启服务端拒答回退（`fallbacks: "default"`）：遇到策略性拒答时，同一次调用内自动换回退模型重试。

## 在 Claude Code / Codex 里用（MCP）

`glf mcp` 是一个 MCP 服务器（stdio），绑定**一个**游戏项目。你在 Claude Code 或 Codex 里用中文说要什么，agent 调 glf 的工具：评测、跑循环、读报告，也可以自己改游戏代码再交给 glf 判定。

**Claude Code**（在你的游戏项目目录里）：

```bash
claude mcp add glf -- node /绝对路径/game-loop-factory/bin/glf.js mcp --project /绝对路径/my-game
```

或者把下面这段写进游戏项目的 `.mcp.json`（团队共享）。key 不写进文件，用 `${...}` 从你的 shell 环境里取：

```json
{
  "mcpServers": {
    "glf": {
      "command": "node",
      "args": ["/绝对路径/game-loop-factory/bin/glf.js", "mcp", "--project", "/绝对路径/my-game"],
      "env": { "DEEPSEEK_API_KEY": "${DEEPSEEK_API_KEY}" }
    }
  }
}
```

不写 `--project` 时，glf 用 Claude Code 给的 `CLAUDE_PROJECT_DIR`，再没有就用当前目录。

**Codex**（`~/.codex/config.toml`）：

```toml
[mcp_servers.glf]
command = "node"
args = ["/绝对路径/game-loop-factory/bin/glf.js", "mcp", "--project", "/绝对路径/my-game"]
env_vars = ["DEEPSEEK_API_KEY"]   # 把这个变量从你的环境转给 glf，不写进文件
tool_timeout_sec = 300            # 判定改动可能要几十秒，默认 60 秒偏紧
```

工具：

| 工具 | 作用 |
|---|---|
| `glf_status` | 当前参数和区间、锁定项、brief、已接受版本数、有没有循环在跑、最近一次运行的结果 |
| `glf_eval` | 在开发种子上评测当前版本：每个体验目标、护栏、损失。**不提供留出种子评测** |
| `glf_loop_start` | 后台启动循环，立即返回。付费模型（`improver: llm` 或 `rate > 0`）必须带人同意过的 `budget` |
| `glf_loop_status` | 循环在不在跑；每轮改了什么、接受没有、损失多少、用的第几批开发种子；日志末尾。`wait_seconds`（≤ 50）让它等循环跑完再回答，没跑完就再调一次，agent 不用自己写轮询 |
| `glf_loop_stop` | 让循环在当前一轮结束后停下（等于 Ctrl+C），总结和报告照常生成 |
| `glf_report` | 一次运行的结果：停止原因、开发/留出损失、每个目标前后、护栏、改了哪些参数、被推到边界的参数、AI 评分、花费；附 HTML 报告路径 |
| `glf_judge_edits` | **agent 自己改了游戏代码或参数后**，用同一个冻结评测器和配对判定，跟上一个提交的版本比；`commit: true` 时判定接受才提交并打标签 |
| `glf_history` | 已接受的版本，谁接受的、为什么 |
| `glf_baseline` / `glf_rollback` | 人的决定：只在人要求时调用。判定没通过、但人看过试玩后要留下的改动，走 `glf_baseline`：照常打 `glf/vN` 标签，历史里标为人的决定 |
| `glf_play` | 在后台起试玩服务器，返回链接给人；可以指定旧版本（`glf/v2`）。玩完一局页面上弹出问卷，答案记为真人评分 |
| `glf_rate_summary` | 试玩评分（AI 和真人）：每题平均分、问卷的分值范围和两端含义、试玩者的留言、两者的一致性 |

agent 能做的和不能做的：

- 它能改 `game/logic.js`、`view.js`、`level.json`、`main.js`、`index.html`、`style.css`、`params.json`、`GAME.md`，然后交给 `glf_judge_edits`。**好不好由判定说了算，不是它自己说了算。**
- 它不能借这条路改人的东西：`eval.config.json`（体验目标和护栏）、`brief.md`、`locks.json`、`rating.json`、`game/params.schema.json`（参数区间），以及被锁定的参数和文件。改了会被拒绝，要改由人来改，再用 `glf baseline` 记下来。
- 评测器代码在 glf 仓库里，不在游戏项目里。循环运行中评测器被改，循环会中止；两次运行之间被改，`glf_status` 会提示（比较评测器指纹）。让 agent 在游戏项目目录里工作，不要让它改 glf 仓库。
- glf 的工具不接受文件路径，只作用于启动时绑定的那个项目。
- 提交和版本标签由 glf 的工具做，agent 不用（也不该）自己 `git commit`。
- Claude Code 的 MCP 工具调用默认 60 秒超时（实测），所以 `wait_seconds` 上限是 50。

没有 Claude Code 或 Codex 时，`scripts/mcp-agent.mjs` 是一个最小的 MCP agent（DeepSeek 调工具），用一句话驱动 glf：

```bash
node scripts/mcp-agent.mjs ~/my-game "先看看离目标多远，用规则改进器跑 20 轮，读报告，用中文解释结果"
```

命令行里也能用同样的判定：手改或让 agent 改完后跑 `glf judge`（只看结论），或 `glf judge --commit -m "说明"`（接受就提交）。

## 命令

| 命令 | 作用 |
|---|---|
| `init <dir> [--template spark-courier\|shadow-heist]` | 从模板新建项目 |
| `doctor` | 环境检查（含 DeepSeek key 和余额） |
| `eval [--heldout] [--json]` | 评测当前版本 |
| `loop` | 迭代循环（`--iterations --minutes --improver rule\|llm --provider deepseek\|anthropic\|claude-cli --model --effort --budget --browser`） |
| `report [runId]` | 生成 HTML 报告 |
| `play [glf/vN] [--port P]` | 本地试玩当前版本或某个已接受的版本；玩完一局弹出问卷（`rating.json`），答案记为真人评分 |
| `status` | 当前版本、未提交的修改、循环、最近一次运行、评分条数、体验目标达成情况 |
| `history` | 列出被接受的版本：谁接受的（循环第几轮 / 判定过的修改 / 人的决定），差距变化和把握 |
| `baseline -m 说明` | 手动修改后，作为人类决定提交并重建基线 |
| `rollback glf/vN` | 回滚 |
| `codegen "指令"` | 实验：让模型改 `logic.js`，经契约自检和判定 |
| `rate [--raters N]` | AI 评分员看试玩记录、按问卷 `rating.json` 给当前版本打分（`loop --rate N` 在循环结束时给初始和最终版本打分） |
| `rate import <file>` | 导入外部评分（真人问卷等），格式见 `docs/contracts.md` 第 9 节 |
| `rate summary` | 每个版本的平均分、最近的留言；有同一版本的 AI 和真人评分时显示两者的一致性 |
| `judge [--commit] [-m 说明]` | 判定未提交的修改（手改或 coding agent 改的代码、关卡、参数）是否比上一个版本好；`--commit` 时接受就提交并打标签 |
| `mcp` | 作为 MCP 服务器运行（stdio），供 Claude Code / Codex 调用，见上一节 |
| `wish "一句话"` / `wish revise <id> "一句话"` / `wish retry <id>` | 许愿生成一个游戏 / 改它 / 没做出来的再试（`--family openworld\|adventure3d\|grid --home --attempts --no-browser --fake`） |
| `wishes` | 列出愿望 |
| `serve [--port 4400]` | 许愿网页 |

## 目录

```
bin/glf.js                 命令行
src/producer/              制作人循环、预算与账本、判定外部修改（judge）
src/improver/              规则改进器、大模型改进器
src/generator/             构建（内容寻址、缓存、清单、自检）、代码生成
src/evaluator/             沙箱、试玩 AI、结构探针、指标、判定、浏览器检查（冻结区）
src/providers/             DeepSeek / Claude API / Claude CLI / 模拟
src/rating/                试玩评分：问卷、试玩记录、AI 评分员、导入与一致性
src/report/                HTML 报告
src/mcp/                   MCP 服务器（stdio，只有工具）
src/wish/                  许愿服务：排队、版本（wish/vN）、事件；流水线（提示 → 回答 → 修正 → 检查门 → 回喂）
src/families/openworld/    开放世界家族：提示词、蓝图检查、大小/可达/密度/地平线测量、沙箱试玩、范例《燎原》
src/families/adventure3d/  3D 动作冒险家族（引擎和外壳两个家族共用）：原则库、方向、引擎底座、画面外壳、分阶段生成、移动探针、可达性、沙箱检查
src/families/grid/         网格游戏家族：提示词、机械修正、回答⇄项目文件、检查门、通用 2D 画面
src/web/                   许愿网页服务器和玩家页面
templates/spark-courier/   原创模板一：火花信使（躲避追击、收集，Three.js）
templates/shadow-heist/    原创模板二：影子窃贼（潜行：视野扇区、阴影、警报）
scripts/                   改进器对比实验（同一起点、同一批留出种子）；mcp-agent.mjs 最小 MCP agent
docs/                      方案与工程文档
test/                      测试
```

## 文档

- [01 产品形态与使用方式](docs/01-产品形态与使用方式.md)：API key、本地 CLI agent、云端各放在哪
- [02 工程施工组织设计](docs/02-工程施工组织设计.md)：每类"工人"的资源、住处、作息、噪音、应急
- [03 里程碑与验收标准](docs/03-里程碑与验收标准.md)：M0 验收清单（含 DeepSeek 实测对比），M1~M6 范围与标准
- [04 风险登记册](docs/04-风险登记册.md)
- [05 素材与动作，以及做 3A 要什么](docs/05-素材与动作，以及做3A要什么.md)：现在的画面和动作怎么做、M2 素材管线、3A 的差距和现实路径
- [06 生成器方案](docs/06-生成器方案.md)：从一句话到能调的游戏：玩法家族、流水线、生成器基准、分期；第 10 节是阶段 0 的实测（10 个点子全部做成，通用试玩 AI）。生成的 10 款游戏在 [examples/phase0](examples/phase0/)
- [07 许愿：工程结构](docs/07-许愿：工程结构.md)：一句话 → 能玩的游戏 → 再一句改它：分层、数据流、磁盘布局、接口、还空着的部分、待人决定的问题
- [08 3D 动作冒险家族](docs/08-3D动作冒险家族.md)：原则库和方向、引擎底座、契约 `adventure3d/1`、设计 → 世界 → 规则的分阶段生成、检查门、真实模型的实测
- [09 开放世界家族](docs/09-开放世界家族.md)：大世界蓝图、契约 `openworld/1`、没有任务清单的设计、大小/可达/密度/地平线/自己在活的检查门、范例《燎原》
- [契约](docs/contracts.md) · [交接笔记](docs/HANDOFF.md)

## 许可

代码：Apache-2.0，全文见 [LICENSE](LICENSE)。three.js 为 MIT（随构建一起分发，清单里有记录）。
