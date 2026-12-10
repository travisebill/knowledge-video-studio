'use strict';
// 零件庫的陳列（檢查造型用）：
//   node tools/render.js --scene buildLineup --still 1,1.25 --out previews
// 這裡陳列的是 parts.js 的零件；自己在 scene.js 寫的零件要另外渲染靜幀檢查。
const { createScene } = require('./engine');
const K = require('./kit');
const P = require('./parts');

function put(S, o, x, y, extra) {
  S.puppet(Object.assign(o, { x: x, y: y, t0: 0, t1: 10, enter: { from: 'none' }, exit: { to: 'none' } }, extra || {}));
}

function buildLineup() {
  const S = createScene({ W: 1920, H: 1080 });
  const W = [0, 10, 10, 10];
  put(S, P.figure({ robe: K.RED, hat: 'guan', staff: true, front: -0.5 }), 150, 520);
  put(S, P.figure({ robe: K.INDIGO, hat: 'cloth', beard: false, phase: 1 }), 340, 520);
  put(S, K.flip(P.figure({ robe: K.CREAM, hat: 'turban', hatColor: '#8fbfb6', phase: 3 })), 540, 520);
  put(S, P.camel({}), 800, 520);
  put(S, P.camel({ walk: W, blanket: K.INDIGO, phase: 1 }), 1150, 520);
  put(S, K.flip(P.horse({ rider: { robe: '#2f5d3a' }, walk: W })), 1500, 520);
  put(S, P.horse({ rider: { robe: '#2f5d3a', arm: -0.5 }, gallop: true, walk: W }), 1770, 520);
  put(S, P.gate({}), 300, 1050);
  put(S, P.town({}), 900, 1050);
  put(S, P.palm({}), 1400, 1050);
  put(S, P.sun({}), 1600, 760);
  put(S, P.dune({ w: 500, h: 100, n: 2 }), 1700, 1040);
  return S.finish();
}

module.exports = { buildLineup };
