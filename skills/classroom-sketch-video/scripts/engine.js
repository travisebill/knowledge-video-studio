'use strict';
// 逐筆描繪引擎：筆畫揭示 + 線條抖動（boil）+ 筆尖跟隨 + 三種板面材質。
// 設計原則：同一個 t 一定產生同一張畫（不使用 Math.random / Date.now）。
const { createCanvas, Path2D } = require('@napi-rs/canvas');
const fs = require('fs');
const path = require('path');

const BOIL_FPS = 8; // 線條抖動每秒換幾次種子（30fps 下約每 3.75 幀換一次）

/* ---------------- 決定性雜訊 ---------------- */
function hash(n) {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x, 0x85ebca6b); x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
function h3(a, b, c) { return hash(Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ Math.imul(c | 0, 83492791)); }
function vnoise(x, seed) {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  const a = h3(i, seed, 7), b = h3(i + 1, seed, 7);
  return a + (b - a) * u;
}
// 低頻晃動（讓線條像手一樣飄）+ 少量高頻顆粒
function jit(id, s, boil, amp) {
  const a = vnoise(s / 70 + id * 13.37, boil * 7919 + id * 31) - 0.5;
  const b = vnoise(s / 70 + id * 13.37 + 500.5, boil * 7919 + id * 31 + 17) - 0.5;
  const c = h3(id, Math.floor(s / 9), boil) - 0.5;
  const d = h3(id, Math.floor(s / 9) + 991, boil) - 0.5;
  return [(a * 2 + c * 0.35) * amp, (b * 2 + d * 0.35) * amp];
}

/* ---------------- 折線工具 ---------------- */
function cumLen(p) {
  const L = [0];
  for (let i = 1; i < p.length; i++) L.push(L[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  return L;
}
function partial(p, L, frac) {
  const target = L[L.length - 1] * Math.min(1, Math.max(0, frac));
  const out = [p[0]];
  for (let i = 1; i < p.length; i++) {
    if (L[i] <= target) { out.push(p[i]); continue; }
    const seg = L[i] - L[i - 1], u = seg > 0 ? (target - L[i - 1]) / seg : 0;
    out.push([p[i - 1][0] + (p[i][0] - p[i - 1][0]) * u, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * u]);
    break;
  }
  return out;
}
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  const f = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
}
function densify(pts, step, smooth) {
  step = step || 6;
  if (smooth === false || pts.length < 3) {
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const n = Math.max(1, Math.ceil(Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) / step));
      for (let j = 1; j <= n; j++) out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * j / n, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * j / n]);
    }
    return out;
  }
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let j = 0; j < n; j++) out.push(catmull(p0, p1, p2, p3, j / n));
  }
  out.push(pts[pts.length - 1]);
  return out;
}
function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

/* ---------------- 中文筆順資料 ---------------- */
let HANZI = null;
function loadHanzi() {
  if (HANZI) return HANZI;
  let j = { chars: {} };
  try { j = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'hanzi.json'), 'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }   // 還沒烘焙：字元集合為空，S.hanzi 會提示先烘焙
  HANZI = { box: j.box || 1024, base: j.baseline || 900, chars: j.chars };
  return HANZI;
}

/* ---------------- 手繪數字與符號（單位方框，y=0 頂、y=1 基線） ---------------- */
function arcPts(cx, cy, rx, ry, a0, a1, n) {
  const o = [];
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; o.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]); }
  return o;
}
const GLYPHS = {
  '0': { adv: 0.66, s: [arcPts(0.30, 0.50, 0.24, 0.46, -2.2, -2.2 + Math.PI * 2 + 0.35, 44)] },
  '1': { adv: 0.48, s: [[[0.08, 0.24], [0.26, 0.04], [0.26, 0.96]]] },
  '2': { adv: 0.66, s: [[[0.07, 0.26], [0.16, 0.08], [0.32, 0.04], [0.46, 0.18], [0.42, 0.40], [0.07, 0.94], [0.52, 0.94]]] },
  '3': { adv: 0.66, s: [[[0.07, 0.14], [0.30, 0.03], [0.46, 0.18], [0.36, 0.44], [0.20, 0.48], [0.40, 0.56], [0.48, 0.76], [0.32, 0.96], [0.07, 0.86]]] },
  '4': { adv: 0.68, s: [[[0.40, 0.04], [0.06, 0.66], [0.54, 0.66]], [[0.40, 0.04], [0.40, 0.98]]] },
  '5': { adv: 0.66, s: [[[0.46, 0.05], [0.14, 0.05], [0.10, 0.44], [0.30, 0.40], [0.46, 0.56], [0.44, 0.80], [0.26, 0.96], [0.07, 0.86]]] },
  '6': { adv: 0.66, s: [[[0.44, 0.06], [0.22, 0.30], [0.08, 0.62], [0.16, 0.90], [0.32, 0.96], [0.46, 0.80], [0.40, 0.58], [0.22, 0.56], [0.10, 0.68]]] },
  '7': { adv: 0.62, s: [[[0.06, 0.06], [0.50, 0.06], [0.24, 0.96]]] },
  '8': { adv: 0.66, s: [arcPts(0.28, 0.26, 0.17, 0.20, -1.6, -1.6 + Math.PI * 2 + 0.3, 30), arcPts(0.28, 0.70, 0.22, 0.26, -1.9, -1.9 + Math.PI * 2 + 0.3, 34)] },
  '9': { adv: 0.66, s: [[[0.46, 0.30], [0.30, 0.42], [0.12, 0.34], [0.10, 0.14], [0.28, 0.04], [0.44, 0.14], [0.46, 0.40], [0.40, 0.96]]] },
  '+': { adv: 0.66, s: [[[0.08, 0.52], [0.52, 0.52]], [[0.30, 0.30], [0.30, 0.74]]] },
  '-': { adv: 0.58, s: [[[0.08, 0.54], [0.46, 0.54]]] },
  '=': { adv: 0.66, s: [[[0.08, 0.44], [0.50, 0.44]], [[0.08, 0.66], [0.50, 0.66]]] },
  '/': { adv: 0.52, s: [[[0.44, 0.02], [0.08, 0.98]]] },
  '?': { adv: 0.62, s: [[[0.09, 0.24], [0.20, 0.06], [0.38, 0.04], [0.46, 0.20], [0.36, 0.42], [0.28, 0.52], [0.28, 0.68]], [[0.27, 0.90], [0.29, 0.95]]] },
  '.': { adv: 0.30, s: [[[0.10, 0.92], [0.13, 0.96]]] },
  ':': { adv: 0.30, s: [[[0.10, 0.38], [0.13, 0.42]], [[0.10, 0.84], [0.13, 0.88]]] }
};

