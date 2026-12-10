---
name: shadow-puppet-video
description: |
  Load this skill when the user asks for a shadow-puppet style explainer video made with code.
  用程式碼製作「皮影戲」風格的說明影片：暖色布幕與燈光、皮革偶相乘疊色、離幕越遠越糊、字牌逐筆刻字、熄燈換場，交付 MP4、手機版與可編輯的場景原始碼。人物、景物與配色由零件決定，會依題材的造型語言自訂，不限於某一種時代或地區。適合有角色、有物件的故事類主題（歷史、文學、地理、神話、民間故事等）；數理與自然科學的過程要自己寫箭頭與流程零件，比較不適合。當使用者說「皮影戲」「皮影風格」「皮影動畫」「皮影說故事」，或要修改既有的 shadow-puppet 專案（src/engine.js、src/kit.js、src/parts.js、src/scene.js）時載入。不要用於：教室板面手繪（用 classroom-sketch-video）、剪紙／紙雕立體景箱（用 paper-cut-explainer-video）、以圖表與實驗數據為主的知識短片（用 vibe-knowledge-film）、用生成式模型或實拍素材製作、或只是詢問風格建議而沒有要製作。
---

# Shadow Puppet Video

## 適用題材

皮影是「偶在幕上演」，適合有角色、有物件、能用一個畫面說完一段故事的主題：歷史、文學、地理、神話、民間故事等任何時代與地區。
固定不換的是布幕、燈光與皮革質感；人物、景物與配色由零件決定，跟著題材的造型語言走（見 Procedure 第 1 步）。
數理與自然科學的過程比較不適合：因果關係要用箭頭、流程與數字表達，得自己寫這類零件，畫面也容易變得擁擠。
使用者要的是數理或自然科學時，先建議改用教室板面手繪或剪紙景箱；使用者仍要皮影就照做。

## Inputs to collect

- 主題與分鏡：每個分鏡只講一件事，寫下要出現的角色、景物與字牌。使用者沒給分鏡就依主題擬一份，先讓使用者看過再渲染。
- 造型語言：依題材定人物、景物與配色（見 Procedure 第 1 步）。使用者沒指定就依主題擬一份，和分鏡一起讓使用者看過再渲染。
- 規格：片長與 fps。沒指定時用 1920×1080、30fps。
- 旁白與配樂：引擎只出靜音畫面。要旁白先問使用者的 voice id，不要沿用舊專案的；拿不到就交付靜音版並在回覆中標明。

## Setup

1. 建立專案資料夾，把技能裡的腳本複製進去：

   ```bash
   SKILL=<技能目錄>
   P=<專案資料夾>
   mkdir -p "$P/src" "$P/tools" "$P/data" "$P/out/phone"
   cp "$SKILL/scripts/engine.js" "$SKILL/scripts/kit.js" "$SKILL/scripts/parts.js" "$P/src/"
   cp "$SKILL/scripts/render.js" "$SKILL/scripts/bake-hanzi.js" "$SKILL/scripts/selftest.js" "$P/tools/"
   cp "$SKILL/scripts/ARPHICPL.TXT" "$P/data/ARPHICPL.TXT"
   cp "$SKILL/references/scene-example.js" "$P/src/scene.js"
   cp "$SKILL/references/scene-lineup.js" "$P/src/lineup.js"
   ```

   原因：專案要能獨立重渲；筆順資料的授權條款必須與資料放在同一個資料夾。
   若使用者要改的是既有的 shadow-puppet 專案，直接改那個專案的檔案，不要用技能內的腳本覆蓋它。

2. 安裝相依並自我檢查：

   ```bash
   cd "$P" && npm init -y >/dev/null && npm i @napi-rs/canvas@1.2.1
   node tools/selftest.js
   ```

   原因：selftest 會驗證確定性、相乘疊色、離幕模糊、熄燈、刻字與換場分組；沒過就不要渲染。
   `node`、`npm`、`ffmpeg` 不在 PATH 時，先找到實際路徑（常見在 `/opt/homebrew/bin`）再 `export PATH=...`，不要假設。

## Procedure

1. 依題材定造型語言，先寫下來再動手：
   - 這個題材的人物是什麼輪廓（頭飾、服裝、體態）、景物是什麼形狀、用哪一組顏色。寫成一份清單，和分鏡一起讓使用者看過。
   - 顏色不限定用 `src/kit.js` 的常數，任何 hex 都能直接用。皮影是相乘疊色，顏色會被暖色布幕染暖，冷色要挑飽和一點的；同一個題材定一組主色與輔色，背光面用 `shadeHex(color, 0.7~0.8)`。
   - 文字：字牌只能刻中文字（筆順資料只有中文），拉丁字母或其他文字不能刻。需要文字時用中文，或不放字牌。

2. 寫場景：`src/scene.js` 匯出多個 `build*()` 函式，每個回傳 `S.finish()`。API 見 `references/scene-api.md`，可直接改寫 `references/scene-example.js`。
   - 用 `src/kit.js` 的工具寫這個題材的零件（`limb`、`blob`、`poly`、`ribbon`、`swing`、`walkTracks`、`go`、`flip`、`scale`），放在 `src/scene.js` 或另開一個檔。`references/scene-example.js` 的 `warrior()` 是一個自寫零件的範例。
   - `src/parts.js` 是一組漢唐主題的範例零件，可以直接用、可以改、也可以整組不用；其中地面、沙丘、山、太陽、地圖面板、釘點與城市標記是多數題材都能用的。
   - 要改零件造型時先跑 `node tools/render.js --scene buildLineup --still 1,1.25 --out previews` 看陳列圖（只陳列 `parts.js` 的零件）；自寫的零件另外渲染靜幀檢查，確認造型正確再放進場景。
   - 引擎與零件庫是技能的一部分，改動後自我檢查與回歸比對都不再保證既有影片的畫面。要改的是既有影片時，直接改那個專案裡的檔案。

