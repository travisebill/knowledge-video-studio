# 場景 API

三層，各自一個檔案：

- `src/engine.js`：布幕、燈光、皮革疊色、操縱桿、字牌、熄燈。固定不換。
- `src/kit.js`：通用造型工具，寫任何題材的偶都會用到的函式。
- `src/parts.js`：一組漢唐主題的範例零件，可直接用、可改、可整組不用。

## 場景建構

```js
const { createScene } = require('./engine');
const S = createScene({ W: 1920, H: 1080 });
S.at(t);              // 把游標移到絕對時間 t
S.wait(dt);           // 游標往後 dt 秒
S.blackout(t0, t1);   // 熄燈換場：t0 到 t1 之間燈滅再亮，游標移到 t1
return S.finish();    // 回傳場景物件；S.DUR 是片長
```

`t0` 沒給時用游標的時間。`S.blackout` 之後的偶與字牌從 `t1` 開始；熄燈前一個分鏡的偶要給 `t1` 與 `exit: { to: 'none' }`，讓它們在暗場裡撤走。

## 偶

```js
S.puppet({
  x, y, t0, t1,
  depth,     // 0 貼幕、1 最遠；或 [[t, d], ...] 關鍵幀
  pos,       // [[t, x, y], ...] 位置關鍵幀，時間必須遞增
  posEase,   // 'inout'（預設）、'linear'、'in'、'out'
  sway,      // { amp, period, phase }
  alpha,     // 預設 0.84
  enter,     // { from: 'below'|'top'|'left'|'right'|'none', dur, dist }
  exit,      // { to: 'below'|'top'|'left'|'right'|'none', dur, dist }
  clip,      // [x0, y0, x1, y1] 只在矩形內可見（場景座標）
  parts,     // 部位陣列，父部位在前
  rods       // 操縱桿
});
```

部位可以給 `pts`（多邊形）、`ellipse: [cx, cy, rx, ry]` 或 `path(ctx)`，其餘欄位：

- `pivot`：關節位置；`angle`：角度（弧度）或 `[[t, a], ...]` 關鍵幀。
- `parent`：父部位的索引；子部位在父部位的旋轉之內。
- `holes`：鏤空讓光穿過。`{ type: 'dots', bbox, step, r }`、`{ type: 'slits', bbox, step, w }`、`{ type: 'ring', c, r, n, dot }`；也可以給陣列，一個部位多組鏤空。
- `detail(ctx)`：額外的線條（五官、紋理）。
- `noOutline`：不畫外框；`joint: false`：不在關節處畫鉚釘。

## 字牌

```js
S.plaque(str, x, y, size, { t0, t1, color, alpha, speed, sway, enter, exit, rod: false, pos, posEase });
```

字一筆一筆刻出來，刻完的時間在 `plaque.carveEnd`。名牌寬 `size × (1.06 × 字數 + 0.68)`、高 `size × 1.52`。`rod: false` 不畫操縱桿（標題與地名用）。
只能刻中文字（筆順資料只有中文），沒烘焙的字會在建立場景時報錯。

## 通用造型工具（`src/kit.js`）

座標：原點在腳底（地面），y 向上為負；人物與動物朝右，要朝左用 `flip()`。
部位用 `pts`（多邊形）、`ellipse: [cx, cy, rx, ry]` 或 `path(ctx)`；`path` 裡用下面幾個畫形狀的函式。

| 函式 | 用途 |
|---|---|
| `limb(a, b, r0, r1)` | 兩端圓頭的肢體多邊形，從 a 到 b、半徑 r0 到 r1；回傳點陣列給 `pts` |
| `blob(ctx, pts)` | 通過各控制點中點的平滑封閉曲線 |
| `poly(ctx, pts)` | 多邊形 |
| `arch(ctx, x0, x1, yTop, yBase)` | 逆時針的拱門；和順時針的外框放在同一個 path 裡，填色時會被挖掉 |
| `rectHole(ctx, x0, y0, x1, y1)` | 逆時針的矩形洞口，同樣是挖掉 |
| `dome(ctx, cx, yBase, rx, ry)` | 順時針的圓頂 |
| `ribbon(p0, p1, p2, w0, w1, n)` | 沿二次曲線的帶子（脖子、尾巴）；回傳點陣列給 `pts` |
| `shadeHex(hex, f)` | 把顏色變暗（遠側的腿、背光面），f 小於 1 |
| `swing(a, b, T, phase, amp, knee)` | 關節擺動的角度關鍵幀：a 到 b 之間以週期 T 擺動；`knee` 為 true 時只在往前擺的半個週期彎曲 |
| `walkTracks(w, T, phase, amp, knee)` | 依走動時間 `w` 產生四肢的角度關鍵幀 |
| `go(x, y, w, v, T, bob)` | 行進的位置關鍵幀：從 (x, y) 以速度 v 走，走動時身體隨步伐起伏；配合 `posEase: 'linear'` |
| `flip(o)` | 左右鏡像（回傳同一個物件） |
| `scale(o, k)` | 等比縮放（回傳同一個物件） |
| `negate(a)` | 把角度或角度關鍵幀反號（子部位要保持垂直時用） |

顏色常數：`RED` `AMBER` `GREEN` `INDIGO` `BROWN` `SLATE` `SKIN` `DARK` `TAN` `CREAM` `INK`。只是常用的皮革色，任何 hex 都能直接用；`INK` 是細節線條的顏色。

`walk = [開始走, 停下, 再走, 結束]`；第三個等於第二個表示走完就停住。

自寫零件回傳 `{ parts, rods, sway }`，用 `Object.assign(零件, { x, y, t0, t1, ... })` 餵給 `S.puppet`。範例見 `references/scene-example.js` 的 `warrior()`。

## 範例零件（`src/parts.js`）

一組漢唐主題的零件，需要 `kit.js` 放在同一個資料夾。

| 函式 | 用途 |
|---|---|
| `figure({ robe, hat, hatColor, staff, beard, front, back, phase, rodAlpha })` | 人物。`hat`：`guan` 官冠、`cloth` 布巾、`fur` 皮帽、`turban` 頭巾；`front` / `back` 是前手、後手的角度（負值往前抬起） |
| `camel({ color, blanket, rolls, walk, T, phase })` | 駱駝 |
| `horse({ color, blanket, gallop, walk, rider, T, phase })` | 馬，可帶騎手 `{ robe, hat, hatColor, arm }` |
| `gate()` | 城門 |
| `town()` | 綠洲城鎮 |
| `palm({ phase })` | 棕櫚 |
| `silk()` `grapes()` `walnuts()` | 貨物 |
| `roof(ctx, half, yEave, halfRidge, yRidge)` | 翹角屋頂的路徑，給 `path` 用 |
| `ground({ w, color })` `dune({ w, h, n, ph, color })` `mountains({ w, n, h, color })` `sun()` | 地面、沙丘、山、太陽：多數題材都能直接用 |
| `mapPanel()` `pin()` `marker()` | 地圖面板、釘點、城市標記 |

`gate()` 與 `town()` 的顏色寫在函式裡，不接受參數；人物與動物的形狀也是固定的，只有顏色與配件可傳。
要換造型就改這個檔，或用 `kit.js` 寫自己的零件。

## 渲染

`renderFrame(scene, t)` 回傳畫布。相機是 `1 + 0.04 × min(1, t / DUR)`，全片緩慢推近。