/* ---------------- 場景建構器 ---------------- */
function createScene(opts) {
  opts = opts || {};
  const S = { W: opts.W || 1920, H: opts.H || 1080, seed: opts.seed || 20261209, strokes: [], erases: [], nextId: 1, cursor: 0 };

  S.at = function (t) { S.cursor = t; return S; };
  // 相對等待：保證時間軸單調遞增，不會有兩段同時在畫
  S.wait = function (dt) { S.cursor += dt; return S; };

  S.add = function (rawPts, o) {
    o = o || {};
    const pts = densify(rawPts, o.step || 6, o.smooth);
    const L = cumLen(pts), len = L[L.length - 1];
    const t0 = o.t0 !== undefined ? o.t0 : S.cursor;
    const dur = o.dur !== undefined ? o.dur : Math.max(0.10, len / (o.speed || 950));
    const st = {
      id: S.nextId++, pts, L, len,
      w: o.w, role: o.role || 'ink', mode: o.mode || 'ink',
      alpha: o.alpha, amp: o.amp,
      clip: o.clip || null, brushW: o.brushW || 0,
      toScreen: o.toScreen || (q => q),
      t0, t1: t0 + dur
    };
    S.strokes.push(st);
    S.cursor = st.t1 + (o.gap === undefined ? 0.05 : o.gap);
    return st;
  };

  // 逐筆寫中文字：外框裁切 + 沿中線的粗筆畫
  S.hanzi = function (str, x, y, size, o) {
    o = o || {};
    const H = loadHanzi(), k = size / H.box;
    let cx = x;
    for (const ch of str) {
      const g = H.chars[ch];
      if (!g) throw new Error('字元未烘焙：' + ch + '（先跑 node tools/bake-hanzi.js ' + str + '）');
      const ox = cx, oy = y;
      const toScreen = q => [ox + q[0] * k, oy + (H.base - q[1]) * k];
      const ampData = (o.amp === undefined ? 1.0 : o.amp) / k;
      const lens = g.medians.map(m => { const L = cumLen(m); return L[L.length - 1]; });
      const speed = o.speed || 620; // 螢幕像素/秒
      const minDur = o.minDur === undefined ? 0.05 : o.minDur;   // 每一筆至少畫這麼久
      const gap = o.gap === undefined ? 0.025 : o.gap;           // 筆與筆之間停多久
      g.strokes.forEach((d, i) => {
        S.add(g.medians[i], {
          dur: Math.max(minDur, (lens[i] * k + 12) / speed), gap: gap,
          brushW: o.brushW || 210, role: o.role, alpha: o.alpha,
          amp: ampData, step: 4, clip: { path: new Path2D(d), ox, oy, k, base: H.base }, toScreen
        });
      });
      cx += size * (o.track === undefined ? 1.05 : o.track);
    }
    return S;
  };

  S.glyphs = function (str, x, y, size, o) {
    o = o || {};
    const slant = o.slant === undefined ? 0.07 : o.slant;
    let cx = x;
    for (const ch of str) {
      if (ch === ' ') { cx += size * 0.30; continue; }
      const g = GLYPHS[ch];
      if (!g) throw new Error('未定義手繪字形：' + ch);
      for (const poly of g.s) {
        S.add(poly.map(q => [cx + (q[0] + (1 - q[1]) * slant) * size, y + q[1] * size]),
          { dur: o.dur, speed: o.speed || 620, role: o.role, w: o.w, alpha: o.alpha, amp: o.amp, gap: 0.03 });
      }
      cx += size * g.adv;
    }
    return cx;
  };

  S.line = function (x1, y1, x2, y2, o) { return S.add([[x1, y1], [x2, y2]], o); };

  S.arrow = function (x1, y1, x2, y2, o) {
    o = o || {};
    const a = Math.atan2(y2 - y1, x2 - x1), hl = o.head || 30;
    S.add([[x1, y1], [x2, y2]], o);
    S.add([[x2 - hl * Math.cos(a - 0.45), y2 - hl * Math.sin(a - 0.45)], [x2, y2],
           [x2 - hl * Math.cos(a + 0.45), y2 - hl * Math.sin(a + 0.45)]], Object.assign({}, o, { dur: 0.16, smooth: false }));
    return S;
  };

  S.rect = function (x, y, w, h, o) {
    o = o || {};
    const ov = o.over === undefined ? 12 : o.over;
    return S.add([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y - ov * 0.3]], Object.assign({}, o, { smooth: false }));
  };

  S.ellipse = function (cx, cy, rx, ry, o) {
    o = o || {};
    const a0 = o.start === undefined ? -2.2 : o.start, over = o.over === undefined ? 0.32 : o.over;
    const pts = [], n = 52;
    for (let i = 0; i <= n; i++) { const a = a0 + (Math.PI * 2 + over) * i / n; pts.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]); }
    return S.add(pts, o);
  };

  S.wave = function (x1, x2, y, amp, period, o) {
    const pts = [], n = Math.max(10, Math.round((x2 - x1) / 10));
    for (let i = 0; i <= n; i++) { const x = x1 + (x2 - x1) * i / n; pts.push([x, y + Math.sin((x - x1) / period * Math.PI * 2) * amp]); }
    return S.add(pts, o);
  };

  S.arc = function (cx, cy, r, a0, a1, o) {
    const pts = [], n = 30;
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
    return S.add(pts, o);
  };

  // 雲：上緣起伏、下緣扁平的封閉輪廓
  S.cloud = function (cx, cy, w, h, o) {
    const pts = [], n = 80;
    for (let i = 0; i <= n; i++) {
      const a = -0.30 + (Math.PI * 2 + 0.60) * i / n;
      const bump = 1 + 0.13 * Math.sin(a * 5);
      const sy = Math.sin(a) > 0 ? 0.52 : 1.0;
      pts.push([cx + w / 2 * Math.cos(a) * bump, cy + h / 2 * Math.sin(a) * sy * bump]);
    }
    return S.add(pts, o);
  };

  // 板擦轉場：之字形掃過整個板面，把墨跡擦掉
  S.erase = function (t0, t1, o) {
    o = o || {};
    const bands = o.bands || 4, x0 = 130, x1 = 1790, y0 = 100, y1 = 950;
    const pts = [];
    for (let i = 0; i < bands; i++) {
      const y = y0 + (y1 - y0) * (i + 0.5) / bands;
      const a = i % 2 === 0 ? x0 : x1, b = i % 2 === 0 ? x1 : x0;
      pts.push([a, y], [b, y]);
    }
    // 寬度要略大於每道之間的間距，四道才會重疊、不留細縫
    S.erases.push({ t0, t1, pts, w: o.w || Math.ceil((y1 - y0) / bands) + 28 });
    S.cursor = t1;
    return S;
  };

  // 斜線填色（手繪排線）
  S.hatch = function (x, y, w, h, o) {
    o = o || {};
    const gap = o.gap || 26;
    for (let s = gap * 0.5; s < w + h; s += gap) {
      const xa = x + s;
      let u0 = 0, u1 = 1;
      if (xa > x + w) u0 = (xa - (x + w)) / h;
      if (xa - h < x) u1 = (xa - x) / h;
      u0 = Math.max(0, u0); u1 = Math.min(1, u1);
      if (u1 - u0 < 0.08) continue;
      S.add([[xa - u0 * h, y + u0 * h], [xa - u1 * h, y + u1 * h]],
        Object.assign({}, o, { dur: o.durEach || 0.09, gap: 0.012 }));
    }
    return S;
  };

  // 分數：分子、橫線、分母
  S.fraction = function (num, den, x, y, size, o) {
    o = o || {};
    const adv = 0.62;
    const wN = num.length * size * adv, wD = den.length * size * adv;
    const w = Math.max(wN, wD) + size * 0.16;
    S.glyphs(num, x + (w - wN) / 2, y, size, o);
    S.line(x, y + size * 1.12, x + w, y + size * 1.12, Object.assign({}, o, { dur: 0.20 }));
    S.glyphs(den, x + (w - wD) / 2, y + size * 1.26, size, o);
    return x + w;
  };

  S.finish = function () {
    S.strokes.sort((a, b) => a.t0 - b.t0);
    S.penKeys = S.strokes.map(st => ({ t0: st.t0, t1: st.t1, from: st.toScreen(st.pts[0]), to: st.toScreen(st.pts[st.pts.length - 1]) }));
    S.DUR = S.strokes.length ? Math.max.apply(null, S.strokes.map(s => s.t1)) : 0;
    S.overlaps = [];
    for (let i = 0; i + 1 < S.penKeys.length; i++) {
      if (S.penKeys[i + 1].t0 < S.penKeys[i].t1 - 1e-6) S.overlaps.push([S.penKeys[i].t1, S.penKeys[i + 1].t0]);
    }
    // 依板擦分組：每一組是「在這次板擦之前畫的筆畫」，板擦只擦自己那一組
    S.erases.sort((a, b) => a.t0 - b.t0);
    S.groups = S.erases.map(er => ({ transition: er, strokes: [] }));
    S.groups.push({ erase: null, strokes: [] });
    for (const st of S.strokes) {
      const idx = S.erases.findIndex(er => er.t0 > st.t0);
      S.groups[idx < 0 ? S.erases.length : idx].strokes.push(st);
    }
    // 整片緩慢推近
    const dur = S.DUR || 1;
    S.camera = function (t) { return 1 + 0.05 * Math.min(1, t / dur); };
    return S;
  };
  return S;
}

