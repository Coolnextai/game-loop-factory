# Playfold 6.0 技术架构

新工作台的默认入口为制作人对话与可玩预演。分支搜索、程序约束、轨迹生成、玩家证据、交叉验证和决策门槛见 [玩法发明与评审](6.0-玩法发明与评审.md)。[图文指南](Playfold-6.0-创作与评审.html) 中的三个例子可以直接打开本机服务。

## 沿用的 5.0 制作管线

[制作管线图](5.0-制作管线.svg)　·　[产品决策](5.0-制作管线.md)　·　[复验数据](验证报告.md)　·　[4.1 画布架构](4.1-架构.md)

## 运行方式

同一套 TypeScript 规则支持离线 HTML、React 创作台、本地 Node 服务和独立游戏。构建脚本把编辑器、独立运行时、可导出游戏源码和 WebP 资产打包。使用离线文件时，编辑器不需要访问网络。SQLite 与 IndexedDB 是两个独立的工作区。

```text
src/App.tsx
 ├── pipeline/Studio → Board · Rooms · Parallel · Evolution · Survey
 │    ├── plan → line → jobs → /api/tide 或页面执行
 │    ├── evidence ↔ evolve ↔ witness → 版本、事件和候选
 │    ├── Lens → measure → 实机双渲染
 │    └── release → 游戏、工程、项目、文档、证据
 ├── tide/design → world.tick → paint · sound
 │    ├── Player ↔ Film · pilot → 输入和回放
 │    └── standalone → SurveyPlayer → 答卷
 └── canvas · bell · 早期制作台 → 独立的旧项目格式
```

## 立项、依赖与版本

- [plan.ts](../src/pipeline/plan.ts) 定义 Request、Order、需求匹配、未满足条件和有向依赖图。需求包括作品名、简述、1 至 4 套玩法、可选的指定分支和主玩法、组合方式、操作模式、轮次和优先目标。选择 4 套时共 18 个节点。选更少原型会同步减少任务数。
- [design.ts](../src/tide/design.ts) 定义 Design，包含主辅动作、动作变体、资源和继承、剧情、过关方式、敌人、地形、提示、角色、音乐、对白与难度。所有入口检查受支持枚举、角色匹配、分支条件和文本上限。设计指纹把交付与回放绑定到规则。指纹用于匹配，无法证明数据来自特定身份。
- [line.ts](../src/pipeline/line.ts) 根据依赖找可交付任务，按批分派，同一批逐条运行本地函数并记录结果。互不依赖的节点在画布上显示为分支。重新编辑时失效相关交付，保护锁定项并保留历史，已完成的方案才能进入选版。恢复旧版生成新记录。示例的 19 条事件覆盖制作、复验与合入，属于 [history.ts](../src/pipeline/history.ts) 的只读阶段回放。
- 全自动一次最多 6 轮，有可用候选并通过检查才合入。未复现收益、受阻、待人工确认或达到预算就停止。导演在组合、白模和选版时决策。专业模式可只运行依赖已满足的一个节点。当前限制为单个项目最多 150 轮与 120 个版本，长期实验可导出和分支。
- [check.ts](../src/pipeline/check.ts) 校验项目结构、交付、版本、分支范围与证据关系。项目导入会校验内容，运行状态不随可移植项目自动启动。样板 [example.json](../src/pipeline/example.json) 只读展示，修改时分出项目。原有 desk 和旧项目分别保留在原字段，新管线使用 Space.pipeline。

## 本机服务与任务恢复

[service.ts](../server/service.ts) 默认监听 127.0.0.1 的 4387 端口，可用 PORT 变更。PLAYFOLD_DATA 可指定数据目录。默认 `data/workspace.sqlite` 开启 WAL。工作区以一个带序号的 JSON 快照保存，容量上限 54 MiB。文件包不包含实际数据库或本机密钥。

