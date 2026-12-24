// T-075 / T-078 特效审核截图（Codex D23 / D24）：ES-VFX-23（暗 / 暗冰 / 风守 / 天雷）、ES-VFX-24（毒传染、风扩散、暴雪传冷）。
//   逐帧手动推进（game.loop.sleep + scene.update 33.3 ms），高 / 低两档画质各截一遍，文件 vfx-<场景>-<档>.png：
//     dark1-fly / dark1-open      暗 Lv1 小球飞行、展开        dark5-open    暗 Lv5 黑洞        darkspec-open  暗专精「坍缩」
//     darkice-fly / darkice-open  暗冰「极寒奇点」飞行、展开   gale          破阵风暴施放中     side          旧觉醒侧风（风守自动路线，续局兼容）
//     chain / sky                 普通连锁闪电 / 天雷（应分色）  contagion     中毒死亡传染       spread        风扩散（火 / 毒 / 湿）
//     blizzard                    暴雪旋风传冷                 resume        暂停 → 恢复后一帧
//   另查：密集传染时高 / 低画质只限画面、结算一样（被传染的中毒层数总数相同，画面条数低档 ≤ 10）；连续切换融合不报错、零件显隐正确。
// 用法（CI：tools/test/ci.sh）：node vfx-review.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M06
 * @feature ES-VFX-23.t, ES-VFX-24.t
 * @owner Claude（审核 Codex 特效）
 * @status REVIEW
 * @contract 只截图和核对结算，不改特效
 * @depends systems/fx-ports, systems/spread-fx, systems/actives, weapons/voidorb / chain / tornado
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
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const report = { shots: [], scenes: {} };

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').startStage(1, true, 'laser'); });
  await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive() && window.__ES.scene.getScene('Game').weapons, null, { timeout: 20000 });
  await page.evaluate(async () => {
    const game = window.__ES;
    const { Settings } = await import('./src/systems/settings.js');
    const { pairByKey } = await import('./src/config/fusions.js');
    const { specDef } = await import('./src/config/specs.js');
    game.loop.sleep();
    const DT = 1000 / 30;
    const V = (window.__vfx = { t: 1e6, Settings, pairByKey, specDef });
    const gs = () => game.scene.getScene('Game');
    V.render = () => { const r = game.renderer; r.preRender(); game.scene.render(r); r.postRender(); };
    V.tick = (n = 1) => { for (let i = 0; i < n; i++) { V.t += DT; game.scene.update(V.t, DT); V.render(); } };
    V.setup = (fx) => {
      Settings.setFx(fx);
      game.scene.stop('Hud');
      gs().scene.restart({ stage: 1, main: 'laser', seed: 20261217 });
      V.t = 1e6;
      V.tick(2);
      const g = gs();
      g.spawner.update = () => {}; g.bosses.update = () => {}; g.openLevelUp = () => {}; g.openRelic = () => {}; g.openActiveTip = () => {};
      g.player.stats.maxHp = g.player.hp = 1e9;
      g.player.sprite.setPosition(0, 0);
      g.weapons.owned.forEach((w) => { w.update = () => {}; });
      return true;
    };
    V.foe = (x, y, hp = 1e9, type = 'slime') => { const g = gs(); const e = g.enemies.spawn(type, x, y, 1); e.speed = 0; e.kbResist = 1; e.maxHp = e.hp = hp; return e; };
    V.weapon = (id, lv) => { const w = gs().weapons; if (!w.owned.has(id)) w.add(id); const i = w.owned.get(id); i.level = lv; delete i.update; return i; };
    // 跑到条件成立（最多 n 帧）
    V.until = (f, n = 120) => { for (let i = 0; i < n; i++) { if (f()) return true; V.tick(); } return f(); };
  });

  // WebGL 画布不保留绘制缓冲，toDataURL 会是黑的：手动渲染一帧后截页面
  const shot = async (name, fx) => {
    await page.evaluate(() => window.__vfx.render());
    const file = `vfx-${name}-${fx}.png`;
    await page.screenshot({ path: `${out}/${file}` });
    report.shots.push(file);
  };
  for (const fx of ['high', 'low']) {
    const S = (report.scenes[fx] = {});
    // ---- 暗：Lv1 飞行 / 展开，Lv5，专精 ----
    for (const [name, lv, spec] of [['dark1', 1, false], ['dark5', 5, false], ['darkspec', 3, true]]) {
      await page.evaluate((fx) => window.__vfx.setup(fx), fx);
      const r = await page.evaluate(([lv, spec]) => {
        const V = window.__vfx;
        V.foe(260, -40); V.foe(300, 20);
        const vo = V.weapon('voidorb', lv);
        if (spec) vo.specWith(V.specDef('voidorb'));
        let ball = null;
        const flew = V.until(() => { vo.pool.forEachActive((b) => { ball = b; }); return ball && ball.flying; }, 150);
        return { flew };
      }, [lv, spec]);
      if (name === 'dark1') await shot('dark1-fly', fx);
      const o = await page.evaluate(() => { const V = window.__vfx; const vo = V.weapon('voidorb', window.__ES.scene.getScene('Game').weapons.owned.get('voidorb').level); let ball = null; const opened = V.until(() => { vo.pool.forEachActive((b) => { ball = b; }); return ball && !ball.flying; }, 90); V.tick(8); return { opened, partsHidden: ball ? ball.parts.filter((p) => p !== ball.swirl).every((p) => !p.visible) : null }; });
      await shot(`${name}-open`, fx);
      S[name] = { ...r, ...o };
    }
    // ---- 暗冰 ----
    await page.evaluate((fx) => window.__vfx.setup(fx), fx);
    S.darkice = await page.evaluate(() => {
      const V = window.__vfx;
      V.foe(260, -40); V.foe(300, 20);
      const vo = V.weapon('voidorb', 5);
      vo.fuse('ice', V.pairByKey('ice+void'));
      let ball = null;
      const flew = V.until(() => { vo.pool.forEachActive((b) => { ball = b; }); return ball && ball.flying; }, 150);
      return { flew };
    });
    await shot('darkice-fly', fx);
    S.darkice.opened = await page.evaluate(() => { const V = window.__vfx; const vo = window.__ES.scene.getScene('Game').weapons.owned.get('voidorb'); let ball = null; const ok = V.until(() => { vo.pool.forEachActive((b) => { ball = b; }); return ball && !ball.flying; }, 90); V.tick(8); return ok; });
    await shot('darkice-open', fx);
    await page.evaluate(() => { const V = window.__vfx, vo = window.__ES.scene.getScene('Game').weapons.owned.get('voidorb'); let b0 = null; vo.pool.forEachActive((b) => { b0 = b; }); if (b0) b0.life = 5; V.tick(75); });
    await shot('darkice-snow', fx); // 黑洞前的雪花：半透明
    // ---- 火焰旋风 vs 普通旋风：同一种旋风外观，颜色不同 ----
    S.wind = {};
    for (const [name, key] of [['wind', null], ['firewind', 'fire+wind']]) {
      await page.evaluate((fx) => window.__vfx.setup(fx), fx);
      S.wind[name] = await page.evaluate((key) => {
        const V = window.__vfx;
        V.foe(120, -150); V.foe(150, -110);
        const tor = V.weapon('tornado', 5);
        if (key) tor.fuse('fire', V.pairByKey(key));
        const ok = V.until(() => { let n = 0; tor.pool.forEachActive(() => { n++; }); return n > 0; }, 200);
        V.tick(20);
        return ok;
      }, key);
      await shot(name, fx);
    }
    // ---- 破阵风暴（主动）----
    await page.evaluate((fx) => window.__vfx.setup(fx), fx);
    S.gale = await page.evaluate(() => {
      const V = window.__vfx, g = window.__ES.scene.getScene('Game');
      for (let i = 0; i < 8; i++) V.foe(Math.cos(i) * 110, Math.sin(i) * 110, 1e9);
      const tor = V.weapon('tornado', 5); tor.update = () => {};
      g.setRules(1); tor.specWith(V.specDef('tornado.active')); // 老的主动专精写法，画面和主角按钮的破阵同一套
      const ok = g.actives.trigger();
      V.tick(12);
      return { triggered: ok, galeT: +g.actives.galeT.toFixed(2) };
    });
    await shot('gale', fx);
    // ---- 旧侧风（风守自动路线，续局兼容）----
    await page.evaluate((fx) => window.__vfx.setup(fx), fx);
    S.side = await page.evaluate(() => {
      const V = window.__vfx;
      for (let i = 0; i < 6; i++) V.foe(-60 + i * 30, (i % 2 ? 1 : -1) * 120, 1e9);
      const tor = V.weapon('tornado', 3);
      const base = Object.getPrototypeOf(tor).mod;
      tor.mod = function (k, d) { return k === 'sideEvery' ? 1.2 : base.call(this, k, d); };
      tor.sideT = 0;
      V.tick(4);
      return { gusts: tor.sideGusts || 0, fx: !!tor.sideFx };
    });
    await shot('side', fx);
    // ---- 普通连锁 / 天雷 ----
    await page.evaluate((fx) => window.__vfx.setup(fx), fx);
    S.chain = await page.evaluate(() => { const V = window.__vfx; for (let i = 0; i < 5; i++) V.foe(140 + i * 40, -20 + (i % 2) * 40, 1e9); const ch = V.weapon('chain', 3); ch.update = () => {}; ch.fire(); V.tick(2); return true; });
    await shot('chain', fx);
    S.sky = await page.evaluate(() => { const V = window.__vfx; const ch = window.__ES.scene.getScene('Game').weapons.owned.get('chain'); ch.skyBolt(); V.tick(2); return true; });
    await shot('sky', fx);
    // ---- 毒死亡传染 ----
    await page.evaluate((fx) => window.__vfx.setup(fx), fx);
    S.contagion = await page.evaluate(() => {
      const V = window.__vfx, g = window.__ES.scene.getScene('Game');
      const src = V.foe(150, 0, 5);
      for (let i = 0; i < 6; i++) V.foe(150 + Math.cos(i) * 70, Math.sin(i) * 70, 1e9);
      V.tick(1);
      for (let i = 0; i < 6; i++) g.combat.status.poisonStack(src, 5, 4, 10);
      g.combat.damage(src, 100, { fromX: 0, fromY: 0 });
      V.tick(3);
      return { fx: g.combat.spreadFx ? g.combat.spreadFx.count : null };
    });
    await shot('contagion', fx);
    // ---- 风扩散（灼烧 / 中毒 / 潮湿）、暴雪传冷 ----
    for (const [name, fuse] of [['spread', null], ['blizzard', 'ice+wind']]) {
      await page.evaluate((fx) => window.__vfx.setup(fx), fx);
      S[name] = await page.evaluate((fuse) => {
        const V = window.__vfx, g = window.__ES.scene.getScene('Game'), st = g.combat.status;
        const c = V.foe(160, 0, 1e9);
        for (let i = 0; i < 6; i++) V.foe(160 + Math.cos(i) * 80, Math.sin(i) * 80, 1e9);
        V.tick(1);
        st.burnStack(c, 5, 3, 5); st.poisonStack(c, 5, 4, 10); st.wet(c); if (fuse) st.chill(c, 2);
        const tor = V.weapon('tornado', 3); tor.update = () => {};
        if (fuse) tor.fuse('ice', V.pairByKey(fuse));
        g.combat.hitSeq++;
        tor.hit(c, 30, 0, 0, 0);
        V.tick(3);
        return { fx: g.combat.spreadFx ? g.combat.spreadFx.count : null };
      }, fuse);
      await shot(name, fx);
    }
    // ---- 暂停 → 恢复 ----
    await page.evaluate((fx) => window.__vfx.setup(fx), fx);
    S.resume = await page.evaluate(() => { const V = window.__vfx, g = window.__ES.scene.getScene('Game'); V.foe(260, -40); const vo = V.weapon('voidorb', 5); V.until(() => { let o = false; vo.pool.forEachActive((b) => { if (!b.flying) o = true; }); return o; }, 200); g.scene.pause(); V.tick(5); g.scene.resume(); V.tick(3); return true; });
    await shot('resume', fx);
  }

  // ---- 连续切换融合：普通暗 → 暗冰 → 换新的普通暗，零件显隐对 ----
  await page.evaluate(() => window.__vfx.setup('high'));
  report.switch = await page.evaluate(() => {
    const V = window.__vfx, w = window.__ES.scene.getScene('Game').weapons;
    V.foe(260, -40); V.foe(300, 20);
    const r = [];
    for (let k = 0; k < 3; k++) {
      const old = w.owned.get('voidorb'); if (old) { old.destroy(); w.owned.delete('voidorb'); }
      const vo = V.weapon('voidorb', 5);
      if (k === 1) vo.fuse('ice', V.pairByKey('ice+void'));
      V.until(() => { let o = false; vo.pool.forEachActive((b) => { if (!b.flying) o = true; }); return o; }, 200);
      V.tick(4);
      let hidden = null; vo.pool.forEachActive((b) => { hidden = b.parts.filter((p) => p !== b.swirl).every((p) => !p.visible); });
      r.push({ fused: !!vo.fused, hidden });
    }
    return r;
  });

  // ---- 密集传染：高 / 低画质结算一样 ----
  report.dense = {};
  for (const fx of ['high', 'low']) {
    await page.evaluate((fx) => window.__vfx.setup(fx), fx);
    report.dense[fx] = await page.evaluate(() => {
      const V = window.__vfx, g = window.__ES.scene.getScene('Game'), st = g.combat.status;
      const srcs = [], near = [];
      for (let i = 0; i < 12; i++) { const s = V.foe(120 + (i % 4) * 90, -120 + Math.floor(i / 4) * 120, 5); srcs.push(s); }
      for (let i = 0; i < 36; i++) near.push(V.foe(100 + (i % 6) * 60, -150 + Math.floor(i / 6) * 60, 1e9));
      V.tick(1);
      for (const s of srcs) for (let k = 0; k < 6; k++) st.poisonStack(s, 5, 4, 10);
      let peak = 0;
      for (const s of srcs) g.combat.damage(s, 100, { fromX: 0, fromY: 0 });
      peak = g.combat.spreadFx ? g.combat.spreadFx.count : 0;
      V.tick(1);
      return { stacks: near.reduce((a, e) => a + (e.poison || 0), 0), infected: near.filter((e) => e.poison > 0).length, fxPeak: peak };
    });
  }
  await page.evaluate(() => window.__vfx.Settings.setFx('high'));
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

