// T-032 暂停页（Codex docs/art/hud-v5）：技能详情与设置分离。
//   两种视口 360×640 / 390×844 各两张实际排版：主线（起始电 + 刚融合的火焰旋风 + 水 Lv3 + 冰觉醒 + 空格）、
//   无尽（起始 + 八个副技能 + 一页放不下的被动）；另截战斗设置页。截图 pause-<主线|无尽|设置>-<视口>.png
//   检查：
//   - 起始、每个副技能、每个被动都能点开，标题 / 标签 / 正文不空；贡献只用真实记账：打过的技能有占比和击杀，
//     刚融合的写「尚未造成伤害」（不推算百分比），被动写不单独统计
//   - 累计 6/6 时空格显示锁、点开写原因；超长说明缩字号 / 截断，内容不压到底部固定按钮
//   - 放弃本局要二次确认，取消后还在暂停、本局没结束；暂停时清场 / 主动冷却不走
//   - 保存并退出 → 主菜单继续，技能和融合都在
//   - 手势保护（T-029）：按住按钮滑出再松开不触发；正常点击触发
// 用法（CI：tools/test/ci.sh）：node check-pause.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M07
 * @feature ES-PAUSE-02.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends scenes/PauseScene
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const report = {};

// 开一局并摆好构筑（stage | endless | locked），打一会儿让记账有数，然后打开暂停页
async function setup(page, kind) {
  await page.evaluate(async (kind) => {
    const sm = window.__ES.scene;
    for (const k of ['Pause', 'LevelUp', 'ActiveTip', 'GameOver', 'Hud']) { const s = sm.getScene(k); if (s && (s.sys.isActive() || s.sys.isPaused())) sm.stop(k); }
    const g = sm.getScene('Game');
    if (g && g.enemies) g.enemies.__old = true; // 场景重开复用实例，标记挂在每局新建的 enemies 上
    sm.getScene('Menu').scene.start('Game', { stage: 1, main: 'chain', endless: kind === 'endless' ? 'solo' : undefined, seed: 20261216 });
  }, kind);
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && g.run.time < 2 && g.enemies && !g.enemies.__old; }, null, { timeout: 20000 });
  return page.evaluate(async (kind) => {
    const { PAIRS } = await import('./src/config/fusions.js');
    const { specDef } = await import('./src/config/specs.js');
    const gs = window.__ES.scene.getScene('Game');
    gs.spawner.update = () => {};
    gs.bosses.update = () => {};
    gs.openLevelUp = () => {};
    gs.openRelic = () => {};
    gs.activeTip = null;
    gs.upgrades.onActive = null;
    gs.player.stats.maxHp = gs.player.hp = 1e7;
    const w = gs.weapons;
    const add = (id, lv) => { w.add(id); w.owned.get(id).level = lv; return w.owned.get(id); };
    const fuse = (a, b, key) => { add(a, 5); add(b, 5); w.fuse(a, b, PAIRS.find((p) => p.key === key)); };
    const passive = (id, lv) => gs.upgrades.passives.set(id, lv);
    if (kind === 'stage') {
      fuse('tornado', 'flame', 'fire+wind');       // 刚融合：火焰旋风（还没伤害）
      add('nova', 3);
      add('orbit', 5);
      gs.upgrades.applySpec({ id: 'orbit', spec: specDef('orbit.b') });
      passive('boots', 1);
    } else if (kind === 'locked') {
      fuse('tornado', 'flame', 'fire+wind');
      fuse('guard', 'trail', 'earth+poison');
      fuse('laser', 'voidorb', 'light+void');
      passive('power', 2);
    } else {
      for (const [id, lv] of [['flame', 5], ['tornado', 5], ['orbit', 5], ['nova', 3], ['voidorb', 4], ['laser', 5], ['guard', 3], ['trail', 2]]) add(id, lv);
      gs.upgrades.applySpec({ id: 'orbit', spec: specDef('orbit.b') });
      for (const [id, lv] of [['power', 2], ['vitality', 1], ['boots', 1], ['haste', 3], ['area', 1], ['luck', 2], ['magnet', 1]]) passive(id, lv);
    }
    gs.weapons.owned.forEach((x) => { x.update = () => {}; });
    gs.upgrades.recalcPlayer();
    // 记账：起始电打死 6 只，水打 1 只
    const p = gs.player;
    const chain = w.owned.get('chain');
    for (let i = 0; i < 6; i++) { const e = gs.enemies.spawn('slime', p.x + 200, p.y + i * 20, 1); chain.hit(e, 1e5, p.x, p.y, 0); }
    if (w.owned.get('nova')) { const e = gs.enemies.spawn('slime', p.x - 200, p.y, 1); e.speed = 0; e.hp = e.maxHp = 1e6; w.owned.get('nova').hit(e, 300, p.x, p.y, 0); }
    gs.run.clearCd = 7.5;
    if (gs.actives && gs.actives.cfg) gs.actives.cd = 12;
    gs.scene.pause();
    gs.scene.launch('Pause');
  }, kind);
}

