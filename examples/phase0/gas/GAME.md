# GAME.md — 毒雾实验室

## 一句话

毒雾从泄漏点周期性向外蔓延，玩家要在被毒雾吞没前收集足够样本，然后从出口撤离。

## 模块

| 模块 | 负责什么 | 相关参数 |
|---|---|---|
| movement 移动 | 网格内连续移动，可在格点转向，反向可中途折返 | `player_speed` |
| fog 毒雾 | 从 `L` 泄漏点开始，每 `fog_interval_ticks` 帧向相邻非墙格扩散一格；站在毒雾里按间隔掉血 | `fog_interval_ticks`, `fog_damage_interval`, `fog_delay_s` |
| survival 生存 | 生命值、中毒后的短暂无敌 | `player_hp`, `invuln_ticks` |
| purge 净化 | 空格喷洒净化剂，清除身边方形范围内的毒雾并获得短暂无敌，有冷却 | `purge_radius`, `purge_cooldown_ticks` |
| objective 目标 | 收集 `samples_required` 个样本后出口开启；到达出口获胜；超时判负 | `samples_required`, `time_limit_s` |

## 操作

WASD 或方向键移动，空格 = 净化喷雾。收集足够样本后走进出口。

## 设计意图

- 前几秒相对安全，让玩家看懂“泄漏点 → 毒雾扩散 → 掉血”。
- 毒雾是持续压力：不要求玩家清光毒雾，但要求规划路线，必要时用净化打开安全通道。
- 出口在样本不够时是关闭的，避免直接冲出口；时限保证每局都会结束。