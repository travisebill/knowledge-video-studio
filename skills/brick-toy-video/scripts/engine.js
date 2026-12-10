'use strict';
// 積木玩具風格引擎：等距假 3D 的通用積木、地面陰影、定格跳格、鏡頭平移與縮放。
// 設計原則：同一個 t 一定產生同一張畫（不使用 Math.random / Date.now）。
//
// 媒材模型：
//   桌面  木紋桌面，偏冷的白光；積木的顏色是畫面裡唯一飽和的東西。
//   積木  長方體加圓凸點，三個可見面（頂、左、右）以明暗區分；剛體，不拉伸不變形。
//   陰影  主光從左上來：地面投影（模糊）與磚塊底緣的接觸暗邊。
//   定格  積木的動作以 12 fps 跳格，鏡頭維持 24 fps。
//   鏡頭  正交投影，只能平移與縮放。
//
// 座標：x 往右下、y 往左下、z 往上，單位是凸點間距。磚塊以最小角 (x, y, z) 與尺寸 (w, d, h) 表示。
const { createCanvas, Path2D } = require('@napi-rs/canvas');
const fs = require('fs');
const path = require('path');

const PITCH = 72;        // 一個凸點間距在 1080p 的像素
const ZK = 1;            // 高度 1 在螢幕上的長度（以凸點間距為 1）
const BRICK_H = 1.1;     // 磚塊高度
const PLATE_H = 0.4;     // 平板高度
const STUD_R = 0.3;      // 凸點半徑
const STUD_H = 0.2;      // 凸點高度
const STEP = 12;         // 積木動作的跳格頻率（fps）
const SQ2 = Math.SQRT2;
const LIGHT = { x: 0.55, y: 0.12 };            // 每升高 1，地面陰影往 +x、+y 偏移的量
const SHADE = { top: 1, left: 0.88, right: 0.72 };
const HANZI_RE = /\p{Script=Han}/u;

// ---------------- 小工具 ----------------
function clamp(x, a, b) { return Math.min(b, Math.max(a, x)); }
function ease(u) { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }
function easeOut(u) { u = clamp(u, 0, 1); return 1 - (1 - u) * (1 - u) * (1 - u); }
function hash(n) {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x, 0x85ebca6b); x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
function h3(a, b, c) { return hash(Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ Math.imul(c | 0, 83492791)); }
// 週期性的值雜訊：period 個格點之後重複，畫無縫的木紋用
function pnoise(x, period, seed) {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  const a = h3(((i % period) + period) % period, seed, 7), b = h3((((i + 1) % period) + period) % period, seed, 7);
  return a + (b - a) * u;
}
function rgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
// 把顏色變亮或變暗；cool 讓暗面偏冷一點（背光面不是單純變灰）
function mix(hex, f, cool) {
  const c = rgb(hex), k = cool || 0;
  return 'rgb(' + Math.round(clamp(c[0] * f * (1 - 0.05 * k), 0, 255)) + ',' + Math.round(clamp(c[1] * f, 0, 255)) + ',' + Math.round(clamp(c[2] * f * (1 + 0.07 * k), 0, 255)) + ')';
}
function lum(hex) { const c = rgb(hex); return (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255; }
function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function poly(ctx, pts) { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); }

// ---------------- 中文筆順資料 ----------------
let HANZI = null;
function loadHanzi() {
  if (HANZI) return HANZI;
  let j = { chars: {} };
  try { j = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'hanzi.json'), 'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }   // 還沒烘焙：只有中文字需要，數字與符號是內建的
  HANZI = { box: j.box || 1024, base: j.baseline || 900, chars: j.chars };
  return HANZI;
}

