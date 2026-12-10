'use strict';
// 範例主題零件（漢唐）：人物、駱駝、馬與騎兵、城門、綠洲城鎮、棕櫚、貨物。
// 這是一組可以直接用的零件，不是皮影的固定造型；換題材時用 kit.js 的工具寫自己的零件。
// 這裡的地面、沙丘、山、太陽、地圖面板、釘點與城市標記是多數題材都能直接用的。
const K = require('./kit');
const RED = K.RED, AMBER = K.AMBER, GREEN = K.GREEN, INDIGO = K.INDIGO, BROWN = K.BROWN, SLATE = K.SLATE;
const SKIN = K.SKIN, DARK = K.DARK, TAN = K.TAN, CREAM = K.CREAM, INK = K.INK;
const shadeHex = K.shadeHex, limb = K.limb, blob = K.blob, poly = K.poly, arch = K.arch, rectHole = K.rectHole;
const dome = K.dome, ribbon = K.ribbon, walkTracks = K.walkTracks, negate = K.negate, flip = K.flip, scale = K.scale;

// 翹角屋頂
function roof(ctx, half, yEave, halfRidge, yRidge) {
  ctx.moveTo(-half, yEave - 16);
  ctx.quadraticCurveTo(-half * 0.84, yEave, -half * 0.6, yEave);
  ctx.lineTo(half * 0.6, yEave);
  ctx.quadraticCurveTo(half * 0.84, yEave, half, yEave - 16);
  ctx.quadraticCurveTo(half * 0.74, yEave - 26, halfRidge, yRidge);
  ctx.lineTo(-halfRidge, yRidge);
  ctx.quadraticCurveTo(-half * 0.74, yEave - 26, -half, yEave - 16);
  ctx.closePath();
}
/* ---------------- 人物 ---------------- */
const HEAD = [[4, -263], [22, -257], [29, -245], [38, -232], [28, -225], [26, -216], [16, -208], [-4, -212], [-16, -232], [-14, -252]];
const HATS = {
  guan: [[-20, -252], [30, -252], [33, -268], [24, -283], [-4, -285], [-20, -270]],
  cloth: [[-20, -250], [29, -250], [27, -272], [-12, -277], [-22, -262]],
  fur: [[-22, -248], [31, -248], [34, -270], [10, -288], [-16, -281]],
  turban: [[-23, -249], [31, -249], [36, -266], [21, -284], [-9, -286], [-25, -268]]
};
function faceDetail(c) {
  c.beginPath();
  c.moveTo(11, -241); c.quadraticCurveTo(18, -247, 25, -241);
  c.moveTo(8, -251); c.quadraticCurveTo(17, -257, 27, -250);
  c.moveTo(21, -218); c.lineTo(27, -219);
  c.strokeStyle = INK; c.lineWidth = 3; c.lineCap = 'round'; c.stroke();
}
function robeDetail(c) {
  c.beginPath();
  c.moveTo(-12, -206); c.lineTo(10, -150);
  c.moveTo(20, -206); c.lineTo(5, -176);
  c.moveTo(-27, -132); c.lineTo(27, -132);
  c.strokeStyle = INK; c.lineWidth = 3.5; c.lineCap = 'round'; c.stroke();
}
function pinDetail(c) {
  c.beginPath(); c.moveTo(-30, -266); c.lineTo(42, -262);
  c.strokeStyle = INK; c.lineWidth = 4; c.lineCap = 'round'; c.stroke();
}

