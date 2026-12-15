# Playfold · 末日战役 V08「归航号」

[下载离线游戏](https://github.com/Coolnextai/game-loop-factory/raw/refs/heads/main/releases/playfold-v08/game/Playfold-V08.html) · [创作管线](Playfold/从这里开始.md) · [八版工程](Playfold/examples/末日战役.playfold.json) · [Game Quality Bench](Game-Quality-Bench/README.md) · [复验结果](Game-Quality-Bench/evidence/实测摘要.md)

## 直接试玩

将 [Playfold-V08.html](game/Playfold-V08.html) 保存到本地，用浏览器打开。如果在 GitHub 上看到文件预览，请点右上角的下载按钮。游戏资源、中文语音和音乐已包含在文件里，无需安装依赖或连接服务。

- **单章**　点「近舰交锋」，建议第一次先选「操舰练习」。驾驶归航号穿过三片舰阵，救回至少 3 舱。全收集目标是 6 舱和 3 份航迹。
- **战役**　点「开始战役」。救回的船员和取回的航迹会影响后续指挥。操作、升级与回放见 [舰队说明](Playfold/fleet/README.md)。

![近舰交锋实机画面](Game-Quality-Bench/evidence/screens/实机.jpg)

## 修改游戏与制作管线

使用 Node.js 22.22.2，在仓库根目录运行以下命令。

```sh
cd releases/playfold-v08/Playfold
npm ci
npm run build:web
PORT=4398 npm start
```

打开 [本地创作台](http://127.0.0.1:4398/?showcase=blackwake&surface=graph)，点击「切换项目」和「导入舰队项目」，选择 `examples/末日战役.playfold.json`。可在 [制作画布](Game-Quality-Bench/evidence/screens/完整管线.jpg) 的「实机合成」节点进入近舰交锋。项目含 V01 至 V08。

要重建离线游戏，在同一 Playfold 目录安装依赖后执行以下命令。

```sh
node fleet/tools/build.mjs examples/末日战役.playfold.json
cmp fleet/dist/index.html ../game/Playfold-V08.html
```

## 复验 Bench

独立评测工程包含规则、操舰脚本、测试和原始记录。另开终端，从仓库根目录执行以下命令。

```sh
cd releases/playfold-v08/Game-Quality-Bench
npm ci
npm test
npm run verify
```

复验重新生成快速、扩展和双难度三份报告，并与交付原件逐字节比对。8 种操舰策略在 256 条航线上各跑两种难度，共 4,096 局。自动脚本验证规则和回放，玩家的投入感还要靠独立试玩判断。源码位置、成片复现方法和两个工程的关系见 [交付说明](交付说明.md)。

## 文件校验与版本

在本目录执行 `shasum -a 256 -c SHA256.txt` 可检查原交付包的 975 个文件。清单自身、此页和单独附带的离线游戏不在该清单内。用 `shasum -a 256 -c game/SHA256.txt` 单独核对游戏。

[上一份独立交付 V06](../playfold-v06/) 继续保留。本目录独立于仓库的默认平台，GitHub Pages 仍使用原有平台入口。
