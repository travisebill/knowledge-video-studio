'use strict';
// 從 hanzi-writer-data 下載「這支影片實際用到」的字，寫成 data/hanzi.json。
// 筆順資料源自 Make Me a Hanzi，授權為 Arphic Public License，條款必須與資料放在一起（data/ARPHICPL.TXT）。
// 用法：node tools/bake-hanzi.js [--version 2.0.1] 分數加法通同母答案
const fs = require('fs');
const path = require('path');
const https = require('https');

const argv = process.argv.slice(2);
let ver = '2.0.1';   // 釘住版本：換版會改變筆順，同一個字在不同影片裡就會長得不一樣
const vi = argv.indexOf('--version');
if (vi >= 0) { ver = argv[vi + 1]; argv.splice(vi, 2); }
const CHARS = [...new Set(argv.join('').split('').filter(c => /\p{Script=Han}/u.test(c)))];
const DIR = path.join(__dirname, '..', 'data');
const OUT = path.join(DIR, 'hanzi.json');

function get(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'user-agent': 'classroom-sketch-bake' } }, res => {
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(res.statusCode + ' ' + url)); }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    }).on('error', reject);
  });
}

(async () => {
  if (!CHARS.length) { console.error('沒有中文字：node tools/bake-hanzi.js 分數加法'); process.exit(2); }
  if (!fs.existsSync(path.join(DIR, 'ARPHICPL.TXT'))) { console.error('缺少 data/ARPHICPL.TXT：筆順資料的授權條款必須與資料放在一起'); process.exit(2); }
  const base = 'https://cdn.jsdelivr.net/npm/hanzi-writer-data@' + ver + '/';
  const data = {};
  const missing = [];
  for (const ch of CHARS) {
    try {
      const j = JSON.parse(await get(base + encodeURIComponent(ch) + '.json'));
      const ok = Array.isArray(j.strokes) && Array.isArray(j.medians) && j.strokes.length === j.medians.length && j.strokes.length > 0;
      if (!ok) { missing.push(ch + ' (bad format)'); continue; }
      data[ch] = { strokes: j.strokes, medians: j.medians };
    } catch (e) { missing.push(ch + ' (' + e.message.slice(0, 40) + ')'); }
  }
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify({ source: 'hanzi-writer-data@' + ver, box: 1024, baseline: 900, chars: data }));
  console.log(JSON.stringify({ version: ver, baked: Object.keys(data).length, missing, bytes: fs.statSync(OUT).size }));
  if (missing.length) process.exit(1);
})();
