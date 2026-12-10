'use strict';
// 皮影戲風格引擎：背光布幕 + 半透明皮革偶 + 操縱桿 + 離幕模糊 + 鏤空字牌 + 熄燈換場。
// 設計原則：同一個 t 一定產生同一張畫（不使用 Math.random / Date.now）。
//
// 媒材模型：
//   布幕  燈在幕後，畫面中央偏下最亮，越靠邊越暗；布面有經緯紋與幾道皺褶。
//   皮革  半透明色塊，用「相乘」疊在布幕上；重疊的部位會疊得更深，切口描一道暗邊。
//   鏤空  皮革上的孔洞與字牌的字都是「挖掉」，光直接穿過，所以比周圍亮。
//   離幕  偶離布幕越遠（越靠近燈），影子越大、越糊、越淡。depth 0 = 貼幕，1 = 很遠。
//   操縱桿 從偶的控制點一路延伸到幕框下方。
//   換場  熄燈再點燈；偶在暗的時候被撤走。
const { createCanvas, Path2D } = require('@napi-rs/canvas');
const fs = require('fs');
const path = require('path');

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

/* ---------------- 小工具 ---------------- */
function clamp(x, a, b) { return Math.min(b, Math.max(a, x)); }
function ease(u) { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }
function easeOut(u) { u = clamp(u, 0, 1); return 1 - (1 - u) * (1 - u); }
function easeIn(u) { u = clamp(u, 0, 1); return u * u; }
function cumLen(p) {
  const L = [0];
  for (let i = 1; i < p.length; i++) L.push(L[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  return L;
}
function partial(p, L, frac) {
  const target = L[L.length - 1] * clamp(frac, 0, 1);
  const out = [p[0]];
  for (let i = 1; i < p.length; i++) {
    if (L[i] <= target) { out.push(p[i]); continue; }
    const seg = L[i] - L[i - 1], u = seg > 0 ? (target - L[i - 1]) / seg : 0;
    out.push([p[i - 1][0] + (p[i][0] - p[i - 1][0]) * u, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * u]);
    break;
  }
  return out;
}
function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
// 關鍵幀：數字，或 [[t, 值], ...]；值可以是數字或 [x, y]，段內用平滑曲線
function lerp(a, b, u) {
  if (Array.isArray(a)) return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  return a + (b - a) * u;
}
function track(v, t) {
  if (typeof v === 'number') return v;
  if (!Array.isArray(v) || !v.length) return 0;
  if (t <= v[0][0]) return v[0][1];
  for (let i = 1; i < v.length; i++) {
    if (t <= v[i][0]) {
      const a = v[i - 1], b = v[i];
      return lerp(a[1], b[1], ease((t - a[0]) / Math.max(1e-6, b[0] - a[0])));
    }
  }
  return v[v.length - 1][1];
}
// 位置關鍵幀：[[t, x, y], ...]；段內的緩動由 mode 決定
//   'inout'（預設：頭尾慢、中間快） 'linear'（等速） 'in'（越來越快） 'out'（越來越慢）
function trackXY(v, t, mode) {
  if (t <= v[0][0]) return [v[0][1], v[0][2]];
  for (let i = 1; i < v.length; i++) {
    if (t <= v[i][0]) {
      const a = v[i - 1], b = v[i];
      const u = clamp((t - a[0]) / Math.max(1e-6, b[0] - a[0]), 0, 1);
      const e = mode === 'linear' ? u : mode === 'in' ? u * u : mode === 'out' ? 1 - (1 - u) * (1 - u) : ease(u);
      return [a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e];
    }
  }
  const l = v[v.length - 1];
  return [l[1], l[2]];
}
// 2D 仿射矩陣 [a, b, c, d, e, f]：x' = a x + c y + e，y' = b x + d y + f
function mul(m, n) {
  return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
          m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
          m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
}
function rotAbout(px, py, a) {
  const c = Math.cos(a), s = Math.sin(a);
  return [c, s, -s, c, px - (c * px - s * py), py - (s * px + c * py)];
}
function apply(m, x, y) { return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * f), g = Math.round(((n >> 8) & 255) * f), b = Math.round((n & 255) * f);
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}

/* ---------------- 中文筆順資料 ---------------- */
let HANZI = null;
function loadHanzi() {
  if (HANZI) return HANZI;
  let j = { chars: {} };
  try { j = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'hanzi.json'), 'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }   // 還沒烘焙：字元集合為空，S.plaque 會提示先烘焙
  HANZI = { box: j.box || 1024, base: j.baseline || 900, chars: j.chars };
  return HANZI;
}

/* ---------------- 布幕 ---------------- */
const SCREEN_CACHE = {};
function getScreen(W, H, seed) {
  const key = W + 'x' + H + '|' + seed;
  if (SCREEN_CACHE[key]) return SCREEN_CACHE[key];
  const c = createCanvas(W, H), ctx = c.getContext('2d');
  // 燈光：幕後的燈讓中央偏下最亮，越靠邊越暗
  const cx = W * 0.5, cy = H * 0.54;
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, H * 0.98);
  g.addColorStop(0, '#fffaf0'); g.addColorStop(0.28, '#fdf0cf'); g.addColorStop(0.62, '#efc880');
  g.addColorStop(0.88, '#c88a3e'); g.addColorStop(1, '#a06a2c');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // 布紋：細密的經緯線
  for (let y = 0; y < H; y += 3) { ctx.fillStyle = 'rgba(90,55,20,' + (0.008 + h3(seed, y, 1) * 0.018).toFixed(3) + ')'; ctx.fillRect(0, y + (h3(seed, y, 3) - 0.5) * 1.4, W, 1); }
  for (let x = 0; x < W; x += 3) { ctx.fillStyle = 'rgba(90,55,20,' + (0.006 + h3(seed, x, 2) * 0.016).toFixed(3) + ')'; ctx.fillRect(x + (h3(seed, x, 4) - 0.5) * 1.4, 0, 1, H); }
  // 纖維雜訊
  for (let i = 0; i < 16000; i++) {
    ctx.fillStyle = 'rgba(110,70,30,' + (0.03 + h3(seed, i, 13) * 0.06).toFixed(3) + ')';
    ctx.fillRect(h3(seed, i, 11) * W, h3(seed, i, 12) * H, 1.8, 1.8);
  }
  // 布面皺褶：幾道柔焦的斜線
  ctx.save(); ctx.filter = 'blur(26px)'; ctx.globalAlpha = 0.06; ctx.strokeStyle = '#5a3410'; ctx.lineWidth = 34; ctx.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const y = h3(seed, i, 31) * H, x0 = h3(seed, i, 32) * W * 0.5;
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.quadraticCurveTo(x0 + 300, y - 60 + h3(seed, i, 33) * 120, x0 + 760, y + 30); ctx.stroke();
  }
  ctx.restore();
  // 幕框的暗邊
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.52, W / 2, H / 2, H * 1.08);
  v.addColorStop(0, 'rgba(20,10,2,0)'); v.addColorStop(1, 'rgba(20,10,2,0.45)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  SCREEN_CACHE[key] = c;
  return c;
}