// ---------------- 內建字形：數字、符號與拉丁字母 ----------------
// 每個字形畫在 0..1 的方框裡（y 向下）、寬 0.62，用圓頭線條畫，看起來像玩具上的印刷字。
const GLYPHS = {
  '0': function (c) { c.ellipse(0.31, 0.5, 0.2, 0.38, 0, 0, Math.PI * 2); },
  '1': function (c) { c.moveTo(0.13, 0.27); c.lineTo(0.34, 0.1); c.lineTo(0.34, 0.9); },
  '2': function (c) { c.moveTo(0.11, 0.3); c.ellipse(0.31, 0.3, 0.2, 0.2, 0, Math.PI, Math.PI * 2); c.lineTo(0.11, 0.9); c.lineTo(0.53, 0.9); },
  '3': function (c) { c.moveTo(0.11, 0.2); c.ellipse(0.3, 0.29, 0.19, 0.19, 0, Math.PI + 0.5, Math.PI * 2.5); c.ellipse(0.3, 0.7, 0.2, 0.2, 0, Math.PI * 1.5, Math.PI * 2.5 + 0.6); },
  '4': function (c) { c.moveTo(0.42, 0.9); c.lineTo(0.42, 0.1); c.lineTo(0.08, 0.64); c.lineTo(0.56, 0.64); },
  '5': function (c) { c.moveTo(0.5, 0.12); c.lineTo(0.16, 0.12); c.lineTo(0.13, 0.46); c.ellipse(0.29, 0.64, 0.23, 0.26, 0, Math.PI + 0.6, Math.PI * 2.5 + 0.5); },
  '6': function (c) { c.moveTo(0.46, 0.1); c.quadraticCurveTo(0.2, 0.26, 0.11, 0.6); c.moveTo(0.52, 0.66); c.ellipse(0.31, 0.66, 0.21, 0.23, 0, 0, Math.PI * 2); },
  '7': function (c) { c.moveTo(0.09, 0.12); c.lineTo(0.53, 0.12); c.lineTo(0.26, 0.9); },
  '8': function (c) { c.ellipse(0.31, 0.29, 0.17, 0.18, 0, 0, Math.PI * 2); c.moveTo(0.52, 0.68); c.ellipse(0.31, 0.68, 0.21, 0.21, 0, 0, Math.PI * 2); },
  '9': function (c) { c.moveTo(0.1, 0.34); c.ellipse(0.31, 0.34, 0.21, 0.23, 0, 0, Math.PI * 2); c.moveTo(0.52, 0.34); c.quadraticCurveTo(0.5, 0.7, 0.18, 0.9); },
  '/': function (c) { c.moveTo(0.5, 0.06); c.lineTo(0.12, 0.94); },
  '+': function (c) { c.moveTo(0.31, 0.26); c.lineTo(0.31, 0.74); c.moveTo(0.07, 0.5); c.lineTo(0.55, 0.5); },
  '-': function (c) { c.moveTo(0.09, 0.52); c.lineTo(0.53, 0.52); },
  '=': function (c) { c.moveTo(0.08, 0.38); c.lineTo(0.54, 0.38); c.moveTo(0.08, 0.62); c.lineTo(0.54, 0.62); },
  '×': function (c) { c.moveTo(0.1, 0.3); c.lineTo(0.52, 0.7); c.moveTo(0.52, 0.3); c.lineTo(0.1, 0.7); },
  '.': function (c) { c.moveTo(0.16, 0.86); c.lineTo(0.16, 0.87); },
  ':': function (c) { c.moveTo(0.16, 0.36); c.lineTo(0.16, 0.37); c.moveTo(0.16, 0.84); c.lineTo(0.16, 0.87); },
  '?': function (c) { c.moveTo(0.1, 0.3); c.ellipse(0.31, 0.3, 0.21, 0.2, 0, Math.PI, Math.PI * 2.5); c.lineTo(0.31, 0.66); c.moveTo(0.31, 0.86); c.lineTo(0.31, 0.87); },
  A: function (c) { c.moveTo(0.06, 0.9); c.lineTo(0.31, 0.1); c.lineTo(0.56, 0.9); c.moveTo(0.15, 0.62); c.lineTo(0.47, 0.62); },
  B: function (c) { c.moveTo(0.08, 0.1); c.lineTo(0.08, 0.9); c.moveTo(0.08, 0.1); c.lineTo(0.30, 0.1); c.ellipse(0.30, 0.29, 0.19, 0.19, 0, -Math.PI / 2, Math.PI / 2); c.lineTo(0.08, 0.48); c.moveTo(0.08, 0.48); c.lineTo(0.32, 0.48); c.ellipse(0.32, 0.69, 0.21, 0.21, 0, -Math.PI / 2, Math.PI / 2); c.lineTo(0.08, 0.9); },
  C: function (c) { c.ellipse(0.33, 0.5, 0.25, 0.4, 0, Math.PI * 1.5 + 0.65, Math.PI * 0.5 - 0.65, true); },
  D: function (c) { c.moveTo(0.08, 0.1); c.lineTo(0.08, 0.9); c.lineTo(0.26, 0.9); c.ellipse(0.26, 0.5, 0.28, 0.4, 0, Math.PI / 2, -Math.PI / 2, true); c.lineTo(0.08, 0.1); },
  E: function (c) { c.moveTo(0.52, 0.1); c.lineTo(0.08, 0.1); c.lineTo(0.08, 0.9); c.lineTo(0.52, 0.9); c.moveTo(0.08, 0.5); c.lineTo(0.44, 0.5); },
  F: function (c) { c.moveTo(0.52, 0.1); c.lineTo(0.08, 0.1); c.lineTo(0.08, 0.9); c.moveTo(0.08, 0.5); c.lineTo(0.44, 0.5); },
  G: function (c) { c.ellipse(0.33, 0.5, 0.25, 0.4, 0, Math.PI * 1.5 + 0.65, 0, true); c.lineTo(0.34, 0.5); },
  H: function (c) { c.moveTo(0.08, 0.1); c.lineTo(0.08, 0.9); c.moveTo(0.54, 0.1); c.lineTo(0.54, 0.9); c.moveTo(0.08, 0.5); c.lineTo(0.54, 0.5); },
  I: function (c) { c.moveTo(0.31, 0.1); c.lineTo(0.31, 0.9); },
  J: function (c) { c.moveTo(0.46, 0.1); c.lineTo(0.46, 0.66); c.ellipse(0.28, 0.66, 0.18, 0.24, 0, 0, Math.PI); },
  K: function (c) { c.moveTo(0.08, 0.1); c.lineTo(0.08, 0.9); c.moveTo(0.54, 0.1); c.lineTo(0.08, 0.56); c.moveTo(0.22, 0.44); c.lineTo(0.56, 0.9); },
  L: function (c) { c.moveTo(0.08, 0.1); c.lineTo(0.08, 0.9); c.lineTo(0.52, 0.9); },
  M: function (c) { c.moveTo(0.06, 0.9); c.lineTo(0.06, 0.1); c.lineTo(0.31, 0.62); c.lineTo(0.56, 0.1); c.lineTo(0.56, 0.9); },
  N: function (c) { c.moveTo(0.08, 0.9); c.lineTo(0.08, 0.1); c.lineTo(0.54, 0.9); c.lineTo(0.54, 0.1); },
  O: function (c) { c.ellipse(0.31, 0.5, 0.24, 0.4, 0, 0, Math.PI * 2); },
  P: function (c) { c.moveTo(0.08, 0.9); c.lineTo(0.08, 0.1); c.lineTo(0.30, 0.1); c.ellipse(0.30, 0.31, 0.21, 0.21, 0, -Math.PI / 2, Math.PI / 2); c.lineTo(0.08, 0.52); },
  Q: function (c) { c.ellipse(0.31, 0.5, 0.24, 0.4, 0, 0, Math.PI * 2); c.moveTo(0.36, 0.68); c.lineTo(0.58, 0.94); },
  R: function (c) { c.moveTo(0.08, 0.9); c.lineTo(0.08, 0.1); c.lineTo(0.30, 0.1); c.ellipse(0.30, 0.31, 0.21, 0.21, 0, -Math.PI / 2, Math.PI / 2); c.lineTo(0.08, 0.52); c.moveTo(0.30, 0.52); c.lineTo(0.56, 0.9); },
  S: function (c) { c.ellipse(0.31, 0.3, 0.22, 0.2, 0, Math.PI * 1.5 + 0.7, Math.PI * 0.5, true); c.ellipse(0.31, 0.7, 0.23, 0.2, 0, -Math.PI / 2, Math.PI / 2 + 0.7); },
  T: function (c) { c.moveTo(0.04, 0.1); c.lineTo(0.58, 0.1); c.moveTo(0.31, 0.1); c.lineTo(0.31, 0.9); },
  U: function (c) { c.moveTo(0.08, 0.1); c.lineTo(0.08, 0.62); c.ellipse(0.31, 0.62, 0.23, 0.28, 0, Math.PI, 0, true); c.lineTo(0.54, 0.1); },
  V: function (c) { c.moveTo(0.05, 0.1); c.lineTo(0.31, 0.9); c.lineTo(0.57, 0.1); },
  W: function (c) { c.moveTo(0.03, 0.1); c.lineTo(0.17, 0.9); c.lineTo(0.31, 0.3); c.lineTo(0.45, 0.9); c.lineTo(0.59, 0.1); },
  X: function (c) { c.moveTo(0.07, 0.1); c.lineTo(0.55, 0.9); c.moveTo(0.55, 0.1); c.lineTo(0.07, 0.9); },
  Y: function (c) { c.moveTo(0.06, 0.1); c.lineTo(0.31, 0.52); c.lineTo(0.56, 0.1); c.moveTo(0.31, 0.52); c.lineTo(0.31, 0.9); },
  Z: function (c) { c.moveTo(0.07, 0.1); c.lineTo(0.55, 0.1); c.lineTo(0.07, 0.9); c.lineTo(0.55, 0.9); }
};
const ADV_HAN = 1.08, ADV_ASC = 0.68, ADV_SPACE = 0.36;
function textWidth(str, size) {
  let w = 0;
  for (const ch of str) w += (HANZI_RE.test(ch) ? ADV_HAN : ch === ' ' ? ADV_SPACE : ADV_ASC) * size;
  return w - 0.08 * size;
}
// 從 (x, y) 畫一行字：中文用筆順資料的字形填色，數字與符號用內建線條
function drawText(ctx, str, x, y, size, color) {
  const HZ = loadHanzi();
  for (const ch of str) {
    if (HANZI_RE.test(ch)) {
      const g = HZ.chars[ch];
      if (!g) throw new Error('字元未烘焙：' + ch);
      ctx.save(); ctx.translate(x, y); ctx.scale(size / HZ.box, -size / HZ.box); ctx.translate(0, -HZ.base);
      ctx.fillStyle = color;
      for (const d of g.strokes) ctx.fill(new Path2D(d));
      ctx.restore();
      x += ADV_HAN * size;
    } else if (GLYPHS[ch]) {
      ctx.save(); ctx.translate(x, y); ctx.scale(size, size);
      ctx.beginPath(); GLYPHS[ch](ctx);
      ctx.strokeStyle = color; ctx.lineWidth = 0.105; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
      ctx.restore();
      x += ADV_ASC * size;
    } else x += ADV_SPACE * size;
  }
}

