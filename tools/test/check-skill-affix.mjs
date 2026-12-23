// 技能词缀（ES-AFFIX-01）：满级技能出词缀卡（每个技能一个，激光不出复制）→ 巨大化 / 蓄能只改这个技能看到的范围 / 伤害 / 冷却，
// 更新完换回玩家原来的属性；复制给还能多放的技能数量 +1（实际每次放出的个数），暗球走冷却（实际两轮间隔 ×0.8，单黑洞）；回响每 3 次命中追加一次 60%；
// 每屏最多一张词缀卡；融合卡提示词缀去留；不再出卡、重复 apply 无效；续局保留（旧快照没存复制方式也能恢复）；升级界面能显示。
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
  // 每屏最多一张词缀卡（Codex 12-21）：词缀卡很多时抽 60 次
  R.perScreen = await page.evaluate(() => {
    const u = window.__ES.scene.getScene('Game').upgrades;
    let max = 0, any = 0;
    for (let i = 0; i < 60; i++) { const n = u.choices(3).filter((c) => c.kind === 'affix').length; max = Math.max(max, n); if (n) any++; }
    return { max, any };
  });
  A(R.perScreen.max === 1 && R.perScreen.any > 0, `每屏最多一张词缀卡 ${JSON.stringify(R.perScreen)}`);
  // 复制卡说明按实际效果：旋风数量 +1
  R.copyDesc = await page.evaluate(() => window.__ES.scene.getScene('Game').upgrades.candidates().find((c) => c.kind === 'affix' && c.id === 'tornado' && c.affix === 'copy').desc);
  A(/数量 \+1/.test(R.copyDesc), `旋风复制卡说明 ${R.copyDesc}`);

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
    r.mode = w.owned.get('tornado').affix.mode;
    // 融合卡提示词缀去留：火焰旋风（主体旋风保留复制，材料火的巨大化消失）、暴风雨（合成新技能，两边都消失）
    const hint = (key) => { const c = u.candidates().find((x) => x.kind === 'fusion' && x.fusion.key === key); return c ? c.hint : null; };
    r.hints = { fw: hint('fire+wind'), ww: hint('water+wind') };
    return r;
  });
  const ap = R.apply;
  A(ap.giant === true && ap.copy === true && ap.charge === true && ap.echo === true, `四个词缀都能选 ${JSON.stringify(ap)}`);
  A(ap.count[1] === ap.count[0] + 1 && ap.mode === 'count', `复制：旋风数量 +1 ${JSON.stringify(ap)}`);
  A(ap.hints.fw && ap.hints.fw.includes('保留词缀「复制」') && ap.hints.fw.includes('材料词缀「巨大化」会消失') && ap.hints.ww && ap.hints.ww.includes('「复制」「蓄能」会消失'), `融合卡提示词缀去留 ${JSON.stringify(ap.hints)}`);
  // 复制的实际效果：场上没有旋风时放一次，数一次放出几个（Lv5 两个 → 三个）
  R.tornadoCast = await page.evaluate(async () => {
    const { ENEMIES } = await import('./src/config/enemies.js');
    const gs = window.__ES.scene.getScene('Game'), t = gs.weapons.owned.get('tornado');
    const type = Object.keys(ENEMIES).find((k) => !ENEMIES[k].boss);
    gs.player.takeDamage = () => false;
    for (let i = 0; i < 4; i++) { const e = gs.enemies.spawn(type, gs.player.x + 120 + i * 30, gs.player.y + 40, 50, 1); e.hp = e.maxHp = 1e9; }
    const t0 = performance.now();
    while (t.pool.size > 0 && performance.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 50));
    let got = null;
    const real = t.spawn.bind(t);
    t.spawn = (i, count, ...rest) => { if (got === null) got = count; return real(i, count, ...rest); };
    t.timer = 0;
    const t1 = performance.now();
    while (got === null && performance.now() - t1 < 4000) await new Promise((r) => setTimeout(r, 30));
    t.spawn = real;
    return { got, base: t.stats.count, maxPerCast: t.def.maxPerCast };
  });
  A(R.tornadoCast.got === Math.min(R.tornadoCast.base + 1, R.tornadoCast.maxPerCast) && R.tornadoCast.got > R.tornadoCast.base, `复制：旋风实际每次多放一个 ${JSON.stringify(R.tornadoCast)}`);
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
  A(near(st.seen.flame.area, (1 + (b.area - 1) * 0.6) * 1.3) && near(st.seen.flame.dmg, b.dmg) && near(st.seen.flame.cd, b.cd), `巨大化：范围 ×1.3 ${JSON.stringify(st)}`);
  A(near(st.seen.nova.dmg, b.dmg * 1.45) && near(st.seen.nova.cd, b.cd * 1.2) && near(st.seen.nova.area, 1 + (b.area - 1) * 0.6), `蓄能：伤害 ×1.45 冷却 ×1.2 ${JSON.stringify(st)}`);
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
    const mode = (snap.weapons.find((x) => x.id === 'tornado') || {}).affixMode;
    restore(gs, snap);
    const af = (id) => { const i = w.owned.get(id); return i && i.affix ? i.affix.id : null; };
    const r = { mode, flame: af('flame'), tornado: af('tornado'), nova: af('nova'), chain: af('chain'), count: w.owned.get('tornado').mod('countAdd', 0), warn: gs.restoreWarnings };
    // 旧快照（没有 affixMode）：按现在的规则重新定，旋风还能多放 → 数量
    for (const x of snap.weapons) delete x.affixMode;
    restore(gs, JSON.parse(JSON.stringify(snap)));
    r.oldMode = w.owned.get('tornado').affix.mode;
    r.oldCount = w.owned.get('tornado').mod('countAdd', 0);
    return r;
  });
  A(R.resume.mode === 'count' && R.resume.flame === 'giant' && R.resume.tornado === 'copy' && R.resume.nova === 'charge' && R.resume.chain === 'echo' && R.resume.count === ap.count[1] && !R.resume.warn.length, `续局保留词缀 ${JSON.stringify(R.resume)}`);
  A(R.resume.oldMode === 'count' && R.resume.oldCount === ap.count[1], `旧快照没存复制方式 ${JSON.stringify(R.resume)}`);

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

  // 8) 暗球复制（Codex 12-21 复现：数量 +1 无效）：走冷却，卡上写清楚；实际两轮间隔 ×0.8，场上始终一个黑洞；旧快照（当时存的是数量方式之前的版本，没有 affixMode）按冷却恢复
  await page.evaluate(() => { const sm = window.__ES.scene; for (const k of ['LevelUp', 'GameOver', 'Hud', 'Game']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k); sm.start('Menu'); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.waitForTimeout(150);
  await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1, true, 'voidorb'));
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.weapons.starter === 'voidorb' && g.run && g.run.time < 1; }, null, { timeout: 20000, polling: 100 });
  R.void = await page.evaluate(async () => {
    const { ENEMIES } = await import('./src/config/enemies.js');
    const gs = window.__ES.scene.getScene('Game'), u = gs.upgrades, w = gs.weapons;
    gs.spawner.update = () => {};
    for (let i = 0; i < 8; i++) { const c = u.candidates().find((x) => x.kind === 'weapon' && x.id === 'voidorb'); if (c) u.apply(c); }
    const card = u.candidates().find((x) => x.kind === 'affix' && x.id === 'voidorb' && x.affix === 'copy');
    if (!card) return { card: false };
    const v = w.owned.get('voidorb');
    const count0 = v.mod('countAdd', 0);
    u.apply(card);
    const r = { card: true, desc: card.desc, mode: v.affix.mode, cd: v.affix.cd, countAdd: [count0, v.mod('countAdd', 0)] };
    const type = Object.keys(ENEMIES).find((k) => !ENEMIES[k].boss);
    gs.player.takeDamage = () => false; // 打不死的怪会贴上来，量间隔期间玩家不掉血（死了游戏暂停就量不到）
    for (let i = 0; i < 5; i++) { const e = gs.enemies.spawn(type, gs.player.x + 150 + i * 20, gs.player.y + 30, 50, 1); e.hp = e.maxHp = 1e9; }
    // 实际间隔：黑洞消失那一帧 → 下一次发射（只在场上没有黑洞时倒计时）
    const gaps = [];
    let prev = v.pool.size, emptyAt = null, maxSize = 0;
    const fire = v.fire.bind(v), up = v.update.bind(v);
    v.fire = () => { const ok = fire(); if (ok && emptyAt !== null) { gaps.push(v.time - emptyAt); emptyAt = null; } return ok; };
    v.update = (dt) => { up(dt); const sz = v.pool.size; maxSize = Math.max(maxSize, sz); if (prev > 0 && sz === 0) emptyAt = v.time; prev = sz; };
    let ups = 0, fires = 0, fails = 0;
    const fire2 = v.fire, up2 = v.update;
    v.fire = () => { const ok = fire2(); if (ok) fires++; else fails++; return ok; };
    v.update = (dt) => { ups++; up2(dt); };
    const run0 = gs.run.time, t0 = performance.now();
    while (gaps.length < 2 && performance.now() - t0 < 60000) await new Promise((res) => setTimeout(res, 100));
    v.fire = fire; v.update = up;
    const sm = window.__ES.scene;
    r.diag = { ups, fires, fails, runDt: Math.round((gs.run.time - run0) * 10) / 10, size: v.pool.size, timer: v.timer, life: v.pool.active.map((b) => [b.flying, Math.round(b.life * 100) / 100]), scenes: sm.scenes.filter((x) => x.sys.isActive() || x.sys.isPaused()).map((x) => `${x.sys.settings.key}:${x.sys.settings.status}`).join(' ') };
    r.gaps = gaps.map((g) => Math.round(g * 1000) / 1000);
    r.expect = Math.round((v.mod('cdOverride', 0) || v.stats.cooldown) * gs.player.stats.cooldownMul * 0.8 * 1000) / 1000;
    r.maxSize = maxSize;
    r.alive = gs.player.alive;
    // 旧快照：复制没有 affixMode → 暗球按冷却恢复
    const { snapshot, restore } = await import('./src/systems/run-save.js');
    const snap = JSON.parse(JSON.stringify(snapshot(gs)));
    for (const x of snap.weapons) delete x.affixMode;
    restore(gs, snap);
    const v2 = w.owned.get('voidorb');
    r.restored = { mode: v2.affix && v2.affix.mode, cd: v2.affix && v2.affix.cd, countAdd: v2.mod('countAdd', 0), warn: gs.restoreWarnings };
    return r;
  });
  const vo = R.void;
  A(vo.card && vo.desc.includes('黑洞消失后等待时间 −20%') && vo.mode === 'cd' && Math.abs(vo.cd - 0.8) < 1e-9 && vo.countAdd[0] === vo.countAdd[1], `暗球复制走冷却 ${JSON.stringify(vo)}`);
  A(vo.gaps && vo.gaps.length >= 2 && vo.gaps.every((g) => g >= vo.expect - 0.02 && g <= vo.expect + 0.08) && vo.maxSize === 1, `暗球实际两轮间隔 ×0.8、单黑洞 ${JSON.stringify(vo)}`);
  A(vo.restored.mode === 'cd' && Math.abs(vo.restored.cd - 0.8) < 1e-9 && vo.restored.countAdd === vo.countAdd[0] && !vo.restored.warn.length, `暗球旧快照按冷却恢复 ${JSON.stringify(vo.restored)}`);
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
