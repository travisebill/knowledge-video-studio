'use strict';
// 引擎自我檢查：node tools/selftest.js [--stills <目錄>]
// 加 --stills 會把三種板面的轉場中段畫面存成 PNG，方便實際看圖。
// 檢查六件事：
//   1. 同一幀重渲兩次 byte 相同（確定性）
//   2. 三種板面的畫面互不相同
//   3. 轉場只移除自己那一組的筆畫，後面的分鏡不受影響
//   4. 螢光筆在轉場中段仍在畫面上（沒有被整批拿掉），而且已擦過的區域連螢光筆也沒了
//   5. 墨跡與板面同一個相機倍率（片尾不會互相漂移）
//   6. 筆在換場前滑出畫面、換場中不在場、換場後從畫面外滑到下一筆起點，移動連續不跳動
const fs = require('fs');
const path = require('path');
const { createScene, renderFrame, loadHanzi, penState } = require(fs.existsSync(path.join(__dirname, 'engine.js')) ? './engine' : '../src/engine');

// drop(st, g1, g2) 回傳 true 的筆畫不會被畫出來，用來做「拿掉某一組」的對照
function build(drop) {
  const S = createScene({ W: 1920, H: 1080 });
  const g1 = [], g2 = [];
  g1.push(S.at(0.2).line(200, 200, 1700, 200));
  g1.push(S.line(200, 420, 1700, 420));
  S.wait(0.1);
  g1.push(S.line(200, 188, 1700, 188, { mode: 'hi' }));
  g1.push(S.line(200, 408, 1700, 408, { mode: 'hi' }));
  S.wait(0.3).erase(S.cursor, S.cursor + 2.0);
  S.wait(0.3);
  g2.push(S.line(300, 700, 1500, 700));
  if (drop) S.strokes = S.strokes.filter(st => !drop(st, g1, g2));
  return S.finish();
}
// 對照場景的相機沿用完整場景的，否則整張圖會有次像素位移
function variant(full, drop) { const c = build(drop); c.camera = full.camera; return c; }
function px(sc, t, b) { return renderFrame(sc, t, b, { pen: 'none' }).getContext('2d').getImageData(0, 0, sc.W, sc.H).data; }
function diff(a, b, x0, y0, x1, y1) {
  let n = 0, mx = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = (y * 1920 + x) * 4;
    const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
    if (d > mx) mx = d;
    if (d > 8) n++;
  }
  return { n: n, mx: mx };
}

const full = build();
if (full.overlaps.length) { console.error('[FAIL] 時間軸重疊', JSON.stringify(full.overlaps)); process.exit(1); }
const tr = full.groups[0].transition;
const noG1 = variant(full, (st, g1) => g1.includes(st));
const noG1Ink = variant(full, (st, g1) => g1.includes(st) && st.mode !== 'hi');
const noG1Hi = variant(full, (st, g1) => g1.includes(st) && st.mode === 'hi');
const noG2 = variant(full, (st, g1, g2) => g2.includes(st));
const tBefore = tr.t0 - 0.05, tMid = tr.t0 + 0.35 * (tr.t1 - tr.t0), tAfter = tr.t1 + 0.2, tEnd = full.DUR;
const ALL = [0, 0, 1920, 1080];
const STILLS = process.argv[2] === '--stills' ? (process.argv[3] || '.') : null;
let bad = 0;
const check = (ok, msg) => { console.log((ok ? '[OK]   ' : '[FAIL] ') + msg); if (!ok) bad++; };

for (const b of ['whiteboard', 'grid', 'chalk']) {
  const cv = renderFrame(full, tMid, b, { pen: 'none' });
  if (STILLS) { fs.mkdirSync(STILLS, { recursive: true }); fs.writeFileSync(path.join(STILLS, 'selftest-' + b + '-mid.png'), cv.toBuffer('image/png')); }
  const A = cv.toBuffer('image/png');
  const B = renderFrame(full, tMid, b, { pen: 'none' }).toBuffer('image/png');
  check(Buffer.compare(A, B) === 0, b + '：同一幀重渲 byte 相同');
  const fBefore = px(full, tBefore, b), fMid = px(full, tMid, b), fAfter = px(full, tAfter, b), fEnd = px(full, tEnd, b);
  check(diff(fBefore, px(noG1, tBefore, b), ...ALL).n > 0, b + '：轉場前第一組筆畫在畫面上');
  check(diff(fMid, px(noG1Hi, tMid, b), ...ALL).n > 0, b + '：轉場中段螢光筆仍在畫面上');
  check(diff(fAfter, px(noG1, tAfter, b), ...ALL).n === 0, b + '：轉場後第一組完全消失');
  const d2 = px(noG2, tEnd, b);
  check(diff(fEnd, d2, 200, 680, 1600, 750).n > 0 && diff(fEnd, d2, 0, 0, 1920, 680).n === 0 && diff(fEnd, d2, 0, 750, 1920, 1080).n === 0,
    b + '：片尾畫面上只剩第二組筆畫');
  if (b !== 'grid') {
    check(diff(fMid, px(noG1Ink, tMid, b), 130, 100, 1790, 312).n === 0, b + '：已擦過的第一道連螢光筆也沒了');
    check(diff(fMid, px(noG1Ink, tMid, b), 130, 313, 900, 525).n > 0, b + '：還沒擦到的第二道墨跡還在');
  } else {
    check(diff(fMid, px(noG1Ink, tMid, b), ...ALL).n > 0, b + '：撕頁中段舊頁上的墨跡還在');
  }
}
// 中文字路徑：用一組合成字形（不依賴 data/hanzi.json），固定原廠節奏的黃金值。
// 改到引擎的中文字時間常數，或 minDur／gap／speed 選項失效時，這幾項會失敗。
loadHanzi().chars['測'] = {
  strokes: ['M 100 100 L 900 100 L 900 900 L 100 900 Z', 'M 512 100 L 512 900'],
  medians: [[[200, 850], [820, 850], [820, 150], [180, 150]], [[512, 150], [512, 850]]]
};
function hanziScene(o) { const S = createScene({ W: 1920, H: 1080 }); S.at(0).hanzi('測', 100, 100, 96, o); return S.finish(); }
const hz = hanziScene();
check(Math.abs(hz.DUR - 0.4659274193548387) < 1e-9, '中文字書寫節奏與原廠一致（DUR ' + hz.DUR.toFixed(6) + ' 秒）');
const hzFast = hanziScene({ minDur: 0.01, gap: 0, speed: 2000 });
check(hzFast.DUR < hz.DUR * 0.5, 'minDur／gap／speed 選項能縮短中文字書寫時間');
const hzSlow = hanziScene({ speed: 100 });
check(hzSlow.DUR > hz.DUR * 1.5, 'speed 選項能放慢中文字書寫時間');
const bare = createScene({ W: 1920, H: 1080 });
bare.at(0).line(0, 0, 1, 0, { dur: 0.1 });
const bareSc = bare.finish(); bareSc.camera = hz.camera;
check(diff(px(hz, hz.DUR, 'whiteboard'), px(bareSc, hz.DUR, 'whiteboard'), 60, 60, 220, 220).n > 0, '中文字筆畫畫得出來');

