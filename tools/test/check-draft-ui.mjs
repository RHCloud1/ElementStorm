// 负责人 12-20：第一个学的元素没满级，别的元素满级 / 融合之后，升级界面里再也不出它。
// 走真实升级界面：摆出负责人的局面（起始满级、第一个元素 Lv3、另外三个元素满级并融合一组），然后反复让 GameScene 自己打开 LevelUp，
// 读界面上真正显示的三张卡；第一个元素出现就记一次，选别的卡（被动 / 药水优先）保持局面不变。
// 用法（CI：check.yml only=check-draft-ui）：node check-draft-ui.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const R = {};
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  for (const [main, first, others, takeMilestones] of [['flame', 'voidorb', ['chain', 'orbit', 'tornado'], false], ['laser', 'nova', ['chain', 'orbit', 'flame'], false], ['flame', 'voidorb', ['chain', 'orbit', 'tornado'], true]]) {
    const tag = `${main}-${first}${takeMilestones ? '-m' : ''}`;
    await page.evaluate(() => { const sm = window.__ES.scene; for (const k of ['LevelUp', 'Hud', 'Game']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k); if (!sm.isActive('Menu')) sm.start('Menu'); });
    await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
    await page.waitForTimeout(100);
    await page.evaluate((main) => window.__ES.scene.getScene('Menu').startStage(1, true, main), main);
    await page.waitForFunction((main) => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.weapons.starter === main && g.weapons.owned.size === 1 && g.run && g.run.time < 1; }, main, { timeout: 20000, polling: 100 });
    const setup = await page.evaluate(({ first, others }) => {
      const gs = window.__ES.scene.getScene('Game'), u = gs.upgrades, w = gs.weapons;
      gs.spawner.update = () => {};
      gs.player.hp = 1e9; gs.player.stats.maxHp = 1e9;
      const pick = (id) => { const c = u.candidates().find((x) => x.kind === 'weapon' && x.id === id); return c ? u.apply(c) !== false : false; };
      pick(first); pick(first); pick(first);
      for (let i = 0; i < 5; i++) for (const o of others) pick(o);
      w.owned.get(w.starter).level = w.maxLevel(w.starter);
      const fc = u.candidates().find((c) => c.kind === 'fusion');
      if (fc) u.apply(fc);
      return { owned: [...w.owned].map(([k, i]) => `${k}${i.level}${i.fused ? '+' + i.fused : ''}`), first: w.levelOf(first) };
    }, { first, others });
    const rounds = [];
    let seen = 0;
    for (let i = 0; i < 40; i++) {
      await page.evaluate(() => { window.__ES.scene.getScene('Game').xp.pending = 1; });
      try {
        await page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s && s.sys.isActive() && s.choices && s.cardLayer && s.cardLayer.length; }, null, { timeout: 8000, polling: 50 });
      } catch (e) { rounds.push('no levelup'); break; }
      const r = await page.evaluate(({ first, takeMilestones }) => {
        const s = window.__ES.scene.getScene('LevelUp');
        const gs = window.__ES.scene.getScene('Game');
        const shown = s.choices.slice(); // 主页面上显示的三张卡
        const has = shown.some((c) => c.kind === 'weapon' && c.id === first);
        // 保持局面：被动 / 药水优先；需要时也点觉醒 / 融合
        let c = shown.find((x) => x.kind === 'passive' || x.kind === 'heal');
        if (takeMilestones) c = shown.find((x) => x.kind === 'awaken' && !x.routes) || shown.find((x) => x.kind === 'fusion' && !x.pairs) || c;
        if (!c) c = shown.find((x) => !(x.kind === 'weapon' && x.id === first)) || shown[0];
        if (c.routes) c = { ...c, route: c.routes[0].id };
        if (c.pairs) c = c.pairs[0];
        s.onPick(c);
        return { has, cards: shown.map((x) => `${x.kind}:${x.id}${x.level ? x.level : ''}`).join(' '), lv: gs.weapons.levelOf(first) };
      }, { first, takeMilestones });
      if (r.has) seen++;
      rounds.push(r.cards);
      await page.waitForFunction(() => !window.__ES.scene.getScene('LevelUp')?.sys.isActive(), null, { timeout: 8000, polling: 50 });
    }
    await page.screenshot({ path: `${out}/draft-ui-${tag}.png` });
    const logic = await page.evaluate((first) => {
      const u = window.__ES.scene.getScene('Game').upgrades;
      const inCands = u.candidates().some((c) => c.kind === 'weapon' && c.id === first);
      let n = 0;
      for (let i = 0; i < 300; i++) if (u.choices(3).some((c) => c.kind === 'weapon' && c.id === first)) n++;
      return { inCands, per300: n, banned: [...u.banned] };
    }, first);
    R[tag] = { setup, seen, rounds, logic };
  }
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
for (const [tag, r] of Object.entries(R)) A(r.seen > 0 && r.logic.inCands, `${tag}：40 次升级界面里第一个元素出现 ${r.seen} 次（候选里${r.logic.inCands ? '有' : '没有'}）`);
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
