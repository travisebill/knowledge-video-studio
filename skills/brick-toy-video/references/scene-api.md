# 方塊世界場景 API

引擎在 `src/engine.js`，零件庫在 `src/kit.js`，場景寫在 `src/scene.js`。
範例見 `scene-example.js`（一座村莊：鋪地形、蓋兩棟房子、種樹、蓋水井、人物與動物走動、字幕與鏡頭）。

## 座標與畫面

- 單位是方塊。x 往右下、y 往左下、z 往上；模型的原點在最小角 (x, y, z)，往 +x、+y、+z 延伸。
- 一個方塊在 1080p 是 64×32 像素的菱形頂面加 32 像素高（zoom 1）。鏡頭是正交投影，只能平移與縮放。
- 只畫頂、左（朝 +y）、右（朝 +x）三個面；被鄰居擋住的面不畫。看不到的底面與背面不畫。
- 光從左前上方來：頂面最亮、左面次之、右面背光。被擋住的頂面與左面會變暗（陰影）。

## 場景建構器

`js
const E = require('./engine'), K = require('./kit');
const S = E.createScene({ W: 1920, H: 1080, blocks: K.BLOCKS });   // 另可設 seed、sky: ['#9fd0fb', '#e9f6ff']、clouds: false、ss: 1、solidWater: true
S.at(3.6);                       // 把時間游標設到 3.6 秒
S.wait(2);                       // 游標往後 2 秒
S.model({ vox, w, d, h, x, y, z, scale, t0, t1, build, remove, move, bob, hop, linear, flip, foot });
S.caption('再蓋房子', { t0: 3.6, t1: 10.4, x, y, size: 52, icon: true });
S.cam([[0, cx, cy, zoom], [5, cx, cy, zoom]]);   // 鏡頭關鍵幀；不設就自動取景
const scene = S.finish();        // 算片長 scene.DUR、檢查穿透
E.renderFrame(scene, t);         // 回傳共用的畫布，要立刻 toBuffer()
`

- `build: { from, to, order }` — 方塊依序出現。`order`：`layers`（預設，由下而上）、`wave`（從後角往前掃，同一欄同時出現）、`top`（由上而下）。剛出現的兩格從上方落下。
- `remove: { from, to, order }` — 拆掉；預設由上而下，`order: 'layers'` 由下而上。
- `move: [[t, x, y, z], ...]` — 位置關鍵幀。`bob` 是走路時的跳動高度（方塊為單位），`hop` 是每一步的距離；`linear: true` 等速，否則每段緩入緩出。
- `flip: true` — 左右鏡像（模型沿 y 軸翻過來）。
- `foot` — 腳下畫一塊陰影；預設只有小於一格的模型（角色、动物）才有，而且腳下要有方塊。
- `t0 / t1` — 模型存在的時間；預設從游標開始、一直存在。
- 整數格上的模型（scale 1、位置是整數、沒有 move）不能在同一時間佔同一格，`finish()` 會報錯。
- 同一格可以由不同模型先後佔用（置換）：舊的 `remove`、新的 `build`，時間不重疊。兩邊用同樣的 `from`、`to` 與 `order`，每一格會在同一格跳格換掉。
- `solidWater: true` — 透明方塊（水、玻璃）的範圍先鋪一層天空色，雲不會從水裡透出來。水面後面剛好有雲時，雲會像一塊污漬浮在水上。

## 零件庫

