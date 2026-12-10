'use strict';
// 方塊世界的零件：方塊材質、模型建構工具、景物與角色的模型，以及蓋起與出現的排程。
// 座標：x 往右下、y 往左下、z 往上，單位是方塊；模型的原點在最小角 (x, y, z)。

// ---------------- 像素材質（16×16） ----------------
function h3(a, b, c) {
  let x = (Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663) ^ Math.imul(c | 0, 83492791)) ^ 0x9e3779b9;
  x = Math.imul(x, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
function P(c, x, y, col, a) {
  c.fillStyle = a === undefined ? 'rgb(' + col[0] + ',' + col[1] + ',' + col[2] + ')' : 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + a + ')';
  c.fillRect(x, y, 1, 1);
}
function noise(c, base, amp, seed) {
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const f = 1 + amp * (h3(seed, x, y) * 2 - 1);
    P(c, x, y, [Math.round(base[0] * f), Math.round(base[1] * f), Math.round(base[2] * f)]);
  }
}
function specks(c, col, n, seed) { for (let i = 0; i < n; i++) P(c, Math.floor(h3(seed, i, 0) * 16), Math.floor(h3(seed, i, 1) * 16), col); }
function all(c, col, a) { for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) P(c, x, y, col, a); }
const T = {
  dirt: function (c) { noise(c, [134, 96, 67], 0.13, 1); specks(c, [98, 68, 46], 14, 2); },
  grassTop: function (c) { noise(c, [104, 168, 62], 0.16, 3); specks(c, [78, 138, 46], 18, 4); },
  grassSide: function (c) {
    T.dirt(c);
    for (let x = 0; x < 16; x++) {
      const n = 3 + Math.floor(h3(5, x, 0) * 3);
      for (let y = 0; y < n; y++) { const f = 1 + 0.16 * (h3(3, x, y) * 2 - 1); P(c, x, y, [Math.round(104 * f), Math.round(168 * f), Math.round(62 * f)]); }
    }
  },
  stone: function (c) {
    noise(c, [126, 126, 126], 0.07, 6);
    for (let i = 0; i < 6; i++) { const y = Math.floor(h3(7, i, 0) * 16), x = Math.floor(h3(7, i, 1) * 10); for (let k = 0; k < 4 + Math.floor(h3(7, i, 2) * 4); k++) P(c, (x + k) % 16, y, [98, 98, 98]); }
  },
  cobble: function (c) {
    noise(c, [118, 118, 118], 0.12, 8);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      if ((x + (y >> 2) * 3) % 5 === 0 || (y % 4 === 3 && (x + (y >> 2) * 2) % 6 !== 0)) P(c, x, y, [74, 74, 74]);
    }
  },
  logSide: function (c) {
    for (let x = 0; x < 16; x++) { const f = 0.86 + 0.28 * h3(9, x, 0); for (let y = 0; y < 16; y++) { const g = f * (1 + 0.08 * (h3(9, x, y) * 2 - 1)); P(c, x, y, [Math.round(102 * g), Math.round(80 * g), Math.round(48 * g)]); } }
  },
  logTop: function (c) {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const r = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      P(c, x, y, r > 7 ? [102, 80, 48] : Math.floor(r) % 2 === 0 ? [184, 150, 94] : [152, 120, 72]);
    }
  },
  birchSide: function (c) {
    noise(c, [224, 224, 214], 0.05, 21);
    for (let i = 0; i < 7; i++) { const y = Math.floor(h3(22, i, 0) * 16), x = Math.floor(h3(22, i, 1) * 13); for (let k = 0; k < 2 + Math.floor(h3(22, i, 2) * 3); k++) P(c, (x + k) % 16, y, [72, 72, 66]); }
  },
  birchTop: function (c) {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const r = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      P(c, x, y, r > 7 ? [224, 224, 214] : Math.floor(r) % 2 === 0 ? [214, 200, 160] : [186, 170, 128]);
    }
  },
  planks: function (c) {
    noise(c, [188, 152, 98], 0.05, 10);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (y % 4 === 3 || x === [7, 13, 3, 10][y >> 2]) P(c, x, y, [146, 114, 70]);
  },
  leaves: function (c) { noise(c, [56, 124, 38], 0.24, 11); specks(c, [34, 84, 26], 26, 12); },
  birchLeaves: function (c) { noise(c, [104, 158, 72], 0.2, 23); specks(c, [72, 124, 50], 22, 24); },
  pineLeaves: function (c) { noise(c, [38, 92, 54], 0.22, 25); specks(c, [22, 62, 36], 26, 26); },
  brick: function (c) {
    noise(c, [152, 76, 58], 0.08, 13);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (y % 4 === 3 || (x + ((y >> 2) % 2) * 4) % 8 === 7) P(c, x, y, [198, 188, 172]);
  },
  roof: function (c) {
    noise(c, [142, 60, 46], 0.07, 17);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (y % 4 === 3 || (x + ((y >> 2) % 2) * 4) % 8 === 7) P(c, x, y, [100, 38, 30]);
  },
  slate: function (c) {
    noise(c, [96, 108, 128], 0.07, 27);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (y % 4 === 3 || (x + ((y >> 2) % 2) * 4) % 8 === 7) P(c, x, y, [62, 72, 90]);
  },
  thatch: function (c) {
    noise(c, [210, 174, 88], 0.09, 28);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (x % 3 === 0 || y % 8 === 7) P(c, x, y, y % 8 === 7 ? [150, 116, 50] : [176, 140, 62]);
  },
  glass: function (c) {
    all(c, [196, 228, 240], 0.38);
    for (let i = 0; i < 16; i++) { P(c, i, 0, [232, 248, 252], 0.95); P(c, i, 15, [232, 248, 252], 0.95); P(c, 0, i, [232, 248, 252], 0.95); P(c, 15, i, [232, 248, 252], 0.95); }
    for (let k = 0; k < 4; k++) { P(c, 3 + k, 6 - k, [255, 255, 255], 0.8); P(c, 9 + k, 12 - k, [255, 255, 255], 0.6); }
  },
  water: function (c) {
    all(c, [52, 108, 190], 0.66);
    for (let i = 0; i < 9; i++) { const y = Math.floor(h3(14, i, 0) * 16), x = Math.floor(h3(14, i, 1) * 12); for (let k = 0; k < 3; k++) P(c, x + k, y, [120, 170, 228], 0.75); }
  },
  sand: function (c) { noise(c, [220, 208, 164], 0.06, 15); },
  path: function (c) { noise(c, [162, 140, 92], 0.09, 16); },
  cropTop: function (c) {
    T.dirt(c);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      if (y % 4 === 1 || y % 4 === 2) P(c, x, y, x % 2 === 0 ? [104, 168, 58] : [70, 124, 44]);
      if (y % 4 === 1 && x % 4 === 1) P(c, x, y, [226, 204, 86]);
    }
  },
  hay: function (c) {
    noise(c, [216, 182, 72], 0.08, 29);
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (y % 5 === 4 || x % 8 === 7) P(c, x, y, [170, 132, 50]);
  },
  door: function (c) {
    noise(c, [122, 88, 50], 0.05, 18);
    for (let i = 0; i < 16; i++) { P(c, i, 0, [88, 62, 34]); P(c, i, 15, [88, 62, 34]); P(c, 0, i, [88, 62, 34]); P(c, 15, i, [88, 62, 34]); }
    P(c, 12, 8, [226, 204, 120]);
  }
};
function tex3(top, side, bottom) { return { top: top, side: side, bottom: bottom || side }; }
function flat(rgb) { return { color: rgb }; }