// 人物。robe 袍色；hat：guan 官冠、cloth 布巾、fur 皮帽、turban 頭巾；beard: false 不要鬍子；
// staff: true 手持節杖；front / back 是前手、後手的角度（負值往前抬起）
function figure(o) {
  o = o || {};
  const robe = o.robe || RED, hat = o.hat || 'guan';
  const front = o.front || 0, back = o.back || 0;
  const arm = [[6, -204], [30, -202], [64, -136], [52, -96], [24, -122], [4, -170]];
  const armBack = arm.map(function (p) { return [10 - p[0], p[1]]; });
  const parts = [
    { pts: armBack, color: shadeHex(robe, 0.78), pivot: [-6, -194], angle: back },                       // 0 後手
    { ellipse: [-20, -9, 17, 8], color: DARK },                                                          // 1 腳
    { ellipse: [18, -9, 17, 8], color: DARK },                                                           // 2
    { pts: [[-26, -206], [26, -206], [30, -160], [27, -130], [42, -44], [50, -16], [-50, -16], [-42, -44], [-27, -130], [-30, -160]],
      color: robe, detail: robeDetail,
      holes: [{ type: 'dots', bbox: [-38, -42, 38, -26], step: 13, r: 2.6 }, { type: 'slits', bbox: [-26, -112, 26, -52], step: 16, w: 2.6 }] },   // 3 袍
    { pts: arm, color: robe, pivot: [16, -194], angle: front },                                          // 4 前手
    { ellipse: [58, -128, 9, 8], color: SKIN, parent: 4 },                                               // 5 手
    { path: function (c) { blob(c, HEAD); }, color: SKIN, detail: faceDetail },                          // 6 頭
    { pts: HATS[hat] || HATS.guan, color: o.hatColor || DARK, detail: hat === 'guan' ? pinDetail : null }   // 7 帽
  ];
  if (hat === 'fur') parts.push({ pts: [[-22, -250], [-2, -250], [-6, -224], [-24, -228]], color: BROWN });
  if (o.beard !== false) parts.push({ pts: [[8, -212], [24, -214], [23, -196], [14, -174], [6, -196]], color: DARK });
  if (o.staff) {   // 節杖握在前手：手臂轉動時反向轉回去，保持垂直
    parts.push({ pts: [[54, -264], [62, -264], [62, -30], [54, -30]], color: BROWN, parent: 4, pivot: [58, -128], angle: negate(front) });
    parts.push({ path: function (c) {
      [[-250, 0], [-228, 1], [-206, 2]].forEach(function (q) { poly(c, [[62, q[0] - 7], [90, q[0] - 2], [88, q[0] + 13], [62, q[0] + 8]]); });
    }, color: RED, parent: 4, pivot: [58, -128], angle: negate(front) });
  }
  return {
    parts: parts,
    rods: [{ part: 3, at: [0, -150], lean: 0.03, alpha: o.rodAlpha || 0.45 }, { part: 5, at: [58, -128], lean: 0.06, alpha: 0.3, w: 4 }],
    sway: { amp: 0.012, period: 3.1, phase: o.phase || 0 }
  };
}

/* ---------------- 駱駝 ---------------- */
const CAMEL_BODY = [[-100, -196], [-74, -222], [-50, -268], [-24, -236], [0, -230], [24, -236], [50, -268], [76, -222], [98, -202], [108, -172], [94, -140], [40, -126], [-44, -134], [-96, -152], [-110, -172]];
const CAMEL_HEAD = [[138, -318], [158, -327], [181, -319], [203, -305], [205, -292], [190, -285], [170, -290], [152, -298], [140, -306]];
function camel(o) {
  o = o || {};
  const col = o.color || TAN, far = shadeHex(col, 0.72), T = o.T || 1.3, w = o.walk;
  const parts = [];
  const leg = function (hx, kx, fx, ph, farSide) {
    const i = parts.length;
    parts.push({ pts: limb([hx, -150], [kx, -74], 13, 8), color: farSide ? far : col, pivot: [hx, -150], joint: false, angle: walkTracks(w, T, ph, 0.30, false) });
    parts.push({ pts: limb([kx, -74], [fx, -8], 8, 6), color: farSide ? far : col, parent: i, pivot: [kx, -74], joint: false, angle: walkTracks(w, T, ph, 0.55, true) });
  };
  leg(-60, -64, -62, 0.5, true);     // 遠側後腳
  leg(78, 82, 80, 0.5, true);        // 遠側前腳
  parts.push({ pts: limb([-104, -184], [-118, -134], 5, 2), color: far });        // 4 尾
  parts.push({ path: function (c) { blob(c, CAMEL_BODY); }, color: col });        // 5 身體
  leg(-76, -80, -78, 0, false);      // 近側後腳
  leg(62, 66, 64, 0, false);         // 近側前腳
  parts.push({ pts: ribbon([96, -180], [152, -190], [150, -294], 44, 24, 10), color: col });   // 頸
  parts.push({ path: function (c) { blob(c, CAMEL_HEAD); }, color: col, holes: { type: 'dots', bbox: [158, -320, 174, -311], step: 16, r: 2.6 } });   // 頭
  parts.push({ pts: [[142, -320], [134, -342], [154, -330]], color: col });   // 耳
  parts.push({ pts: [[-36, -238], [36, -238], [42, -166], [-42, -166]], color: o.blanket || RED, holes: { type: 'dots', bbox: [-28, -228, 28, -176], step: 14, r: 2.6 } });   // 鞍毯
  const rolls = o.rolls || [RED, INDIGO, AMBER];
  [[-14, -247], [14, -247], [0, -263]].forEach(function (q, i) {   // 橫放疊起來的絲綢卷
    parts.push({ ellipse: [q[0], q[1], 25, 9.5], color: rolls[i % rolls.length], detail: function (c) {
      c.beginPath(); c.moveTo(q[0] - 25, q[1]); c.lineTo(q[0] + 25, q[1]);
      c.strokeStyle = 'rgba(52,26,8,0.4)'; c.lineWidth = 2; c.stroke();
    } });
  });
  return { parts: parts, rods: [{ part: 5, at: [0, -140], lean: 0.02, alpha: o.rodAlpha || 0.4 }], sway: { amp: 0.008, period: 3.3, phase: o.phase || 0 } };
}

