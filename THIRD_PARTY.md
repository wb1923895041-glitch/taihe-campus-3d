# 第三方素材与许可

## Microsoft Rocketbox

`public/people.js` 中的服装、手与动作取自 https://github.com/microsoft/Microsoft-Rocketbox ，已修改（服装、比例、合并与压缩）；现在只用它的服装、手和动作，头换成了下面的 VRoid 样本人物。

```text
MIT License

Copyright (c) 2020 Microsoft

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## VRoid 样本人物（CC0）

`public/people.js` 中人物的脸和头发取自 VRoid Studio 的样本人物，来源 https://github.com/madjin/vrm-samples （提交 e16eb187，仓库说明写明 CC0）：Sendagaya Shino、Sendagaya Shibu、Sakurada Fumiriya、HairSample_Male、Vivi、Victoria Rubin（六名学生），HairSample_Female（只用于女老师）。

授权依据：

- 所用的每个 VRM 文件内，授权字段都写着 `licenseName: CC0`。转换脚本 `scripts/people/anime.py` 会检查这个字段，不是 CC0 就停止。
- 官方说明 https://vroid.pixiv.help/hc/en-us/articles/4402614652569 点名列为 CC0 的有 HairSample_Male、HairSample_Female 等，没有逐个点名其余五个。
- 2021-06-29 的 v0.14.0 起，Vivi、Victoria Rubin 改名为 AvatarSample_E、G，Shino、Shibu、Fumiriya 停止附带（https://vroid.pixiv.help/hc/en-us/articles/4402035114777 ）。这里用的是改名、停止附带之前导出的文件。

已修改：头发改为自然发色，去掉猫耳等饰物，减面，配上上面 Rocketbox 的服装和动作。

## 奶蛙

`public/naiwa.js` 中的模型与动作取自 lanlanyangyang 的“奶蛙 · 第九版”（ https://github.com/lanlanyangyang222/NaiwaFrog_3D_OpenSource ），采用 [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)，**不得用于商业用途**。改动：另做两档远看用的简化网格，数值压缩存放，颜色调暗一点，去掉腮红层、跑步和踉跄动作（`scripts/naiwa/build.mjs`）。

奶蛙是网友从“奶龙”衍生的二创形象，原形象的权利归第七印象文化传媒（深圳）有限公司。这里只作非商业的同人展示，与奶龙官方、太和中学都没有关系。权利方如有异议，请在本仓库提 Issue，会立即撤下：把 `src/world/naiwa.ts` 里的 `SHOW` 改成 `false`，删除 `public/naiwa.js`。

## 奶家人（奶蛋、奶鼠等 12 个形象）

`public/naifamily.js` 中的模型和颜色贴图取自 sheepbooy 的“奶蛙 3D 模型库”（ https://github.com/sheepbooy/naiwa-models ，8ac4cee）的轻量版，采用 [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)，**不得用于商业用途**。用了其中 12 个：小奶蛙、奶蛋、奶鼠、奶豆、奶狗、奶粉、奶鸡、奶猫、奶兔、奶鱼、奶茶、奶瓶。改动：另做两档远看用的简化网格，数值压缩存放，去掉光泽贴图，颜色调暗一点（`scripts/naiwa/family.mjs`）；动作是本项目加的，原模型不会动。原仓库标明模型由混元 3D 生成。

这些形象同样是网友围绕“奶蛙”的二创，这里只作非商业的同人展示，与奶龙官方、太和中学都没有关系。权利方如有异议，请在本仓库提 Issue，会立即撤下：把 `src/world/naifamily.ts` 里的 `SHOW` 改成 `false`，删除 `public/naifamily.js`。

## 太和县地图数据（`public/taihe/`）

由 Overture Maps Foundation 2026-12-16.0 版数据（https://overturemaps.org ）裁剪、简化、换算坐标而来：

- 道路、铁路、河湖、行政界线、地名：© OpenStreetMap contributors，Open Database License 1.0（https://www.openstreetmap.org/copyright ）。`public/taihe/` 里由它得出的数据同样按 ODbL 1.0 提供，生成方法在 `scripts/taihe/`。
- 房屋轮廓：Shi 等，East Asian buildings，https://doi.org/10.5281/zenodo.8174931 ，CC BY 4.0。相邻的轮廓已合并成长方形；高度、层数、屋顶是本项目估的，不属于原数据。
- 部分地名：Overture Maps places，CDLA Permissive 2.0。

## Poly Haven

沥青等扫描贴图来自 https://polyhaven.com ，CC0。

`public/taihe/ground.webp`（校外近处的泥土、草地、砂石、水泥、柏油和人行道砖）由 `scripts/ground/pack.py` 生成，用到 Poly Haven 的 forrest_ground_03、forrest_ground_01、grass_path_3、concrete_floor_worn_001 和上面的沥青，都是 CC0；图片取自 npm 包 aframe-enviropacks 0.10.0 和 @nice2dev/assets-2d 1.2.0 里的原图。砖缝、盲道、裂缝是本项目画的。

## Rapier 物理引擎

`public/physics.js` 是 https://github.com/dimforge/rapier.js 0.19.3（`@dimforge/rapier3d-compat`）原样打包，Apache License 2.0，许可全文见 https://www.apache.org/licenses/LICENSE-2.0 。

## three-pinata（碎裂）

玻璃和墙皮碎块的形状由 https://github.com/dgreenheck/three-pinata 2.0.1（`@dgreenheck/three-pinata`，MIT License，作者 Daniel Greenheck）切分，未改动源码，随 `campus.js` 一起打包。

## npm 依赖

three.js、three-mesh-bvh、EZ-Tree、meshoptimizer 均为 MIT，许可全文随各自的 npm 包提供。