// 方塊表：tex 是三個面的材質函式；color 是純色（角色的方塊用純色，縮到很小也不會閃）；alpha 小於 1 是透明方塊
const BLOCKS = {
  grass: { tex: tex3(T.grassTop, T.grassSide, T.dirt) }, dirt: { tex: tex3(T.dirt, T.dirt) }, stone: { tex: tex3(T.stone, T.stone) },
  cobble: { tex: tex3(T.cobble, T.cobble) }, log: { tex: tex3(T.logTop, T.logSide, T.logTop) }, planks: { tex: tex3(T.planks, T.planks) },
  leaves: { tex: tex3(T.leaves, T.leaves) }, birch: { tex: tex3(T.birchTop, T.birchSide, T.birchTop) }, birchLeaves: { tex: tex3(T.birchLeaves, T.birchLeaves) },
  pineLeaves: { tex: tex3(T.pineLeaves, T.pineLeaves) }, brick: { tex: tex3(T.brick, T.brick) }, roof: { tex: tex3(T.roof, T.roof) },
  slate: { tex: tex3(T.slate, T.slate) }, thatch: { tex: tex3(T.thatch, T.thatch) },
  glass: { tex: tex3(T.glass, T.glass), alpha: 0.5 }, water: { tex: tex3(T.water, T.water), alpha: 0.7 },
  sand: { tex: tex3(T.sand, T.sand) }, path: { tex: tex3(T.path, T.path) }, crop: { tex: tex3(T.cropTop, T.dirt) }, hay: { tex: tex3(T.hay, T.hay) },
  door: { tex: tex3(T.planks, T.door) },
  white: flat([242, 242, 238]), red: flat([200, 40, 30]), orange: flat([232, 121, 43]), yellow: flat([240, 201, 41]), green: flat([47, 143, 74]),
  cyan: flat([63, 179, 200]), blue: flat([31, 95, 191]), purple: flat([122, 58, 160]), pink: flat([236, 150, 170]), brown: flat([122, 82, 48]),
  grey: flat([150, 150, 150]), black: flat([35, 35, 40]), skin: flat([224, 172, 128]), hair: flat([74, 48, 28]), eye: flat([36, 40, 70]),
  mouth: flat([150, 60, 60]), snout: flat([240, 170, 180]), horn: flat([200, 196, 180])
};

