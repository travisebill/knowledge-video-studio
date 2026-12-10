'use strict';
// 引擎自我檢查：node tools/selftest.js
// 檢查十件事：
//   1. 同一幀重渲兩次 byte 相同（確定性）
//   2. 投影：x、y、z 三個方向的螢幕位移正確
//   3. 凸點數：2×4 的磚塊有 8 個凸點
//   4. 深度排序：隨機產生、互不穿透的磚塊群，畫面上重疊的磚塊沒有被畫反，也沒有成環
//   5. 深度排序：上面的疊在下面之後畫，前面的疊在後面之後畫
//   6. 穿透檢查：兩塊磚互相穿透時，建立場景會直接報錯
//   7. 飛入與落點：落下前在目標上方，落地後兩格回彈再歸位；時間到之前不存在
//   8. 定格：同一格內兩幀的磚塊位置相同，跨格才不同
//   9. 光影：頂面比左面亮、左面比右面亮；陰影落在主光的另一側
//   10. 印字與字幕：平磚上的字比磚面暗；字幕條裡有白字
const { createScene, renderFrame, project, sortBricks, brickState, studPositions, PITCH, BRICK_H } = require('../src/engine');
const K = require('../src/kit');

function px(sc, t) { return renderFrame(sc, t).getContext('2d').getImageData(0, 0, sc.W, sc.H).data; }
function lumAt(d, x, y) { const i = (Math.round(y) * 1920 + Math.round(x)) * 4; return 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; }
function hash(n) { let x = Math.imul(n | 0, 2654435761) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x >>> 0) / 4294967296; }
let bad = 0;
const check = (ok, msg) => { console.log((ok ? '[OK]   ' : '[FAIL] ') + msg); if (!ok) bad++; };
const CAM = { x: 0, y: 0, zoom: 1 }, W = 1920, H = 1080;

// 1. 確定性
const S = createScene({ W: W, H: H });
S.cam([[0, 0, 0, 1]]);
K.place(S, K.brick({ x: 0, y: 0, z: 0, w: 2, d: 4, color: K.RED, t0: 0.5 }));
K.place(S, K.tile({ x: 0, y: 5, z: 0, w: 2, d: 2, text: '1/2', color: K.WHITE, t0: 1.0 }));
S.at(1.5); S.caption('1/2 + 1/4 = 3/4', { t1: 9 });
const sc = S.finish();
check(Buffer.compare(renderFrame(sc, 2).toBuffer('image/png'), renderFrame(sc, 2).toBuffer('image/png')) === 0, '同一幀重渲 byte 相同');

// 2. 投影
const o = project(0, 0, 0, CAM, W, H), px1 = project(1, 0, 0, CAM, W, H), py1 = project(0, 1, 0, CAM, W, H), pz1 = project(0, 0, 1, CAM, W, H);
check(px1[0] - o[0] === PITCH && px1[1] - o[1] === PITCH / 2 && py1[0] - o[0] === -PITCH && py1[1] - o[1] === PITCH / 2 && pz1[0] === o[0] && pz1[1] - o[1] === -PITCH, '投影：x 往右下、y 往左下、z 往上');

// 3. 凸點數
check(studPositions({ w: 2, d: 4 }).length === 8 && studPositions({ w: 1, d: 1 }).length === 1, '2×4 的磚塊有 8 個凸點');

// 4. 深度排序（隨機、互不穿透）。畫面重疊的判斷獨立重寫一次，不呼叫引擎的版本：
//    投影六邊形的邊只有三個方向，分離軸就是 x - y、x - z、y - z。
function axes(s) { return [[s.x - (s.y + s.d), s.x + s.w - s.y], [s.x - (s.z + s.h), s.x + s.w - s.z], [s.y - (s.z + s.h), s.y + s.d - s.z]]; }
function overlap(a, b) { const A = axes(a), B = axes(b); for (let k = 0; k < 3; k++) if (A[k][1] <= B[k][0] + 1e-6 || B[k][1] <= A[k][0] + 1e-6) return false; return true; }
let okSort = true, placed = 0;
for (let round = 0; round < 20 && okSort; round++) {
  const list = [];
  for (let i = 0; i < 600 && list.length < 30; i++) {
    const c = { id: list.length, x: Math.floor(hash(i * 7 + round * 101) * 8), y: Math.floor(hash(i * 13 + round * 3) * 8), z: Math.floor(hash(i * 29 + round * 5) * 4) * BRICK_H,
      w: 1 + Math.floor(hash(i * 31 + round) * 2), d: 1 + Math.floor(hash(i * 37 + round) * 2), h: BRICK_H };
    const hit = list.some(function (q) { return c.x < q.x + q.w && q.x < c.x + c.w && c.y < q.y + q.d && q.y < c.y + c.d && c.z < q.z + q.h && q.z < c.z + c.h; });
    if (!hit) list.push(c);
  }
  placed += list.length;
  const order = sortBricks(list);
  if (order.cyclic) { okSort = false; break; }
  for (let a = 0; a < order.length && okSort; a++) for (let b = a + 1; b < order.length; b++) {
    const A = order[a], Bq = order[b];   // A 先畫；若 B 在 A 後面、畫面上又重疊，就錯了
    if (overlap(A, Bq) && (Bq.x + Bq.w <= A.x + 1e-6 || Bq.y + Bq.d <= A.y + 1e-6 || Bq.z + Bq.h <= A.z + 1e-6)) { okSort = false; break; }
  }
}
check(okSort && placed >= 400, '深度排序：隨機 20 組互不穿透的磚塊（共 ' + placed + ' 塊），畫面上重疊的磚塊沒有被畫反，也沒有成環');

