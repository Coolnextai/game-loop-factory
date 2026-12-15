# 末日战役 · Playfold 舰队切片

这是一段基于《三体Ⅱ》的非官方互动演绎。木星附近，接触艇驾驶员失去编队的应答，在水滴两次折返前必须选择救人或送出记录。玩法和分支结局均为独立设计。直接试玩请打开同批发行的「末日战役.html」。所有运行资源都包含在该文件中。

## 在创作台继续制作

建议使用 Node.js 22.22 和 npm。源码包在 Playfold/examples 放了当前工程的快照，保留了版本变更和评测记录。也可把同批导出的「末日战役.playfold.json」用于下面的构建。

在 Playfold 目录安装和构建一次即可，子目录使用同一套依赖。若本机已有 Playfold 在运行，源码副本请选择独立端口。

```sh
npm ci
npm run typecheck
npm run build:web
PORT=4398 npm start
```

打开 [本地创作台](http://127.0.0.1:4398/?showcase=blackwake&surface=graph)，使用导入功能打开项目。在左侧可输入「打开水滴转向」「打开折返救援」「打开第二章」或「导出」。本地制作人识别特定意图，由已实现的机制和关卡规则构建版本。没有连接云端推理服务的要求。

## 单文件构建和复验

另开终端进入 Playfold 目录。发布文件输出到 fleet/dist/index.html。调试版本为独立的 lab.html，带脚本控制台，仅用于 QA 和录制。

```sh
cd fleet
PROJECT="../examples/末日战役.playfold.json"
npm run build -- "$PROJECT"
npm test
ROUTES=512 REPORT=dist/proof.json npm run bench -- "$PROJECT"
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
export FFMPEG=ffmpeg TAKES=dist/recording
node tools/trailer.mjs stills
node tools/trailer.mjs audio
node tools/trailer.mjs render
```

录制需要 Chromium、硬件图形加速和带 libx264 与 AAC 的 FFmpeg。录制脚本在同一个游戏引擎中按分镜重现操作，分别录制画面和混音，包含互斥的两条结局线。

语音已经随包附带。重新制作通讯时，使用 [Kokoro ONNX](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) 的 onnx/model_quantized.onnx 和 tokenizer.json，放到同一文件夹。把 voices 中的 zf_xiaobei、zm_yunjian 和 zm_yunyang 三个 bin 文件放在该目录或 voices 子目录。可在独立 Python 环境安装 numpy、scipy、onnxruntime、misaki[zh]，运行 `python tools/voice.py 模型目录 --ffmpeg ffmpeg`，或追加 `--only sight convoy` 单独重制。当前演示使用 misaki 0.9.4 和 onnxruntime 1.19.2。包里不含模型权重。

## 素材

- [场景参考](https://x.com/liyue_ai/status/2132473821936636279) 提供镜头和氛围灵感。游戏中的飞船、运动、反射、破片和光效由程序生成。
- [木星表面](https://svs.gsfc.nasa.gov/12021/) 来自 NASA / Goddard Space Flight Center / STScI。[银河背景](https://svs.gsfc.nasa.gov/4851/) 来自 NASA / Goddard Scientific Visualization Studio，ESA / Gaia / DPAC。
- 中文台词用 [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) 的预置合成音色生成，音乐与音效由 Web Audio 合成。Three.js 许可见 assets/three-LICENSE.txt。