// ---------------- 模型工具 ----------------
function model(w, d, h) { return { w: w, d: d, h: h, vox: new Map() }; }
function key(m, x, y, z) { return x + y * m.w + z * m.w * m.d; }
function set(m, x, y, z, type) { if (x >= 0 && y >= 0 && z >= 0 && x < m.w && y < m.d && z < m.h) m.vox.set(key(m, x, y, z), type); return m; }
function del(m, x, y, z) { m.vox.delete(key(m, x, y, z)); return m; }
function box(m, x0, y0, z0, x1, y1, z1, type) {
  for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(m, x, y, z, type);
  return m;
}
function hollow(m, x0, y0, z0, x1, y1, z1, type) {
  box(m, x0, y0, z0, x1, y1, z1, type);
  for (let z = z0 + 1; z < z1; z++) for (let y = y0 + 1; y < y1; y++) for (let x = x0 + 1; x < x1; x++) del(m, x, y, z);
  return m;
}
function merge(dst, src, ox, oy, oz) {
  src.vox.forEach(function (type, k) {
    const x = k % src.w, y = Math.floor(k / src.w) % src.d, z = Math.floor(k / (src.w * src.d));
    set(dst, x + ox, y + oy, z + oz, type);
  });
  return dst;
}

// ---------------- 景物 ----------------
// 地形：z=0 石頭、z=1 泥土、z=2 地表；fn(x, y) 回傳地表方塊（grass、path、sand、water、crop…）。放在 z=-2 時地表頂端在 z=1。
function terrain(w, d, fn) {
  const m = model(w, d, 3);
  for (let x = 0; x < w; x++) for (let y = 0; y < d; y++) {
    const top = fn ? fn(x, y) : 'grass';
    set(m, x, y, 0, 'stone');
    if (top === 'water') { set(m, x, y, 1, 'sand'); set(m, x, y, 2, 'water'); }
    else { set(m, x, y, 1, 'dirt'); set(m, x, y, 2, top); }
  }
  return m;
}
// 房子：石地基、木牆、原木角柱、玻璃窗、門（朝 +y，落地）、階梯狀的屋頂。w、d 是牆的範圍，h 是牆高。
// 屋頂比牆多出一格屋簷；chimney: true 加上磚砌煙囪；roof / wall / base / corner 可換方塊。
function house(o) {
  o = o || {};
  const w = o.w || 7, d = o.d || 5, h = o.h || 3;
  const wall = o.wall || 'planks', base = o.base || 'cobble', corner = o.corner || 'log', roofT = o.roof || 'roof';
  const roofH = Math.ceil(d / 2) + 1;
  const m = model(w + 2, d + 2, h + roofH + 2), ox = 1, oy = 1;
  box(m, ox, oy, 0, ox + w - 1, oy + d - 1, 0, base);
  hollow(m, ox, oy, 1, ox + w - 1, oy + d - 1, h, wall);
  [[ox, oy], [ox + w - 1, oy], [ox, oy + d - 1], [ox + w - 1, oy + d - 1]].forEach(function (c) { box(m, c[0], c[1], 1, c[0], c[1], h, corner); });
  const dx = ox + (w < 7 ? 1 : Math.floor(w / 2)), fy = oy + d - 1;
  set(m, dx, fy, 0, 'door'); set(m, dx, fy, 1, 'door');
  for (let x = ox + 1; x <= ox + w - 2; x++) if (Math.abs(x - dx) >= 2 && (x - dx) % 2 === 0) set(m, x, fy, 2, 'glass');
  for (let y = oy + 1; y <= oy + d - 2; y++) if ((y - oy) % 2 === 1) set(m, ox + w - 1, y, 2, 'glass');
  for (let k = 0; k < roofH; k++) {
    const y0 = k, y1 = d + 1 - k;
    if (y0 > y1) break;
    box(m, 0, y0, h + 1 + k, w + 1, y1, h + 1 + k, roofT);
    if (k > 0) { const ya = oy + k - 1, yb = oy + d - k; if (ya <= yb) { box(m, ox, ya, h + k, ox, yb, h + k, wall); box(m, ox + w - 1, ya, h + k, ox + w - 1, yb, h + k, wall); } }
  }
  if (o.chimney) box(m, ox + w - 2, oy + 1, h + 1, ox + w - 2, oy + 1, h + roofH, 'brick');
  return m;
}
// 樹：kind 為 oak（預設）、birch（白樺）或 pine（針葉）。樹幹要露出兩格以上，樹冠才不會把樹幹整個擋住。
function tree(o) {
  o = o || {};
  const kind = o.kind || 'oak';
  if (kind === 'pine') {
    const th = o.h || 7, m = model(5, 5, th + 2), c = 2;
    box(m, c, c, 0, c, c, th - 1, 'log');
    [[3, 2, 1], [4, 1, 1], [5, 1, 0], [6, 1, 1], [7, 0, 0], [8, 0, 0]].forEach(function (L) {   // [z, 半徑, 是否切掉四個角]
      const z = L[0], r = L[1];
      for (let x = c - r; x <= c + r; x++) for (let y = c - r; y <= c + r; y++) {
        if (L[2] && Math.abs(x - c) === r && Math.abs(y - c) === r) continue;
        if (x === c && y === c && z < th) continue;
        set(m, x, y, z, 'pineLeaves');
      }
    });
    return m;
  }
  const th = o.h || (kind === 'birch' ? 7 : 6), r = o.r || 2, m = model(2 * r + 1, 2 * r + 1, th + 2), c = r;
  const bark = kind === 'birch' ? 'birch' : 'log', leaf = kind === 'birch' ? 'birchLeaves' : 'leaves';
  box(m, c, c, 0, c, c, th - 1, bark);
  for (let z = th - 2; z <= th + 1; z++) {
    const rr = z <= th - 1 ? r : r - 1;
    for (let x = c - rr; x <= c + rr; x++) for (let y = c - rr; y <= c + rr; y++) {
      const corner = Math.abs(x - c) === rr && Math.abs(y - c) === rr;
      if (corner && (z === th + 1 || (rr === r && h3(x, y, z) < 0.5))) continue;
      if (x === c && y === c && z < th) continue;
      set(m, x, y, z, leaf);
    }
  }
  return m;
}
// 水井：石圈、水、四根木柱與木頂。屋頂架高，水才不會被屋頂擋住。
function well() {
  const m = model(4, 4, 6);
  hollow(m, 0, 0, 0, 3, 3, 0, 'cobble');
  box(m, 1, 1, 0, 2, 2, 0, 'water');
  [[0, 0], [3, 0], [0, 3], [3, 3]].forEach(function (c) { box(m, c[0], c[1], 1, c[0], c[1], 3, 'log'); });
  box(m, 0, 0, 4, 3, 3, 4, 'planks');
  box(m, 1, 1, 5, 2, 2, 5, 'planks');
  return m;
}

