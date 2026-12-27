// 火流转向（负责人 12-23：火像一根指哪打哪的棍子；转向时应该是手边喷出新火，老位置留一些火，没有补充，慢慢消失）：
//   1. 不转、不走时和旧画法是同一张画（逐像素比）；没有余火；
//   2. 转 90°：手边跟着瞄准方向，末端先留在老方向上，最后整条摆正；老方向上留有余火，一秒后烧完；
//   3. 掉头 180°、双向喷射、融合火焰、低画质、主角死亡都不报错，零件显隐正确；
//   4. 伤害判定没有跟着变：同样的转向过程，新旧画法打到怪的次数和伤害一样。
// 另外拼一张 flame-turn-sheet.png：每行一种情况，从左到右是转向开始后的各个时刻（旧 / 新对照）。
// 用法（CI：tools/test/ci.sh）：node check-flame-turn.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M06
 * @feature ES-VFX-29.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见 systems/flame-stream.js
 * @depends M06/flame-stream, M03/flame
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2 });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const R = {};
const clip = { x: 0, y: 140, width: 360, height: 360 }; // 以主角为中心的一块
const snap = async (type = 'jpeg') => { await page.evaluate(() => window.__fx.render()); return `data:image/${type};base64,` + (await page.screenshot({ clip, type, ...(type === 'jpeg' ? { quality: 90 } : {}) })).toString('base64'); };
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 1, main: 'flame', trial: true }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.elementArt; }, null, { timeout: 20000, polling: 100 });
  await page.evaluate(async () => {
    const game = window.__ES;
    const { Settings } = await import('./src/systems/settings.js');
    const { pairByKey } = await import('./src/config/fusions.js');
    game.loop.sleep();
    const DT = 1000 / 60;
    const F = (window.__fx = { t: 1e6, want: 0 });
    const gs = (F.gs = () => game.scene.getScene('Game'));
    F.render = () => { const r = game.renderer; r.preRender(); game.scene.render(r); r.postRender(); };
    F.tick = (sec) => { for (let i = Math.round(sec * 60); i > 0; i--) { F.t += DT; game.scene.update(F.t, DT); } };
    // 重开一局，只留一把火：opt = { old 旧画法, fuse 融合配方, twin 双向, fx 画质, foes 靶子, walk 一直往右走, fight 真打：正常刷怪、火自己挑方向 }
    F.setup = (opt = {}) => {
      Settings.setFx(opt.fx || 'high');
      game.scene.stop('Hud');
      gs().scene.restart({ stage: 1, main: 'flame', trial: true, seed: 20261223 });
      F.t += 1000; game.scene.update(F.t, DT); game.scene.update(F.t += DT, DT);
      const g = gs(), w = g.weapons.owned.get('flame');
      game.scene.stop('Hud');
      if (!opt.fight) g.spawner.update = () => {};
      g.bosses.update = () => {}; g.openLevelUp = () => {}; g.openRelic = () => {}; g.openActiveTip = () => {}; g.xp.add = () => {};
      g.enemies.releaseAll();
      g.player.takeDamage = () => false;
      g.children.list.filter((o) => o.type === 'Text').forEach((o) => o.setVisible(false)); // 开场的关卡名
      w.level = 5;
      if (opt.fuse) { const p = pairByKey(opt.fuse); w.fuse(p.els.find((e) => e !== 'fire'), p); }
      if (opt.twin) { const mod = w.mod; w.mod = function (k, d) { return k === 'twinCone' ? true : mod.call(this, k, d); }; }
      if (opt.old && g.elementArt.flames) g.elementArt.flames.able = false;
      if (!opt.fight) w.aim = () => { w.want = F.want; };
      const go = opt.walk ? { x: 1, y: 0 } : { x: 0, y: 0 };
      g.inputCtl.getDirection = () => go;
      w.angle = w.want = F.want = -Math.PI / 4;
      if (opt.fight) { g.run.time = 150; w.level = 3; }
      F.w = w;
      F.hits = 0; F.dealt = 0;
      if (opt.foes) {
        const pos = [];
        for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, r = 110 + (i % 3) * 90; const e = g.enemies.spawn('slime', g.player.x + Math.cos(a) * r, g.player.y + Math.sin(a) * r, 1e6); if (e) { e.speed = 0; pos.push([e, e.x, e.y]); } }
        g.events.on('update', () => pos.forEach(([e, x, y]) => { e.x = x; e.y = y; e.kbX = e.kbY = 0; }));
        const hit = w.hit; w.hit = function (e, d, ...x) { F.hits++; F.dealt += d; return hit.call(this, e, d, ...x); };
      }
      F.tick(opt.fight ? 7 : 1.9); // 开场转向留下的余火先烧完
      return !!g.elementArt.flames;
    };
    F.turn = (deg) => { F.want = F.w.angle + (deg * Math.PI) / 180; F.w.aimT = 0; };
    F.look = () => {
      const fs = gs().elementArt.flames; if (!fs) return null;
      const pair = fs.map.get(F.w) || [], s = pair[0];
      return { aim: +F.w.angle.toFixed(3), root: s && +s.dir[0].toFixed(3), tip: s && +s.dir[s.dir.length - 1].toFixed(3), licks: fs.licks.size,
        ropes: pair.map((x) => x && Object.fromEntries(Object.entries(x.ropes).map(([k, r]) => [k, r.visible]))) };
    };
  });

  // 1) 不转时和旧画法一样
  const isNew = await page.evaluate(() => window.__fx.setup());
  R.still = await page.evaluate(() => window.__fx.look());
  const a = await snap('png');
  await page.evaluate(() => { const g = window.__fx.gs(); if (g.elementArt.flames) { g.elementArt.flames.able = false; g.elementArt.update(g); } });
  const b = await snap('png');
  R.same = await page.evaluate(async ([a, b]) => {
    const px = async (s) => { const im = new Image(); im.src = s; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const q = c.getContext('2d'); q.drawImage(im, 0, 0); return q.getImageData(0, 0, c.width, c.height).data; };
    const [p, q] = [await px(a), await px(b)];
    let sum = 0, big = 0, lit = 0;
    for (let i = 0; i < p.length; i += 4) { const d = Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2])); sum += d; if (d > 20) big++; if (q[i] > 150 && q[i + 2] < 120) lit++; }
    return { mean: +(sum / (p.length / 4)).toFixed(3), big, lit };
  }, [a, b]);
  if (isNew) {
    A(R.still.licks === 0 && Math.abs(R.still.root - R.still.tip) < 1e-3, `不转时没有余火、不弯 ${JSON.stringify(R.still)}`);
    A(R.same.lit > 12000 && R.same.big < R.same.lit * 0.02, `不转时和旧画法是同一张画 ${JSON.stringify(R.same)}`);
  }

  // 2) 各种转向，每个时刻截一格
  const TIMES = [0, 0.08, 0.16, 0.24, 0.32, 0.42, 0.55, 0.75, 1, 1.8];
  const ROWS = [
    { name: '旧 90°', opt: { old: true }, deg: 90 }, { name: '新 90°', opt: {}, deg: 90 },
    { name: '旧 180°', opt: { old: true }, deg: 180 }, { name: '新 180°', opt: {}, deg: 180 },
    { name: '新 小幅 25°', opt: {}, deg: 25 }, { name: '新 双向', opt: { twin: true }, deg: 90 }, { name: '新 冥焰（火暗）', opt: { fuse: 'fire+void' }, deg: 120 },
    { name: '新 边走边转', opt: { walk: true }, deg: 90 },
    { name: '新 低画质', opt: { fx: 'low' }, deg: 120 },
  ].filter((r) => isNew || r.opt.old);
  const cells = [];
  for (const r of ROWS) {
    await page.evaluate((opt) => window.__fx.setup(opt), r.opt);
    const log = [], pics = [];
    let now = 0;
    for (const t of TIMES) {
      await page.evaluate(([sec, first, deg]) => { if (first) window.__fx.turn(deg); else window.__fx.tick(sec); }, [t - now, t === 0, r.deg]);
      now = t;
      log.push({ t, ...(await page.evaluate(() => window.__fx.look())) });
      pics.push(await snap());
    }
    cells.push({ name: r.name, pics });
    R[r.name] = log;
    if (r.opt.old || !isNew) continue;
    const end = log[log.length - 1], mid = log.find((x) => x.t === 0.16), peak = Math.max(...log.map((x) => x.licks));
    A(log.every((x) => Math.abs(x.root - x.aim) < 1e-3), `${r.name}：手边的火跟着瞄准方向`);
    A(Math.abs(mid.tip - mid.aim) > 0.3 * Math.min(1, r.deg / 60), `${r.name}：转到一半时末端还在老方向上 ${JSON.stringify(mid)}`);
    A(Math.abs(end.tip - end.aim) < 1e-3 && end.licks === 0, `${r.name}：最后摆正、余火烧完 ${JSON.stringify(end)}`);
    A(peak >= (r.opt.fx === 'low' ? 3 : r.deg < 30 ? 2 : 8) && peak <= 48, `${r.name}：老位置留有余火（最多同时 ${peak} 团）`);
  }
  if (isNew) {
    const ropes = R['新 冥焰（火暗）'][2].ropes[0];
    A(ropes['fire-stream'] && (ropes['umbra-heart'] || ropes['soul-stream']), `融合火焰内外两层都会弯 ${JSON.stringify(ropes)}`);
    A(R['新 双向'][2].ropes.length === 2 && R['新 双向'][2].ropes[1]['fire-stream'], '双向喷射两股都画');
    // 3) 主角倒下：火流收起，余火烧完
    R.dead = await page.evaluate(() => { const F = window.__fx; F.setup(); F.turn(120); F.tick(0.2); const g = F.gs(); g.endRun = () => {}; g.player.alive = false; g.elementArt.update(g); const a = F.look(); for (let i = 0; i < 60; i++) { g.run.time += 1 / 60; g.elementArt.update(g); } return [a, F.look()]; });
    A(R.dead[0].ropes[0]['fire-stream'] === false && R.dead[0].licks > 0 && R.dead[1].licks === 0, `主角倒下后收起 ${JSON.stringify(R.dead)}`);
    // 4) 伤害没变
    R.dmg = [];
    for (const old of [true, false]) R.dmg.push(await page.evaluate((old) => { const F = window.__fx; F.setup({ old, foes: true }); for (const d of [90, 180, -60, 140]) { F.turn(d); F.tick(1); } return [F.hits, Math.round(F.dealt)]; }, old));
    A(R.dmg[0][0] > 20 && JSON.stringify(R.dmg[0]) === JSON.stringify(R.dmg[1]), `新旧画法打到的次数和伤害一样 ${JSON.stringify(R.dmg)}`);
  }
  // 真打连拍：每 0.12 秒一张
  if (isNew) {
    await page.evaluate(() => window.__fx.setup({ fight: true }));
    const shots = [];
    for (let i = 0; i < 16; i++) { shots.push(await snap()); await page.evaluate(() => window.__fx.tick(0.12)); }
    const sheet = await browser.newPage({ viewport: { width: 4 * 464, height: 4 * 464 } });
    await sheet.setContent(`<body style="margin:0;background:#111;display:grid;grid-template-columns:repeat(4,460px);gap:4px">${shots.map((p) => `<img width=460 height=460 src="${p}">`).join('')}</body>`);
    await sheet.waitForTimeout(400);
    await sheet.screenshot({ path: `${out}/flame-fight.png` });
    await sheet.close();
  }
  // 拼图：全部情况的小图，和三行放大图
  const draw = async (file, rows, pick, size) => {
    const w = size + 4, sheet = await browser.newPage({ viewport: { width: 120 + pick.length * w, height: 34 + rows.length * w } });
    await sheet.setContent(`<body style="margin:0;background:#111;color:#fff;font:15px sans-serif"><div style="display:flex;height:30px"><div style="width:116px"></div>${pick.map((i) => `<div style="width:${w}px">${TIMES[i]} 秒</div>`).join('')}</div>${rows.map((c) => `<div style="display:flex;height:${w}px"><div style="width:116px">${c.name}</div>${pick.map((i) => `<img width=${size} height=${size} style="margin-right:4px" src="${c.pics[i]}">`).join('')}</div>`).join('')}</body>`);
    await sheet.waitForTimeout(400);
    await sheet.screenshot({ path: `${out}/${file}` });
    await sheet.close();
  };
  await draw('flame-turn-sheet.png', cells, TIMES.map((t, i) => i), 200);
  await draw('flame-turn-zoom.png', cells.filter((c) => /90|冥焰/.test(c.name)), [2, 4, 6, 7], 440);
} catch (e) { errs.push('TEST: ' + String(e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, R }, null, 1));
