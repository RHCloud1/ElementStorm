// ES-VFX-26 · 从仓库根目录运行 node tools/art/vacuum-horizon.mjs。
// 与真空射线绘图共用相同的局部坐标。改盘面倾角、中心或边界时同步 vacuum-art.js。
import { chromium } from 'playwright';
import fs from 'node:fs';

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
  const page = await browser.newPage();
  const png = await page.evaluate(() => {
    const { sin, cos, min, max, exp } = Math;
    const W = 900, H = 240, CENTER = 178, TILT = 1.13;
    const bell = d => exp(-d * d);
    const edge = x => (7.8 + 36 * bell((x - CENTER) / 50)) * min(1, max(0, x - 19) / 38);

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d'), data = ctx.createImageData(W, H), out = data.data;
    const c = cos(TILT), s = sin(TILT);
    for (let x = 0; x < W; x++) {
      const dx = x - CENTER, rim = edge(x);
      const spread = min(1, max(0, x - 17) / 58);
      const wide = 1 + 0.4 * bell(dx / 105);
      for (let j = 0; j < H; j++) {
        const y = j - H / 2, d = Math.abs(y) - rim;
        const p = (j * W + x) * 4;
        const u = dx * c + y * s, v = y * c - dx * s;
        const orbit = Math.sqrt(u * u + v * v * 16);
        const r = (orbit - 96) * 0.36;
        const front = min(1, max(0, 0.5 + v / 24));
        const mask = front + (1 - front) * 0.29 * min(1, max(0, d / 12));
        const orbitLight = mask * (0.44 + 0.56 * bell((u + 28) / 84));
        const disk = orbitLight * (0.81 * bell(r / 2.4) + 0.55 * bell(r / 8) + 0.23 * bell(r / 19)
          + 0.36 * bell((r - 5.7) / 1.2) + 0.26 * bell((r + 5.4) / 0.92));
        const gold = 0.86 * bell((d - 2) / 3.5) + 0.57 * bell((d - 4) / (10 * wide))
          + 0.2 * bell((d - 4) / (23 * wide));
        const white = bell((d - 1) / 1.8);
        const cold = 0.68 * bell((d - 23) / (20 * wide)) + 0.42 * bell((d - 22) / (44 * wide));
        const cover = min(1, max(0, d + 1.3));
        // 远侧光带在黑芯上沿弯折，近侧遮挡的部分不再叠亮。
        const lens = Math.hypot(dx * 0.9, y) - 41;
        const bend = min(1, max(0, -v / 24)) * (1 - cover);
        const crescent = bend * (0.83 * bell(lens / 1.7) + 0.32 * bell(lens / 5));
        const light = cover * gold + disk + crescent;
        const blue = cover * cold * min(1, max(0, d / 16));
        const hot = cover * white + 0.75 * orbitLight * bell(r / 1.7);
        const fade = min(1, spread + 0.6 * bell((x - 29) / 17)) * min(1, (H / 2 - Math.abs(y)) / 16);
        out[p] = 3 + 255 * light + 39 * blue;
        out[p + 1] = 2 + 153 * light + 103 * hot + 22 * blue;
        out[p + 2] = 11 + 9 * light + 165 * hot + 185 * blue;
        out[p + 3] = 255 * fade * min(1, 1 - cover + light * 2.1 + blue * 0.54);
      }
    }
    ctx.putImageData(data, 0, 0);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  fs.writeFileSync('www/assets/fx/vacuum-horizon-02.png', Buffer.from(png, 'base64'));
} finally {
  await browser.close();
}
