// 毒的画面对照（负责人 12-24：「这个毒我记得之前满级之后会有一些黑色的泡 是不是之前的美术没合并进来」「火毒配合之后伤害特别高」）：
// 同一条路线、同一时刻，拍 1 级 / 满级 / 专精 / 觉醒一档 / 觉醒两档 / 觉醒 + 范围满，再拍 火 + 毒（毒爆、催化）和 腐炎喷射（毒爆、催化）。
// 只看不断言。用法（check.yml，only=vis-poison）：node vis-poison.mjs [url] [outDir] → vis-poison.png（近景）
/**
 * @module M10
 * @feature ES-CATA-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读：不写存档、不改数值（规则拍完换回来）
 * @depends M03/trail, M06/fx-ports.poisonSpec, config/elements FIRE_POISON
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const CASES = [
  { name: '1 级', lv: 1 }, { name: '满级', lv: 5 }, { name: '专精·深蚀', lv: 5, spec: 1 }, { name: '觉醒一档', lv: 5, awaken: 1 }, { name: '觉醒两档', lv: 5, awaken: 2 }, { name: '觉醒两档 + 范围满', lv: 5, awaken: 2, area: 5 },
  { name: '火 + 毒：毒爆', lv: 5, fire: 1 }, { name: '火 + 毒：催化', lv: 5, fire: 1, rule: 'cata' }, { name: '腐炎喷射：毒爆', lv: 5, fire: 1, fuse: 1 }, { name: '腐炎喷射：催化', lv: 5, fire: 1, fuse: 1, rule: 'cata' },
];
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 720, height: 1280 } });
const errs = [], pics = {}, rows = {};
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000 });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 1, main: 'trail', trial: true }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.elementArt; }, null, { timeout: 30000 });
  for (const c of CASES) {
    const r = await page.evaluate(async (c) => {
      const game = window.__ES, F = (window.__f = window.__f || { t: 1e6 }), DT = 1000 / 60;
      const { routesOf } = await import('./src/config/mains.js'), { SPECS } = await import('./src/config/specs.js');
      const { FIRE_POISON } = await import('./src/config/elements.js'), { pairByKey } = await import('./src/config/fusions.js');
      game.loop.sleep();
      const gs = () => game.scene.getScene('Game');
      const tick = (sec) => { for (let i = Math.round(sec * 60); i > 0; i--) { F.t += DT; game.scene.update(F.t, DT); } };
      gs().scene.restart({ stage: 1, main: 'trail', trial: true, seed: 20261224 });
      tick(0.1);
      game.scene.stop('Hud');
      const g = gs(), p = g.player, w = g.weapons;
      g.spawner.update = () => {}; g.bosses.update = () => {};
      g.openLevelUp = () => {}; g.openRelic = () => {}; g.openActiveTip = () => {}; g.xp.add = () => {};
      g.enemies.releaseAll();
      p.takeDamage = () => false;
      FIRE_POISON.rule = c.rule || 'burst';
      const t = w.owned.get('trail');
      t.level = c.lv;
      if (c.spec) t.specWith(SPECS.trail);
      for (let i = 0; i < (c.awaken || 0); i++) t.awakenWith(routesOf('trail')[0].tiers[i]);
      if (c.fire) { w.add('flame'); w.owned.get('flame').level = 5; }
      if (c.fuse) w.fuse('flame', 'trail', pairByKey('fire+poison'));
      if (c.area) g.upgrades.passives.set('area', c.area);
      g.upgrades.recalcPlayer();
      let turn = 0;
      g.inputCtl.getDirection = () => ({ x: Math.cos((turn += 1.5 / 60)), y: Math.sin(turn) });
      const foes = [];
      for (let i = 0; i < 22; i++) { const a = (i / 22) * 6.283 * 2.4, d = 130 + i * 8, e = g.enemies.spawn('slime', p.x + Math.cos(a) * d, p.y + 150 + Math.sin(a) * d, 1); if (e) { e.maxHp = e.hp = 12000; foes.push(e); } }
      let booms = 0;
      const re = g.combat.reactions, real = re.toxic.bind(re);
      re.toxic = (e, a) => { booms++; return real(e, a); };
      let lost = 0;
      const R = game.renderer, draw = () => { R.preRender(); game.scene.render(R); R.postRender(); };
      for (let i = 0; i < 80; i++) { draw(); tick(0.1); for (const e of foes) if (!e.dead) { lost += e.maxHp - e.hp; e.hp = e.maxHp; } } // 镜头范围（worldView）要画过才对，不然「不在画面里」的特效不画
      const n8 = booms;
      draw();
      const cv = game.canvas, s = document.createElement('canvas'); s.width = 520; s.height = 620;
      const k = cv.width / 720;
      s.getContext('2d').drawImage(cv, 100 * k, 330 * k, 520 * k, 620 * k, 0, 0, 520, 620);
      FIRE_POISON.rule = 'burst';
      return { pic: s.toDataURL('image/jpeg', 0.9), row: { patches: t.pool.size, dps: Math.round(lost / 8), booms: +(n8 / 8).toFixed(1), q: g.elementArt.q } };
    }, c);
    pics[c.name] = r.pic; rows[c.name] = r.row;
  }
  const sheet = await browser.newPage({ viewport: { width: 5 * 530 + 10, height: 2 * 665 + 10 } });
  await sheet.setContent(`<body style="margin:0;background:#111;color:#fff;font:24px sans-serif;display:grid;grid-template-columns:repeat(5,520px);gap:10px;padding:10px">${CASES.map((c) => `<div><div style="height:34px">${c.name}</div><img src="${pics[c.name]}" width="520"></div>`).join('')}</body>`);
  await sheet.waitForTimeout(400);
  await sheet.screenshot({ path: `${out}/vis-poison.png` });
} catch (e) { errs.push('TEST: ' + String(e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, rows }, null, 1));
