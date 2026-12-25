// 主界面图标（ES-HUB-01）：没有现成原画的几个（商城摊位、书、罗盘星、日历、齿轮、闪电、锁、∞、靶子）运行时用 Canvas 画一次存成贴图，
// 渐变 + 深色描边 + 高光，和图集里的原画图标摆在一起不突兀；元素 / 资源 / 融合 / 法师 / 关卡远景直接用现成原画，不重画。
// hubIcon(s, name) 返回贴图键；vistaDisc / endlessBanner 从 storm-worlds（2×4 格，每格 512×384）里裁远景。
import { FONT } from '../config/game.js';

const S = 144;
const INK = '#150c2a';
const TAU = Math.PI * 2;

function tex(s, key, draw, w = S, h = S) {
  if (!s.textures.exists(key)) {
    const t = s.textures.createCanvas(key, w, h);
    const c = t.context;
    c.lineJoin = 'round';
    c.lineCap = 'round';
    draw(c, w, h);
    t.refresh();
  }
  return key;
}

function path(c, pts) {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
}

function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

// 从 y0 到 y1 的竖直渐变
function vg(c, y0, y1, ...stops) {
  const g = c.createLinearGradient(0, y0, 0, y1);
  stops.forEach((v, i) => g.addColorStop(i / (stops.length - 1), v));
  return g;
}

function ink(c, fill, width = 5, stroke = INK) {
  c.lineWidth = width;
  c.strokeStyle = stroke;
  c.stroke();
  c.fillStyle = fill;
  c.fill();
}

function shape(c, pts, fill) {
  path(c, pts);
  c.fillStyle = fill;
  c.fill();
}

function coin(c, x, y, r) {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  ink(c, vg(c, y - r, y + r, '#fff3b8', '#e0912a'), 5);
  c.beginPath();
  c.arc(x, y, r * 0.58, 0, TAU);
  c.lineWidth = 2;
  c.strokeStyle = '#b06a18';
  c.stroke();
}

// 蓝紫晶核：上半浅、下半深，中间一道亮切面
function gem(c, x, y, rx, ry) {
  const m = y - ry * 0.15;
  path(c, [[x, y - ry], [x + rx, m], [x, y + ry], [x - rx, m]]);
  ink(c, '#5a3df0', 5);
  const l = [x - rx * 0.28, y - ry * 0.02], r = [x + rx * 0.32, y - ry * 0.02];
  shape(c, [[x, y - ry], [x - rx, m], l], '#a8ecff');
  shape(c, [[x, y - ry], l, r], '#6f9bff');
  shape(c, [[x, y - ry], r, [x + rx, m]], '#8a63ff');
  shape(c, [[x - rx, m], l, [x, y + ry]], '#4f7bff');
  shape(c, [l, r, [x, y + ry]], '#6a4dff');
  shape(c, [r, [x + rx, m], [x, y + ry]], '#5527c4');
}

// n 角星：每个角左右两半一明一暗（罗盘那种立体感）
function facets(c, x, y, tip, base, n, rot, light, dark) {
  const at = (r, a) => [x + Math.cos(a) * r, y + Math.sin(a) * r];
  const step = Math.PI / n;
  const outline = [];
  for (let k = 0; k < n; k++) outline.push(at(tip, rot + k * 2 * step), at(base, rot + (k * 2 + 1) * step));
  path(c, outline);
  ink(c, light, 6);
  for (let k = 0; k < n; k++) {
    const a = rot + k * 2 * step;
    shape(c, [[x, y], at(tip, a), at(base, a - step)], light);
    shape(c, [[x, y], at(tip, a), at(base, a + step)], dark);
  }
}