/* ---------------- 馬與騎兵 ---------------- */
const HORSE_BODY = [[-96, -178], [-50, -193], [10, -189], [56, -205], [84, -196], [96, -160], [80, -128], [20, -122], [-50, -126], [-92, -140], [-104, -162]];
const HORSE_HEAD = [[106, -292], [124, -296], [150, -276], [174, -250], [170, -236], [150, -242], [130, -254], [112, -262]];
function horse(o) {
  o = o || {};
  const col = o.color || '#6b3a1a', far = shadeHex(col, 0.72), T = o.T || (o.gallop ? 0.46 : 1.1), w = o.walk, amp = o.gallop ? 0.62 : 0.30;
  const parts = [];
  const leg = function (hx, kx, fx, ph, farSide) {
    const i = parts.length;
    parts.push({ pts: limb([hx, -146], [kx, -74], 13, 8), color: farSide ? far : col, pivot: [hx, -146], joint: false, angle: walkTracks(w, T, ph, amp, false) });
    parts.push({ pts: limb([kx, -74], [fx, -8], 8, 6), color: farSide ? far : col, parent: i, pivot: [kx, -74], joint: false, angle: walkTracks(w, T, ph, amp * 1.4, true) });
  };
  leg(-58, -62, -60, 0.5, true);
  leg(76, 80, 78, 0, true);
  parts.push({ pts: [[-98, -182], [-126, -180], [-146, -140], [-148, -92], [-136, -128], [-118, -162]], color: DARK });   // 尾
  const body = parts.length;
  parts.push({ path: function (c) { blob(c, HORSE_BODY); }, color: col });
  leg(-74, -78, -76, 0.5, false);
  leg(58, 62, 60, 0, false);
  parts.push({ pts: ribbon([66, -186], [106, -214], [116, -274], 58, 30, 10), color: col });   // 頸
  parts.push({ pts: [[48, -204], [62, -236], [88, -278], [102, -296], [112, -288], [98, -264], [76, -226], [62, -200]], color: DARK });   // 鬃
  parts.push({ path: function (c) { blob(c, HORSE_HEAD); }, color: col, holes: { type: 'dots', bbox: [124, -284, 140, -275], step: 16, r: 2.6 } });   // 頭
  parts.push({ pts: [[-34, -196], [34, -198], [40, -158], [-40, -156]], color: o.blanket || INDIGO, holes: { type: 'dots', bbox: [-26, -186, 26, -166], step: 14, r: 2.4 } });   // 鞍毯
  if (o.rider) {
    // 騎手：肩膀抬高 56 px（原本與馬背同高，頭直接坐在馬背上），並補上垂在馬身兩側的腿與靴
    const r = o.rider, robe = r.robe || BROWN, LIFT = 56;
    const up = function (pts) { return pts.map(function (p) { return [p[0], p[1] - LIFT]; }); };
    const bow = [];
    for (let i = 0; i <= 8; i++) { const u = i / 8; bow.push([70 + 30 * (1 - Math.pow(2 * u - 1, 2)), -276 + 104 * u]); }
    for (let i = 8; i >= 0; i--) { const u = i / 8; bow.push([63 + 30 * (1 - Math.pow(2 * u - 1, 2)), -276 + 104 * u]); }
    parts.push({ pts: [[-26, -262], [30, -264], [36, -196], [-32, -196]], color: robe });                                 // 軀幹
    parts.push({ pts: [[-14, -258], [18, -258], [24, -200], [-20, -200]], color: CREAM });                                 // 皮毛背心
    parts.push({ pts: limb([-8, -204], [30, -152], 15, 11), color: shadeHex(robe, 0.82) });                                // 大腿
    parts.push({ pts: limb([30, -152], [26, -108], 11, 8), color: shadeHex(robe, 0.82) });                                // 小腿
    parts.push({ ellipse: [34, -104, 15, 8], color: DARK });                                                              // 靴
    parts.push({ path: function (c) { c.save(); c.translate(0, -LIFT); blob(c, HEAD); c.restore(); }, color: SKIN,
      detail: function (c) { c.save(); c.translate(0, -LIFT); faceDetail(c); c.restore(); } });                           // 頭
    parts.push({ pts: up(HATS[r.hat || 'fur']), color: r.hatColor || DARK });                                              // 帽
    parts.push({ pts: up([[-24, -254], [33, -254], [34, -264], [-25, -264]]), color: CREAM });                            // 帽沿的皮毛
    parts.push({ pts: up([[-22, -252], [-2, -252], [-6, -224], [-24, -228]]), color: BROWN });
    parts.push({ pts: up([[8, -212], [24, -214], [23, -196], [14, -176], [6, -196]]), color: DARK });                     // 鬍
    const armIdx = parts.length;
    parts.push({ pts: [[4, -250], [26, -254], [70, -234], [66, -216], [20, -228], [2, -234]], color: robe, pivot: [14, -244], angle: r.arm || 0 });   // 持弓的手臂
    parts.push({ ellipse: [66, -224, 9, 8], color: SKIN, parent: armIdx });                                               // 手
    parts.push({ pts: bow, color: '#c9a26b', parent: armIdx,
      detail: function (c) { c.beginPath(); c.moveTo(70, -276); c.lineTo(70, -172); c.strokeStyle = INK; c.lineWidth = 2; c.stroke(); } });   // 弓：掛在手臂上，手抬起時跟著動
  }
  return { parts: parts, rods: [{ part: body, at: [0, -140], lean: 0.02, alpha: o.rodAlpha || 0.4 }], sway: { amp: 0.008, period: 2.9, phase: o.phase || 0 } };
}