/* ---------------- 場景建構器 ---------------- */
function dirX(from) { return from === 'left' ? -1 : from === 'right' ? 1 : 0; }
function dirY(from) { return from === 'below' ? 1 : from === 'top' ? -1 : 0; }
function createScene(opts) {
  opts = opts || {};
  const S = { W: opts.W || 1920, H: opts.H || 1080, seed: opts.seed || 20261210, puppets: [], plaques: [], blackouts: [], cursor: 0, nextId: 1 };

  S.at = function (t) { S.cursor = t; return S; };
  S.wait = function (dt) { S.cursor += dt; return S; };

  function withMotion(p, o) {
    p.enter = Object.assign({ from: 'below', dur: 0.6, dist: 0 }, o.enter || {});
    if (!p.enter.dist) p.enter.dist = dirX(p.enter.from) ? S.W * 0.5 : S.H * 0.55;
    p.exit = Object.assign({ to: 'below', dur: 0.5, dist: 0 }, o.exit || {});
    if (!p.exit.dist) p.exit.dist = dirX(p.exit.to) ? S.W * 0.5 : S.H * 0.55;
    return p;
  }

  // 皮革偶。parts 依「父在前」排列；每個部位可帶 pivot（關節）、parent（父部位）、angle（關鍵幀）、holes（鏤空）。
  S.puppet = function (o) {
    o = o || {};
    const p = withMotion(Object.assign({
      id: S.nextId++, x: 0, y: 0, t0: S.cursor, t1: Infinity,
      depth: 0, alpha: 0.84, posEase: 'inout', sway: { amp: 0.012, period: 3.1, phase: 0 },
      parts: [], rods: []
    }, o), o);
    S.puppets.push(p);
    return p;
  };

  // 鏤空字牌：字一筆一筆「刻」出來（挖掉皮革，光穿過去）
  S.plaque = function (str, x, y, size, o) {
    o = o || {};
    const H = loadHanzi(), k = size / H.box, chars = [...str];
    const p = withMotion(Object.assign({
      id: S.nextId++, str: str, chars: chars, x: x, y: y, size: size, t0: S.cursor, t1: Infinity,
      color: '#7a1f1a', alpha: 0.86, speed: 4.2, sway: { amp: 0.010, period: 3.7, phase: 0 }, strokes: []
    }, o), o);
    let t = p.t0 + (p.enter.from === 'none' ? 0 : p.enter.dur) + 0.12;
    chars.forEach(function (ch, ci) {
      const g = H.chars[ch];
      if (!g) throw new Error('字元未烘焙：' + ch + '（先跑 node tools/bake-hanzi.js ' + str + '）');
      g.strokes.forEach(function (d, si) {
        const L = cumLen(g.medians[si]);
        const dur = Math.max(0.07, (L[L.length - 1] * k + 10) / (size * p.speed));
        p.strokes.push({ ci: ci, d: d, median: g.medians[si], L: L, t0: t, t1: t + dur });
        t += dur + 0.035;
      });
    });
    p.carveEnd = t;
    S.plaques.push(p);
    return p;
  };

  // 熄燈換場：t0 到 t1 之間燈滅再亮；偶在暗的時候撤走與換上
  S.blackout = function (t0, t1) {
    S.blackouts.push({ t0: t0, t1: t1, d: Math.min(0.4, (t1 - t0) / 2) });
    S.cursor = t1;
    return S;
  };

  S.finish = function () {
    let end = 0;
    for (const p of S.puppets) if (isFinite(p.t1)) end = Math.max(end, p.t1);
    for (const q of S.plaques) end = Math.max(end, isFinite(q.t1) ? q.t1 : q.carveEnd);
    S.DUR = end;
    const dur = S.DUR || 1;
    S.camera = function (t) { return 1 + 0.04 * Math.min(1, t / dur); };
    return S;
  };
  return S;
}