const DRAW = {
  // 条纹棚子的小摊：窗口里一枚晶核、两枚金币
  shop(c) {
    rr(c, 24, 58, 96, 72, 8);
    ink(c, vg(c, 58, 130, '#7d55c4', '#2d1a55'), 7);
    rr(c, 36, 62, 72, 46, 4);
    ink(c, vg(c, 62, 108, '#0d0820', '#3a2374'), 3);
    coin(c, 49, 98, 9);
    coin(c, 95, 98, 9);
    gem(c, 72, 86, 17, 21);
    rr(c, 14, 106, 116, 14, 5);
    ink(c, vg(c, 106, 120, '#ffdc98', '#b26a26'), 6);
    for (let i = 0; i < 5; i++) {
      const b0 = 10 + i * 24.8, b1 = b0 + 24.8, t0 = 26 + i * 18.4;
      c.beginPath();
      c.moveTo(t0, 22);
      c.lineTo(t0 + 18.4, 22);
      c.lineTo(b1, 54);
      c.arc((b0 + b1) / 2, 54, 12.4, 0, Math.PI);
      c.closePath();
      ink(c, i % 2 ? vg(c, 22, 66, '#fffaf0', '#e6c388') : vg(c, 22, 66, '#c08bff', '#6726c8'), 5);
    }
    rr(c, 22, 13, 100, 12, 5);
    ink(c, vg(c, 13, 25, '#fff3c0', '#d9913a'), 5);
  },

  book(c) {
    c.translate(72, 72);
    c.rotate(-0.13);
    c.translate(-72, -72);
    rr(c, 36, 24, 84, 104, 8);
    ink(c, vg(c, 24, 128, '#fff4d6', '#cda86a'), 7);
    c.lineWidth = 2;
    c.strokeStyle = '#a98448';
    for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(40, 121 + k * 2.4); c.lineTo(116, 121 + k * 2.4); c.stroke(); }
    rr(c, 28, 16, 84, 102, 9);
    ink(c, vg(c, 16, 118, '#b07cff', '#4a1c9e'), 6);
    rr(c, 28, 16, 17, 102, 8);
    c.fillStyle = 'rgba(28,8,74,.5)';
    c.fill();
    c.lineWidth = 4;
    c.strokeStyle = '#ffd98a';
    rr(c, 53, 27, 49, 80, 6);
    c.stroke();
    facets(c, 77.5, 67, 23, 8, 4, -Math.PI / 2, '#fff6d6', '#f0a93c');
  },

  star(c) {
    c.beginPath();
    c.arc(72, 72, 47, 0, TAU);
    c.lineWidth = 12;
    c.strokeStyle = INK;
    c.stroke();
    c.lineWidth = 5;
    c.strokeStyle = vg(c, 24, 120, '#ffe9b0', '#b8742c');
    c.stroke();
    facets(c, 72, 72, 40, 15, 4, -Math.PI / 4, '#bfa3ff', '#6b41d8');
    facets(c, 72, 72, 66, 17, 4, -Math.PI / 2, '#fff8df', '#f2a63a');
    c.beginPath();
    c.arc(72, 72, 7, 0, TAU);
    c.fillStyle = '#ffffff';
    c.fill();
  },

  gear(c) {
    const pts = [];
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * TAU;
      for (const [d, r] of [[-0.24, 44], [-0.15, 60], [0.15, 60], [0.24, 44]]) pts.push([72 + Math.cos(a + d) * r, 72 + Math.sin(a + d) * r]);
    }
    path(c, pts);
    ink(c, vg(c, 12, 132, '#ffffff', '#8d99c4'), 7);
    c.beginPath();
    c.arc(72, 72, 20, 0, TAU);
    ink(c, '#1c2340', 6);
  },

  bolt(c) {
    path(c, [[88, 8], [30, 80], [64, 82], [50, 136], [114, 58], [80, 56]]);
    ink(c, vg(c, 8, 136, '#f0ffff', '#6fd6ff', '#2c6cf2'), 8);
    shape(c, [[84, 22], [46, 72], [66, 72]], 'rgba(255,255,255,.75)');
  },

  lock(c) {
    c.beginPath();
    c.arc(72, 58, 26, Math.PI, 0);
    c.lineTo(98, 78);
    c.moveTo(46, 58);
    c.lineTo(46, 78);
    c.lineWidth = 20;
    c.strokeStyle = INK;
    c.stroke();
    c.lineWidth = 11;
    c.strokeStyle = vg(c, 30, 78, '#f2f5ff', '#8d99c4');
    c.stroke();
    rr(c, 30, 66, 84, 62, 12);
    ink(c, vg(c, 66, 128, '#ffe3a0', '#b9762c'), 7);
    c.beginPath();
    c.arc(72, 90, 9, 0, TAU);
    c.rect(68, 92, 8, 20);
    c.fillStyle = '#3a1f14';
    c.fill();
  },

  // 任务：夹着羊皮纸的木板，三行里两行打了勾
  quest(c) {
    rr(c, 26, 20, 92, 112, 12);
    ink(c, vg(c, 20, 132, '#d99a5a', '#7d4526'), 7);
    rr(c, 36, 34, 72, 88, 5);
    ink(c, vg(c, 34, 122, '#fffaf0', '#e6cf9f'), 4);
    rr(c, 50, 10, 44, 26, 8);
    ink(c, vg(c, 10, 36, '#fff3c0', '#c98534'), 6);
    for (let k = 0; k < 3; k++) {
      const y = 56 + k * 25;
      c.beginPath();
      c.moveTo(72, y);
      c.lineTo(98, y);
      c.lineWidth = 6;
      c.strokeStyle = '#a98448';
      c.stroke();
      c.beginPath();
      if (k < 2) { c.moveTo(43, y); c.lineTo(50, y + 8); c.lineTo(63, y - 9); } else c.rect(45, y - 7, 15, 15);
      c.lineWidth = k < 2 ? 7 : 4;
      c.strokeStyle = k < 2 ? '#2f9e5a' : '#a98448';
      c.stroke();
    }
  },

  // 靶子：红白几圈，中间插一支箭
  // 账号：半身像
  user(c) {
    c.beginPath();
    c.moveTo(22, 124);
    c.bezierCurveTo(22, 74, 122, 74, 122, 124);
    c.closePath();
    ink(c, vg(c, 82, 124, '#8fd0ff', '#3f6fd0'), 7);
    c.beginPath();
    c.arc(72, 50, 27, 0, TAU);
    ink(c, vg(c, 22, 78, '#fff3d8', '#e0b070'), 7);
  },
  target(c) {
    for (const [r, hi, lo, w] of [[56, '#fffaf0', '#dcbf90', 7], [43, '#ff9474', '#bf2c44', 4], [29, '#fffaf0', '#e2c69b', 3], [15, '#ff9474', '#b0223c', 3]]) {
      c.beginPath();
      c.arc(64, 80, r, 0, TAU);
      ink(c, vg(c, 80 - r, 80 + r, hi, lo), w);
    }
    for (const f of [[[106, 38], [104, 18], [122, 2], [123, 21]], [[106, 38], [126, 40], [142, 22], [123, 21]]]) {
      path(c, f);
      ink(c, vg(c, 2, 40, '#d9b3ff', '#7a35d6'), 5);
    }
    for (const [w, color] of [[15, INK], [7, vg(c, 24, 80, '#fff6cf', '#e09a34')]]) {
      c.beginPath();
      c.moveTo(66, 78);
      c.lineTo(120, 24);
      c.lineWidth = w;
      c.strokeStyle = color;
      c.stroke();
    }
  },

  // ∞：先粗深色再金色，最后一道细高光
  loop(c) {
    const line = () => {
      c.beginPath();
      for (let k = 0; k <= 64; k++) {
        const a = (k / 64) * TAU, d = 1 + Math.sin(a) ** 2;
        const x = 72 + (54 * Math.cos(a)) / d, y = 72 + (62 * Math.sin(a) * Math.cos(a)) / d;
        if (k) c.lineTo(x, y); else c.moveTo(x, y);
      }
      c.closePath();
    };
    for (const [w, color] of [[24, INK], [14, vg(c, 48, 96, '#fff3c0', '#f0a030')], [4, 'rgba(255,255,255,.7)']]) {
      line();
      c.lineWidth = w;
      c.strokeStyle = color;
      c.stroke();
    }
  },
};

