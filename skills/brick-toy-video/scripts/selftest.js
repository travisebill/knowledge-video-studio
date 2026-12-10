'use strict';
// 引擎自我檢查：node tools/selftest.js
// 檢查二十件事：
//   1. 確定性：同一幀重渲 byte 相同；不同時間的畫面不同
//   2. 投影：x、y、z 三個方向的螢幕位移正確
//   3. 面數：實心 2×2×2 有 12 個面；空心 3×3×3 有 30 個（外面 27 個、內面 3 個）；單一方塊 3 個
//   4. 透明：玻璃與玻璃之間的面被擋住；玻璃與木板之間，木板的面留著、玻璃的面被擋住
//   5. 蓋起：layers 由下而上；wave 同一欄同時出現；時間到之前不存在、到之後全部出現
//   6. 落下：剛出現時在上方 0.4、再 0.15、然後落定；落下時下方的面不被擋住
//   7. 拆除：由上而下
//   8. 畫的順序：隨機、互不穿透的方塊與角色，畫面上重疊的沒有被畫反
//   9. 角色與遮擋：樹冠下的角色先畫、樹冠後畫；牆前的角色後畫
//  10. 穿透：兩個整數格模型佔同一格時，建立場景會直接報錯
//  11. 光影：頂面比左面亮、左面比右面亮；陰影落在背光的一側
//  12. 鏡頭：K.cam 看向的點落在畫面中心；自動取景的縮放是 0.25 的倍數且全部在畫面內
//  13. 字幕：中文、拉丁字母、標點有畫出來；沒烘焙的字會報錯
//  14. 角色：走路時上下跳、定位點不跳；鏡像後方塊數相同
//  15. 接縫：鏡頭在非整數位置時，相鄰面之間不會透出背景
//  16. 超取樣：2 倍與 1 倍的輸出尺寸相同，純色面中心顏色相同
//  17. 錯誤處理：未知的方塊會報錯
//  18. 置換：同一格先後由兩個模型佔用（時間不重疊）可以，時間重疊會報錯；由下而上拆除
//  19. 相交：移動中的模型與整數格的方塊相交時，頂面比較高的那一個蓋住另一個
//  20. 實心水：solidWater 開啟時，透明方塊後面的雲不會透出來
const E = require('../src/engine'), K = require('../src/kit');
const createScene = E.createScene, renderFrame = E.renderFrame, project = E.project, visibleFaces = E.visibleFaces, modelState = E.modelState, planDraw = E.planDraw;

function px(sc, t) { return renderFrame(sc, t).getContext('2d').getImageData(0, 0, sc.W, sc.H).data; }
function lumAt(d, x, y) { const i = (Math.round(y) * 1920 + Math.round(x)) * 4; return 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; }
function rgbAt(d, x, y) { const i = (Math.round(y) * 1920 + Math.round(x)) * 4; return [d[i], d[i + 1], d[i + 2]]; }
function hash(n) { let x = Math.imul(n | 0, 2654435761) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x >>> 0) / 4294967296; }
let bad = 0;
const check = (ok, msg) => { console.log((ok ? '[OK]   ' : '[FAIL] ') + msg); if (!ok) bad++; };
const W = 1920, H = 1080, CAM = { x: 0, y: 0, zoom: 1 }, EPS = 1e-6;
// 自我檢查不依賴 data/hanzi.json：一開始就換成一組合成的筆順資料（每個字是一個實心方塊）
const SQ = 'M120 120 L904 120 L904 904 L120 904 Z';
E.setHanzi({ box: 1024, baseline: 900, chars: { '方': { strokes: [SQ] }, '塊': { strokes: [SQ] }, '世': { strokes: [SQ] }, '界': { strokes: [SQ] } } });
const mk = (o) => { const S = createScene(Object.assign({ W: W, H: H, blocks: K.BLOCKS, clouds: false }, o || {})); S.cam([[0, 0, 0, 1]]); return S; };
const block = (type) => { const m = K.model(1, 1, 1); K.set(m, 0, 0, 0, type); return m; };
const facesOf = (mdl) => { const m = { vox: mdl.vox, w: mdl.w, d: mdl.d, h: mdl.h, flip: false }; E.prepareModel(m, K.BLOCKS); return visibleFaces({ blocks: K.BLOCKS }, m, 1); };