/* ---------------- 偶的狀態 ---------------- */
function motionState(p, t) {
  if (t < p.t0 || t > p.t1) return null;
  let x = p.x, y = p.y;
  if (p.pos) { const v = trackXY(p.pos, t, p.posEase); x = v[0]; y = v[1]; }
  if (p.enter.from !== 'none' && t < p.t0 + p.enter.dur) {
    const u = 1 - easeOut((t - p.t0) / p.enter.dur);
    x += dirX(p.enter.from) * u * p.enter.dist; y += dirY(p.enter.from) * u * p.enter.dist;
  }
  if (p.exit.to !== 'none' && t > p.t1 - p.exit.dur) {
    const u = easeIn((t - (p.t1 - p.exit.dur)) / p.exit.dur);
    x += dirX(p.exit.to) * u * p.exit.dist; y += dirY(p.exit.to) * u * p.exit.dist;
  }
  const rot = p.sway ? p.sway.amp * Math.sin(2 * Math.PI * (t - p.t0) / p.sway.period + p.sway.phase) : 0;
  const depth = p.depth === undefined ? 0 : clamp(track(p.depth, t), 0, 1);
  return { x: x, y: y, rot: rot, depth: depth };
}

/* ---------------- 畫偶 ---------------- */
function partPath(ctx, part) {
  if (part.pts) { part.pts.forEach(function (q, i) { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.closePath(); }
  else if (part.ellipse) { const e = part.ellipse; ctx.ellipse(e[0], e[1], e[2], e[3], e[4] || 0, 0, Math.PI * 2); }
  else if (part.path) part.path(ctx);
}
const LIGHT = 'rgba(255,247,224,0.92)';
function drawHoles(ctx, h) {
  if (Array.isArray(h)) { h.forEach(function (x) { drawHoles(ctx, x); }); return; }   // 可以給一組鏤空
  ctx.fillStyle = LIGHT; ctx.strokeStyle = LIGHT;
  if (h.type === 'dots') {
    const b = h.bbox, st = h.step || 24, r = h.r || 3.2;
    for (let y = b[1] + st * 0.5; y < b[3]; y += st) for (let x = b[0] + st * 0.5; x < b[2]; x += st) { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); }
  } else if (h.type === 'slits') {
    const b = h.bbox, st = h.step || 18;
    ctx.lineWidth = h.w || 3; ctx.lineCap = 'round';
    const hgt = b[3] - b[1];   // 斜線從下緣往右上畫；範圍要涵蓋整個框（含負座標）
    for (let s = -hgt; s < b[2] - b[0]; s += st) { ctx.beginPath(); ctx.moveTo(b[0] + s, b[3]); ctx.lineTo(b[0] + s + hgt, b[1]); ctx.stroke(); }
  } else if (h.type === 'ring') {
    for (let i = 0; i < h.n; i++) { const a = Math.PI * 2 * i / h.n + (h.phase || 0); ctx.beginPath(); ctx.arc(h.c[0] + h.r * Math.cos(a), h.c[1] + h.r * Math.sin(a), h.dot || 4, 0, 7); ctx.fill(); }
  }
}
function rivet(ctx, x, y) {
  ctx.fillStyle = 'rgba(40,22,8,0.85)'; ctx.beginPath(); ctx.arc(x, y, 5.5, 0, 7); ctx.fill();
  ctx.fillStyle = LIGHT; ctx.beginPath(); ctx.arc(x, y, 2.2, 0, 7); ctx.fill();
}
function rod(ctx, baseM, m, x, y, H, lean, w, a) {
  const p = apply(m, x, y);
  ctx.setTransform(baseM[0], baseM[1], baseM[2], baseM[3], baseM[4], baseM[5]);
  ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = a;
  ctx.strokeStyle = 'rgb(46,28,12)'; ctx.lineWidth = w; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0] + (lean || 0.05) * (H - p[1]), H + 80); ctx.stroke();
}
function drawPuppet(ctx, p, st, t, baseM, H) {
  const mats = [];
  for (let i = 0; i < p.parts.length; i++) {
    const part = p.parts[i];
    let m = part.parent === undefined ? [1, 0, 0, 1, 0, 0] : mats[part.parent];
    if (part.pivot) m = mul(m, rotAbout(part.pivot[0], part.pivot[1], track(part.angle === undefined ? 0 : part.angle, t)));
    mats.push(m);
  }
  const root = mul(baseM, [Math.cos(st.rot), Math.sin(st.rot), -Math.sin(st.rot), Math.cos(st.rot), st.x, st.y]);
  if (p.clip) {   // 只在這個矩形內看得見（例如從波浪後面升起來）
    ctx.save(); ctx.setTransform(baseM[0], baseM[1], baseM[2], baseM[3], baseM[4], baseM[5]);
    ctx.beginPath(); ctx.rect(p.clip[0], p.clip[1], p.clip[2] - p.clip[0], p.clip[3] - p.clip[1]); ctx.clip();
  }
  for (let i = 0; i < p.parts.length; i++) {
    const part = p.parts[i], m = mul(root, mats[i]);
    ctx.setTransform(m[0], m[1], m[2], m[3], m[4], m[5]);
    ctx.beginPath(); partPath(ctx, part);
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = part.alpha === undefined ? p.alpha : part.alpha;
    ctx.fillStyle = part.color; ctx.fill();
    if (!part.noOutline) {   // 切口比較暗，描一道暗邊
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 0.9;
      ctx.strokeStyle = shade(part.color, 0.45); ctx.lineWidth = part.lw || 3; ctx.lineJoin = 'round'; ctx.stroke();
    }
    if (part.holes) { ctx.save(); ctx.clip(); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; drawHoles(ctx, part.holes); ctx.restore(); }
    if (part.pivot && part.joint !== false) { ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; rivet(ctx, part.pivot[0], part.pivot[1]); }
    if (part.detail) { ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; part.detail(ctx); }
  }
  for (const r of p.rods) {
    const m = mul(root, mats[r.part === undefined ? 0 : r.part]);
    rod(ctx, baseM, m, r.at[0], r.at[1], H, r.lean, r.w || 5, r.alpha === undefined ? 0.55 : r.alpha);
  }
  if (p.clip) ctx.restore();
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}

