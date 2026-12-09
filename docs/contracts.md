# 契约（工人之间只通过这些对话）

## 1. 规则模块 `game/logic.js`

纯函数式、确定性的游戏规则。生成器在每次构建时自检这些约束，不满足就拒绝。

| 导出 | 签名 | 说明 |
|---|---|---|
| `meta` | `{ id, contractVersion, tickRate, actions }` | 每秒步数固定（模板为 30） |
| `init` | `(params, level, seed) -> state` | 所有随机性来自 `seed` |
| `step` | `(state, action) -> state` | 原地修改；`action = { dir: 0..4, dash: bool }` |
| `observe` | `(state) -> observation` | 试玩 AI 只读这个（见 §2） |
| `status` | `(state) -> 'running' \| 'won' \| 'lost'` | |
| `hashState` | `(state) -> string` | 同输入必须同哈希（Node 与浏览器） |
| `selfTests` | `() -> [{ name, pass, detail }]` | 规则级自测，写规则的人（或模型）一起写 |

禁止：`import`、`require`、`Math.random`、`Date` / `performance.now`、定时器、`eval` / `Function`、网络、`process` / `window` / `document` / `globalThis`。

## 2. 观察 `observe(state)`（试玩 AI 契约）

```
{ w, h, walls[], tick, tickRate, timeLeftTicks, timeLimitTicks, status, endReason,
  player: { tile[x,y], next[x,y], pos[mx,my], dir, hp, maxHp, dashReady, dashTiles, invuln },
  enemies: [{ tile, next, pos, active, chasing }],
  targets: [{ tile, kind }], goal: { tile, open }, collected, required, events[] }
```

位置单位为千分之一格。`endReason`：赢了是 `exit`；超时输是 `time`（保留字，评测的 timeoutRate 只认它）；其他输法名字由游戏自定（`hp`、`caught`……），评测的 deathRate 统计「输了且不是 time」。任何网格类游戏只要实现这个观察结构，就能直接复用现有的三档试玩 AI。

## 3. 浏览器接口 `window.__game`

```
meta, build, reset(seed) -> hash, step(actions | action, n) -> hash, hash(), status(),
observe(), getState(), runSelfTests(), render(timeMs)
```

URL 带 `?headless=1` 时不启动渲染循环，由外部驱动。

## 4. 参数 `params.json` 与 `game/params.schema.json`

每个参数有 `type / min / max / step / module / unit`。生成器拒绝区间外的值和未知参数；改进器的提议会被夹到区间内。

## 5. 锁定 `locks.json`

```
{ "params": ["cells_required"], "files": ["game/level.json"] }
```

锁定项只有人能改（手动修改后 `glf baseline`）。改进器和生成器碰到锁定项，提议或构建会被拒绝。

## 6. 评测配置 `eval.config.json`（人拥有）

`targets`（按 brief 优先级，带权重和区间）、`guardrails`（必须通过）、`seeds`（开发 / 补测 / 留出数量、轮换间隔）、`judge`（自助重采样次数、最小改进，以及分批加测 `looks` 或旧的两段式 `confidence` + `extension`，见下）、`sandbox`（超时、并行数）。改动它会改变评测器指纹，之前所有基线作废。

**体验指标**（每档试玩 AI 一组，只从 §2 的观察里算，所以换模板也能用）：

| 指标 | 含义 |
|---|---|
| `pressureShare` | 有"激活且在追"的敌人的帧数占比（压迫感） |
| `enemyActiveShare` | 平均每帧激活的敌人比例（敌人没被瘫痪/休眠） |
| `invulnShare` | 玩家处于无敌状态的帧数占比 |
| `chaseStartsMean` | 每局"开始被追"的次数（从没有敌人在追，变成有敌人在追） |

**网格模板的约定**（结构探针用，不运行候选代码）：关卡 `grid` 里 `#` 是墙，`S` 是起点（恰好一个），`E` 是出口（恰好一个），`c` 是要收集的东西，其他字符都可通行。"要收集几个""玩家速度""时限"分别是哪个参数，在 `eval.config.json` 里写明，默认是火花信使的名字：