// 1. 確定性
const S1 = mk();
K.build(S1, K.terrain(8, 8), { x: 0, y: 0, z: -2, t0: 0, dur: 1, order: 'wave' });
K.build(S1, K.house({ w: 5, d: 4 }), { x: 1, y: 1, z: 1, t0: 1, dur: 2 });
K.spawn(S1, K.person(), { x: 3, y: 6, z: 1, t0: 0 });
S1.at(0.2); S1.caption('方塊世界', { t1: 5 });
const sc1 = S1.finish();
const b1 = renderFrame(sc1, 2).toBuffer('image/png'), b2 = renderFrame(sc1, 2).toBuffer('image/png'), b3 = renderFrame(sc1, 2.5).toBuffer('image/png');
check(Buffer.compare(b1, b2) === 0 && Buffer.compare(b1, b3) !== 0, '確定性：同一幀重渲 byte 相同，不同時間的畫面不同');

// 2. 投影
const o = project(0, 0, 0, CAM, W, H), px1 = project(1, 0, 0, CAM, W, H), py1 = project(0, 1, 0, CAM, W, H), pz1 = project(0, 0, 1, CAM, W, H);
check(px1[0] - o[0] === E.U && px1[1] - o[1] === E.U / 2 && py1[0] - o[0] === -E.U && py1[1] - o[1] === E.U / 2 && pz1[0] === o[0] && pz1[1] - o[1] === -E.U, '投影：x 往右下、y 往左下、z 往上');

// 3. 面數
const cube = K.model(2, 2, 2); K.box(cube, 0, 0, 0, 1, 1, 1, 'stone');
const shell = K.model(3, 3, 3); K.box(shell, 0, 0, 0, 2, 2, 2, 'stone'); K.del(shell, 1, 1, 1);
check(facesOf(cube).length === 12 && facesOf(shell).length === 30 && facesOf(block('stone')).length === 3, '面數：實心 2×2×2 有 12 個面、空心 3×3×3 有 30 個、單一方塊 3 個');

// 4. 透明
const pg = K.model(3, 1, 1); K.set(pg, 0, 0, 0, 'planks'); K.set(pg, 1, 0, 0, 'glass'); K.set(pg, 2, 0, 0, 'planks');
const gg = K.model(2, 1, 1); K.set(gg, 0, 0, 0, 'glass'); K.set(gg, 1, 0, 0, 'glass');
check(facesOf(pg).length === 8 && facesOf(gg).length === 5, '透明：木板｜玻璃｜木板有 8 個面（兩側木板的內面留著），玻璃｜玻璃有 5 個面');

// 5. 蓋起
const S5 = mk(), m5 = K.build(S5, K.house({ w: 5, d: 4, h: 3 }), { x: 0, y: 0, z: 0, t0: 1, dur: 2 });
S5.finish();
let ok5 = true;
for (let i = 0; i < m5.cells.length; i++) for (let j = 0; j < m5.cells.length; j++) if (m5.cells[i][2] < m5.cells[j][2] && m5.appear[i] > m5.appear[j]) ok5 = false;
const mid5 = visibleFaces(S5, m5, 2).length, full5 = visibleFaces(S5, m5, 3).length;
ok5 = ok5 && Math.min.apply(null, m5.appear) >= 1 && Math.max.apply(null, m5.appear) < 3 && visibleFaces(S5, m5, 0.99).length === 0 && mid5 > 0 && mid5 < full5;
const S5b = mk(), m5b = K.build(S5b, K.terrain(8, 6), { x: 0, y: 0, z: -2, t0: 0, dur: 2, order: 'wave' });
S5b.finish();
let ok5b = true;
for (let i = 0; i < m5b.cells.length; i++) for (let j = 0; j < m5b.cells.length; j++) {
  const a = m5b.cells[i], b = m5b.cells[j];
  if (a[0] === b[0] && a[1] === b[1] && m5b.appear[i] !== m5b.appear[j]) ok5b = false;      // 同一欄同時出現
  if (a[0] + a[1] < b[0] + b[1] && m5b.appear[i] > m5b.appear[j]) ok5b = false;              // 後角的先出現
}
check(ok5 && ok5b, '蓋起：layers 由下而上、wave 同一欄同時出現；時間到之前不存在、到之後全部出現');

