# 末日战役 V06 · Game Quality Bench 源码

本目录可以独立安装、修改、复测，不用先启动 Playfold。这里保留了原版评测源码和相关依赖代码，用新增的 [tools/reproduce.mjs](tools/reproduce.mjs) 把创作台的评测导出函数和航线复测脚本串在一起。原版工作台和所有其他项目的实验工具见配套制作管线包。

## 复现交付结果

用 Node.js 22.22.2 和 npm，在本目录运行以下命令。首次安装需要访问 npm 或已有本地缓存。复算在本地进行。

```sh
npm ci
npm run verify
```

程序读取 [V06 工程](examples/末日战役.playfold.json)，校验输入并构建评测入口。随后运行 512 条航线的复测，在 `out/` 中写入两份 JSON，并与 `evidence/` 的原件逐字节比对。若有差异，命令会以非零状态退出并保留两份新文件。再次运行会更新 `out/`。

| 文件 | 用途 |
| --- | --- |
| [Game Quality Bench.json](evidence/Game%20Quality%20Bench.json) | 创作台的六维评测结果、问题清单、证据和最近一次候选机制对照 |
| [航线复测.json](evidence/航线复测.json) | 标准与绝境两种难度下的飞行分支、跨章恢复和不同指挥策略对照 |
| [实测摘要](evidence/实测摘要.md) | 原交付时的浏览器操作、画面与设备观测，附原始记录 |
| [历史项目](examples/history/) 和 [历史评测](evidence/history/) | V02、V04、V05 的原始快照，供检查各版本当时的设计和证据 |

## 改规则后怎样复测

1. 修改 [舰队评测与采纳规则](src/pipeline/bench/fleet.ts) 或 [游戏规则](fleet/src/rules.ts)。如需让创作台采用改动，将相同路径的源码同步回配套 Playfold 工程并重新构建。
2. 运行 `npm run bench` 生成当前报告。也可用 `npm run bench -- 路径/新项目.playfold.json` 读取另一份由舰队工作台导出的工程。报告与当前活动版本对应，其中 `round` 单独记录工程内最近一次候选规则对照。
3. 比较 `out/` 与 `evidence/`，重点查看 `round.race`、`round.issues`、`round.gained`、`round.lost` 以及每项 `findings`。运行 `npm run typecheck` 和 `npm test` 检查类型、规则、版本、回放和评测回归。

仅需快速检查航线时，可以跳过安装依赖，直接用 Node.js 22.22.2 运行下方命令。默认计算 64 条并在终端打印摘要。

```sh
node --experimental-strip-types fleet/tools/bench.mjs examples/末日战役.playfold.json
```

## 代码入口

| 作用 | 文件 |
| --- | --- |
| 创作台导出函数 `receipt` 与评测面板 | [FleetBench.tsx](src/pipeline/fleet/FleetBench.tsx) |
| 项目校验、候选生成与版本写入 | [record.ts](src/pipeline/fleet/record.ts)、[producer.ts](src/pipeline/fleet/producer.ts) |
| 舰队适配器、评分、否决项、候选复验 | [fleet.ts](src/pipeline/bench/fleet.ts) |
| 通用协议、报告、人工量表 | [gate.ts](src/pipeline/bench/gate.ts)、[report.ts](src/pipeline/bench/report.ts)、[review.ts](src/pipeline/bench/review.ts)、[criteria.json](src/pipeline/bench/criteria.json) |
| 配对航线、策略脚本、状态恢复 | [bench.mjs](fleet/tools/bench.mjs)、[pilot.ts](fleet/src/pilot.ts)、[proof.ts](fleet/src/proof.ts) |
| 指挥、飞行、跨章状态 | [rules.ts](fleet/src/rules.ts)、[flight.ts](fleet/src/flight.ts)、[saga.ts](fleet/src/saga.ts) |
| 浏览器实测 | [browser.mjs](fleet/tools/browser.mjs)、[story.mjs](fleet/tools/story.mjs) |
| 回归测试 | [test](test/)、[fleet/test](fleet/test/) |

## 评测范围

本项目保留一轮机制对照。先在 12 条探索航线上比较 `split`、`relay` 和 `return`，再用另外 24 条保留航线复核基线与胜出候选。采纳的是 `return`。扩展复测的 512 条航线用于检查策略差异、可达性和回放一致性。它们都是脚本样本，不能换算成真人对乐趣的评价。

六个维度覆盖乐趣、玩法、画面、音频、工程和生产。原工程尚无真人评审，复跑保留待评状态。浏览器记录反映当时的设备和浏览器环境。复算不会重新采集帧率、主观视听反馈或复做成本。

如需另测浏览器，请先用制作管线包构建游戏。下面命令适用于 macOS 或 Linux，两个源码目录并列放置。首次安装浏览器可能需要联网。

```sh
npx playwright install chromium
FILE=../Playfold/fleet/dist/index.html npm run test:browser -- --quick
```

[依赖许可](docs/THIRD_PARTY.txt)随原工程附带。原始目录内各文件的 SHA-256 见 [SHA256.txt](SHA256.txt)。
