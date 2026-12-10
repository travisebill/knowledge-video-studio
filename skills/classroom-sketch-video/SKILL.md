---
name: classroom-sketch-video
description: |
  Load this skill when the user asks for a classroom hand-drawn explainer video made with code.
  用程式碼製作「教室板面手繪」風格的說明影片：白板＋白板筆、方格本＋鉛筆、黑板＋粉筆三種板面，筆畫逐筆寫出、線條微抖、筆尖跟隨，分鏡間依媒材換場（白板用抹布、方格本用撕頁、黑板用板擦），交付 MP4、手機版與可編輯的場景原始碼。當使用者說「教室手繪風格」「白板動畫」「黑板粉筆動畫」「方格本／筆記本手寫動畫」「板書風格說明影片」，或要修改既有的 classroom-sketch 專案（src/scene.js、src/engine.js）時載入。不要用於：剪紙／紙雕立體景箱風格（用 paper-cut-explainer-video）、以圖表與實驗數據為主的知識短片（用 vibe-knowledge-film）、在 MiniMax Video 編輯器內做程式碼動畫（用 minimax-video:code-video）、用生成式模型或實拍素材製作、或只是詢問風格建議而沒有要製作。
---

# Classroom Sketch Video

## Inputs to collect

- 主題與分鏡：每個分鏡只講一個訊息，寫下要畫的圖形與文字。使用者沒給分鏡就依主題擬一份，先讓使用者看過再渲染。
- 板面：whiteboard（白板＋白板筆，換場用抹布）、grid（方格本＋鉛筆，換場用撕頁）、chalk（黑板＋粉筆，換場用板擦）。使用者沒指定就問，或依內容建議後確認。
- 規格：片長與 fps。沒指定時用 1920×1080、30fps。
- 旁白與配樂：引擎只出靜音畫面。要旁白先問使用者的 voice id，不要沿用舊專案的；拿不到就交付靜音版並在回覆中標明。

## Setup

1. 建立專案資料夾，把技能裡的腳本複製進去：

   ```bash
   SKILL=<技能目錄>
   P=<專案資料夾>
   mkdir -p "$P/src" "$P/tools" "$P/data" "$P/out/phone"
   cp "$SKILL/scripts/engine.js" "$P/src/engine.js"
   cp "$SKILL/scripts/render.js" "$SKILL/scripts/bake-hanzi.js" "$SKILL/scripts/selftest.js" "$P/tools/"
   cp "$SKILL/scripts/ARPHICPL.TXT" "$P/data/ARPHICPL.TXT"
   cp "$SKILL/references/scene-example.js" "$P/src/scene.js"
   ```

   原因：專案要能獨立重渲；筆順資料的授權條款必須與資料放在同一個資料夾。
   若使用者要改的是既有的 classroom-sketch 專案，直接改那個專案的檔案，不要用技能內的腳本覆蓋它。

2. 安裝相依並自我檢查：

   ```bash
   cd "$P" && npm init -y >/dev/null && npm i @napi-rs/canvas@1.2.1
   node tools/selftest.js
   ```

   原因：selftest 會驗證確定性、轉場分組與螢光筆處理；沒過就不要渲染。加 `--stills <目錄>` 會把三種板面的轉場中段畫面存成 PNG。
   `node`、`npm`、`ffmpeg` 不在 PATH 時，先找到實際路徑（常見在 `/opt/homebrew/bin`）再 `export PATH=...`，不要假設。

## Procedure