// ---------------- 角色（方塊邊長 0.125，正面朝 +x） ----------------
function person(o) {
  o = o || {};
  const skin = o.skin || 'skin', hair = o.hair || 'hair', shirt = o.shirt || 'blue', pants = o.pants || 'brown', shoe = o.shoe || 'black';
  const m = model(4, 6, 16);
  box(m, 1, 1, 0, 2, 2, 5, pants); box(m, 1, 4, 0, 2, 5, 5, pants);
  box(m, 1, 1, 0, 2, 2, 0, shoe); box(m, 1, 4, 0, 2, 5, 0, shoe);
  box(m, 1, 1, 6, 2, 4, 11, shirt);
  box(m, 1, 0, 7, 2, 0, 11, shirt); box(m, 1, 5, 7, 2, 5, 11, shirt);
  box(m, 1, 0, 6, 2, 0, 6, skin); box(m, 1, 5, 6, 2, 5, 6, skin);
  box(m, 0, 1, 12, 3, 4, 15, skin);
  box(m, 0, 1, 15, 3, 4, 15, hair); box(m, 0, 1, 12, 0, 4, 15, hair); box(m, 0, 1, 14, 3, 4, 14, hair);
  set(m, 3, 1, 13, 'eye'); set(m, 3, 4, 13, 'eye');
  set(m, 3, 2, 12, 'mouth'); set(m, 3, 3, 12, 'mouth');
  return m;
}
function sheep() {
  const m = model(11, 4, 8);
  [[0, 0], [6, 0], [0, 2], [6, 2]].forEach(function (c) { box(m, c[0], c[1], 0, c[0] + 1, c[1] + 1, 3, 'snout'); });
  box(m, 0, 0, 4, 7, 3, 6, 'white');
  box(m, 8, 0, 4, 10, 3, 6, 'snout'); box(m, 8, 0, 7, 10, 3, 7, 'white');
  set(m, 10, 0, 6, 'eye'); set(m, 10, 3, 6, 'eye');
  return m;
}
function pig() {
  const m = model(13, 4, 7);
  [[0, 0], [6, 0], [0, 2], [6, 2]].forEach(function (c) { box(m, c[0], c[1], 0, c[0] + 1, c[1] + 1, 2, 'pink'); });
  box(m, 0, 0, 3, 7, 3, 6, 'pink');
  box(m, 8, 0, 3, 11, 3, 6, 'pink');
  box(m, 12, 1, 4, 12, 2, 4, 'snout');
  set(m, 11, 0, 5, 'eye'); set(m, 11, 3, 5, 'eye');
  return m;
}
function chicken() {
  const m = model(6, 2, 7);
  box(m, 1, 0, 0, 1, 0, 1, 'yellow'); box(m, 1, 1, 0, 1, 1, 1, 'yellow');
  box(m, 0, 0, 2, 2, 1, 4, 'white');
  box(m, 3, 0, 4, 4, 1, 6, 'white');
  box(m, 5, 0, 5, 5, 1, 5, 'yellow'); set(m, 5, 0, 4, 'red');
  set(m, 4, 0, 5, 'eye'); set(m, 4, 1, 5, 'eye');
  return m;
}
function cow() {
  const m = model(11, 5, 11);
  [[0, 0], [4, 0], [0, 3], [4, 3]].forEach(function (c) { box(m, c[0], c[1], 0, c[0] + 1, c[1] + 1, 5, 'brown'); });
  box(m, 0, 0, 6, 5, 4, 9, 'brown');
  [[1, 1], [2, 3], [4, 2], [3, 0]].forEach(function (c) { box(m, c[0], c[1], 7, c[0], c[1] + 1, 8, 'white'); });
  box(m, 6, 0, 6, 9, 4, 9, 'brown');
  box(m, 10, 1, 6, 10, 3, 7, 'snout');
  set(m, 8, 0, 10, 'horn'); set(m, 8, 4, 10, 'horn');
  set(m, 9, 0, 8, 'eye'); set(m, 9, 4, 8, 'eye');
  return m;
}