// 6. 落下
const S6 = mk(), col6 = K.model(1, 1, 2); K.box(col6, 0, 0, 0, 0, 0, 1, 'stone');
const m6 = K.build(S6, col6, { x: 0, y: 0, z: 0, t0: 1, dur: 0.1 }); S6.finish();
const top6 = (fs) => Math.max.apply(null, fs.filter(f => f[3] === 0).map(f => f[2]));
const f6a = visibleFaces(S6, m6, 1), f6b = visibleFaces(S6, m6, 1 + 1 / E.STEP), f6c = visibleFaces(S6, m6, 1 + 2 / E.STEP);
const S6b = mk(), m6b = K.build(S6b, col6, { x: 0, y: 0, z: 0, t0: 1, dur: 1 }); S6b.finish();
let ok6 = true;
for (let k = 0; k <= 12; k++) {   // 上面的方塊剛出現時，下面那塊的頂面要留著
  const ts = 1 + k / E.STEP, up = m6b.appear[1] === ts;
  if (up && !visibleFaces(S6b, m6b, ts).some(f => f[3] === 0 && f[5] === 0)) ok6 = false;
}
check(f6a.length === 6 && f6b.length === 6 && f6c.length === 5 && top6(f6a) === 1.4 && Math.abs(top6(f6b) - 1.15) < 1e-9 && top6(f6c) === 1 && ok6, '落下：剛出現時在上方 0.4、再 0.15、然後落定；落下時下方的頂面不被擋住');

// 7. 拆除
const S7 = mk(), m7 = K.build(S7, K.house({ w: 5, d: 4, h: 3 }), { x: 0, y: 0, z: 0, t0: 0, dur: 0.1, remove: { from: 5, to: 6 } }); S7.finish();
let ok7 = true;
for (let i = 0; i < m7.cells.length; i++) for (let j = 0; j < m7.cells.length; j++) if (m7.cells[i][2] < m7.cells[j][2] && m7.vanish[i] < m7.vanish[j]) ok7 = false;
const mid7 = visibleFaces(S7, m7, 5.5).length, full7 = visibleFaces(S7, m7, 4.9).length;
ok7 = ok7 && mid7 > 0 && mid7 < full7 && visibleFaces(S7, m7, 6).length === 0;
check(ok7, '拆除：由上而下，全部拆完');

