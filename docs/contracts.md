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

位置单位为千分之一格。任何网格类游戏只要实现这个观察结构，就能直接复用现有的三档试玩 AI。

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

`targets`（按 brief 优先级，带权重和区间）、`guardrails`（必须通过）、`seeds`（开发 / 补测 / 留出数量、轮换间隔）、`judge`（自助重采样次数、置信度、最小改进、补测复评）、`sandbox`（超时、并行数）。改动它会改变评测器指纹，之前所有基线作废。

**体验指标**（每档试玩 AI 一组，只从 §2 的观察里算，所以换模板也能用）：

| 指标 | 含义 |
|---|---|
| `pressureShare` | 有"激活且在追"的敌人的帧数占比（压迫感） |
| `enemyActiveShare` | 平均每帧激活的敌人比例（敌人没被瘫痪/休眠） |
| `invulnShare` | 玩家处于无敌状态的帧数占比 |

**设计护栏**写成 `{ "metric": "weak.invulnShare", "max": 0.35, "$why": "..." }`，`$why` 写设计理由，评测器不读。定阈值的规则：

1. 先用 `glf eval` 量出起点和已知好/坏配置的值（48 个种子），看每个种子的标准差。
2. 阈值离起点和已知好配置至少 3 个标准误，否则噪音会随机拒掉好候选。
3. 至少留一个已知配置同时达成目标并通过护栏，证明目标区域不是空的。
4. 护栏同时写进 brief，改进器在公开视图里能看到每条护栏的限值和当前值。

## 7. 候选清单 `builds/<id>/manifest.json`

`id, key, createdAt, generator, parent, origin{by, worker, note}, inputs{files{name:sha256}, params, generator, vendor}, selfCheck, provenance[{path, source, license}]`

## 8. 运行记录 `.glf/runs/<runId>/`

- `run.json`：配置、评测器指纹、基线
- `iterations.jsonl`：每轮的提议、候选、损失、判决、预测得分（只追加）
- `summary.json`：停止原因、初始/最终（开发与留出）、记分卡、花费、浏览器检查
- `report.html`：给人看的对比报告
