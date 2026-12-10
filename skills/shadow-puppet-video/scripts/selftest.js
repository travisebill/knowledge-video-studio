'use strict';
// 引擎自我檢查：node tools/selftest.js
// 檢查六件事：
//   1. 同一幀重渲兩次 byte 相同（確定性）
//   2. 皮革偶讓布幕變暗（相乘疊色），重疊的部位疊得更深
//   3. 離幕越遠越糊：depth 1 的邊緣過渡寬度遠大於 depth 0
//   4. 熄燈：換場中點的畫面幾乎全暗
//   5. 字牌逐筆刻字：刻過的地方比牌面亮，而且是刻到才亮
//   6. 換場只換掉自己的分鏡：暗場之後舊的偶不留痕跡
const { createScene, renderFrame, loadHanzi } = require('../src/engine');

function px(sc, t) { return renderFrame(sc, t).getContext('2d').getImageData(0, 0, sc.W, sc.H).data; }
function lum(d, x, y) { const i = (y * 1920 + x) * 4; return 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; }
function mean(d) { let s = 0, n = 0; for (let i = 0; i < d.length; i += 4 * 97) { s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; n++; } return s / n; }
const STILL = { enter: { from: 'none' }, exit: { to: 'none' } };
const SQUARE = [[-200, -150], [200, -150], [200, 150], [-200, 150]];
function onePuppet(extra, parts) {
  const s = createScene({ W: 1920, H: 1080 });
  s.at(0).puppet(Object.assign({ x: 960, y: 540, t0: 0, t1: 10, parts: parts || [{ pts: SQUARE, color: '#b3261e' }] }, STILL, extra || {}));
  return s.finish();
}
let bad = 0;
const check = (ok, msg) => { console.log((ok ? '[OK]   ' : '[FAIL] ') + msg); if (!ok) bad++; };

// 1. 確定性
const sc = onePuppet();
check(Buffer.compare(renderFrame(sc, 1).toBuffer('image/png'), renderFrame(sc, 1).toBuffer('image/png')) === 0, '同一幀重渲 byte 相同');

// 2. 相乘疊色
const bare = px(createScene({ W: 1920, H: 1080 }).finish(), 1);
const one = px(sc, 1);
check(lum(one, 960, 540) < lum(bare, 960, 540) * 0.75, '皮革偶讓布幕變暗（相乘疊色）');
const two = px(onePuppet({}, [{ pts: SQUARE, color: '#b3261e' }, { pts: [[-100, -100], [300, -100], [300, 100], [-100, 100]], color: '#b3261e' }]), 1);
check(lum(two, 940, 540) < lum(one, 960, 540) * 0.85, '重疊的部位疊得更深');

// 3. 離幕越遠越糊
function edgeWidth(depth) {
  const d = px(onePuppet({ depth: depth }), 1);
  const hi = lum(d, 1300, 540), lo = lum(d, 900, 540);
  let x10 = null, x90 = null;
  for (let x = 960; x <= 1300; x++) { const v = (lum(d, x, 540) - lo) / (hi - lo); if (x10 === null && v >= 0.1) x10 = x; if (x90 === null && v >= 0.9) x90 = x; }
  return x90 - x10;
}
const w0 = edgeWidth(0), w1 = edgeWidth(1);
check(w1 > w0 * 3 && w0 <= 6, '離幕越遠越糊（邊緣過渡 ' + w0 + ' px → ' + w1 + ' px）');

// 4. 熄燈
const bo = createScene({ W: 1920, H: 1080 });
bo.at(0).puppet(Object.assign({ x: 960, y: 540, t0: 0, t1: 5.5, parts: [{ pts: SQUARE, color: '#b3261e' }] }, STILL));
bo.at(5.5).puppet(Object.assign({ x: 500, y: 400, t0: 5.5, t1: 20, parts: [{ pts: SQUARE, color: '#1f6f4a' }] }, STILL));
bo.blackout(5, 6);
const boSc = bo.finish();
const mLit = mean(px(boSc, 2)), mDark = mean(px(boSc, 5.5));
check(mDark < mLit * 0.12, '熄燈中點幾乎全暗（平均亮度 ' + mLit.toFixed(1) + ' → ' + mDark.toFixed(1) + '）');

// 6. 換場只換掉自己的分鏡
const bo2 = createScene({ W: 1920, H: 1080 });
bo2.at(0).puppet(Object.assign({ x: 960, y: 540, t0: 0, t1: 5.5, parts: [{ pts: SQUARE, color: '#b3261e' }] }, STILL));
bo2.blackout(5, 6);
const bo2Sc = bo2.finish();
bo2Sc.camera = boSc.camera;   // 兩個場景片長不同，相機推近要一致才能逐像素比對
let diff = 0;
const fa = px(boSc, 7), fb = px(bo2Sc, 7);
for (let i = 0; i < fa.length; i += 4) if (Math.abs(fa[i] - fb[i]) + Math.abs(fa[i + 1] - fb[i + 1]) + Math.abs(fa[i + 2] - fb[i + 2]) > 0) diff++;
check(diff > 0, '換場後新的偶在畫面上');
let diffOld = 0;
const fc = px(boSc, 4), fd = px(bo2Sc, 4);
for (let i = 0; i < fc.length; i += 4) if (Math.abs(fc[i] - fd[i]) + Math.abs(fc[i + 1] - fd[i + 1]) + Math.abs(fc[i + 2] - fd[i + 2]) > 0) diffOld++;
check(diffOld === 0, '換場前兩個場景的畫面相同（舊的偶沒有被新分鏡影響）');

// 5. 字牌逐筆刻字（合成字形，不依賴 data/hanzi.json）
loadHanzi().chars['測'] = {
  strokes: ['M 100 100 L 900 100 L 900 900 L 100 900 Z', 'M 512 100 L 512 900'],
  medians: [[[200, 850], [820, 850], [820, 150], [180, 150]], [[512, 150], [512, 850]]]
};
const pl = createScene({ W: 1920, H: 1080 });
pl.at(0).plaque('測', 960, 540, 200, Object.assign({ t0: 0, t1: 10 }, STILL));
const plSc = pl.finish();
const q = plSc.plaques[0];
const body = lum(px(plSc, q.carveEnd + 0.5), 960, 650);
const carved = lum(px(plSc, q.carveEnd + 0.5), 960, 455);
check(carved > body * 1.8, '刻過的地方比牌面亮');
const s0 = q.strokes[0];
const early = lum(px(plSc, s0.t0 + (s0.t1 - s0.t0) * 0.05), 960, 455);
const late = lum(px(plSc, s0.t1 + 0.02), 960, 455);
check(early < body * 1.3 && late > body * 1.8, '字是刻到才亮（同一個位置：刻之前 ' + early.toFixed(0) + '，刻之後 ' + late.toFixed(0) + '）');

console.log(bad ? '\n' + bad + ' 項未通過' : '\n全部通過');
process.exit(bad ? 1 : 0);