// 8. 畫的順序（隨機、互不穿透）。重疊的判斷獨立重寫一次，不呼叫引擎的版本：
//    投影六邊形的邊只有三個方向，分離軸就是 x - y、x - z、y - z。
function overlap(a, b) {
  const A = [[a[0] - a[4], a[3] - a[1]], [a[0] - a[5], a[3] - a[2]], [a[1] - a[5], a[4] - a[2]]];
  const B = [[b[0] - b[4], b[3] - b[1]], [b[0] - b[5], b[3] - b[2]], [b[1] - b[5], b[4] - b[2]]];
  for (let k = 0; k < 3; k++) if (A[k][1] <= B[k][0] + EPS || B[k][1] <= A[k][0] + EPS) return false;
  return true;
}
function behind(a, b) { return a[3] <= b[0] + EPS || a[4] <= b[1] + EPS || a[5] <= b[2] + EPS; }   // a 整個在 b 後面
function hit(a, b) { return a[0] < b[3] - EPS && b[0] < a[3] - EPS && a[1] < b[4] - EPS && b[1] < a[4] - EPS && a[2] < b[5] - EPS && b[2] < a[5] - EPS; }
let ok8 = true, nCells = 0, nBoxes = 0, nOver = 0, wrong = 0;
for (let round = 0; round < 24 && ok8; round++) {
  const X = mk(), cloud = K.model(8, 8, 4), occ = [], boxes = [];
  for (let z = 0; z < 4; z++) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if (hash(x * 7 + y * 131 + z * 977 + round * 4099) < 0.3) { K.set(cloud, x, y, z, 'stone'); occ.push([x, y, z, x + 1, y + 1, z + 1]); }
  K.build(X, cloud, { x: 0, y: 0, z: 0, t0: 0, dur: 0.1 });
  nCells += occ.length;
  const kinds = [K.person, K.sheep, K.chicken, function () { const m = K.model(3, 2, 4); K.box(m, 0, 0, 0, 2, 1, 3, 'planks'); return m; }];
  for (let i = 0; i < 400 && nBoxes < (round + 1) * 6; i++) {
    const kind = kinds[Math.floor(hash(i * 11 + round * 503) * kinds.length)], mdl = kind();
    const sc = kind === kinds[3] ? 0.5 : 0.125, bx = hash(i * 17 + round * 211) * 7.4, by = hash(i * 23 + round * 307) * 7.4, bz = hash(i * 29 + round * 401) * 3.4;
    const bb = [bx, by, bz, bx + mdl.w * sc, by + mdl.d * sc, bz + mdl.h * sc];
    if (occ.some(q => hit(q, bb))) continue;
    if (boxes.some(q => overlap(q, bb))) continue;   // 角色彼此不在畫面上重疊：這項只測角色與方塊
    boxes.push(bb);
    K.spawn(X, mdl, { x: bx, y: by, z: bz, scale: sc, t0: 0 });
    occ.push(bb); nBoxes++;
  }
  const sc8 = X.finish(), order = planDraw(sc8, sc8.models.map(m => modelState(m, 1)), 1);
  const list = [], seen = new Set();
  for (const it of order) {
    if (it.cell) { if (seen.has(it.cell.key)) continue; seen.add(it.cell.key); list.push([it.cell.x, it.cell.y, it.cell.z, it.cell.x + 1, it.cell.y + 1, it.cell.z + 1]); }
    else { const s = it.box, k = s.m.scale; list.push([s.x, s.y, s.z, s.x + s.m.w * k, s.y + s.m.d * k, s.z + s.m.h * k]); }
  }
  const shown = occ.filter(q => !(occ.some(o => o[0] === q[0] + 1 && o[1] === q[1] && o[2] === q[2]) && occ.some(o => o[0] === q[0] && o[1] === q[1] + 1 && o[2] === q[2]) && occ.some(o => o[0] === q[0] && o[1] === q[1] && o[2] === q[2] + 1))).length;
  if (list.length !== shown) { ok8 = false; break; }   // 每個露在外面的方塊與每個角色都剛好畫一次
  for (let a = 0; a < list.length && ok8; a++) for (let b = a + 1; b < list.length; b++) {
    if (overlap(list[a], list[b])) { nOver++; if (behind(list[b], list[a])) { wrong++; ok8 = false; break; } }
  }
}
check(ok8 && nCells >= 1000 && nBoxes >= 120 && nOver >= 2000, '畫的順序：隨機 24 組互不穿透的方塊（' + nCells + ' 格）與角色（' + nBoxes + ' 個），' + nOver + ' 對畫面上重疊的都沒有畫反');

// 9. 角色與遮擋
const S9 = mk(), canopy = K.model(5, 5, 1); K.box(canopy, 0, 0, 0, 4, 4, 0, 'leaves');
K.build(S9, canopy, { x: 2, y: 2, z: 3, t0: 0, dur: 0.1 });
const pUnder = K.spawn(S9, K.person(), { x: 4, y: 4, z: 1, t0: 0 });
const wall9 = K.model(6, 1, 3); K.box(wall9, 0, 0, 0, 5, 0, 2, 'planks');
K.build(S9, wall9, { x: 10, y: 2, z: 1, t0: 0, dur: 0.1 });
const pFront = K.spawn(S9, K.person(), { x: 11, y: 3.2, z: 1, t0: 0 });
K.build(S9, block('planks'), { x: 11, y: 4, z: 1, t0: 0, dur: 0.1 });   // 角色前方的方塊
const sheepFront = K.spawn(S9, K.sheep(), { x: 4.2, y: 4.9, z: 1, t0: 0 });      // 在 pUnder 前方，畫面上重疊
const pBehind = K.spawn(S9, K.person(), { x: 4.3, y: 3.1, z: 1, t0: 0 });       // 在 sheepFront 後方，畫面上重疊
const sc9 = S9.finish(), ord9 = planDraw(sc9, sc9.models.map(m => modelState(m, 1)), 1);
const idx = (f) => ord9.findIndex(f);
const iUnder = idx(it => it.box && it.box.m === pUnder), iFront = idx(it => it.box && it.box.m === pFront);
const iCanopy = idx(it => it.cell && it.cell.x === 5 && it.cell.y === 6 && it.cell.z === 3);
const iWallBack = idx(it => it.cell && it.cell.x === 11 && it.cell.y === 2 && it.cell.z === 1), iWallFront = idx(it => it.cell && it.cell.x === 11 && it.cell.y === 4 && it.cell.z === 1);
const iSheep = idx(it => it.box && it.box.m === sheepFront), iBehind = idx(it => it.box && it.box.m === pBehind);
check(iUnder >= 0 && iFront >= 0 && iCanopy > iUnder && iWallBack >= 0 && iWallBack < iFront && iWallFront > iFront && iSheep > iUnder && iBehind < iSheep,
  '角色與遮擋：樹冠下的角色先畫、樹冠後畫；牆後的方塊先畫、牆前的角色後畫；重疊的角色後面的先畫');

