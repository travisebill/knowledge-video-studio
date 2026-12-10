---
name: brick-toy-video
description: |
  Load this skill when the user asks for a block-world (Minecraft-like) style explainer video made with code.
  用程式碼製作「方塊世界」風格的說明影片：等距 2.5D 的方塊貼 16×16 像素材質，物件、建築、人物、動物都由方塊堆出來；方塊一塊一塊蓋起（12 fps 跳格）、光影、方塊雲、字幕條，交付 MP4、手機版與可編輯的場景原始碼。適合畫得出來的東西：場景與建築、物件與結構、人物與動物、步驟與組裝、數量與堆疊。當使用者說「方塊」「方塊世界」「Minecraft 風格」「像 Minecraft 那樣」「用方塊蓋」「方塊動畫」「方塊風格的說明影片」，或要修改既有的方塊世界專案（src/engine.js、src/kit.js）時載入。不要用於：連續量（曲線、溫度、速度）、需要真實比例的圖、文字多的內容、節點加箭頭的關係圖（用 classroom-sketch-video 或 paper-cut-explainer-video）、角色對話與表演（用 shadow-puppet-video）、需要換視角才看得懂的內容（要看底面、背面或左側的構造，需要平視、仰視或正俯視的圖，需要旋轉或遠近感的形狀；能改成剖面呈現的除外）、用生成式模型或實拍素材製作、或只是詢問風格建議而沒有要製作。
---

# 方塊世界影片

## 適用題材

方塊世界能呈現的是「用方塊堆出來的東西」：場景、建築、物件、人物、動物，以及它們一塊一塊蓋起來、拆掉、換位置的過程。

| 方塊的動作 | 對應的內容 | 例子 |
|---|---|---|
| 蓋起 | 步驟、組裝、建造過程 | 房子由地基蓋到屋頂、零件依序裝上去 |
| 堆疊與排列 | 數量、面積、體積、位值 | 幾個方塊排成一面牆、一層一層堆起來 |
| 結構 | 東西由哪些部分組成 | 剖面、拆解、內部構造 |
| 場景 | 有空間關係的說明 | 村莊、聚落、棲地、地理景觀 |
| 角色與動物 | 誰在哪裡、做什麼 | 人物走動、動物覓食 |

不適合：連續量（曲線、溫度、速度）、需要真實比例的圖、角色對話與表演、文字多的內容、節點加箭頭的關係圖；還有需要換視角才看得懂的內容——要看底面、背面或左側的構造，需要平視、仰視或正俯視的圖，需要旋轉或遠近感才理解的形狀。鏡頭視角固定，只能平移與縮放，看不到底面與背面，也沒有透視；這類題材能改成剖面呈現（切面朝向鏡頭）時仍然可用。
使用者要的是這些內容時，建議改用教室板面手繪、剪紙景箱或皮影戲。

固定不換的是等距 2.5D、像素材質、方塊蓋起的跳格、光影與方塊雲；方塊的材質、模型與排列由場景決定。
方塊是通用的立方體，不使用任何遊戲的品牌名稱、標誌、材質包或角色造型。

## Inputs to collect

- 主題與分鏡：每個分鏡只講一件事，寫下要出現的模型、動作與字幕。使用者沒給分鏡就依主題擬一份，先讓使用者看過再渲染。
- 規格：片長與 fps。沒指定時用 1920×1080、24fps（方塊的出現以 12 fps 跳格，角色與鏡頭維持 24 fps）。
- 旁白與配樂：引擎只出靜音畫面。要旁白先問使用者的 voice id，不要沿用舊專案的；拿不到就交付靜音版並在回覆中標明。

## Setup

1. 建立專案資料夾，把技能裡的腳本複製進去：

   `bash
   SKILL=<技能目錄>
   P=<專案資料夾>
   mkdir -p "$P/src" "$P/tools" "$P/data" "$P/out/phone"
   cp "$SKILL/scripts/engine.js" "$SKILL/scripts/kit.js" "$P/src/"
   cp "$SKILL/scripts/render.js" "$SKILL/scripts/bake-hanzi.js" "$SKILL/scripts/selftest.js" "$P/tools/"
   cp "$SKILL/scripts/ARPHICPL.TXT" "$P/data/ARPHICPL.TXT"
   cp "$SKILL/references/scene-example.js" "$P/src/scene.js"
   `

   原因：專案要能獨立重渲；筆順資料的授權條款必須與資料放在同一個資料夾。
   若使用者要改的是既有的方塊世界專案，直接改那個專案的檔案，不要用技能內的腳本覆蓋它。

