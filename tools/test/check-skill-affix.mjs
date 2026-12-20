// 技能词缀（ES-AFFIX-01）：满级技能出词缀卡（每个技能一个，激光不出复制）→ 巨大化 / 蓄能只改这个技能看到的范围 / 伤害 / 冷却，
// 更新完换回玩家原来的属性；复制给能多放的技能数量 +1；回响每 3 次命中追加一次 60%；不再出卡、重复 apply 无效；续局保留；升级界面能显示。
// 用法（CI：tools/test/ci.sh）：node check-skill-affix.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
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
  await page.evaluate(async () => { const { Energy } = await import('./src/systems/energy.js'); Energy.canStart = () => true; });
  await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1, true, 'laser'));
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.weapons.starter === 'laser' && g.run && g.run.time < 1; }, null, { timeout: 20000, polling: 100 });

  // 1) 学满几个技能，看词缀卡
  R.cards = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game'), u = gs.upgrades;
    gs.spawner.update = () => {};
    const pick = (id) => { const c = u.candidates().find((x) => x.kind === 'weapon' && x.id === id); return c ? u.apply(c) !== false : false; };
    const before = u.candidates().filter((c) => c.kind === 'affix').length;
    for (let i = 0; i < 8; i++) for (const id of ['laser', 'tornado', 'flame', 'nova', 'chain']) pick(id);
    const list = u.candidates().filter((c) => c.kind === 'affix');
    const by = {};
    for (const c of list) (by[c.id] = by[c.id] || []).push(c.affix);
    const w = 0;
    return { before, by, keys: list.slice(0, 2).map((c) => u.constructor.keyOf(c)), weight: list.filter((c) => c.id === 'flame').reduce((s, c) => s + c.weight, w), levels: Object.fromEntries([...gs.weapons.owned].map(([k, i]) => [k, i.level])) };
  });
  const by = R.cards.by;
  A(R.cards.before === 0, `没满级不出词缀卡 ${JSON.stringify(R.cards)}`);
  A(by.flame && by.flame.length === 4 && by.tornado && by.tornado.length === 4, `满级技能各 4 张词缀卡 ${JSON.stringify(by)}`);
  A(by.laser && by.laser.length === 3 && !by.laser.includes('copy'), `激光不出复制 ${JSON.stringify(by)}`);
  A(Math.abs(R.cards.weight - 1.5) < 1e-9 && R.cards.keys.every((k) => /^affix:/.test(k)), `权重 / 键 ${JSON.stringify(R.cards)}`);

  // 2) 巨大化（火）、复制（旋风）、蓄能（水）、回响（电）
  R.apply = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game'), u = gs.upgrades, w = gs.weapons;
    const take = (id, a) => { const c = u.candidates().find((x) => x.kind === 'affix' && x.id === id && x.affix === a); return c ? u.apply(c) !== false : 'no card'; };
    const count0 = w.owned.get('tornado').mod('countAdd', 0);
    const r = { giant: take('flame', 'giant'), copy: take('tornado', 'copy'), charge: take('nova', 'charge'), echo: take('chain', 'echo') };
    r.count = [count0, w.owned.get('tornado').mod('countAdd', 0)];
    r.again = take('flame', 'charge');
    r.forced = u.apply({ kind: 'affix', id: 'flame', affix: 'echo' });
    r.left = u.candidates().filter((c) => c.kind === 'affix').map((c) => c.id);
    r.flame = w.owned.get('flame').affix && w.owned.get('flame').affix.id;
    return r;
  });
  const ap = R.apply;
  A(ap.giant === true && ap.copy === true && ap.charge === true && ap.echo === true, `四个词缀都能选 ${JSON.stringify(ap)}`);
  A(ap.count[1] === ap.count[0] + 1, `复制：旋风数量 +1 ${JSON.stringify(ap.count)}`);
  A(ap.again === 'no card' && ap.forced === false && ap.flame === 'giant' && !ap.left.some((id) => ['flame', 'tornado', 'nova', 'chain'].includes(id)), `每个技能只能一个词缀 ${JSON.stringify(ap)}`);

  // 3) 更新期间这个技能看到的属性带倍率，更新完换回原来的对象；别的技能不受影响
  R.stats = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game'), w = gs.weapons, p = gs.player;
    const seen = {};
    for (const id of ['flame', 'nova', 'chain', 'laser']) {
      const inst = w.owned.get(id), orig = inst.update.bind(inst);
      inst.update = (dt) => { const s = p.stats; seen[id] = { area: s.areaMul, dmg: s.damageMul, cd: s.cooldownMul }; return orig(dt); };
    }
    const base = p.stats;
    w.update(0.016);
    const same = p.stats === base;
    return { seen, base: { area: base.areaMul, dmg: base.damageMul, cd: base.cooldownMul }, same };
  });
  const st = R.stats, b = st.base, near = (x, y) => Math.abs(x - y) < 1e-9;
  A(st.same, '更新完玩家属性换回原对象');
  A(near(st.seen.flame.area, b.area * 1.3) && near(st.seen.flame.dmg, b.dmg) && near(st.seen.flame.cd, b.cd), `巨大化：范围 ×1.3 ${JSON.stringify(st)}`);
  A(near(st.seen.nova.dmg, b.dmg * 1.45) && near(st.seen.nova.cd, b.cd * 1.2) && near(st.seen.nova.area, b.area), `蓄能：伤害 ×1.45 冷却 ×1.2 ${JSON.stringify(st)}`);
  A(near(st.seen.laser.area, b.area) && near(st.seen.laser.dmg, b.dmg) && near(st.seen.chain.area, b.area), `没有倍率词缀的技能不变 ${JSON.stringify(st)}`);

  // 4) 回响：直接打 6 下 → combat.hit 8 次，追加的两次是 60%、不叠元素效果
  R.echo = await page.evaluate(async () => {
    const { ENEMIES } = await import('./src/config/enemies.js');
    const gs = window.__ES.scene.getScene('Game'), c = gs.weapons.owned.get('chain');
    const type = Object.keys(ENEMIES).find((k) => !ENEMIES[k].boss);
    const e = gs.enemies.spawn(type, gs.player.x + 300, gs.player.y, 50, 1);
    e.hp = e.maxHp = 1e9;
    const calls = [], real = gs.combat.hit.bind(gs.combat);
    gs.combat.hit = (en, amt, o) => { calls.push({ amt: Math.round(amt * 1000) / 1000, noTrait: !!o.noTrait }); return real(en, amt, o); };
    c.echoN = 0;
    for (let i = 0; i < 6; i++) c.hit(e, 10, gs.player.x, gs.player.y, 0);
    gs.combat.hit = real;
    return calls;
  });
  const ec = R.echo, echoes = ec.filter((c) => c.noTrait);
  A(ec.length === 8 && echoes.length === 2 && near(echoes[0].amt, ec[0].amt * 0.6), `回响：每 3 次追加一次 60% ${JSON.stringify(ec)}`);

  // 5) 续局保留
  R.resume = await page.evaluate(async () => {
    const { snapshot, restore } = await import('./src/systems/run-save.js');
    const gs = window.__ES.scene.getScene('Game'), w = gs.weapons;
    const snap = JSON.parse(JSON.stringify(snapshot(gs)));
    restore(gs, snap);
    const af = (id) => { const i = w.owned.get(id); return i && i.affix ? i.affix.id : null; };
    return { flame: af('flame'), tornado: af('tornado'), nova: af('nova'), chain: af('chain'), count: w.owned.get('tornado').mod('countAdd', 0), warn: gs.restoreWarnings };
  });
  A(R.resume.flame === 'giant' && R.resume.tornado === 'copy' && R.resume.nova === 'charge' && R.resume.chain === 'echo' && R.resume.count === ap.count[1] && !R.resume.warn.length, `续局保留词缀 ${JSON.stringify(R.resume)}`);

  // 6) 正常跑几秒不报错（倍率换进换出）
  await page.waitForTimeout(1500);

  // 7) 升级界面：词缀卡带「词缀」标签
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game'), u = gs.upgrades;
    u.choices = () => u.candidates().filter((c) => c.kind === 'affix').slice(0, 3);
    gs.xp.pending = 1;
  });
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s && s.sys.isActive() && s.cardLayer && s.cardLayer.length; }, null, { timeout: 8000, polling: 50 });
  await page.waitForTimeout(300);
  R.ui = await page.evaluate(() => {
    const s = window.__ES.scene.getScene('LevelUp');
    const texts = [];
    const walk = (list) => { for (const o of list) { if (o.type === 'Text') texts.push(o.text); if (o.list) walk(o.list); } };
    walk(s.children.list);
    return { kinds: s.choices.map((c) => c.kind), tag: texts.filter((t) => t === '词缀').length };
  });
  await page.screenshot({ path: `${out}/skill-affix-levelup.png` });
  A(R.ui.kinds.length && R.ui.kinds.every((k) => k === 'affix') && R.ui.tag === R.ui.kinds.length, `升级界面词缀卡 ${JSON.stringify(R.ui)}`);
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
