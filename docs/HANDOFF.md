# 交接笔记

> 给下一个接手的人或会话。最后更新：2026-12-08（M0 完成，DeepSeek 接入并实测；M1-1 测量精度、M1-2 设计护栏、M1-3 评测入口完成）。

## 现状

- 代码在 GitHub 私有仓库 `JunyeZzzz/game-loop-factory`，`npm test` 47 项通过。
- **M1-1 测量精度已完成**：48 个开发种子、每 10 轮轮换、两段判定（不确定时加 48 个补测种子再判）。DeepSeek 5 次运行全部达成目标，4 次留出损失为 0。但复查发现 5 个最终配置里 4 个在"刷分"（长时间无敌或只剩 1 架无人机），见 `docs/03` 的"M1 进展记录"。
- **M1-2 设计护栏已完成**：评测器从观察契约算体验指标；模板加了"无敌时间 ≤ 35%""被追时间 ≥ 65%"两条护栏。DeepSeek 5 次运行全部在护栏内达成目标，留出损失全为 0，没有参数被推到边界。下一个可能的捷径是"血量加满"，要不要限制由人来定（见 `docs/03`）。
- **M1-3 真人评测入口已完成**（现在由 AI 代打）：问卷 `rating.json`、评分记录 `.glf/ratings.jsonl`、`glf rate` / `rate import` / `rate summary`、`loop --rate N`。AI 评分员能识别"太难、不公平"，但分不出细微的刷分，所以它只是第二意见。真人评分用 `glf rate import` 导入同一格式。
- 规则改进器端到端跑过多次：40 轮约半分钟，开发种子损失 4.5 → 0.3；20 轮停在 1.06。
- **DeepSeek 已在真实 API 上验证**（2026-12-08）：
  - 改进器：`deepseek-flash` 和 `deepseek-v4-pro` 共 8 次运行，7 次在 2~8 轮内达成全部体验目标，每次成功花费 ¥0.02~0.4；规则改进器 20 轮未达成。对比数据和结论见 `docs/03` 的"第 11 条验收记录"。
  - 代码生成：一次通过契约自检，并被判定接受，花费 ¥0.107。
  - 账本与余额对账：76 次调用，账本记 ¥2.256，余额实际减少 ¥2.25（误差 0.3%）。扣费入账有约 15 分钟延迟。
- 浏览器检查在无头 Chromium（SwiftShader）下通过，Node/浏览器哈希一致。

## 没有在真实环境验证过的

1. `--provider anthropic`（Claude API）：代码按 Claude API 文档写，但没有凭据，只用模拟提供方测过。
2. `--provider claude-cli`：同上。

## 凭据与环境

- DeepSeek key 存在云端环境 `game-loop-factory` 的网络密钥里，代理在请求 `api.deepseek.com` 时注入。代码通过 `DEEPSEEK_API_KEY` 读 key；在这个云端环境里运行时，把它设成占位值 `proxy-injected` 即可，代理会替换成真 key。
- 在这个容器里，Node 的 fetch 要设 `NODE_USE_ENV_PROXY=1` 才会走代理。
- 不要把 key 写进任何文件。用户最初在聊天里发过一次 key，建议在 DeepSeek 控制台换一个新的，再到环境设置里更新。

## 下一步（M1 第一周）

按顺序：

1. 决定要不要限制血量（`player_hp` 区间或护栏），见 `docs/03` 的 M1-2 结论第 3 条。
2. M1-4 第二个模板（不同玩法类型），验证契约、试玩 AI、改进器和护栏能否迁移。
3. M1-5 MCP server（`src/mcp/`），暴露 `eval`、`loop`、`report`、`history`、`baseline`。
4. 拿到 Claude 凭据后，用同一套对比脚本测 Claude。

## 容易踩的坑

- Node 版本需 ≥ 22.13（权限模型 `--permission`）。
- 沙箱子进程只能读评测器目录和候选目录：`sim-worker.js` 和 `agents.js` 不能 import 评测器目录以外的文件，否则子进程会因为权限读不到。
- 决定分数的代码（`metrics.js`、`judge.js`）保持自包含，这样评测器指纹（只哈希 `src/evaluator/`）能覆盖所有影响打分的代码。
- 改了 `src/evaluator/` 下任何文件，评测器指纹就会变，旧的评测缓存自动失效（这是有意的）。
- 正在运行的循环会在每次评测时从磁盘加载 `src/evaluator/` 下的文件：做对比实验时别在运行中改这些文件。
- DeepSeek 价格表在 `src/providers/deepseek.js` 的 `PRICES`，需要人工和官网同步。
