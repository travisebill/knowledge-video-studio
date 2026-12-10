'use strict';
// 積木玩具起點場景：複製到專案的 src/scene.js 後改寫。
// 示範：飛入、堆疊、印字平磚、字幕、抽換。座標與尺寸的單位是凸點間距。
const { createScene, BRICK_H } = require('./engine');
const K = require('./kit');

function buildDemo() {
  const S = createScene({ W: 1920, H: 1080 });
  S.cam([[0, -1.4, 2.2, 1.3], [10, -1.4, 2.2, 1.42]]);
  // 底：兩塊 2×4 拼成 4×4
  K.place(S, K.brick({ x: 0, y: 0, z: 0, w: 2, d: 4, color: K.YELLOW, t0: 0.6 }));
  K.place(S, K.brick({ x: 2, y: 0, z: 0, w: 2, d: 4, color: K.RED, t0: 1.0 }));
  // 上：兩塊 2×2（z 用磚塊高度疊上去）
  K.place(S, K.brick({ x: 0, y: 1, z: BRICK_H, w: 2, d: 2, color: K.BLUE, t0: 1.8 }));
  const green = K.place(S, K.brick({ x: 2, y: 1, z: BRICK_H, w: 2, d: 2, color: K.GREEN, t0: 2.2 }));
  // 印字平磚：沒有凸點，字印在頂面
  K.place(S, K.tile({ x: 0.5, y: 4.8, z: 0, w: 1, d: 3, text: '2', color: K.WHITE, t0: 3.0 }));
  S.at(3.4);
  S.caption('1 + 1 = 2', { t1: 8.6 });
  // 抽換：把綠的那塊抬起換成橘色
  K.swap(S, green, K.brick({ x: 2, y: 1, z: BRICK_H, w: 2, d: 2, color: K.ORANGE }), 5.0);
  return S.finish();
}

module.exports = { buildDemo: buildDemo };