// 10. 穿透
let threw = false;
try { const X = mk(), b = K.model(2, 2, 1); K.box(b, 0, 0, 0, 1, 1, 0, 'stone'); K.build(X, b, { x: 0, y: 0, z: 0, t0: 0, dur: 0.1 }); K.build(X, b, { x: 1, y: 1, z: 0, t0: 0, dur: 0.1 }); X.finish(); } catch (e) { threw = /穿透/.test(e.message); }
check(threw, '穿透：兩個整數格模型佔同一格時，建立場景會直接報錯');

// 11. 光影
const S11 = mk(); K.build(S11, block('white'), { x: 0, y: 0, z: 0, t0: 0, dur: 0.1 });
const d11 = px(S11.finish(), 1);
const lumTop = lumAt(d11, ...project(0.5, 0.5, 1, CAM, W, H)), lumLeft = lumAt(d11, ...project(0.5, 1, 0.5, CAM, W, H)), lumRight = lumAt(d11, ...project(1, 0.5, 0.5, CAM, W, H));
check(lumTop > lumLeft * 1.05 && lumLeft > lumRight * 1.05, '光影：頂面比左面亮，左面比右面亮');
const S11b = mk(), pil = K.model(1, 1, 5); K.box(pil, 0, 0, 0, 0, 0, 4, 'stone');
K.build(S11b, K.terrain(14, 14), { x: -7, y: -7, z: -2, t0: 0, dur: 0.1 }); K.build(S11b, pil, { x: 0, y: 0, z: 1, t0: 0, dur: 0.1 });
const d11b = px(S11b.finish(), 1);
const lumSh = lumAt(d11b, ...project(1.5, -1.5, 1, CAM, W, H)), lumLit = lumAt(d11b, ...project(-3.5, -1.5, 1, CAM, W, H));
check(lumSh < lumLit * 0.9, '陰影：落在背光的一側（陰影處 ' + lumSh.toFixed(0) + '，亮處 ' + lumLit.toFixed(0) + '）');

// 12. 鏡頭
const k12 = K.cam(0, 5, 3, 2, 1.5), q12 = project(5, 3, 2, { x: k12[1], y: k12[2], zoom: k12[3] }, W, H);
const S12 = mk(); K.build(S12, K.terrain(20, 14), { x: 0, y: 0, z: -2, t0: 0, dur: 0.1 }); K.build(S12, K.house({ w: 7, d: 5 }), { x: 2, y: 2, z: 1, t0: 0, dur: 0.1 });
const sc12 = S12.finish(), fit12 = E.fitCamera(sc12);
let ok12 = true;
for (const m of sc12.models) for (const c of m.cells) for (let i = 0; i < 8; i++) {
  const p = project(m.x + c[0] + (i & 1), m.y + c[1] + ((i >> 1) & 1), m.z + c[2] + ((i >> 2) & 1), fit12, W, H);
  if (p[0] < 0 || p[0] > W || p[1] < 0 || p[1] > H * 0.9) ok12 = false;
}
check(Math.abs(q12[0] - W / 2) <= 2 && Math.abs(q12[1] - H / 2) <= 2 && (fit12.zoom * 4) % 1 === 0 && fit12.zoom >= 0.75 && ok12, '鏡頭：K.cam 看向的點落在畫面中心；自動取景縮放 ' + fit12.zoom + ' 是 0.25 的倍數，全部方塊在畫面內');

// 13. 字幕：中文、拉丁字母與標點都畫得出來；換回真正的資料後，沒烘焙的字會報錯
const whiteIn = function (str) {
  const S = mk(); S.at(0.1); S.caption(str, { t1: 5 });
  const d = px(S.finish(), 1);
  let n = 0;
  for (let y = H - 160; y <= H - 40; y++) for (let x = 400; x <= 1520; x++) { const i = (y * W + x) * 4; if (d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235) n++; }
  return n;
};
const wHan = whiteIn('方塊世界'), wLat = whiteIn('H2O 1/2、。');
E.setHanzi(null);
let threw13 = false;
try { const X = mk(); X.caption('龘'); } catch (e) { threw13 = /未烘焙/.test(e.message); }
check(wHan > 4000 && wLat > 300 && wLat < wHan / 2 && threw13, '字幕：中文、拉丁字母與標點有畫出來（中文 ' + wHan + ' 個白色像素，拉丁與標點 ' + wLat + ' 個）；沒烘焙的字會報錯');

