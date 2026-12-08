# 交接笔记

> 给下一个接手的人或会话。最后更新：2026-12-08（M0 完成时）。

## 现状

- M0 完成，`npm test` 22 项通过。
- 规则改进器端到端跑过多次：40 轮约半分钟，开发种子损失 4.5 → 0.3。
- 浏览器检查在无头 Chromium（SwiftShader）下通过，Node/浏览器哈希一致。

## 没有在真实环境验证过的

1. `--improver llm --provider anthropic`：代码按 Claude API 文档写（流式、`output_config.format` JSON Schema、自适应思考、服务端拒答回退），但这个环境没有凭据，只用模拟提供方测过。**先用 `--budget-usd 0.5` 跑 3 轮确认。**
2. `--provider claude-cli`：同上，没在真实 CLI 上跑过。
3. `glf codegen`：只用模拟提供方测过"第一次失败、带反馈重试成功"的路径。

## 下一步（M1 第一周）

1. 拿到凭据后跑第 1 条；把每轮的 token 和美元记进 `docs/02` 第 2.1 节的估算。
2. 把项目推到远程仓库（这个容器是临时的）。
3. 设计护栏：在 `eval.config.json` 加体验护栏，防止参数被推到边界（见 `docs/02` 第 5.4 节）。
4. 开发种子加到 48，加入轮换。
5. 开始写 MCP server（`src/mcp/`），先暴露 `eval`、`loop`、`report`。

## 容易踩的坑

- Node 版本需 ≥ 22.13（权限模型 `--permission`）。
- 沙箱子进程只能读评测器目录和候选目录：`sim-worker.js` 和 `agents.js` 不能 import 评测器目录以外的文件，否则子进程会因为权限读不到。
- 决定分数的代码（`metrics.js`、`judge.js`）保持自包含，这样评测器指纹（只哈希 `src/evaluator/`）能覆盖所有影响打分的代码。
- 改了 `src/evaluator/` 下任何文件，评测器指纹就会变，旧的评测缓存自动失效（这是有意的）。
