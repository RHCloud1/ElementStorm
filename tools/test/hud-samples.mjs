// HUD 对图样本（Codex T-027，docs/art/hud-v2.md §04）：用现有测试入口拍可重复的真实战斗截图，给 Codex 对图。不改正式界面。
//   三组构筑 × 两种视口（360×640、390×844）：
//     stage-3of4         闯关：起始激光 Lv3，副技 电 Lv5（专精余震）/ 水 Lv3 / 冰 Lv2 → 在场 3/4、累计 3/6
//     endless-8of8       无尽：起始激光 Lv5，副技 火 5 / 电 5（余震）/ 水 4 / 冰 5（主动寒潮）/ 风 5 / 土 2 / 毒 3 / 暗 1 → 8/8、8/8
//     endless-fused-7of8 无尽：同上，风 + 火 融合成火焰旋风 → 在场 7/8、累计 8/8
//   固定：种子 20261215、第 1 关、主角不动（镜头不动）、刷怪关掉、身边固定一圈高血量史莱姆；关卡横幅消失后再拍；
//   性能浮层关掉（Save.data.perfHud = false），真实 HUD 保留（测试版的调试按钮是正式 HUD 的一部分，保留）。
//   输出：outDir/hud-<场景>-<宽>x<高>.png + outDir/hud-samples.json（起始、技能 ID / 等级 / 专精 / 融合、容量、canvas 实际边界）。
// 复现：python3 tools/test/serve.py 8080 www & → cd tools/test && node hud-samples.mjs http://127.0.0.1:8080/ <outDir>
// 用法（CI：tools/test/ci.sh）：node hud-samples.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M07
 * @feature ES-HUDSAMPLE-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读 / 摆场景，不改游戏代码；同一代码同一视口截图内容可复现（世界层动画除外）
 * @depends M07/HudScene, M02/upgrades.capStatus
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import fs from 'node:fs';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
fs.mkdirSync(out, { recursive: true });
const VIEWS = [{ width: 360, height: 640 }, { width: 390, height: 844 }];
const SCENES = [
  { name: 'stage-3of4', endless: false, starterLv: 3, skills: [['chain', 5, 'spec'], ['nova', 3], ['orbit', 2]] },
  { name: 'endless-8of8', endless: true, starterLv: 5, skills: [['flame', 5], ['chain', 5, 'spec'], ['nova', 4], ['orbit', 5, 'active'], ['tornado', 5], ['guard', 2], ['trail', 3], ['voidorb', 1]] },
  { name: 'endless-fused-7of8', endless: true, starterLv: 5, skills: [['flame', 5], ['chain', 5, 'spec'], ['nova', 4], ['orbit', 5, 'active'], ['tornado', 5], ['guard', 2], ['trail', 3], ['voidorb', 1]], fuse: ['tornado', 'flame', 'fire+wind'] },
];

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
const samples = [];
for (const view of VIEWS) {
  const page = await browser.newPage({ viewport: view });
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  try {
    await page.goto(url);
    await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
    for (const sc of SCENES) {
      await page.evaluate(async () => {
        const { Save } = await import('./src/systems/save.js');
        Save.data.perfHud = false; // 性能浮层关
        const sm = window.__ES.scene;
        for (const k of ['LevelUp', 'Pause', 'ActiveTip', 'GameOver', 'Hud', 'Game']) { const s = sm.getScene(k); if (s && (s.sys.isActive() || s.sys.isPaused())) sm.stop(k); }
        sm.getScene('Menu').scene.start('Game', { stage: 1, main: 'laser', seed: 20261215 });
      });
      await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && g.run.time < 2; }, null, { timeout: 20000 });
      const meta = await page.evaluate(async (sc) => {
        const { PAIRS } = await import('./src/config/fusions.js');
        const { SPECS, ACTIVE_SPECS } = await import('./src/config/specs.js');
        const gs = window.__ES.scene.getScene('Game');
        gs.spawner.update = () => {};
        gs.bosses.update = () => {};
        gs.openLevelUp = () => {};
        gs.openRelic = () => {};
        gs.openActiveTip = () => { gs.activeTip = null; };
        gs.inputCtl.getDirection = () => ({ x: 0, y: 0 });
        const p = gs.player;
        p.stats.maxHp = p.hp = 1e7;
        if (sc.endless) { // 和正式入口一样把无尽计时 / 首领时间表都设好（只改 run.endless 会让每分钟奖励算出 NaN）
          Object.assign(gs.run, { endless: true, endlessMode: 'continue', endlessAt: gs.run.time, endlessGold: 0, endlessChests: 0 });
          gs.endlessT = 60;
          gs.setupEndlessBosses();
          gs.bosses.bossIndex = 0;
        }
        const w = gs.weapons;
        w.owned.get(w.starter).level = sc.starterLv;
        for (const [id, lv, spec] of sc.skills) {
          w.add(id);
          const inst = w.owned.get(id);
          inst.level = lv;
          if (spec === 'spec') inst.specWith(SPECS[id]);
          if (spec === 'active') inst.specWith(ACTIVE_SPECS[id]);
        }
        if (sc.fuse) w.fuse(sc.fuse[0], sc.fuse[1], PAIRS.find((q) => q.key === sc.fuse[2]));
        gs.upgrades.recalcPlayer();
        // 身边一圈固定位置的高血量史莱姆（不动），让战斗层有东西但不挡 HUD
        for (let i = 0; i < 16; i++) {
          const a = (i / 16) * Math.PI * 2;
          const e = gs.enemies.spawn('slime', p.x + Math.cos(a) * 230, p.y + Math.sin(a) * 230, 1e5);
          if (e) { e.speed = 0; e.kbResist = 1; }
        }
        const st = gs.upgrades.capStatus();
        return {
          starter: w.starter, starterLv: w.owned.get(w.starter).level,
          skills: [...w.owned.values()].filter((i) => i.id !== w.starter).map((i) => ({ id: i.id, level: i.level, spec: i.spec ? i.spec.key : null, fusion: i.fusion ? i.fusion.name : null })),
          caps: { mode: st.endless ? 'endless' : 'stage', slots: st.slots.join('/'), elements: st.elements.join('/'), specs: st.specs.join('/'), fusions: st.fusions.join('/') },
        };
      }, sc);
      // 等关卡横幅消失（HUD 横幅 3.6 秒后开始淡出、4.2 秒销毁；先固定等 4.6 秒，避免读到上一局已销毁的横幅）
      await page.waitForTimeout(4600);
      await page.waitForFunction(() => { const h = window.__ES.scene.getScene('Hud'); return h && (!h.banner || !h.banner.active); }, null, { timeout: 15000 });
      await page.waitForTimeout(300);
      const canvas = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), width: +r.width.toFixed(1), height: +r.height.toFixed(1), scale: +(r.width / 720).toFixed(4) }; });
      const file = `hud-${sc.name}-${view.width}x${view.height}.png`;
      await page.screenshot({ path: `${out}/${file}` });
      samples.push({ file, viewport: view, canvas, game: { width: 720, height: 1280 }, seed: 20261215, stage: 1, ...meta });
    }
  } catch (e) {
    errs.push('TEST: ' + String(e.stack || e));
  }
  await page.close();
}
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const by = (n) => samples.filter((s) => s.file.startsWith(`hud-${n}-`));
A(by('stage-3of4').length === 2 && by('stage-3of4').every((s) => s.caps.slots === '3/4' && s.caps.elements === '3/6'), 'stage-3of4: 在场 3/4、累计 3/6，两个视口');
A(by('endless-8of8').length === 2 && by('endless-8of8').every((s) => s.caps.slots === '8/8' && s.caps.elements === '8/8' && s.caps.mode === 'endless'), 'endless-8of8: 8/8、8/8');
A(by('endless-fused-7of8').length === 2 && by('endless-fused-7of8').every((s) => s.caps.slots === '7/8' && s.caps.elements === '8/8' && s.skills.some((k) => k.fusion === '火焰旋风')), 'endless-fused-7of8: 火焰旋风后 7/8、8/8');
fs.writeFileSync(`${out}/hud-samples.json`, JSON.stringify({ samples, errors: errs }, null, 1));
console.log(JSON.stringify({ samples, errors: errs }, null, 1));
await browser.close();
