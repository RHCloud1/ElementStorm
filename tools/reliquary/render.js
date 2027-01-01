const $ = (s) => document.querySelector(s),
  keys = "light dark fire water ice thunder wind earth poison".split(" "),
  names =
    "破晓圣棱 深渊之眼 熔火之心 潮汐权杖 永冻之冠 雷霆战锤 风神之翼 大地之盾 腐蚀圣杯".split(
      " ",
    ),
  skills = "扫光 大黑洞 火甲 大浪 寒潮封界 天雷 破阵风暴 反震 毒泉".split(" "),
  inks = "ffe489 dd90ff ff7845 32abff c5eaff ce89ff 69fa81 ffb363 caff52"
    .split(" ")
    .map((c) => "#" + c),
  rank = "普通 优秀 稀有 史诗 传奇 神话".split(" "),
  tones = "dce3eb 8bf7af 77baff d3a3ff ffc163 ff828a"
    .split(" ")
    .map((c) => "#" + c),
  dialog = $("dialog");
const imgs = keys.concat(["sea", "frost", "myth"]).map((k) => {
  const i = new Image();
  i.src = k + ".png";
  return i;
});
let old = false,
  pair = false,
  el = 3,
  q = 5,
  same = true,
  clock = 0,
  running = true,
  auto = false,
  cycle = 0,
  models = [],
  hero;
const { sin, cos, PI, abs, pow } = Math,
  T = PI * 2,
  fract = (x) => x - Math.floor(x),
  rand = (x) => fract(sin(x * 548.123) * 8271);
