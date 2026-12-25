# 重算环境光照（不需要显卡）

改了楼体外形或太阳角度以后，`public/light.js` 要重算，否则新墙面会带着旧楼的阴影和反光。这里的做法与
`src/dev/bakelight.ts` 相同（同样的网格、光线和存储格式），只是用处理器算，4 核约 2 分钟。

1. `apt-get install libembree-dev`，然后 `g++ -O3 -march=native -fopenmp bake.cpp -lembree4 -o bake`
2. 打开网页等加载完，在页面里执行 `tris.js`：它把模型三角形放进 `window.__tri`（存成 `tris.bin`），返回值里的 `sun` 七行存成 `sun.txt`
   （6 到 18 点的太阳方向，按夏季算）。不要在走进楼里之后导出。
3. `./bake 1024` 写出 `light.bin`，放到 `blender/export/`，再运行 `python3 scripts/pack_light.py`，然后 `python3 scripts/pack_fast.py`（会分成 `light.js`、`light_2.js`）

首次使用时拿没改过的地方和旧数据比过，天光一项相关系数 0.97，差别只出现在改过的楼附近。
