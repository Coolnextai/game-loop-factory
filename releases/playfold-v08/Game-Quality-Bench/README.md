# 末日战役 V08 · 独立 Game Quality Bench

此目录与完整 Playfold 共用评测代码。用 Node.js 22.22.2 和 npm 在此目录执行以下命令。

```sh
npm ci
npm run typecheck
npm test
npm run verify
```

`npm run verify` 先校验 [工程快照](examples/末日战役.playfold.json)，再运行 [评测入口](tools/reproduce.mjs)，向 `out` 写出三份 JSON。程序逐字节对照 `evidence` 下的交付原件，任何差异都会使命令失败。

| 文件 | 复验范围 |
| --- | --- |
| [Game Quality Bench.json](evidence/Game%20Quality%20Bench.json) | 打开工作台时的快速检查，包括 10 条交锋航线和 24 条进港留出航线 |
| [扩展Bench.json](evidence/扩展Bench.json) | 工作台「复验 256 条航线」的导出，复验当前难度下的 2,048 局交锋、战役与接驳 |
| [航线复测.json](evidence/航线复测.json) | 命令行对标准和绝境难度合计 4,096 局交锋、多策略回放、存档恢复与接驳记录 |

可用 `npm run bench -- 自己的工程.playfold.json` 单独复测，无需账号或模型。`ROUTES` 影响命令行航线数，网页扩展复验固定使用 256 条航线。脚本可检查规则、可达性和取舍。真人偏好、视听质量与复做成本分别需要独立证据。

## 代码入口

- [归航号模拟器](fleet/src/duel.ts)、[操舰脚本](fleet/src/duelPilot.ts)、[配对与自举](fleet/src/duelBench.ts) 使用相同的规则和输入。两种难度使用同一批航线，各难度均为 256 条航线乘 8 个策略，按航线配对。游戏内的操舰练习不进入证据。
- [完整测试用例](fleet/test/duel.test.mjs) 覆盖回波、尾流、一条航迹只收一次、跨章奖励与重放。若要跑浏览器用例，先在同级 Playfold 中构建调试版，再于此处执行 `FILE=../Playfold/fleet/dist/lab.html node --experimental-strip-types fleet/tools/duel-browser.mjs`。

- [舰桥策略与跨章复验](fleet/src/proof.ts) 和 [航门选择与回放](fleet/src/harbor.ts) 使用与实机相同的模拟时钟。
- [接驳脚本、独立训练与否决](fleet/src/portBench.ts) 及 [复验种子](fleet/src/audit.ts) 控制样本与门槛。
- [质量指标](src/pipeline/bench/fleet.ts)、[人工验收](src/pipeline/fleet/ReviewPanel.tsx) 和 [证据导出](src/pipeline/fleet/FleetBench.tsx) 对应创作台。
- [评审规则](src/pipeline/bench/criteria.json) 保留十个维度。独立评委若相差两分需第三人复核。玩家投入取三位玩家的中位数。未填写时不生成主观总分。
- [结果解读](evidence/实测摘要.md) 说明试验条件及局限。

此包不含渲染引擎和游戏美术。若要用发行 HTML 做交互复测，请先安装 Playwright 浏览器，再从本目录运行 `FILE=/path/to/game.html node fleet/tools/harbor-browser.mjs`。完整游戏源码在同级 Playfold 目录。