```
"structure": { "requiredParam": "loot_required", "speedParam": "player_speed", "timeLimitParam": "time_limit_s" }
```

**设计护栏**写成 `{ "metric": "weak.invulnShare", "max": 0.35, "$why": "..." }`，`$why` 写设计理由，评测器不读。定阈值的规则：

1. 先用 `glf eval` 量出起点和已知好/坏配置的值（48 个种子），看每个种子的标准差。
2. 阈值离起点和已知好配置至少 3 个标准误，否则噪音会随机拒掉好候选。
3. 至少留一个已知配置同时达成目标并通过护栏，证明目标区域不是空的。
4. 护栏同时写进 brief，改进器在公开视图里能看到每条护栏的限值和当前值。

**判定规则**（评测器 0.5.0 起；规则代码在 `src/evaluator/judge.js` 的 `decide()`，和评测器一起冻结、算指纹）

两个版本总在同一批种子上比，用配对自助法估计"候选更好"的把握 P。新项目用分批加测：

```
"judge": {
  "bootstrapSamples": 2000, "minImprovement": 0.02,
  "looks": [
    { "seeds": 48,  "futility": 0.2 },
    { "seeds": 192, "confidence": 0.975, "futility": 0.5 },
    { "seeds": 480, "confidence": 0.97 }
  ]
}
```

- 每一次"看"用到目前为止的全部种子，两边相同。第一次就是开发种子（`seeds` 必须等于 `seeds.dev`）；之后加的种子来自 `ext@<轮次>/a-b`，按批次缓存，基线每轮只跑一次。
- 写了 `confidence` 的那次可以接受：P ≥ confidence，改进 ≥ `minImprovement`，护栏在合并后的种子上全部通过。没写的那次只做淘汰，不接受。
- P < `futility` 就停下并拒绝；最后一次没过就拒绝。
- 护栏没过当场拒绝。唯一的例外是"熟练玩家卡住"这类计数：合并的种子多于一次开发评测时，按"一次开发评测会看到几局"折算（四舍五入），损失又有希望（P ≥ max(futility, 0.5)）的，下一次在更多种子上再查。崩溃和不结束的局不折算，任何一局都算 bug。
- 后面每一次看都要各自过一道门槛，门槛比单看一次的 0.95 高，免得多看几次把错接率抬上去。

没有 `looks` 的旧配置仍按两段式判：48 个种子上 P ≥ `confidence`（0.95）就接受；不到但 ≥ `extension.minP`（0.6）的，再加 `seeds.extension` 个种子，合并后 P ≥ `extension.confidence`（0.97）才接受。

为什么这样分批：一局模拟只要几毫秒，但损失很吵（48 个种子上，损失差的标准误中位数约 0.18）。把局数花在"有希望但还说不准"的候选上，比所有候选一律 48 个种子划算。数字见 `docs/03` 的裁判基准。

## 7. 候选清单 `builds/<id>/manifest.json`

`id, key, createdAt, generator, parent, origin{by, worker, note}, inputs{files{name:sha256}, params, generator, vendor}, selfCheck, provenance[{path, source, license}]`

## 8. 运行记录 `.glf/runs/<runId>/`

- `run.json`：配置、评测器指纹、基线
- `iterations.jsonl`：每轮的提议、候选、损失、判决、预测得分（只追加）
- `summary.json`：停止原因、初始/最终（开发与留出）、记分卡、花费、浏览器检查
- `report.html`：给人看的对比报告

## 9. 试玩评分（真人评测入口；现在由 AI 代打）

真人测试员和 AI 评分员回答**同一份问卷**，写**同一种记录**。现在只有 AI 评分员；以后接真人时，问卷、存储、汇总、报告都不用改，只是多一种来源。

**问卷 `rating.json`（人拥有，放在项目根目录）**