const fw = px(full, tBefore, 'whiteboard'), fg = px(full, tBefore, 'grid'), fc = px(full, tBefore, 'chalk');
check(diff(fw, fg, ...ALL).n > 1000 && diff(fw, fc, ...ALL).n > 1000 && diff(fg, fc, ...ALL).n > 1000, '三種板面的畫面互不相同');
// 相機：墨跡與板面同一個倍率。畫面左上角畫一個直角，片尾相機 1.05 時墨跡應落在約 (55, 76)
const camS = createScene({ W: 1920, H: 1080 });
camS.at(0.1).line(100, 100, 1800, 100, { dur: 0.1 });
camS.line(100, 100, 100, 980, { dur: 0.1 });
const camSc = camS.finish();
const cd = px(camSc, camSc.DUR, 'whiteboard');
let minx = 1e9, miny = 1e9;
for (let y = 40; y < 980; y++) for (let x = 40; x < 1900; x++) {
  const i = (y * 1920 + x) * 4;
  if (cd[i] < 120 && cd[i + 1] < 120 && cd[i + 2] < 130) { if (x < minx) minx = x; if (y < miny) miny = y; }
}
check(minx >= 50 && minx <= 59 && miny >= 71 && miny <= 80, '墨跡與板面同一個相機倍率（片尾墨跡左上角 x=' + minx + ' y=' + miny + '，應約 55 與 76）');

// 筆：換場前滑出畫面、換場中不在場、換場後從畫面外滑到下一筆起點；每幀位移有上限（沒有跳動）
const er = full.erases[0];
const before = full.penKeys.filter(k => k.t1 <= er.t0).pop();
const after = full.penKeys.find(k => k.t0 >= er.t1);
const isOff = p => !!p && (p.x >= full.W + 80 || p.y >= full.H + 80 || p.y <= -80);
const pAtEnd = penState(full, before.t1);
const pExit = penState(full, er.t0 - 1e-4), pMid = penState(full, (er.t0 + er.t1) / 2), pEnter = penState(full, er.t1 + 1e-4);
const pArrive = penState(full, after.t0 - 1e-4);
check(pAtEnd && Math.abs(pAtEnd.x - before.to[0]) < 1e-6 && Math.abs(pAtEnd.y - before.to[1]) < 1e-6, '筆畫結束的那一刻筆停在筆畫終點');
check(isOff(pExit) && pMid === null && isOff(pEnter), '筆在換場前滑出畫面、換場中不在場、換場後從畫面外進來');
check(pArrive && Math.abs(pArrive.x - after.from[0]) < 1 && Math.abs(pArrive.y - after.from[1]) < 1, '筆在下一筆開始前抵達起點');
let maxStep = 0, prevP = pAtEnd;
for (let f = Math.ceil(before.t1 * 30) + 1; f / 30 < er.t0; f++) { const p = penState(full, f / 30); if (p && prevP) maxStep = Math.max(maxStep, Math.hypot(p.x - prevP.x, p.y - prevP.y)); prevP = p; }
prevP = null;
for (let f = Math.ceil(er.t1 * 30) + 1; f / 30 < after.t0; f++) { const p = penState(full, f / 30); if (p && prevP) maxStep = Math.max(maxStep, Math.hypot(p.x - prevP.x, p.y - prevP.y)); prevP = p; }
check(maxStep > 0 && maxStep < 150, '筆的退場與進場是連續移動（每幀最大位移 ' + maxStep.toFixed(1) + ' px）');

console.log(bad ? '\n' + bad + ' 項未通過' : '\n全部通過');
process.exit(bad ? 1 : 0);
