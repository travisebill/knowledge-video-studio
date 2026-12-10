'use strict';
// 皮影通用造型工具：寫任何題材的偶都會用到的函式。
// 座標：原點在腳底（地面），y 向上為負；人物與動物朝右，要朝左用 flip()。
// 走動：walk = [開始, 停下, 再走, 結束]，四肢在這兩段時間裡擺動。

const RED = '#b3261e', AMBER = '#d98a1a', GREEN = '#1f6f4a', INDIGO = '#27477a', BROWN = '#7a4a1c', SLATE = '#6f8aa3';
const SKIN = '#f2d6ab', DARK = '#3a2414', TAN = '#d9a868', CREAM = '#ecd3a2', INK = 'rgba(52,26,8,0.88)';

function shadeHex(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * f), g = Math.round(((n >> 8) & 255) * f), b = Math.round((n & 255) * f);
  return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
}

// 兩端圓頭的肢體多邊形
function limb(a, b, r0, r1) {
  const d = Math.atan2(b[1] - a[1], b[0] - a[0]), pts = [];
  for (let i = 0; i <= 8; i++) { const t = d + Math.PI / 2 + Math.PI * i / 8; pts.push([a[0] + r0 * Math.cos(t), a[1] + r0 * Math.sin(t)]); }
  for (let i = 0; i <= 8; i++) { const t = d - Math.PI / 2 + Math.PI * i / 8; pts.push([b[0] + r1 * Math.cos(t), b[1] + r1 * Math.sin(t)]); }
  return pts;
}

// 通過各控制點中點的平滑封閉曲線
function blob(ctx, pts) {
  const n = pts.length, last = pts[n - 1], first = pts[0];
  ctx.moveTo((last[0] + first[0]) / 2, (last[1] + first[1]) / 2);
  for (let i = 0; i < n; i++) {
    const p = pts[i], q = pts[(i + 1) % n];
    ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
  }
  ctx.closePath();
}

// 多邊形
function poly(ctx, pts) {
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}
// 逆時針的拱門：和順時針的外框放在同一個 path 裡，填色時會被挖掉
function arch(ctx, x0, x1, yTop, yBase) {
  const r = (x1 - x0) / 2;
  ctx.moveTo(x0, yBase); ctx.lineTo(x1, yBase); ctx.lineTo(x1, yTop + r);
  ctx.arc(x0 + r, yTop + r, r, 0, Math.PI, true);
  ctx.lineTo(x0, yBase); ctx.closePath();
}
function rectHole(ctx, x0, y0, x1, y1) {
  ctx.moveTo(x0, y0); ctx.lineTo(x0, y1); ctx.lineTo(x1, y1); ctx.lineTo(x1, y0); ctx.closePath();
}
// 順時針的圓頂
function dome(ctx, cx, yBase, rx, ry) {
  ctx.moveTo(cx - rx, yBase);
  ctx.ellipse(cx, yBase, rx, ry, 0, Math.PI, Math.PI * 2, false);
  ctx.closePath();
}
// 沿二次曲線的帶子（脖子）
function ribbon(p0, p1, p2, w0, w1, n) {
  const L = [], R = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), c = u * u;
    const x = a * p0[0] + b * p1[0] + c * p2[0], y = a * p0[1] + b * p1[1] + c * p2[1];
    const dx = 2 * (1 - u) * (p1[0] - p0[0]) + 2 * u * (p2[0] - p1[0]), dy = 2 * (1 - u) * (p1[1] - p0[1]) + 2 * u * (p2[1] - p1[1]);
    const d = Math.hypot(dx, dy) || 1, w = (w0 + (w1 - w0) * u) / 2;
    L.push([x - dy / d * w, y + dx / d * w]); R.push([x + dy / d * w, y - dx / d * w]);
  }
  return L.concat(R.reverse());
}

// 關節擺動的關鍵幀：a 到 b 之間以週期 T 擺動，兩端各用 0.3 秒回到 0
//   knee = true 時只在腿往前擺的半個週期彎曲（腳抬起來）
function swing(a, b, T, phase, amp, knee) {
  const out = [], step = 0.08;
  for (let t = a - 0.4; t <= b + 1e-6; t += step) {
    const u = 2 * Math.PI * (t - a) / T + phase;
    const e = Math.min(1, Math.max(0, (t - a) / 0.3)) * Math.min(1, Math.max(0, (b - t) / 0.3));
    const v = knee ? amp * e * Math.max(0, -Math.cos(u)) : amp * e * Math.sin(u);
    out.push([+t.toFixed(3), +v.toFixed(4)]);
  }
  return out;
}
// 走動的兩段：若中間停的時間很短就當成連續走
function walkTracks(w, T, phase, amp, knee) {
  if (!w) return 0;
  if (w[1] >= w[3] - 0.01) return swing(w[0], w[1], T, phase, amp, knee);   // 走完就停住
  if (w[2] - w[1] < 0.8) return swing(w[0], w[3], T, phase, amp, knee);     // 中間沒有停
  return swing(w[0], w[1], T, phase, amp, knee).concat(swing(w[2], w[3], T, phase, amp, knee));
}