// 14. 角色
const S14 = mk(), p14 = K.spawn(S14, K.person(), { x: 2, y: 2, z: 1, t0: 0, move: [[0.5, 2, 2, 1], [2.5, 5, 2, 1]], bob: 0.14, hop: 0.6 });
const S14b = mk(), p14b = K.spawn(S14b, K.person(), { x: 2, y: 2, z: 1, t0: 0, flip: true });
S14.finish(); S14b.finish();
const s14a = modelState(p14, 0.5), s14b = modelState(p14, 1.5), s14c = modelState(p14, 2.5);
let ok14 = p14b.cells.length === p14.cells.length;
for (const c of p14.cells) if (!p14b.cells.some(q => q[0] === c[0] && q[1] === p14.d - 1 - c[1] && q[2] === c[2] && q[3] === c[3])) ok14 = false;
check(s14a.z === 1 && s14a.zb === 1 && s14b.z > 1.02 && s14b.zb === 1 && s14c.z === 1 && s14c.x === 5 && ok14, '角色：走路時上下跳、定位點不跳；鏡像後方塊數與位置正確');

// 15. 接縫
const S15 = mk(), wall15 = K.model(6, 1, 6); K.box(wall15, 0, 0, 0, 5, 0, 5, 'white');
K.build(S15, wall15, { x: 0, y: 0, z: 0, t0: 0, dur: 0.1 });
const cam15 = { x: 0.0131, y: 0.0073, zoom: 1.07 };
S15.cam([[0, cam15.x, cam15.y, cam15.zoom]]);
const d15 = px(S15.finish(), 1);
const tint = [8, 16, 44], base15 = [242, 242, 238], dark15 = [0, 0.18, 0.36];
let worst15 = 0, n15 = 0;
const sample15 = (x, y, z, shade) => {
  const c = rgbAt(d15, ...project(x, y, z, cam15, W, H));
  for (let k = 0; k < 3; k++) worst15 = Math.max(worst15, Math.abs(c[k] - (base15[k] * (1 - dark15[shade]) + tint[k] * dark15[shade])));
  n15++;
};
const UV = [[0.5, 0.5], [0.25, 0.25], [0.75, 0.75], [0.02, 0.5], [0.98, 0.5], [0.5, 0.02], [0.5, 0.98], [0.02, 0.02], [0.98, 0.98]];
for (let x = 0; x < 6; x++) for (let z = 0; z < 6; z++) for (const uv of UV) {
  if (x > 0 && x < 5) { sample15(x + uv[0], 1, z + 0.5, 1); sample15(6, 0.5, z + uv[0], 2); sample15(x + uv[0], 0.5, 6, 0); }   // 垂直的接縫（x 方向）
  if (z > 0 && z < 5) { sample15(x + 0.5, 1, z + 1 - uv[1], 1); sample15(6, 0.5, z + 1 - uv[1], 2); }                              // 水平的接縫（z 方向）
}
check(worst15 <= 8 && n15 === 1080, '接縫：鏡頭在非整數位置時，相鄰面之間沒有透出背景（' + n15 + ' 個取樣點，最大色差 ' + worst15.toFixed(1) + '）');

// 16. 超取樣
const S16a = mk({ ss: 1 }), S16b = mk({ ss: 2 });
const blk16 = K.model(2, 2, 2); K.box(blk16, 0, 0, 0, 1, 1, 1, 'white');
K.build(S16a, blk16, { x: 0, y: 0, z: 0, t0: 0, dur: 0.1 }); K.build(S16b, blk16, { x: 0, y: 0, z: 0, t0: 0, dur: 0.1 });
const sc16a = S16a.finish(), sc16b = S16b.finish();
const c16a = rgbAt(px(sc16a, 1), ...project(1.2, 0.7, 2, CAM, W, H)), c16b = rgbAt(px(sc16b, 1), ...project(1.2, 0.7, 2, CAM, W, H));
check(sc16b.ss === 2 && renderFrame(sc16b, 1).width === W && renderFrame(sc16a, 1).width === W && c16a.join() === c16b.join(), '超取樣：預設 2 倍，輸出都是 ' + W + '×' + H + '，純色面中心顏色相同');

