// 主界面 + 商城（ES-HUB-01，负责人 12-24：进游戏要有主界面，商城 / 角色 / 关卡 / 技能 / 无尽都能从这里进）。全程真实点按：
//   新档      五个底栏入口都在；每日 / 灾变 / 无尽没开放，点了只提示条件；出战 → 第 1 关
//   老档      左右翻关卡（能看到下一个没解锁的，按钮灰掉）、出战开选中的那关并扣能量；底栏逐个进、返回回到主界面
//   续局      「继续上一局」接着打；「新的一局」先确认，取消不丢进度
//   商城      招募（扣晶核、换上新角色）、已有的角色点一下换上、凝炼（扣金币）、去研修再返回还是商城
//   袍子      四个招募角色各有自己的颜色（和原图不同、互相不同），进游戏的主角也是那个颜色
//   返回键    弹窗 → 关弹窗；关卡列表 / 商城 / 研修 / 专精 → 回进来的那一页；主界面 → 交给外壳
//   旧毛病    能量不够弹窗出现过一次后，再回主界面不会自己又弹出来
//   刘海屏    模拟刘海和手势条，顶栏 / 底栏都让开
// 用法（CI：tools/test/ci.sh）：node check-hub.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）；截图 hub-*.png
/**
 * @module M12
 * @feature ES-HUB-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends scenes/MenuScene, scenes/HomeView, scenes/StageView, scenes/hub-panels, scenes/ShopScene, systems/hero-art, main.js __esBack
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const R = {};
const cdp = await ctx.newCDPSession(page);
const tapAt = async (x, y) => {
  const p = await page.evaluate(([x, y]) => { const r = window.__ES.canvas.getBoundingClientRect(); return { x: r.left + (x * r.width) / 720, y: r.top + (y * r.height) / 1280 }; }, [x, y]);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ ...p, id: 1 }] });
  await page.waitForTimeout(90);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(60);
};
// 点某个场景里的对象（expr 以 s = 场景 求值），按它在屏幕上的实际位置点
const tapOn = async (scene, expr) => {
  const p = await page.evaluate(([k, e]) => { const s = window.__ES.scene.getScene(k); const o = new Function('s', `return ${e}`)(s); const t = o.getWorldTransformMatrix(); return { x: t.tx, y: t.ty }; }, [scene, expr]);
  await tapAt(p.x, p.y);
};
const up = (k) => page.waitForFunction((k) => window.__ES.scene.isActive(k), k, { timeout: 15000, polling: 50 });
const settle = () => page.waitForTimeout(420); // 进场动画
const home = async () => { await page.waitForFunction(() => { const m = window.__ES.scene.getScene('Menu'); return m.sys.isActive() && m.view === 'home' && m.homeGroups; }, null, { timeout: 15000, polling: 50 }); await settle(); };
// 弹窗完全出来了（CI 上画面慢，不能按固定时间等）
const popped = () => page.waitForFunction(() => { const l = window.__ES.scene.getScene('Menu').settingsLayer; return l && l.alpha === 1 && l.y === 0; }, null, { timeout: 8000, polling: 30 });
const shot = (n) => page.screenshot({ path: `${out}/hub-${n}.png` });
const menu = () => page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); return { active: m.sys.isActive(), view: m.view, sel: m.sel, panel: !!m.settingsLayer, confirm: !!m.confirmLayer, energy: !!m.energyDialog, toast: m.toastT ? m.toastT.text : '', game: window.__ES.scene.isActive('Game') }; });
const back = () => page.evaluate(() => window.__esBack());
const leaveGame = async () => { await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); for (const k of ['Hud', 'LevelUp', 'Pause', 'ActiveTip']) if (window.__ES.scene.isActive(k)) window.__ES.scene.stop(k); g.scene.start('Menu'); }); await home(); };
// 当前页面所有看得见的文字：有没有出屏、互相压住
const texts = (scene) => page.evaluate((k) => {
  const s = window.__ES.scene.getScene(k), list = [];
  const walk = (o, a) => {
    if (!o.visible) return;
    const alpha = a * o.alpha;
    if (alpha < 0.05) return;
    if (o.type === 'Container') { o.list.forEach((c) => walk(c, alpha)); return; }
    if (o.type !== 'Text' || !o.text.trim()) return;
    const b = o.getBounds(), p = o.padding || {}, k = b.width / Math.max(1, o.width);
    list.push({ t: o.text.replace(/\n/g, '/'), x0: b.x + (p.left || 0) * k, x1: b.right - (p.right || 0) * k, y0: b.y + (p.top || 0) * k, y1: b.bottom - (p.bottom || 0) * k });
  };
  s.children.list.forEach((o) => walk(o, 1));
  const out = list.filter((b) => b.x0 < -1 || b.x1 > 721 || b.y0 < -1 || b.y1 > 1281).map((b) => b.t);
  const hit = [];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    if (w > 4 && h > 6) hit.push(`${a.t} × ${b.t}`);
  }
  return { n: list.length, out, hit };
}, scene);
const checkTexts = async (name, scene) => { const r = await texts(scene); R.texts = { ...R.texts, [name]: r.n }; A(!r.out.length, `${name}：文字出屏 ${r.out.join(' | ')}`); A(!r.hit.length, `${name}：文字压在一起 ${r.hit.join(' | ')}`); };

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.homeGroups, null, { timeout: 30000, polling: 100 });
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); const { Energy } = await import('./src/systems/energy.js'); window.__S = Save; window.__EN = Energy; });
  await page.waitForTimeout(300);
  await tapAt(360, 1070); // 标题「开始游戏」
  await page.waitForFunction(() => !window.__ES.scene.getScene('Menu').children.list.some((o) => o.depth >= 8999), null, { timeout: 15000, polling: 50 });

  // ---- 新档 ----
  await shot('new');
  await checkTexts('新档主界面', 'Menu');
  R.fresh = await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); return { nav: Object.keys(m.navBtns), sides: Object.keys(m.sideBtns), solo: m.soloEntry, daily: !!m.dailyBtn, cal: !!m.calBtn, fight: m.fightBtn.sub.text, energy: m.energyText.text }; });
  A(R.fresh.nav.join() === 'shop,chars,stages,skills,endless', `底栏五个入口 ${R.fresh.nav}`);
  A(!R.fresh.solo.open && !R.fresh.daily && !R.fresh.cal && R.fresh.fight.includes('第 1 关'), `新档锁着的入口 ${JSON.stringify(R.fresh)}`);
  await tapOn('Menu', 's.sideBtns.daily');
  R.lockTip = (await menu()).toast;
  A(R.lockTip.includes('通关第 1 关'), `点没开放的每日挑战有提示 ${R.lockTip}`);
  await tapOn('Menu', 's.navBtns.endless');
  await page.waitForTimeout(150);
  R.lockSolo = await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); return { info: m.soloInfo && m.soloInfo.open, live: !!(m.soloGo.input && m.soloGo.input.enabled) }; });
  A(R.lockSolo.info === false && !R.lockSolo.live, `没开放的无尽能看说明、不能开始 ${JSON.stringify(R.lockSolo)}`);
  await shot('endless-locked');
  A(await back() === true && !(await menu()).panel, '返回键先关弹窗');
  A(await back() === false, '主界面上按返回交给外壳');

  // ---- 老档：打过五关、有钱 ----
  await page.evaluate(() => {
    const S = window.__S;
    S.data.unlocked = 6; S.data.lastStage = 5; S.data.soloBest = 754; S.data.gold = 2680; S.data.cores = 34;
    for (const [n, stars] of [[1, 3], [2, 3], [3, 2], [4, 1], [5, 2]]) S.data.best[n] = { cleared: true, time: 400, kills: 900, stars };
    S.setRun(null, true); S.flush();
    for (const n of [1, 2, 3, 4]) window.__EN.useFree(n); // 今天的免费用掉四张图，第 5 关还在
    window.__ES.scene.getScene('Menu').scene.restart();
  });
  await page.waitForTimeout(100);
  await home();
  await shot('home');
  await checkTexts('主界面', 'Menu');
  R.rich = await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); return { sel: m.sel, solo: m.soloEntry, daily: m.dailyBtn && m.dailyBtn.text, cal: m.calBtn && m.calBtn.text, shop: m.navBtns.shop.state, fight: m.fightBtn.sub.text }; });
  A(R.rich.sel === 6 && R.rich.solo.open && R.rich.daily === '每日挑战' && R.rich.cal === '灾变' && R.rich.shop === '可招募新角色', `老档主界面 ${JSON.stringify(R.rich)}`);

  // 翻关卡：右 → 第 7 关没解锁，按钮不能点；左两下 → 第 5 关
  await tapOn('Menu', 's.stageArrows[1]');
  R.locked = await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); return { sel: m.sel, label: m.fightBtn.label.text, live: !!(m.fightBtn.input && m.fightBtn.input.enabled), more: !!m.stageArrows[1].input }; });
  await page.waitForTimeout(150);
  await shot('home-locked');
  A(R.locked.sel === 7 && R.locked.label === '未解锁' && !R.locked.live && !R.locked.more, `能看下一个没解锁的关卡 ${JSON.stringify(R.locked)}`);
  await tapOn('Menu', 's.stageArrows[0]');
  await tapOn('Menu', 's.stageArrows[0]');
  A((await menu()).sel === 5, '往左翻两关');

  // 底栏逐个进，返回键回主界面
  for (const [id, scene, name] of [['shop', 'Shop', 'shop'], ['chars', 'CharacterSelect', 'chars'], ['skills', 'WeaponSelect', 'skills']]) {
    await tapOn('Menu', `s.navBtns.${id}`);
    await up(scene);
    await settle();
    if (scene === 'WeaponSelect') await page.waitForTimeout(300); // 九行依次淡入
    await shot(name);
    await checkTexts({ Shop: '商城', CharacterSelect: '角色页', WeaponSelect: '技能页' }[scene], scene);
    A(await back() === true, `${name}：返回键处理了`);
    await home();
  }
  await tapOn('Menu', 's.navBtns.stages');
  await page.waitForFunction(() => { const m = window.__ES.scene.getScene('Menu'); return m.view === 'stages' && m.cards.length > 6; }, null, { timeout: 30000, polling: 50 });
  await page.waitForTimeout(650);
  await shot('stages');
  await checkTexts('关卡列表', 'Menu');
  R.stages = await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); return { open: m.cards.filter((c) => c.type === 'Container' && c.input).length, costs: m.cards.slice(0, 7).map((c) => c.energyCost ?? null) }; });
  A(R.stages.open === 6 && R.stages.costs.join() === '10,10,10,10,0,0,', `关卡列表七张、六张能点 ${JSON.stringify(R.stages)}`);
  A(await back() === true, '关卡列表按返回');
  await home();

  // 弹窗：无尽、每日、灾变、设置（音效开关真的切）
  await tapOn('Menu', 's.navBtns.endless');
  await popped();
  await shot('endless');
  await checkPanel('无尽面板');
  await back();
  await tapOn('Menu', 's.sideBtns.daily');
  await popped();
  await shot('daily');
  await back();
  await tapOn('Menu', 's.sideBtns.farm');
  await popped();
  await shot('farm');
  await checkPanel('今日材料');
  await back();
  await tapOn('Menu', 's.sideBtns.calamity');
  await popped();
  await shot('calamity');
  await back();
  await tapOn('Menu', 's.gearBtn');
  await popped();
  await tapOn('Menu', 's.settingsRow.sfx');
  R.sfx = await page.evaluate(() => window.__S.data.sfx);
  await shot('settings');
  await tapOn('Menu', 's.settingsRow.sfx');
  A(R.sfx === false && await page.evaluate(() => window.__S.data.sfx) === true, `设置里的音效开关 ${R.sfx}`);
  await back();

  // 技能页 → 专精预选 → 返回还是技能页
  await tapOn('Menu', 's.navBtns.skills');
  await up('WeaponSelect');
  await page.evaluate(() => { const s = window.__ES.scene.getScene('WeaponSelect'); s.specLink.emit('pointerup'); });
  await up('SpecPref');
  await back();
  await up('WeaponSelect');
  await back();
  await home();

  // ---- 商城 ----
  await tapOn('Menu', 's.navBtns.shop');
  await up('Shop');
  await settle();
  const purse = () => page.evaluate(() => [window.__S.gold, window.__S.cores]);
  await tapOn('Shop', 's.cards[0].box');
  await page.waitForTimeout(150);
  await shot('shop-buy');
  R.buyPanel = await page.evaluate(() => window.__ES.scene.getScene('Shop').panel?.lines[0]);
  const btn = (i) => page.evaluate((i) => { const b = window.__ES.scene.getScene('Shop').panel.bounds.buttons[i]; return { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 }; }, i);
  let b = await btn(0);
  await tapAt(b.x, b.y);
  await page.waitForFunction(() => window.__ES.scene.getScene('Shop').cards?.[0].own, null, { timeout: 8000, polling: 50 });
  R.bought = { purse: await purse(), char: await page.evaluate(() => window.__S.data.lastChar) };
  A(R.buyPanel === '招募 雷行者' && R.bought.purse.join() === '2680,4' && R.bought.char === 'thunderwalker', `商城招募：扣 30 晶核、换上新角色 ${JSON.stringify(R.bought)}`);
  // 已经有的角色在商城里点一下就换上
  await page.evaluate(() => { window.__S.data.lastChar = 'wanderer'; window.__ES.scene.getScene('Shop').scene.restart(); });
  await page.waitForTimeout(100);
  await up('Shop');
  await settle();
  await tapOn('Shop', 's.cards[0].box');
  await page.waitForTimeout(200);
  R.equip = await page.evaluate(() => ({ char: window.__S.data.lastChar, panel: !!window.__ES.scene.getScene('Shop').panel, purse: window.__S.cores }));
  A(R.equip.char === 'thunderwalker' && !R.equip.panel && R.equip.purse === 4, `商城里换上已有的角色 ${JSON.stringify(R.equip)}`);
  await settle();
  // 袍子颜色：每张换色图和原图、和别的角色都明显不同（比左上帽子那块布料的平均色）
  R.robes = await page.evaluate(async () => {
    const { heroTex } = await import('./src/systems/hero-art.js');
    const s = window.__ES.scene.getScene('Shop'), out = {};
    for (const id of ['wanderer', 'thunderwalker', 'frostknight', 'abyssal', 'magnetar']) {
      const src = s.textures.get(heroTex(s, id)).getSourceImage(), c = document.createElement('canvas');
      c.width = src.width; c.height = src.height;
      const q = c.getContext('2d');
      q.drawImage(src, 0, 0);
      const d = q.getImageData(40, 24, 20, 14).data, sum = [0, 0, 0];
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { n++; for (let k = 0; k < 3; k++) sum[k] += d[i + k]; }
      out[id] = sum.map((v) => Math.round(v / n));
    }
    return out;
  });
  const cols = Object.values(R.robes);
  A(cols.every((a, i) => cols.every((b, j) => i === j || Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) > 60)), `五个角色的袍子颜色分得清 ${JSON.stringify(R.robes)}`);
  await tapOn('Shop', 's.convertBtns[1]');
  await page.waitForTimeout(100);
  b = await btn(0);
  await tapAt(b.x, b.y);
  await page.waitForTimeout(150);
  R.convert = await purse();
  A(R.convert.join() === '2430,9', `商城凝炼 5 枚：-250 金币 +5 晶核 ${R.convert}`);
  await shot('shop-after');
  await tapOn('Shop', 's.studyBtn');
  await up('Study');
  await settle();
  await shot('study');
  await back();
  await up('Shop');
  await back();
  await home();
  await shot('home-thunder');

  // ---- 出战 → 开的是选中的那关，扣能量 ----
  await tapOn('Menu', 's.stageArrows[0]');
  const picked = (await menu()).sel;
  const e0 = await page.evaluate(() => window.__EN.value);
  await tapOn('Menu', 's.fightBtn');
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g.sys.isActive() && g.run && g.run.energyDone; }, null, { timeout: 15000, polling: 50 });
  R.fight = await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); return { stage: g.stage.n, energy: window.__EN.value, hero: g.player.sprite.texture.key, h: Math.round(g.player.sprite.displayHeight) }; });
  A(R.fight.stage === picked && picked === 5 && R.fight.energy === e0, `出战开第 ${picked} 关（今天免费，不扣能量）${JSON.stringify(R.fight)}，原 ${e0}`);

  A(R.fight.hero === 'w-player-thunderwalker' && Math.abs(R.fight.h - 86) <= 6, `战场上的主角是换了袍子的雷行者 ${JSON.stringify(R.fight)}`);
  await page.waitForTimeout(600);
  await shot('battle');

  // ---- 续局 ----
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.run.time = 93; g.saveAndQuit(); });
  await home();
  await shot('continue');
  await checkTexts('续局主界面', 'Menu');
  R.cont = await page.evaluate(() => { const m = window.__ES.scene.getScene('Menu'); return { cont: m.contBtn && m.contBtn.sub.text, fresh: m.fightBtn.label.text }; });
  A(R.cont.cont && R.cont.cont.includes('第 5 关') && R.cont.fresh === '新的一局', `有进行中的一局 ${JSON.stringify(R.cont)}`);
  await tapOn('Menu', 's.fightBtn');
  await page.waitForTimeout(120);
  A((await menu()).confirm, '新的一局先确认');
  await shot('confirm');
  await tapOn('Menu', 's.confirmLayer.no');
  A(!(await menu()).confirm && await page.evaluate(() => !!window.__S.run), '取消不丢进度');
  await tapOn('Menu', 's.contBtn');
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g.sys.isActive() && g.run && g.run.time >= 93; }, null, { timeout: 15000, polling: 50 });
  R.resumed = await page.evaluate(() => window.__ES.scene.getScene('Game').stage.n);
  A(R.resumed === 5, '继续上一局');
  await leaveGame();

  // ---- 能量不够弹窗只弹一次；关掉以后再回主界面不会自己冒出来 ----
  await page.evaluate(() => { window.__S.setRun(null, true); window.__EN.useFree(5); const e = window.__EN.data(); e.value = 3; e.at = Date.now(); e.last = e.at; e.gap = null; window.__ES.scene.getScene('Menu').scene.start('Menu', { energyShort: 5 }); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu').energyDialog, null, { timeout: 8000, polling: 50 });
  await settle();
  await shot('energy');
  A(await back() === true && !(await menu()).energy, '能量弹窗按返回关掉');
  await page.evaluate(() => window.__ES.scene.getScene('Menu').go('Talent'));
  await up('Talent');
  await back();
  await home();
  R.stale = await menu();
  A(!R.stale.energy && R.stale.view === 'home', `回主界面不重复弹能量不足 ${JSON.stringify(R.stale)}`);

  // ---- 刘海 60 + 手势条 44（逻辑像素）：顶栏整个在刘海下面，底栏文字整个在手势条上面 ----
  await page.evaluate(() => { window.__ES_SAFE = { top: 60, bottom: 44 }; window.__ES.scene.getScene('Menu').scene.restart(); });
  await page.waitForTimeout(100);
  await home();
  await shot('home-notch');
  await checkTexts('刘海屏主界面', 'Menu');
  R.notch = await page.evaluate(() => {
    const m = window.__ES.scene.getScene('Menu'), y = (o) => o.getWorldTransformMatrix().ty;
    return { gear: Math.round(y(m.gearBtn) - 29), nav: Math.round(Math.max(...Object.values(m.navBtns).map((c) => Math.max(...c.list.filter((o) => o.type === 'Text').map((t) => t.getBounds().bottom))))) };
  });
  A(R.notch.gear >= 60 && R.notch.nav <= 1280 - 44, `刘海 / 手势条不挡按钮 ${JSON.stringify(R.notch)}`);
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); await shot('error').catch(() => {}); }

async function checkPanel(name) {
  // 弹窗里的文字只和弹窗自己的比：遮罩下面的不算
  const r = await page.evaluate(() => {
    const m = window.__ES.scene.getScene('Menu'), list = [];
    const walk = (o) => { if (o.type === 'Container') o.list.forEach(walk); else if (o.type === 'Text' && o.text.trim()) { const b = o.getBounds(), p = o.padding || {}; list.push({ t: o.text.replace(/\n/g, '/'), x0: b.x + (p.left || 0), x1: b.right - (p.right || 0), y0: b.y + (p.top || 0), y1: b.bottom - (p.bottom || 0) }); } };
    walk(m.settingsLayer);
    const hit = [];
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 4 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 6) hit.push(`${a.t} × ${b.t}`);
    }
    return { hit, out: list.filter((b) => b.x0 < 24 || b.x1 > 696).map((b) => b.t) };
  });
  A(!r.hit.length && !r.out.length, `${name}：文字压在一起 / 出框 ${JSON.stringify(r)}`);
}

await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
