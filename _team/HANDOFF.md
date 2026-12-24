# 可走进的校园：现状（2026-12-23）
室内（light）、室外（outdoor）、行走（walk）三部分都已并入 src/，桌面版（Desktop/太和中学网站）已更新，`diff -rq dist 桌面/3d` 一致。
并入前的备份：_merge_backup/src_before_walk、src_before_light、src_before_outdoor。_team/light、_team/outdoor、_team/walk 是合并前的旧副本，仅供查阅。

结构
- plan.ts 按每栋楼的真实门窗分房间 → shell.ts 造墙体门窗楼梯 → enter.ts 只加载近处的楼 → kit.ts 家具与室内光 → pupils.ts 师生就座。
- 走动：core/walk.ts + core/levels.ts；家具占地来自 kit.solids()。
- 室内像素：渲染目标 alpha 约 0.875，photoproject.ts 的 project 通道把室内颜色放进 tPaint、表面类别放进 tFine.b（重打光着色器已用满 16 个贴图单元，新增贴图前先腾位）。
- 夜灯 core/lamplight.ts；车流 world/traffic.ts + vehicles.ts；雪地清扫的路 world/ways.ts。
- 帧率：main.ts due() 高刷屏隔帧画；renderer.ts pace() 连续低于约 34 帧时降低分辨率，最低到标准清晰度。

检查：node scripts/check-plans.mjs（无 FAIL）；_team/snap.mjs 无头浏览器截图；从楼外按键走进新教学楼三楼、综合楼三楼、教学楼二层外廊均走通。
已知不足：圆形楼体、部分塔楼不能进；触屏操作未在真机上试过；首次打开约 15–28 秒，主要是着色器编译。
推测内容：楼内格局、房间用途与门牌、校服样式、人物长相、街上车辆。
部署：bash scripts/deploy_site.sh，再 diff -rq。

精修与真实性修正（2026-12-23）
- 新文件：world/closeup.ts（近景细节，52 m 内且视点低于 7 m 或步行时显示）、world/fittings.ts（灯、长椅、垃圾桶、伸缩门、隔扇门、参考图替身）、world/boards.ts（走廊印刷物）。改动前备份：_merge_backup/src_before_fine。
- flow/成图 是 AI 图，不能当建模依据：黑灯笼、石狮、银色伸缩门都是它编的。以 flow/参考/*-photo.jpg 和 research/ 的实拍为准：庭院灯=白杆金臂玉兰灯；西门花坛=绿篱圈+土+一棵圆冠灌木；伸缩门=黑色尖头。
- AI 图里有而现实没有的东西，加进 fittings.ts 的 pictured，否则会被印到模型上。
- photoproject.ts 的着色器写在一行里：行尾加 // 会注释掉后面的代码（曾因此丢掉调色，画面整体变假）。只用 /* */。
- 地砖偶发变黑：未能复现，怀疑是 GPU 画布丢底色，已改用内存画布；scripts/check-textures.mjs 可多次加载比对。
- 改画面后必须与旧版同机位对比，不能只看新图。

开放世界玩法（2026-12-23）
- src/game/：play.ts 主控，missions.ts 任务，nav.ts 黄线导航，ride.ts 驾驶，map.ts 地图，fx.ts 光圈与声音。
- 导航对车辆避开窄处和桥、在国泰路靠右；ride.ts 的 free() 负责卡住时自动转出来。
- 车流按玩家车辆的朝向和尺寸让行（traffic.ts 的 ride 参数），否则横停的车会被一路推走。
- 桥两端柱子后面的夹角用 lake.ts 的 bridgeNook 封住；不要改窄 bridgeDeck，会在桥面正中造成新的卡点。
- 新增动作：node scripts/people/addclip.mjs 名称（需要 assets_src/rocketbox，不在仓库里）。
- 逃课大作战：patrol.ts 管巡逻、视线、追赶；missions.ts 里 sneak: true 的任务才会出现巡逻的人，任务结束即移除。
- 游戏流畅度：renderer.ts 的 setBrisk/keepUp 只在游戏里生效，目标 60 帧，先降环境遮蔽和树的精度，再降分辨率（最低 0.6 倍），降了没用就还原；菜单“画质”可选自动/流畅/精细。
- 游戏里阴影贴图在目标移动 18 米后才重画（室内 6 米，environment.ts 的 slack），湖面倒影每 3 帧画一次（lake.ts 的 reflection.every）。
- main.ts 的 warmRooms 在进入游戏的黑幕里先把各类房间画一遍，免得第一次看到教室时因编译着色器停顿。enter.ts 留着最近离开的 8 栋楼，回头不用重建。
- 测画面时若屏蔽绘制，阴影会停留在旧的一次；要从开始前就真实绘制。
- 加载：files.ts 的 ahead() 在搭建校园时依次提前下载后面要用的文件；下载过的存进浏览器 Cache（taihe-files），按 vite.config.ts 算出的内容指纹判断是否过期。
- public/interior.js 的几何先做差分和字节重排再压缩（scripts/pack-interior.mjs，interior.ts 的 unpackGlb 还原，逐位无损）。图片试过无损重排，省 1.6 MB 但每次解码慢约半秒，没有采用。
- 改贴图生成（textures.ts、stone.ts、vehicles.ts 的 melted）时，要与旧版逐张比对数据，结果应完全相同。

## 试玩反馈修复（2026-12-24）