// 17. 錯誤處理
let threw17 = false;
try { const X = mk(); X.model({ vox: new Map([[0, 'nope']]), w: 1, d: 1, h: 1 }); X.finish(); } catch (e) { threw17 = /未知的方塊/.test(e.message); }
check(threw17, '錯誤處理：未知的方塊會報錯');

// 18. 置換
let ok18 = false, threw18 = false;
try {
  const X = mk(), a = K.model(1, 1, 2); K.box(a, 0, 0, 0, 0, 0, 1, 'stone');
  const b = K.model(1, 1, 2); K.box(b, 0, 0, 0, 0, 0, 1, 'brick');
  const ma = K.build(X, a, { x: 2, y: 2, z: 0, t0: 0, dur: 0.1, remove: { from: 2, to: 3, order: 'layers' } });
  const mb = K.build(X, b, { x: 2, y: 2, z: 0, t0: 2, dur: 1 });
  X.finish();
  const fa = visibleFaces(X, ma, 2.25), fb = visibleFaces(X, mb, 2.25);   // 2.25 秒：舊的只剩上面一格，新的只出現下面一格
  ok18 = fa.length === 3 && fa.every(f => f[5] === 1) && fb.length === 3 && fb.every(f => f[5] === 0) && visibleFaces(X, mb, 3.2).length === 5 && visibleFaces(X, ma, 3.2).length === 0;
} catch (e) { ok18 = false; }
try {
  const X = mk(), a = K.model(1, 1, 1); K.set(a, 0, 0, 0, 'stone');
  K.build(X, a, { x: 2, y: 2, z: 0, t0: 0, dur: 0.1, remove: { from: 2, to: 3 } });   // 2.0 秒拆掉
  K.build(X, a, { x: 2, y: 2, z: 0, t0: 1.5, dur: 1 });                                  // 1.5 秒就出現：重疊
  X.finish();
} catch (e) { threw18 = /穿透/.test(e.message); }
check(ok18 && threw18, '置換：舊方塊由下而上拆掉後新方塊才出現可以；時間重疊會報錯');

// 19. 相交
const mk19 = function (cellZ) {
  const X = mk(), m = K.model(1, 1, 1); K.set(m, 0, 0, 0, 'brick');
  K.build(X, block('white'), { x: 1, y: 0, z: cellZ, t0: 0, dur: 0.1 });
  X.model({ vox: m.vox, w: 1, d: 1, h: 1, x: 0.5, y: 0, z: 1.5, scale: 1, t0: 0, move: [[0, 0.5, 0, 1.5]] });   // 與白色方塊相交
  return px(X.finish(), 1);
};
const c19a = rgbAt(mk19(2), ...project(1.25, 1, 2.25, CAM, W, H)), c19b = rgbAt(mk19(1), ...project(1.25, 1, 1.75, CAM, W, H));   // 兩個前臉都蓋到的位置
check(c19a[0] - c19a[2] < 20 && c19b[0] - c19b[2] > 40, '相交：移動的模型與方塊相交時，頂面比較高的那一個蓋住另一個（方塊較高 ' + c19a.join() + '，模型較高 ' + c19b.join() + '）');

// 20. 實心水
const mk20 = function (solid) {
  const X = createScene({ W: W, H: H, blocks: K.BLOCKS, solidWater: solid });
  X.clouds = [{ x: 0, y: 0, v: 0, rects: [[0, 0, W, H, false]] }];   // 整片天空都是雲
  X.cam([[0, 0, 0, 1]]);
  K.build(X, block('water'), { x: 0, y: 0, z: 0, t0: 0, dur: 0.1 });
  return px(X.finish(), 1);
};
const p20 = project(0.5, 0.5, 1, CAM, W, H), c20a = rgbAt(mk20(false), p20[0], p20[1]), c20b = rgbAt(mk20(true), p20[0], p20[1]);
check(c20a[0] - c20b[0] > 8, '實心水：開啟後透明方塊後面的雲不會透出來（頂面中心紅色 ' + c20a[0] + ' → ' + c20b[0] + '）');

console.log(bad ? '\n' + bad + ' 項未通過' : '\n全部通過');
process.exit(bad ? 1 : 0);
