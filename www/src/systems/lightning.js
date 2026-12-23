// 柔边闪电（负责人 12-23：「像几个色块拼起来的，边缘和颜色过渡不自然，也不够亮」）。
// 原来是四层纯色硬边带子叠加：透明度从 0.24 直接跳到 0.8，最宽那层又跟着细碎折线走、自己折叠。
// 现在每条带子横向贴一张渐变贴图（中间亮、边缘平滑到 0），越宽的层走越平滑的路径；折线本身的走法不变。
/**
 * @module M06
 * @feature ES-VFX-28
 * @owner Claude（负责人直接点名）
 * @status REVIEW
 * @contract 只画，不改判定、不取随机数、不进存档；一个对象画一整道闪电（主干 + 分叉 + 两端光团），全部共用一张贴图
 * @depends M06/combat.bolt, weapons/storm.js 的雷暴圈
 * @verify tools/test/lightning-shots.mjs（截图）、tools/test/check-perf.mjs
 * @evidence pending
 * @completed pending
 */
import { Settings } from './settings.js';

const TEX = 'bolt-fx', T = 128;
// 贴图分区（横坐标取区中心，不会串色）：外晕 / 主色 / 亮芯三种横截面 + 圆形光团
const HALO = 8 / T, BODY = 24 / T, CORE = 40 / T;
const DOT = [65 / T, 1 / T, 127 / T, 63 / T];
const WHITE = 0xffffff;

function bake(scene) {
  if (scene.textures.exists(TEX)) return;
  const tex = scene.textures.createCanvas(TEX, T, T), ctx = tex.getContext(), img = ctx.createImageData(T, T), d = img.data;
  const smooth = (x) => x * x * (3 - 2 * x);
  const shape = [
    (k) => Math.pow(k, 2.4),                          // 外晕：贴着主干亮，往外很快变淡，拖一条长尾巴
    (k) => Math.pow(smooth(k), 1.3),                  // 主色
    (k) => smooth(Math.min(1, k * 1.7)),              // 亮芯：中间一段是满的，边缘柔
  ];
  const put = (x, y, a) => { const i = (y * T + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = Math.round(255 * a); };
  for (let y = 0; y < T; y++) {
    const k = Math.max(0, 1 - Math.abs(y + 0.5 - T / 2) / (T / 2 - 1));
    for (let x = 0; x < 48; x++) put(x, y, shape[x >> 4](k));
  }
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) put(64 + x, y, Math.pow(Math.max(0, 1 - Math.hypot(x - 31.5, y - 31.5) / 30), 2.2));
  ctx.putImageData(img, 0, 0);
  tex.refresh();
}

// 端点不动，中间的点向左右邻居靠拢 n 轮
function relax(pts, n) {
  let p = pts;
  for (let r = 0; r < n; r++) {
    const q = p.slice();
    for (let i = 2; i < p.length - 2; i++) q[i] = (p[i - 2] + 2 * p[i] + p[i + 2]) / 4;
    p = q;
  }
  return p;
}

export class Lightning extends Phaser.GameObjects.Image {
  constructor(scene) {
    bake(scene);
    super(scene, 0, 0, TEX);
    this.strips = [];
    this.dots = [];
    scene.add.existing(this);
  }

  clear() {
    this.strips.length = this.dots.length = 0;
    return this;
  }

