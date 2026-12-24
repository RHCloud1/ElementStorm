// T-035（Codex docs/art/world-02 README#t-035）：第一关「幽暗草原」新地面（tools/art/meadow_tile.py 平铺版 1120×1120，1:1 显示）。
//   - 贴图：第一关（及第 8 关噩梦循环、独立无尽，同一主题）用 w-ground-meadow；第 2～7 关仍用各自原来的 ground_*
//   - 跨缝：横 / 纵 / 斜三个方向各连续跨两次接缝（接缝正好经过屏幕中心 = 主角脚下），接缝处摆经验 / 金币和 Boss 预警圈；
//     截图 ground-<宽>x<高>-<方向><序号>.png；390×844 另录一段连续滚动视频 ground-scroll-390x844.webm
//   - 雾 / 主角光源仍在；地面跟随不变（tilePosition = 主角 − 半屏）
//   - 帧耗：同一页面、同样 60 / 150 / 260 只静止的怪，新旧地面各量 3 秒（CI 无头 Chromium 软件渲染，只看新旧差，不代表真机）
//   - 重开：重开一局后显示对象数、纹理数、各对象池占用和第一次开局一致（没有残留）
// 用法（CI：tools/test/ci.sh）：node check-ground.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M05
 * @feature ES-GROUND-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends config/world-art groundFor, GameScene ground / fog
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
const report = { shots: [] };
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const DIRS = { h: [1, 0], v: [0, 1], d: [1, 1] };

async function open(page, data) {
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
  await start(page, data);
}

async function start(page, data) {
  if (data === 'restart') {
    // 「再来一局」：GameScene.restartRun（结算页的同一路径）
    await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.enemies.__old = true; gs.restartRun(); });
    await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.enemies && !g.enemies.__old && g.run && g.run.time < 2; }, null, { timeout: 20000 });
    return stub(page);
  }
  // 已经在局里就先回主菜单（和正常结算后再开一局的路径一样）
  if (await page.evaluate(() => !!window.__ES.scene.getScene('Game')?.sys.isActive())) {
    await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.enemies.__old = true; gs.toMenu(); });
    await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
  }
  await page.evaluate(async (d) => {
    const { Save } = await import('./src/systems/save.js');
    Save.data.perfHud = false;
    window.__ES.scene.getScene('Menu').scene.start('Game', d);
  }, data);
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.enemies && !g.enemies.__old && g.run && g.run.time < 2; }, null, { timeout: 20000 });
  return stub(page);
}

// 停掉刷怪 / Boss / 升级 / 拾取 / 武器，主角不死
async function stub(page) {
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.spawner.update = () => {};
    gs.bosses.update = () => {};
    gs.openLevelUp = () => {};
    gs.openRelic = () => {};
    gs.xp.update = () => {};
    gs.coins.update = () => {};
    gs.weapons.owned.forEach((w) => { w.update = () => {}; });
    gs.player.stats.maxHp = gs.player.hp = 1e7;
  });
}

// 主角放到 (x, y)，等镜头和地面跟上
async function moveTo(page, x, y) {
  await page.evaluate(([x, y]) => { const p = window.__ES.scene.getScene('Game').player; p.sprite.x = x; p.sprite.y = y; window.__f0 = window.__ES.loop.frame; }, [x, y]);
  await page.waitForFunction(() => window.__ES.loop.frame > window.__f0 + 2, null, { timeout: 20000, polling: 50 }); // 机器慢时 200 毫秒里可能一帧都没跑
  await page.waitForTimeout(200);
}

// 接缝附近摆拾取物和预警圈（预警圈的 warn 设很大，bosses.update 也停了，所以一直停在画面上）
async function props(page, x, y) {
  await page.evaluate(([x, y]) => {
    const gs = window.__ES.scene.getScene('Game');
    for (let i = -2; i <= 2; i++) gs.xp.drop(x + 140 + i * 18, y - 90 + i * 22, 5);
    gs.coins.drop(x - 150, y - 60, 1, 3);
    gs.bosses.telegraph(x + 40, y + 260, { warn: 999, radius: 170, damage: 0 }, false);
  }, [x, y]);
}