/* ---------------- 畫字牌 ---------------- */
function drawPlaque(octx, layer, q, t, camM, W, H) {
  const st = motionState(q, t);
  if (!st) return;
  const lctx = layer.getContext('2d');
  lctx.setTransform(1, 0, 0, 1, 0, 0); lctx.globalCompositeOperation = 'source-over'; lctx.globalAlpha = 1; lctx.clearRect(0, 0, W, H);
  const adv = q.size * 1.06, tw = q.chars.length * adv, padX = q.size * 0.34, padY = q.size * 0.26;
  const x0 = q.x - tw / 2 - padX, y0 = q.y - q.size / 2 - padY, w = tw + padX * 2, h = q.size + padY * 2;
  lctx.globalAlpha = q.alpha; lctx.fillStyle = q.color; rr(lctx, x0, y0, w, h, q.size * 0.16); lctx.fill();
  lctx.globalAlpha = 0.9; lctx.strokeStyle = shade(q.color, 0.45); lctx.lineWidth = 3; lctx.stroke();
  // 邊框的一圈鏤空小孔
  lctx.globalCompositeOperation = 'destination-out'; lctx.globalAlpha = 1; lctx.fillStyle = '#000';
  const step = q.size * 0.16, r = q.size * 0.028, inset = q.size * 0.09;
  for (let x = x0 + inset; x <= x0 + w - inset + 0.1; x += step) {
    lctx.beginPath(); lctx.arc(x, y0 + inset, r, 0, 7); lctx.fill();
    lctx.beginPath(); lctx.arc(x, y0 + h - inset, r, 0, 7); lctx.fill();
  }
  for (let y = y0 + inset + step; y <= y0 + h - inset - step + 0.1; y += step) {
    lctx.beginPath(); lctx.arc(x0 + inset, y, r, 0, 7); lctx.fill();
    lctx.beginPath(); lctx.arc(x0 + w - inset, y, r, 0, 7); lctx.fill();
  }
  // 逐筆刻字：外框裁切 + 沿中線挖掉
  const HZ = loadHanzi(), k = q.size / HZ.box;
  lctx.lineWidth = 215; lctx.lineCap = 'round'; lctx.lineJoin = 'round';
  for (const s of q.strokes) {
    if (t <= s.t0) break;
    lctx.save();
    lctx.translate(q.x - tw / 2 + s.ci * adv, q.y - q.size / 2); lctx.scale(k, -k); lctx.translate(0, -HZ.base);
    lctx.clip(new Path2D(s.d));
    const part = partial(s.median, s.L, Math.min(1, (t - s.t0) / (s.t1 - s.t0)));
    lctx.beginPath(); part.forEach(function (pt, i) { if (i) lctx.lineTo(pt[0], pt[1]); else lctx.moveTo(pt[0], pt[1]); }); lctx.stroke();
    lctx.restore();
  }
  // 操縱桿（rod: false 可以不要，例如標題與地圖上的地名）
  if (q.rod !== false) {
    lctx.setTransform(1, 0, 0, 1, 0, 0); lctx.globalCompositeOperation = 'source-over'; lctx.globalAlpha = 0.55;
    lctx.strokeStyle = 'rgb(46,28,12)'; lctx.lineWidth = 5; lctx.lineCap = 'round';
    lctx.beginPath(); lctx.moveTo(q.x, y0 + h - 4); lctx.lineTo(q.x + 0.05 * (H - y0), H + 80); lctx.stroke();
  }
  lctx.globalAlpha = 1;
  // 合成：乘到布幕上，繞著桿頭微微搖晃
  octx.save();
  octx.setTransform(camM[0], camM[1], camM[2], camM[3], camM[4], camM[5]);
  octx.translate(st.x, st.y); octx.rotate(st.rot); octx.translate(-q.x, -q.y);
  octx.globalCompositeOperation = 'multiply';
  octx.drawImage(layer, 0, 0);
  octx.restore();
}