const layers = new Map();
function relicLayer(c, e, r, im, x, y, w, h, ...dest) {
  if (old || ![1, 3, 4, 6].includes(e))
    return c.drawImage(im, x, y, w, h, ...dest);
  const id = e * 6 + r;
  let layer = layers.get(id);
  if (!layer) {
    layer = document.createElement("canvas");
    layer.width = Math.round(w);
    layer.height = Math.round(h);
    const g = layer.getContext("2d");
    g.drawImage(im, x, y, w, h, 0, 0, layer.width, layer.height);
    const frame = g.getImageData(0, 0, layer.width, layer.height),
      d = frame.data;
    // Runtime elemental light. Preserve warm metal, shadows and white glints.
    const tint = e === 3 ? [0.015, 0.58, 1] : [0.25, 1, 0.33];
    for (let i = 0; i < d.length; i += 4) {
      let R = d[i],
        G = d[i + 1],
        B = d[i + 2],
        v = Math.max(R, G, B);
      if (e === 1) {
        const lum = (R * 0.32 + G * 0.48 + B * 0.2) / 255;
        const depth = Math.max(
          0,
          1 -
            Math.hypot(
              ((i / 4) % layer.width) / layer.width - 0.5,
              Math.floor(i / 4 / layer.width) / layer.height - 0.5,
            ) *
              5,
        );
        const violet = Math.min(1, Math.max(0, (B - G + R - G) / 48));
        const black = 1 - depth * Math.max(0, 1 - lum * 3) * 0.96;
        const a = 0.22 * Math.min(1, Math.max(violet, (B - R) / 40));
        const t = Math.pow(lum, 1.12);
        const shine = Math.pow(t, 4);
        const col = [
          145 * t + 83 * shine,
          87 * t + 135 * shine,
          Math.min(255, 1.06 * B + 26 * t),
        ];
        for (let k = 0; k < 3; k++)
          d[i + k] = black * (d[i + k] * (1 - a) + a * col[k]);
        continue;
      }
      if (v < 22 || (R > B + 9 && R > G - 12)) continue;
      if (e === 4) {
        const l = 0.27 * R + 0.54 * G + 0.19 * B;
        // Frost reflects white on opaque faces. Only transmissive facets catch blue.
        const frost = [
          [0, 0, 0, 0],
          [42, 35, 43, 58],
          [90, 119, 135, 150],
          [145, 206, 218, 227],
          [182, 237, 245, 249],
          [215, 251, 253, 255],
          [255, 255, 255, 255],
        ];
        const glass = [
          [0, 0, 0, 0],
          [42, 16, 45, 72],
          [90, 44, 114, 173],
          [145, 76, 175, 242],
          [182, 139, 216, 255],
          [215, 216, 248, 255],
          [255, 255, 255, 255],
        ];
        const x = Math.abs(((i / 4) % layer.width) / layer.width - 0.5),
          y = Math.floor(i / 4 / layer.width) / layer.height;
        const snow =
          r === 5
            ? Math.max(0, Math.min(1, (0.16 - Math.hypot(x, y - 0.51)) * 24))
            : 0;
        const exposure =
          r === 5
            ? 1 -
              0.1 *
                Math.max(0, Math.min(1, (0.125 - Math.hypot(x, y - 0.48)) * 32))
            : 1;
        const blue =
          Math.max(0, Math.min(1, (B - R - 48) / 39)) *
          (1 - snow) *
          Math.max(0, Math.min(1, (y - 0.13) * 6));
        let j = 1;
        while (j < 6 && l > frost[j][0]) j++;
        const f = (l - frost[j - 1][0]) / (frost[j][0] - frost[j - 1][0]);
        const weight = Math.max(0, Math.min(1, (l - 22) / 34));
        for (let k = 0; k < 3; k++) {
          const white = frost[j - 1][k + 1] * (1 - f) + frost[j][k + 1] * f;
          const sky = glass[j - 1][k + 1] * (1 - f) + glass[j][k + 1] * f;
          d[i + k] +=
            weight * ((white + (sky - white) * blue) * exposure - d[i + k]);
        }
        continue;
      }
      const a =
        Math.min(1, (v - 22) / 42) *
        Math.min(1, Math.max(0, (Math.max(G, B) - R + 7) / 23));
      const sat =
        Math.min(0.96, 0.57 + (0.52 * (v - Math.min(R, G, B))) / v) *
        Math.min(1, (271 - v) / 55);
      for (let k = 0; k < 3; k++)
        d[i + k] += a * (v * (1 - sat * (1 - tint[k])) - d[i + k]);
    }
    g.putImageData(frame, 0, 0);
    layers.set(id, layer);
  }
  c.drawImage(layer, ...dest);
}
function draw({ ctx: c, e, r, burst }, time) {
  const evolved = !old && r === 5 && e !== 3 && e !== 4;
  const im =
    imgs[evolved ? 11 : !old && e === 3 ? 9 : !old && e === 4 ? 10 : e];
  if (!im.naturalWidth) return;
  const age = time - burst,
    hit = age < 1.2 ? sin((PI * age) / 1.2) : 0,
    t = time + e * 0.57 + r * 0.28,
    p = [0.04, 0.15, 0.42, 0.62, 0.82, 1][r] + hit * 0.5,
    hue = !old && e === 3 ? "#32abff" : !old && e === 4 ? "#c5eaff" : inks[e];
  const yoff = [-12, -24, -38, -19, -15, 0, -24, -14, -12][e];
  const w = im.naturalWidth / 3,
    h = im.naturalHeight / 2;
  c.clearRect(0, 0, 512, 512);
  c.save();
  c.translate(256, 256);
  c.globalCompositeOperation = "screen";
  if (evolved) {
    const row = Math.floor(e / 3),
      ratio = im.naturalHeight / 1254,
      top = [0, 376, 764, 1190],
      dx = (e % 3) * w;
    const ph = (top[row + 1] - top[row]) * ratio;
    relicLayer(
      c,
      e,
      r,
      im,
      dx + 2,
      top[row] * ratio,
      w - 4,
      ph,
      -231,
      (-231 * ph) / w,
      462,
      (462 * ph) / w,
    );
  } else if (e === 5) {
    relicLayer(
      c,
      e,
      r,
      im,
      512 * (r % 3) + 7,
      r < 3 ? 6 : 500,
      498,
      r < 3 ? 395 : 407,
      -247,
      -202,
      494,
      r < 3 ? 392 : 404,
    );
  } else {
    const boundary = [480, 484, 478, 482, 488, 512, 481, 480, 487][e],
      cut = (boundary * h) / 512;
    const sy = r < 3 ? 0 : cut,
      sh = r < 3 ? cut : 2 * h - cut;
    relicLayer(
      c,
      e,
      r,
      im,
      (r % 3) * w + 2,
      sy,
      w - 4,
      sh,
      -236,
      -(r < 3 ? 226 : 217),
      472,
      (sh / h) * 472,
    );
  }
  const dot = (x, y, s, col, a) => {
    if (a <= 0 || s <= 0) return;
    c.globalAlpha = Math.min(a, 1);
    c.fillStyle = col;
    c.beginPath();
    c.arc(x, y, s, 0, T);
    c.fill();
  };
  const halo = (x, y, s, col, a) => {
    if (a <= 0) return;
    const g = c.createRadialGradient(x, y, 0, x, y, s);
    g.addColorStop(0, col);
    g.addColorStop(0.35, col + "70");
    g.addColorStop(1, col + "00");
    dot(x, y, s, g, a);
  };
  const line = (x, y, u, v, col, width, a) => {
    if (a <= 0) return;
    c.strokeStyle = col;
    c.globalAlpha = Math.min(a, 1);
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.stroke();
  };
  const star = (x, y, s, a) => {
    halo(x, y, s * 1.4, hue, a * 0.5);
    for (let j = 0; j < 4; j++) {
      let b = (j * PI) / 2 + 0.2;
      c.fillStyle = "#fffbea";
      c.globalAlpha = Math.min(1, a);
      c.beginPath();
      c.moveTo(x - 2 * sin(b), y + 2 * cos(b));
      c.lineTo(x + s * cos(b), y + s * sin(b));
      c.lineTo(x + 2 * sin(b), y - 2 * cos(b));
      c.fill();
    }
  };
  const arc = (x, y, rx, ry, b, from, len, a, l, col = hue) => {
    c.globalAlpha = Math.min(1, a);
    c.lineWidth = l;
    c.strokeStyle = col;
    c.beginPath();
    c.ellipse(x, y, rx, ry, b, from, from + len);
    c.stroke();
  };
  const beam = (x, y, u, v, seed, a) => {
    let px = x,
      py = y;
    for (let k = 1; k <= 12; k++) {
      let amp = k === 12 ? 0 : 25,
        xx = x + ((u - x) * k) / 12 + amp * (rand(seed + k) - 0.5),
        yy = y + ((v - y) * k) / 12 + amp * (rand(seed - k) - 0.5);
      line(px, py, xx, yy, hue, 9, a * 0.28);
      line(px, py, xx, yy, "#f3d7ff", 2, a);
      px = xx;
      py = yy;
    }
  };
  let gl = pow(Math.max(0, sin(t * 2)), 6);
  if (e !== 1) halo(0, yoff, 140, hue, p * (0.08 + 0.13 * gl + 0.21 * hit));
  if (e === 0) {
    star(0, -13, 9 + p * (30 + gl * 42), 0.28 + p * 0.5);
    for (let j = 0; j < 9 * p; j++) {
      let a = t * 0.25 + (j * T) / 9;
      line(
        cos(a) * 42,
        sin(a) * 42 - 12,
        cos(a) * 211,
        sin(a) * 211 - 12,
        hue,
        2,
        p * gl * 0.4,
      );
    }
  }
  if (e === 1 && r >= 2) {
    for (let j = 0; j < 13; j++) {
      const a = t * (1.4 + j * 0.048) + j * 1.59,
        R = 142 + 27 * sin(j * 4);
      arc(
        0,
        -4,
        R,
        30 + j,
        -0.36,
        a,
        0.28 + 0.5 * rand(j),
        0.48 * p,
        1 + (j % 3),
      );
      halo(
        R * cos(a) * 0.94 + sin(a) * 13,
        -4 - R * cos(a) * 0.352 + (30 + j) * sin(a) * 0.94,
        9,
        hue,
        0.85 * p,
      );
    }
  }
  if (e === 2) {
    halo(0, -18, 118, "#ff5e12", p * (0.3 + gl * 0.6));
    for (let j = 0; j < 42 * p; j++) {
      let f = fract(t * (0.4 + rand(j) * 0.7) + rand(j + 41)),
        x = (rand(j + 5) - 0.5) * 347 + 17 * sin(f * 6 + j),
        y = 56 + rand(j + 8) * 77 - f * 305,
        a = sin(f * PI) * p;
      halo(x, y, 8, "#ff530a", a);
      line(x, y, x + 2 * sin(j + f * 7), y + 3 + rand(j) * 9, "#ffbf59", 2, a);
    }
  }
  if (!old && e === 3) {
    for (let j = 0; j < 11 * p; j++) {
      let f = fract(t * 0.56 + j * 0.279),
        a = 3.9 + f * 4.8,
        rx = (r === 5 ? 39 : 80) + 16 * sin(j * 7),
        ry = rx * 0.87,
        xx = (r === 5 ? 50 : 86) + rx * cos(a),
        yy = -90 + ry * sin(a);
      halo(xx, yy, 9, hue, p * 0.52);
      dot(xx, yy, 2.5, "#ccfff6", p * sin(f * PI));
    }
  }
  if (e === 3) {
    for (let j = 0; j < 17 * p; j++) {
      let f = fract(t * 0.69 + j * 0.38),
        b = j * 3.84,
        x = 83 + cos(b) * (58 + 103 * f),
        y = -80 + sin(b) * 80 - 75 * sin(f * PI) + f * 76;
      arc(x, y, 2 + 4 * f, 3 + 6 * f, b, 0, T, 0.83 * sin(f * PI) * p, 1.8);
      dot(x - 1, y - 2, 1.6, "#ddffff", sin(f * PI) * p);
    }
    for (let j = 0; j < 4 * p; j++)
      arc(
        85,
        -78,
        76 + j * 5,
        71 + j * 5,
        0.3,
        j * 1.5 - t * 1.8,
        0.7,
        p * 0.52,
        2,
      );
  }
  if (!old && e === 4 && r >= 3) {
    for (let j = 0; j < 6; j++) {
      let a = (j * PI) / 3 + PI / 6,
        f = fract(0.44 * t);
      let s = 30 + 110 * f;
      star(
        s * cos(a),
        -13 + s * sin(a),
        sin(PI * f) * 7,
        p * sin(PI * f) * 0.8,
      );
    }
  }
  if (e === 4) {
    for (let j = 0; j < 28 * p; j++) {
      const f = fract(t * (0.12 + 0.14 * rand(j)) + j * 0.57),
        x = sin(j * 8) * 196 + sin(t + j * 4 + f * 3) * 18,
        y = f * 416 - 205,
        a = sin(f * PI) * p;
      for (let k = 0; k < 3; k++) {
        let b = t * 0.42 + (k * PI) / 3 + j,
          s = 2 + 4 * rand(j);
        line(
          x - s * cos(b),
          y - s * sin(b),
          x + s * cos(b),
          y + s * sin(b),
          hue,
          1.5,
          a,
        );
      }
    }
  }
  if (e === 5) {
    const a = fract(t * 0.68),
      v = Math.max(0, 1 - a * 4) + hit * 0.7;
    if (v > 0 && r > 0)
      for (let j = 0; j < 5 * p; j++) {
        let b = j * 1.26 + t * 0.1,
          s = Math.floor(t * 23) + j * 31;
        beam(
          50 + 90 * cos(b),
          -60 + 56 * sin(b),
          205 * cos(b),
          205 * sin(b),
          s,
          v * p,
        );
        halo(48, -63, 99, hue, v * p * 0.6);
      }
  }
  if (e === 6) {
    for (let j = 0; j < 14 * p; j++) {
      let f = fract(t * 0.48 + j * 0.29),
        d = j % 2 ? 1 : -1,
        x = d * (10 + 202 * f),
        y = 62 - 161 * f * f + 23 * sin(f * 7 + j) + cos(j * 5) * 44;
      arc(
        x,
        y,
        53,
        12,
        -d * 0.4,
        j % 2 ? 0.2 : 2,
        0.87,
        p * sin(f * PI) * 0.55,
        2,
      );
      halo(x, y, 12, hue, sin(f * PI) * p * 0.6);
    }
  }
  if (e === 7) {
    for (let j = 0; j < 13 * p; j++) {
      let f = fract(0.37 * t + rand(j)),
        x = (j % 2 ? -1 : 1) * (144 + rand(j) * 66),
        y = 149 - f * 308;
      c.save();
      c.translate(x + 9 * sin(t + j), y);
      c.rotate(j + t);
      c.globalAlpha = sin(f * PI) * p;
      c.fillStyle = "#b46832";
      c.fillRect(-6, -5, 12, 10);
      line(-6, -5, 6, -5, hue, 2, p * sin(f * PI));
      c.restore();
    }
    halo(0, 0, 80, "#ff9e2c", p * gl * 0.5);
  }
  if (e === 8) {
    for (let j = 0; j < 21 * p; j++) {
      const f = fract(t * 0.45 + rand(j)),
        x = sin(8 * j) * 110 + 12 * sin(t * 3 + j),
        y = -42 - f * (113 + 68 * rand(j)),
        a = sin(f * PI) * p,
        s = 2 + rand(j + 1) * 9;
      halo(x, y, 2 * s, hue, 0.32 * a);
      arc(x, y, s, s, 0, 0, T, 0.78 * a, 1.7);
      dot(x - 2, y - 2, 1.6, "#fffacb", a);
    }
  }
  for (let j = 0; j < 3 + r; j++) {
    const a = pow(Math.max(0, sin(t * 1.9 + j * 5)), 16);
    star(
      145 * cos(j * 2.4 + 0.25),
      125 * sin(j * 2.4 + 0.25),
      a * (12 + 9 * p),
      a * (0.13 + 0.53 * p),
    );
  }
  if (hit > 0)
    for (let j = 0; j < 32; j++) {
      let a = j * 2.4,
        b = 44 + age * 163 * (0.55 + rand(j) * 0.55);
      star(b * cos(a), b * sin(a), 8 * hit, 0.83 * hit);
    }
  c.restore();
}