/* ---------------- 板面材質 ---------------- */
function noiseOverlay(ctx, W, H, seed, n, rgb, aMin, aMax, sz) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = rgb + (aMin + h3(seed, i, 13) * (aMax - aMin)).toFixed(3) + ')';
    ctx.fillRect(h3(seed, i, 11) * W, h3(seed, i, 12) * H, sz, sz);
  }
}
function vignette(ctx, W, H, a) {
  const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 1.10);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,' + a + ')');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}
function frame(ctx, W, H, t, cols, line) {
  const bar = (x, y, w, h, horiz) => {
    const g = horiz ? ctx.createLinearGradient(0, y, 0, y + h) : ctx.createLinearGradient(x, 0, x + w, 0);
    g.addColorStop(0, cols[0]); g.addColorStop(0.5, cols[1]); g.addColorStop(1, cols[2]);
    ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  };
  bar(0, 0, W, t, true); bar(0, H - t, W, t, true); bar(0, 0, t, H, false); bar(W - t, 0, t, H, false);
  ctx.strokeStyle = line; ctx.lineWidth = 2; ctx.strokeRect(t, t, W - 2 * t, H - 2 * t);
  ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 7; ctx.strokeRect(t + 4, t + 4, W - 2 * t - 8, H - 2 * t - 8);
}
function tray(ctx, W, H, t, c0, c1, kind) {
  const th = 54, y = H - t - th;
  const g = ctx.createLinearGradient(0, y, 0, y + th);
  g.addColorStop(0, c0); g.addColorStop(1, c1);
  ctx.fillStyle = g; ctx.fillRect(t, y, W - 2 * t, th);
  ctx.fillStyle = 'rgba(0,0,0,0.20)'; ctx.fillRect(t, y, W - 2 * t, 4);
  if (kind === 'chalk') {
    const cols = ['#f1efe6', '#f6e58d', '#a8d8ea'];
    cols.forEach((c, i) => { ctx.fillStyle = c; rr(ctx, W * (0.26 + i * 0.06), y + 18, 96, 20, 5); ctx.fill(); });
    ctx.fillStyle = '#5b4630'; rr(ctx, W * 0.70, y + 10, 180, 32, 5); ctx.fill();
  } else {
    ctx.fillStyle = '#3b4a5a'; rr(ctx, W * 0.72, y + 10, 190, 32, 6); ctx.fill();
    ctx.fillStyle = '#e8ecef'; ctx.fillRect(W * 0.72 + 8, y + 34, 174, 8);
    ctx.fillStyle = '#2b2f36'; rr(ctx, W * 0.30, y + 16, 210, 22, 8); ctx.fill();
    ctx.fillStyle = '#c0392b'; ctx.fillRect(W * 0.30 + 8, y + 16, 34, 22);
  }
}
function paintWhiteboard(ctx, W, H, seed) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#fbfcfc'); g.addColorStop(0.5, '#f3f5f6'); g.addColorStop(1, '#e9edef');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.filter = 'blur(42px)'; ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.moveTo(W * 0.04, H * 0.92); ctx.lineTo(W * 0.40, H * 0.02); ctx.lineTo(W * 0.58, H * 0.02); ctx.lineTo(W * 0.22, H * 0.92); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(W * 0.30, H * 0.92); ctx.lineTo(W * 0.66, H * 0.02); ctx.lineTo(W * 0.70, H * 0.02); ctx.lineTo(W * 0.34, H * 0.92); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.save(); ctx.filter = 'blur(34px)';
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = 'rgba(120,140,160,' + (0.03 + h3(seed, i, 5) * 0.035).toFixed(3) + ')';
    ctx.beginPath(); ctx.ellipse(h3(seed, i, 1) * W, h3(seed, i, 2) * H, 120 + h3(seed, i, 3) * 260, 50 + h3(seed, i, 4) * 90, h3(seed, i, 6) * 3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
  frame(ctx, W, H, 30, ['#dde1e4', '#bcc2c7', '#929a9f'], '#6f777d');
  tray(ctx, W, H, 30, '#cdd2d6', '#aab1b7', 'marker');
  vignette(ctx, W, H, 0.15);
}
function paintGrid(ctx, W, H, seed) {
  ctx.fillStyle = '#f8f3e7'; ctx.fillRect(0, 0, W, H);
  noiseOverlay(ctx, W, H, seed, 9000, 'rgba(120,100,70,', 0.04, 0.09, 1.8);
  const s = 48;
  ctx.strokeStyle = 'rgba(118,162,204,0.50)'; ctx.lineWidth = 1.5; ctx.beginPath();
  for (let x = 40; x < W; x += s) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); }
  for (let y = 36; y < H; y += s) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(118,162,204,0.78)'; ctx.lineWidth = 2.2; ctx.beginPath();
  for (let x = 40; x < W; x += s * 5) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); }
  for (let y = 36; y < H; y += s * 5) { ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(214,90,80,0.55)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(150, 0); ctx.lineTo(150, H); ctx.stroke();
  for (const y of [H * 0.18, H * 0.5, H * 0.82]) {
    ctx.fillStyle = 'rgba(40,30,20,0.32)'; ctx.beginPath(); ctx.arc(72, y, 17, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.beginPath(); ctx.arc(74, y + 2, 15, 0, 7); ctx.fill();
  }
  vignette(ctx, W, H, 0.19);
}
function paintChalk(ctx, W, H, seed) {
  ctx.fillStyle = '#2b4234'; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.filter = 'blur(64px)';
  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = (i % 2 ? 'rgba(255,255,255,' : 'rgba(0,0,0,') + (0.03 + h3(seed, i, 24) * 0.04).toFixed(3) + ')';
    ctx.beginPath(); ctx.arc(h3(seed, i, 21) * W, h3(seed, i, 22) * H, 140 + h3(seed, i, 23) * 300, 0, 7); ctx.fill();
  }
  ctx.restore();
  ctx.save(); ctx.filter = 'blur(20px)'; ctx.globalAlpha = 0.055; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 72; ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const y = h3(seed, i, 31) * H, x0 = h3(seed, i, 32) * W * 0.6;
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.quadraticCurveTo(x0 + 300, y - 40 + h3(seed, i, 33) * 80, x0 + 700, y + 20); ctx.stroke();
  }
  ctx.restore();
  noiseOverlay(ctx, W, H, seed, 14000, 'rgba(255,255,255,', 0.02, 0.06, 1.8);
  frame(ctx, W, H, 34, ['#9a6a3e', '#7d5230', '#5f3d22'], '#3d2714');
  tray(ctx, W, H, 34, '#8a5c34', '#6a4526', 'chalk');
  vignette(ctx, W, H, 0.33);
}
const BOARD_CACHE = {};
function getBoard(kind, W, H, seed) {
  const key = kind + '|' + W + 'x' + H + '|' + seed;
  if (BOARD_CACHE[key]) return BOARD_CACHE[key];
  const c = createCanvas(W, H), ctx = c.getContext('2d');
  if (kind === 'whiteboard') paintWhiteboard(ctx, W, H, seed);
  else if (kind === 'grid') paintGrid(ctx, W, H, seed);
  else if (kind === 'chalk') paintChalk(ctx, W, H, seed);
  else throw new Error('未知板面：' + kind);
  BOARD_CACHE[key] = c;
  return c;
}

