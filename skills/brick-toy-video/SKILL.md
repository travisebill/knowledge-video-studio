---
name: brick-toy-video
description: |
  Load this skill when the user asks for a brick-toy style explainer video made with code.
  用程式碼製作「積木玩具」風格的說明影片：等距假 3D 的通用積木與圓凸點、木紋桌面、接觸陰影、定格跳格（積木 12 fps、鏡頭 24 fps）、印字平磚與字幕條，交付 MP4、手機版與可編輯的場景原始碼。適合可數、可拆、可堆、可換的內容：數量關係（整數、分數、比例、面積、位值）、結構與拆解、步驟與組裝、重組與轉換。當使用者說「積木」「積木玩具」「積木動畫」「用積木說明」「積木風格的說明影片」，或要修改既有的 brick-toy 專案（src/engine.js、src/kit.js）時載入。不要用於：角色表演與對話、連續量（曲線、溫度、速度）、需要真實比例的圖（地理、人物）、文字多的內容、節點加箭頭的關係圖（用 classroom-sketch-video 或 paper-cut-explainer-video）、用生成式模型或實拍素材製作、或只是詢問風格建議而沒有要製作。
---

# Brick Toy Video

## 適用題材

積木有四個動作：數、拆、堆、換。內容要能被這四個動作說明，才適合這個風格。

| 積木的動作 | 對應的內容 | 例子 |
|---|---|---|
| 數凸點 | 數量關係 | 整數、分數、比例、面積、體積、位值 |
| 拆與組 | 結構 | 一個東西由哪些零件組成、拆解圖、模組 |
| 堆疊 | 步驟與順序 | 依序組裝的流程、層級 |
| 抽換 | 狀態變化 | 換一塊就換一個狀態、等值與轉換 |

不適合：角色表演與對話、連續量（曲線、溫度、速度）、有機形狀（地理、人物）、文字多的內容、節點加箭頭的關係圖。
使用者要的是這些內容時，建議改用教室板面手繪、剪紙景箱或知識短片。

固定不換的是木紋桌面、燈光、塑膠質感與定格跳格；積木的顏色、尺寸與排列由場景決定。
積木是通用長方體加圓凸點；不使用任何品牌的名稱、標誌與人偶。

## Inputs to collect

- 主題與分鏡：每個分鏡只講一件事，寫下要出現的積木、標籤與字幕。使用者沒給分鏡就依主題擬一份，先讓使用者看過再渲染。
- 規格：片長與 fps。沒指定時用 1920×1080、24fps（積木的動作以 12 fps 跳格，鏡頭維持 24 fps）。
- 旁白與配樂：引擎只出靜音畫面。要旁白先問使用者的 voice id，不要沿用舊專案的；拿不到就交付靜音版並在回覆中標明。

## Setup

1. 建立專案資料夾，把技能裡的腳本複製進去：

   ```bash
   SKILL=<技能目錄>
   P=<專案資料夾>
   mkdir -p "$P/src" "$P/tools" "$P/data" "$P/out/phone"
   cp "$SKILL/scripts/engine.js" "$SKILL/scripts/kit.js" "$P/src/"
   cp "$SKILL/scripts/render.js" "$SKILL/scripts/bake-hanzi.js" "$SKILL/scripts/selftest.js" "$P/tools/"
   cp "$SKILL/scripts/ARPHICPL.TXT" "$P/data/ARPHICPL.TXT"
   cp "$SKILL/references/scene-example.js" "$P/src/scene.js"
   ```

   原因：專案要能獨立重渲；筆順資料的授權條款必須與資料放在同一個資料夾。
   若使用者要改的是既有的 brick-toy 專案，直接改那個專案的檔案，不要用技能內的腳本覆蓋它。

2. 安裝相依並自我檢查：

   ```bash
   cd "$P" && npm init -y >/dev/null && npm i @napi-rs/canvas@1.2.1
   node tools/selftest.js
   ```

   原因：selftest 會驗證確定性、投影、凸點數、深度排序、穿透檢查、飛入落點、定格、光影、印字與字幕、字母與鍵線；沒過就不要渲染。
   `node`、`npm`、`ffmpeg` 不在 PATH 時，先找到實際路徑（常見在 `/opt/homebrew/bin`）再 `export PATH=...`，不要假設。

## Procedure

1. 寫場景：`src/scene.js` 匯出多個 `build*()` 函式，每個回傳 `S.finish()`。API 見 `references/scene-api.md`，可直接改寫 `references/scene-example.js`。
   - 座標的單位是凸點間距：x 往右下、y 往左下、z 往上。磚塊以最小角與尺寸表示，尺寸對齊整數格；疊放時 z 用 `BRICK_H`。
   - 磚塊不能互相穿透，`S.finish()` 會直接報錯。同一個位置要先後放兩塊時，用 `K.lift()` 讓舊的先飛走。
   - 文字：字幕與平磚上的中文字要先烘焙；數字、符號與拉丁字母 A–Z 是內建的（元素符號與分子式可以直接寫）。
   - 引擎與零件庫是技能的一部分，改動後自我檢查與回歸比對都不再保證既有影片的畫面。要改的是既有影片時，直接改那個專案裡的檔案。

2. 烘焙用到的中文字：`node tools/bake-hanzi.js <所有中文字>`。
   原因：筆順資料只下載這支影片用到的字；沒烘焙的字會在建立場景時直接報錯。
   烘焙會覆蓋整個 `data/hanzi.json`：專案裡已有其他場景時，要把那些場景用到的字一起帶進去，否則舊場景會壞掉。

