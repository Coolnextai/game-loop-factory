# GAME.md — Spark Courier（可迭代方案）

> 这份文件是"方案"。改进器可以提议修改它对应的 `params.json` 数值；
> 规则代码（`game/logic.js`）只能经由生成器的代码路径改，并且必须通过契约自检。
> 被 `locks.json` 锁定的内容只有人能改。

## 一句话

俯视角 3D 小地图。玩家扮演信使，在巡逻无人机的追捕下收集能量电池，收够后到达出口光圈即胜。

## 模块

| 模块 | 负责什么 | 相关参数 |
|---|---|---|
| movement 移动 | 网格内连续移动，可中途折返，转向在格点生效 | `player_speed` |
| dash 冲刺 | 沿当前输入方向瞬移若干格，有冷却，短暂无敌 | `dash_tiles`, `dash_cooldown_ticks` |
| survival 生存 | 生命值、受击后无敌时间 | `player_hp`, `invuln_ticks` |
| drones 无人机 | 未发现玩家时巡逻，进入追踪半径后沿最短路追击；撞到玩家后短暂瘫痪 | `drone_count`, `drone_speed`, `drone_chase_radius`, `drone_stun_ticks` |
| objective 目标 | 收够 `cells_required` 个电池后出口开启；超时判负 | `time_limit_s`, `cells_required`（锁定） |

## 设计意图（给改进器看的，不是评测标准）

- 前 10 秒应该能看懂规则：先收集，再撤离。
- 无人机是"压力源"，不应该让熟练玩家无解，也不应该让站着不动的玩家能赢。
- 冲刺是"反打工具"：用得好能脱险，但不能无限用。

## 当前版本说明

初始数值故意偏难，用来演示迭代循环如何把它调到 brief.md 里的体验目标。