/* ---------------- 墨跡樣式 ---------------- */
function inkStyle(kind) {
  if (kind === 'whiteboard') return {
    w: 9, alpha: 0.94, amp: 1.0,
    roles: { ink: '#1b2430', accent: '#c0392b', accent2: '#1e7a4d', hi: '#ffd84a' },
    hi: { w: 48, alpha: 0.36, op: 'multiply' },
    pen: { kind: 'marker', len: 350, w: 30, tipLen: 26, angle: -0.17, gripFrom: 66, gripTo: 146, tip: '#1b2430', grip: '#22262b', body: '#4a5560', band: '#c0392b' }
  };
  if (kind === 'grid') return {
    w: 4.8, alpha: 0.90, amp: 0.9,
    roles: { ink: '#2f3640', accent: '#b8443a', accent2: '#2e7d5b', hi: '#ffe066' },
    hi: { w: 46, alpha: 0.24, op: 'multiply' },
    pen: { kind: 'pencil', len: 290, w: 17, tipLen: 44, angle: -0.21, gripFrom: 60, gripTo: 132, tip: '#2f3640', wood: '#e2c08d', body: '#f0b429', bodyHi: '#f7cf5c', bodyLo: '#d99a1a', ferrule: '#b9c0c6', eraser: '#e88fa0' }
  };
  return {
    w: 9.5, alpha: 0.92, amp: 1.3,
    roles: { ink: '#f1efe6', accent: '#f6c177', accent2: '#a8d8ea', hi: '#f6e58d' },
    hi: { w: 54, alpha: 0.24, op: 'source-over' },
    pen: { kind: 'chalk', len: 176, w: 24, angle: -0.30, gripFrom: 70, gripTo: 132, tip: '#ffffff', body: '#eeece4' }
  };
}
let NOISE = null;
function noisePattern(ctx) {
  if (!NOISE) {
    const c = createCanvas(256, 256), g = c.getContext('2d'), id = g.createImageData(256, 256);
    for (let i = 0; i < 65536; i++) { const a = h3(1234, i, 51); id.data[i * 4 + 3] = Math.floor(255 * a * a * 0.95); }
    g.putImageData(id, 0, 0); NOISE = c;
  }
  return ctx.createPattern(NOISE, 'repeat');
}
function applyTexture(ictx, kind, W, H) {
  if (kind !== 'chalk' && kind !== 'grid') return;
  ictx.save();
  ictx.globalCompositeOperation = 'destination-out';
  ictx.globalAlpha = kind === 'chalk' ? 0.85 : 0.30;
  ictx.fillStyle = noisePattern(ictx);
  ictx.fillRect(0, 0, W, H);
  ictx.restore();
}