1. 寫場景：`src/scene.js` 匯出多個 `build*()` 函式，每個回傳 `S.finish()`。API 見 `references/scene-api.md`，可直接改寫 `references/scene-example.js` 的兩個範例。
   - 時間軸用 `S.wait(dt)` 相對等待；`S.at(t)` 只用在全片開頭。用絕對時間會讓兩段筆畫同時進行，`render.js` 會直接失敗。
   - 每個分鏡畫完後呼叫 `S.erase(S.cursor, S.cursor + <秒數>)` 換場；分鏡數等於 erase 次數加一。換場的視覺由板面決定，同一份場景三種板面都能跑。秒數由你決定：範例用 2.0 秒，短片可縮到 0.5–1 秒，但要看轉場拼圖確認擦得乾淨。
   - 內容放在 x 130–1790、y 100–950 之內。這是板擦路徑的中心線範圍；加上擦拭寬度後實際擦得到約 x 10–1910、y 86–964（四道時每道寬約 240 px）。超出實際範圍的筆畫擦不到，會殘留到下一個分鏡。
   - 自己用 `S.add()` 畫多邊形時要加 `smooth: false`，否則五個點會被平滑成膠囊狀（`S.rect()` 已經處理好）。
   - 先估片長再寫：每一筆的時間是「長度 ÷ `speed`（最少 `minDur`）＋ `gap`」。圖形預設 speed 950、gap 0.05；中文字每一筆最少 0.05 秒加 0.025 秒間隔，所以 17 個中文字（約 180 筆）光寫字就超過 13 秒。使用者指定長度時，用筆畫選項調整（提高 `speed`、縮短 `gap` 與 `minDur`、減少筆畫），不要改 `src/engine.js` 裡的常數。引擎是技能的一部分，改動後自我檢查與回歸比對都不再保證既有影片的畫面。

2. 烘焙用到的中文字：`node tools/bake-hanzi.js <所有中文字>`。數字與符號用 `S.glyphs()`（內建 0-9 與 + - = / ? . :），不需要烘焙。
   原因：筆順資料只下載這支影片用到的字；沒烘焙的字會在建立場景時直接報錯。

3. 檢查時間軸：`node tools/render.js --scene <匯出名稱>` 會印出片長與時間分布（寫字、畫圖、螢光筆、筆與筆之間、換場各佔幾秒）；時間軸重疊會直接 exit 1。片長超出使用者要求的長度時，看這份分布找出時間花在哪裡，再用筆畫選項調整。

4. 渲染代表靜幀並實際看圖：`node tools/render.js --scene <名稱> --still <秒數,...> --board <板面> --out previews`。每個分鏡至少一張、每次轉場至少前後各一張。
   原因：全片渲染要幾分鐘，先看靜幀能便宜地抓出重疊、位置寫錯、字超出畫面。

5. 渲染全片影格到新的目錄：`node tools/render.js --scene <名稱> --range 0,<片長秒數> --fps 30 --board <板面> --out frames/<新目錄名> --jpeg`。片長：使用者沒指定時取步驟 3 的 DUR 加約一秒；使用者指定片長時用 0 到指定秒數，並讓 DUR 落在片長前約 0.5–1 秒，留時間讓觀眾讀完最後一筆。
   原因：輸出目錄裡已有影格時 `render.js` 會拒絕渲染（`--resume` 只用來接續中斷的渲染）；改過場景或引擎後重用舊目錄，會把舊影格混進成片。

6. 編碼：

   ```bash
   ffmpeg -y -nostdin -framerate 30 -start_number 0 -i frames/<目錄>/<板面>/f%06d.jpg \
     -vf "scale=in_range=full:out_range=tv,format=yuv420p" -c:v libx264 -preset medium -crf 17 \
     -color_range tv -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
     -x264-params colorprim=bt709:transfer=bt709:colormatrix=bt709 -movflags +faststart out/<名稱>.mp4
   ```

   原因：JPEG 來源是全範圍，不轉換會得到 `yuvj420p` 與 `bt470bg` 標記，部分播放器會偏色。`-color_primaries` 與 `-color_trc` 在部分 ffmpeg 版本不會寫進 H.264 的 VUI，ffprobe 會讀到 unknown，所以加 `-x264-params` 把三個標籤寫完整。`-y` 與 `-nostdin` 必加，否則覆蓋時會中止，或在非互動 shell 等 stdin 而逾時。

7. 驗證成片：
   - `ffprobe` 檢查解析度、fps、幀數、時長、`pix_fmt`、`color_range`、`color_space`、`color_primaries`、`color_transfer`。後兩項必須是 bt709；讀到 unknown 代表色彩標籤沒寫進成片。
   - 整片解碼：`err=$(ffmpeg -v error -i out/<名稱>.mp4 -f null - 2>&1); echo "exit=$? stderr_bytes=${#err}"`。
   - 每次轉場從成片抽連續格拼圖並實際看過：`ffmpeg -y -nostdin -ss <轉場起點前 0.4 秒> -t 2.6 -i out/<名稱>.mp4 -vf "select=not(mod(n\,3)),scale=480:-1,tile=5x6" -frames:v 1 -update 1 -q:v 3 out/<名稱>-sheet.jpg`。
   - 全片每 2 秒抽一格拼圖，確認分鏡順序與內容。
   原因：數值檢查過不代表畫面對；轉場是連續動作，只看靜幀抓不到跳動或殘留。

