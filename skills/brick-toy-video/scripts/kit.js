'use strict';
// 積木玩具的零件與動作：顏色、磚塊／平板／平磚的選項，以及飛入、抬起、堆疊、拆解、抽換的排程。
// 座標：x 往右下、y 往左下、z 往上，單位是凸點間距；磚塊以最小角 (x, y, z) 與尺寸 (w, d, h) 表示。
const E = require('./engine');

// 玩具色：飽和的積木色；桌面保持自然木色，顏色只留給積木
const RED = '#c8281e', BLUE = '#1f5fbf', YELLOW = '#f0c929', GREEN = '#2f8f4a', ORANGE = '#e8792b';
const WHITE = '#f4f3ee', BLACK = '#23282d', GREY = '#a3a8ad', DGREY = '#5f666d', TAN = '#d8bd86', AZURE = '#3fb3c8';

const FLY = 12;   // 從畫面外飛入／飛出的高度（凸點間距）

function brick(o) { return Object.assign({ w: 2, d: 4, h: E.BRICK_H, studs: true }, o); }
function plate(o) { return Object.assign({ w: 2, d: 4, h: E.PLATE_H, studs: true }, o); }
function tile(o) { return Object.assign({ w: 2, d: 3, h: E.PLATE_H, studs: false, text: '' }, o); }

// 飛入並卡入：預設從正上方畫面外下來，落地後兩格回彈。from 是起點相對終點的位移。
function place(S, o) {
  o = o || {};
  return S.brick(Object.assign({}, o, { enter: { type: 'arc', dur: o.dur || 0.5, from: o.from || [0, 0, FLY], arc: o.arc || 0 } }));
}
// 抬起飛走：在 t1 之前 dur 秒開始往畫面外飛，t1 之後不再出現
function lift(b, t1, o) {
  o = o || {};
  b.t1 = t1; b.exit = { type: 'lift', dur: o.dur || 0.42, to: o.to || [0, 0, FLY] };
  return b;
}
// 依序堆疊：第 i 塊在 t0 + i * gap 落下
function stack(S, list, t0, gap) {
  return list.map(function (o, i) { return place(S, Object.assign({}, o, { t0: t0 + i * (gap === undefined ? 0.35 : gap) })); });
}
// 拆解：把一組磚塊從中心向外拉開（t0 → t1），保持到 t2，t3 收回；拉開時畫一條虛線連回原位
function explode(bricks, o) {
  o = o || {};
  const gap = o.gap === undefined ? 1 : o.gap, up = o.up || 0;
  let cx = 0, cy = 0;
  bricks.forEach(function (b) { cx += b.x + b.w / 2; cy += b.y + b.d / 2; });
  cx /= bricks.length; cy /= bricks.length;
  bricks.forEach(function (b, i) {
    let dx = b.x + b.w / 2 - cx, dy = b.y + b.d / 2 - cy;
    const len = Math.hypot(dx, dy) || 1;
    dx = dx / len * gap; dy = dy / len * gap;
    const z = b.z + up * (i + 1) / bricks.length;
    b.guide = [b.x, b.y, b.z];
    b.move = [[o.t0, b.x, b.y, b.z], [o.t1, b.x + dx, b.y + dy, z], [o.t2, b.x + dx, b.y + dy, z], [o.t3, b.x, b.y, b.z]];
  });
  return bricks;
}
// 懸浮：磚塊卡上凸點後往上抬起 h，每個凸點畫一條虛線連到磚塊（原子價的鍵線）。
// 給了 tDown：tDown 起降回凸點（0.4 秒），降回去之後不再畫鍵線。
function hover(bricks, t0, t1, h, tDown) {
  const up = h === undefined ? 1.5 : h;
  bricks.forEach(function (b) {
    b.bonds = [b.x, b.y, b.z];
    b.move = [[t0, b.x, b.y, b.z], [t1, b.x, b.y, b.z + up]];
    if (tDown !== undefined) { b.move.push([tDown, b.x, b.y, b.z + up], [tDown + 0.4, b.x, b.y, b.z]); b.bondsEnd = tDown + 0.4; }
  });
  return bricks;
}
// 抽換：舊的抬起飛走，新的在 t0 飛入同一個位置
function swap(S, old, neu, t0) {
  lift(old, t0 + 0.2);
  return place(S, Object.assign({}, neu, { t0: t0 + 0.15 }));
}

module.exports = {
  RED: RED, BLUE: BLUE, YELLOW: YELLOW, GREEN: GREEN, ORANGE: ORANGE, WHITE: WHITE, BLACK: BLACK, GREY: GREY, DGREY: DGREY, TAN: TAN, AZURE: AZURE,
  brick: brick, plate: plate, tile: tile, place: place, lift: lift, stack: stack, explode: explode, hover: hover, swap: swap
};