/* ---------------- 畫一筆 ---------------- */
function drawStroke(ctx, st, p, boil, style) {
  const amp = st.amp === undefined ? style.amp : st.amp;
  const j = st.pts.map((q, i) => { const o = jit(st.id, st.L[i], boil, amp); return [q[0] + o[0], q[1] + o[1]]; });
  const L = cumLen(j);
  const part = partial(j, L, p);
  const isHi = st.mode === 'hi';
  const color = isHi ? style.roles.hi : style.roles[st.role] || style.roles.ink;
  ctx.save();
  if (st.clip) {
    ctx.translate(st.clip.ox, st.clip.oy); ctx.scale(st.clip.k, -st.clip.k); ctx.translate(0, -st.clip.base);
    ctx.clip(st.clip.path);
    ctx.lineWidth = st.brushW;
  } else {
    ctx.lineWidth = st.w || (isHi ? style.hi.w : style.w);
  }
  ctx.strokeStyle = color;
  ctx.globalAlpha = st.alpha === undefined ? (isHi ? style.hi.alpha : style.alpha) : st.alpha;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  part.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]));
  ctx.stroke();
  ctx.restore();
  return { tip: st.toScreen(part[part.length - 1]) };
}

/* ---------------- 筆與手 ---------------- */
function normalAt(pts, i) {
  const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
  const dx = b[0] - a[0], dy = b[1] - a[1], n = Math.hypot(dx, dy) || 1;
  return [-dy / n, dx / n];
}
// 沿路徑畫一條粗細漸變的肢體
function limb(ctx, pts, r0, r1, fill) {
  const L = [], R = [];
  for (let i = 0; i < pts.length; i++) {
    const r = r0 + (r1 - r0) * i / (pts.length - 1), n = normalAt(pts, i);
    L.push([pts[i][0] + n[0] * r, pts[i][1] + n[1] * r]);
    R.push([pts[i][0] - n[0] * r, pts[i][1] - n[1] * r]);
  }
  ctx.beginPath();
  L.forEach((p, k) => k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
  for (let k = R.length - 1; k >= 0; k--) ctx.lineTo(R[k][0], R[k][1]);
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
}
function caps(ctx, a, b, w, col) {
  ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
}
// 手：依參考照片改編的扁平版本。
// 筆幾乎水平（筆尖在左、筆身往右），手在筆的下方；只畫手與一小段手腕，手腕往外淡出。
// 手指：兩端圓頭、粗細漸變（指根粗、指尖細）
function finger(ctx, a, b, w0, w1, skin, edge) {
  for (const [col, pad] of [[edge, 2.5], [skin, 0]]) {
    const r0 = w0 / 2 + pad, r1 = w1 / 2 + pad;
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(a[0], a[1], r0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(b[0], b[1], r1, 0, Math.PI * 2); ctx.fill();
    limb(ctx, [a, b], r0, r1, col);
  }
}
// 手：依參考照片改編的扁平版本。筆近水平（筆尖在左、筆身往右），手在筆下方，
// 只畫手與一小段往外淡出的手腕。
function drawHand(ctx, x, y, pen) {
  const th = pen.angle;
  const ax = Math.cos(th), ay = Math.sin(th);    // 沿筆身
  const cx = -Math.sin(th), cy = Math.cos(th);   // 垂直筆身（往下）
  const P = (d, c) => [x + d * ax + c * cx, y + d * ay + c * cy];
  const skin = '#e8bf98', edge = '#b4855a';
  const g0 = pen.gripFrom, g1 = pen.gripTo;
  const top = -pen.w / 2, bot = pen.w / 2;
  ctx.save();
  // 手腕短段（先畫，手掌會蓋住起點）
  const w0 = P(g1 + 104, 96), wd = [0.80, 0.60];
  const pts = [];
  for (let k = 0; k <= 14; k++) pts.push([w0[0] + wd[0] * 190 * k / 14, w0[1] + wd[1] * 190 * k / 14]);
  const gr = ctx.createLinearGradient(w0[0], w0[1], w0[0] + wd[0] * 190, w0[1] + wd[1] * 190);
  gr.addColorStop(0, 'rgba(232,191,152,1)'); gr.addColorStop(0.45, 'rgba(232,191,152,0.78)'); gr.addColorStop(1, 'rgba(232,191,152,0)');
  limb(ctx, pts, 38, 44, gr);
  // 手背：連成一體的輪廓
  const ring = [P(g1 - 2, 34), P(g1 + 60, 24), P(g1 + 132, 56), P(g1 + 126, 132), P(g1 + 52, 124), P(g1 - 12, 92)];
  const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  ctx.beginPath();
  const m0 = mid(ring[5], ring[0]);
  ctx.moveTo(m0[0], m0[1]);
  for (let k = 0; k < 6; k++) { const p = ring[k], m = mid(p, ring[(k + 1) % 6]); ctx.quadraticCurveTo(p[0], p[1], m[0], m[1]); }
  ctx.closePath();
  ctx.fillStyle = skin; ctx.fill();
  ctx.strokeStyle = edge; ctx.lineWidth = 2.5; ctx.stroke();
  // 小指、無名指：蜷在掌前
  finger(ctx, P(g1 + 60, 100), P(g1 + 30, 110), 25, 20, skin, edge);
  finger(ctx, P(g1 + 34, 80), P(g1 + 2, 90), 28, 22, skin, edge);
  // 中指：從掌前托住筆的下方
  finger(ctx, P(g1 + 40, 52), P(g0 + 34, bot + 16), 30, 23, skin, edge);
  // 拇指：從下方斜向上捏住筆
  finger(ctx, P(g1 + 22, 46), P(g0 + 12, bot + 8), 34, 26, skin, edge);
  // 食指：壓在筆的上緣，指尖往筆身下壓
  finger(ctx, P(g1 + 6, top - 2), P(g0, top - 9), 30, 22, skin, edge);
  ctx.restore();
}
function drawInstrument(ctx, pen) {
  // 局部座標：書寫端在 (0,0)，筆身沿 +x
  const w = pen.w, len = pen.len;
  if (pen.kind === 'pencil') {
    const cone = pen.tipLen;
    ctx.fillStyle = pen.tip;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(cone * 0.40, -w * 0.17); ctx.lineTo(cone * 0.40, w * 0.17); ctx.closePath(); ctx.fill();
    ctx.fillStyle = pen.wood;
    ctx.beginPath(); ctx.moveTo(cone * 0.40, -w * 0.17); ctx.lineTo(cone, -w * 0.5); ctx.lineTo(cone, w * 0.5); ctx.lineTo(cone * 0.40, w * 0.17); ctx.closePath(); ctx.fill();
    const bx = cone, bl = len - cone - 46;
    ctx.fillStyle = pen.body; ctx.fillRect(bx, -w * 0.5, bl, w);
    ctx.fillStyle = pen.bodyHi; ctx.fillRect(bx, -w * 0.5, bl, w * 0.30);
    ctx.fillStyle = pen.bodyLo; ctx.fillRect(bx, w * 0.20, bl, w * 0.30);
    ctx.fillStyle = pen.ferrule; ctx.fillRect(bx + bl, -w * 0.54, 26, w * 1.08);
    ctx.fillStyle = 'rgba(0,0,0,0.20)';
    ctx.fillRect(bx + bl + 7, -w * 0.54, 3, w * 1.08); ctx.fillRect(bx + bl + 16, -w * 0.54, 3, w * 1.08);
    ctx.fillStyle = pen.eraser; rr(ctx, bx + bl + 26, -w * 0.5, 20, w, 4); ctx.fill();
  } else if (pen.kind === 'chalk') {
    ctx.fillStyle = pen.body; rr(ctx, 0, -w * 0.5, len, w, w * 0.40); ctx.fill();
    ctx.fillStyle = pen.tip; rr(ctx, 0, -w * 0.5, w * 0.85, w, w * 0.40); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.10)'; ctx.fillRect(w * 0.85, w * 0.16, len - w * 0.85, w * 0.34);
  } else {
    ctx.fillStyle = pen.tip;
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(pen.tipLen * 0.5, -w * 0.27, pen.tipLen, -w * 0.27);
    ctx.lineTo(pen.tipLen, w * 0.27);
    ctx.quadraticCurveTo(pen.tipLen * 0.5, w * 0.27, 0, 0);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = pen.grip;
    ctx.beginPath(); ctx.moveTo(pen.tipLen, -w * 0.27); ctx.lineTo(pen.tipLen + 28, -w * 0.5);
    ctx.lineTo(pen.tipLen + 28, w * 0.5); ctx.lineTo(pen.tipLen, w * 0.27); ctx.closePath(); ctx.fill();
    const bx = pen.tipLen + 28;
    ctx.fillStyle = pen.body; rr(ctx, bx, -w * 0.5, len - bx, w, 7); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.06)'; ctx.fillRect(bx + 58, -w * 0.5, 96, w);
    ctx.fillStyle = pen.band; ctx.fillRect(bx + 14, -w * 0.5, 20, w);
    rr(ctx, len - 36, -w * 0.52, 36, w * 1.04, 7); ctx.fill();
  }
}
function drawPen(ctx, x, y, lift, pen, withHand) {
  const yy = y - lift * 16;
  ctx.save();
  ctx.save(); ctx.translate(x + 12 + lift * 22, yy + 16 + lift * 26); ctx.rotate(pen.angle);
  ctx.filter = 'blur(7px)'; ctx.fillStyle = 'rgba(0,0,0,0.20)';
  rr(ctx, 0, -pen.w * 0.45, pen.len, pen.w * 0.9, pen.w * 0.45); ctx.fill();
  ctx.restore();
  ctx.translate(x, yy); ctx.rotate(pen.angle);
  drawInstrument(ctx, pen);
  ctx.restore();
  if (withHand) drawHand(ctx, x, yy, pen);
}