3. 檢查時間軸：`node tools/render.js --scene <匯出名稱>` 會印出片長與磚塊、字幕、虛線框的數量。

4. 渲染代表靜幀並實際看圖：`node tools/render.js --scene <名稱> --still <秒數,...> --out previews`。每個分鏡至少一張、每次換場前後各一張。
   原因：全片渲染只要幾分鐘，先看靜幀能便宜地抓出重疊、位置寫錯、字超出畫面。

5. 連續動態檢查：把受影響的 2–4 秒渲染成連續格（`--range <起>,<訖> --fps 24 --out frames/<名稱> --jpeg`，再用 ffmpeg 的 `select` 與 `tile` 拼成膠捲圖），在目標 fps 下逐格看。
   原因：穿模、陰影錯位、飛入穿過別的磚塊這類問題在靜幀裡看不出來，只有連續看才發現。

6. 渲染全片影格到新的目錄：`node tools/render.js --scene <名稱> --range 0,<片長秒數> --fps 24 --out frames/<新目錄名> --jpeg`。
   原因：輸出目錄裡已有影格時 `render.js` 會拒絕渲染（`--resume` 只用來接續中斷的渲染）；改過場景或引擎後重用舊目錄，會把舊影格混進成片。

7. 編碼：

   ```bash
   ffmpeg -y -nostdin -framerate 24 -start_number 0 -i frames/<目錄>/f%06d.jpg \
     -vf "scale=in_range=full:out_range=tv,format=yuv420p" -c:v libx264 -preset medium -crf 17 \
     -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
     -x264-params colorprim=bt709:transfer=bt709:colormatrix=bt709 -movflags +faststart out/<名稱>.mp4
   ```

   原因：色彩三項要同時寫在命令列與 x264 參數，只寫其中一邊時播放器讀不到正確的 bt709。
   輸入用 `f%06d.jpg` 樣式，不要用萬用字元（外接磁碟會留下 `._*` 側車檔）。

8. 驗證：`ffprobe` 確認尺寸、fps、幀數、片長與色彩三項；`ffmpeg -v error -i out/<名稱>.mp4 -f null -` 確認整片解碼沒有錯誤；PSNR 對來源影格確認編碼沒有走樣：

   ```bash
   ffmpeg -hide_banner -nostdin -i out/<名稱>.mp4 -framerate 24 -start_number 0 -i frames/<目錄>/f%06d.jpg \
     -lavfi "[0:v]format=gbrp[a];[1:v]format=gbrp[b];[a][b]psnr" -f null -
   ```

   再抽全片膠捲圖與換場連續格實際看一次。

9. 手機版：

   ```bash
   ffmpeg -y -nostdin -i out/<名稱>.mp4 -vf "scale=1280:720:flags=lanczos,format=yuv420p" \
     -c:v libx264 -preset slow -crf 30 -color_range tv -colorspace bt709 \
     -color_primaries bt709 -color_trc bt709 \
     -x264-params colorprim=bt709:transfer=bt709:colormatrix=bt709 -movflags +faststart out/phone/<名稱>.mp4
   ```

   原因：手機版不要再加 `scale=in_range=full:out_range=tv`，加了就會把黑階抬成灰。

## 製作規則

這幾條是實際做出影片時踩過的，改場景前先看一遍。

- **質感放在媒材層，承載資訊的元素保持乾淨。** 桌面、光線與塑膠反光可以有紋理；字、虛線框、關鍵積木的顏色要乾淨。
- **顏色只留給積木。** 積木用飽和的玩具色，桌面保持自然木色；白色要偏冷才不會變奶油色。
- **鏡頭不要跳格。** 積木的動作以 12 fps 跳格是定格的味道；鏡頭也跳格會變成抖動。
- **積木是剛體。** 不拉伸、不變形；重量感來自落點的兩格回彈。
- **凸點不印字。** 標籤印在平磚上，字沿平磚的 -y 方向讀。
- **效果也用積木做。** 水、火、光、玻璃用透明色的磚塊，不用漸層或粒子。
- **飛入的磚塊陰影要淡而糊。** 停在桌面上的陰影清楚；飛在空中的陰影越淡越糊。
- **鍵線從凸點長出來。** 原子價這類主題用 `K.hover()`：原子卡上凸點後抬起，每個凸點拉一條虛線連到原子，凸點數（＝鍵數）隨時看得到。
- **積木模型是簡化的。** 鍵角只有 90° 與 180°、原子大小相同。講科學時要在畫面上或回覆中說明：模型只看鍵數，不代表真實形狀。
- **畫面上幾塊就是幾塊。** 數量是這個風格的重點，積木數要與字幕上的數字一致。

## 已知限制

- 沒有推倒（剛體旋轉）：磚塊只會平移與堆疊，不會傾倒。
- 陰影只落在桌面，不會落在其他磚塊的頂面上。
- 鏡頭只有平移與縮放，沒有視角變化與景深。

## 交付

- `out/<名稱>.mp4`（1080p）與 `out/phone/<名稱>.mp4`（720p）。
- 沒有旁白與配樂時要在回覆中標明。
- 審核完成後列出可刪除的暫存（影格、預覽圖、node_modules），只列不刪，由使用者決定。