/* ---------------- 算一幀 ---------------- */
let LAYER = null;
function getLayer(W, H) {
  if (!LAYER || LAYER.width !== W || LAYER.height !== H) LAYER = createCanvas(W, H);
  return LAYER;
}
function renderFrame(scene, t) {
  const W = scene.W, H = scene.H;
  const out = createCanvas(W, H), octx = out.getContext('2d');
  const cam = scene.camera ? scene.camera(t) : 1;
  const camM = [cam, 0, 0, cam, (1 - cam) * W / 2, (1 - cam) * H / 2];
  octx.setTransform(camM[0], camM[1], camM[2], camM[3], camM[4], camM[5]);
  octx.drawImage(getScreen(W, H, scene.seed), 0, 0);
  const layer = getLayer(W, H);
  for (const p of scene.puppets) {
    const st = motionState(p, t);
    if (!st) continue;
    if (st.depth <= 0.001) { drawPuppet(octx, p, st, t, camM, H); continue; }
    // 離幕：先畫到白底的圖層，再帶模糊與放大乘回去
    const lctx = layer.getContext('2d');
    lctx.setTransform(1, 0, 0, 1, 0, 0); lctx.globalCompositeOperation = 'source-over'; lctx.globalAlpha = 1;
    lctx.fillStyle = '#ffffff'; lctx.fillRect(0, 0, W, H);
    drawPuppet(lctx, p, st, t, [1, 0, 0, 1, 0, 0], H);
    octx.save();
    octx.setTransform(camM[0], camM[1], camM[2], camM[3], camM[4], camM[5]);
    const s = 1 + 0.10 * st.depth;
    octx.translate(st.x, st.y); octx.scale(s, s); octx.translate(-st.x, -st.y);
    octx.filter = 'blur(' + (st.depth * 14).toFixed(2) + 'px)';
    octx.globalCompositeOperation = 'multiply'; octx.globalAlpha = 1 - 0.22 * st.depth;
    octx.drawImage(layer, 0, 0);
    octx.restore();
  }
  for (const q of scene.plaques) drawPlaque(octx, layer, q, t, camM, W, H);
  // 燈光微閃 + 熄燈
  let dark = 0.018 + 0.03 * vnoise(t * 2.3, scene.seed + 5);
  for (const b of scene.blackouts) {
    if (t <= b.t0 || t >= b.t1) continue;
    let u = 1;
    if (t < b.t0 + b.d) u = ease((t - b.t0) / b.d); else if (t > b.t1 - b.d) u = ease((b.t1 - t) / b.d);
    dark = Math.max(dark, 0.04 + 0.96 * u);
  }
  octx.setTransform(1, 0, 0, 1, 0, 0); octx.filter = 'none'; octx.globalAlpha = 1; octx.globalCompositeOperation = 'source-over';
  octx.fillStyle = 'rgba(16,8,2,' + dark.toFixed(3) + ')'; octx.fillRect(0, 0, W, H);
  return out;
}

module.exports = { createScene, renderFrame, loadHanzi };