```
{ "version": 1,
  "context": "给测试员看的游戏说明（不写目标和指标）",
  "plays": [{ "tier": "weak", "who": "这一局是什么样的玩家" }, ...],
  "questions": [{ "id": "fun", "short": "想再玩", "text": "玩完愿意再来一局吗？", "low": "不想", "high": "很想" }, ...],
  "scale": [1, 5],
  "labels": { "events": { "hit": "被撞到" }, "endReasons": { "hp": "血量耗尽" }, "collect": "能量" },
  "notes": "开放题" }
```

改问题必须升 `version`：不同版本的分数不放在一起比。`short` 是给表头和报告用的短名，可选，改它不用升版本。

**评分记录**（`.glf/ratings.jsonl`，只追加）

```
{ id, createdAt, questionnaire: 1,
  candidate: { id, key, version? },          // key 是构建的内容哈希，用它把同一版本的评分归到一起
  rater: { kind: "ai" | "human", id, model? },
  source: { kind: "digest", plays: [{ tier, seed }] }      // AI 读试玩记录
        | { kind: "play", plays: [{ result, seconds }] },  // 真人在 glf play 的页面上玩完打分（result: won/lost/running，seconds 按游戏内时间）
  answers: { <问题 id>: 整数 },               // 每题必答，在 scale 范围内
  notes?, context?: { runId, role }, usage? }
```

**AI 评分员怎么"玩"**：评测器里的试玩 AI 在沙箱里按 `plays` 各玩一局，逐秒记下血量、收集进度、几架敌人在追、最近的追击者多远、发生了什么事件、结局（只读 §2 的观察）。AI 评分员读这份记录和 `context`，回答问卷。

- **独立性**：它看不到 brief 里的目标、评测指标、护栏和参数值，所以给出的是"第二意见"，不是评测器的回声。测试会检查提示词里没有这些词。
- **种子**：评分局用单独的种子区间（5000 万 ~ 1 亿，随项目密钥变化），和开发、补测、留出种子都不重叠。每个评分员看不同的局。

**真人入口一：`glf play`（或 MCP 的 `glf_play`）**。试玩服务器往游戏页面里注入一个 `<script>`（构建产物本身不改），脚本只读 `window.__game.status()` 和 `observe()`：一局从 `running` 变成别的状态时弹出问卷，也可以随时点右下角按钮打分。提交到同源的 `POST /__glf/rate`（拒绝别的网站发来的请求），服务器按问卷校验后追加为 `rater.kind: "human"` 的记录，`candidate` 是正在玩的那个构建（`glf play glf/v2` 时带 `version: 2`）。表单里的按键不会传给游戏。

**真人入口二：`glf rate import <file>`**，接受 JSONL 或 JSON 数组。

- 记录可以用 `candidate.version`（`glf/vN` 里的 N）代替 key，导入时按 `history/` 换成 key。
- 全有或全无：一条不合格，整个文件都不导入，并列出每一行的问题。
- 以后的网页问卷、表单导出、云端试玩（M3）都写成这个格式再导入。

**怎么用这些分数**（M1）：只记录和展示，不参与判定。

- `glf loop --rate N`：结束时让 N 个 AI 评分员给初始和最终版本打分，报告里显示每题的变化和评分员写的"最无聊/最不公平的一刻"。
- `glf rate summary`：每个版本按评分来源（AI / 真人）分别求平均，列出最近的留言。评分时还没成为版本的构建，事后成了版本（比如人用 `glf baseline` 留下）也按 `history/` 里的 key 归到那个版本。同一批版本既有 AI 又有真人评分时，给出每题的一致性：各版本平均分的秩相关（至少 3 个版本）和平均差距。
- 一致性够高之前，AI 分数只作提示。真人评分攒够以后（M4），用分歧样本改评测器和画像。

## 10. MCP 工具（`glf mcp`，给 Claude Code / Codex 等 agent）

**传输**：stdio，按行分隔的 JSON-RPC 2.0；只有工具，没有资源和提示词。stdout 只走协议消息，日志一律写 stderr。协议版本：客户端要的是 `2025-11-25`、`2025-06-18`、`2025-03-26`、`2024-11-05` 之一就照用，否则回 `2025-11-25`。