// 行進的位置關鍵幀：從 t0 走到 tA，停到 tB，再走到 t1；走動時身體隨步伐起伏
function go(x, y, w, v, T, bob) {
  const out = [], step = 0.1;
  for (let t = w[0]; t <= w[3] + 1e-6; t += step) {
    const again = w[2] > w[1];   // 停下之後還會再走嗎（w[2] == w[1] 表示走完就停住）
    const d = v * (Math.max(0, Math.min(t, w[1]) - w[0]) + (again ? Math.max(0, Math.min(t, w[3]) - w[2]) : 0));
    const e = Math.min(1, Math.max(0, (t - w[0]) / 0.3)) * Math.min(1, Math.max(0, (w[1] - t) / 0.3))
      + (again ? Math.min(1, Math.max(0, (t - w[2]) / 0.3)) * Math.min(1, Math.max(0, (w[3] - t) / 0.3)) : 0);
    const b = (bob || 0) * Math.min(1, e) * Math.abs(Math.sin(Math.PI * (t - w[0]) / T));
    out.push([+t.toFixed(3), +(x + d).toFixed(2), +(y - b).toFixed(2)]);
  }
  return out;
}

function negate(a) { return Array.isArray(a) ? a.map(function (k) { return [k[0], -k[1]]; }) : -a; }

/* ---------------- 鏡像與縮放 ---------------- */
// 朝左：把所有 x 座標與旋轉方向反過來
function flip(o) {
  o.parts = o.parts.map(function (p) {
    const q = Object.assign({}, p);
    if (q.pts) q.pts = q.pts.map(function (a) { return [-a[0], a[1]]; });
    if (q.ellipse) q.ellipse = [-q.ellipse[0], q.ellipse[1], q.ellipse[2], q.ellipse[3], q.ellipse[4] || 0];
    if (q.path) { const f = q.path; q.path = function (c) { c.save(); c.scale(-1, 1); f(c); c.restore(); }; }
    if (q.detail) { const d = q.detail; q.detail = function (c) { c.save(); c.scale(-1, 1); d(c); c.restore(); }; }
    if (q.pivot) q.pivot = [-q.pivot[0], q.pivot[1]];
    if (q.holes) {
      const h = Object.assign({}, q.holes);
      if (h.c) h.c = [-h.c[0], h.c[1]];
      if (h.bbox) h.bbox = [-h.bbox[2], h.bbox[1], -h.bbox[0], h.bbox[3]];
      q.holes = h;
    }
    q.angle = negate(q.angle === undefined ? 0 : q.angle);
    return q;
  });
  o.rods = (o.rods || []).map(function (r) { return Object.assign({}, r, { at: [-r.at[0], r.at[1]], lean: -(r.lean || 0) }); });
  return o;
}
// 等比縮小（地圖上的小駱駝）
function scale(o, k) {
  o.parts = o.parts.map(function (p) {
    const q = Object.assign({}, p);
    if (q.pts) q.pts = q.pts.map(function (a) { return [a[0] * k, a[1] * k]; });
    if (q.ellipse) q.ellipse = [q.ellipse[0] * k, q.ellipse[1] * k, q.ellipse[2] * k, q.ellipse[3] * k, q.ellipse[4] || 0];
    if (q.path) { const f = q.path; q.path = function (c) { c.save(); c.scale(k, k); f(c); c.restore(); }; }
    if (q.detail) { const d = q.detail; q.detail = function (c) { c.save(); c.scale(k, k); d(c); c.restore(); }; }
    if (q.pivot) q.pivot = [q.pivot[0] * k, q.pivot[1] * k];
    if (q.holes) {
      const h = Object.assign({}, q.holes);
      if (h.c) h.c = [h.c[0] * k, h.c[1] * k];
      if (h.r) h.r *= k;
      if (h.dot) h.dot *= k;
      if (h.bbox) h.bbox = h.bbox.map(function (v) { return v * k; });
      if (h.step) h.step *= k;
      q.holes = h;
    }
    if (q.lw) q.lw *= k;
    return q;
  });
  o.rods = (o.rods || []).map(function (r) { return Object.assign({}, r, { at: [r.at[0] * k, r.at[1] * k], w: (r.w || 5) * Math.max(0.6, k), alpha: (r.alpha === undefined ? 0.55 : r.alpha) * 0.6 }); });
  return o;
}


module.exports = {
  RED: RED, AMBER: AMBER, GREEN: GREEN, INDIGO: INDIGO, BROWN: BROWN, SLATE: SLATE, SKIN: SKIN, DARK: DARK, TAN: TAN, CREAM: CREAM, INK: INK,
  shadeHex: shadeHex, limb: limb, blob: blob, poly: poly, arch: arch, rectHole: rectHole, dome: dome, ribbon: ribbon,
  negate: negate, swing: swing, walkTracks: walkTracks, go: go, flip: flip, scale: scale
};