for (const view of [{ width: 360, height: 640 }, { width: 390, height: 844 }]) {
  const page = await browser.newPage({ viewport: view });
  const tag = `${view.width}x${view.height}`;
  try {
    await open(page, { stage: 1, main: 'laser', seed: 20261215 });
    const info = await page.evaluate(() => {
      const gs = window.__ES.scene.getScene('Game');
      const tex = gs.ground.displayTexture; // Phaser 3.60+ TileSprite：原贴图在 displayTexture，texture 是它自己的画布
      const src = tex.getSourceImage();
      return { key: tex.key, w: src.width, h: src.height, fog: gs.fog.visible && gs.fog.displayTexture.key, light: gs.player.light.visible, tileScale: [gs.ground.tileScaleX, gs.ground.tileScaleY] };
    });
    report[tag] = { info, seams: {} };
    const T = info.w;
    // 每个方向：从 0.5T 走到 2.5T，在 T、1.5T、2T 处截图（T、2T = 接缝穿过屏幕中心）
    for (const [dir, [dx, dy]] of Object.entries(DIRS)) {
      const seq = [];
      for (const k of [0.5, 1, 1.5, 2, 2.5]) {
        const x = dx * k * T + (dx ? 0 : 200);
        const y = dy * k * T + (dy ? 0 : 200);
        await moveTo(page, x, y);
        if (k === 1 || k === 2) await props(page, x, y);
        await page.waitForTimeout(150);
        const st = await page.evaluate(() => {
          const gs = window.__ES.scene.getScene('Game');
          const p = gs.player;
          return { px: Math.round(p.x), py: Math.round(p.y), tx: Math.round(gs.ground.tilePositionX), ty: Math.round(gs.ground.tilePositionY), fx: Math.round(gs.fog.tilePositionX), cam: Math.round(gs.cameras.main.scrollX) };
        });
        st.followOk = st.tx === st.px - 360 && st.ty === st.py - 640 && st.fx === st.tx;
        if (k !== 0.5) {
          const file = `ground-${tag}-${dir}${k}.png`;
          await page.screenshot({ path: `${out}/${file}` });
          report.shots.push(file);
        }
        seq.push(st);
      }
      report[tag].seams[dir] = seq;
    }
  } catch (e) {
    errs.push(`TEST ${tag}: ` + String(e.stack || e));
  }
  await page.close();
}

// 连续滚动录像（390×844）：横、纵、斜各跨两次接缝，约 700 逻辑像素 / 秒
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, recordVideo: { dir: `${out}/video`, size: { width: 390, height: 844 } } });
  const page = await ctx.newPage();
  await open(page, { stage: 1, main: 'laser', seed: 20261215 });
  const T = await page.evaluate(() => window.__ES.scene.getScene('Game').ground.displayTexture.getSourceImage().width);
  for (const [, [dx, dy]] of Object.entries(DIRS)) {
    for (const k of [1, 2]) await props(page, dx * k * T + (dx ? 0 : 200), dy * k * T + (dy ? 0 : 200));
  }
  report.video = await page.evaluate(async (T) => {
    const gs = window.__ES.scene.getScene('Game');
    const p = gs.player.sprite;
    const legs = [[1, 0], [0, 1], [1, 1]];
    let frames = 0;
    const t00 = performance.now();
    for (const [dx, dy] of legs) {
      const t0 = performance.now();
      const len = 2 * T * Math.hypot(dx, dy);
      await new Promise((res) => {
        const step = () => {
          const d = Math.min(len, (performance.now() - t0) * 0.7);
          const k = 0.5 * T + (d / len) * 2 * T;
          p.x = dx ? dx * k : 200;
          p.y = dy ? dy * k : 200;
          frames++;
          if (d >= len) res(); else requestAnimationFrame(step);
        };
        step();
      });
    }
    return { frames, seconds: +((performance.now() - t00) / 1000).toFixed(1) };
  }, T);
  await page.waitForTimeout(300);
  const v = page.video();
  await ctx.close();
  if (v) { fs.renameSync(await v.path(), `${out}/ground-scroll-390x844.webm`); report.shots.push('ground-scroll-390x844.webm'); }
} catch (e) {
  errs.push('TEST video: ' + String(e.stack || e));
}