/* ---------------- 景物 ---------------- */
function gate(o) {
  o = o || {};
  const WALL = '#a08a6c', TOWER = '#8c3b2a', ROOF = '#3b4f66', mer = [[-260, 0], [-260, -260]];
  for (let x = -260; x < 260; x += 52) mer.push([x, -284], [x + 30, -284], [x + 30, -260], [x + 52, -260]);
  mer.push([260, 0]);
  const flag = [];
  for (let t = 0; t <= 60; t += 0.5) flag.push([t, 0.06 * Math.sin(t * 2.4)]);
  return {
    parts: [
      { path: function (c) { poly(c, mer); arch(c, -62, 62, -150, 0); }, color: WALL, detail: function (c) {
        c.beginPath();
        for (let y = -216; y <= -40; y += 44) { c.moveTo(-258, y); c.lineTo(-72, y); c.moveTo(72, y); c.lineTo(258, y); }
        c.strokeStyle = 'rgba(52,26,8,0.32)'; c.lineWidth = 2; c.stroke();
      } },                                                                                       // 城牆與門洞
      { pts: [[-190, -260], [190, -260], [190, -340], [-190, -340]], color: TOWER, holes: { type: 'dots', bbox: [-170, -312, 170, -288], step: 48, r: 7 } },
      { path: function (c) { roof(c, 262, -340, 150, -394); }, color: ROOF },
      { pts: [[-118, -394], [118, -394], [118, -442], [-118, -442]], color: TOWER, holes: { type: 'dots', bbox: [-100, -430, 100, -406], step: 48, r: 6 } },
      { path: function (c) { roof(c, 186, -442, 96, -488); }, color: ROOF },
      { pts: [[-14, -488], [14, -488], [8, -514], [-8, -514]], color: ROOF },
      { pts: [[-232, -260], [-224, -260], [-224, -566], [-232, -566]], color: DARK },             // 旗桿
      { pts: [[-224, -562], [-140, -546], [-152, -504], [-224, -516]], color: RED, pivot: [-224, -540], angle: flag }   // 旗
    ],
    rods: [{ part: 0, at: [-200, -40], lean: -0.03, alpha: 0.35 }, { part: 0, at: [200, -40], lean: 0.03, alpha: 0.35 }],
    sway: { amp: 0.004, period: 5, phase: 0 }
  };
}

