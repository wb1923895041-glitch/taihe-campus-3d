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

`public/people.js` 中人物的脸和头发取自 VRoid Studio 的样本人物，来源 https://github.com/madjin/vrm-samples （提交 e16eb187，仓库说明写明 CC0）：Sendagaya Shino、Sendagaya Shibu、Sakurada Fumiriya、HairSample_Male、Vivi、Victoria Rubin（六名学生），HairSample_Female、Vita（只用于两位老师）。

授权依据：

- 所用的每个 VRM 文件内，授权字段都写着 `licenseName: CC0`。转换脚本 `scripts/people/anime.py` 会检查这个字段，不是 CC0 就停止。
- 官方说明 https://vroid.pixiv.help/hc/en-us/articles/4402614652569 点名列为 CC0 的有 HairSample_Male、HairSample_Female 等，没有逐个点名其余六个。
- 2021-06-29 的 v0.14.0 起，Vivi、Vita、Victoria Rubin 改名为 AvatarSample_E、F、G，Shino、Shibu、Fumiriya 停止附带（https://vroid.pixiv.help/hc/en-us/articles/4402035114777 ）。这里用的是改名、停止附带之前导出的文件。

已修改：头发改为自然发色，去掉猫耳等饰物，减面，配上上面 Rocketbox 的服装和动作。

## Poly Haven

沥青等扫描贴图来自 https://polyhaven.com ，CC0。

## Rapier 物理引擎

`public/physics.js` 是 https://github.com/dimforge/rapier.js 0.19.3（`@dimforge/rapier3d-compat`）原样打包，Apache License 2.0，许可全文见 https://www.apache.org/licenses/LICENSE-2.0 。

## three-pinata（碎裂）

玻璃和墙皮碎块的形状由 https://github.com/dgreenheck/three-pinata 2.0.1（`@dgreenheck/three-pinata`，MIT License，作者 Daniel Greenheck）切分，未改动源码，随 `campus.js` 一起打包。

## npm 依赖

three.js、three-mesh-bvh、EZ-Tree 均为 MIT，许可全文随各自的 npm 包提供。