/* ---------------- 板擦 ---------------- */
function eraserState(er, t) {
  const IN = 0.35, OUT = 0.35;
  if (t < er.t0 - IN || t > er.t1 + OUT) return null;
  const L = cumLen(er.pts);
  if (t < er.t0) { const u = ease(1 - (er.t0 - t) / IN), p0 = er.pts[0]; return { part: null, x: p0[0] + (1 - u) * 520, y: p0[1] + (1 - u) * 320 }; }
  if (t > er.t1) { const u = ease((t - er.t1) / OUT), p1 = er.pts[er.pts.length - 1]; return { part: null, x: p1[0] + u * 520, y: p1[1] + u * 320 }; }
  const part = partial(er.pts, L, (t - er.t0) / (er.t1 - er.t0));
  return { part, x: part[part.length - 1][0], y: part[part.length - 1][1] };
}
function drawEraser(ctx, x, y) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(-0.07);
  ctx.save(); ctx.translate(13, 17); ctx.filter = 'blur(9px)'; ctx.fillStyle = 'rgba(0,0,0,0.24)';
  rr(ctx, -50, -104, 100, 208, 15); ctx.fill(); ctx.restore();
  ctx.fillStyle = '#e6e1d6'; rr(ctx, -50, -104, 100, 208, 15); ctx.fill();
  ctx.fillStyle = '#4a3b2e'; rr(ctx, -50, -104, 100, 152, 15); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.10)'; rr(ctx, -50, -104, 100, 28, 15); ctx.fill();
  ctx.restore();
}

/* ---------------- 撕頁 ---------------- */
// 撕下來的頁面輪廓：左緣是撕過的鋸齒邊（落在裝訂孔與紅色邊線之間），其餘三邊超出畫布
const TEAR_X = 112;
const TEAR_CACHE = {};
function tearPath(W, H, seed) {
  const key = W + 'x' + H + '|' + seed;
  if (TEAR_CACHE[key]) return TEAR_CACHE[key];
  const p = new Path2D();
  p.moveTo(W + 80, -80); p.lineTo(W + 80, H + 80);
  for (let y = H + 80; y >= -80; y -= 6) {
    const wave = (vnoise(y / 52, seed + 911) - 0.5) * 20;
    const jag = (h3(Math.round(y / 6), seed, 977) - 0.5) * 10;
    p.lineTo(TEAR_X + wave + jag, y);
  }
  p.closePath();
  TEAR_CACHE[key] = p;
  return p;
}