2. 安裝相依並自我檢查：

   `bash
   cd "$P" && npm init -y >/dev/null && npm i @napi-rs/canvas@1.2.1
   node tools/selftest.js
   `

   原因：selftest 會驗證二十件事——確定性、投影、面數、透明、蓋起、落下、拆除、畫的順序、角色與遮擋、穿透、光影、鏡頭、字幕、角色、接縫、超取樣、錯誤處理、置換、相交、實心水；沒過就不要渲染。
   `node`、`npm`、`ffmpeg` 不在 PATH 時，先找到實際路徑（常見在 `/opt/homebrew/bin`）再 `export PATH=...`，不要假設。

## Procedure

1. 寫場景：`src/scene.js` 匯出多個 `build*()` 函式，每個回傳 `S.finish()`。API 見 `references/scene-api.md`，可直接改寫 `references/scene-example.js`（一座村莊的完整分鏡）。
   - 座標的單位是方塊：x 往右下、y 往左下、z 往上。模型以最小角 (x, y, z) 與尺寸 w、d、h 表示，放在整數格上。
   - 整數格上的模型不能在同一時間佔同一格，`S.finish()` 會直接報錯；同一格要換成別的方塊時，用舊的 `remove` 加新的 `build`，時間不重疊。角色與動物用小方塊做成，可以自由走動。
   - 文字：字幕的中文字要先烘焙；數字、符號、拉丁字母 A–Z 與「、，。！」是內建的。
   - 引擎與零件庫是技能的一部分，改動後自我檢查與回歸比對都不再保證既有影片的畫面。要改的是既有影片時，直接改那個專案裡的檔案。

2. 烘焙用到的中文字：`node tools/bake-hanzi.js <所有中文字>`。
   原因：筆順資料只下載這支影片用到的字；沒烘焙的字會在建立場景時直接報錯。
   烘焙會覆蓋整個 `data/hanzi.json`：專案裡已有其他場景時，要把那些場景用到的字一起帶進去，否則舊場景會壞掉。

3. 檢查時間軸：`node tools/render.js --scene <匯出名稱>` 會印出片長與模型、方塊、字幕、鏡頭關鍵幀的數量。

4. 渲染代表靜幀並實際看圖：`node tools/render.js --scene <名稱> --still <秒數,...> --out previews`。每個分鏡至少一張、每次換場前後各一張。
   原因：全片渲染只要幾分鐘，先看靜幀能便宜地抓出重疊、位置寫錯、角色被擋住、字超出畫面。

5. 連續動態檢查：把受影響的 2–4 秒渲染成連續格（`--range <起>,<訖> --fps 24 --out frames/<名稱> --jpeg`，再用 ffmpeg 的 `select` 與 `tile` 拼成膠捲圖），在目標 fps 下逐格看。
   原因：穿模、遮擋順序錯誤、鏡頭移動時的閃爍這類問題在靜幀裡看不出來，只有連續看才發現。

6. 渲染全片影格到新的目錄：`node tools/render.js --scene <名稱> --range 0,<片長秒數> --fps 24 --out frames/<新目錄名> --jpeg`。
   原因：輸出目錄裡已有影格時 `render.js` 會拒絕渲染（`--resume` 只用來接續中斷的渲染）；改過場景或引擎後重用舊目錄，會把舊影格混進成片。