8. 改過引擎時的檢查：先跑 `node tools/selftest.js`。若改動不影響畫面（例如只改錯誤訊息），再重渲一個既有場景的同一幀，與先前成片的來源影格做 byte 比對（`cmp`）；引擎是確定性的，同一個 t 一定產生同一張圖。若改動會改變畫面（例如相機、筆的動線），byte 比對必然不同，這時要實際看受影響的轉場拼圖。

9. 手機版：

   ```bash
   ffmpeg -y -nostdin -i out/<名稱>.mp4 -vf "scale=1280:720:flags=lanczos,format=yuv420p" \
     -c:v libx264 -preset slow -crf 30 -color_range tv -colorspace bt709 \
     -color_primaries bt709 -color_trc bt709 \
     -x264-params colorprim=bt709:transfer=bt709:colormatrix=bt709 -movflags +faststart out/phone/<名稱>.mp4
   ```

   原因：成片是電視範圍，這一步不能再做範圍轉換；加 `scale=in_range=full:out_range=tv` 會讓黑階變灰、白階變暗。用 `signalstats` 的 `YAVG` 與來源比對，差異應在 1 階以內。

10. 交付：成片、手機版、場景原始碼、已驗證與未驗證項目、暫存檔清單（只列不刪，由使用者決定）。

## Output contract

- `out/<名稱>.mp4`：1920×1080、30fps、H.264、靜音。
- `out/phone/<名稱>.mp4`：1280×720，手機可直接播放。
- `src/scene.js` 與 `src/engine.js`：可編輯的場景原始碼。
- 回覆中列出：板面與換場方式、已驗證項目、未驗證項目（例如沒有即時播放，只有逐格序列）、旁白狀態。

## Failure handling

- `字元未烘焙`：把缺的字加進 `bake-hanzi.js` 的參數重跑；不要改用別的字。
- `時間軸重疊`：把絕對時間改成 `S.wait()` 相對等待。
- `目錄已有 N 幀`：換新的輸出目錄；只有在中斷後接續時才加 `--resume`。
- 筆畫在換場後殘留：內容超出板擦掃過的範圍（見步驟 1）。
- npm 出現 EPERM：家目錄的快取不可寫，加 `--cache ./.npm-cache`。
- `node` 或 `ffmpeg` 找不到：先找實際路徑，不要假設在 PATH。
- 渲染很慢：先看靜幀確認無誤再渲染全片；中途中斷用 `--resume` 接續，不要改動已渲染的影格。

## Known limitations

- 筆在換場前會滑出畫面、換場後從畫面外滑回來。退場與進場的時間由場景決定：換場前最後一筆到換場開始、換場結束到下一筆開始，兩段各只有幾分之一秒（範例各 0.4 秒）。想讓筆的動作從容一點，就在 `S.erase()` 前後多留一點 `S.wait()`。
- 手的圖形不準確，預設只畫筆；`--pen hand` 不要使用。
- 黑板的螢光筆是暗橄欖色塊（半透明疊在深色板面上），不是亮黃色。
- 線條抖動是刻意效果（每秒換 8 次種子），不是渲染錯誤。

## Windows (win32) platform notes

- 複製與建立目錄：`Copy-Item` 取代 `cp`，`New-Item -ItemType Directory -Force` 取代 `mkdir -p`。
- PATH：`$env:PATH = "C:\path\to\node;$env:PATH"`。
- ffmpeg 指令相同；解碼檢查改成 `$err = ffmpeg -v error -i out.mp4 -f null - 2>&1; $LASTEXITCODE`。
- 篩選語法裡的逗號在 PowerShell 也要寫成 `\,`。

## Examples

Input：「用教室手繪風格做一支 15 秒的白板說明影片，主題是光合作用。」
Output：三個分鏡（陽光與二氧化碳進入葉子、葉綠體、葡萄糖與氧氣），換場用抹布；交付 `out/photosynthesis.mp4`、720p 手機版與 `src/scene.js`，並列出已驗證與未驗證項目。

Input：「把黑板那段的水波畫高一點。」
Output：只改 `src/scene.js` 裡那一筆的座標，先渲該段靜幀給使用者比對，確認後才整片重渲。