export function hubIcon(s, name) {
  return tex(s, 'hub-' + name, DRAW[name]);
}

// 日历：上面写着今天几号
export function calendarIcon(s, day) {
  return tex(s, 'hub-day-' + day, (c) => {
    rr(c, 20, 28, 104, 100, 14);
    ink(c, vg(c, 28, 128, '#fffdf6', '#e3cfa6'), 7);
    c.save();
    rr(c, 20, 28, 104, 100, 14);
    c.clip();
    c.fillStyle = vg(c, 28, 62, '#ff8d6a', '#c62f42');
    c.fillRect(20, 28, 104, 34);
    c.fillStyle = 'rgba(80,16,40,.55)';
    c.fillRect(20, 60, 104, 3);
    c.restore();
    for (const x of [42, 92]) {
      rr(c, x, 14, 11, 30, 5);
      ink(c, vg(c, 14, 44, '#fff3c0', '#c98534'), 5);
    }
    c.font = `bold 54px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#4a2145';
    c.fillText(String(day), 72, 97);
  });
}

function world(s, index) {
  return [s.textures.get('storm-worlds').getSourceImage(), (index % 2) * 512, Math.floor(index / 2) * 384];
}

// 关卡远景圆徽：圆里是这个世界的画，外面一圈金边
export function vistaDisc(s, index) {
  return tex(s, 'hub-vista-' + index, (c) => {
    const [img, x, y] = world(s, index);
    c.save();
    c.beginPath();
    c.arc(72, 72, 62, 0, TAU);
    c.clip();
    c.drawImage(img, x + 78, y + 14, 356, 356, 10, 10, 124, 124);
    c.fillStyle = vg(c, 80, 134, 'rgba(6,10,28,0)', 'rgba(6,10,28,.55)');
    c.fillRect(10, 80, 124, 54);
    c.restore();
    c.beginPath();
    c.arc(72, 72, 62, 0, TAU);
    c.lineWidth = 13;
    c.strokeStyle = INK;
    c.stroke();
    c.lineWidth = 7;
    c.strokeStyle = vg(c, 8, 136, '#fff0bd', '#e2a44a', '#8d5522');
    c.stroke();
  });
}

// 无尽面板的横幅：第 8 格（日蚀下的金色城堡），上边两个圆角，下边淡进面板底色
export function endlessBanner(s, w, h, fill) {
  return tex(s, `hub-endless-${w}x${h}`, (c) => {
    const [img, x, y] = world(s, 7);
    c.beginPath();
    c.moveTo(0, h);
    c.arcTo(0, 0, w, 0, 22);
    c.arcTo(w, 0, w, h, 22);
    c.lineTo(w, h);
    c.closePath();
    c.clip();
    const sh = (500 * h) / w;
    c.drawImage(img, x + 6, y + Math.max(4, 176 - sh / 2), 500, sh, 0, 0, w, h);
    c.fillStyle = vg(c, 0, h, 'rgba(8,12,30,.15)', 'rgba(8,12,30,.25)', fill);
    c.fillRect(0, 0, w, h);
  }, w, h);
}