const pauseUp = (page) => page.waitForFunction(() => { const p = window.__ES.scene.getScene('Pause'); return p?.sys.isActive() && p.detail; }, null, { timeout: 30000 });

// 点开每一格和每个被动，收集展开内容
const inspectAll = (page) => page.evaluate(() => {
  const ps = window.__ES.scene.getScene('Pause');
  const gs = window.__ES.scene.getScene('Game');
  const res = { mode: ps.mode, cells: ps.cells.map((c) => c.key), items: {}, bottoms: [] };
  const keys = [...ps.cells.map((c) => c.key), ...[...gs.upgrades.passives.keys()].map((id) => `passive:${id}`)];
  for (const k of keys) {
    ps.select(k);
    res.items[k] = { ...ps.detail, page: ps.passivePage, size: ps.bodyText.style.fontSize, truncated: !!ps.bodyText.truncated };
    res.bottoms.push(ps.contentBottom);
  }
  res.passivePages = ps.passivePages;
  ps.select('starter');
  return res;
});

for (const view of [{ width: 360, height: 640 }, { width: 390, height: 844 }]) {
  const tag = `${view.width}x${view.height}`;
  const page = await browser.newPage({ viewport: view });
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  const r = (report[tag] = {});
  try {
    await page.goto(url);
    await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
    // ---------- 主线 ----------
    await setup(page, 'stage');
    await pauseUp(page);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/pause-主线-${tag}.png` });
    r.stage = await inspectAll(page);
    // 战斗设置页
    await page.evaluate(() => window.__ES.scene.getScene('Pause').showTab('settings'));
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${out}/pause-设置-${tag}.png` });
    r.settings = await page.evaluate(() => { const ps = window.__ES.scene.getScene('Pause'); return { keys: Object.keys(ps.settingsRow), skillsHidden: ps.cells.every((c) => !c.box.visible), perf: ps.perfToggle ? ps.perfToggle.text : null }; });
    await page.evaluate(() => window.__ES.scene.getScene('Pause').showTab('skills'));

    if (view.width === 360) {
      // 暂停冻结冷却
      r.freeze = await page.evaluate(async () => {
        const gs = window.__ES.scene.getScene('Game');
        const a0 = gs.actives && gs.actives.cfg ? gs.actives.cd : null, c0 = gs.run.clearCd, t0 = gs.run.time;
        await new Promise((res) => setTimeout(res, 1500));
        return { active: a0 !== null && gs.actives.cd === a0, clear: gs.run.clearCd === c0, time: gs.run.time === t0 };
      });
      // 放弃 → 取消
      r.abandon = await page.evaluate(() => {
        const ps = window.__ES.scene.getScene('Pause');
        const gs = window.__ES.scene.getScene('Game');
        ps.abandonBtn.tapNow();
        const asked = !!ps.confirmLayer;
        ps.cancelAbandonBtn.tapNow();
        return { asked, closed: !ps.confirmLayer, paused: gs.sys.isPaused(), pauseActive: ps.sys.isActive(), over: gs.run.over };
      });
      // 手势保护：按住「放弃本局」滑出再松开 → 不弹确认；按住「继续游戏」滑出 → 还在暂停；正常点继续 → 恢复
      const css = async (lx, ly) => page.evaluate(([lx, ly]) => { const r = window.__ES.canvas.getBoundingClientRect(); return [r.left + (lx / 720) * r.width, r.top + (ly / 1280) * r.height]; }, [lx, ly]);
      const ab = await page.evaluate(() => { const b = window.__ES.scene.getScene('Pause').abandonBtn; return [b.x, b.y]; });
      let [x, y] = await css(ab[0], ab[1]);
      await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - 200, { steps: 5 }); await page.mouse.up();
      await page.waitForTimeout(150);
      r.gesture = { abandonSlide: await page.evaluate(() => !!window.__ES.scene.getScene('Pause').confirmLayer) };
      [x, y] = await css(360, 1092);
      await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - 260, { steps: 5 }); await page.mouse.up();
      await page.waitForTimeout(150);
      r.gesture.continueSlide = await page.evaluate(() => window.__ES.scene.isActive('Pause'));
      await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.up();
      await page.waitForFunction(() => !window.__ES.scene.isActive('Pause'), null, { timeout: 3000 }).catch(() => {});
      r.gesture.continueTap = await page.evaluate(() => !window.__ES.scene.isActive('Pause') && !window.__ES.scene.getScene('Game').sys.isPaused());

      // 保存并退出 → 继续
      await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.scene.pause(); gs.scene.launch('Pause'); });
      await pauseUp(page);
      const before = await page.evaluate(() => [...window.__ES.scene.getScene('Game').weapons.owned.keys()].sort().join(','));
      await page.evaluate(() => window.__ES.scene.getScene('Pause').saveBtn.tapNow());
      await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000 });
      await page.evaluate(() => { window.__ES.scene.getScene('Game').enemies.__old = true; window.__ES.scene.getScene('Menu').continueRun(); });
      await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.enemies && !g.enemies.__old && g.weapons.owned.has('tornado'); }, null, { timeout: 20000 });
      r.resume = { before, after: await page.evaluate(() => [...window.__ES.scene.getScene('Game').weapons.owned.keys()].sort().join(',')), fused: await page.evaluate(() => { const t = window.__ES.scene.getScene('Game').weapons.owned.get('tornado'); return !!(t && t.fusion && t.fusion.key === 'fire+wind'); }) };

      // 累计 6/6：空格是锁
      await setup(page, 'locked');
      await pauseUp(page);
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${out}/pause-锁格-${tag}.png` });
      r.locked = await page.evaluate(() => {
        const ps = window.__ES.scene.getScene('Pause');
        const slot = ps.cells.find((c) => c.key.startsWith('slot:'));
        if (slot) ps.select(slot.key);
        const u = window.__ES.scene.getScene('Game').upgrades, L = u.learned();
        return { learned: [L.live.length, L.used.length, u.usedSlots()], slot: slot && slot.key, title: ps.detail.title, desc: ps.detail.desc, why: ps.capInfo.why };
      });
      // 超长说明：临时把火焰旋风的说明换成很长的一段
      r.long = await page.evaluate(() => {
        const ps = window.__ES.scene.getScene('Pause');
        const f = window.__ES.scene.getScene('Game').weapons.owned.get('tornado').fusion;
        const old = f.desc;
        f.desc = '超长说明测试，'.repeat(60);
        ps.select('tornado');
        const res = { size: ps.bodyText.style.fontSize, truncated: !!ps.bodyText.truncated, bottom: ps.contentBottom, detailBottom: ps.detailBottom };
        f.desc = old;
        ps.select('starter');
        return res;
      });
    }

    // ---------- 无尽 ----------
    await setup(page, 'endless');
    await pauseUp(page);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/pause-无尽-${tag}.png` });
    r.endless = await inspectAll(page);
    // 被动翻页
    r.endless.page2 = await page.evaluate(() => { const ps = window.__ES.scene.getScene('Pause'); if (ps.passivePages < 2) return null; ps.passivePage = 1; ps.select('starter'); return ps.passivePage; });
  } catch (e) {
    errs.push(`TEST ${tag}: ` + String(e.stack || e));
  }
  await page.close();
}

