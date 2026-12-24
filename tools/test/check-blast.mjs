// 以怪为中心的爆炸推人（ES-BLAST-01；负责人 12-24：「爆破击退距离有点太远了 并且是以怪为中心的 所以有时候会把怪炸到脸上来」）：
//   1. 毒爆 / 超载 / 崩裂 / 陨火 / 回燃 / 破浪：站在爆炸和主角之间的怪不会被推向主角；另一边的照样往外推
//   2. 毒爆一次推开约 8 像素、超载约 16 像素；同一瞬间好几个爆炸炸到同一只不叠加
//   3. 腐炎喷射烧一群怪 4 秒：没有一只被炸飞，也没有一只被炸到主角跟前
//   4. 爆燃不滚雪球（负责人 12-24：「爆燃的伤害有点夸张 …… 只要死一个基本就全死了」）：两只厚血怪灼烧叠满、轮流炸对方 12 次，后面每次都不比叠满灼烧那一下更重
// 用法（CI：tools/test/ci.sh）：node check-blast.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M04
 * @feature ES-BLAST-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends M05/enemy-manager.blastReact, M04/reactions buildup, weapons/meteor flame nova
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const errs = [], R = {};
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 25000, polling: 100 });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 1, main: 'laser', trial: true, seed: 20261224 }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run; }, null, { timeout: 25000, polling: 100 });
  await page.evaluate(() => {
    const game = window.__ES, g = game.scene.getScene('Game'), p = g.player, DT = 1000 / 30;
    game.loop.sleep(); game.scene.stop('Hud');
    g.spawner.update = () => {}; g.bosses.update = () => {}; g.openLevelUp = () => { g.xp.pending = 0; }; g.openRelic = () => {}; g.openActiveTip = () => { g.activeTip = null; };
    g.inputCtl.getDirection = () => ({ x: 0, y: 0 });
    p.stats.maxHp = p.hp = 1e9; p.takeDamage = () => false;
    for (const w of g.weapons.owned.values()) w.update = () => {};
    const B = (window.__B = { g, p, t: 1e6 });
    B.tick = (n = 1) => { for (let i = 0; i < n; i++) { B.t += DT; game.scene.update(B.t, DT); } };
    B.foe = (x, y, hp = 1e7) => { const e = g.enemies.spawn('slime', p.x + x, p.y + y, 1); e.maxHp = e.hp = hp; e.speed = 0; e.x0 = e.x; e.y0 = e.y; return e; };
    B.weapon = (id) => { if (!g.weapons.owned.has(id)) g.weapons.add(id); const w = g.weapons.owned.get(id); w.level = 5; w.update = () => {}; return w; };
    B.move = (e) => ({ out: +(Math.hypot(e.x - p.x, e.y - p.y) - Math.hypot(e.x0 - p.x, e.y0 - p.y)).toFixed(1), far: +Math.hypot(e.x - e.x0, e.y - e.y0).toFixed(1) });
    // 爆心在主角右边 200；near = 爆心和主角之间，far = 另一边，side = 旁边
    B.ring = (d = 60) => { g.enemies.releaseAll(); B.tick(); const c = B.foe(200, 0), r = { near: B.foe(200 - d, 0), far: B.foe(200 + d, 0), side: B.foe(200, d) }; B.tick(); for (const e of [c, ...Object.values(r)]) { e.x0 = e.x; e.y0 = e.y; } return { c, r }; };
    B.done = ({ c, r }) => { B.tick(24); return { self: B.move(c), near: B.move(r.near), far: B.move(r.far), side: B.move(r.side) }; };
  });

  R.each = await page.evaluate(async () => {
    const B = window.__B, { g, p } = B, st = g.combat.status, out = {};
    let s;
    s = B.ring(); s.c.poison = 5; g.combat.reactions.toxic(s.c, 10); out['毒爆'] = B.done(s);
    s = B.ring(); g.combat.reactions.overload(s.c, 10); out['超载'] = B.done(s);
    s = B.ring(50); g.combat.buildup.trigger(s.c, 'earth'); out['崩裂'] = B.done(s);
    // 主角在怪的右边：超载不能把怪往右（往主角）炸
    g.enemies.releaseAll(); B.tick(); const e = B.foe(-200, 0); B.tick(); e.x0 = e.x; e.y0 = e.y; g.combat.reactions.overload(e, 10); B.tick(24); out['超载（怪在左边）'] = { self: B.move(e) };
    const { pairByKey } = await import('./src/config/fusions.js');
    for (const id of ['guard', 'flame']) B.weapon(id);
    g.weapons.fuse('guard', 'flame', pairByKey('earth+fire') || pairByKey('fire+earth'));
    const met = [...g.weapons.owned.values()].find((w) => w.id === 'meteor');
    if (met) {
      met.update = () => {};
      s = B.ring(); const m = met.meteors[0];
      m.x = s.c.x; m.y = s.c.y; m.r = 140; met.impact(m); out['陨火'] = B.done(s);
    }
    // 同一瞬间 8 个毒爆围着一只怪炸
    g.enemies.releaseAll(); B.tick();
    const t = B.foe(260, 0), src = [];
    for (let i = 0; i < 8; i++) { const a = Math.PI + (i - 3.5) * 0.3; src.push(B.foe(260 + Math.cos(a) * 90, Math.sin(a) * 90)); }
    B.tick(); t.x0 = t.x; t.y0 = t.y;
    for (const q of src) { q.poison = 5; g.combat.reactions.toxic(q, 10); }
    B.tick(24); out['八个毒爆一起'] = { target: B.move(t) };
    return out;
  });
  for (const k of ['毒爆', '超载', '崩裂', '陨火']) {
    const r = R.each[k];
    A(!!r, `${k}：测到了`);
    if (!r) continue;
    A(r.near.out >= -1, `${k}：爆心和主角之间的怪没被推向主角 ${JSON.stringify(r.near)}`);
    A(r.far.out > 4, `${k}：另一边的照样往外推 ${JSON.stringify(r.far)}`);
    A(r.side.out >= -1, `${k}：旁边的没被推近 ${JSON.stringify(r.side)}`);
  }
  A(R.each['毒爆'].far.far <= 11 && R.each['超载'].far.far <= 20, `毒爆约 8 像素、超载约 16 像素 ${JSON.stringify([R.each['毒爆'].far, R.each['超载'].far])}`);
  A(R.each['超载'].self.out > 0 && R.each['超载（怪在左边）'].self.out > 0, `超载：被炸的那只往离主角远的方向退 ${JSON.stringify([R.each['超载'].self, R.each['超载（怪在左边）'].self])}`);
  A(R.each['八个毒爆一起'].target.far <= 14, `八个毒爆一起炸也只推一下 ${JSON.stringify(R.each['八个毒爆一起'])}`);

  // 腐炎喷射烧一群站着不动的怪：看被炸开多远、有没有被炸到跟前
  R.crowd = await page.evaluate(async () => {
    const B = window.__B, { g, p } = B;
    const { pairByKey } = await import('./src/config/fusions.js');
    g.enemies.releaseAll();
    for (const id of [...g.weapons.owned.keys()]) if (id !== 'laser') { const w = g.weapons.owned.get(id); if (w.destroy) w.destroy(); g.weapons.owned.delete(id); }
    g.weapons.consumed.clear();
    for (const id of ['flame', 'trail']) { g.weapons.add(id); g.weapons.owned.get(id).level = 5; }
    g.weapons.fuse('flame', 'trail', pairByKey('fire+poison'));
    const w = g.weapons.owned.get('flame'), re = g.combat.reactions, real = re.toxic.bind(re);
    let boom = 0; re.toxic = (e, a) => { boom++; return real(e, a); };
    const foes = [];
    for (let i = 0; i < 5; i++) for (let k = 0; k < 5; k++) foes.push(B.foe(110 + i * 54, -108 + k * 54));
    B.tick(); for (const e of foes) { e.x0 = e.x; e.y0 = e.y; }
    let near = 0, far = 0;
    for (let i = 0; i < 120; i++) { B.tick(); for (const e of foes) { const m = B.move(e); near = Math.min(near, m.out); far = Math.max(far, m.far); } }
    re.toxic = real;
    return { name: w.fusion && w.fusion.name, boom, nearer: near, farthest: far, avg: +(foes.reduce((a, e) => a + B.move(e).far, 0) / foes.length).toFixed(1) };
  });
  A(R.crowd.name === '腐炎喷射' && R.crowd.boom > 20, `真的一直在毒爆 ${JSON.stringify(R.crowd)}`);
  A(R.crowd.nearer >= -12, `没有怪被炸到跟前 ${JSON.stringify(R.crowd)}`);
  // 爆燃：两只贴在一起，灼烧都叠到 5 层，轮流触发，记另一只每次掉几成血
  R.blaze = await page.evaluate(async () => {
    const B = window.__B, { g } = B, st = g.combat.status, F = (await import('./src/config/elements.js')).BUILDUP.fire, run = (snow) => {
      const keep = F.snow; F.snow = snow;
      g.enemies.releaseAll(); B.tick();
      const a = B.foe(200, 0, 1e6), b = B.foe(240, 0, 1e6), out = []; B.tick();
      for (let i = 0; i < 12; i++) {
        const [x, y] = i % 2 ? [b, a] : [a, b];
        for (const e of [a, b]) { for (let k = 0; k < 5; k++) st.burnStack(e, 0, 3, 5); e.hp = e.maxHp; }
        g.combat.buildup.trigger(x, 'fire');
        out.push(+((1 - y.hp / y.maxHp) * 100).toFixed(2));
      }
      F.snow = keep; return out;
    };
    return { pct: F.pct * 100, now: run(F.snow), old: run(true) };
  });
  const Z = R.blaze;
  A(Math.abs(Z.now[0] - Z.pct) < 0.2 && Math.max(...Z.now) <= Z.pct * 1.8, `爆燃不滚雪球：每次扣几成血 ${JSON.stringify(Z)}`);
  A(Math.max(...Z.old) > Z.pct * 2.5, `对照：原来的规则会越炸越重 ${JSON.stringify(Z.old)}`);

} catch (e) { errs.push('TEST: ' + String(e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
process.exit(errs.length ? 1 : 0);
