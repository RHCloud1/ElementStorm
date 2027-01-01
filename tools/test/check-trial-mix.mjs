// 三个试验一起开（T-168）：元素圣器 + 元素领域 + 九种新怪。单项各有自己的检查，这里只看放在一起以后互不干扰。
//   grid   九种起手 × 九件圣器：领域（主 = 起手，共鸣 = 圣器那一系）开着，三种新怪在场，按钮照样放得出来、打得到；不多学技能；没有怪跑出坏坐标
//   focus  大纲点名的四组：光配风、电配冰、暗配暗、日蚀融合；各带一次倒下复活和领域开到一半续局
//   off    三个都关：和平常一局一样，什么都不带、什么都不刷
// 用法（CI：tools/test/ci.sh）：node check-trial-mix.mjs [url] [outDir] → 打印 JSON（errors 为空即通过），截图 mix-*.png
/**
 * @module M10
 * @feature ES-TRIALMIX-01.t
 * @owner Claude
 * @status REVIEW
 * @contract 见文件头
 * @depends systems/regalia.js, systems/campaign-domain.js, systems/foes.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A, errs } = S, R = { grid: {}, focus: {} };
const ALL = ['regalia', 'domain', 'foes'], SKILL = { light: 'laser', void: 'voidorb', fire: 'flame', water: 'nova', thunder: 'chain', wind: 'tornado', ice: 'orbit', poison: 'trail', earth: 'guard' };
// 开一局，准备好：T.cast 直接展开领域，T.pack 放一批新怪（不管它们什么时候该来），T.bad 坐标和血量坏没坏
const begin = async (trials, data) => {
  await S.start(trials, data);
  await page.evaluate(() => {
    const { T } = window, { g, p } = T; T.still(); p.stats.critChance = 0; if (T.enc) T.enc.update = () => {};
    if (g.storm && g.storm.domain) { g.storm.choose = () => { g.storm.settings = false; g.storm.due = false; }; g.storm.times = [1e9, 1e9, 1e9]; }
    T.cast = (main, sub, trait = null) => { const D = g.storm; if (D.act) D.finish(); D.echoWait = 0; Object.assign(D.d, { main, sub, trait, mode: 2 }); D.charge = 100; T.go(0.05); return D.act; };
    T.pack = () => { g.enemies.releaseAll(); const list = []; for (const [k, n] of [['flea', 6], ['rhino', 2], ['skate', 3], ['fluff', 4], ['stove', 1], ['needler', 2], ['carrier', 1], ['priest', 1], ['stalker', 1]]) for (let i = 0; i < n; i++) { const a = list.length * 0.299, e = g.enemies.spawn(k, p.x + Math.cos(a) * (i ? 190 : 70), p.y + Math.sin(a) * (i ? 190 : 70), 1); e.hp = e.maxHp = 1e6; list.push(e); } return list; };
    T.bad = (list) => list.filter((e) => ![e.x, e.y, e.hp, e.alt, e.scaleX].every(Number.isFinite) || Math.hypot(e.x - p.x, e.y - p.y) > 3000).length;
  });
};
try {
  for (const main of Object.keys(SKILL)) {
    await begin(ALL, { stage: 1, main: SKILL[main] });
    R.grid[main] = await page.evaluate(async ({ main, SKILL }) => {
      const { T } = window, { g } = T, a = g.actives, { Regalia } = await import('./src/systems/regalia.js'), bad = [];
      if (!g.run.regalia || !g.storm.domain || !g.foes.on) bad.push('三个试验没有都打开');
      g.weapons.mainInst.level = 5;
      for (const el of Object.keys(SKILL)) {
        g.run.regalia = Regalia.live = el; g.setRules(2); a.cd = 0;
        const mobs = T.pack(), act = T.cast(main, el), fired = a.trigger(), pushed = a.stats.pushed;
        if (!act || act.el !== main) { bad.push(`${el} 领域没展开`); continue; }
        g.player.hp = g.player.stats.maxHp - 5; T.go(6);
        const hurt = mobs.filter((e) => e.hp < 1e6).length;
        if (!fired) bad.push(`${el} 按钮放不出来`);
        if (!hurt) bad.push(`${el} 领域加按钮一只都没打到`);
        if (el === 'wind' && !(a.stats.pushed > pushed)) bad.push('风的按钮没推到怪');
        if (T.bad(mobs)) bad.push(`${el} 有 ${T.bad(mobs)} 只怪坐标坏了`);
        g.storm.finish(); g.enemies.releaseAll();
      }
      if (g.weapons.owned.size !== 1 || g.weapons.consumed.size) bad.push('多了技能或吸收了元素');
      return bad;
    }, { main, SKILL });
    A(R.grid[main].length === 0, `${main} 起手 ${R.grid[main].join('；')}`);
  }

  // ---- 点名的四组：穿着真的那件开局 ----
  for (const [name, main, worn, sub, fuse] of [['光配风', 'light', 'wind', 'wind'], ['电配冰', 'thunder', 'ice', 'ice'], ['暗配暗', 'void', 'void', 'void'], ['日蚀', 'light', 'void', 'void', 'void']]) {
    const o = (R.focus[name] = {});
    await page.evaluate(async (el) => { const { Save } = await import('./src/systems/save.js'), { Regalia } = await import('./src/systems/regalia.js'); Save.data.gold = 1e6; Save.data.regalia = { own: ['light', 'void', 'wind', 'ice', 'thunder'], by: {} }; Regalia.wear('wanderer', el); }, worn);
    await begin(ALL, { stage: 1, main: SKILL[main], character: 'wanderer' });
    Object.assign(o, await page.evaluate(({ main, sub, fuse }) => {
      const { T } = window, { g, p } = T, r = { worn: g.run.regalia }; g.weapons.mainInst.level = 5;
      if (fuse) { T.learn(fuse, 5); r.fuse = T.fuse(`${main}+${fuse}`) || T.fuse(`${fuse}+${main}`); T.still(); }
      const mobs = T.pack(); r.open = !!T.cast(main, sub, sub === main ? 'echo' : 'long'); g.actives.cd = 0; r.press = g.actives.trigger(); T.go(3); r.hit = mobs.some((e) => e.hp < 1e6); r.bad = T.bad(mobs); return r;
    }, { main, sub, fuse }));
    // 领域开到一半倒下，花金币站起来：领域收掉，圣器还在，按钮还能按，新怪接着来
    await page.evaluate(() => { const { g, p } = window.T; g.run.over = false; p.hp = 0; p.alive = false; window.T.go(0.05); });
    Object.assign(o, await page.evaluate(() => { const { T } = window, { g, p } = T; if (!g.run.over) g.endRun(false); return { fell: g.run.over && !g.storm.act }; }));
    o.up = await page.evaluate(() => window.T.g.revive());
    await page.waitForFunction(() => window.T.g.sys.isActive(), null, { timeout: 15000, polling: 50 });
    Object.assign(o, await page.evaluate(() => {
      const { T } = window, { g, p } = T, r = {}; g.scene.pause(); p.invuln = 1e9; r.keep = g.run.regalia; g.actives.cd = 0; const mobs = T.pack(); r.again = g.actives.trigger(); T.go(1); r.badUp = T.bad(mobs);
      g.enemies.releaseAll(); const n = g.foes.stats.groups.length; g.run.time = g.foes.t; T.go(3); r.come = g.foes.stats.groups.length === n + 1; return r; // 下一批按局内时间来，拨到那一刻
    }));
    if (name === '光配风' || name === '日蚀') { await page.evaluate(({ main, sub }) => { const { T } = window; T.pack(); T.cast(main, sub, 'long'); T.g.actives.cd = 0; T.g.actives.trigger(); T.go(2.2); }, { main, sub }); await S.shot(name === '日蚀' ? 'mix-eclipse' : 'mix-light-wind', 300); }
    // 领域开到一半退出再续：三样都接得上，这时候把开关全关掉也不影响
    const before = await page.evaluate(({ main, sub }) => { const { T } = window, { g } = T; T.pack(); T.cast(main, sub, 'long'); T.go(2); g.actives.cd = 4; window.__snap = T.snap(); return [g.run.regalia, g.storm.act.el, Math.round(g.storm.act.left), g.weapons.owned.size, g.foes.on].join(); }, { main, sub });
    const snap = await page.evaluate(() => window.__snap);
    await begin([], { resume: snap });
    const after = await page.evaluate(() => { const { g } = window.T, D = g.storm; return [g.run.regalia, D.act && D.act.el, D.act && Math.round(D.act.left), g.weapons.owned.size, g.foes.on].join(); });
    o.resume = [before, after]; const x = before.split(','), y = after.split(','); const same = x.every((v, i) => (i === 2 ? Math.abs(v - y[i]) <= 1 : v === y[i]));
    o.cont = await page.evaluate(() => { const { T } = window, { g } = T, mobs = T.pack(); g.actives.cd = 0; const ok = g.actives.trigger(); T.go(2); return ok && mobs.some((e) => e.hp < 1e6) && !T.bad(mobs); });
    A(o.worn === worn && (!fuse || o.fuse) && o.open && o.press && o.hit && o.bad === 0 && o.fell && o.up && o.keep === worn && o.again && o.badUp === 0 && o.come && same && o.cont, `${name} ${JSON.stringify(o)}`);
  }

  // ---- 都关着 ----
  await begin([], { stage: 1, main: 'laser' });
  R.off = await page.evaluate(() => { const { T } = window, { g } = T; g.run.time = 50; T.go(2); return [g.run.regalia ?? '-', !!(g.storm && g.storm.domain), g.foes.on, g.foes.stats.groups.length].join(); });
  A(R.off === '-,false,false,0', `都关着 ${R.off}`);
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
