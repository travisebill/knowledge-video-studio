'use strict';
// 用法：
//   node tools/render.js --scene buildVillage            只檢查時間軸
//   node tools/render.js --scene buildVillage --still 3,8 --out previews
//   node tools/render.js --scene buildVillage --range 0,30 --fps 24 --out frames/v1 --jpeg
//   node tools/render.js --scene buildVillage --range 0,30 --fps 24 --out frames/v1 --jpeg --resume
//                                                      （接續中斷的渲染；目標目錄已有影格時必須加）
//   node tools/render.js --scene buildVillage --range 19.6,30 --fps 24 --out frames/v1 --jpeg --force
//                                                      （場景改過後只重渲受影響的段落，覆寫該段已有的影格）
const fs = require('fs');
const path = require('path');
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
const name = a.scene || Object.keys(scenes)[0];
if (typeof scenes[name] !== 'function') {
  console.error('src/scene.js 沒有匯出 ' + name + '；可用：' + Object.keys(scenes).join(', '));
  process.exit(1);
}
const scene = scenes[name]();
const root = path.resolve(__dirname, '..');

if (a.still) {
  const times = String(a.still).split(',').map(Number);
  const dir = path.join(root, a.out || 'previews');
  fs.mkdirSync(dir, { recursive: true });
  for (const t of times) {
    const f = path.join(dir, 't' + t.toFixed(2).padStart(5, '0') + '.png');
    fs.writeFileSync(f, renderFrame(scene, t).toBuffer('image/png'));   // renderFrame 回傳共用的畫布，要立刻取出
    console.log(f);
  }
} else if (a.range) {
  const [t0, t1] = String(a.range).split(',').map(Number);
  const fps = Number(a.fps || 24);
  const dir = path.join(root, a.out || 'frames');
  fs.mkdirSync(dir, { recursive: true });
  const f0 = Math.round(t0 * fps), f1 = Math.round(t1 * fps);
  const ext = a.jpeg ? 'jpg' : 'png';
  // 目錄裡已有影格時預設拒絕：場景或引擎一改，舊影格會被悄悄混進成片
  const have = fs.readdirSync(dir).filter(f => /^f\d+\./.test(f)).length;
  if (have && !a.resume && !a.force) {
    console.error('目錄已有 ' + have + ' 幀：' + dir + '。請換一個新的輸出目錄，或加 --resume 接續中斷的渲染');
    process.exit(1);
  }
  for (let f = f0; f < f1; f++) {
    const file = path.join(dir, 'f' + String(f).padStart(6, '0') + '.' + ext);
    if (fs.existsSync(file) && !a.force) continue;
    const cv = renderFrame(scene, f / fps);
    fs.writeFileSync(file, a.jpeg ? cv.toBuffer('image/jpeg', 95) : cv.toBuffer('image/png'));
  }
  console.log(dir + ' ' + (f1 - f0) + ' frames');
} else {
  let cells = 0;
  for (const m of scene.models) cells += m.vox.size;
  console.log(JSON.stringify({ scene: name, DUR: scene.DUR, models: scene.models.length, blocks: cells, captions: scene.captions.length, cameraKeys: scene.cams.length }));
}