  // 一条带子：w 全宽，fade = 两端各用多长（像素）淡入淡出，0 = 不淡出只收细
  strip(pts, w, u, color, alpha, fade = 0) {
    const n = pts.length / 2, v = new Float32Array(n * 5); // x, y, 法线 × 半宽, 透明度
    let len = 0;
    for (let i = 1; i < n; i++) len += Math.hypot(pts[i * 2] - pts[i * 2 - 2], pts[i * 2 + 1] - pts[i * 2 - 1]);
    const f = Math.min(fade, len * 0.4);
    let at = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1) * 2, b = Math.min(n - 1, i + 1) * 2, x = pts[i * 2], y = pts[i * 2 + 1];
      if (i) at += Math.hypot(x - pts[i * 2 - 2], y - pts[i * 2 - 1]);
      const tx = pts[b] - pts[a], ty = pts[b + 1] - pts[a + 1], l = Math.hypot(tx, ty) || 1;
      const half = (w / 2) * (0.35 + 0.65 * Math.sqrt(Math.max(0, Math.sin((Math.PI * i) / (n - 1)))));
      v[i * 5] = x; v[i * 5 + 1] = y;
      v[i * 5 + 2] = (-ty / l) * half; v[i * 5 + 3] = (tx / l) * half;
      v[i * 5 + 4] = alpha * (f ? Math.min(1, at / f, (len - at) / f) : 1);
    }
    this.strips.push({ v, n, u, color });
  }

  dot(x, y, r, color, alpha) {
    this.dots.push({ x, y, r, color, alpha });
  }

  // 一道光：外晕 → 主色 → 亮芯色 → 白，四层都是柔边
  glow(pts, width, color, core, k = 1) {
    const soft = relax(pts, 6), mid = relax(pts, 1);
    const thin = Math.min(1, width / 0.9) ** 2; // 小电弧（传导）常常几十条叠在一起：光晕和亮芯收弱，免得糊成一片白
    this.strip(soft, 92 * width, HALO, color, 0.62 * k * thin, 34 * width);
    this.strip(mid, 34 * width, BODY, color, k * (0.45 + 0.55 * thin), 10 * width);
    this.strip(pts, Math.max(4, 15 * width), BODY, core, k * (0.3 + 0.7 * thin));
    this.strip(pts, Math.max(2.4, 7 * width), CORE, WHITE, k * (0.55 + 0.45 * thin));
  }

  // 整道闪电：主干、折点分叉、击中点光团（sky = 从天上劈下来，起点不画光团）
  bolt(pts, width, color, core, sky) {
    this.clear();
    this.glow(pts, width, color, core);
    const n = pts.length - 2, x = pts[n], y = pts[n + 1];
    const d = Math.min(1, width / 0.9) ** 2;
    this.dot(x, y, 58 * width, color, 0.9 * d);
    this.dot(x, y, 24 * width, core, d);
    this.dot(x, y, 12 * width, WHITE, d);
    if (!sky) this.dot(pts[0], pts[1], 30 * width, color, 0.7 * d);
    const q = Settings.fxMul;
    if (width < 0.9 || q < 0.5) return this;
    // 只在真实电弧的折点分叉，长度受主干限制，避免误导玩家多命中一个目标
    const step = q > 0.8 ? 6 : 12, max = Math.min(29, Math.hypot(x - pts[0], y - pts[1]) * 0.28) * width;
    for (let i = 2; i < n; i += step) {
      const a = Math.atan2(pts[i + 1] - pts[i - 1], pts[i] - pts[i - 2]) + (i % 4 ? 1.1 : -1.1);
      const h = Math.abs(pts[i] * 0.37 + pts[i + 1] * 0.61) % 1; // 按位置取长短和弯向，不整齐划一
      if (h < 0.22) continue;
      const len = max * (0.35 + 0.65 * h), b = a + (h > 0.6 ? 0.8 : -0.8);
      const X = pts[i] + Math.cos(a) * len, Y = pts[i + 1] + Math.sin(a) * len;
      const f = [pts[i], pts[i + 1], X, Y, X + Math.cos(b) * len * 0.7, Y + Math.sin(b) * len * 0.7];
      this.strip(f, 10, BODY, color, 0.75, 8);
      this.strip(f, 2.6, CORE, WHITE, 0.6, 8);
    }
    return this;
  }

  renderWebGL(renderer, src, camera, parentMatrix) {
    if (!src.strips.length && !src.dots.length) return;
    camera.addToRenderList(src);
    const m = Phaser.GameObjects.GetCalcMatrix(src, camera, parentMatrix).calc;
    const pipe = renderer.pipelines.set(src.pipeline, src), tex = src.frame.glTexture;
    const tint = Phaser.Renderer.WebGL.Utils.getTintAppendFloatAlpha, A = camera.alpha * src.alpha;
    const k = 0.45 + 0.55 * src.alpha; // 越淡越细，像电流耗尽，而不是整块变暗
    renderer.pipelines.preBatch(src);
    pipe.setTexture2D(tex);
    for (const s of src.strips) {
      const v = s.v;
      let lx, ly, rx, ry, c;
      for (let i = 0; i < s.n; i++) {
        const o = i * 5, x = v[o], y = v[o + 1], nx = v[o + 2] * k, ny = v[o + 3] * k;
        const LX = m.getX(x + nx, y + ny), LY = m.getY(x + nx, y + ny), RX = m.getX(x - nx, y - ny), RY = m.getY(x - nx, y - ny);
        const C = tint(s.color, A * v[o + 4]);
        if (i) pipe.batchQuad(src, lx, ly, rx, ry, RX, RY, LX, LY, s.u, 0, s.u, 1, c, C, c, C, 0, tex);
        lx = LX; ly = LY; rx = RX; ry = RY; c = C;
      }
    }
    for (const d of src.dots) {
      const r = d.r * k, c = tint(d.color, A * d.alpha), x0 = d.x - r, x1 = d.x + r, y0 = d.y - r, y1 = d.y + r;
      pipe.batchQuad(src, m.getX(x0, y0), m.getY(x0, y0), m.getX(x0, y1), m.getY(x0, y1), m.getX(x1, y1), m.getY(x1, y1), m.getX(x1, y0), m.getY(x1, y0),
        DOT[0], DOT[1], DOT[2], DOT[3], c, c, c, c, 0, tex);
    }
    renderer.pipelines.postBatch(src);
  }

  // 没有 WebGL 的老设备：同样的路径画成几层描边
  renderCanvas(renderer, src, camera, parentMatrix) {
    const ctx = renderer.currentContext;
    camera.addToRenderList(src);
    ctx.save();
    Phaser.GameObjects.GetCalcMatrix(src, camera, parentMatrix).calc.copyToContext(ctx);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineJoin = ctx.lineCap = 'round';
    for (const s of src.strips) {
      const mid = (s.n >> 1) * 5, v = s.v;
      ctx.globalAlpha = camera.alpha * src.alpha * (s.u === HALO ? 0.15 : 0.7);
      ctx.lineWidth = Math.hypot(v[mid + 2], v[mid + 3]);
      ctx.strokeStyle = '#' + s.color.toString(16).padStart(6, '0');
      ctx.beginPath();
      for (let i = 0; i < s.n; i++) ctx.lineTo(v[i * 5], v[i * 5 + 1]);
      ctx.stroke();
    }
    ctx.restore();
  }
}