// ---------------- 桌面 ----------------
const TABLE_CACHE = {};
function getTable(seed) {
  if (TABLE_CACHE[seed]) return TABLE_CACHE[seed];
  const S = 1024, c = createCanvas(S, S), ctx = c.getContext('2d');
  ctx.fillStyle = '#c8a47a'; ctx.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y++) {   // 順著木紋方向的明暗帶（週期整除 S，才不會有接縫）
    const v = pnoise(y / S * 48, 48, seed + 1) * 0.6 + pnoise(y / S * 192, 192, seed + 2) * 0.4;
    ctx.fillStyle = 'rgba(92,58,28,' + (0.03 + 0.11 * v).toFixed(3) + ')';
    ctx.fillRect(0, y, S, 1);
  }
  ctx.lineCap = 'round';
  for (let i = 0; i < 44; i++) {   // 幾道深色木紋線
    const y0 = h3(seed, i, 41) * S, amp = 4 + h3(seed, i, 42) * 10, ph = h3(seed, i, 43) * 6.283, k = 1 + Math.floor(h3(seed, i, 44) * 3);
    ctx.strokeStyle = 'rgba(80,48,22,' + (0.05 + h3(seed, i, 45) * 0.12).toFixed(3) + ')';
    ctx.lineWidth = 0.8 + h3(seed, i, 46) * 2.2;
    for (let o = -1; o <= 1; o++) {
      ctx.beginPath();
      for (let x = 0; x <= S; x += 16) {
        const y = y0 + o * S + amp * Math.sin(x / S * 6.283 * k + ph) + 0.5 * amp * Math.sin(x / S * 6.283 * k * 3 + ph * 2);
        if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
  for (let i = 0; i < 9000; i++) {   // 木纖維
    ctx.fillStyle = 'rgba(70,44,20,' + (0.03 + h3(seed, i, 51) * 0.07).toFixed(3) + ')';
    ctx.fillRect(h3(seed, i, 52) * S, h3(seed, i, 53) * S, 6 + h3(seed, i, 54) * 26, 1);
  }
  TABLE_CACHE[seed] = c;
  return c;
}

// ---------------- 投影與排序 ----------------
// 世界座標 → 螢幕座標。鏡頭 (cam.x, cam.y) 是畫面中心對到的 (x - y) 與 ((x + y) / 2 - z)
function project(x, y, z, cam, W, H) {
  const u = PITCH * cam.zoom;
  return [W / 2 + ((x - y) - cam.x) * u, H / 2 + ((x + y) * 0.5 - z * ZK - cam.y) * u];
}
// 凸點位置：由後往前（x + y 小者先畫）
function studPositions(s) {
  const out = [];
  for (let i = 0; i < s.w; i++) for (let j = 0; j < s.d; j++) out.push([i, j]);
  out.sort(function (a, b) { return (a[0] + a[1]) - (b[0] + b[1]) || a[0] - b[0]; });
  return out;
}
// 畫家演算法：a 在 b 後面（必須先畫）的條件是 a 整個落在 b 的 x、y 或 z 範圍之前。
// 用拓撲排序決定順序，同時可畫的以 (x + y + z) 小者優先，結果是確定的。
function sortBricks(list) {
  const n = list.length, EPS = 1e-6, adj = [], indeg = [];
  for (let i = 0; i < n; i++) { adj.push([]); indeg.push(0); }
  // 畫面上的投影是六邊形，邊只有三個方向；用分離軸定理精確判斷兩塊在畫面上是否重疊：
  // 三個軸就是 x - y、x - z、y - z。畫面上不重疊的兩塊誰先畫都一樣，不必加約束。
  const box = list.map(function (s) { return [s.x - (s.y + s.d), s.x + s.w - s.y, s.x - (s.z + s.h), s.x + s.w - s.z, s.y - (s.z + s.h), s.y + s.d - s.z]; });
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    if (i === j) continue;
    const a = list[i], b = list[j], A = box[i], B = box[j];
    if (A[1] <= B[0] + EPS || B[1] <= A[0] + EPS || A[3] <= B[2] + EPS || B[3] <= A[2] + EPS || A[5] <= B[4] + EPS || B[5] <= A[4] + EPS) continue;
    if (a.x + a.w <= b.x + EPS || a.y + a.d <= b.y + EPS || a.z + a.h <= b.z + EPS) { adj[i].push(j); indeg[j]++; }
  }
  const key = function (i) { const s = list[i]; return [s.x + s.y + s.z, s.x, s.y, s.id]; };
  const cmp = function (i, j) { const p = key(i), q = key(j); for (let k = 0; k < 4; k++) if (p[k] !== q[k]) return p[k] - q[k]; return 0; };
  const out = [], done = [];
  let cyclic = false;
  for (let i = 0; i < n; i++) done.push(false);
  for (let k = 0; k < n; k++) {
    let best = -1;
    for (let i = 0; i < n; i++) if (!done[i] && indeg[i] === 0 && (best < 0 || cmp(i, best) < 0)) best = i;
    if (best < 0) {   // 三塊互相遮擋成環：畫家演算法無解，保底取鍵值最小者繼續
      cyclic = true;
      for (let i = 0; i < n; i++) if (!done[i] && (best < 0 || cmp(i, best) < 0)) best = i;
    }
    done[best] = true; out.push(list[best]);
    for (const j of adj[best]) indeg[j]--;
  }
  out.cyclic = cyclic;
  return out;
}
function hull(pts) {   // 凸包（單調鏈）
  pts = pts.slice().sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
  const cross = function (o, a, b) { return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); };
  const lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  lo.pop(); up.pop();
  return lo.concat(up);
}

