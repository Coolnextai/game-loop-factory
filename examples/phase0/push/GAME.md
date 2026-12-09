# GAME.md — 推箱逃生（Crate Escape）

## 一句话
在追兵逼近前，把挡路箱子推开、收集足够钥匙，再从出口撤离。

## 模块

| 模块 | 负责什么 | 相关参数 |
|---|---|---|
| movement 移动 | 网格内连续移动，走到箱子前会推箱一格 | `player_speed` |
| push 推箱 | 箱子占格，后面是墙/箱子/敌人/钥匙/出口时推不动 | — |
| shove 猛推 | 站定时按空格，把正前方箱子再推一格，玩家不动，有冷却 | `shove_cooldown_ticks` |
| survival 生存 | 生命值、受击后无敌、被追兵碰到掉血 | `player_hp`, `invuln_ticks` |
| pursuers 追兵 | 追兵不能穿过箱子，进入追踪半径后沿最短路追击；撞到玩家后短暂眩晕 | `enemy_count`, `enemy_speed`, `enemy_chase_radius`, `enemy_stun_ticks` |
| objective 目标 | 收集 `keys_required` 把钥匙后出口开启；走到出口获胜，超时判负 | `time_limit_s`, `keys_required` |

## 操作
WASD / 方向键移动，空格 = 猛推（站定时把正前方箱子推一格）。收集足够钥匙后到出口即胜。

## 设计意图
- 前几秒先学“推箱挡路”，再用箱子卡住追兵。
- 追兵是压力源，但有箱子与眩晕窗口，熟练玩家能赢。
- 站着不动会被追兵或时间淘汰。