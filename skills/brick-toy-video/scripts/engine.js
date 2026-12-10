'use strict';
// 方塊世界風格引擎：等距 2.5D 的方塊模型（像 Minecraft 的等距渲染圖）。
// 設計原則：同一個 t 一定產生同一張畫（不使用 Math.random / Date.now）。
//
// 媒材模型：
//   方塊  單位立方體，貼 16×16 的像素材質或純色；頂、左、右三個可見面以明暗區分。
//   模型  一組方塊；只畫露在外面的面。
//   排序  整數格上的方塊依 (x, y, z) 的字典序畫就是正確的遮擋順序；角色與動物當成一個盒子插進去；
//         盒子與方塊相交時，頂面比較高的那一個畫在後面。
//   透明  水與玻璃是半透明方塊；solidWater 會先在透明方塊的範圍鋪一層天空色，雲不會從水裡透出來。
//   蓋起  方塊依序出現（12 fps 跳格），剛出現的兩格從上方落下。
//   光影  光從左前上方來：頂面最亮、左面次之、右面背光；被擋住的頂面與左面會變暗。
//   實體  人物與動物用小方塊（scale 0.125）做成；移動平滑，走路時上下跳動，腳下有一塊陰影。
//   鏡頭  正交投影，只能平移與縮放。
//   畫質  預設以 2 倍解析度作畫再縮回 1080p（ss: 2），斜邊才不會有鋸齒。
//
// 座標：x 往右下、y 往左下、z 往上，單位是方塊。模型的原點在最小角 (x, y, z)。
const { createCanvas, Path2D } = require('@napi-rs/canvas');
const fs = require('fs');
const path = require('path');

const U = 32;            // 一個方塊在 1080p 的像素（zoom 1）
const STEP = 12;         // 方塊出現的跳格頻率
const TEX = 16;          // 材質的邊長（像素）
const SHADE = [0, 0.18, 0.36];   // 頂、左、右三個面的變暗量
const SHADOW = [0.30, 0.20];     // 頂面、左面被擋住時額外的變暗量
const LIGHT = [-0.3, 0.5, 1];    // 從表面指向光源的方向
const FOOT = 0.2;        // 角色與動物腳下陰影的濃度
const HANZI_RE = /\p{Script=Han}/u;
const EPS = 1e-6;
// 三個可見面：o 是材質左上角在方塊內的位置，u 是材質往右、v 是材質往下的方向，n 是法線
const FACES = [
  { name: 'top', o: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1], shade: 0 },
  { name: 'left', o: [0, 1, 1], u: [1, 0, 0], v: [0, 0, -1], n: [0, 1, 0], shade: 1 },
  { name: 'right', o: [1, 1, 1], u: [0, -1, 0], v: [0, 0, -1], n: [1, 0, 0], shade: 2 }
];

// ---------------- 小工具 ----------------
function clamp(x, a, b) { return Math.min(b, Math.max(a, x)); }
function ease(u) { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }
function hash(n) {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x, 0x85ebca6b); x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
function isInt(v) { return Math.abs(v - Math.round(v)) < 1e-9; }
function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// ---------------- 中文筆順資料 ----------------
let HANZI = null, HANZI_TEST = null;
function loadHanzi() {
  if (HANZI_TEST) return HANZI_TEST;
  if (HANZI) return HANZI;
  let j = { chars: {} };
  try { j = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'hanzi.json'), 'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
  HANZI = { box: j.box || 1024, base: j.baseline || 900, chars: j.chars };
  return HANZI;
}
// 測試用：改用另一組筆順資料（傳 null 換回 data/hanzi.json）
function setHanzi(data) { HANZI_TEST = data ? { box: data.box || 1024, base: data.baseline || 900, chars: data.chars } : null; }

// ---------------- 內建字形：數字、符號與拉丁字母 ----------------
// 每個字形畫在 0..1 的方框裡（y 向下）、寬 0.62，用圓頭線條畫。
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
  '、': function (c) { c.moveTo(0.14, 0.72); c.lineTo(0.3, 0.9); },
  '，': function (c) { c.moveTo(0.18, 0.8); c.lineTo(0.14, 0.94); },
  '。': function (c) { c.ellipse(0.2, 0.82, 0.09, 0.09, 0, 0, Math.PI * 2); },
  '！': function (c) { c.moveTo(0.31, 0.1); c.lineTo(0.31, 0.62); c.moveTo(0.31, 0.86); c.lineTo(0.31, 0.87); },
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
const FULLWIDTH = '、，。！';   // 全形的標點，佔一個中文字的寬
function textWidth(str, size) {
  let w = 0;
  for (const ch of str) w += (HANZI_RE.test(ch) || FULLWIDTH.indexOf(ch) >= 0 ? ADV_HAN : ch === ' ' ? ADV_SPACE : ADV_ASC) * size;
  return w - 0.08 * size;
}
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
      x += (FULLWIDTH.indexOf(ch) >= 0 ? ADV_HAN : ADV_ASC) * size;
    } else x += ADV_SPACE * size;
  }
}