/* ---------------- 筆的狀態 ---------------- */
function ease(u) { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u); }
// 筆不在畫面上時的落點：從最近的邊緣出去或進來。
// 筆身往右上延伸約 350×60 px、陰影再往下約 40 px，所以留 90 px 餘量，確保整支筆都在畫面外。
function offBoard(x, y, W, H) {
  const m = 90, dR = W + m - x, dB = H + m - y, dT = y + m;
  if (dR <= dB && dR <= dT) return [W + m, y];
  if (dB <= dT) return [x, H + m];
  return [x, -m];
}
function penState(scene, t, liveTip) {
  const ks = scene.penKeys;
  if (!ks || !ks.length) return null;
  const IN = 0.55, OUT = 0.55, first = ks[0], last = ks[ks.length - 1];
  if (t < first.t0 - IN || t > last.t1 + OUT) return null;
  const ers = scene.erases || [];
  for (let i = 0; i < ks.length; i++) {
    const k = ks[i];
    if (t >= k.t0 && t < k.t1) return { x: liveTip ? liveTip[0] : k.from[0], y: liveTip ? liveTip[1] : k.from[1], lift: 0 };
    if (i + 1 < ks.length && t >= k.t1 && t < ks[i + 1].t0) {
      const n = ks[i + 1];
      // 這段空檔裡有換場：筆先滑出畫面，換場期間不在場，換場後再從畫面外滑到下一筆的起點
      const er = ers.find(e => e.t0 >= k.t1 && e.t0 < n.t0);
      if (er) {
        if (t < er.t0) {
          const d = er.t0 - k.t1;
          if (d < 1e-6) return null;
          const u = ease((t - k.t1) / d), p = offBoard(k.to[0], k.to[1], scene.W, scene.H);
          return { x: k.to[0] + (p[0] - k.to[0]) * u, y: k.to[1] + (p[1] - k.to[1]) * u, lift: 0.6 * u };
        }
        if (t <= er.t1) return null;
        const d = n.t0 - er.t1;
        if (d < 1e-6) return { x: n.from[0], y: n.from[1], lift: 0 };
        const u = ease((t - er.t1) / d), p = offBoard(n.from[0], n.from[1], scene.W, scene.H);
        return { x: p[0] + (n.from[0] - p[0]) * u, y: p[1] + (n.from[1] - p[1]) * u, lift: 0.6 * (1 - u) };
      }
      const u = (t - k.t1) / (n.t0 - k.t1), e = ease(u);
      return { x: k.to[0] + (n.from[0] - k.to[0]) * e, y: k.to[1] + (n.from[1] - k.to[1]) * e, lift: Math.sin(Math.PI * u) };
    }
  }
  if (t < first.t0) { const u = ease(1 - (first.t0 - t) / IN); return { x: first.from[0] + (1 - u) * 300, y: first.from[1] + (1 - u) * 360, lift: 1 - u }; }
  const u = ease((t - last.t1) / OUT);
  return { x: last.to[0] + u * 300, y: last.to[1] + u * 360, lift: u };
}

/* ---------------- 抹布 ---------------- */
function drawCloth(ctx, x, y) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(0.12);
  ctx.save(); ctx.translate(13, 17); ctx.filter = 'blur(10px)'; ctx.fillStyle = 'rgba(0,0,0,0.20)';
  rr(ctx, -72, -92, 144, 184, 40); ctx.fill(); ctx.restore();
  ctx.fillStyle = '#dfe9f2'; rr(ctx, -72, -92, 144, 184, 40); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.60)'; rr(ctx, -72, -92, 144, 62, 40); ctx.fill();
  ctx.strokeStyle = 'rgba(120,150,180,0.42)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-42, -32); ctx.quadraticCurveTo(0, -18, 46, -36); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-48, 22); ctx.quadraticCurveTo(-4, 38, 42, 20); ctx.stroke();
  ctx.restore();
}