`js
K.BLOCKS                                  // 方塊表
K.model(w, d, h)                          // 空模型
K.set(m, x, y, z, type) / K.del(m, x, y, z)
K.box(m, x0, y0, z0, x1, y1, z1, type)    // 實心長方體（含兩端）
K.hollow(m, x0, y0, z0, x1, y1, z1, type) // 外殼
K.merge(dst, src, ox, oy, oz)             // 把 src 併進 dst

K.terrain(w, d, fn)                       // 三層地形；fn(x, y) 回傳地表方塊。放在 z = -2 時地表頂端在 z = 1
K.house({ w, d, h, roof, wall, base, corner, chimney })   // 門朝 +y，屋頂多出一格屋簷
K.tree({ kind: 'oak' | 'birch' | 'pine', h, r })
K.well()
K.person({ skin, hair, shirt, pants, shoe })   // 正面朝 +x
K.sheep() / K.pig() / K.cow() / K.chicken()

K.build(S, model, { x, y, z, t0, dur, order, flip, remove })          // 蓋起一個模型
K.spawn(S, model, { x, y, z, t0, move, bob, hop, linear, flip })       // 角色或動物（scale 0.125）出現並走動
K.cam(t, x, y, z, zoom)   // 看向世界座標 (x, y, z) 的鏡頭關鍵幀
`

方塊：

- 有像素材質：`grass dirt stone cobble log planks leaves birch birchLeaves pineLeaves brick roof slate thatch sand path crop hay door`
- 透明：`glass`、`water`
- 純色（給角色與動物用，縮得很小也不會閃）：`white red orange yellow green cyan blue purple pink brown grey black skin hair eye mouth snout horn`

自訂方塊：

```js
K.BLOCKS.magma = { tex: K.tex3(K.T.sand, K.T.sand) };   // 用現有材質
K.BLOCKS.lava = { color: [220, 80, 30] };                  // 純色
K.BLOCKS.mantle = { tex: K.tex3(mantle, mantle) };         // 自己畫：材質函式拿到 16×16 的畫布
function mantle(c) { K.noise(c, [112, 38, 28], 0.12, 1); K.specks(c, [236, 120, 40], 18, 2); }
```

材質函式可用的小工具：`K.noise(c, [r, g, b], 幅度, 種子)`、`K.specks(c, [r, g, b], 數量, 種子)`、`K.all(c, [r, g, b], alpha)`、`K.P(c, x, y, [r, g, b], alpha)`。

## 鏡頭

- 鏡頭值是 `[cx, cy, zoom]`：畫面中心對到 `x - y = cx`、`(x + y) / 2 - z = cy` 的位置。用 `K.cam(t, x, y, z, zoom)` 產生，不要自己算。
- 沒有用 `S.cam()` 指定時，`finish()` 會把所有方塊投影後的範圍框進畫面，下方留 12% 給字幕。
- 自動取景與 `K.cam` 的縮放都取 0.25 的倍數，讓材質像素落在整數上。鏡頭停住時畫面最銳利。
- 移動中的鏡頭是 24 fps；材質像素在移動時會略微不齊，這是像素風格的正常現象。

## 文字

- 字幕是畫面下方的深色圓角條，左邊一個小草方塊圖示。
- 中文字要先烘焙：`node tools/bake-hanzi.js <字>`。沒烘焙的字在 `S.caption()` 就會報錯。
- 內建字形：0–9、`/ + - = × . : ?`、A–Z、`、，。！`。其他符號會被當成空白。

## 畫的順序

- 整數格上的方塊依 (x, y, z) 的字典序畫，後面的自然蓋住前面的。
- 角色與動物當成一個盒子插進去：畫在所有被它擋住的方塊之後、所有擋住它的方塊之前。
- 字典序偶爾會讓這兩種方塊的順序相反，引擎會把中間那一段方塊重排一次。
- 三個東西互相擋住時沒有正確順序，引擎會選一個。
- 移動中的模型與方塊相交（互相切進去一部分）時沒有嚴格的前後：引擎比較兩者的頂面、左面、右面，比較靠鏡頭的那一個畫在後面。

## 品質

- 預設以 2 倍解析度作畫再縮回 1080p，斜邊才不會有鋸齒（`ss: 1` 可關掉，渲染較快）。
- 同一個 t 一定產生同一張畫；全片渲染約每幀 0.3 秒。
