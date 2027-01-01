// HUD 对图样本（Codex T-027，docs/art/hud-v2.md §04）：用现有测试入口拍可重复的真实战斗截图，给 Codex 对图。不改正式界面。
//   三组构筑 × 两种视口（360×640、390×844）：
//     stage-3of4         闯关：起始激光 Lv3，副技 电 Lv5（觉醒余震）/ 水 Lv3 / 冰 Lv2 → 在场 3/4、累计 3/5
//     endless-8of8       无尽：起始激光 Lv5，副技 火 5 / 电 5（余震）/ 水 4 / 冰 5（主动寒潮）/ 风 5 / 土 2 / 毒 3 / 暗 1 → 8/8、8/8
//     endless-fused-7of8 无尽：同上，风 + 火 融合成火焰旋风 → 在场 7/8、累计 8/8
//     stage-6of6-locked  闯关：主角觉醒 + 电冰 / 土毒融合 + 水 2 → 3/4、5/5，空的那格锁住（底栏验证源色融合框、双元素拼图）
//     continue-to-endless 闯关 4 格 → 同一局续打无尽，底栏立即换八格、清场 / 主动挪位（截两张）
//   T-024A 底栏语义断言：格子种类 / 角标 / 计数 / 按钮坐标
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
  { name: 'endless-fused-7of8', endless: true, starterLv: 5, skills: [['flame', 5], ['chain', 5, 'spec'], ['nova', 4], ['orbit', 5, 'active'], ['tornado', 5], ['guard', 2], ['trail', 3], ['voidorb', 1]], fuse: [['tornado', 'flame', 'fire+wind']] },
  // T-024A：累计 5/5 时空格显示锁；主角已觉醒；其他配方（电冰 / 土毒）用源色框 + 双元素拼图
  { name: 'stage-6of6-locked', endless: false, starterLv: 5, awaken: 2, skills: [['chain', 5], ['orbit', 5], ['guard', 5], ['trail', 5], ['nova', 2]], fuse: [['chain', 'orbit', 'ice+thunder'], ['guard', 'trail', 'earth+poison']] },
  // T-024A：同一局通关续打无尽 → 底栏立即从四格换成八格，清场 / 主动按钮挪位
  { name: 'continue-to-endless', endless: false, switchToEndless: true, starterLv: 5, skills: [['chain', 5], ['nova', 3], ['orbit', 5, 'active'], ['tornado', 2]] },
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
        const main0 = w.owned.get(w.starter);
        main0.level = sc.starterLv;
        if (sc.awaken) main0.specWith(SPECS[w.starter]); // 觉醒和专精合成一次（ES-MAIN-01）
        for (const [id, lv, spec] of sc.skills) {
          w.add(id);
          const inst = w.owned.get(id);
          inst.level = lv;
          if (spec === 'spec') inst.specWith(SPECS[id]);
          if (spec === 'active') inst.specWith(ACTIVE_SPECS[id]);
        }
        for (const [a, b, key] of sc.fuse || []) w.fuse(a, b, PAIRS.find((q) => q.key === key));
        for (const [id, lv] of sc.extra || []) { w.add(id); w.owned.get(id).level = lv; }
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
      const barOf = () => page.evaluate(() => {
        const h = window.__ES.scene.getScene('Hud');
        const b = h.skillBar;
        return { mode: b.mode, starter: b.starterInfo, slots: b.slots.map((x) => x && { id: x.id, kind: x.kind, badge: x.badge, level: x.level, fusion: x.fusion, icon: x.icon }), count: [b.countEl.text, b.countSp.text], clear: [h.clearBtn.x, h.clearBtn.y], act: [h.actBtn.x, h.actBtn.y, h.actBtn.visible], oldRow: h.skillIcons.length };
      });
      meta.bar = await barOf();
      if (sc.switchToEndless) {
        meta.barBefore = meta.bar;
        await page.screenshot({ path: `${out}/hud-${sc.name}-before-${view.width}x${view.height}.png` });
        await page.evaluate(() => {
          const gs = window.__ES.scene.getScene('Game');
          Object.assign(gs.run, { endless: true, endlessMode: 'continue', endlessAt: gs.run.time, endlessGold: 0, endlessChests: 0 });
          gs.endlessT = 60;
          gs.setupEndlessBosses();
          gs.bosses.bossIndex = 0;
        });
        for (let i = 0; i < 50; i++) { await page.waitForTimeout(200); meta.bar = await barOf(); if (meta.bar && meta.bar.mode === 'endless') break; } // 机器忙时 0.4 秒里可能一帧都没画，等它真的换过来；10 秒还不换就是坏了
        await page.waitForTimeout(400);
        meta.bar = await barOf();
        meta.caps = await page.evaluate(() => { const st = window.__ES.scene.getScene('Game').upgrades.capStatus(); return { mode: st.endless ? 'endless' : 'stage', slots: st.slots.join('/'), elements: st.elements.join('/'), specs: st.specs.join('/'), fusions: st.fusions.join('/') }; });
      }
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
A(by('stage-3of4').length === 2 && by('stage-3of4').every((s) => s.caps.slots === '3/4' && s.caps.elements === '3/5'), 'stage-3of4: 在场 3/4、累计 3/5，两个视口');
A(by('endless-8of8').length === 2 && by('endless-8of8').every((s) => s.caps.slots === '8/8' && s.caps.elements === '8/8' && s.caps.mode === 'endless'), 'endless-8of8: 8/8、8/8');
A(by('endless-fused-7of8').length === 2 && by('endless-fused-7of8').every((s) => s.caps.slots === '7/8' && s.caps.elements === '8/8' && s.skills.some((k) => k.fusion === '火焰旋风')), 'endless-fused-7of8: 火焰旋风后 7/8、8/8');
// T-024A 底栏语义
const one = (n) => by(n).find((s) => s.viewport.width === 390) || {};
const kinds = (b) => (b && b.slots || []).map((x) => (x ? x.kind : '-')).join(',');
const S1 = one('stage-3of4').bar, E8 = one('endless-8of8').bar, F7 = one('endless-fused-7of8').bar, LK = one('stage-6of6-locked').bar, CT = one('continue-to-endless');
A(S1 && S1.mode === 'stage' && kinds(S1) === 'spec,lv3,lv2,empty' && S1.oldRow === 0 && S1.starter.id === 'laser' && S1.count.join() === '元素 3/5,觉醒 1/2', `T-024A 主线：三格 + 一个可学空格、左上旧技能排不再显示：${kinds(S1)} ${S1 && S1.count}`);
A(E8 && E8.mode === 'endless' && kinds(E8) === 'max,spec,lv4,active,max,lv2,lv3,lv1' && E8.slots[3].badge === 'cyan' && E8.slots[1].badge === 'gold', `T-024A 无尽：八格依持有顺序、金冠 / 青冠：${kinds(E8)}`);
A(F7 && kinds(F7).split(',').filter((k) => k === 'fusion').length === 1 && kinds(F7).endsWith('locked') && F7.slots.find((x) => x && x.kind === 'fusion').fusion === 'fire+wind', `T-024A 无尽融合后 7/8：火焰旋风格 + 累计 8/8 的锁格：${kinds(F7)}`);
A(LK && LK.mode === 'stage' && LK.starter.spec === 'laser' && kinds(LK) === 'fusion,fusion,lv2,locked' && LK.count[0] === '元素 5/5', `T-024A 主线主角觉醒 + 两组融合：${kinds(LK)} ${LK && LK.count}`);
A(CT.barBefore && CT.barBefore.mode === 'stage' && CT.bar && CT.bar.mode === 'endless' && kinds(CT.bar) === 'max,lv3,active,lv2,empty,empty,empty,empty', `T-024A 续战：四格立即换八格：${kinds(CT.bar)}`);
A(CT.barBefore && CT.barBefore.clear.join() === '625,1010' && CT.barBefore.act.slice(0, 2).join() === '628,890' && CT.bar.clear.join() === '625,938' && CT.bar.act.slice(0, 2).join() === '628,822' && CT.bar.act[2] === true, 'T-024A 清场 / 主动按钮随模式挪到 hud-v2 坐标');
// T-031：融合格用新图集（火焰旋风仍是独立原画）
A(F7 && F7.slots.find((x) => x && x.kind === 'fusion').icon === 'solo', 'T-031 火焰旋风仍用 v3 独立原画');
A(LK && LK.slots.filter((x) => x && x.kind === 'fusion').map((x) => `${x.fusion}:${x.icon}`).join() === 'ice+thunder:atlas,earth+poison:atlas', `T-031 冰链 / 腐蚀岩盾用融合图集：${LK && LK.slots.map((x) => x && x.icon).join()}`);
fs.writeFileSync(`${out}/hud-samples.json`, JSON.stringify({ samples, errors: errs }, null, 1));
console.log(JSON.stringify({ samples, errors: errs }, null, 1));
await browser.close();