| 请求 | 作用 |
| --- | --- |
| GET /api/info | 版本和运行信息 |
| GET、PUT /api/workspace | 读取或提交带序号的工作区。过期序号返回 409。 |
| POST /api/produce | 用户选择模型后请求一次结构化任务。通过请求标识和内容校验处理重复提交。 |
| POST /api/tide | 查询本机已排队的新管线任务。实际任务由工作区中保存的 job 驱动。 |
| POST /api/line、/api/automatic | 兼容原画布和早期自动化。 |
| GET、POST /api/releases | 保留旧作品的本机试玩发布能力。新项目通过导出独立游戏和双版 HTML 分享。 |

[server/tide.ts](../server/tide.ts) 按项目和令牌排队。服务关闭再启动时从保存的任务恢复，必要时重算未提交的步骤。完成结果只提交到仍匹配的任务。并发编辑、暂停或替换任务后忽略过期结果。服务端运行期间关掉浏览器，已保存且排队的工作仍能执行。离线网页由 [jobs.ts](../src/pipeline/jobs.ts) 在页内执行，页面关闭后没有后台线程。再次打开可以从已保存的任务继续。多台电脑协同、精确续到某个模拟帧以及跨端自动同步尚未实现。

## 可选立项模型

默认示例及所有复验走本地逻辑。显式选择模型且本机服务有可用凭据时，[tideModel.ts](../server/tideModel.ts) 将需求、选定分支、能力清单和输出约束发给 [现有适配器](../server/astra.ts)。本地代码中配置的标识是 `gpt-6.3-astra`。接口识别与账号权限需单独核实。此次验证使用模拟传输，没有实际提交计费请求，不能保证指定标识在线可用。

本机服务接受环境变量 OPENAI_API_KEY 或界面传递的临时请求凭据。没有凭据时仍可正常使用本地规则。未启用时不会发送创作需求。选择模型前先确认可以提交该项目内容。回复只能是受限的结构化立项和对白，必须符合原型数量、请求约束、玩法组合与角色规则。不会执行模型给出的代码或下载链接。后续过关规则、独立演算、素材装配和导出都在本机执行。

## 一份规则贯穿白模、合成与平行试玩

- [world.ts](../src/tide/world.ts) 以每秒 60 个逻辑步推进，记录资源、敌人、动作、继承、路线与结局。首局和再战拥有各自的种子、开局状态和输入。接管通过先重放前缀再接入实体键盘或触控实现。试玩片段、自动演示与独立手动输入分开处理。
- [paint.ts](../src/tide/paint.ts) 从相同的游戏状态绘制碰撞白模、实机和分屏。[sound.ts](../src/tide/sound.ts) 根据游戏事件合成提示与配乐。[pilot.ts](../src/tide/pilot.ts) 实现八个确定性策略和可重放输入。双屏可用相同种子对比独立决策，也可复制一侧的按键序列。跨局对照会先跑出两条首局记录，再从对应继承状态开始。
- [measure.ts](../src/pipeline/measure.ts) 与 [Lens.tsx](../src/pipeline/Lens.tsx) 在当前浏览器对同一场景分别显示和隐藏危险轮廓。每个截面检查局部亮度比，包含前景遮挡。固定校准库 [frames.json](../src/pipeline/frames.json) 和静态背景样本 [swatches.json](../src/pipeline/swatches.json) 供无需浏览器的批量复验使用。动态实测可能随轨迹、视口、浏览器而变。
- [package.ts](../src/tide/package.ts) 和 [release.ts](../src/pipeline/release.ts) 打包游戏、独立源码和复验材料。导出前重跑当前主版的白模通路。源码包提供运行时、19 份图片、游戏快照、8 条首局或继承回放、构建脚本与文件摘要。与完整的创作台工程分开交付。

## RSI 如何选版