// ---------------- 排程 ----------------
// 蓋起：模型在 t0 開始出現，dur 秒內由下而上（order: layers）或從後角往前（wave）蓋完
function build(S, mdl, o) {
  o = o || {};
  const t0 = o.t0 === undefined ? S.cursor : o.t0;
  return S.model({ vox: mdl.vox, w: mdl.w, d: mdl.d, h: mdl.h, x: o.x || 0, y: o.y || 0, z: o.z || 0, scale: o.scale || 1, t0: t0, t1: o.t1,
    build: { from: t0, to: t0 + (o.dur === undefined ? 2 : o.dur), order: o.order || 'layers' }, remove: o.remove || null, flip: !!o.flip });
}
// 出現：角色或動物在 t0 冒出來（0.25 秒由下而上），之後可以沿 move 走動
function spawn(S, mdl, o) {
  o = o || {};
  const t0 = o.t0 === undefined ? S.cursor : o.t0;
  return S.model({ vox: mdl.vox, w: mdl.w, d: mdl.d, h: mdl.h, x: o.x || 0, y: o.y || 0, z: o.z || 0, scale: o.scale || 0.125, t0: t0, t1: o.t1,
    build: { from: t0, to: t0 + (o.dur === undefined ? 0.25 : o.dur), order: 'layers' },
    move: o.move || null, bob: o.bob || 0, hop: o.hop || 0.5, linear: !!o.linear, flip: !!o.flip });
}
// 鏡頭關鍵幀：看向世界座標 (x, y, z)，zoom 是放大倍率。位置對齊到 1/16 格，靜止時像素才會落在整數上。
function cam(t, x, y, z, zoom) { return [t, Math.round((x - y) * 16) / 16, Math.round(((x + y) / 2 - z) * 16) / 16, zoom]; }

module.exports = {
  BLOCKS: BLOCKS, model: model, set: set, del: del, box: box, hollow: hollow, merge: merge,
  terrain: terrain, house: house, tree: tree, well: well,
  person: person, sheep: sheep, pig: pig, chicken: chicken, cow: cow,
  build: build, spawn: spawn, cam: cam,
  // 自訂方塊用：材質函式與畫 16×16 像素的小工具
  T: T, tex3: tex3, flat: flat, noise: noise, specks: specks, all: all, P: P
};
