// 另外五个首领的新打法（ES-MOVES-01，试验 golem）：每套先画后打、站着不动会挨、按画的走开就不挨；留得下路；小怪也会被炸；
// 火点孢子、风吹孢子、光照住瞬移；出招时别的技能等着；死了收干净；没打开时还是老技能。用法（CI：tools/test/ci.sh）：node check-moves.mjs [url] [outDir]
/**
 * @module M05
 * @feature ES-MOVES-01.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M05/ES-MOVES-01, tools/test/lib/sandbox.js
 * @verify tools/test/check-moves.mjs
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
const begin = async (trials, stage) => {
  await S.start(trials, { stage, main: 'flame' });
  await page.evaluate(async () => {
    const { T } = window, { g, p } = T, { MOVES } = await import('./src/config/bosses.js'), b = window.__ES.scene.getScene('Hud').banner;
    for (const x of [b].flat()) if (x && x.setVisible) x.setVisible(false);
    for (const el of ['wind', 'light', 'earth']) T.learn(el);
    T.still(); if (T.enc) T.enc.update = () => {};
    const B = g.bosses; delete B.update; B.schedule = []; B.eliteT = 1e9; T.M = MOVES; T.B = B; T.hurt = []; p.takeDamage = (n, k, from) => { T.hurt.push(k + from); return true; };
    T.boss = (id, hp = 1) => { g.enemies.releaseAll(); if (B.boss) { B.boss = null; B.update(0); } for (const s of B.shots) s.life = 0; B.spawnBoss(id); const e = B.boss; e.maxHp = 1e6; e.hp = 1e6 * hp; e.x = p.x + 320; e.y = p.y; T.home = [p.x, p.y]; T.hurt.length = 0; return e; };
    T.until = (f, max = 25) => { let n = 0; while (!f() && n++ < max * 60) T.go(1 / 60); return !!f(); };
    T.hit = (el, e) => g.weapons.owned.get(T.ids[el]).hit(e, 5, p.x, p.y, 0);
    T.skill = () => T.hurt.filter((h) => h.startsWith('skill')).length;
    // 打一套：stay 站着不动 / dodge 挑最近的、不在任何危险里的地方走到底，那里也不安全了才换（一步最多走 240 像素/秒）。
    // 以前每一帧重挑，会来回掉头走不出去：60 个固定开局里 7 个挨一下；认准一处走 0 个（probe-storm-dodge）
    T.set = (dodge) => { const D = B.driver; T.until(() => D.state === 'act'); T.hurt.length = 0; let safe = true, goal = null; const bad = (x, y) => D.marks.some((m) => D.inside(m, x, y, p.radius + 6)); let n = 0; while (D.state === 'act' && n++ < 1500) { if (!dodge || !bad(p.x, p.y)) goal = null; else { let best = goal && !bad(goal.x, goal.y) ? goal : null; if (!best) for (let i = 0; i < 24; i++) for (const r of [4, 40, 90, 140, 200]) { const x = p.x + Math.cos(i / 24 * 6.283) * r, y = p.y + Math.sin(i / 24 * 6.283) * r; if (!bad(x, y) && (!best || r < best.r)) best = { x, y, r }; } goal = best; if (best) { const k = Math.min(1, 4 / (Math.hypot(best.x - p.x, best.y - p.y) || 1)); p.sprite.setPosition(p.x + (best.x - p.x) * k, p.y + (best.y - p.y) * k); } else safe = false; } for (const x of g.enemies.list) if (!x.boss && !x.dead) x.speed = 0; T.go(1 / 60); } return { hurt: T.skill(), safe, state: D.state, booms: D.stats.booms }; };
  });
};
const NAMES = { magmafiend: 3, frostwitch: 4, stormlord: 5, broodmother: 6, voideye: 7 };
try {
  await begin(['golem'], 3);
  for (const id of Object.keys(NAMES)) {
    R[id] = await page.evaluate((id) => {
      const { T } = window, { B, p } = T, o = { skills: '' };
      for (const [k, hp] of [['high', 1], ['low', 0.3]]) { T.boss(id, hp); o.skills = Object.keys(B.skills).join(); o.enrage = !!B.enrage; o[k + 'Stay'] = T.set(false); p.sprite.setPosition(...T.home); T.boss(id, hp); o[k + 'Dodge'] = T.set(true); p.sprite.setPosition(...T.home); }
      const D = B.driver; o.rest = T.until(() => D.state === 'walk', 4); return o;
    }, id);
    const o = R[id]; A(!o.enrage && o.rest && o.highStay.state === 'rest' && o.lowStay.state === 'rest', `${id} 走完一套 ${JSON.stringify(o)}`);
    if (id !== 'broodmother' && id !== 'voideye') A(o.highStay.hurt >= 1 && o.lowStay.hurt >= 1 && o.highDodge.hurt === 0 && o.lowDodge.hurt === 0 && o.highDodge.safe && o.lowDodge.safe && o.lowStay.booms > 0, `${id} 站着挨、走开不挨 ${JSON.stringify(o)}`);
  }
  A(R.magmafiend.skills === 'volley,summon' && R.frostwitch.skills === 'volley' && R.stormlord.skills === 'blink,summon' && R.broodmother.skills === 'volley' && R.voideye.skills === 'pull,summon', `剩下的技能 ${Object.keys(NAMES).map((k) => R[k].skills).join('|')}`);

  // 地缝炸到小怪、不炸首领；雷柱总留一面
  R.foe = await page.evaluate(() => { const { T } = window, { B, p } = T, o = {}; const e = T.boss('magmafiend', 0.3), D = B.driver; T.until(() => D.state === 'act'); const a = T.mob(20, 0, { hp: 1000 }), b = T.mob(20, 10, { hp: 1000, elite: true }), hp = e.hp; e.x = p.x + 60; T.until(() => D.stats.booms >= 1); o.mob = a.hp / a.maxHp; o.elite = b.hp / b.maxHp; o.boss = e.hp === hp; return o; });
  A(R.foe.mob < 0.7 && R.foe.elite > R.foe.mob && R.foe.elite < 1 && R.foe.boss, `误伤 ${JSON.stringify(R.foe)}`);
  R.open = await page.evaluate(() => { const { T } = window, { B, p } = T; let ok = 0; for (let i = 0; i < 6; i++) { p.sprite.setPosition(...(T.home || [p.x, p.y])); T.boss('stormlord', 0.3); const D = B.driver; T.until(() => D.state === 'act'); T.go(0.02); let clear = true; for (let r = 130; r < 420; r += 20) if (D.marks.filter((m) => m.r !== T.M.stormlord.bolt.radius).some((m) => D.inside(m, T.home[0] + Math.cos(D.open) * r, T.home[1] + Math.sin(D.open) * r, 16))) clear = false; if (clear) ok++; } return ok; });
  A(R.open === 6, `雷柱留路 ${R.open} / 6`);
  await page.evaluate(() => { const { T } = window; T.boss('stormlord', 1); T.until(() => T.B.driver.state === 'act'); T.go(0.8); T.g.step = () => {}; T.g.scene.resume(); }); await S.shot('moves-storm', 400);
  await page.evaluate(() => { const { T } = window; T.g.scene.pause(); delete T.g.step; T.boss('magmafiend', 0.3); T.until(() => T.B.driver.state === 'act'); T.go(0.7); T.g.step = () => {}; T.g.scene.resume(); }); await S.shot('moves-magma', 400);

  // 孢子：踩到炸、火点着炸、风吹走
  R.pod = await page.evaluate(() => {
    const { T } = window, { B, p, g } = T, o = {}; g.scene.pause(); delete g.step; T.boss('broodmother', 1); const D = B.driver; T.until(() => D.pods && D.pods.length); o.n = D.pods.length; o.lane = D.pods.every((q) => Math.cos(Math.atan2(q.y - p.y, q.x - p.x) - D.open) < Math.cos(T.M.broodmother.pod.open / 2 - 0.05));
    const near = (q) => { const e = T.mob(q.x - p.x + 20, q.y - p.y, { hp: 1000 }); T.go(1 / 60); return e; }; let q = D.pods[0], e = near(q); T.hit('fire', e); o.lit = q.lit; T.go(T.M.broodmother.pod.fuse + 0.05); o.burnt = e.hp / e.maxHp; o.left = D.pods.includes(q);
    q = D.pods[0]; e = near(q); T.hit('wind', e); T.go(0.05); o.blown = [D.pods.includes(q), D.stats.blown].join(); q = D.pods[0]; T.hurt.length = 0; p.sprite.setPosition(q.x, q.y); T.go(0.1); o.step = !!q.lit; T.go(T.M.broodmother.pod.fuse); o.hurt = T.skill(); p.sprite.setPosition(...T.home); return o;
  });
  A(R.pod.n === 5 && R.pod.lane && R.pod.lit && R.pod.burnt < 0.7 && !R.pod.left && R.pod.blown === 'false,1' && R.pod.step && R.pod.hurt === 1, `孢子 ${JSON.stringify(R.pod)}`);
  await page.evaluate(() => { const { T } = window; T.boss('broodmother', 0.3); const D = T.B.driver; T.until(() => D.pods && D.pods.length); D.light(D.pods[0]); T.go(0.3); T.g.step = () => {}; T.g.scene.resume(); }); await S.shot('moves-brood', 400);

  // 虚空之眼：先瞬移再放弯弹；光照住就作废；弯弹真的拐
  R.eye = await page.evaluate(() => {
    const { T } = window, { B, g } = T, o = {}; g.scene.pause(); delete g.step; T.boss('voideye', 1); let D = B.driver; T.until(() => D.state === 'act'); T.go(0.05); o.blink = B.blinkT >= 0; T.until(() => D.curves); o.after = B.blinkT < 0; T.until(() => B.shots.some((s) => s.life > 0 && s.turn)); const s = B.shots.find((x) => x.life > 0 && x.turn), a = Math.atan2(s.vy, s.vx), v = Math.hypot(s.vx, s.vy); T.go(0.5); o.bent = Math.abs(Math.atan2(s.vy, s.vx) - a) > 0.2; o.speed = Math.abs(Math.hypot(s.vx, s.vy) - v) < 1; o.n = B.shots.filter((x) => x.life > 0 && x.turn).length;
    const e = T.boss('voideye', 1); D = B.driver; T.until(() => D.state === 'act'); T.go(0.2); T.hit('fire', e); o.fire = B.blinkT >= 0; const x = e.x; T.hit('light', e); T.go(1.5); o.light = [B.blinkT, D.stats.cuts, Math.abs(e.x - x) < 5, D.curves === null].join(); return o;
  });
  A(R.eye.blink && R.eye.after && R.eye.bent && R.eye.speed && R.eye.n >= 5 && R.eye.fire && /^-1,1,true,true$/.test(R.eye.light), `虚空之眼 ${JSON.stringify(R.eye)}`);
  await page.evaluate(() => { const { T } = window; T.boss('voideye', 0.3); const D = T.B.driver; T.until(() => D.curves); T.go(0.6); T.g.step = () => {}; T.g.scene.resume(); }); await S.shot('moves-eye', 400);
  await page.evaluate(() => { const { T } = window; T.g.scene.pause(); delete T.g.step; T.boss('frostwitch', 1); const D = T.B.driver; for (let i = 0; i < 40; i++) { T.p.sprite.setPosition(T.p.x + 4, T.p.y - 3); T.go(1 / 30); } T.until(() => D.marks.length > 3); T.go(0.35); T.g.step = () => {}; T.g.scene.resume(); }); await S.shot('moves-witch', 400);

  R.dead = await page.evaluate(() => { const { T } = window, { B, g } = T; g.scene.pause(); delete g.step; T.boss('magmafiend', 0.3); const D = B.driver, e = B.boss; T.until(() => D.marks.length); g.combat.kill(e); T.go(0.1); return [B.driver === null, D.marks.length, !e.lure].join(); });
  A(R.dead === 'true,0,true', `死了收干净 ${R.dead}`);
  await begin([], 3);
  R.off = await page.evaluate(() => { const { T } = window; return ['magmafiend', 'frostwitch', 'stormlord', 'broodmother', 'voideye'].map((id) => { T.boss(id); return [!!T.B.driver, Object.keys(T.B.skills).join('+'), !!T.B.enrage].join(); }).join('|'); });
  A(R.off === 'false,pools+volley+summon,false|false,volley+ring+summon,true|false,bolts+blink+summon,true|false,pools+volley+summon,true|false,pull+ring+summon,true', `没打开 ${R.off}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
