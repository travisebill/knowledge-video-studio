'use strict';
// 用法：
//   node tools/render.js --scene buildCycle             只檢查時間軸並印出時間分布（重疊會直接失敗）
//   node tools/render.js --still 3,8,12 --board whiteboard,grid,chalk --out previews
//   node tools/render.js --range 0,32 --fps 30 --board whiteboard --out frames/wb --jpeg
//   node tools/render.js --range 0,32 --fps 30 --board whiteboard --out frames/wb --jpeg --resume
//                                                        （接續中斷的渲染；目標目錄已有影格時必須加）
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const scenes = require('../src/scene');
const { renderFrame } = require('../src/engine');

function args(argv) {
  const o = {};
  for (let i = 2; i < argv.length; i++) {
    if (!argv[i].startsWith('--')) continue;
    const k = argv[i].slice(2), v = argv[i + 1];
    if (v === undefined || v.startsWith('--')) o[k] = true; else { o[k] = v; i++; }
  }
  return o;
}
const a = args(process.argv);
const name = a.scene || 'build';
if (typeof scenes[name] !== 'function') {
  console.error('src/scene.js 沒有匯出 ' + name + '；可用：' + Object.keys(scenes).join(', '));
  process.exit(1);
}
const scene = scenes[name]();
if (scene.overlaps.length) { console.error('時間軸重疊（會出現多支筆）：', JSON.stringify(scene.overlaps)); process.exit(1); }
const boards = String(a.board || 'whiteboard,grid,chalk').split(',');
const pen = a.pen === undefined ? undefined : String(a.pen);
const root = path.resolve(__dirname, '..');

// 時間分布：片長花在寫字、畫圖、螢光筆、筆與筆之間、換場各多少秒
function profile(sc) {
  const st = sc.strokes, r = x => Math.round(x * 100) / 100;
  const isHz = q => !!q.clip, isHi = q => q.mode === 'hi' && !q.clip, isShape = q => !q.clip && q.mode !== 'hi';
  const sec = f => st.reduce((acc, q) => (f(q) ? acc + q.t1 - q.t0 : acc), 0);
  const cnt = f => st.filter(f).length;
  const inTrans = (a0, a1) => sc.erases.reduce((acc, e) => acc + Math.max(0, Math.min(a1, e.t1) - Math.max(a0, e.t0)), 0);
  let between = 0;
  for (let i = 0; i + 1 < st.length; i++) between += Math.max(0, st[i + 1].t0 - st[i].t1 - inTrans(st[i].t1, st[i + 1].t0));
  return {
    scene: name, DUR: r(sc.DUR), strokes: st.length,
    hanzi: { strokes: cnt(isHz), seconds: r(sec(isHz)) },
    shapes: { strokes: cnt(isShape), seconds: r(sec(isShape)) },
    highlighter: { strokes: cnt(isHi), seconds: r(sec(isHi)) },
    betweenStrokes: r(between),
    transitions: { count: sc.erases.length, seconds: r(sc.erases.reduce((acc, e) => acc + e.t1 - e.t0, 0)) }
  };
}

if (a.still) {
  const times = String(a.still).split(',').map(Number);
  for (const b of boards) {
    const dir = path.join(root, a.out || 'previews', b);
    fs.mkdirSync(dir, { recursive: true });
    for (const t of times) {
      const f = path.join(dir, 't' + t.toFixed(2).padStart(5, '0') + '.png');
      fs.writeFileSync(f, renderFrame(scene, t, b, { pen }).toBuffer('image/png'));
      console.log(f);
    }
  }
} else if (a.range) {
  const [t0, t1] = String(a.range).split(',').map(Number);
  const fps = Number(a.fps || 30);
  for (const b of boards) {
    const dir = path.join(root, a.out || 'frames', b);
    fs.mkdirSync(dir, { recursive: true });
    const f0 = Math.round(t0 * fps), f1 = Math.round(t1 * fps);
    const ext = a.jpeg ? 'jpg' : 'png';
    // 目錄裡已有影格時預設拒絕：場景或引擎一改，舊影格會被悄悄混進成片
    const have = fs.readdirSync(dir).filter(f => /^f\d+\./.test(f)).length;
    if (have && !a.resume) {
      console.error('目錄已有 ' + have + ' 幀：' + dir + '。請換一個新的輸出目錄，或加 --resume 接續中斷的渲染');
      process.exit(1);
    }
    for (let f = f0; f < f1; f++) {
      const file = path.join(dir, 'f' + String(f).padStart(6, '0') + '.' + ext);
      if (fs.existsSync(file)) continue;
      const cv = renderFrame(scene, f / fps, b, { pen });
      fs.writeFileSync(file, a.jpeg ? cv.toBuffer('image/jpeg', 92) : cv.toBuffer('image/png'));
    }
    console.log(dir + ' ' + (f1 - f0) + ' frames');
    if (a.sheet) {
      const sheet = path.join(root, a.out || 'frames', b + '-sheet.jpg');
      const r = spawnSync('ffmpeg', ['-y', '-nostdin', '-framerate', String(fps),
        '-start_number', String(f0), '-i', path.join(dir, 'f%06d.' + (a.jpeg ? 'jpg' : 'png')),
        '-vf', 'select=not(mod(n\\,4)),scale=640:-1,tile=4x3', '-frames:v', '1', '-update', '1', '-q:v', '3', sheet], { encoding: 'utf8' });
      if (r.status !== 0) { console.error((r.stderr || '').slice(-600)); process.exit(1); }
      console.log(sheet);
    }
  }
} else {
  console.log(JSON.stringify(profile(scene)));
}
