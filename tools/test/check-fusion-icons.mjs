// T-031（Codex docs/art/fusion-01）：融合图标逐配方校验 + 全配方对照图。
//   - 36 个 PAIRS key 唯一；fire+wind 走 v3 独立原画，其余 35 个在 fusions.png 有帧，帧号唯一，fusionIconKind 都是 atlas
//   - 每帧非空（不透明像素够多）；每帧最外 1 像素一圈 alpha ≤ 127（缩小后没有把相邻格的光晕带进来）
//   - 对照图：每个配方画主线 50 逻辑像素（360 宽时 25px）和无尽 60（30px）两种格子，用正式的底 + 融合双色框 + 双菱形角标
//     → outDir/fusion-icons-360x640.png、fusion-icons-390x844.png
// 用法（CI：tools/test/ci.sh）：node check-fusion-icons.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M07
 * @feature ES-FUSICON-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends M07/SkillBar fusionIcon fusionIconKind, config/fusion-art.js, M02/fusions PAIRS
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import fs from 'node:fs';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
const report = {};
for (const view of [{ width: 360, height: 640 }, { width: 390, height: 844 }]) {
  const page = await browser.newPage({ viewport: view });
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  try {
    await page.goto(url);
    await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
    const r = await page.evaluate(async () => {
      const { PAIRS } = await import('./src/config/fusions.js');
      const { FUSION_ATLAS, FUSION_ART_FRAME, FUSION_SOLO_ART } = await import('./src/config/fusion-art.js');
      const { fusionIcon, fusionIconKind } = await import('./src/scenes/SkillBar.js');
      const sc = window.__ES.scene.getScene('Menu');
      const keys = PAIRS.map((p) => p.key);
      const res = { pairs: keys.length, unique: new Set(keys).size, kinds: {}, problems: [] };
      for (const k of keys) res.kinds[k] = fusionIconKind(sc, k);
      const frames = Object.values(FUSION_ART_FRAME);
      res.frames = frames.length;
      res.framesUnique = new Set(frames).size;
      res.unknownKeys = Object.keys(FUSION_ART_FRAME).filter((k) => !keys.includes(k));
      res.missing = keys.filter((k) => FUSION_ART_FRAME[k] === undefined && !FUSION_SOLO_ART[k]);
      // 像素：每帧不透明像素比例、最外一圈最大 alpha
      const tex = sc.textures.get(FUSION_ATLAS.key);
      const src = tex.getSourceImage();
      const cv = document.createElement('canvas');
      cv.width = src.width; cv.height = src.height;
      const cx = cv.getContext('2d');
      cx.drawImage(src, 0, 0);
      const C = FUSION_ATLAS.cell;
      res.atlas = [src.width, src.height];
      res.cells = {};
      for (const [k, f] of Object.entries(FUSION_ART_FRAME)) {
        const x0 = (f % FUSION_ATLAS.cols) * C, y0 = Math.floor(f / FUSION_ATLAS.cols) * C;
        const d = cx.getImageData(x0, y0, C, C).data;
        let solid = 0, edge = 0;
        for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) {
          const a = d[(y * C + x) * 4 + 3];
          if (a > 127) solid++;
          if ((x === 0 || y === 0 || x === C - 1 || y === C - 1) && a > edge) edge = a;
        }
        res.cells[k] = { frame: f, solid: Math.round((solid / (C * C)) * 1000) / 1000, edge };
        if (solid / (C * C) < 0.08) res.problems.push(`${k}: frame ${f} nearly empty (${solid})`);
        if (edge > 127) res.problems.push(`${k}: frame ${f} edge alpha ${edge}`);
      }
      // 对照图：全屏暗底，36 个配方，每个一行小格（50）+ 大格（60）
      const L = sc.add.container(0, 0).setDepth(1e6);
      L.add(sc.add.rectangle(0, 0, 720, 1280, 0x0b0f1a, 1).setOrigin(0));
      const cols = 4, cw = 180, rh = 142;
      PAIRS.forEach((p, i) => {
        const x = (i % cols) * cw + 20, y = Math.floor(i / cols) * rh + 18;
        for (const [S, ox] of [[50, 40], [60, 108]]) {
          const parts = [sc.add.image(0, 0, 'hud-base').setDisplaySize(S, S), ...fusionIcon(sc, p.key, p.els, S * 0.865), sc.add.image(0, 0, 'hud-frame-fusion').setDisplaySize(S, S),
            sc.add.image(0, S * 0.38, 'hud-badge-fusion').setDisplaySize(S * 0.61, S * 0.42)];
          L.add(sc.add.container(x + ox - 20, y + 40, parts));
        }
        L.add(sc.add.text(x - 8, y + 86, p.name || p.key, { fontFamily: 'sans-serif', fontSize: '22px', color: '#e8ecf5' }));
        L.add(sc.add.text(x - 8, y + 112, p.key, { fontFamily: 'sans-serif', fontSize: '15px', color: '#8892a8' }));
      });
      return res;
    });
    await page.waitForTimeout(400);
    const shot = `fusion-icons-${view.width}x${view.height}.png`;
    await page.screenshot({ path: `${out}/${shot}` });
    report[`${view.width}x${view.height}`] = { shot, pairs: r.pairs, kinds: Object.values(r.kinds).reduce((m, k) => ((m[k] = (m[k] || 0) + 1), m), {}) };
    if (view.width === 360) report.detail = r;
    if (r.pairs !== 36 || r.unique !== 36) errs.push(`expected 36 unique recipe keys, got ${r.pairs}/${r.unique}`);
    if (r.frames !== 35 || r.framesUnique !== 35) errs.push(`expected 35 unique atlas frames, got ${r.frames}/${r.framesUnique}`);
    if (r.unknownKeys.length) errs.push('fusion-art keys not in PAIRS: ' + r.unknownKeys.join());
    if (r.missing.length) errs.push('recipes without art: ' + r.missing.join());
    if (r.kinds['fire+wind'] !== 'solo') errs.push('fire+wind should keep the v3 solo art');
    const notAtlas = Object.entries(r.kinds).filter(([k, v]) => k !== 'fire+wind' && v !== 'atlas');
    if (notAtlas.length) errs.push('not using atlas: ' + notAtlas.map(([k, v]) => `${k}:${v}`).join());
    if (r.atlas.join() !== '768,768') errs.push('atlas size ' + r.atlas.join());
    errs.push(...r.problems);
  } catch (e) {
    errs.push(String(e.stack || e));
  }
  await page.close();
}
await browser.close();
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
