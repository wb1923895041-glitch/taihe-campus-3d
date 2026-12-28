# 安徽省太和中学 · 三维校园

用 Vite、TypeScript 和 three.js 做的学校网站与可步行的 3D 校园。**个人作品，不是学校官方网站。**

**在线浏览：https://wb1923895041-glitch.github.io/taihe-campus-3d/** （建议用电脑；首次进入 3D 需下载约 50 MB，之后存在浏览器里）

![全校精修](效果图/全校精修-2026-12-23.jpg)

## 能做什么
- 在空中环绕全校，或步行走进校园和大部分教学楼
- “开始游戏”：第三人称在开放校园里走动，骑电动车、开车，看小地图，做八个任务（含躲避巡逻的“逃课大作战”）
- 切换季节、时间、昼夜
- 教室、实验室、办公室、宿舍、走廊均可进入

### 游戏操作
W A S D 移动，鼠标转视角，Shift 冲刺，F 上下车，空格刹车，E 接任务，M 地图，P 菜单。校内限速 20 公里/时，超速会被保安拦下。
任务内容是虚构的；“寻访校史”里的史实见 `research/README.md`。

## 运行
```bash
npm install
npm run dev        # 3D 校园，http://127.0.0.1:5199
npm run build      # 输出到 dist/
```
`dist/index.html` 可以直接双击打开。学校网站在 `site/`，它从 `3d/` 子目录打开 3D 校园；
`bash scripts/deploy_site.sh` 会把两者一起放到桌面的“太和中学网站”文件夹（另需 Python、Pillow、NumPy）。

推送到 `main` 后，GitHub Actions 会自动构建并发布网站（`.github/workflows/pages.yml`）。

检查脚本（使用 Windows 版 Edge）：
```bash
node scripts/check-plans.mjs      # 房间、门窗、通道是否走得通
node scripts/check-textures.mjs   # 多次加载，比对贴图是否稳定
```

## 目录
| 目录 | 内容 |
|---|---|
| `src/` | 3D 校园源码 |
| `public/` | 已打包的贴图、人物、烘焙光照 |
| `site/` | 学校网站页面 |
| `flow/` | AI 效果图及其 3D 参考图 |
| `scripts/` | 打包、部署、检查脚本 |
| `research/README.md` | 建筑位置与外观的考证记录 |
| `_team/HANDOFF.md` | 开发说明与注意事项 |

## 真实与推测
- 建筑位置、名称和外观依据卫星图、航拍和实拍照片整理，见 `research/README.md`。
- 校园以外的太和县城（约 12 × 11 km 的街道、河道、街区、楼房轮廓）和全县约 59 × 44 km 的干线公路、河渠、城镇范围，描自 OpenStreetMap（© OpenStreetMap 贡献者，ODbL），见 `research/osm/README.md`。楼的高度和没画轮廓的楼是估的。
- `flow/成图` 与 `site/images` 是 **AI 效果图**，不是实拍。
- 楼内格局、房间用途与门牌、校服、人物长相、街上车辆，以及走廊陈设、井盖等小设施是推测的。

## 第三方
- [three.js](https://github.com/mrdoob/three.js)、[three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh)、[EZ-Tree](https://github.com/dgreenheck/ez-tree)：MIT
- 人物模型来自 [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox)：MIT，已修改

- 部分扫描贴图来自 [Poly Haven](https://polyhaven.com)：CC0

许可全文见 [THIRD_PARTY.md](THIRD_PARTY.md)。他人拍摄的参考照片没有收入本仓库。