// ---------------- 場景建構器 ----------------
function track3(v, t) {   // 位置關鍵幀 [[t, x, y, z], ...]，段內用平滑曲線
  if (t <= v[0][0]) return [v[0][1], v[0][2], v[0][3]];
  for (let i = 1; i < v.length; i++) {
    if (t <= v[i][0]) {
      const a = v[i - 1], b = v[i], e = ease((t - a[0]) / Math.max(1e-6, b[0] - a[0]));
      return [a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e, a[3] + (b[3] - a[3]) * e];
    }
  }
  const l = v[v.length - 1];
  return [l[1], l[2], l[3]];
}
function createScene(opts) {
  opts = opts || {};
  const S = { W: opts.W || 1920, H: opts.H || 1080, seed: opts.seed || 20261210, bricks: [], captions: [], outlines: [], cams: [], cursor: 0, nextId: 1 };
  S.at = function (t) { S.cursor = t; return S; };
  S.wait = function (dt) { S.cursor += dt; return S; };

  // 磚塊。enter: { type: 'arc', dur, from: [dx, dy, dz], arc } 從 from 沿弧線飛入並卡入；exit: { type: 'lift', dur, to } 抬起飛走。
  // move: [[t, x, y, z], ...] 位置關鍵幀；guide: [x, y, z] 畫一條虛線連回原位；bonds: [x, y, z] 每個凸點畫一條虛線連到目前位置（鍵線）；
  // bondsEnd: 鍵線只畫到這個時間（原子降回凸點之後）。text: 印在頂面的字；swapAt / color2: 在 swapAt 換色。
  S.brick = function (o) {
    o = o || {};
    const b = Object.assign({
      id: S.nextId++, x: 0, y: 0, z: 0, w: 2, d: 4, h: BRICK_H, color: '#c8281e', studs: true, text: null,
      t0: S.cursor, t1: Infinity, enter: { type: 'none' }, exit: { type: 'none' }, move: null, guide: null, bonds: null, bondsEnd: null, swapAt: null, color2: null
    }, o);
    if (b.text) for (const ch of b.text) if (HANZI_RE.test(ch) && !loadHanzi().chars[ch]) throw new Error('字元未烘焙：' + ch + '（先跑 node tools/bake-hanzi.js ' + b.text + '）');
    S.bricks.push(b);
    return b;
  };
  // 字幕：畫面下方的深色圓角條，白字，左邊一塊小積木。不受鏡頭影響。
  S.caption = function (str, o) {
    o = o || {};
    const q = Object.assign({ str: str, x: S.W / 2, y: S.H - 120, size: 52, icon: true, t0: S.cursor, t1: Infinity }, o);
    for (const ch of str) if (HANZI_RE.test(ch) && !loadHanzi().chars[ch]) throw new Error('字元未烘焙：' + ch + '（先跑 node tools/bake-hanzi.js ' + str + '）');
    S.captions.push(q);
    return q;
  };
  // 桌面上的虛線框：標出「一整塊」的位置，讓缺掉的部分看得出來
  S.outline = function (o) {
    const q = Object.assign({ x: 0, y: 0, w: 2, d: 4, t0: S.cursor, t1: Infinity }, o || {});
    S.outlines.push(q);
    return q;
  };
  // 鏡頭關鍵幀 [[t, cx, cy, zoom], ...]；不給就固定在原點、緩慢推近
  S.cam = function (keys) { S.cams = keys; return S; };
  S.finish = function () {
    // 磚塊不能互相穿透：穿透的兩塊在等距視角下可能互相遮擋成環，畫家演算法無解。
    // 只檢查「停在定位上」的時間：飛入與抬起離開的途中不算；有 move（拆解）的磚塊也不檢查。
    const rest0 = function (b) { return b.t0 + (b.enter.type === 'arc' ? b.enter.dur : 0); };
    const rest1 = function (b) { return isFinite(b.t1) ? b.t1 - (b.exit.type === 'lift' ? b.exit.dur : 0) : Infinity; };
    for (let i = 0; i < S.bricks.length; i++) for (let j = i + 1; j < S.bricks.length; j++) {
      const a = S.bricks[i], b = S.bricks[j], EPS = 1e-6;
      if (a.move || b.move) continue;
      if (rest0(a) >= rest1(b) - EPS || rest0(b) >= rest1(a) - EPS) continue;
      if (a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS && a.y < b.y + b.d - EPS && b.y < a.y + a.d - EPS && a.z < b.z + b.h - EPS && b.z < a.z + a.h - EPS) {
        throw new Error('磚塊互相穿透：#' + a.id + ' (' + a.x + ',' + a.y + ',' + a.z + ') 與 #' + b.id + ' (' + b.x + ',' + b.y + ',' + b.z + ')');
      }
    }
    let end = 0;
    for (const b of S.bricks) if (isFinite(b.t1)) end = Math.max(end, b.t1);
    for (const q of S.captions) end = Math.max(end, isFinite(q.t1) ? q.t1 : q.t0 + 1);
    S.DUR = end;
    return S;
  };
  return S;
}
function cameraAt(scene, t) {
  const k = scene.cams;
  if (!k || !k.length) return { x: 0, y: 0, zoom: 1 + 0.04 * Math.min(1, t / (scene.DUR || 1)) };
  if (t <= k[0][0]) return { x: k[0][1], y: k[0][2], zoom: k[0][3] };
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i][0]) {
      const a = k[i - 1], b = k[i], e = ease((t - a[0]) / Math.max(1e-6, b[0] - a[0]));
      return { x: a[1] + (b[1] - a[1]) * e, y: a[2] + (b[2] - a[2]) * e, zoom: a[3] + (b[3] - a[3]) * e };
    }
  }
  const l = k[k.length - 1];
  return { x: l[1], y: l[2], zoom: l[3] };
}