1. [evolve.ts](../src/pipeline/evolve.ts) 从手动实验、指定目标、已验证的试玩反馈、盲测意见与现状选择任务。由预设的组合和简化操作提出候选。每项修改定位到玩法、美术、叙事、关卡或系统节点。受锁定和未选能力限制。
2. [evidence.ts](../src/pipeline/evidence.ts) 运行八种策略。每轮初筛使用 3 个种子，留出复验使用另外 6 个。每组 7 个操作策略计入首局有效通过率，另有单键反例。检查继承时使用相同首局结束状态和偏移种子重跑下一局。每轮原版与候选的场景相同。跨轮不假定样本相同。
3. 比较实际成功触发的事件、玩法选择、资源去向、结局、可行路径、受击、时间和视觉信号。候选必须在留出场景复现收益。守住稳定通路、慢反应、单键反例、原有玩法和结局。对受击、通关、坠落、委托、继承和预警变化设退步阈值。具体阈值在 guard 函数中。这些是可调整的产品策略，不能等同用户偏好。
4. 旧版可复现的手动首局通关输入若在新规则下失败，标记 human，停止自动合入。blocked 与 keep 保留当前设计。ready 在全自动下合入，在其他模式下等待确认。更改主设计会更新受影响交付与版本。独立复算可以验证初筛、留出组、白模结果与测试次数。
5. [survey.ts](../src/tide/survey.ts) 对离线答卷校验版本组合、进度、按键与结果指纹，回放后转换为摘要，跳过已导入记录，拒绝与内置策略完全一致的输入。收回的意见可以提示薄弱项，或避免默默回到较差的旧方案。没有身份服务，无法排除一人多填或精心构造的伪造，也没有在线遥测。

系统优化的是可运行的作品及其结构化设计，没有训练模型、改写自己的评审函数或任意生成新的二进制。

## 同一版本的选择对照

[决策提取与推演](../src/pipeline/forks.ts) 回放选定版本、种子、策略和自然达成的再战。只有实际经过的选择帧才会出现。两种操作都满足消耗时，按相同前缀重放两份世界，分别按 J、K，之后恢复同一策略。脚本不直接调整血量和资源。[双屏](../src/pipeline/DecisionPair.tsx) 以选择前一帧为零点，或在渡口的停手实验中按各自首领第一波的实际帧对齐。接管仍会把本局从头至该帧的原始按键交给游戏。可从候选打开，沿地址中的版本、轮次和轴回到原复验。手动试玩记录不写进地址。

[独立对照脚本](../scripts/tide-choices.mjs) 另行驱动同一游戏，从 64 组新种子执行配对选择，保存前缀摘要、结果与分组计数。工作台算法与实验逐例比对。该实验用于评审，不会自动更改版本或伪装成真人反馈。

## 工程复现

```sh
npm ci
npm run verify
npm run sample:tide
npm run study:tide
npm run study:choices
npm run stress:tide
```

重建样板会写回 src/pipeline/example.json，修改后再执行 npm run build 更新离线版。浏览器脚本要求安装相应 Playwright 浏览器。顺序运行以避免同时写 build 目录。

```sh
npx playwright install chromium webkit
npm run test:tide
npm run test:choices
npm run test:art:tide
npm run test:screens:tide
npm run test:performance:tide
PLAYFOLD_ENGINE=webkit npm run test:tide
PLAYFOLD_ENGINE=webkit npm run test:choices
PLAYFOLD_ENGINE=webkit npm run test:screens:tide
PLAYFOLD_ENGINE=webkit npm run test:performance:tide
```

两种引擎下的运行结果可参考 [验证报告](验证报告.md)。新增场景、前景角色、轮廓绘制或调色后，需要重新生成并核对固定校准数据。先构建，再用 Node 的 `--experimental-strip-types` 参数运行 [tide-sample.mjs](../scripts/tide-sample.mjs) 与 [tide-frames.mjs](../scripts/tide-frames.mjs)，不带 `--check` 时会写回样本。最后重新生成样板、构建并复验。