// ---------------- 投影 ----------------
// 世界座標 → 螢幕座標。鏡頭 (cam.x, cam.y) 是畫面中心對到的 (x - y) 與 ((x + y) / 2 - z)
function project(x, y, z, cam, W, H) {
  const u = U * cam.zoom;
  return [W / 2 + ((x - y) - cam.x) * u, H / 2 + ((x + y) * 0.5 - z - cam.y) * u];
}

// ---------------- 模型 ----------------
// 把模型整理成畫的順序（x、y、z 由小到大），並算出每個方塊出現與消失的時間。
function prepareModel(m, blocks) {
  if (m.cells) return m;
  const cells = [];
  m.vox.forEach(function (type, k) {
    const x = k % m.w, y = Math.floor(k / m.w) % m.d, z = Math.floor(k / (m.w * m.d));
    cells.push([x, m.flip ? m.d - 1 - y : y, z, type]);
  });
  cells.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]; });
  m.cells = cells;
  m.grid = new Map();
  cells.forEach(function (c, i) { m.grid.set(c[0] + c[1] * m.w + c[2] * m.w * m.d, i); });
  const n = cells.length;
  const rank = function (key) {
    const order = cells.map(function (c, i) { return [i, key(c)]; });
    order.sort(function (a, b) { return a[1] - b[1] || a[0] - b[0]; });
    return order;
  };
  if (m.build) {   // 蓋起：layers 由下而上；wave 從後角往前掃；top 由上而下
    const steps = Math.max(1, Math.round((m.build.to - m.build.from) * STEP));
    m.appear = [];
    if (m.build.order === 'wave') {   // 同一欄（同一個 x、y）的方塊同時出現，整欄一起落下
      const cols = new Map();
      cells.forEach(function (c) { cols.set(c[0] + c[1] * 4096, [c[0] + c[1], c[0] - c[1], c[0] + c[1] * 4096]); });
      const list = Array.from(cols.values()).sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; });
      const rankOf = new Map();
      list.forEach(function (c, r) { rankOf.set(c[2], r); });
      cells.forEach(function (c, i) { m.appear[i] = m.build.from + Math.floor(rankOf.get(c[0] + c[1] * 4096) / list.length * steps) / STEP; });
    } else {
      const order = rank(function (c) {
        if (m.build.order === 'top') return -c[2] * 1000 + c[0] + c[1];
        return c[2] * 1000 + c[0] + c[1];
      });
      order.forEach(function (o, r) { m.appear[o[0]] = m.build.from + Math.floor(r / n * steps) / STEP; });
    }
  }
  if (m.remove) {   // 拆除：預設由上而下；order: 'layers' 由下而上
    const order = rank(function (c) { return m.remove.order === 'layers' ? c[2] * 1000 + c[0] + c[1] : -c[2] * 1000 + c[0] + c[1]; });
    const steps = Math.max(1, Math.round((m.remove.to - m.remove.from) * STEP));
    m.vanish = [];
    order.forEach(function (o, r) { m.vanish[o[0]] = m.remove.from + Math.floor(r / n * steps) / STEP; });
  }
  m.cellsO = []; m.cellsT = [];
  cells.forEach(function (c, i) {
    const def = blocks[c[3]];
    if (!def) throw new Error('未知的方塊：' + c[3]);
    (def.alpha !== undefined && def.alpha < 1 ? m.cellsT : m.cellsO).push([c[0], c[1], c[2], c[3], i]);
  });
  return m;
}
function cellVisible(m, i, ts) { return !(m.appear && ts < m.appear[i]) && !(m.vanish && ts >= m.vanish[i]); }
// 剛出現、還在落下的方塊不算數：它下方的面要繼續畫，否則落下時的空隙會透出背景
function cellSettled(m, i, ts) { return !(m.appear && ts - m.appear[i] < 2 / STEP - 1e-6); }
// 這一刻要畫的面：每筆是 [x, y, z（含落下的位移）, 面, 方塊, 落定後的 z]。
// 不透明的先畫、透明的後畫；同一個模型之內依 x、y、z 由小到大。
function visibleFaces(scene, m, ts) {
  const out = [];
  for (let pass = 0; pass < 2; pass++) {
    const cells = pass ? m.cellsT : m.cellsO;
    for (let ci = 0; ci < cells.length; ci++) {
      const c = cells[ci], i = c[4];
      if (!cellVisible(m, i, ts)) continue;
      let dz = 0;
      if (m.appear) { const age = ts - m.appear[i]; if (age < 1 / STEP - 1e-6) dz = 0.4; else if (age < 2 / STEP - 1e-6) dz = 0.15; }
      for (let fi = 0; fi < 3; fi++) {
        const f = FACES[fi], nx = c[0] + f.n[0], ny = c[1] + f.n[1], nz = c[2] + f.n[2];
        if (nx >= 0 && ny >= 0 && nz >= 0 && nx < m.w && ny < m.d && nz < m.h) {
          const ni = m.grid.get(nx + ny * m.w + nz * m.w * m.d);
          if (ni !== undefined && cellVisible(m, ni, ts) && cellSettled(m, ni, ts)) {
            const nb = m.cells[ni][3], nd = scene.blocks[nb];
            if (nb === c[3] || nd.alpha === undefined || nd.alpha >= 1) continue;   // 被擋住：鄰居不透明，或同種透明方塊
          }
        }
        out.push([c[0], c[1], c[2] + dz, fi, c[3], c[2]]);
      }
    }
  }
  return out;
}
function track3(v, t) {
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
// 模型這一刻的位置。z 含走路的跳動，zb 是不含跳動的基準高度（腳下的陰影用）。
function modelState(m, t) {
  if (t < m.t0 || t >= m.t1) return null;
  let x = m.x, y = m.y, z = m.z, zb = m.z;
  const v = m.move;
  if (v && v.length) {
    if (t <= v[0][0]) { x = v[0][1]; y = v[0][2]; z = v[0][3]; zb = z; }
    else if (t >= v[v.length - 1][0]) { const l = v[v.length - 1]; x = l[1]; y = l[2]; z = l[3]; zb = z; }
    else for (let i = 1; i < v.length; i++) {
      if (t <= v[i][0]) {
        const a = v[i - 1], b = v[i], u = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
        const e = m.linear ? u : ease(u);
        x = a[1] + (b[1] - a[1]) * e; y = a[2] + (b[2] - a[2]) * e; zb = a[3] + (b[3] - a[3]) * e; z = zb;
        if (m.bob) {   // 走路時上下跳：每 hop 距離跳一次
          const dist = Math.hypot(b[1] - a[1], b[2] - a[2]);
          if (dist > 1e-6) z += m.bob * Math.abs(Math.sin(Math.PI * Math.max(1, Math.round(dist / m.hop)) * u));
        }
        break;
      }
    }
  }
  return { m: m, x: x, y: y, z: z, zb: zb };
}

// ---------------- 畫的順序 ----------------
// 整數格上的方塊：依 (x, y, z) 的字典序畫，後面的自然蓋住前面的。
// 角色與動物（以及位置不在整數格上的模型）：當成一個盒子，插在「第一個會擋住它的方塊」之前。
function cellKey(x, y, z) { return ((x + 512) * 1024 + (y + 512)) * 128 + (z + 64); }
// 盒子 a 是否整個落在盒子 b 的後面（x、y、z 任一軸都排在 b 之前）
function behind(ax0, ay0, az0, ax1, ay1, az1, bx0, by0, bz0, bx1, by1, bz1) {
  return ax1 <= bx0 + EPS || ay1 <= by0 + EPS || az1 <= bz0 + EPS;
}
// 兩個盒子投影到畫面後是否重疊。投影六邊形的邊只有三個方向，分離軸就是 x - y、x - z、y - z。
function hexOverlap(ax0, ay0, az0, ax1, ay1, az1, bx0, by0, bz0, bx1, by1, bz1) {
  return ax0 - ay1 < bx1 - by0 - EPS && bx0 - by1 < ax1 - ay0 - EPS &&
    ax0 - az1 < bx1 - bz0 - EPS && bx0 - bz1 < ax1 - az0 - EPS &&
    ay0 - az1 < by1 - bz0 - EPS && by0 - bz1 < ay1 - az0 - EPS;
}
// 回傳依繪製順序排好的清單：{ cell: { key, s, f, x, y, z } } 或 { box: 狀態 }。
// 盒子要畫在所有「擋住它的方塊」之前、所有「被它擋住的方塊」之後。字典序偶爾會讓這兩種方塊的順序相反
// （被擋住的方塊字典序反而比較大），這時把中間那一段方塊重新排一次。
function planDraw(scene, states, ts) {
  const cells = [], boxes = [];
  for (const s of states) {
    const m = s.m;
    if (m.scale === 1 && isInt(s.x) && isInt(s.y) && isInt(s.z)) {
      const faces = visibleFaces(scene, m, ts), bx = Math.round(s.x), by = Math.round(s.y), bz = Math.round(s.z);
      for (const f of faces) cells.push({ key: cellKey(bx + f[0], by + f[1], bz + f[5]), s: s, f: f, x: bx + f[0], y: by + f[1], z: bz + f[5] });
    } else {
      const k = m.scale;
      boxes.push({ s: s, id: m.id, x: s.x, y: s.y, z: s.zb, x1: s.x + m.w * k, y1: s.y + m.d * k, z1: s.zb + m.h * k, pos: Infinity, ip: -1, iq: Infinity, ground: false, rank: 0 });
    }
  }
  cells.sort(function (a, b) { return a.key - b.key; });
  // 這格與盒子的關係：1 = 在盒子後面而且畫面上重疊，2 = 在盒子前面而且重疊，0 = 其他
  const rel = function (c, b) {
    if (!hexOverlap(c.x, c.y, c.z, c.x + 1, c.y + 1, c.z + 1, b.x, b.y, b.z, b.x1, b.y1, b.z1)) return 0;
    if (c.x + 1 <= b.x + EPS || c.y + 1 <= b.y + EPS || c.z + 1 <= b.z + EPS) return 1;
    if (b.x1 <= c.x + EPS || b.y1 <= c.y + EPS || b.z1 <= c.z + EPS) return 2;
    // 兩個體積相交：沒有嚴格的前後。看重疊的地方誰的頂面、左面、右面比較靠鏡頭（先比頂面，再來左面、右面）
    const dz = c.z + 1 - b.z1, dy = c.y + 1 - b.y1, dx = c.x + 1 - b.x1;
    if (Math.abs(dz) > EPS) return dz > 0 ? 2 : 1;
    if (Math.abs(dy) > EPS) return dy > 0 ? 2 : 1;
    return dx > EPS ? 2 : 1;
  };
  // 把字典序在 [minQ, maxP] 之間的方塊重排成：被盒子擋住的全部排在擋住盒子的之前
  const reorder = function (b, maxP, minQ) {
    const uniq = new Map(), slots = [];
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c.key < minQ || c.key > maxP) continue;
      slots.push(i);
      if (!uniq.has(c.key)) uniq.set(c.key, { c: c, items: [], cls: rel(c, b) });
      uniq.get(c.key).items.push(c);
    }
    const iv = Array.from(uniq.values()).sort(function (p, q) { return p.c.key - q.c.key; }), n = iv.length;
    if (n < 2 || n > 600) return false;
    const adj = [], indeg = [], done = [];
    for (let i = 0; i < n; i++) { adj.push([]); indeg.push(0); done.push(false); }
    const edge = function (i, j) { adj[i].push(j); indeg[j]++; };
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const p = iv[i].c, q = iv[j].c;
      if (hexOverlap(p.x, p.y, p.z, p.x + 1, p.y + 1, p.z + 1, q.x, q.y, q.z, q.x + 1, q.y + 1, q.z + 1) &&
        (p.x + 1 <= q.x + EPS || p.y + 1 <= q.y + EPS || p.z + 1 <= q.z + EPS)) edge(i, j);   // p 在 q 後面
      if (iv[i].cls === 1 && iv[j].cls === 2) edge(i, j); else if (iv[i].cls === 2 && iv[j].cls === 1) edge(j, i);
    }
    const out = [];
    for (let k = 0; k < n; k++) {
      let best = -1;
      for (let i = 0; i < n; i++) if (!done[i] && indeg[i] === 0 && (best < 0 || iv[i].c.key < iv[best].c.key)) best = i;
      if (best < 0) for (let i = 0; i < n; i++) if (!done[i] && (best < 0 || iv[i].c.key < iv[best].c.key)) best = i;   // 成環：取字典序最小的硬放
      done[best] = true; out.push(iv[best]);
      for (const j of adj[best]) indeg[j]--;
    }
    let k = 0;
    for (const u of out) for (const it of u.items) cells[slots[k++]] = it;   // 同一格的各個面排在一起
    return true;
  };
  for (let pass = 0; pass < 2; pass++) {
    for (const b of boxes) {
      let maxP = -Infinity, minQ = Infinity, ip = -1, iq = Infinity, ground = false;   // ip = 最後一個被盒子擋住的方塊，iq = 第一個擋住盒子的方塊（陣列位置）
      for (let i = 0; i < cells.length; i++) {
        const c = cells[i], r = rel(c, b);
        if (r === 1) { if (c.key > maxP) maxP = c.key; if (i > ip) ip = i; }
        else if (r === 2) { if (c.key < minQ) minQ = c.key; if (i < iq) iq = i; }
        if (c.z + 1 <= b.z + EPS && c.z + 1 > b.z - 0.01 && c.x < b.x1 && c.x + 1 > b.x && c.y < b.y1 && c.y + 1 > b.y) ground = true;   // 腳下有沒有方塊
      }
      if (pass === 0) { if (maxP >= minQ) reorder(b, maxP, minQ); }
      else { b.ip = ip; b.iq = iq; b.ground = ground; b.s.ground = ground; }
    }
  }
  // 盒子之間：後面而且重疊的要先畫。從最前面的盒子開始往後排：每個盒子插在自己的第一個擋住它的方塊之前，
  // 但不晚於任何一個排在它前面的盒子。三個盒子互相擋住時取編號最小的硬放。
  const nb = boxes.length, succ = [], outdeg = [], limit = [], done = [];
  for (let i = 0; i < nb; i++) { succ.push([]); outdeg.push(0); limit.push(Infinity); done.push(false); }
  for (let i = 0; i < nb; i++) for (let j = i + 1; j < nb; j++) {
    const A = boxes[i], B = boxes[j];
    if (!hexOverlap(A.x, A.y, A.z, A.x1, A.y1, A.z1, B.x, B.y, B.z, B.x1, B.y1, B.z1)) continue;
    if (behind(B.x, B.y, B.z, B.x1, B.y1, B.z1, A.x, A.y, A.z, A.x1, A.y1, A.z1)) { succ[j].push(i); outdeg[j]++; }
    else if (behind(A.x, A.y, A.z, A.x1, A.y1, A.z1, B.x, B.y, B.z, B.x1, B.y1, B.z1)) { succ[i].push(j); outdeg[i]++; }
  }
  for (let k = nb - 1; k >= 0; k--) {
    let best = -1;
    for (let i = 0; i < nb; i++) if (!done[i] && outdeg[i] === 0 && (best < 0 || boxes[i].id < boxes[best].id)) best = i;
    if (best < 0) for (let i = 0; i < nb; i++) if (!done[i] && (best < 0 || boxes[i].id < boxes[best].id)) best = i;
    done[best] = true; boxes[best].rank = k;
    const b = boxes[best];
    b.pos = Math.max(Math.min(b.iq, limit[best]), b.ip + 1);
    for (const j of succ[best]) { outdeg[j]--; if (b.pos < limit[j]) limit[j] = b.pos; }
  }
  boxes.sort(function (a, b) { return a.pos - b.pos || a.rank - b.rank; });
  const order = [];
  let bi = 0;
  for (let ci = 0; ci < cells.length; ci++) {
    while (bi < boxes.length && boxes[bi].pos <= ci) order.push({ box: boxes[bi++].s });
    order.push({ cell: cells[ci] });
  }
  while (bi < boxes.length) order.push({ box: boxes[bi++].s });
  return order;
}