7. 編碼：

   `bash
   ffmpeg -y -nostdin -framerate 24 -start_number 0 -i frames/<目錄>/f%06d.jpg \
     -vf "scale=in_range=full:out_range=tv,format=yuv420p" -c:v libx264 -preset medium -crf 17 \
     -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
     -x264-params colorprim=bt709:transfer=bt709:colormatrix=bt709 -movflags +faststart out/<名稱>.mp4
   `

   原因：色彩三項要同時寫在命令列與 x264 參數，只寫其中一邊時播放器讀不到正確的 bt709。
   輸入用 `f%06d.jpg` 樣式，不要用萬用字元（外接磁碟會留下 `._*` 側車檔）。
   編碼前先確認影格數等於片長乘以 fps；背景渲染被中斷時，目錄裡的影格會比預期少。

8. 驗證：`ffprobe` 確認尺寸、fps、幀數、片長與色彩三項；`ffmpeg -v error -i out/<名稱>.mp4 -f null -` 確認整片解碼沒有錯誤；PSNR 對來源影格確認編碼沒有走樣：

   `bash
   ffmpeg -hide_banner -nostdin -i out/<名稱>.mp4 -framerate 24 -start_number 0 -i frames/<目錄>/f%06d.jpg \
     -lavfi "[0:v]format=gbrp[a];[1:v]format=gbrp[b];[a][b]psnr" -f null -
   `

   再抽全片膠捲圖與換場連續格實際看一次。

9. 手機版：

   `bash
   ffmpeg -y -nostdin -i out/<名稱>.mp4 -vf "scale=1280:720:flags=lanczos,format=yuv420p" \
     -c:v libx264 -preset slow -crf 30 -color_range tv -colorspace bt709 \
     -color_primaries bt709 -color_trc bt709 \
     -x264-params colorprim=bt709:transfer=bt709:colormatrix=bt709 -movflags +faststart out/phone/<名稱>.mp4
   `

   原因：手機版不要再加 `scale=in_range=full:out_range=tv`，加了就會把黑階抬成灰。

## 製作規則

這幾條是實際做出影片時踩過的，改場景前先看一遍。

- **質感放在媒材層，承載資訊的元素保持乾淨。** 方塊的像素材質可以有顆粒；字、字幕、關鍵方塊的顏色要乾淨。
- **高的東西放後排或側邊，前方留一塊空地。** 高處的方塊會擋住它後上方一條斜帶的地面；人物與動物放在空地上才不會被屋頂或樹冠遮住。
- **鏡頭停住時，縮放取 0.25 的倍數（1、1.25、1.5…）。** 這樣材質的像素會落在整數上，畫面最銳利；鏡頭移動時像素會略微不齊，移動完就會恢復。
- **鏡頭不要跳格。** 方塊的出現以 12 fps 跳格是定格的味道；鏡頭也跳格會變成抖動。
- **方塊是剛體。** 不拉伸、不變形；重量感來自出現時落下的兩格。
- **移動的長條不要在畫面邊緣突然出現。** 新的一段先放在舊的一段下面（位置重疊、看不出來），再讓舊的移開；末端停到下一段抵達才消失。輸送帶、板塊、流水都是這樣做的。
- **角色用小方塊（scale 0.125）做成，站在整數格的地表上。** 腳下有方塊時才會畫陰影。
- **效果也用方塊做。** 水、玻璃用透明方塊，不用漸層或粒子。
- **畫面上幾塊就是幾塊。** 講數量時，方塊數要與字幕上的數字一致。
- **模型是簡化的。** 人物與動物是方塊造型，不代表真實比例；講科學或社會內容時要在畫面上或回覆中說明。

## 已知限制

- 沒有旋轉與傾倒：方塊只會平移、出現與消失。
- 鏡頭視角固定，只有平移與縮放，看不到底面與背面，也沒有透視與景深。
- 角色是剛體：只會走動與上下跳，不會擺手、轉頭或變換姿勢。
- 陰影是逐面判斷的，形狀是方塊狀的；角色不會被陰影蓋到。
- 三個東西互相擋住時沒有正確的畫法順序，引擎會選一個；這種情況很少見，靜幀看得出來。

## 交付

- `out/<名稱>.mp4`（1080p）與 `out/phone/<名稱>.mp4`（720p）。
- 沒有旁白與配樂時要在回覆中標明。
- 審核完成後列出可刪除的暫存（影格、預覽圖、node_modules），只列不刪，由使用者決定。