- 楼内的墙、楼板、楼梯：`Enter.update` 改为最近的楼先建，20 m 内每帧一层，6 m 内一次补齐。以前跑得快或帧率低时会走进空壳。
- 菜单“进入教室”等入口以前不带碰撞（`goTo` 传了 null），现在和步行一样。
- 行走网格从 0.38 m 起算（东大门、长廊的 0.35 m 台基可以踏上去），树叶不再挡路，树干照旧；`Grid.fill` 修好，湖面不能走。
- 东大门：两侧台基，中间车道与路面齐平，伸缩门收在北侧；门前后铺装连成一片。车道高度是按能通车推定的，没有实拍依据。
- 骑行：校内默认不超速（Shift 加速），转向限到每秒约 75°，身边有人不再刹停，行人会让路，并排的车不再互相顶住。
- 鼠标灵敏度约减半，暂停菜单可选慢/中/快（`taihe.mouse`，步行游览共用）。
- 黑板内容在 `src/world/lessons.ts`，十种，按教室位置选。综合楼二楼北侧和三楼以上改为公共教室，用途是推测的。
- 校名大字：`src/world/lettering.ts` 用 `src/core/brush.ts` 里的字形做立体字（`scripts/lettering/build.py` 生成，马善政毛笔楷书，SIL OFL）。真实校名由顾明远题写（2025 年 10 月西大门启用，来源百度百科），没有原字照片，现在的字只是同类毛笔字，不是原迹。
- 开着的门板会挡人（`levels.ts`，位置与 `shell.ts` 的门扇一致），改门扇时两处一起改；南院平房处的围墙在屋外断开。
- 教学楼主楼（`teaching.ts` mainBlock，hull `mainS`，use `main`）：门洞可通行（`lake.ts` 的 `deck()` 管红台阶和门洞地面），门洞南侧有入口、门厅、楼梯和六层。内部房间划分是推测的；北侧一小段仍不能进。
- 校外街面（`src/world/shops.ts`，由 `city.ts` 调用）：国泰路西侧、观音堂街东侧和南边路口的门面房、招牌、防盗窗、空调、封闭阳台、雨棚**都是推测**，没有实拍依据；招牌只写行当（文具店、早餐、太和板面…），不写真实店名。国泰路对面 346 以南、300 以北补了行道树。
- 逆光时整条街发白，原因是白天的泛光（bloom）把太阳光晕当成了墙面颜色；`main.ts` 里白天已关掉泛光，黄昏和夜晚照旧。
- 楼内（本轮）：教学楼主楼门厅有公告栏、光荣榜（无真实姓名）、绿植、长凳；门洞顶加灯；门洞北侧底层是 hull `mainN` 四间小屋（值班室等，用途是推测），北侧二至六层仍是实心：外立面北段只有转角玻璃和门洞侧窗，看不出里面，没有依据不编。
- 综合楼一层几间大屋改成“图书阅览室”，三层以上小会议室改成“书法教室/美术教室”，都是推测。
- 墙面油漆（`roomphotos.ts` 的 `agedPaint`）：原来每米重复同一组掉漆，现在大部分是干净漆面，掉漆只成片出现、各处不同。印刷品都在 `boards.ts` 一张图上（下半张是新加的，内容为通用文字）。
- 地砖变黑：一直没能复现。最可能是浏览器内存紧张时某张图没画出来；`roomphotos.ts` 现在检查画出来的图，近黑就重画（最多 4 次），解码失败也不再中断。未证实。
- 树冠、绿篱、草地与红色（green 线）：远处树冠用小枝逐块取舍和变色（`trees.ts` 的 sprig），镜头 2.4 米内的树叶会淡出；绿篱修剪不齐、远处由芯子接替亮度（`hedge.ts`）；草地色和阳光下红色的收敛在 `photoproject.ts`。

## 试玩问题复查（2026-12-24，第二轮）

- 黄线（`game/nav.ts`）：格子改为 1 米，每半米查一次能不能站人。以前 2 米一格只查格子中心，线会穿过树干、雕塑和桥栏杆，照着走就卡住。
- 楼内指路（`game/indoors.ts`）：从目标房间往外搜到最近的门；黄线先带到这扇门，进楼后沿走廊、楼梯到房间，小地图在楼内放大。
- `scripts/check-plans.mjs`：Linux 上自动用 /opt/pw-browsers/chromium（也可设 BROWSER_PATH）；mainN/mainS 的 15 处报错是误报（门开在 3 米宽的门洞里，脚本往门前走 3 米当然撞墙），现在从门洞西端的红台阶走进去查；新增“jobs”一项：只照黄线走完所有任务，卡住就报错。改了树、花坛、围栏、门窗后都要跑一遍。
- 镜头（`play.ts` 的 clear、`levels.ts` 的 view）：不再穿进柜子、厕所隔板、书架、低天花板和头顶的楼梯。`Cell.solid` 每块第五个数是家具高度，由 `furnish` 自动量出。
- 椅子（`furn.ts`）现在挡人。
- 脚底高度（`crowd.ts` 的 ground）范围扩到整张地图，并包括教学楼台阶和校外人行道；校外空地是 −0.08。
- 停着的车：人正对着走会顺着绕开；骑车顶住停着的车时会自己转出来（`ride.ts` 的 parked，和挡墙时同一套办法）。
- 雪松下枝修到 2 米以上（`trees.ts`），人从树下走不再穿过枝条；长廊走道收窄到坐凳内侧。
- 旧运动场围栏没有门，人进不去；PR 12 的新运动场有入口，合并后再查一次。