function ground(o) {
  o = o || {};
  const w = o.w || 2600;
  return {
    parts: [{ pts: [[-w / 2, -12], [w / 2, -12], [w / 2, 46], [-w / 2, 46]], color: o.color || '#8a6a48', holes: { type: 'dots', bbox: [-w / 2 + 30, 8, w / 2 - 30, 28], step: 40, r: 3 } }],
    rods: [{ part: 0, at: [-w / 2 + 260, 20], lean: -0.02, alpha: 0.3 }, { part: 0, at: [w / 2 - 260, 20], lean: 0.02, alpha: 0.3 }]
  };
}

function dune(o) {
  o = o || {};
  const w = o.w || 2600, h = o.h || 120, n = o.n || 4, ph = o.ph || 0, pts = [];
  for (let i = 0; i <= n * 8; i++) pts.push([-w / 2 + w * i / (n * 8), -h * (0.55 + 0.45 * Math.sin(i / 8 * Math.PI * 2 + ph))]);
  pts.push([w / 2, 70], [-w / 2, 70]);
  return { parts: [{ pts: pts, color: o.color || TAN, holes: { type: 'dots', bbox: [-w / 2 + 50, -h * 0.28, w / 2 - 50, -h * 0.28 + 12], step: 52, r: 3.2 } }], rods: [] };
}

function mountains(o) {
  o = o || {};
  const w = o.w || 2600, n = o.n || 7, h = o.h || 320, top = [[-w / 2, 0]], caps = [];
  for (let i = 0; i <= n; i++) {
    const x = -w / 2 + w * i / n + (i % 2 ? 40 : -40), hgt = h * (0.5 + 0.5 * Math.abs(Math.sin(i * 2.4 + 1)));
    top.push([x - w / n * 0.22, -hgt * 0.3], [x, -hgt]);
    caps.push([[x, -hgt + 4], [x - w / n * 0.11, -hgt * 0.8], [x - w / n * 0.045, -hgt * 0.74], [x, -hgt * 0.83], [x + w / n * 0.045, -hgt * 0.74], [x + w / n * 0.11, -hgt * 0.8]]);
  }
  top.push([w / 2, 0]);
  return { parts: [{ path: function (c) { poly(c, top); caps.forEach(function (q) { poly(c, q); }); }, color: o.color || SLATE }], rods: [] };
}

function sun(o) {
  const rays = [];
  for (let i = 0; i < 20; i++) { const a = Math.PI * 2 * i / 20, r = i % 2 ? 96 : 136; rays.push([r * Math.cos(a), r * Math.sin(a)]); }
  return { parts: [{ pts: rays, color: AMBER, holes: { type: 'ring', c: [0, 0], r: 70, n: 16, dot: 3.6 } }], rods: [{ part: 0, at: [0, 90], lean: -0.02, alpha: 0.4 }], sway: { amp: 0.01, period: 5, phase: 0 } };
}

function town(o) {
  const WALL = '#cfa56a', WALL2 = '#c2955c', DOME = '#4f9a94';
  return {
    parts: [
      { path: function (c) { poly(c, [[-440, 0], [-440, -190], [-240, -190], [-240, 0]]); arch(c, -372, -308, -110, 0); rectHole(c, -286, -150, -262, -112); }, color: WALL },
      { path: function (c) { dome(c, -340, -190, 74, 62); }, color: DOME },
      { path: function (c) { poly(c, [[-200, 0], [-200, -290], [20, -290], [20, 0]]); arch(c, -124, -56, -130, 0); rectHole(c, -160, -250, -124, -196); rectHole(c, -56, -250, -20, -196); }, color: WALL2 },
      { path: function (c) { poly(c, [[60, 0], [60, -410], [150, -410], [150, 0]]); rectHole(c, 90, -340, 120, -290); rectHole(c, 90, -230, 120, -180); }, color: WALL },
      { path: function (c) { dome(c, 105, -410, 60, 54); }, color: DOME },
      { pts: [[100, -462], [110, -462], [105, -504]], color: DARK },
      { path: function (c) { poly(c, [[190, 0], [190, -220], [440, -220], [440, 0]]); arch(c, 280, 350, -120, 0); }, color: WALL2 },
      { pts: [[226, -220], [404, -220], [424, -178], [206, -178]], color: RED, holes: { type: 'dots', bbox: [230, -208, 400, -190], step: 26, r: 3 } }
    ],
    rods: [{ part: 2, at: [-90, -60], lean: -0.02, alpha: 0.3 }, { part: 6, at: [310, -60], lean: 0.02, alpha: 0.3 }],
    sway: { amp: 0.003, period: 6, phase: 0 }
  };
}

