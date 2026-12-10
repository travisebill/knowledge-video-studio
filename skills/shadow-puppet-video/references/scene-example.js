'use strict';
// 皮影起點場景：複製到專案的 src/scene.js 後改寫。
// 示範兩件事：
//   1. 用 kit.js 的工具自己寫一個零件（這裡是戴盔的戰士）；換題材時換的就是這一段
//   2. 用 parts.js 現成的零件與通用景物搭分鏡
const { createScene } = require('./engine');
const K = require('./kit');
const P = require('./parts');

const GROUND = 900;                       // 人物與動物的腳底
const IN = { from: 'none' }, OUT = { to: 'none' };

// 自寫零件：戴盔的戰士。原點在腳底、朝右、高約 350。
// 造型是「部位陣列」：先畫後面的（腿、軀幹），再畫前面的（手臂、頭、盔）。
// 換題材時改這裡的形狀與顏色就好，引擎與布幕不用動。
function warrior(o) {
  o = o || {};
  const robe = o.robe || K.INDIGO, trim = o.trim || K.AMBER;
  return {
    parts: [
      { pts: K.limb([-14, -150], [-18, -10], 14, 10), color: K.DARK },                                    // 0 後腿
      { pts: K.limb([14, -150], [18, -10], 14, 10), color: K.DARK },                                      // 1 前腿
      { pts: [[-32, -252], [32, -254], [40, -160], [44, -130], [-44, -130], [-40, -160]], color: robe,
        holes: { type: 'slits', bbox: [-26, -240, 26, -150], step: 18, w: 2.6 } },                         // 2 袍
      { pts: K.limb([20, -240], [64, -200], 13, 10), color: robe, pivot: [20, -240], angle: o.arm || 0 },  // 3 手臂（可轉動）
      { path: function (c) { K.blob(c, [[0, -322], [26, -312], [34, -288], [26, -266], [0, -258], [-22, -268], [-28, -292], [-18, -314]]); }, color: K.SKIN,
        detail: function (c) {   // 五官：detail 畫在部位上，用 K.INK 的線
          c.beginPath();
          c.moveTo(9, -280); c.quadraticCurveTo(16, -286, 24, -280);
          c.moveTo(7, -288); c.quadraticCurveTo(16, -294, 26, -287);
          c.moveTo(15, -268); c.lineTo(23, -269);
          c.strokeStyle = K.INK; c.lineWidth = 3; c.lineCap = 'round'; c.stroke();
        } },   // 4 頭
      { pts: [[-34, -300], [34, -300], [30, -336], [0, -352], [-30, -336]], color: trim,
        holes: { type: 'dots', bbox: [-24, -330, 24, -316], step: 14, r: 2.6 } },                         // 5 盔
      { pts: [[-42, -168], [42, -168], [42, -152], [-42, -152]], color: trim }                            // 6 腰帶
    ],
    rods: [{ part: 2, at: [0, -190], lean: 0.03, alpha: 0.45 }],
    sway: { amp: 0.012, period: 3.1, phase: o.phase || 0 }
  };
}

function buildDemo() {
  const S = createScene({ W: 1920, H: 1080 });

  // 分鏡一：戰士從城門走出來。clip 讓偶只出現在門洞右緣以右，看起來像從門裡出來
  const A = 9;
  const w1 = [1.2, 5.5, 5.5, A];          // [開始走, 停下, 再走, 結束]；第三個等於第二個表示走完就停住
  S.puppet(Object.assign(P.gate({}), { x: 300, y: GROUND, t0: 0.5, t1: A, enter: { from: 'below', dur: 0.8 }, exit: OUT }));
  S.puppet(Object.assign(P.ground({}), { x: 960, y: GROUND + 8, t0: 0.5, t1: A, enter: { from: 'below', dur: 0.8 }, exit: OUT }));
  S.at(1.6);
  S.plaque('長安', 300, 318, 72, { t1: A, rod: false, enter: IN, exit: OUT, speed: 8 });
  // 手臂的角度是關鍵幀：走到定位後舉手
  const arm = [[1.2, 0], [5.5, 0], [6.0, -0.6], [A, -0.6]];
  S.puppet(Object.assign(warrior({ robe: K.RED, trim: K.AMBER, phase: 0.3, arm: arm }), {
    t0: 1.2, t1: A, enter: IN, exit: OUT, posEase: 'linear', clip: [362, 0, 1920, 1080], pos: K.go(300, GROUND, w1, 110, 1.3, 2)
  }));
  S.puppet(Object.assign(P.camel({ walk: w1, phase: 0.8 }), {
    t0: 1.2, t1: A, enter: IN, exit: OUT, posEase: 'linear', clip: [362, 0, 1920, 1080], pos: K.go(0, GROUND, w1, 110, 1.3, 3)
  }));
  S.at(5.8);
  S.plaque('出使', 1400, 330, 84, { t1: A, rod: false, enter: IN, exit: OUT, speed: 8 });

  // 熄燈換場：8.5 到 9.5 之間燈滅再亮，游標移到 9.5
  S.blackout(8.5, 9.5);

  // 分鏡二：沙漠裡的駝隊
  const B = 17, w2 = [9.5, 15, 15, B];
  S.puppet(Object.assign(P.mountains({}), { x: 960, y: 650, t0: 9.5, t1: B, enter: IN, exit: OUT, depth: 0.55 }));
  S.puppet(Object.assign(P.sun({}), { x: 1500, y: 250, t0: 9.5, t1: B, enter: IN, exit: OUT }));
  S.puppet(Object.assign(P.dune({ color: K.TAN, h: 120, n: 4, ph: 2.2 }), { x: 900, y: 830, t0: 9.5, t1: B, enter: IN, exit: OUT }));
  S.puppet(Object.assign(P.camel({ blanket: K.INDIGO, rolls: [K.AMBER, K.RED, K.GREEN], walk: w2, phase: 0.8 }), {
    t0: 9.5, t1: B, enter: IN, exit: OUT, posEase: 'linear', pos: K.go(500, GROUND, w2, 70, 1.3, 3)
  }));
  S.at(11);
  S.plaque('西域', 1100, 300, 96, { t1: B, rod: false, enter: IN, exit: OUT, speed: 8 });

  return S.finish();
}

// 陳列（src/lineup.js）也併進來，這樣 render.js --scene buildLineup 可以直接跑
module.exports = Object.assign({ buildDemo: buildDemo }, require('./lineup'));
