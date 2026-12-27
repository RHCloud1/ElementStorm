// 首领争风眼（ES-STORM-07，试验 night + storm，噩梦 2 起）：先盯再走；主角先到照样刮风暴；打掉一截血 / 定住 = 打断；
// 走到 = 风眼没了、砸一次有预警的、充能不扣、过一会儿再出；一个风眼只争一次；噩梦 1、没打开、没有首领时都不争；续局重新来。
// 用法（CI：tools/test/ci.sh）：node check-rival.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M04
 * @feature ES-STORM-07.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码；种子固定
 * @depends M04/ES-STORM-07, tools/test/lib/sandbox.js
 * @verify tools/test/check-rival.mjs
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const begin = async (trials, stage) => {
  await S.start(trials, { stage, main: 'chain' });
  await page.evaluate(async () => {
    const { T } = window, { g, p } = T, { RIVAL, STORM } = await import('./src/config/storm.js'), b = window.__ES.scene.getScene('Hud').banner;
    for (const x of [b].flat()) if (x && x.setVisible) x.setVisible(false);
    T.still(); if (T.enc) T.enc.update = () => {};
    Object.assign(T, {
      RIVAL, STORM, st: g.storm,
      // 场上放一只首领（不放技能、只会走），再出一个风眼
      set: (bx, by, ex, ey) => {
        g.enemies.releaseAll(); g.bosses.bossAI = () => {};
        const e = T.mob(bx, by, { type: 'slime', hp: 1e5 }); e.boss = true; e.speed = 90; e.damage = 0.001; g.bosses.boss = e; g.bosses.bossId = 'golem'; g.bosses.updateSlams = g.bosses.constructor.prototype.updateSlams;
        g.storm.act = null; g.storm.charge = STORM.need; const o = g.storm.spawnEye('thunder', 6); o.x = p.x + ex; o.y = p.y + ey; return e;
      },
      far: (e) => Math.round(Math.hypot(e.x - p.x, e.y - p.y)),
    });
  });
};
try {
  await begin(['storm', 'night'], 15);
  R.on = await page.evaluate(() => {
    const { T } = window, { g, p, st, RIVAL, STORM } = T, o = {}; o.on = st.rival.on;
    // 盯着的时候还在追主角，之后转身去风眼；走到 → 抢走
    let e = T.set(300, 0, 300, 400); T.go(0.1); o.told = !!st.eye.rival; const d0 = T.far(e); T.go(RIVAL.think - 0.3); o.stare = T.far(e) < d0 && !e.lure; T.go(0.4); const y0 = e.y; T.go(0.5); o.turn = !!e.lure && e.y > y0 + 20;
    let n = 0; while (st.state === 'eye' && n++ < 400) T.go(1 / 30); o.stolen = [st.state, st.eye === null, st.charge, e.lure === null, st.rival.stats.stolen].join(); o.slam = g.bosses.slams.filter((s) => s.t >= 0 && s.slam === RIVAL.slam).length; o.safe = Math.hypot(e.x - p.x, e.y - p.y) > RIVAL.slam.radius;
    T.go(STORM.gap + 0.4); g.enemies.releaseAll(); g.bosses.boss = null; T.go(0.6); o.again = st.state;
    // 主角先到
    e = T.set(300, 0, 300, 400); T.go(RIVAL.think + 0.3); p.sprite.setPosition(st.eye.x, st.eye.y); T.go(0.05); o.first = [st.state, e.lure === null, st.act && st.act.el].join(); st.finish();
    // 打掉一截血、定住
    e = T.set(300, 0, 300, 400); T.go(RIVAL.think + 0.2); e.hp -= e.maxHp * RIVAL.cut * 0.5; T.go(0.05); const half = !!e.lure; e.hp -= e.maxHp * RIVAL.cut * 0.6; T.go(0.05); o.cut = [half, st.state, e.lure === null, e.stun > 1].join(); T.go(6); o.once = [st.state, e.lure === null, st.rival.stats.tries].join();
    e = T.set(300, 0, 300, 400); T.go(RIVAL.think + 0.2); e.stun = 0.5; T.go(0.05); o.stun = [st.state, st.rival.stats.broken].join();
    // 首领倒下：不争了
    e = T.set(300, 0, 300, 400); T.go(RIVAL.think + 0.2); e.dead = true; T.go(0.05); o.dead = [st.state, !!st.eye.rival].join(); e.dead = false;
    return o;
  });
  { const o = R.on; A(o.on && o.told && o.stare && o.turn, `先盯再走 ${JSON.stringify(o)}`);
    A(o.stolen === 'gap,true,100,true,1' && o.slam === 1 && o.safe && /eye|wait/.test(o.again), `被抢 ${JSON.stringify(o)}`);
    A(o.first === 'active,true,thunder' && o.cut === 'true,eye,true,true' && o.once === 'eye,true,3' && o.stun === 'eye,2' && o.dead === 'eye,false', `先到、打断 ${JSON.stringify(o)}`); }
  // 画一帧
  await page.evaluate(() => { const { T } = window, { g, p, RIVAL } = T; p.sprite.setPosition(p.x, p.y); T.set(-210, -260, 190, 180); T.go(RIVAL.think + 0.4); g.scene.resume(); g.sys.sceneUpdate = () => { g.elementArt.update(g); }; window.__f = window.__ES.loop.frame; });
  await page.waitForFunction(() => window.__ES.loop.frame >= window.__f + 4, null, { timeout: 60000, polling: 30 });
  await page.screenshot({ path: `${S.out}/rival.png` });
  // 噩梦 1、只开一个：不争
  R.off = {};
  for (const [k, tr, stage] of [['one', ['storm', 'night'], 8], ['noNight', ['storm'], 15], ['noStorm', ['night'], 15]]) {
    await begin(tr, stage);
    R.off[k] = await page.evaluate(() => { const { T } = window, { st } = T; if (!st.on) return [st.rival.on, 'off'].join(); T.set(300, 0, 300, 400); T.go(4); return [st.rival.on, !!(st.eye && st.eye.rival)].join(); });
  }
  A(R.off.one === 'false,false' && R.off.noNight === 'false,false' && R.off.noStorm === 'false,off', `不该争的 ${JSON.stringify(R.off)}`);
  // 续局：风眼还在，争抢从头来
  await begin(['storm', 'night'], 15);
  const snap = await page.evaluate(() => { const { T } = window; T.set(300, 0, 300, 400); T.go(1); return T.snap(); });
  await S.start(['storm', 'night'], { resume: snap });
  R.back = await page.evaluate(() => { const g = window.T.g; return [g.storm.state, g.storm.rival.on, !!g.storm.eye.rival, !!g.storm.eye.tried].join(); });
  A(R.back === 'eye,true,false,false', `续局 ${R.back}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