function palm(o) {
  o = o || {};
  const top = [16, -300], parts = [{ pts: limb([0, 0], top, 13, 8), color: BROWN, detail: function (c) {
    c.beginPath();
    for (let y = -30; y > -290; y -= 34) { c.moveTo(-11 + (y / -300) * 16, y); c.lineTo(11 + (y / -300) * 16, y - 6); }
    c.strokeStyle = 'rgba(52,26,8,0.5)'; c.lineWidth = 2.5; c.stroke();
  } }];
  [-1.35, -0.9, -0.45, 0, 0.45, 0.9, 1.35].forEach(function (a) {
    const dx = Math.sin(a), dy = -Math.cos(a);
    parts.push({ pts: [[top[0] - 8, top[1] + 4], [top[0] + dx * 80 - dy * 14, top[1] + dy * 80 + dx * 14], [top[0] + dx * 150, top[1] + dy * 150 + 46], [top[0] + dx * 80 + dy * 12, top[1] + dy * 80 - dx * 12], [top[0] + 8, top[1] + 4]], color: GREEN });
  });
  return { parts: parts, rods: [{ part: 0, at: [0, -20], lean: 0.03, alpha: 0.4 }], sway: { amp: 0.018, period: 4.2, phase: o.phase || 0 } };
}

function mapPanel() {
  const pts = [[-760, -250], [-520, -318], [-180, -300], [160, -326], [520, -296], [752, -236], [770, 40], [700, 262], [380, 310], [40, 286], [-320, 316], [-700, 250], [-772, 10]];
  return {
    parts: [{ path: function (c) { blob(c, pts); }, color: '#d2a96e', alpha: 0.72, holes: { type: 'dots', bbox: [-700, -240, 700, -220], step: 50, r: 3.5 } }],
    rods: [{ part: 0, at: [-500, 280], lean: -0.03, alpha: 0.3 }, { part: 0, at: [500, 280], lean: 0.03, alpha: 0.3 }]
  };
}
function pin() { return { parts: [{ ellipse: [0, 0, 4.5, 4.5], color: DARK, noOutline: true }], rods: [] }; }
function marker() { return { parts: [{ ellipse: [0, 0, 15, 15], color: RED, holes: { type: 'ring', c: [0, 0], r: 0, n: 1, dot: 5 } }], rods: [] }; }

function silk() {
  return { parts: [
    { ellipse: [-20, 6, 12, 26], color: RED },
    { ellipse: [0, 0, 12, 26], color: INDIGO },
    { ellipse: [20, 6, 12, 26], color: AMBER }
  ], rods: [] };
}
function grapes() {
  return { parts: [
    { path: function (c) { [[0, 0], [15, -5], [-13, -7], [7, 15], [-8, 13], [0, 28]].forEach(function (p) { c.moveTo(p[0] + 10, p[1]); c.arc(p[0], p[1], 10, 0, Math.PI * 2); }); }, color: '#5b2a6e' },
    { pts: [[-2, -34], [3, -34], [2, -12], [-1, -12]], color: BROWN },
    { pts: [[2, -30], [26, -40], [34, -24], [12, -20]], color: GREEN }
  ], rods: [] };
}
function walnuts() {
  return { parts: [
    { ellipse: [-14, 0, 16, 15], color: BROWN, detail: function (c) { c.beginPath(); c.moveTo(-26, 0); c.lineTo(-2, 0); c.strokeStyle = INK; c.lineWidth = 2.5; c.stroke(); } },
    { ellipse: [14, 6, 16, 15], color: '#8a5a26', detail: function (c) { c.beginPath(); c.moveTo(2, 6); c.lineTo(26, 6); c.strokeStyle = INK; c.lineWidth = 2.5; c.stroke(); } }
  ], rods: [] };
}


module.exports = {
  roof: roof,
  figure: figure, camel: camel, horse: horse,
  gate: gate, ground: ground, dune: dune, mountains: mountains, sun: sun, town: town, palm: palm,
  mapPanel: mapPanel, pin: pin, marker: marker, silk: silk, grapes: grapes, walnuts: walnuts
};