/* ---------------- 算一幀 ---------------- */
function renderFrame(scene, t, kind, opts) {
  opts = opts || {};
  const W = scene.W, H = scene.H, style = inkStyle(kind);
  const board = getBoard(kind, W, H, scene.seed);
  const out = createCanvas(W, H), octx = out.getContext('2d');
  const cam = scene.camera ? scene.camera(t) : 1;
  const setCam = c => { c.translate(W / 2, H / 2); c.scale(cam, cam); c.translate(-W / 2, -H / 2); };
  const boil = Math.floor(t * BOIL_FPS);
  const isGrid = kind === 'grid';

  // 方格本用撕頁轉場：找出最近一次已經開始的轉場
  let tearGi = -1;
  if (isGrid) {
    for (let gi = 0; gi < scene.groups.length; gi++) {
      const tr = scene.groups[gi].transition;
      if (tr && t >= tr.t0) tearGi = gi;
    }
  }
  const tearTr = tearGi >= 0 ? scene.groups[tearGi].transition : null;
  const tearActive = !!tearTr && t <= tearTr.t1;

  // 離屏的墨跡圖層用場景座標（不套相機），合成到輸出畫布時才跟著相機一起推近
  const ink = createCanvas(W, H), ictx = ink.getContext('2d');
  const old = tearActive ? createCanvas(W, H) : null;

  let tip = null, wipe = null;
  for (let gi = 0; gi < scene.groups.length; gi++) {
    const g = scene.groups[gi];
    let target = ictx;
    if (isGrid) {
      if (tearActive && gi === tearGi) target = old.getContext('2d');
      else if (gi <= tearGi) continue;   // 這一頁已經被撕走了
    }
    for (const st of g.strokes) {
      if (st.mode === 'hi' || t <= st.t0) continue;
      const p = Math.min(1, (t - st.t0) / (st.t1 - st.t0));
      const r = drawStroke(target, st, p, boil, style);
      if (p < 1) tip = r.tip;
    }
    const tr = g.transition;
    if (!tr || t < tr.t0 || isGrid) continue;
    // 擦拭：把掃過的路徑從墨跡層挖掉；擦完之後遮罩持續生效
    const part = t >= tr.t1 ? tr.pts : partial(tr.pts, cumLen(tr.pts), (t - tr.t0) / (tr.t1 - tr.t0));
    target.save(); target.globalCompositeOperation = 'destination-out';
    target.lineWidth = tr.w; target.lineCap = 'round'; target.lineJoin = 'round';
    target.beginPath(); part.forEach((q, k) => k ? target.lineTo(q[0], q[1]) : target.moveTo(q[0], q[1])); target.stroke();
    target.restore();
    const s = eraserState(tr, t);
    if (s) wipe = { s: s, tr: tr, part: part };
  }

  setCam(octx);
  octx.drawImage(board, 0, 0);

  // 白板：抹布擦過會留下淡淡的水痕，幾秒內淡掉
  if (kind === 'whiteboard') {
    for (const g of scene.groups) {
      const tr = g.transition;
      if (!tr || t < tr.t0 || t > tr.t1 + 2.2) continue;
      const part = t >= tr.t1 ? tr.pts : partial(tr.pts, cumLen(tr.pts), (t - tr.t0) / (tr.t1 - tr.t0));
      const fade = t > tr.t1 ? Math.max(0, 1 - (t - tr.t1) / 2.2) : 1;
      // 寬度要略大於道距，四道才會連成一片濕痕；邊緣柔化；限制在板面內不沾到鋁框
      octx.save(); octx.beginPath(); octx.rect(32, 32, W - 64, H - 64); octx.clip();
      octx.globalAlpha = 0.065 * fade; octx.strokeStyle = '#8fa6bd'; octx.filter = 'blur(14px)';
      octx.lineWidth = tr.w * 0.98; octx.lineCap = 'round'; octx.lineJoin = 'round';
      octx.beginPath(); part.forEach((q, k) => k ? octx.lineTo(q[0], q[1]) : octx.moveTo(q[0], q[1])); octx.stroke();
      octx.restore();
    }
  }

  ictx.setTransform(1, 0, 0, 1, 0, 0);
  applyTexture(ictx, kind, W, H);
  octx.drawImage(ink, 0, 0);

  // 螢光筆：每一筆直接畫在輸出上（重疊處會疊兩次，與既有影片一致）。
  // 轉場進行中：每一筆先畫到暫存圖層、挖掉板擦掃過的路徑再合成回去，筆畫才會跟著板擦逐步消失；
  // 撕頁時：改畫在舊頁上跟著走（見下方）。
  for (let gi = 0; gi < scene.groups.length; gi++) {
    const g = scene.groups[gi], tr = g.transition;
    if (isGrid && gi <= tearGi) continue;   // 這一頁已經被撕走，或正在被撕
    if (tr && t >= tr.t1 && !isGrid) continue;   // 整組已經被擦掉
    const wiping = !!tr && t >= tr.t0 && !isGrid;
    const part = wiping ? partial(tr.pts, cumLen(tr.pts), (t - tr.t0) / (tr.t1 - tr.t0)) : null;
    for (const st of g.strokes) {
      if (st.mode !== 'hi' || t <= st.t0) continue;
      const p = Math.min(1, (t - st.t0) / (st.t1 - st.t0));
      if (!wiping) {
        octx.save(); octx.globalCompositeOperation = style.hi.op;
        drawStroke(octx, st, p, boil, style);
        octx.restore();
        continue;
      }
      const tmp = createCanvas(W, H), tctx = tmp.getContext('2d');
      drawStroke(tctx, st, p, boil, style);
      tctx.globalCompositeOperation = 'destination-out';
      tctx.lineWidth = tr.w; tctx.lineCap = 'round'; tctx.lineJoin = 'round';
      tctx.beginPath(); part.forEach((q, k) => k ? tctx.lineTo(q[0], q[1]) : tctx.moveTo(q[0], q[1])); tctx.stroke();
      octx.save(); octx.globalCompositeOperation = style.hi.op; octx.drawImage(tmp, 0, 0); octx.restore();
    }
  }

  // 撕頁：舊頁沿裝訂孔右側撕下（鋸齒邊），抬起後往右上抽走，露出底下的新頁
  if (tearActive) {
    const page = createCanvas(W, H), pctx = page.getContext('2d');
    setCam(pctx);
    pctx.drawImage(board, 0, 0);
    const oc = old.getContext('2d');
    oc.setTransform(1, 0, 0, 1, 0, 0);
    applyTexture(oc, kind, W, H);
    pctx.drawImage(old, 0, 0);
    // 舊頁上的螢光筆：畫在紙面上才會正確相乘，撕下來時一起帶走
    pctx.save(); pctx.globalCompositeOperation = style.hi.op;
    for (const st of scene.groups[tearGi].strokes) {
      if (st.mode !== 'hi' || t <= st.t0) continue;
      drawStroke(pctx, st, Math.min(1, (t - st.t0) / (st.t1 - st.t0)), boil, style);
    }
    pctx.restore();
    const u = (t - tearTr.t0) / (tearTr.t1 - tearTr.t0);
    const p = ease(u);
    const lift = ease(Math.min(1, u / 0.16));   // 抬起：陰影、放大、紙纖維白邊都跟著它從 0 長出來
    const tp = tearPath(W, H, scene.seed);
    pctx.globalCompositeOperation = 'destination-in';
    pctx.fillStyle = '#000'; pctx.fill(tp);
    pctx.globalCompositeOperation = 'source-over';
    pctx.strokeStyle = 'rgba(255,255,255,' + (0.85 * lift).toFixed(3) + ')';
    pctx.lineWidth = 3.2; pctx.lineJoin = 'round'; pctx.stroke(tp);
    // 舊頁畫布已經套過一次相機，這裡在未套相機的座標下畫，頁面內容才會與底下的新頁一致
    octx.save(); octx.setTransform(1, 0, 0, 1, 0, 0);
    octx.translate(W / 2 + W * 1.12 * p, H / 2 - H * 0.34 * p);
    octx.rotate(0.30 * p);
    octx.scale(1 + 0.025 * lift, 1 + 0.025 * lift);
    octx.shadowColor = 'rgba(0,0,0,' + (0.34 * lift * (1 - 0.35 * p)).toFixed(3) + ')';
    octx.shadowBlur = 6 + 40 * lift; octx.shadowOffsetX = 3 + 17 * lift; octx.shadowOffsetY = 4 + 22 * lift;
    octx.drawImage(page, -W / 2, -H / 2);
    octx.restore();
  }

  if (wipe) { if (kind === 'whiteboard') drawCloth(octx, wipe.s.x, wipe.s.y); else drawEraser(octx, wipe.s.x, wipe.s.y); }

  // 預設只畫筆（手勢目前不夠準確）；opts.pen 傳 'hand' 可恢復手
  const mode = opts.pen === undefined ? 'pen' : opts.pen;
  if (mode !== 'none') {
    const pen = penState(scene, t, tip);
    if (pen) drawPen(octx, pen.x, pen.y, pen.lift, style.pen, mode === 'hand');
  }
  return out;
}

module.exports = { createScene, renderFrame, inkStyle, GLYPHS, loadHanzi, BOIL_FPS, penState };
