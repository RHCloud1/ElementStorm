// 倒下与复活（ES-FALL-01，试验 fall）：最后那一下记对了是谁、从哪儿来；定格 1.3 秒再弹结算；复活后敌弹收走、停一会儿、指着空的一边；没打开时和原来一样。
// 用法（CI：tools/test/ci.sh）：node check-fall.mjs [url] [outDir]
/**
 * @module M07
 * @feature ES-FALL-01.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M07/ES-FALL-01, tools/test/lib/sandbox.js
 * @verify tools/test/check-fall.mjs
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const begin = async (trials) => {
  await S.start(trials, { stage: 1, main: 'flame' });
  await page.evaluate(async () => {
    const { T } = window, { g, p } = T, { Save } = await import('./src/systems/save.js'); T.Save = Save; Save.data.gold = 5000;
    T.still(); if (T.enc) T.enc.update = () => {}; delete p.takeDamage; p.stats.regen = 0;
    // 让一发子弹从左上飞过来，打死
    T.shoot = () => { const s = g.behaviors.shots.find((q) => q.life <= 0); Object.assign(s, { x: p.x - 150, y: p.y - 150, vx: 240, vy: 240, life: 4, radius: 12, damage: 20, from: '远程怪' }); s.glow.setVisible(true).setPosition(s.x, s.y); s.core.setVisible(true).setPosition(s.x, s.y); return s; };
    T.die = (f) => { p.invuln = 0; p.shieldT = 0; p.hp = 1; f(); let n = 0; while (p.alive && n++ < 300) { p.invuln = 0; T.go(1 / 60); } return !p.alive && g.run.over; };
  });
};
const result = () => page.waitForFunction(() => { const s = window.__ES.scene.getScene('GameOver'); return s && s.sys.isActive() && s.reviveBtn; }, null, { timeout: 30000, polling: 100 });
try {
  await begin(['fall']);
  R.shot = await page.evaluate(() => { const { T } = window, { g, p } = T; for (let i = 0; i < 6; i++) T.mob(200, -60 + i * 25); const dead = T.die(T.shoot), f = p.fatal; return { dead, kind: f.kind, from: f.from, back: f.at.vx > 0 && f.at.x <= p.x, line: g.fall.line(), shown: g.fall.stats.shown, text: g.fall.text && g.fall.text.text, parts: g.fall.parts.length }; });
  A(R.shot.dead && R.shot.kind === 'shot' && R.shot.from === '远程怪' && R.shot.back && R.shot.line === '倒在远程怪的子弹下' && R.shot.text === R.shot.line && R.shot.shown === 1 && R.shot.parts === 3, `子弹 ${JSON.stringify(R.shot)}`);
  await page.evaluate(() => { const { T } = window; T.at = T.g.time.now; T.g.scene.resume(); }); await page.waitForFunction(() => window.__ES.scene.getScene('Game').cameras.main.zoom > 1.13, null, { timeout: 20000, polling: 50 }); await S.shot('fall-shot', 100);
  await result(); R.wait = await page.evaluate(() => ({ ms: Math.round(window.T.g.time.now - window.T.at), why: window.__ES.scene.getScene('GameOver').whyLine.text })); A(R.wait.ms >= 1250 && /远程怪/.test(R.wait.why), `定格多久 ${JSON.stringify(R.wait)}`);
  await S.shot('fall-result', 500);

  // 复活：右边一群怪，左边空
  R.rise = await page.evaluate(() => {
    const { T } = window, { g, p } = T; for (let i = 0; i < 20; i++) T.mob(470 + (i % 4) * 40, -200 + i * 20); T.shoot(); T.shoot(); const live = () => g.behaviors.shots.filter((s) => s.life > 0).length, before = live();
    const ok = g.revive(); g.scene.pause(); const w = g.fall.way;
    return { ok, before, after: live(), wiped: g.fall.stats.wiped, zoom: g.cameras.main.zoom, parts: g.fall.parts.length, side: w.x < p.x, quiet: g.fall.quiet, hp: p.hp === p.stats.maxHp, invuln: p.invuln };
  });
  A(R.rise.ok && R.rise.before === 2 && R.rise.after === 0 && R.rise.wiped === 2 && R.rise.zoom === 1 && R.rise.parts === 0 && R.rise.side && R.rise.quiet === 1.6 && R.rise.hp && R.rise.invuln === 2, `复活 ${JSON.stringify(R.rise)}`);
  R.hold = await page.evaluate(async () => {
    const { T } = window, { g, p } = T, { ENEMIES } = await import('./src/config/enemies.js'), id = Object.keys(ENEMIES).find((k) => ENEMIES[k].behavior && ENEMIES[k].behavior.type === 'ranged'); if (!id) return { id: null, types: [...new Set(Object.values(ENEMIES).map((d) => d.behavior && d.behavior.type))] };
    g.enemies.releaseAll(); const e = T.mob(-260, 0, { type: id }); e.bT = 0; let first = -1; for (let i = 0; i < 60 * 5 && first < 0; i++) { p.invuln = 9; e.bT = Math.min(e.bT, 0); T.go(1 / 60); if (g.behaviors.shots.some((s) => s.life > 0)) first = i / 60; } return { id, first, way: g.fall.way === null, art: g.fall.art === null };
  });
  A(R.hold.id && R.hold.first >= 1.5 && R.hold.first < 2.6, `敌弹停一会儿 ${JSON.stringify(R.hold)}`);
  await page.evaluate(() => { const { T } = window, { g } = T; g.fall.guideT = 3; g.fall.way = g.fall.safest(); for (let i = 0; i < 12; i++) T.mob(300, -120 + i * 20); g.fall.way = g.fall.safest(); T.go(0.3); T.g.step = () => {}; g.scene.resume(); }); await S.shot('fall-rise', 400);
  R.walk = await page.evaluate(() => { const { T } = window, { g, p } = T; g.scene.pause(); delete g.step; const w = g.fall.way; p.sprite.setPosition(w.x, w.y); T.go(0.05); return g.fall.way === null && g.fall.art === null; }); A(R.walk, '走到了就收');

  // 撞死的：圈住那一只
  R.touch = await page.evaluate(() => { const { T } = window, { g, p } = T; g.enemies.releaseAll(); const dead = T.die(() => { const e = T.mob(10, 0); e.damage = 30; }); return { dead, kind: p.fatal.kind, line: g.fall.line(), at: !!p.fatal.at && p.fatal.at.vx === undefined && p.fatal.at.size > 5 }; });
  A(R.touch.dead && R.touch.kind === 'contact' && /^被.+撞倒$/.test(R.touch.line) && R.touch.at, `撞死 ${JSON.stringify(R.touch)}`);
  await page.evaluate(() => { window.T.g.scene.resume(); }); await page.waitForFunction(() => window.__ES.scene.getScene('Game').cameras.main.zoom > 1.13, null, { timeout: 20000, polling: 50 }); await S.shot('fall-touch', 100); await result();

  // 没打开：0.7 秒、不画、不收子弹、不指路
  await begin([]);
  R.off = await page.evaluate(() => { const { T } = window, { g } = T, dead = T.die(T.shoot); T.at = g.time.now; const o = { dead, parts: g.fall.parts.length, shown: g.fall.stats.shown }; g.scene.resume(); return o; }); await result();
  R.off2 = await page.evaluate(() => { const { T } = window, { g } = T, ms = g.time.now - T.at; T.shoot(); g.revive(); g.scene.pause(); return { ms: Math.round(ms), zoom: g.cameras.main.zoom, live: g.behaviors.shots.filter((s) => s.life > 0).length, way: g.fall.way, quiet: g.fall.quiet, why: !!window.__ES.scene.getScene('GameOver').whyLine }; });
  A(R.off.dead && R.off.parts === 0 && R.off.shown === 0 && R.off2.ms >= 650 && R.off2.zoom === 1 && R.off2.live === 1 && R.off2.way === null && R.off2.quiet === 0, `没打开 ${JSON.stringify([R.off, R.off2])}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