// ---------------- 磚塊在某一刻的狀態 ----------------
// 積木的動作以 STEP 跳格：同一格內的位置相同，鏡頭不跳格。
function brickState(b, t) {
  if (t < b.t0 || t >= b.t1) return null;
  const ts = Math.floor(t * STEP + 1e-6) / STEP;
  let x = b.x, y = b.y, z = b.z;
  if (b.move) { const v = track3(b.move, ts); x = v[0]; y = v[1]; z = v[2]; }
  const en = b.enter;
  let flying = false;   // 飛入與飛走的途中不算停在定位上，鍵線不畫
  if (en.type === 'arc') {
    const u = clamp((ts - b.t0) / en.dur, 0, 1);
    if (u < 1) {
      const e = easeOut(u), f = en.from || [0, 0, 12];
      x += f[0] * (1 - e); y += f[1] * (1 - e); z += f[2] * (1 - e) + Math.sin(Math.PI * u) * (en.arc || 0);
      flying = true;
    } else {
      const k = Math.round((ts - (b.t0 + en.dur)) * STEP);   // 卡入後的兩格回彈
      if (k === 0) z += 0.09; else if (k === 1) z += 0.03;
    }
  }
  const ex = b.exit;
  if (ex.type === 'lift') {
    const u = clamp((ts - (b.t1 - ex.dur)) / ex.dur, 0, 1);
    if (u > 0) { const e = u * u, f = ex.to || [0, 0, 12]; x += f[0] * e; y += f[1] * e; z += f[2] * e; flying = true; }
  }
  return { id: b.id, x: x, y: y, z: z, w: b.w, d: b.d, h: b.h, studs: b.studs, text: b.text, guide: b.guide, bonds: (b.bonds && !flying && (b.bondsEnd === null || ts < b.bondsEnd)) ? b.bonds : null,
    color: (b.swapAt !== null && ts >= b.swapAt) ? b.color2 : b.color };
}