for (const fx of ['high', 'low']) {
  const S = report.scenes[fx] || {};
  for (const k of ['dark1', 'dark5', 'darkspec']) A(S[k] && S[k].flew && S[k].opened, `${fx} ${k}：小球飞出、展开（${JSON.stringify(S[k])}）`);
  A(S.dark1 && S.dark1.partsHidden === true, `${fx} 暗：展开后旧贴图零件由 ElementArt 接管（除底层旋涡外都隐藏）`);
  A(S.darkice && S.darkice.flew && S.darkice.opened, `${fx} 暗冰：飞行、展开`);
  A(S.gale && S.gale.triggered && S.gale.galeT > 0, `${fx} 破阵风暴施放中（${JSON.stringify(S.gale)}）`);
  A(S.side && S.side.gusts >= 1 && S.side.fx, `${fx} 旧侧风：判定照旧、画面改短弧（${JSON.stringify(S.side)}）`);
  A(S.contagion && S.contagion.fx > 0, `${fx} 传染：画出毒滴（${JSON.stringify(S.contagion)}）`);
  A(S.spread && S.spread.fx > 0, `${fx} 风扩散：画出风卷（${JSON.stringify(S.spread)}）`);
}
const D = report.dense || {};
A(D.high && D.low && D.high.stacks === D.low.stacks && D.high.infected === D.low.infected && D.high.stacks > 0, `密集传染：高 / 低画质结算一样（${JSON.stringify(D)}）`);
A(D.low && D.low.fxPeak <= 10 && D.high && D.high.fxPeak <= 24, `密集传染：画面条数封顶（高 ${D.high && D.high.fxPeak} ≤ 24、低 ${D.low && D.low.fxPeak} ≤ 10）`);
A(report.switch && report.switch.length === 3 && report.switch.every((x) => x.hidden !== false || x.fused), `连续切换融合：零件显隐对、不报错（${JSON.stringify(report.switch)}）`);
await browser.close();
console.log(JSON.stringify({ errors: errs, report }, null, 1));
