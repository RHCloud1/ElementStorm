// 石巨人新打法（ES-BOSS-GOLEM-01，试验 golem）：三段打法各出什么招；拳和冲从不同时有预警；落点、方向亮出来就不变，走开就躲得掉；
// 出完招站住不动；冲的时候被土打中截停、别的元素不行；打死以后收干净；没打开时和原来一样。
// 用法（CI：tools/test/ci.sh）：node check-golem.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M05
 * @feature ES-BOSS-GOLEM-01.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码；种子固定
 * @depends M05/ES-BOSS-GOLEM-01, tools/test/lib/sandbox.js
 * @verify tools/test/check-golem.mjs
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const begin = async (trials) => {
  await S.start(trials, { stage: 1, main: 'flame' });
  await page.evaluate(async () => {
    const { T } = window, { g, p } = T, { GOLEM } = await import('./src/config/bosses.js'), b = window.__ES.scene.getScene('Hud').banner;
    for (const x of [b].flat()) if (x && x.setVisible) x.setVisible(false);
    T.still(); if (T.enc) T.enc.update = () => {};
    const B = g.bosses; delete B.update; B.schedule = []; B.eliteT = 1e9;
    T.GOLEM = GOLEM; T.B = B; T.hurt = []; p.takeDamage = (n, k) => { T.hurt.push(k); return true; };
    T.boss = (hp, x = 260, y = 0) => { g.enemies.releaseAll(); if (B.boss) { B.boss = null; B.update(0); } B.spawnBoss('golem'); const e = B.boss; e.maxHp = 1e5; e.hp = 1e5 * hp; e.x = p.x + x; e.y = p.y + y; if (B.timers.summon) B.timers.summon = 1e9; return e; };
    T.until = (f, max = 20) => { let n = 0; while (!f() && n++ < max * 60) T.go(1 / 60); return f(); };
  });
};
try {
  await begin(['golem']);
  // 三段各跑一阵：出招次数、有没有同时预警、站住的时候动没动
  R.phases = await page.evaluate(() => {
    const { T } = window, { B, p } = T, out = {};
    for (const [k, hp] of [['full', 1], ['mid', 0.5], ['low', 0.2]]) {
      const e = T.boss(hp), D = B.driver, o = { both: 0, slid: 0, order: '' }; let px = e.x, py = e.y, was = 'walk';
      for (let i = 0; i < 60 * 28; i++) {
        T.go(1 / 60);
        if (B.slams.some((s) => s.t >= 0) && (D.state === 'aim' || D.state === 'rush')) o.both++;
        if (D.state === was && ['fist', 'link', 'aim', 'rest'].includes(D.state) && Math.hypot(e.x - px, e.y - py) > 1.5) o.slid++;
        if (D.state !== was && (D.state === 'fist' || D.state === 'aim')) o.order += D.state === 'fist' ? '拳' : '冲';
        was = D.state; px = e.x; py = e.y;
      }
      o.n = [D.stats.fists, D.stats.charges]; out[k] = o;
    }
    return out;
  });
  { const o = R.phases;
    A(o.full.n[0] >= 5 && o.full.n[1] === 0 && /^拳+$/.test(o.full.order), `血多时只出拳 ${JSON.stringify(o.full)}`);
    A(o.mid.n[1] >= 2 && /^(拳拳冲)+拳{0,2}$/.test(o.mid.order), `中段两拳一冲 ${JSON.stringify(o.mid)}`);
    A(o.low.n[1] >= 3 && /^(拳冲)+拳?$/.test(o.low.order), `末段一拳一冲 ${JSON.stringify(o.low)}`);
    for (const k of ['full', 'mid', 'low']) A(o[k].both === 0 && o[k].slid === 0, `${k} 没有同时预警、站得住 ${JSON.stringify(o[k])}`); }
  // 躲：看见落点 / 路线以后横着走开，不会挨打
  R.dodge = await page.evaluate(() => {
    const { T } = window, { B, p, GOLEM } = T, o = {}; let e = T.boss(1, 300), D = B.driver;
    T.until(() => D.state === 'fist'); const at = { ...D.at }; T.hurt.length = 0; p.sprite.setPosition(p.x, p.y + GOLEM.fist.radius + 30); T.until(() => D.state === 'rest'); o.fist = [T.hurt.filter((k) => k === 'skill').length, D.at.x === at.x && D.at.y === at.y].join();
    e = T.boss(1, 300); D = B.driver; T.until(() => D.state === 'fist'); T.hurt.length = 0; T.until(() => D.state === 'rest'); o.stay = T.hurt.filter((k) => k === 'skill').length;
    e = T.boss(1, 320); D = B.driver; D.aim(); const u = [D.ux, D.uy].join(), x0 = p.x, y0 = p.y; p.sprite.setPosition(p.x, p.y + e.radius + 60); T.hurt.length = 0; T.until(() => D.state === 'rush'); const sx = e.x; let near = 1e9; T.until(() => { near = Math.min(near, Math.hypot(e.x - p.x, e.y - p.y)); return D.state === 'rest'; });
    o.lane = [u === [D.ux, D.uy].join(), T.hurt.length, Math.round(sx - e.x) > 480, near > e.radius + 20].join(); return o;
  });
  A(R.dodge.fist === '0,true' && R.dodge.stay === 1 && R.dodge.lane === 'true,0,true,true', `走得开 ${JSON.stringify(R.dodge)}`);
  // 土截停，火不行；定住就停；收干净
  R.cut = await page.evaluate(() => {
    const { T } = window, { B, p, g, GOLEM } = T, o = {}; T.learn('earth'); T.still(); const hit = (id, e) => g.weapons.owned.get(id).hit(e, 5, p.x, p.y, 0);
    let e = T.boss(1, 420), D = B.driver; D.aim(); hit('guard', e); o.early = D.state; T.until(() => D.state === 'rush'); T.go(0.1); hit('flame', e); o.fire = D.state; hit('guard', e); o.earth = [D.state, D.stats.cuts, e.stun > 1, g.behaviors.stats.dashCut].join(); const x = e.x; T.go(GOLEM.stagger); o.still = Math.abs(e.x - x) < 2; T.until(() => D.state === 'walk'); o.free = e.lure === null;
    g.combat.kill(e); T.go(0.05); o.dead = [B.boss === null, !B.driver].join(); return o;
  });
  A(R.cut.early === 'aim' && R.cut.fire === 'rush' && /^rest,1,true,1$/.test(R.cut.earth) && R.cut.still && R.cut.free && R.cut.dead === 'true,true', `截停 ${JSON.stringify(R.cut)}`);
  // 画面：地裂、冲的路
  const look = async (name) => { await page.evaluate(() => { const { g } = window.T; g.scene.resume(); g.sys.sceneUpdate = () => { g.elementArt.update(g); }; window.__f = window.__ES.loop.frame; }); await page.waitForFunction(() => window.__ES.loop.frame >= window.__f + 3, null, { timeout: 60000, polling: 30 }); await page.screenshot({ path: `${S.out}/golem-${name}.png` }); await page.evaluate(() => window.T.g.scene.pause()); };
  await page.evaluate(() => { const { T } = window; T.g.run.sweep = false; T.boss(1, 150, -260); T.until(() => T.B.driver.state === 'fist'); T.go(0.6); }); await look('fist');
  await page.evaluate(() => { const { T } = window; T.boss(0.5, 170, -300); T.B.driver.aim(); T.go(0.6); }); await look('lane');
  // 没打开：原来的砸地
  await begin([]);
  R.off = await page.evaluate(() => { const { T } = window, { B } = T; T.boss(0.2); const o = [!!B.driver, !!B.skills.slam, B.timers.slam > 0]; T.go(6); return [...o, B.boss.lure === null].join(); });
  A(R.off === 'false,true,true,true', `关着 ${R.off}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