// ---------------- 畫一塊磚 ----------------
function drawBrick(ctx, s, cam, W, H) {
  const u = PITCH * cam.zoom, k = cam.zoom;
  const x0 = s.x, y0 = s.y, z0 = s.z, x1 = s.x + s.w, y1 = s.y + s.d, z1 = s.z + s.h;
  const T00 = project(x0, y0, z1, cam, W, H), T10 = project(x1, y0, z1, cam, W, H), T01 = project(x0, y1, z1, cam, W, H), T11 = project(x1, y1, z1, cam, W, H);
  const B10 = project(x1, y0, z0, cam, W, H), B01 = project(x0, y1, z0, cam, W, H), B11 = project(x1, y1, z0, cam, W, H);
  // 左面（朝 +y）：中間亮度，上亮下暗
  let g = ctx.createLinearGradient(0, T01[1], 0, B11[1]);
  g.addColorStop(0, mix(s.color, SHADE.left * 1.03, 0.3)); g.addColorStop(1, mix(s.color, SHADE.left * 0.9, 0.5));
  poly(ctx, [T01, T11, B11, B01]); ctx.fillStyle = g; ctx.fill();
  // 右面（朝 +x）：最暗
  g = ctx.createLinearGradient(0, T10[1], 0, B11[1]);
  g.addColorStop(0, mix(s.color, SHADE.right * 1.03, 0.4)); g.addColorStop(1, mix(s.color, SHADE.right * 0.86, 0.6));
  poly(ctx, [T10, T11, B11, B10]); ctx.fillStyle = g; ctx.fill();
  // 頂面
  poly(ctx, [T00, T10, T11, T01]); ctx.fillStyle = mix(s.color, SHADE.top, 0); ctx.fill();
  // 頂面的柔光箱反光：一條斜向的亮帶
  ctx.save(); poly(ctx, [T00, T10, T11, T01]); ctx.clip();
  poly(ctx, [project(x0 + s.w * 0.18, y0, z1, cam, W, H), project(x0 + s.w * 0.46, y0, z1, cam, W, H), project(x0 + s.w * 0.46, y1, z1, cam, W, H), project(x0 + s.w * 0.18, y1, z1, cam, W, H)]);
  ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fill();
  ctx.restore();
  // 左面的柔光箱反光
  ctx.save(); poly(ctx, [T01, T11, B11, B01]); ctx.clip();
  poly(ctx, [project(x0 + s.w * 0.2, y1, z1, cam, W, H), project(x0 + s.w * 0.48, y1, z1, cam, W, H), project(x0 + s.w * 0.48, y1, z0, cam, W, H), project(x0 + s.w * 0.2, y1, z0, cam, W, H)]);
  ctx.fillStyle = 'rgba(255,255,255,0.09)'; ctx.fill();
  ctx.restore();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  // 倒角：頂面前緣的亮線
  ctx.strokeStyle = mix(s.color, 1.25, 0); ctx.globalAlpha = 0.55; ctx.lineWidth = 2.2 * k;
  ctx.beginPath(); ctx.moveTo(T01[0], T01[1]); ctx.lineTo(T11[0], T11[1]); ctx.lineTo(T10[0], T10[1]); ctx.stroke();
  // 中央垂直邊的暗線
  ctx.strokeStyle = mix(s.color, 0.5, 0.5); ctx.globalAlpha = 0.6; ctx.lineWidth = 1.4 * k;
  ctx.beginPath(); ctx.moveTo(T11[0], T11[1]); ctx.lineTo(B11[0], B11[1]); ctx.stroke();
  // 底緣的接觸暗邊（沒有它，磚塊會像貼上去的）
  ctx.strokeStyle = 'rgba(30,18,8,0.42)'; ctx.globalAlpha = 1; ctx.lineWidth = 2.6 * k;
  ctx.beginPath(); ctx.moveTo(B01[0], B01[1]); ctx.lineTo(B11[0], B11[1]); ctx.lineTo(B10[0], B10[1]); ctx.stroke();
  if (s.text) drawFaceText(ctx, s, cam, W, H);
  if (!s.studs) return;
  // 凸點
  const rx = STUD_R * u * SQ2, ry = rx / 2, sh = STUD_H * u * ZK;
  for (const q of studPositions(s)) {
    const c = project(x0 + q[0] + 0.5, y0 + q[1] + 0.5, z1, cam, W, H);
    const sg = ctx.createLinearGradient(c[0] - rx, 0, c[0] + rx, 0);
    sg.addColorStop(0, mix(s.color, SHADE.left, 0.2)); sg.addColorStop(1, mix(s.color, SHADE.right, 0.5));
    ctx.beginPath();
    ctx.moveTo(c[0] - rx, c[1]); ctx.lineTo(c[0] - rx, c[1] + sh);
    ctx.ellipse(c[0], c[1] + sh, rx, ry, 0, Math.PI, 0, true);
    ctx.lineTo(c[0] + rx, c[1]);
    ctx.ellipse(c[0], c[1], rx, ry, 0, 0, Math.PI, false);
    ctx.closePath(); ctx.fillStyle = sg; ctx.fill();
    ctx.beginPath(); ctx.ellipse(c[0], c[1], rx, ry, 0, 0, Math.PI * 2); ctx.fillStyle = mix(s.color, 1.04, 0); ctx.fill();
    ctx.beginPath(); ctx.ellipse(c[0], c[1], rx * 0.7, ry * 0.7, 0, Math.PI * 1.05, Math.PI * 1.55);
    ctx.strokeStyle = 'rgba(255,255,255,0.38)'; ctx.lineWidth = 1.6 * k; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(c[0], c[1] + sh, rx, ry, 0, Math.PI * 0.08, Math.PI * 0.92);
    ctx.strokeStyle = 'rgba(30,18,8,0.3)'; ctx.lineWidth = 1.5 * k; ctx.stroke();
  }
}
// 印在頂面的字：文字座標 (gx, gy) 沿 -y 方向讀（往右上），字的下方沿 +x（往右下）
function drawFaceText(ctx, s, cam, W, H) {
  let L = 0;
  for (const ch of s.text) L += HANZI_RE.test(ch) ? ADV_HAN : ADV_ASC;
  L -= 0.08;
  const em = Math.min((s.d - 0.5) / L, (s.w - 0.45) / 1.1);
  if (em < 0.06) return;
  const offX = (s.d - L * em) / 2, offY = (s.w - em) / 2, k = em * PITCH * cam.zoom;
  const base = project(s.x + offY, s.y + s.d - offX, s.z + s.h, cam, W, H);
  ctx.save();
  ctx.transform(k, -0.5 * k, k, 0.5 * k, base[0], base[1]);
  drawText(ctx, s.text, 0, 0, 1, lum(s.color) > 0.55 ? '#2a2118' : '#f6f4ee');
  ctx.restore();
}
function drawGuide(ctx, s, cam, W, H) {
  if (s.bonds) {   // 鍵線：每個凸點一條，從卡上去的位置連到目前位置
    const g = s.bonds;
    if (s.z - g[2] < STUD_H + 0.05) return;
    // 白色的鍵線加一道深色襯底：在紅、黑、藍、白的磚面上都看得到
    ctx.save(); ctx.setLineDash([6 * cam.zoom, 5 * cam.zoom]); ctx.lineCap = 'round';
    for (let pass = 0; pass < 2; pass++) {
      ctx.strokeStyle = pass ? '#fffaf0' : 'rgba(30,18,8,0.5)'; ctx.lineWidth = (pass ? 2.2 : 4.6) * cam.zoom;
      for (let i = 0; i < s.w; i++) for (let j = 0; j < s.d; j++) {
        const a = project(g[0] + i + 0.5, g[1] + j + 0.5, g[2] + STUD_H, cam, W, H), b = project(s.x + i + 0.5, s.y + j + 0.5, s.z, cam, W, H);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      }
    }
    ctx.restore();
    return;
  }
  if (!s.guide) return;
  const a = project(s.guide[0] + s.w / 2, s.guide[1] + s.d / 2, s.guide[2] + s.h / 2, cam, W, H);
  const b = project(s.x + s.w / 2, s.y + s.d / 2, s.z + s.h / 2, cam, W, H);
  if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 4) return;
  ctx.save(); ctx.setLineDash([7 * cam.zoom, 6 * cam.zoom]); ctx.strokeStyle = 'rgba(40,28,16,0.62)'; ctx.lineWidth = 2 * cam.zoom;
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.restore();
}
function drawIcon(ctx, cx, cy, s) {   // 字幕左邊的小積木
  const u = s / 2, pts = function (x, y, z) { return [cx + (x - y) * u, cy + ((x + y) * 0.5 - z) * u * 1.1]; };
  const T00 = pts(0, 0, 1), T10 = pts(2, 0, 1), T01 = pts(0, 1, 1), T11 = pts(2, 1, 1), B10 = pts(2, 0, 0), B01 = pts(0, 1, 0), B11 = pts(2, 1, 0);
  poly(ctx, [T01, T11, B11, B01]); ctx.fillStyle = mix('#f0c929', SHADE.left, 0.3); ctx.fill();
  poly(ctx, [T10, T11, B11, B10]); ctx.fillStyle = mix('#f0c929', SHADE.right, 0.4); ctx.fill();
  poly(ctx, [T00, T10, T11, T01]); ctx.fillStyle = '#f0c929'; ctx.fill();
  for (const q of [[0.5, 0.5], [1.5, 0.5]]) {
    const c = pts(q[0], q[1], 1.08);
    ctx.beginPath(); ctx.ellipse(c[0], c[1], u * 0.4, u * 0.2, 0, 0, Math.PI * 2); ctx.fillStyle = mix('#f0c929', 1.04, 0); ctx.fill();
  }
}
function drawCaption(ctx, q, t, W, H) {
  if (t < q.t0 || t >= q.t1) return;
  const k = Math.round((Math.floor(t * STEP + 1e-6) / STEP - q.t0) * STEP);   // 彈出：前一格略小
  const size = q.size * (k <= 0 ? 0.9 : 1);
  const tw = textWidth(q.str, size), padX = size * 0.6, padY = size * 0.34, iconW = q.icon ? size * 1.45 : 0;
  const w = tw + padX * 2 + iconW, h = size + padY * 2, x0 = q.x - w / 2, y0 = q.y - h / 2;
  ctx.save();
  rr(ctx, x0, y0, w, h, h * 0.42); ctx.fillStyle = 'rgba(18,20,26,0.62)'; ctx.fill();
  if (q.icon) drawIcon(ctx, x0 + padX + size * 0.45, q.y + size * 0.16, size * 0.62);
  drawText(ctx, q.str, x0 + padX + iconW, y0 + padY, size, '#ffffff');
  ctx.restore();
}