for (const tag of ['360x640', '390x844']) {
  const r = report[tag] || {};
  const S = r.stage || {};
  const I = S.items || {};
  A(S.mode === 'stage' && S.cells && S.cells.length === 5 && S.cells[0] === 'starter', `${tag} 主线：起始 + 四格（${S.cells}）`);
  A(I.starter && I.starter.share > 0 && I.starter.kills === 6 && I.starter.tag.startsWith('主角') && /主动「天雷」/.test(I.starter.desc), `${tag} 起始：真实占比和击杀 6（${JSON.stringify(I.starter && { share: I.starter.share, kills: I.starter.kills })}）`);
  A(I.tornado && I.tornado.title === '火焰旋风' && I.tornado.none === '尚未造成伤害' && I.tornado.tag.includes('火') && I.tornado.tag.includes('风'), `${tag} 刚融合：尚未造成伤害`);
  A(I.nova && I.nova.share > 0 && I.nova.tag.includes('Lv.3'), `${tag} 水 Lv3：有占比`);
  A(I.orbit && I.orbit.title.endsWith(' · 裂晶') && I.orbit.tag === '觉醒 · 裂晶' && I.orbit.desc, `${tag} 觉醒：标题、标签、说明`);
  A(I['passive:boots'] && I['passive:boots'].tag === '被动 · Lv.1' && I['passive:boots'].none, `${tag} 被动可查看、不推算伤害`);
  A(Object.values(I).every((x) => x.title && x.desc), `${tag} 主线每一项都有标题和说明`);
  A(S.bottoms && S.bottoms.every((b) => b <= 1030), `${tag} 主线内容不压底部按钮（最低 ${S.bottoms && Math.max(...S.bottoms)}）`);
  const E = r.endless || {};
  const EI = E.items || {};
  A(E.mode === 'endless' && E.cells && E.cells.length === 9, `${tag} 无尽：起始 + 八格（${E.cells && E.cells.length}）`);
  A(['flame', 'tornado', 'orbit', 'nova', 'voidorb', 'laser', 'guard', 'trail'].every((k) => EI[k] && EI[k].title && EI[k].desc), `${tag} 无尽：八个副技能都能看`);
  A(Object.keys(EI).filter((k) => k.startsWith('passive:')).length === 7 && E.passivePages >= 2 && E.page2 === 1, `${tag} 无尽：七个被动可看，放不下时翻页（${E.passivePages} 页）`);
  A(E.bottoms && E.bottoms.every((b) => b <= 1030), `${tag} 无尽内容不压底部按钮（最低 ${E.bottoms && Math.max(...E.bottoms)}）`);
  const ST = r.settings || {};
  A(ST.keys && ['sfx', 'fx', 'shake', 'numbers'].every((k) => ST.keys.includes(k)) && ST.skillsHidden && ST.perf && ST.perf.includes('性能面板'), `${tag} 设置页：音效 / 特效 / 震动 / 伤害数字 / 性能面板，技能页隐藏`);
}
const R = report['360x640'] || {};
A(R.freeze && R.freeze.active && R.freeze.clear && R.freeze.time, `暂停时主动 / 清场冷却和时间都不走（${JSON.stringify(R.freeze)}）`);
A(R.abandon && R.abandon.asked && R.abandon.closed && R.abandon.paused && R.abandon.pauseActive && !R.abandon.over, '放弃本局要二次确认，取消后仍暂停、本局没结束');
A(R.gesture && R.gesture.abandonSlide === false && R.gesture.continueSlide === true && R.gesture.continueTap === true, `手势保护：滑出不触发，正常点击触发（${JSON.stringify(R.gesture)}）`);
A(R.resume && R.resume.before === R.resume.after && R.resume.fused, `保存并退出后继续：技能和融合都在（${R.resume && R.resume.after}）`);
A(R.locked && R.locked.learned[0] + R.locked.learned[1] === R.locked.learned[2] && /(手上|融合用掉)：/.test(R.locked.desc), `锁定的格子列出学过哪些（${JSON.stringify(R.locked)}）`);
A(R.locked && R.locked.slot && R.locked.title === '锁定的格子' && R.locked.why.includes('累计元素已满'), `累计 6/6：空格是锁并写原因（${JSON.stringify(R.locked)}）`);
A(R.long && (R.long.truncated || R.long.size !== '24px') && R.long.bottom <= 1030, `超长说明缩字号 / 截断，不压按钮（${JSON.stringify(R.long)}）`);
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
