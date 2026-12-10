# 場景 API

兩層，各自一個檔案：

- `src/engine.js`：桌面、等距投影、深度排序、陰影、定格跳格、鏡頭、字幕。
- `src/kit.js`：顏色、磚塊／平板／平磚的選項，以及飛入、抬起、堆疊、拆解、抽換的排程。

## 座標

單位是凸點間距。x 往右下、y 往左下、z 往上。磚塊以最小角 `(x, y, z)` 與尺寸 `(w, d, h)` 表示；尺寸對齊整數格，`h` 用 `BRICK_H`（磚塊）或 `PLATE_H`（平板）。疊放時 z 用 `BRICK_H`。

## 場景建構

```js
const { createScene, BRICK_H } = require('./engine');
const S = createScene({ W: 1920, H: 1080 });
S.at(t);              // 把游標移到絕對時間 t
S.wait(dt);           // 游標往後 dt 秒
S.cam([[t, cx, cy, zoom], ...]);   // 鏡頭關鍵幀
return S.finish();    // 回傳場景物件；S.DUR 是片長
```

`S.finish()` 會檢查磚塊有沒有互相穿透，有就報錯。

## 磚塊

```js
S.brick({
  x, y, z, w, d, h, color,
  studs,            // 預設 true；平磚設 false
  text,             // 印在頂面的字（平磚用）
  t0, t1,           // 出現與消失的時間
  enter,            // { type: 'arc', dur, from: [dx, dy, dz], arc }：從 from 飛入並卡入
  exit,             // { type: 'lift', dur, to }：抬起飛走
  move,             // [[t, x, y, z], ...] 位置關鍵幀
  guide,            // [x, y, z]：畫一條虛線連回原位
  bonds,            // [x, y, z]：每個凸點畫一條虛線連到目前位置（鍵線）
  swapAt, color2    // 在 swapAt 換色
});
```

## 字幕與虛線框

```js
S.caption(str, { x, y, size, icon, t0, t1 });
S.outline({ x, y, w, d, t0, t1 });
```

字幕是畫面下方的深色圓角條，白字，左邊一塊小積木；不受鏡頭影響。`S.outline` 是桌面上的虛線框，標出「一整塊」的位置。

## 零件庫

| 函式 | 用途 |
|---|---|
| `K.brick(o)` `K.plate(o)` `K.tile(o)` | 磚塊、平板、印字平磚的選項物件 |
| `K.place(S, o)` | 從畫面外飛入並卡入；`from` 是起點相對終點的位移 |
| `K.lift(b, t1, o)` | 在 t1 之前抬起飛走 |
| `K.stack(S, list, t0, gap)` | 依序堆疊 |
| `K.explode(bricks, o)` | 拆解：拉開、保持、收回，並畫虛線連回原位 |
| `K.hover(bricks, t0, t1, h)` | 懸浮：卡上凸點後抬起 h，每個凸點畫一條虛線連到磚塊（鍵線） |
| `K.swap(S, old, neu, t0)` | 抽換 |

顏色：`RED` `BLUE` `YELLOW` `GREEN` `ORANGE` `WHITE` `BLACK` `GREY` `DGREY` `TAN` `AZURE`。任何 hex 都能直接用。

## 文字

中文字要先烘焙（`node tools/bake-hanzi.js`），用筆順資料的字形填色。數字、`+ - = / × . : ?` 與拉丁字母 A–Z 是內建的向量字形，不需要烘焙。

## 渲染

`renderFrame(scene, t)` 回傳畫布。積木的動作以 12 fps 跳格，鏡頭不跳格。鏡頭 `(cx, cy)` 是畫面中心對到的 `(x - y)` 與 `((x + y) / 2 - z)`。
