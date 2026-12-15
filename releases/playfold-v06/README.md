# 《末日战役》V06 源码

这份交付保留了 Playfold 制作管线和独立的 Game Quality Bench。两套工程可分别安装，仓库的[在线创作台](../../platform/)沿用自己的构建流程。

| 想做什么 | 从这里开始 |
| --- | --- |
| 在创作台继续制作 | [管线源码](Playfold/) · [启动和导入说明](Playfold/从这里开始.md) · [V01 至 V06 可编辑工程](Playfold/examples/末日战役.playfold.json) |
| 看版本怎样生成 | [制作人](Playfold/src/pipeline/fleet/producer.ts) · [工作台](Playfold/src/pipeline/fleet/FleetDesk.tsx) · [游戏运行时](Playfold/fleet/src/) |
| 换一套评分或采纳规则 | [独立 Bench](Game-Quality-Bench/) · [舰队评测](Game-Quality-Bench/src/pipeline/bench/fleet.ts) · [评分量表](Game-Quality-Bench/src/pipeline/bench/criteria.json) |
| 对比原始结果 | [实测摘要](Game-Quality-Bench/evidence/实测摘要.md) · [评测报告](Game-Quality-Bench/evidence/Game%20Quality%20Bench.json) · [航线明细](Game-Quality-Bench/evidence/航线复测.json) |

## 从仓库根目录复现

使用 Node.js 22.22.2。在仓库根目录运行下方命令，各子工程使用自己的锁文件。

### 重建游戏

```sh
cd releases/playfold-v06/Playfold
npm ci
node fleet/tools/build.mjs examples/末日战役.playfold.json
```

用浏览器打开生成的 `fleet/dist/index.html`。如需在创作台里编辑工程，按[导入步骤](Playfold/从这里开始.md)操作。

### 复跑评测

在仓库根目录另开终端。

```sh
cd releases/playfold-v06/Game-Quality-Bench
npm ci
npm run verify
```

新结果写入 `out/`，与 `evidence/` 中的两份交付原件逐字节比对。脚本验证规则和回放，真人乐趣及复做成本仍待评审。两份源码各自独立，修改后如需同步，请参考[交付说明](交付说明.md)。

[交付文件校验清单](SHA256.txt)只覆盖原交付文件。可在本目录运行 `shasum -a 256 -c SHA256.txt` 校验。