**绑定**：一个服务器进程只服务一个项目，启动时定：`--project`，没有就用 `CLAUDE_PROJECT_DIR`，再没有就用当前目录。工具参数里没有文件路径。每次调用都重新读项目，所以人在外面改的东西和新接受的版本总能看到。

**参数校验**：按每个工具的 `inputSchema` 校验（类型、枚举、上下限、正则，不认识的参数拒绝）。参数不合格、项目状态不允许（比如循环已在跑）都作为**工具错误**返回（`isError: true` 加一句原因），不是协议错误，agent 能读到原因再改。

| 工具 | 作用 | 限制 |
|---|---|---|
| `glf_status` | 参数（中文名）和区间、帧和秒的换算、锁定、brief、已接受版本数、有没有循环在跑、最近一次运行、评测器指纹 | 评测器指纹和上次运行不同时带 `warning` |
| `glf_eval` | 开发种子上的公开视图（目标、护栏、损失） | 不提供留出种子评测 |
| `glf_loop_start` | 后台启动 `glf loop`，等它拿到运行锁再返回；日志写 `.glf/mcp/loop-<时间>.log` | 已有循环在跑就拒绝；付费调用（`improver: llm` 或 `rate > 0`）必须带 `budget` |
| `glf_loop_status` | 在不在跑；当前运行每轮的改动（帧值附秒数）、结论、损失、第几批开发种子（换批时附一句说明：换批后 lossBefore 是同一版本在新种子上重测，不是退步）；跑完时给结束总结，在跑时给日志末尾 8 行 | `wait_seconds` ≤ 50：等循环结束或到时就回答，还在跑时带 `next` 提示再调一次（客户端工具超时一般是 60 秒） |
| `glf_loop_stop` | 给循环发 SIGINT：当前一轮做完就停，照常写总结和报告 | |
| `glf_report` | 一次运行的精简总结 + HTML 报告路径 | `runId` 只接受 `run-...` 格式 |
| `glf_judge_edits` | 判定工作区里未提交的修改，见下 | 拒绝时带 `next`：改、撤，或人决定留下就走 `glf_baseline`，不要自己 `git commit` |
| `glf_history` | 已接受的版本：标签、谁接受的（循环 / 判定过的修改 / 人）、原因 | |
| `glf_baseline` / `glf_rollback` | 人的决定。`glf_baseline` 把工作区的修改（不管谁改的）记为新版本：提交、打 `glf/vN`、历史里标为人的决定、重新评测作为新起点 | 说明里写明"只在人说了时调用"；循环在跑时拒绝 |
| `glf_play` | 后台起 `glf play [glf/vN] --port 0`，返回链接；同一版本已在跑就复用，换版本就关掉旧的 | 状态在 `.glf/mcp/play.json`，日志 `.glf/mcp/play.log` |
| `glf_rate_summary` | 问卷（分值范围、每题两端含义、短名）、每个构建的 AI/真人平均分、最近 12 条留言、一致性 | |

**判定外部修改**（`glf_judge_edits`，命令行 `glf judge`）：

- 比较对象：工作区 vs 上一个提交（`HEAD`）。两边都用当前的冻结评测器、同一批开发种子、和循环一样的两段判定（模糊区加 48 个补测种子）。
- 可以改：`params.json`、`GAME.md`、`game/` 下的 `logic.js`、`view.js`、`level.json`、`main.js`、`index.html`、`style.css`。
- 人拥有、改了就整个拒绝：`eval.config.json`、`brief.md`、`locks.json`、`rating.json`、`game/params.schema.json`。要改由人改，再用 `glf baseline` 记下来。
- 锁定的参数和文件（`locks.json`）不能动。这一条在判定前单独检查，不依赖构建缓存。
- `commit: true`（命令行 `--commit`）：判定接受才写 `history/vNNN-<id>.json`（`by: "edits"`、说明、判定、改了哪些文件、评测器指纹），提交并打标签 `glf/vN`。判定拒绝时工作区原样保留。