// ---------------- 材質 ----------------
function getFace(scene, type, fi, shadow) {
  const f = FACES[fi], kind = fi === 0 ? 'top' : 'side';
  const key = type + '|' + kind + '|' + f.shade + '|' + (shadow ? 1 : 0);
  let c = scene.texCache[key];
  if (c) return c;
  const def = scene.blocks[type];
  c = createCanvas(TEX, TEX);
  const x = c.getContext('2d');
  const fn = def.tex && (def.tex[kind] || def.tex.side);
  if (fn) fn(x);
  else {
    const col = def.color;
    x.fillStyle = Array.isArray(col) ? 'rgb(' + col[0] + ',' + col[1] + ',' + col[2] + ')' : col;
    x.fillRect(0, 0, TEX, TEX);
  }
  const dark = SHADE[f.shade] + (shadow ? SHADOW[fi === 0 ? 0 : 1] : 0);
  if (dark > 0) { x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(8,16,44,' + dark + ')'; x.fillRect(0, 0, TEX, TEX); }
  scene.texCache[key] = c;
  const d = x.getImageData(0, 0, TEX, TEX).data;
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
  scene.avgCache[key] = 'rgb(' + Math.round(r * 4 / d.length) + ',' + Math.round(g * 4 / d.length) + ',' + Math.round(b * 4 / d.length) + ')';
  return c;
}

// ---------------- 畫 ----------------
// 從面上的一點沿光線方向前進，被不透明方塊擋住就在陰影裡
function inShadow(grid, top, fx, fy, fz) {
  for (let t = 0.125; fz + t < top; t += 0.125) {
    if (grid.has(cellKey(Math.floor(fx + LIGHT[0] * t), Math.floor(fy + LIGHT[1] * t), Math.floor(fz + t)))) return true;
  }
  return false;
}
function drawFace(ctx, scene, type, fi, shadow, O, Ou, Ov, ss) {
  const tex = getFace(scene, type, fi, shadow), al = scene.blocks[type].alpha;
  if (al === undefined || al >= 1) {   // 先鋪一層平均色並向外多畫 0.4 px：相鄰面之間的抗鋸齒邊緣才不會透出背景
    const Qx = Ou[0] + Ov[0] - O[0], Qy = Ou[1] + Ov[1] - O[1], cx = (O[0] + Qx) / 2, cy = (O[1] + Qy) / 2, e = 0.4;
    const out = function (px, py) { const dx = px - cx, dy = py - cy, l = Math.hypot(dx, dy) || 1; return [px + dx / l * e, py + dy / l * e]; };
    const a = out(O[0], O[1]), b = out(Ou[0], Ou[1]), c = out(Qx, Qy), d = out(Ov[0], Ov[1]);
    ctx.setTransform(ss, 0, 0, ss, 0, 0);
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.closePath();
    ctx.fillStyle = scene.avgCache[type + '|' + (fi === 0 ? 'top' : 'side') + '|' + FACES[fi].shade + '|' + (shadow ? 1 : 0)]; ctx.fill();
  }
  ctx.setTransform(ss * (Ou[0] - O[0]) / TEX, ss * (Ou[1] - O[1]) / TEX, ss * (Ov[0] - O[0]) / TEX, ss * (Ov[1] - O[1]) / TEX, ss * O[0], ss * O[1]);
  ctx.drawImage(tex, 0, 0);
}
function drawCell(ctx, scene, c, cam, W, H, ss, grid, top) {
  const s = c.s, f = c.f, F = FACES[f[3]];
  const wx = s.x + f[0], wy = s.y + f[1], wz = s.z + f[2];
  const O = project(wx + F.o[0], wy + F.o[1], wz + F.o[2], cam, W, H);
  const Ou = project(wx + F.o[0] + F.u[0], wy + F.o[1] + F.u[1], wz + F.o[2] + F.u[2], cam, W, H);
  const Ov = project(wx + F.o[0] + F.v[0], wy + F.o[1] + F.v[1], wz + F.o[2] + F.v[2], cam, W, H);
  let shadow = 0;
  if (f[3] < 2 && grid.size) {   // 右面本來就背光，只有頂面與左面要查
    const cx = c.x, cy = c.y, cz = c.z;
    const fx = cx + 0.5, fy = f[3] === 0 ? cy + 0.5 : cy + 1.01, fz = f[3] === 0 ? cz + 1.01 : cz + 0.5;
    if (inShadow(grid, top, fx, fy, fz)) shadow = 1;
  }
  drawFace(ctx, scene, f[4], f[3], shadow, O, Ou, Ov, ss);
}
function drawBox(ctx, scene, s, ts, cam, W, H, ss) {
  const m = s.m, k = m.scale;
  const p0 = project(s.x, s.y + m.d * k, s.z + m.h * k, cam, W, H), p1 = project(s.x + m.w * k, s.y, s.z, cam, W, H), p2 = project(s.x + m.w * k, s.y + m.d * k, s.z + m.h * k, cam, W, H);
  const u = U * cam.zoom * k;
  if (p2[0] + u < 0 || p0[0] - u > W || p1[1] + u < 0 || p0[1] - u > H) return;   // 整個模型在畫面外
  if (m.foot && s.ground) {   // 腳下的陰影（腳下有方塊才畫）
    const a = project(s.x, s.y, s.zb, cam, W, H), b = project(s.x + m.w * k, s.y, s.zb, cam, W, H), c = project(s.x + m.w * k, s.y + m.d * k, s.zb, cam, W, H), d = project(s.x, s.y + m.d * k, s.zb, cam, W, H);
    ctx.setTransform(ss, 0, 0, ss, 0, 0);
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.closePath();
    ctx.fillStyle = 'rgba(8,16,44,' + FOOT + ')'; ctx.fill();
  }
  const faces = visibleFaces(scene, m, ts);
  for (let i = 0; i < faces.length; i++) {
    const f = faces[i], F = FACES[f[3]];
    const wx = s.x + f[0] * k, wy = s.y + f[1] * k, wz = s.z + f[2] * k;
    const O = project(wx + F.o[0] * k, wy + F.o[1] * k, wz + F.o[2] * k, cam, W, H);
    const Ou = project(wx + (F.o[0] + F.u[0]) * k, wy + (F.o[1] + F.u[1]) * k, wz + (F.o[2] + F.u[2]) * k, cam, W, H);
    const Ov = project(wx + (F.o[0] + F.v[0]) * k, wy + (F.o[1] + F.v[1]) * k, wz + (F.o[2] + F.v[2]) * k, cam, W, H);
    drawFace(ctx, scene, f[4], f[3], 0, O, Ou, Ov, ss);
  }
}
function drawIcon(ctx, cx, cy, s) {   // 字幕左邊的小草方塊
  const u = s / 2, pts = function (x, y, z) { return [cx + (x - y) * u, cy + ((x + y) * 0.5 - z) * u]; };
  const T00 = pts(0, 0, 1), T10 = pts(1, 0, 1), T01 = pts(0, 1, 1), T11 = pts(1, 1, 1), B10 = pts(1, 0, 0), B01 = pts(0, 1, 0), B11 = pts(1, 1, 0);
  ctx.beginPath(); ctx.moveTo(T01[0], T01[1]); ctx.lineTo(T11[0], T11[1]); ctx.lineTo(B11[0], B11[1]); ctx.lineTo(B01[0], B01[1]); ctx.closePath(); ctx.fillStyle = '#86603f'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(T10[0], T10[1]); ctx.lineTo(T11[0], T11[1]); ctx.lineTo(B11[0], B11[1]); ctx.lineTo(B10[0], B10[1]); ctx.closePath(); ctx.fillStyle = '#5e422c'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(T00[0], T00[1]); ctx.lineTo(T10[0], T10[1]); ctx.lineTo(T11[0], T11[1]); ctx.lineTo(T01[0], T01[1]); ctx.closePath(); ctx.fillStyle = '#68a83e'; ctx.fill();
}
function drawCaption(ctx, q, t, W, H) {
  if (t < q.t0 || t >= q.t1) return;
  const k = Math.round((Math.floor(t * STEP + 1e-6) / STEP - q.t0) * STEP);
  const size = q.size * (k <= 0 ? 0.9 : 1);
  const tw = textWidth(q.str, size), padX = size * 0.6, padY = size * 0.34, iconW = q.icon ? size * 1.3 : 0;
  const w = tw + padX * 2 + iconW, h = size + padY * 2, x0 = q.x - w / 2, y0 = q.y - h / 2;
  ctx.save();
  rr(ctx, x0, y0, w, h, h * 0.42); ctx.fillStyle = 'rgba(18,20,26,0.62)'; ctx.fill();
  if (q.icon) drawIcon(ctx, x0 + padX + size * 0.4, q.y + size * 0.22, size * 0.6);
  drawText(ctx, q.str, x0 + padX + iconW, y0 + padY, size, '#ffffff');
  ctx.restore();
}
const CLOUD_SHAPES = [
  ['.XX.XX.', 'XXXXXXX', '.XXXXX.'],
  ['..XXX..', '.XXXXX.', 'XXXXXXX'],
  ['XXX..XX', 'XXXXXXX', '.XXXXX.'],
  ['.XXXX.', 'XXXXXXX']
];
function drawClouds(ctx, scene, t, W) {   // 遠方的方塊雲，緩慢飄過
  for (const c of scene.clouds) {
    const span = W + 300, x = Math.round((c.x + t * c.v) % span);
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    for (const r of c.rects) ctx.fillRect(x + r[0], c.y + r[1], r[2], r[3]);
    ctx.fillStyle = 'rgba(198,216,240,0.88)';
    for (const r of c.rects) if (r[4]) ctx.fillRect(x + r[0], c.y + r[1] + r[3] - 5, r[2], 5);
  }
}
function makeClouds(seed) {
  const out = [], base = [70, 520, 1010, 1440], ys = [64, 150, 96, 210];
  for (let i = 0; i < 4; i++) {
    const shape = CLOUD_SHAPES[i % CLOUD_SHAPES.length], rects = [];
    shape.forEach(function (row, r) { for (let x = 0; x < row.length; x++) if (row[x] === 'X') rects.push([x * 30, r * 16, 30, 16, r === shape.length - 1]); });
    out.push({ x: base[i] + Math.floor(hash(seed + i) * 60), y: ys[i], v: 4 + hash(seed + i * 3) * 3, rects: rects });
  }
  return out;
}
function cameraAt(scene, t) {
  const k = scene.cams;
  if (!k || !k.length) return scene.fitCam || (scene.fitCam = fitCamera(scene));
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
// 沒有指定鏡頭時：把所有方塊（含移動路線）投影後的實際範圍框進畫面；
// 縮放取 0.25 的倍數，讓材質像素落在整數上；下方留 12% 給字幕。
function fitCamera(scene) {
  let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
  const acc = function (x0, y0, z0, x1, y1, z1) {
    for (let i = 0; i < 8; i++) {
      const x = i & 1 ? x1 : x0, y = i & 2 ? y1 : y0, z = i & 4 ? z1 : z0, sx = x - y, sy = (x + y) * 0.5 - z;
      if (sx < a) a = sx; if (sx > b) b = sx; if (sy < c) c = sy; if (sy > d) d = sy;
    }
  };
  for (const m of scene.models) {
    prepareModel(m, scene.blocks);
    const k = m.scale, pts = [[0, m.x, m.y, m.z]].concat(m.move || []);
    for (const p of pts) for (const cell of m.cells) acc(p[1] + cell[0] * k, p[2] + cell[1] * k, p[3] + cell[2] * k, p[1] + (cell[0] + 1) * k, p[2] + (cell[1] + 1) * k, p[3] + (cell[2] + 1) * k);
  }
  if (!isFinite(a)) return { x: 0, y: 0, zoom: 1 };
  const zoom = Math.max(0.25, Math.floor(Math.min(scene.W * 0.9 / ((b - a) * U), scene.H * 0.84 / ((d - c) * U)) * 4) / 4);
  const cx = (a + b) / 2, cy = (c + d) / 2 + scene.H * 0.04 / (U * zoom);
  return { x: Math.round(cx * 16) / 16, y: Math.round(cy * 16) / 16, zoom: zoom };
}
let LAYER = null, OUT = null;
function renderFrame(scene, t) {
  const W = scene.W, H = scene.H, ss = scene.ss;
  if (!LAYER || LAYER.width !== W * ss || LAYER.height !== H * ss) LAYER = createCanvas(W * ss, H * ss);
  if (!OUT || OUT.width !== W || OUT.height !== H) OUT = createCanvas(W, H);
  const ctx = LAYER.getContext('2d');
  ctx.setTransform(ss, 0, 0, ss, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, scene.sky[0]); sky.addColorStop(1, scene.sky[1]);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  const cam = cameraAt(scene, t), ts = Math.floor(t * STEP + 1e-6) / STEP;
  drawClouds(ctx, scene, t, W);
  const states = [];
  for (const m of scene.models) { prepareModel(m, scene.blocks); const s = modelState(m, t); if (s) states.push(s); }
  const order = planDraw(scene, states, ts);
  if (scene.solidWater) {   // 透明方塊的範圍先鋪一層天空色：雲不會從水裡透出來
    ctx.fillStyle = sky; ctx.strokeStyle = sky; ctx.lineWidth = 1.5;
    for (const it of order) {
      if (!it.cell) continue;
      const def = scene.blocks[it.cell.f[4]];
      if (def.alpha === undefined || def.alpha >= 1) continue;
      const c = it.cell, f = c.f, F = FACES[f[3]], wx = c.s.x + f[0], wy = c.s.y + f[1], wz = c.s.z + f[2];
      const O = project(wx + F.o[0], wy + F.o[1], wz + F.o[2], cam, W, H);
      const Ou = project(wx + F.o[0] + F.u[0], wy + F.o[1] + F.u[1], wz + F.o[2] + F.u[2], cam, W, H);
      const Ov = project(wx + F.o[0] + F.v[0], wy + F.o[1] + F.v[1], wz + F.o[2] + F.v[2], cam, W, H);
      ctx.beginPath(); ctx.moveTo(O[0], O[1]); ctx.lineTo(Ou[0], Ou[1]); ctx.lineTo(Ou[0] + Ov[0] - O[0], Ou[1] + Ov[1] - O[1]); ctx.lineTo(Ov[0], Ov[1]); ctx.closePath();
      ctx.fill(); ctx.stroke();
    }
  }
  const grid = new Set();
  let top = -Infinity;
  for (const it of order) {   // 會擋光的方塊
    if (!it.cell) continue;
    const def = scene.blocks[it.cell.f[4]];
    if (def.alpha === undefined || def.alpha >= 1) grid.add(it.cell.key);
    top = Math.max(top, it.cell.z + it.cell.s.m.h);
  }
  ctx.imageSmoothingEnabled = false;
  for (const it of order) {
    if (it.cell) drawCell(ctx, scene, it.cell, cam, W, H, ss, grid, top);
    else drawBox(ctx, scene, it.box, ts, cam, W, H, ss);
  }
  ctx.setTransform(ss, 0, 0, ss, 0, 0);
  for (const q of scene.captions) drawCaption(ctx, q, t, W, H);
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.6, W / 2, H / 2, H * 1.15);
  v.addColorStop(0, 'rgba(10,20,40,0)'); v.addColorStop(1, 'rgba(10,20,40,0.22)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  if (ss === 1) return LAYER;
  const octx = OUT.getContext('2d');
  octx.imageSmoothingEnabled = true; octx.imageSmoothingQuality = 'low';   // 2 倍縮小時，雙線性取樣點正好落在 2×2 的中心，等於平均
  octx.drawImage(LAYER, 0, 0, W, H);
  return OUT;
}

// ---------------- 場景建構器 ----------------
function createScene(opts) {
  opts = opts || {};
  const W = opts.W || 1920, H = opts.H || 1080, seed = opts.seed || 20261210;
  const S = { W: W, H: H, seed: seed, ss: opts.ss === undefined ? 2 : opts.ss, blocks: opts.blocks || {}, sky: opts.sky || ['#9fd0fb', '#e9f6ff'], solidWater: !!opts.solidWater,
    clouds: opts.clouds === false ? [] : makeClouds(seed), models: [], captions: [], cams: [], cursor: 0, nextId: 1, texCache: {}, avgCache: {}, fitCam: null };
  S.at = function (t) { S.cursor = t; return S; };
  S.wait = function (dt) { S.cursor += dt; return S; };
  // 模型。build: { from, to, order } 依序蓋起；remove: { from, to, order } 拆掉（預設由上而下，order: 'layers' 由下而上）；
  // move: [[t, x, y, z], ...] 位置關鍵幀；bob / hop: 走路時的跳動高度與每一步的距離；flip: 左右鏡像；
  // foot: 腳下畫一塊陰影（預設：小於一格的模型才有）。
  S.model = function (o) {
    o = o || {};
    const m = Object.assign({ id: S.nextId++, x: 0, y: 0, z: 0, scale: 1, t0: S.cursor, t1: Infinity, build: null, remove: null, move: null,
      bob: 0, hop: 0.5, linear: false, flip: false }, o);
    if (!m.vox || !m.w || !m.d || !m.h) throw new Error('模型需要 vox 與尺寸 w、d、h');
    if (m.foot === undefined) m.foot = m.scale < 1;
    S.models.push(m);
    return m;
  };
  S.caption = function (str, o) {
    o = o || {};
    const q = Object.assign({ str: str, x: S.W / 2, y: S.H - 100, size: 52, icon: true, t0: S.cursor, t1: Infinity }, o);
    for (const ch of str) if (HANZI_RE.test(ch) && !loadHanzi().chars[ch]) throw new Error('字元未烘焙：' + ch + '（先跑 node tools/bake-hanzi.js ' + str + '）');
    S.captions.push(q);
    return q;
  };
  S.cam = function (keys) { S.cams = keys; return S; };
  S.finish = function () {
    // 整數格上的模型不能在同一時間佔同一格；同一格可以由不同模型先後佔用（置換：舊的 remove、新的 build，時間不重疊）
    const taken = new Map();
    for (const m of S.models) {
      if (m.scale !== 1 || m.move || !isInt(m.x) || !isInt(m.y) || !isInt(m.z)) continue;
      prepareModel(m, S.blocks);
      for (let i = 0; i < m.cells.length; i++) {
        const c = m.cells[i], k = cellKey(m.x + c[0], m.y + c[1], m.z + c[2]);
        const from = m.appear ? m.appear[i] : -Infinity, to = m.vanish ? m.vanish[i] : Infinity;
        const list = taken.get(k);
        if (list) for (const o of list) if (from < o[1] && o[0] < to) throw new Error('模型互相穿透：#' + o[2] + ' 與 #' + m.id + ' 在同一時間佔了 (' + (m.x + c[0]) + ', ' + (m.y + c[1]) + ', ' + (m.z + c[2]) + ')');
        if (list) list.push([from, to, m.id]); else taken.set(k, [[from, to, m.id]]);
      }
    }
    let end = 0;
    for (const m of S.models) {
      if (isFinite(m.t1)) end = Math.max(end, m.t1);
      if (m.build) end = Math.max(end, m.build.to);
      if (m.remove) end = Math.max(end, m.remove.to);
      if (m.move && m.move.length) end = Math.max(end, m.move[m.move.length - 1][0]);
    }
    for (const q of S.captions) end = Math.max(end, isFinite(q.t1) ? q.t1 : q.t0 + 1);
    S.DUR = end;
    S.fitCam = fitCamera(S);
    return S;
  };
  return S;
}

module.exports = {
  createScene: createScene, renderFrame: renderFrame, loadHanzi: loadHanzi, setHanzi: setHanzi,
  project: project, prepareModel: prepareModel, visibleFaces: visibleFaces, modelState: modelState, planDraw: planDraw,
  cellKey: cellKey, hexOverlap: hexOverlap, textWidth: textWidth, fitCamera: fitCamera,
  U: U, STEP: STEP, TEX: TEX, FACES: FACES, LIGHT: LIGHT
};
