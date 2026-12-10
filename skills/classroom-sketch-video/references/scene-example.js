'use strict';
// 兩個示範場景：
//   build()       分數加法（單一板面、無分鏡）
//   buildCycle()  水的循環（三個分鏡；分鏡間的換場由板面決定：黑板板擦／白板抹布／方格本撕頁）
const { createScene } = require('./engine');

function build() {
  const S = createScene({ W: 1920, H: 1080 });
  const F = 60;
  const GY = F * 0.63;

  S.at(0.3).hanzi('分數加法', 260, 70, 110);
  S.wait(0.12).line(260, 210, 760, 210, { role: 'accent', w: 7 });

  S.wait(0.5);
  let x = 260;
  x = S.fraction('1', '2', x, 270, F) + 30;
  x = S.glyphs('+', x, 270 + GY, F) + 30;
  x = S.fraction('1', '4', x, 270, F) + 30;
  x = S.glyphs('=', x, 270 + GY, F) + 30;
  S.glyphs('?', x, 270 + GY, F);

  const bx = 260, by = 450, bh = 110, cw = 240;
  S.wait(0.45).rect(bx, by, cw * 4, bh);
  for (let i = 1; i < 4; i++) S.line(bx + cw * i, by, bx + cw * i, by + bh, { dur: 0.16 });
  S.wait(0.4).hatch(bx, by, cw * 2, bh, { role: 'accent2', gap: 26 });
  S.wait(0.3).hatch(bx + cw * 2, by, cw, bh, { role: 'accent', gap: 26 });

  S.wait(0.5).hanzi('通分', 260, 612, 84, { role: 'accent' });
  S.wait(0.25);
  let x4 = 490;
  x4 = S.fraction('1', '2', x4, 606, F) + 30;
  x4 = S.glyphs('=', x4, 606 + GY, F) + 30;
  S.fraction('2', '4', x4, 606, F);

  S.wait(0.55);
  let x5 = 260;
  x5 = S.fraction('2', '4', x5, 780, F) + 30;
  x5 = S.glyphs('+', x5, 780 + GY, F) + 30;
  x5 = S.fraction('1', '4', x5, 780, F) + 30;
  x5 = S.glyphs('=', x5, 780 + GY, F) + 30;
  const ansX = x5;
  const ansW = S.fraction('3', '4', ansX, 780, F) - ansX;
  S.wait(0.3).rect(ansX - 18, 780 - 18, ansW + 36, F * 2.26 + 36, { role: 'accent', w: 7 });
  S.wait(0.3).hanzi('答案', ansX + ansW + 70, 800, 84, { role: 'accent' });
  S.wait(0.35);
  [0.42, 1.13, 1.84].forEach(k => {
    S.line(ansX - 44, 780 + F * k + 3, ansX + ansW + 44, 780 + F * k - 3, { mode: 'hi', dur: 0.26, gap: 0.05 });
  });

  return S.finish();
}

function buildCycle() {
  const S = createScene({ W: 1920, H: 1080 });
  const up = (x, y1, y2, o) => S.arrow(x, y1, x, y2, o);

  // 分鏡一：蒸發
  S.at(0.4).ellipse(420, 250, 72, 72, { role: 'accent' });
  for (let i = 0; i < 8; i++) {
    const a = Math.PI * 2 * i / 8;
    S.line(420 + 98 * Math.cos(a), 250 + 98 * Math.sin(a), 420 + 142 * Math.cos(a), 250 + 142 * Math.sin(a), { role: 'accent', dur: 0.12, gap: 0.03 });
  }
  S.wait(0.2).wave(300, 1300, 800, 12, 120);
  S.wave(300, 1300, 862, 10, 150, { role: 'accent2' });
  S.wait(0.25).hanzi('水', 1380, 770, 84, { role: 'accent2' });
  S.wait(0.3);
  up(560, 760, 520); up(760, 760, 520); up(960, 760, 520);
  S.wait(0.3).hanzi('蒸發', 1080, 540, 96);

  // 轉場：把整面換掉
  S.wait(0.4).erase(S.cursor, S.cursor + 2.0);

  // 分鏡二：凝結
  S.wait(0.4);
  up(560, 700, 470); up(760, 700, 470); up(960, 700, 470);
  S.wait(0.3).cloud(760, 300, 440, 230);
  S.wait(0.3).hanzi('凝結', 1080, 520, 96);
  S.wait(0.25).hanzi('雲', 1230, 250, 84, { role: 'accent2' });

  // 轉場
  S.wait(0.4).erase(S.cursor, S.cursor + 2.0);

  // 分鏡三：降水
  S.wait(0.4).cloud(760, 280, 470, 240);
  S.wait(0.3);
  for (let i = 0; i < 12; i++) {
    const x = 560 + (i % 6) * 80 + (i > 5 ? 40 : 0), y = 430 + (i > 5 ? 80 : 0);
    S.line(x, y, x - 14, y + 62, { role: 'accent2', dur: 0.11, gap: 0.02 });
  }
  S.wait(0.3).hanzi('降水', 1080, 470, 96);
  S.wait(0.25).hanzi('雨', 1240, 600, 84, { role: 'accent2' });
  S.wait(0.3).wave(300, 1300, 820, 12, 120);

  return S.finish();
}

module.exports = { build, buildCycle };
