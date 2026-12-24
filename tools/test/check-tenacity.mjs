// 怪的韧性（ES-TOUGH-01；负责人 12-24：「给怪加上韧性机制 韧性越强抵抗控制的能力越强」）：
//   1. 每种怪一个韧性数（0～100）：小怪 0，硬壳 40，石头和铁 60；精英 = 自己的 +20（50～70），首领 70，都不会比自己的普通版低
//   2. 韧性 50 的史莱姆和韧性 0 的比：冻结 / 眩晕 / 浮空 / 致盲的时间、减速、击退、爆炸推人、黑洞和龙卷风的吸力、主动冰和主动风，全部正好一半；伤害一样
//   3. 图鉴里打过的怪写着韧性，没打过的不写；韧性 40 以上的怪血条带银边（截图 tenacity-bars.png、tenacity-codex.png）
//   4. 刷出来的重甲（甲壳虫 / 铆钉虫 / 石像鬼）韧性都在 40 以上，和敌情里写的「韧性高」对得上
// 用法（CI：tools/test/ci.sh）：node check-tenacity.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M05
 * @feature ES-TOUGH-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends M05/enemy-manager.setTenacity, config/enemies tenacity, config/bosses TENACITY, M04/status, systems/actives, systems/codex
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 720, height: 1280 } });
const errs = [], R = {};
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 25000, polling: 100 });

  // 1、4) 表里的数
  R.table = await page.evaluate(async () => {
    const { ENEMIES } = await import('./src/config/enemies.js');
    const { TENACITY, eliteTenacity } = await import('./src/config/bosses.js');
    const { INTEL, applyIntel } = await import('./src/config/intel.js');
    const { stageAt } = await import('./src/config/stages.js');
    const armor = new Set();
    for (let n = 2; n <= 7; n++) for (const s of applyIntel(stageAt(n), 'armor').spawn) if (s.intel === 'armor') for (const t of Array.isArray(s.types) ? s.types.map((q) => q[0]) : Object.keys(s.types)) armor.add(t);
    return {
      foes: Object.entries(ENEMIES).filter(([, e]) => !e.boss).map(([id, e]) => ({ id, name: e.name, n: e.tenacity || 0, elite: eliteTenacity(e), old: 'ccMul' in e || 'slowResist' in e })),
      boss: TENACITY.boss.tenacity, armor: [...armor].map((id) => [id, ENEMIES[id].tenacity || 0]), text: INTEL.armor.desc,
    };
  });
  const T = R.table;
  A(T.foes.every((f) => f.n >= 0 && f.n <= 60 && f.elite >= Math.max(50, f.n) && f.elite <= 70 && !f.old) && T.boss === 70, `每种怪一个韧性数 ${JSON.stringify(T.foes)}`);
  A(T.foes.some((f) => f.n === 0) && new Set(T.foes.map((f) => f.n)).size >= 4, '韧性有高有低');
  A(T.armor.length >= 3 && T.armor.every(([, n]) => n >= 40) && T.text.includes('韧性高'), `重甲的怪韧性都高 ${JSON.stringify(T.armor)}`);

  // 2) 同一个控制，韧性 50 的正好吃一半
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 1, main: 'voidorb', trial: true, seed: 20261224 }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run; }, null, { timeout: 25000, polling: 100 });
  R.half = await page.evaluate(async () => {
    const { ACTIVE_SPECS } = await import('./src/config/specs.js');
    const game = window.__ES, g = game.scene.getScene('Game'), p = g.player, st = g.combat.status, DT = 1000 / 60;
    game.loop.sleep(); game.scene.stop('Hud');
    let t = 1e6;
    const tick = (n = 1) => { for (let i = 0; i < n; i++) { t += DT; game.scene.update(t, DT); } };
    g.spawner.update = () => {}; g.bosses.update = () => {}; g.openLevelUp = () => { g.xp.pending = 0; }; g.openRelic = () => {}; g.openActiveTip = () => { g.activeTip = null; };
    g.inputCtl.getDirection = () => ({ x: 0, y: 0 });
    p.stats.maxHp = p.hp = 1e9; p.takeDamage = () => false;
    const vo = g.weapons.owned.get('voidorb'); vo.level = 5; vo.timer = 1e9;
    const res = {};
    // 两只一样的史莱姆放在左右对称的位置，只有韧性不同；f 对它们做同一件事，read 量结果
    const pair = (name, f, read, dx = 160) => {
      g.enemies.releaseAll(); tick();
      const mk = (s, n) => { const e = g.enemies.spawn('slime', p.x + s * dx, p.y, 1); e.hp = e.maxHp = 1e9; e.speed = 0; g.enemies.setTenacity(e, n); e.x0 = e.x; e.y0 = e.y; return e; };
      const a = mk(1, 0), b = mk(-1, 50);
      tick(); // 进网格
      f(a, b);
      const x = read(a), y = read(b);
      res[name] = { t0: +x.toFixed(3), t50: +y.toFixed(3), k: x ? +(y / x).toFixed(3) : null };
    };
    const both = (f) => (a, b) => { f(a); f(b); };
    pair('冻结', both((e) => st.freeze(e, 2)), (e) => e.frozen);
    pair('眩晕', both((e) => st.stun(e, 1)), (e) => e.stun);
    pair('浮空', both((e) => st.knockup(e, 1, 0)), (e) => e.airborne);
    pair('致盲', both((e) => st.blind(e, 1)), (e) => e.blindT);
    pair('减速', (a, b) => { for (const e of [a, b]) { e.fieldSlow = 0.4; e.fieldSlowT = 1; } tick(); }, (e) => 1 - e.slowMul);
    pair('寒冷减速', (a, b) => { for (const e of [a, b]) st.chill(e, 1); tick(); }, (e) => 1 - e.slowMul);
    pair('击退', both((e) => g.enemies.hitReact(e, p.x, p.y, 300)), (e) => Math.abs(e.kbX));
    pair('爆炸推人', both((e) => g.enemies.blastReact(e, p.x, p.y, 300)), (e) => Math.abs(e.kbX));
    // 吸力：两只各在一个黑洞的同一个位置
    const pull = (name, inst, open) => {
      const v = [];
      for (const n of [0, 50]) {
        g.enemies.releaseAll(); tick();
        const { x, y } = open(inst);
        const e = g.enemies.spawn('slime', x + 110, y, 1); // 黑球（57）外面：掉进黑球会另外锁住，两只就不好比了
        e.hp = e.maxHp = 1e9; e.speed = 0; g.enemies.setTenacity(e, n);
        const d0 = Math.hypot(e.x - x, e.y - y);
        tick(2);
        v.push(d0 - Math.hypot(e.x - x, e.y - y));
        const live = []; inst.pool.forEachActive((q) => live.push(q)); for (const q of live) inst.release(q);
      }
      res[name] = { t0: +v[0].toFixed(3), t50: +v[1].toFixed(3), k: +(v[1] / v[0]).toFixed(3) };
    };
    const hole = (w) => { w.spawn(0, p.x + 420, p.y); let b = null; w.pool.forEachActive((q) => { b = q; }); b.x = b.tx = p.x + 420; b.y = b.ty = p.y; w.open(b); b.vx = b.vy = 0; b.age = 1; return b; }; // age：外圈刚展开时是从小长到大的，直接看长好的
    pull('黑洞吸力', vo, hole);
    // 伤害不受韧性影响
    pair('伤害', both((e) => g.combat.damage(e, 1000, { small: true })), (e) => e.maxHp - e.hp);
    // 主动技：寒潮封界冻多久、疾风推多远
    const act = g.actives;
    pair('主动冰', () => act.castFrost(ACTIVE_SPECS.orbit), (e) => e.frozen);
    Object.defineProperty(act, 'cfg', { value: ACTIVE_SPECS.tornado, configurable: true });
    pair('主动风', () => { act.startGale(ACTIVE_SPECS.tornado); act.mvX = act.mvY = 0; act.updateGale(1 / 60); }, (e) => Math.abs(e.kbX), 90);
    delete act.cfg;
    return res;
  });
  for (const [k, v] of Object.entries(R.half)) A(v.t0 > 0 && Math.abs(v.k - (k === '伤害' ? 1 : 0.5)) < 0.06, `${k}：韧性 50 的${k === '伤害' ? '照样吃满' : '正好一半'} ${JSON.stringify(v)}`);
  A(Object.keys(R.half).length === 12, `控制都量到了 ${Object.keys(R.half)}`);

  // 3) 血条银边：同一帧里数每只怪画了几条
  R.bars = await page.evaluate(() => {
    const g = window.__ES.scene.getScene('Game'), p = g.player, E = g.enemies;
    E.releaseAll();
    const put = (type, i, elite) => { const e = E.spawn(type, p.x - 260 + (i % 4) * 170, p.y - 170 + (i >> 2) * 170, 1); e.speed = 0; e.behavior = null; e.hp = e.maxHp * 0.6; if (elite) { e.elite = true; E.setTenacity(e, 50); } return e; };
    const foes = ['slime', 'toad', 'beetle', 'riveter', 'gargoyle', 'shroom', 'bat', 'ironclad'].map((t, i) => put(t, i));
    const got = [], f = E.bars.fillRect;
    E.bars.fillRect = function (x, y, w, h) { got.push([x + w / 2, y]); return f.call(this, x, y, w, h); };
    E.drawBars();
    delete E.bars.fillRect;
    window.__ES.scene.getScene('Game').cameras.main.centerOn(p.x, p.y);
    const r = window.__ES.renderer; r.preRender(); window.__ES.scene.render(r); r.postRender();
    return foes.map((e) => ({ id: e.typeId, n: e.tenacity, bars: got.filter(([x, y]) => Math.abs(x - e.x) < 12 && y < e.y && y > e.y - e.radius - 20).length }));
  });
  await page.screenshot({ path: `${out}/tenacity-bars.png` });
  A(R.bars.every((b) => b.bars === (b.n >= 40 ? 3 : 2)), `韧性 40 以上才有银边 ${JSON.stringify(R.bars)}`);

  // 图鉴
  await page.evaluate(async () => {
    const { Codex } = await import('./src/systems/codex.js');
    for (const id of ['slime', 'beetle', 'gargoyle', 'golem']) Codex.discover('enemies', id);
    window.__ES.loop.wake();
    const s = window.__ES.scene; s.stop('Game'); s.start('Codex', { tab: 'enemies' });
  });
  await page.waitForFunction(() => window.__ES.scene.getScene('Codex')?.rows?.length, null, { timeout: 20000, polling: 60 });
  await page.waitForTimeout(400);
  R.codex = await page.evaluate(() => { const c = window.__ES.scene.getScene('Codex'); return { rows: c.all.map((r) => [r.title, r.sub]), out: c.layer.filter((o) => o.type === 'Text' && (o.getBounds().right > 700 || o.getBounds().x < 20)).map((o) => o.text) }; });
  await page.screenshot({ path: `${out}/tenacity-codex.png` });
  const row = (n) => (R.codex.rows.find((r) => r[0] === n) || [])[1] || '';
  A(row('史莱姆').startsWith('韧性 0') && row('甲壳虫').startsWith('韧性 40') && row('石像鬼').startsWith('韧性 60') && row('石巨人').startsWith('韧性 70'), `图鉴写着韧性 ${JSON.stringify(R.codex.rows.filter((r) => r[1]))}`);
  A(R.codex.rows.some((r) => r[0] === '？？？' && !r[1]) && !R.codex.out.length, `没打过的不写，字没出屏 ${R.codex.out}`);
} catch (e) { errs.push('TEST: ' + String(e.stack || e)); try { await page.screenshot({ path: `${out}/tenacity-error.png` }); } catch { /* 页面已经没了 */ } }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
process.exit(errs.length ? 1 : 0);