// ---------------- 算一幀 ----------------
const LAYERS = [];
function getLayer(i, W, H) { if (!LAYERS[i] || LAYERS[i].width !== W || LAYERS[i].height !== H) LAYERS[i] = createCanvas(W, H); return LAYERS[i]; }
function renderFrame(scene, t) {
  const W = scene.W, H = scene.H;
  const out = createCanvas(W, H), ctx = out.getContext('2d');
  const cam = cameraAt(scene, t);
  // 桌面：跟著鏡頭平移與縮放
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.scale(cam.zoom, cam.zoom); ctx.translate(-cam.x * PITCH, -cam.y * PITCH);
  ctx.fillStyle = ctx.createPattern(getTable(scene.seed), 'repeat');
  ctx.fillRect(-W * 2, -H * 2, W * 4, H * 4);
  ctx.restore();
  const states = [];
  for (const b of scene.bricks) { const s = brickState(b, t); if (s) states.push(s); }
  // 地面陰影：八個角沿光線投到桌面，取凸包。依高度分三層（越高的磚塊陰影越淡越糊），
  // 同一層先聯集再模糊，疊影不會變成兩倍黑。
  const layers = [getLayer(0, W, H), getLayer(1, W, H), getLayer(2, W, H)];
  for (const l of layers) { const c = l.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H); c.fillStyle = '#000'; }
  for (const s of states) {
    const pts = [];
    for (let i = 0; i < 8; i++) {
      const x = s.x + (i & 1 ? s.w : 0), y = s.y + (i & 2 ? s.d : 0), z = s.z + (i & 4 ? s.h : 0);
      pts.push(project(x + z * LIGHT.x, y + z * LIGHT.y, 0, cam, W, H));
    }
    const hz = s.z + s.h / 2, lc = layers[hz > 6 ? 2 : hz > 2.5 ? 1 : 0].getContext('2d');
    poly(lc, hull(pts)); lc.fill();
  }
  const SH = [[0.3, 5], [0.2, 10], [0.11, 18]];
  for (let i = 2; i >= 0; i--) {
    ctx.save(); ctx.filter = 'blur(' + (SH[i][1] * cam.zoom).toFixed(1) + 'px)'; ctx.globalAlpha = SH[i][0]; ctx.drawImage(layers[i], 0, 0); ctx.restore();
  }
  for (const o of scene.outlines) {
    if (t < o.t0 || t >= o.t1) continue;
    const pts = [project(o.x, o.y, 0, cam, W, H), project(o.x + o.w, o.y, 0, cam, W, H), project(o.x + o.w, o.y + o.d, 0, cam, W, H), project(o.x, o.y + o.d, 0, cam, W, H)];
    ctx.save(); poly(ctx, pts); ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill();
    ctx.setLineDash([9 * cam.zoom, 7 * cam.zoom]); ctx.strokeStyle = 'rgba(40,28,16,0.7)'; ctx.lineWidth = 2.4 * cam.zoom; ctx.stroke(); ctx.restore();
  }
  // 虛線（拆解線、鍵線）緊接在自己的磚塊之前畫：會蓋在下面的磚塊上，又被自己的磚塊擋住
  for (const s of sortBricks(states)) { drawGuide(ctx, s, cam, W, H); drawBrick(ctx, s, cam, W, H); }
  for (const q of scene.captions) drawCaption(ctx, q, t, W, H);
  // 暗角
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.55, W / 2, H / 2, H * 1.1);
  v.addColorStop(0, 'rgba(20,12,4,0)'); v.addColorStop(1, 'rgba(20,12,4,0.32)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  // 定格閃爍：每一格一點亮度差（很小，只是讓畫面不要像電腦輸出）
  const fl = h3(Math.floor(t * STEP + 1e-6), scene.seed, 77) - 0.5;
  ctx.fillStyle = fl < 0 ? 'rgba(0,0,0,' + (-fl * 0.05).toFixed(3) + ')' : 'rgba(255,255,255,' + (fl * 0.035).toFixed(3) + ')';
  ctx.fillRect(0, 0, W, H);
  return out;
}

module.exports = {
  createScene: createScene, renderFrame: renderFrame, loadHanzi: loadHanzi,
  project: project, sortBricks: sortBricks, brickState: brickState, studPositions: studPositions, textWidth: textWidth,
  PITCH: PITCH, ZK: ZK, BRICK_H: BRICK_H, PLATE_H: PLATE_H, STUD_R: STUD_R, STUD_H: STUD_H, STEP: STEP, LIGHT: LIGHT
};
