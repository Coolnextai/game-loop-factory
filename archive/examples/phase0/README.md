# 阶段 0：一句话生成的 10 款游戏

生成器方案（[docs/06](../../docs/06-生成器方案.md)）阶段 0 的第一个实验的产物。每款都是 DeepSeek（`deepseek-flash`）从一句话写出来的：规则 `game/logic.js`、关卡、参数表、默认参数和 `GAME.md`，**没有人改过**。结果和结论见 docs/06 第 10 节。

| 目录 | 一句话 |
|---|---|
| `ice` | 冰面滑行：起步后一直滑到撞墙才停 |
| `bomb` | 放定时炸弹，炸开木箱取宝石、炸晕追兵 |
| `push` | 推箱子挡追兵 |
| `gas` | 毒雾从泄漏点逐步蔓延 |
| `portal` | 成对传送门，追兵不会用 |
| `keys` | 红蓝钥匙开同色门 |
| `crumble` | 走过的地板过几秒塌成坑 |
| `sheep` | 牧羊犬把羊赶进羊圈，狼会咬 |
| `hunger` | 每走一格掉体力，吃果子补 |
| `switch` | 踩开关让红门绿门互换开合 |

每个目录里：

- `GAME.md`、`params.json`、`game/{logic.js, level.json, params.schema.json}`：模型的最终答案（通过了全部检查的那一次）。
- `generation.json`：点子、标题、操作说明、结构参数名，以及每次尝试卡在哪一步、问题清单、花费和耗时。

## 自己玩、评测、调参

```bash
node scripts/phase0/make-project.mjs keys /tmp/keys   # 变成一个正常的 glf 项目
cd /tmp/keys
node <glf 仓库>/bin/glf.js play     # 浏览器里玩（键盘或屏幕方向键）
node <glf 仓库>/bin/glf.js eval     # 用三档试玩 AI 评测
node <glf 仓库>/bin/glf.js loop     # 进调参循环
```

画面是 `src/families/grid/shell/`（原 `scripts/phase0/generic/`） 里的通用 2D 方块渲染器，只读观察结构；生成的规则额外给出一个可选的 `props` 列表（门、箱子、毒雾……）让它画出来。体验目标先沿用网格动作家族的默认值（和火花信使相同），设计护栏去掉了，因为那几条写的是火花信使的手感。

重新生成（需要 DeepSeek 密钥，约 ¥0.4 一款）：

```bash
node scripts/phase0/from-idea.mjs --ideas scripts/phase0/ideas.json --out /tmp/runs --only ice
```