3. 烘焙用到的中文字：`node tools/bake-hanzi.js <所有中文字>`。
   原因：筆順資料只下載這支影片用到的字；沒烘焙的字會在建立場景時直接報錯。
   烘焙會覆蓋整個 `data/hanzi.json`：專案裡已有其他場景時，要把那些場景用到的字一起帶進去，否則舊場景會壞掉。

4. 檢查時間軸：`node tools/render.js --scene <匯出名稱>` 會印出片長與偶、字牌、熄燈的數量。

5. 渲染代表靜幀並實際看圖：`node tools/render.js --scene <名稱> --still <秒數,...> --out previews`。每個分鏡至少一張、每次熄燈前後各一張。
   原因：全片渲染只要幾分鐘，先看靜幀能便宜地抓出重疊、位置寫錯、字超出畫面。

6. 連續動態檢查：把受影響的 2–4 秒渲染成連續格（`--range <起>,<訖> --fps 30 --out frames/<名稱> --jpeg`，再用 ffmpeg 的 `select` 與 `tile` 拼成膠捲圖），在目標 fps 下逐格看。
   原因：懸空、瞬間重疊、物件停住不動這類問題在靜幀裡看不出來，只有連續看才發現。

7. 渲染全片影格到新的目錄：`node tools/render.js --scene <名稱> --range 0,<片長秒數> --fps 30 --out frames/<新目錄名> --jpeg`。
   原因：輸出目錄裡已有影格時 `render.js` 會拒絕渲染（`--resume` 只用來接續中斷的渲染）；改過場景或引擎後重用舊目錄，會把舊影格混進成片。

8. 編碼：

   ```bash
   ffmpeg -y -nostdin -framerate 30 -start_number 0 -i frames/<目錄>/f%06d.jpg \
     -vf "scale=in_range=full:out_range=tv,format=yuv420p" -c:v libx264 -preset medium -crf 17 \
     -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
     -x264-params colorprim=bt709:transfer=bt709:colormatrix=bt709 -movflags +faststart out/<名稱>.mp4
   ```

   原因：色彩三項要同時寫在命令列與 x264 參數，只寫其中一邊時播放器讀不到正確的 bt709。
   輸入用 `f%06d.jpg` 樣式，不要用萬用字元（外接磁碟會留下 `._*` 側車檔）。

9. 驗證：`ffprobe` 確認尺寸、fps、幀數、片長與色彩三項；`ffmpeg -v error -i out/<名稱>.mp4 -f null -` 確認整片解碼沒有錯誤；PSNR 對來源影格確認編碼沒有走樣：

   ```bash
   ffmpeg -hide_banner -nostdin -i out/<名稱>.mp4 -framerate 30 -start_number 0 -i frames/<目錄>/f%06d.jpg \
     -lavfi "[0:v]format=gbrp[a];[1:v]format=gbrp[b];[a][b]psnr" -f null -
   ```

   再抽全片膠捲圖與換場連續格實際看一次。

10. 手機版：

   ```bash
   ffmpeg -y -nostdin -i out/<名稱>.mp4 -vf "scale=1280:720:flags=lanczos,format=yuv420p" \
     -c:v libx264 -preset slow -crf 30 -color_range tv -colorspace bt709 \
     -color_primaries bt709 -color_trc bt709 \
     -x264-params colorprim=bt709:transfer=bt709:colormatrix=bt709 -movflags +faststart out/phone/<名稱>.mp4
   ```

   原因：手機版不要再加 `scale=in_range=full:out_range=tv`，加了就會把黑階抬成灰。

## 製作規則

這幾條是實際做出影片時踩過的，改場景前先看一遍。

- **同一分鏡的人物與背景要同步進場。** 背景從下方升起而人物不進場，熄燈後亮燈那一瞬間會看到人物站在半空中、地面還在下面。人物與背景用同一組 `enter`。
- **位置關鍵幀的時間必須遞增。** 遞減的關鍵幀會讓物件整段停在起點，看起來像沒在動。
- **名牌寬度是 `字級 × (1.06 × 字數 + 0.68)`、高 `字級 × 1.52`。** 多個名牌排在一起時先算寬度再定位置，否則會疊在一起。
- **判斷名牌排版要用刻完之後的時間點。** 字牌逐筆刻出來，刻完的時間在 `carveEnd`；剛出現時只刻了幾筆，看起來像缺字或與旁邊的名牌重疊。
- **多件物件交會時要錯開。** 兩件東西反向移動一定會在中途重疊；讓其中一件先抬起再平移、最後放下。
- **裁切線要對齊真實的物體邊緣。** 裁切線落在物體中間會出現一條看不見的切線。
- **偶的比例要合理。** 騎在動物上的人，肩膀要高於動物背部，否則看起來只有一顆頭。
- **相鄰的偶顏色要有對比。** 顏色相近的兩個偶疊在一起會融成一片。
- **會動的零件要掛在會動的父部位上。** 弓要 `parent` 手臂而不是軀幹，否則手抬起時弓不會跟著走。

## 交付

- `out/<名稱>.mp4`（1080p）與 `out/phone/<名稱>.mp4`（720p）。
- 沒有旁白與配樂時要在回覆中標明。
- 審核完成後列出可刪除的暫存（影格、預覽圖、node_modules），只列不刪，由使用者決定。