// 帧耗（新旧地面对照）+ 重开后占用 + 其他关卡映射
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  try {
    await open(page, { stage: 1, main: 'laser', seed: 20261215 });
    const census = () => page.evaluate(() => {
      const gs = window.__ES.scene.getScene('Game');
      const pools = {};
      const add = (name, pool) => { if (pool) pools[name] = { active: pool.active.length, free: pool.free.length }; };
      add('enemies', gs.enemies.pool);
      add('gems', gs.xp.pool);
      add('coins', gs.coins.pool);
      add('pickups', gs.pickups && gs.pickups.pool);
      for (const k of ['texts', 'flashes', 'rings', 'streaks', 'bolts', 'reactionTexts']) add(k, gs.combat[k]);
      return { ground: gs.ground.displayTexture.key, children: gs.children.list.length, textures: window.__ES.textures.getTextureKeys().length, pools };
    });
    report.census = { first: await census() };
    report.frame = {};
    for (const n of [60, 150, 260]) {
      report.frame[n] = {};
      for (const key of ['w-ground-meadow', 'ground', 'w-ground-meadow', 'ground']) {
        await page.evaluate(([n, key]) => {
          const gs = window.__ES.scene.getScene('Game');
          gs.ground.setTexture(key);
          gs.enemies.releaseAll();
          const p = gs.player;
          const types = ['slime', 'bat', 'beetle'];
          for (let i = 0; i < n; i++) {
            // 铺满屏幕内（720×1280 逻辑），固定位置
            const x = p.x - 330 + ((i * 97) % 660), y = p.y - 600 + ((i * 53) % 1200);
            const e = gs.enemies.spawn(types[i % 3], x, y, 1e9); e.speed = 0;
          }
          gs.perf.i = 0; gs.perf.n = 0;
        }, [n, key]);
        await page.waitForTimeout(3000);
        const s = await page.evaluate(() => {
          const gs = window.__ES.scene.getScene('Game');
          const s = gs.perf.summary();
          return { ground: gs.ground.displayTexture.key, frames: gs.perf.n, fps: s.fps, frameP50: s.frameP50, frameP95: s.frameP95, logicP50: s.logicP50, enemies: s.enemies };
        });
        const slot = key === 'ground' ? 'old' : 'new';
        (report.frame[n][slot] = report.frame[n][slot] || []).push(s);
      }
    }
    await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.ground.setTexture('w-ground-meadow'); gs.enemies.releaseAll(); });
    report.census.afterRun = await census();
    await start(page, 'restart');
    report.census.restart = await census();
    // 其他关卡和同主题循环 / 独立无尽
    report.stages = {};
    for (const d of [2, 3, 4, 5, 6, 7, 8].map((n) => ({ stage: n, main: 'laser' })).concat([{ stage: 1, main: 'laser', endless: 'solo' }])) {
      await start(page, d);
      report.stages[d.endless ? 'solo' : d.stage] = await page.evaluate(async () => {
        const { stageAt } = await import('./src/config/stages.js');
        const gs = window.__ES.scene.getScene('Game');
        return { key: gs.ground.displayTexture.key, theme: gs.stage.key, configured: stageAt(gs.stageN).ground };
      });
    }
  } catch (e) {
    errs.push('TEST frame: ' + String(e.stack || e));
  }
  await page.close();
}

for (const tag of ['360x640', '390x844']) {
  const r = report[tag];
  if (!r) { A(false, `${tag}: 没有结果`); continue; }
  A(r.info.key === 'w-ground-meadow', `${tag}: 第一关用新地面（实际 ${r.info.key}）`);
  A(r.info.w === r.info.h && r.info.w >= 1024, `${tag}: 地面贴图是正方形平铺图（${r.info.w}×${r.info.h}）`);
  A(r.info.tileScale[0] === 1 && r.info.tileScale[1] === 1, `${tag}: 1:1 显示`);
  A(r.info.fog === 'fog' && r.info.light, `${tag}: 雾和主角光源还在`);
  for (const [dir, seq] of Object.entries(r.seams)) A(seq.every((s) => s.followOk), `${tag} ${dir}: 地面 / 雾跟随主角`);
}
const S = report.stages || {};
for (const n of [2, 3, 4, 5, 6, 7]) A(S[n] && S[n].key === S[n].configured && S[n].key !== 'w-ground-meadow', `第 ${n} 关仍用原地面（${S[n] && S[n].key}）`);
A(S[8] && S[8].theme === 'meadow' && S[8].key === 'w-ground-meadow', '第 8 关（草原噩梦循环）用新地面');
A(S.solo && S.solo.key === 'w-ground-meadow', '独立无尽（第一关主题）用新地面');
const C = report.census || {};
A(C.first && C.restart && C.first.children === C.restart.children && C.restart.textures <= C.first.textures, // 首次提示只在第一局出，重开后贴图少几张是正常的；变多才是没收干净
   `重开后显示对象 / 纹理数和第一次一致（${C.first && C.first.children}/${C.restart && C.restart.children}，${C.first && C.first.textures}/${C.restart && C.restart.textures}）`);
A(C.restart && Object.values(C.restart.pools).every((p) => p.active === 0 && p.free === 0), '重开后各池是新建的、没有残留占用');
for (const n of [60, 150, 260]) {
  const f = (report.frame || {})[n] || {};
  A(f.new && f.old && f.new.every((s) => s.frames > 10 && s.enemies === n && s.ground === 'w-ground-meadow') && f.old.every((s) => s.ground === 'ground'), `帧耗 ${n} 怪：新旧各量两次`);
}
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
