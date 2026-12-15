# 末日战役 · Playfold 舰队切片

这是一段基于《三体Ⅱ》的非官方互动演绎。木星附近，接触艇驾驶员失去编队的应答，在水滴两次折返前必须选择救人或送出记录。玩法和分支结局均为独立设计。直接试玩请打开同批发行的「末日战役-V08.html」。所有运行资源都包含在该文件中。

## V08 归航号

水滴转向后，驾驶归航号穿过断列、直角转向和最后的灯三片舰阵。也可以从首页、章节或创作管线的实机合成节点直接进入。单章可重复练习，战役里完成的救援和航迹会影响后续舰队指挥。默认角色是本作虚构的舰桥人员，事件分支与台词均重新创作。参考了 [Jan Orszulík 的交锋演示](https://x.com/JanOrszulik/status/2132560635271753736) 和 [《我的三体之章北海传》](https://www.bilibili.com/bangumi/media/md28223066) 的题材与通讯氛围。

- 先点「操舰练习」。练习会辅助稳住航向、放慢反应窗口。三步沿用实机碰撞判定，失手可重试，随时退出，不计入战役存档和评测。
- WASD 或方向键移动。按住 F 清理橙色碎片带，靠近蓝圈接回船员。电脑也可按住鼠标指向具体碎片带。手机拖动操舰，使用屏幕下方按钮。
- 金色碎片近身按 Q 反弹。水滴无法弹开，看到折线可以提前驶离，或按空格侧闪。极限侧闪和回波都可蓄能。E 可呼叫邻舰破障，靠近金色航迹时优先远传。保留蓄能可在前两段结束时自修船体。
- 风险路线在水滴沿红线接近时出现。看到「借尾流」松开方向控制，按空格或点侧闪迎向它。按住脉冲优先击散碎片，放开优先截获航迹。折返的两段共用一次机会。未踩准时机可能损失两格船体。
- 两次转移供能时，可在牵引、回波和推进中任选尚未安装的升级。数字键 1 到 3 直接选择。C 进入舰体检视，拖动旋转，滚轮或双指缩放。H 切换提示，P 暂停，M 切换声音。
- 至少救回 3 舱并存活才通关。救回 3 或 6 舱可带入 1 或 2 格回响，取回 1 或 3 份航迹可带入 1 或 2 次校时。全收集用时按 60 Hz 模拟时间计至最后一项入手，暂停、过场及慢放不额外计时。本机纪录按项目、航线、难度和节奏分开。
- 结算可看高光、回放全程或重听本次通讯。回放基于分段输入和升级选择重新运行，禁止结算和存档写入。恢复中途存档后，通讯列表从这次重新进入开始计。
- 创作台的美术、技术美术、动画、提示和系统模块分别控制光照、粒子、慢放、HUD 和难度。也可以描述「换条航线」「改为绝境」「关闭慢镜头」「精简提示」「打开近舰交锋」。V07 及更早版本保留各自的规则。

### 交锋评测

快速检查使用 10 条探索航线。独立复验用另一批 256 条配对航线，8 种脚本分别重跑输入。命令行同时覆盖标准和绝境难度。除通关率外，检查 6 舱与 3 份航迹全部带回、完成时间、剩余船体、无操作对照、回波、侧闪、联动和两条借尾流路线。能力开关和操舰策略对照分别报告。95% 区间按整条航线成对重采样 600 次。评测可检查是否有实际取舍，玩家是否乐于重试仍需真人独立试玩。

## V07 舰桥与回声港

- 先在「制作管线」选玩法 A、B、C 及对应白模，进入「平行试玩」对比。下方可调整十项内容，预览、修改和 Bench 在同一工作台。左侧可说“打开内容制作”“试听配音”“试玩回声港”“独立复验”。
- 在十二波指挥中，每四波有一次舰桥调度。按 E 暂停，花 2 格回响结对、补令或为撤离存一枚幻影。保留 4 格回响可用空格保护当前波次。调度和反制共享幻影容量。
- 回声港是原创战后推演。完成撤离后可带着信号、航标、损伤和剩余幻影进港。主界面也可独立试玩。八站中按 1 / 2 / 3 选门，先看下一站，再决定接人、送信或充电。空格双接，换门会取消。C 切换座舱，F 倍速，P 暂停。自由巡航可拖动环顾，W / S 升降，A / D 横移，H 净屏。低性能设备可使用战术图。
- 评测区默认以 24 条留出航线快速检查接驳，点「复验 256 条航线」独立评估战役和接驳。供电候选先在另 128 条航线排序。所有脚本共用同一组航门。按航线分组做 2,000 次配对自举，保留失败样本。减少失败不可替代真人偏好。复验结果可导出，评审和成本记录保存在工程版本下。

## 在创作台继续制作

建议使用 Node.js 22.22 和 npm。源码包在 Playfold/examples 放了当前工程的快照，保留了版本变更和评测记录。也可把同批导出的「末日战役.playfold.json」用于下面的构建。

在 Playfold 目录安装和构建一次即可，子目录使用同一套依赖。若本机已有 Playfold 在运行，源码副本请选择独立端口。

```sh
npm ci
npm run typecheck
npm run build:web
PORT=4398 npm start
```

打开 [本地创作台](http://127.0.0.1:4398/?showcase=blackwake&surface=graph)，使用导入功能打开项目。在左侧可输入「打开近舰交锋」「打开水滴转向」「打开折返救援」「打开第二章」或「导出」。本地制作人识别特定意图，由已实现的机制和关卡规则构建版本。没有连接云端推理服务的要求。

## 单文件构建和复验

另开终端进入 Playfold 目录。发布文件输出到 fleet/dist/index.html。调试版本为独立的 lab.html，带脚本控制台，仅用于 QA 和录制。

```sh
cd fleet
PROJECT="../examples/末日战役.playfold.json"
npm run build -- "$PROJECT"
npm test
FILE=dist/index.html npm run test:harbor
ROUTES=256 PORT_AUDIT_SEED=0x74491da3 REPORT=dist/proof.json npm run bench -- "$PROJECT"
npx playwright install chromium webkit
FILE=dist/index.html npm run test:browser -- --quick
FILE=dist/index.html BOTH=1 PHASE=1 CHASE=1 LOSS=1 npm run test:story
FILE=dist/index.html VIEW=393x852 TOUCH=1 HARD=1 LINKED=1 SKIP=1 PHASE=1 CHASE=later BOTH=1 npm run test:story
```

如果只复制 fleet 目录，可在该目录运行 `npm ci`。不带项目参数时构建默认场景。`npm test` 在 Playfold 根目录验证创作台集成，在 fleet 下验证游戏规则和回放。

## 从哪里修改

| 目标 | 文件 |
|---|---|
| 玩法、十二波时机、编队与策略脚本 | src/rules.ts、src/pilot.ts |
| 航线、能量、采样、折返、接应 | src/flight.ts、src/crossing.js |
| 战役、检查点、结局判定 | src/saga.ts、src/campaign.js |
| 校验输入回放与对照结果 | src/proof.ts、tools/bench.mjs |
| 舰体、水滴、镜头和灯光 | src/hulls.js、src/probe.js、src/encounter.js、src/light.js |
| 控件、触屏、无 WebGL2 降级 | src/visor.js、src/runtime.js、src/map.js |
| 配乐、音效、通讯 | src/audio.js、assets/radio.json、tools/voice.py |
| 内嵌、版本、制作人、作品导入导出 | ../src/pipeline/fleet/ |
| Game Quality Bench 接口 | ../src/pipeline/bench/fleet.ts |

存档以时间步输入和分支决策为准。加载时重新演算战果、推进剂和幻影，章节练习不覆盖完整战役。策略测试比较同一航线和版本下的行为结果，真人是否愿意继续需要单独观测。更改规则后请同步检查旧版兼容和同种子回放。

## 演示与音频复现

```sh
node tools/build.mjs --debug "$PROJECT"
export FFMPEG=ffmpeg TAKES=dist/helm
npm run test:duel
npm run reel:duel -- stills
npm run reel:duel -- render
# 旧版回声港分镜
export FFMPEG=ffmpeg HARBOR=1 TAKES=dist/recording
node tools/trailer.mjs stills
node tools/trailer.mjs audio
node tools/trailer.mjs render
```

录制需要 Chromium、硬件图形加速和带 libx264 与 AAC 的 FFmpeg。录制脚本在同一个游戏引擎中按分镜重现操作，分别录制画面和混音，V08 剪辑由一段高光和一次完整交锋组成。旧版剪辑包含舰桥、救援、自由巡航与接驳。去掉 HARBOR 参数可导出原版双线分镜。

语音已经随包附带。重新制作通讯时，使用 [Kokoro ONNX](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) 的 onnx/model_quantized.onnx 和 tokenizer.json，放到同一文件夹。把 voices 中的 zf_xiaobei、zm_yunjian、zm_yunyang 和 zf_xiaoni 四个 bin 文件放在该目录或 voices 子目录。可在独立 Python 环境安装 numpy、scipy、onnxruntime、misaki[zh]，运行 `python tools/voice.py 模型目录 --ffmpeg ffmpeg`，或追加 `--only sight convoy` 单独重制。当前演示使用 misaki 0.9.4 和 onnxruntime 1.19.2。包里不含模型权重。

## 素材

- [bnj 的环城空间参考](https://x.com/bnj/status/2132532471740924199?s=46) 用于观察城市纵深和桥下飞行。回声港的建筑、列车、水面和舱壁在本地生成，未打包参考片段。
- [FTL](https://subsetgames.com/ftl.html) 与 [Homeworld 3](https://store.steampowered.com/app/1840080/Homeworld_3/) 提供资源取舍和空间编队方面的参考。对白和调度规则为本项目原创。

- [场景参考](https://x.com/liyue_ai/status/2132473821936636279) 提供镜头和氛围灵感。游戏中的飞船、运动、反射、破片和光效由程序生成。
- [木星表面](https://svs.gsfc.nasa.gov/12021/) 来自 NASA / Goddard Space Flight Center / STScI。[银河背景](https://svs.gsfc.nasa.gov/4851/) 来自 NASA / Goddard Scientific Visualization Studio，ESA / Gaia / DPAC。
- 中文台词用 [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) 的预置合成音色生成，音乐与音效由 Web Audio 合成。Three.js 许可见 assets/three-LICENSE.txt。

