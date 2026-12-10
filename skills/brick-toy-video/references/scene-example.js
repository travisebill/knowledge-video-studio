'use strict';
// 村莊示範場景：草地、兩棟房子、三棵樹、水井、人物與動物，一塊一塊蓋起來。
// 匯出 buildVillage()，回傳 S.finish()。時間單位是秒。
//
// 擺放原則：高的東西放後排或左緣，前方留一塊空地。高處的方塊會擋住它「後上方」一條斜帶的地面，
// 人物與動物放在空地上才不會被屋頂或樹冠遮住。
const E = require('./engine'), K = require('./kit');

// 地表：草地為主，中央一條街、前方一條岔路、左前方的池塘與沙灘、右前方的田
function ground(x, y) {
  const pd = Math.pow((x - 4.5) / 2.2, 2) + Math.pow((y - 12.5) / 1.8, 2);
  if (pd < 1) return 'water';
  if (pd < 1.9) return 'sand';
  if (y === 8 && x >= 2 && x <= 19) return 'path';
  if ((x === 9 || x === 10) && y >= 9) return 'path';
  if ((x === 5 && y === 7) || (x === 17 && (y === 6 || y === 7))) return 'path';
  if (x >= 13 && x <= 17 && y >= 14) return 'crop';
  return 'grass';
}

function buildVillage() {
  const S = E.createScene({ W: 1920, H: 1080, blocks: K.BLOCKS });

  // 0–3.6 秒：鋪地形（從後角往前掃）
  K.build(S, K.terrain(22, 16, ground), { x: 0, y: 0, z: -2, t0: 0, dur: 3.6, order: 'wave' });

  // 3.6–14.2 秒：兩棟房子由下而上蓋起
  K.build(S, K.house({ w: 7, d: 5, h: 3, chimney: true }), { x: 1, y: 1, z: 1, t0: 3.6, dur: 6.8 });
  K.build(S, K.house({ w: 5, d: 4, h: 3, roof: 'slate' }), { x: 15, y: 1, z: 1, t0: 10.4, dur: 3.8 });

  // 14.8–19.7 秒：種樹、蓋水井、堆草堆
  K.build(S, K.tree({ kind: 'oak' }), { x: 0, y: 8, z: 1, t0: 14.8, dur: 2.2 });
  K.build(S, K.tree({ kind: 'birch', h: 6, r: 1 }), { x: 0, y: 13, z: 1, t0: 15.8, dur: 1.8 });
  K.build(S, K.tree({ kind: 'pine' }), { x: 10, y: 0, z: 1, t0: 16.6, dur: 2.0 });
  K.build(S, K.well(), { x: 16, y: 9, z: 1, t0: 17.4, dur: 2.0 });
  const hay = K.model(2, 1, 1);   // 兩捆草堆，各一格高：疊到兩格高會擋住後方的角色
  K.box(hay, 0, 0, 0, 1, 0, 0, 'hay');
  K.build(S, hay, { x: 11, y: 15, z: 1, t0: 19.2, dur: 0.5 });

  // 19.6 秒起：人物與動物冒出來、在中央的空地走動。move 的每一筆是 [時間, x, y, z]
  const walk = function (mdl, t0, pts, o) {
    const move = [[t0 + 0.6, pts[0][0], pts[0][1], 1]];
    for (let i = 1; i < pts.length; i++) move.push([t0 + 0.6 + pts[i][2], pts[i][0], pts[i][1], 1]);
    return K.spawn(S, mdl, Object.assign({ x: pts[0][0], y: pts[0][1], z: 1, t0: t0, move: move, bob: 0.14, hop: 0.6, linear: true }, o || {}));
  };
  walk(K.person(), 19.6, [[5.6, 8.5, 0], [7.6, 10.4, 2.6], [8.4, 11.2, 4.0]]);
  walk(K.person({ shirt: 'red', hair: 'black', pants: 'blue' }), 19.9, [[14.4, 13.2, 0], [14.0, 11.8, 2.2], [13.4, 11.2, 4.2]]);
  walk(K.sheep(), 20.2, [[4.8, 9.9, 0], [6.0, 10.6, 3.0]]);
  walk(K.pig(), 20.5, [[10.8, 10.4, 0], [11.6, 12.6, 3.0], [10.3, 13.4, 5.0]]);
  walk(K.cow(), 20.8, [[11.6, 9.5, 0], [9.4, 9.3, 3.4]], { flip: true });
  walk(K.sheep(), 21.1, [[8.6, 13.8, 0], [7.2, 14.8, 3.0]], { flip: true });
  walk(K.chicken(), 21.4, [[9.2, 14.9, 0], [10.0, 15.2, 2.2]]);
  walk(K.chicken(), 21.7, [[13.6, 14.3, 0], [15.0, 14.7, 2.2]], { flip: true });

  // 字幕
  S.at(0.3); S.caption('先鋪草地', { t1: 3.6 });
  S.at(3.6); S.caption('再蓋房子', { t1: 10.4 });
  S.at(10.4); S.caption('第二棟房子', { t1: 14.4 });
  S.at(14.4); S.caption('種樹、挖水井', { t1: 19.6 });
  S.at(19.6); S.caption('人物與動物住進來', { t1: 26 });
  S.at(26); S.caption('方塊世界', { t1: 30 });

  // 鏡頭：全景 → 推近第一棟 → 橫移到第二棟 → 拉回全景 → 推近中央空地 → 拉回全景
  const wide = E.fitCamera(S), W = [wide.x, wide.y, wide.zoom];
  const A = K.cam(0, 5.5, 4.5, 2.5, 1.5).slice(1), B = K.cam(0, 18, 3.5, 2.5, 1.5).slice(1), F = K.cam(0, 9.5, 11, 2, 1.5).slice(1);
  S.cam([[0].concat(W), [3.0].concat(W), [5.0].concat(A), [9.8].concat(A), [11.4].concat(B), [14.2].concat(B), [15.8].concat(W),
    [20.2].concat(W), [22.6].concat(F), [25.6].concat(F), [27.6].concat(W), [30].concat(W)]);
  return S.finish();
}

module.exports = { buildVillage: buildVillage, ground: ground };