// 5. 深度排序（基本）
const up = sortBricks([{ id: 1, x: 0, y: 0, z: 0, w: 2, d: 2, h: BRICK_H }, { id: 2, x: 0, y: 0, z: BRICK_H, w: 2, d: 2, h: BRICK_H }, { id: 3, x: 2, y: 0, z: 0, w: 1, d: 1, h: BRICK_H }]);
check(up.map(function (s) { return s.id; }).join(',') === '1,2,3', '深度排序：上面的疊在下面之後畫，前面的疊在後面之後畫');

// 6. 穿透檢查
let threw = false;
try { const X = createScene({}); X.brick({ x: 0, y: 0, z: 0, w: 2, d: 2 }); X.brick({ x: 1, y: 1, z: 0, w: 1, d: 1 }); X.finish(); } catch (e) { threw = /穿透/.test(e.message); }
check(threw, '穿透檢查：兩塊磚互相穿透時，建立場景會直接報錯');

// 7. 飛入與落點
const b = sc.bricks[0];
const s0 = brickState(b, 0.4), s1 = brickState(b, 0.6), s2 = brickState(b, 1.0), s3 = brickState(b, 1.09), s4 = brickState(b, 1.2);
check(s0 === null && s1 && s1.z > 1 && s2 && Math.abs(s2.z - 0.09) < 1e-9 && s3 && Math.abs(s3.z - 0.03) < 1e-9 && s4 && s4.z === 0, '飛入：落下前在目標上方，落地後兩格回彈再歸位');

// 8. 定格
const a1 = brickState(b, 0.60), a2 = brickState(b, 0.65), a3 = brickState(b, 0.70);
check(a1.z === a2.z && a2.z !== a3.z, '定格：同一格內兩幀位置相同，跨格才變');

// 9. 光影
const d = px(sc, 3);
const top = lumAt(d, ...project(1, 1, BRICK_H, CAM, W, H)), left = lumAt(d, ...project(1.4, 4, BRICK_H / 2, CAM, W, H)), right = lumAt(d, ...project(2, 2, BRICK_H / 2, CAM, W, H));
check(top > left * 1.05 && left > right * 1.05, '光影：頂面比左面亮，左面比右面亮');
// 陰影參考點要取在磚塊投影之外的桌面：+x 側在陰影裡，-x 側是亮的
const sh = lumAt(d, ...project(2.3, 2, 0, CAM, W, H)), lit = lumAt(d, ...project(-2.5, 2, 0, CAM, W, H));
check(sh < lit * 0.92, '陰影：落在主光的另一側（陰影處 ' + sh.toFixed(0) + '，亮處 ' + lit.toFixed(0) + '）');

// 10. 印字與字幕
const c = [project(0, 5, 0.4, CAM, W, H), project(2, 5, 0.4, CAM, W, H), project(0, 7, 0.4, CAM, W, H), project(2, 7, 0.4, CAM, W, H)];
const x0 = Math.floor(Math.min(c[0][0], c[1][0], c[2][0], c[3][0])), x1 = Math.ceil(Math.max(c[0][0], c[1][0], c[2][0], c[3][0]));
const y0 = Math.floor(Math.min(c[0][1], c[1][1], c[2][1], c[3][1])), y1 = Math.ceil(Math.max(c[0][1], c[1][1], c[2][1], c[3][1]));
let minLum = 255;
for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) minLum = Math.min(minLum, lumAt(d, x, y));
check(minLum < 110, '印字：平磚上的字比磚面暗（最暗 ' + minLum.toFixed(0) + '）');
let white = 0;
for (let y = 925; y <= 995; y++) for (let x = 900; x <= 1020; x++) { const i = (y * W + x) * 4; if (d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235) white++; }
check(white > 200, '字幕：字幕條裡有白字（' + white + ' 個白色像素）');

console.log(bad ? '\n' + bad + ' 項未通過' : '\n全部通過');
process.exit(bad ? 1 : 0);
