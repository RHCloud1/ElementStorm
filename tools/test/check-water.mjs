// 首批融合试映接入回归（Codex docs/art/fusion-review-01.md T-007～T-010）+ 试映特效移植不报错：
//   T-007：每道浪每只敌人只结算一次 → 满级近靶每轮普通 3 次、专精 4 次（30 / 60 帧一致）
//   T-008：倍率 100 / 130 / 170（专精近浪 100）；Lv1 单浪 100 → 下一轮 130 → 再下一轮 100
//   T-016：没被三道普通水波叠满的敌人，近浪只打 50%
//   T-028：四次升级候选的「伤害 +N」和武器表实际差值一致（+3 / +4 / +5），水波数不变
//   T-010 蚀潮：生成毒潭（每轮 ≤ 4）、旧潭炸成毒浪、敌人中毒 + 潮湿、同一目标 0.5 秒内最多一次
//   T-009 极寒奇点：黑洞展开时吸走 390 内的敌方子弹、外面的不吸；视界里待够 1.1 秒冻住
//   画面：九个技能（含专精）+ 两个新融合跑几帧，ElementArt / fx-ports 不报错
// 用法（CI：tools/test/ci.sh）：node check-water.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M03
 * @feature ES-WATER-02.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends M03/nova.surgeHit updateTide, M03/voidorb.updateFrostHole, M06/fx-ports
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const report = {};
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
  await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1, true, 'flame'));
  await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive() && window.__ES.scene.getScene('Game').weapons, null, { timeout: 20000 });
  report.surge = await page.evaluate(async () => {
    const { SPECS } = await import('./src/config/specs.js');
    const gs = window.__ES.scene.getScene('Game');
    gs.spawner.update = () => {};
    gs.openLevelUp = () => {};
    const w = gs.weapons, p = gs.player;
    p.stats.maxHp = p.hp = 1e9;
    w.owned.get('flame').update = () => {};
    const sp = (dx, dy) => { const e = gs.enemies.spawn('slime', p.x + dx, p.y + dy, 1); e.hp = e.maxHp = 1e9; e.speed = 0; e.kbResist = 1; return e; };
    // 一轮：从施放开始推进 seconds 秒，返回近靶的命中倍率序列
    const round = (nova, target, hz, seconds) => {
      const base = nova.stats.damage * p.stats.damageMul;
      const seq = [];
      const orig = nova.hit.bind(nova);
      nova.hit = (e, amount, ...rest) => { if (e === target) seq.push(Math.round((amount / base) * 100)); return orig(e, amount, ...rest); };
      nova.timer = 0; nova.queue = 0; nova.echoT = 0;
      for (let t = 0; t < seconds; t += 1 / hz) nova.update(1 / hz);
      nova.hit = orig;
      return seq;
    };
    const r = {};
    w.add('nova');
    const nova = w.owned.get('nova');
    nova.level = 5;
    gs.enemies.releaseAll();
    const e = sp(100, 0);
    gs.update(0, 33);
    r.l5_30 = round(nova, e, 30, 1.7);
    r.l5_60 = round(nova, e, 60, 1.7);
    nova.specWith(SPECS.nova);
    r.spec30 = round(nova, e, 30, 1.75);
    r.spec60 = round(nova, e, 60, 1.75);
    // T-016：未叠满 → 近浪 50。目标先站在所有水波外，等三道普通水波都消失、近浪还没扩到它时再走进近浪范围
    r.unstacked = (() => {
      const base = nova.stats.damage * p.stats.damageMul;
      const seq = [];
      const orig = nova.hit.bind(nova);
      nova.hit = (t, amount, ...rest) => { if (t === e) seq.push(Math.round((amount / base) * 100)); return orig(t, amount, ...rest); };
      e.x = p.x + 600; e.y = p.y; gs.enemies.update(0);
      nova.timer = 0; nova.queue = 0; nova.echoT = 0;
      let moved = false;
      for (let t = 0; t < 1.75; t += 1 / 30) {
        nova.update(1 / 30);
        if (moved) continue;
        let normal = 0, echoR = -1, echoMax = 0;
        nova.pool.forEachActive((w) => { if (w.echo) { const k = Math.min(1, w.t / nova.def.expandTime); echoR = w.maxR * (1 - (1 - k) * (1 - k)); echoMax = w.maxR; } else normal++; });
        // 放到近浪外缘内侧（0.9 × 近浪半径）：普通浪都消失了、近浪还没扩到那里
        const D = echoMax * 0.9;
        if (normal === 0 && echoR >= 0 && echoR < D - 40) { e.x = p.x + D; e.y = p.y; gs.enemies.update(0); moved = true; }
      }
      nova.hit = orig;
      e.x = p.x + 100; e.y = p.y; gs.enemies.update(0);
      return { seq, moved };
    })();
    nova.spec = null; nova.specMods = null;
    // T-028：四次升级候选的说明「伤害 +N」和实际基础伤害差一致
    {
      const { WEAPONS } = await import('./src/config/weapons.js');
      const lv = WEAPONS.nova.pureLevels;
      r.texts = [];
      for (let k = 1; k <= 4; k++) {
        nova.level = k;
        const card = gs.upgrades.candidates().find((c) => c.kind === 'weapon' && c.id === 'nova');
        const m = card && /伤害 \+(\d+)(?![\d%])/.exec(card.desc);
        r.texts.push({ to: k + 1, desc: card && card.desc, said: m ? +m[1] : null, real: lv[k].damage - lv[k - 1].damage, waves: lv[k].waves });
      }
      nova.level = 5;
    }
    // Lv1 单浪：连续三轮
    nova.level = 1;
    const single = [];
    for (let i = 0; i < 3; i++) single.push(...round(nova, e, 30, nova.stats.cooldown - 0.05)); // 少于一轮冷却：每次只跑一轮
    r.single = single;
    nova.level = 5;
    r.mark = e.surgeMark > 0;
    return r;
  });

  report.tide = await page.evaluate(async () => {
    const { PAIRS } = await import('./src/config/fusions.js');
    const gs = window.__ES.scene.getScene('Game');
    const w = gs.weapons, p = gs.player;
    gs.enemies.releaseAll();
    w.add('trail'); w.owned.get('trail').level = 5;
    const pair = PAIRS.find((x) => x.key === 'poison+water');
    w.fuse('nova', 'trail', pair);
    const nova = w.owned.get('nova');
    const foes = [];
    for (let i = 0; i < 14; i++) { const a = i * 2.4, d = 120 + (i % 5) * 26; const e = gs.enemies.spawn('slime', p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, 1); e.hp = e.maxHp = 1e9; e.speed = 0; e.kbResist = 1; foes.push(e); }
    gs.update(0, 33);
    const hitsAt = new Map();
    let tooFast = 0;
    const orig = nova.hit.bind(nova);
    nova.hit = (e, ...rest) => { const last = hitsAt.get(e.serial); if (last !== undefined && nova.time - last < 0.5 - 1e-6) tooFast++; hitsAt.set(e.serial, nova.time); return orig(e, ...rest); };
    nova.timer = 0;
    let maxPools = 0;
    for (let t = 0; t < 5.2; t += 1 / 30) { nova.update(1 / 30); maxPools = Math.max(maxPools, (nova.tidePools || []).filter((q) => !q.spent).length); }
    nova.hit = orig;
    for (let i = 0; i < 6; i++) gs.update(0, 33); // 画面
    return {
      name: nova.fusion && nova.fusion.name, pools: nova.tidePoolCount || 0, jets: nova.tideJetCount || 0, maxPools,
      poisoned: foes.filter((e) => e.poison > 0).length, wet: foes.filter((e) => e.wet > 0).length, tooFast,
    };
  });

  report.darkIce = await page.evaluate(async () => {
    const { PAIRS } = await import('./src/config/fusions.js');
    const gs = window.__ES.scene.getScene('Game');
    const w = gs.weapons, p = gs.player;
    gs.enemies.releaseAll();
    for (const s of gs.behaviors.shots) { s.life = 0; s.glow.setVisible(false); s.core.setVisible(false); }
    for (const id of ['voidorb', 'orbit']) { if (!w.owned.has(id)) w.add(id); w.owned.get(id).level = 5; }
    w.fuse('voidorb', 'orbit', PAIRS.find((x) => x.key === 'ice+void'));
    const vo = w.owned.get('voidorb');
    const e = gs.enemies.spawn('slime', p.x + 180, p.y, 1); e.hp = e.maxHp = 1e9; e.speed = 0; e.kbResist = 1;
    gs.update(0, 33);
    vo.timer = 0;
    let open = null;
    for (let i = 0; i < 120 && !open; i++) { vo.update(1 / 30); vo.pool.forEachActive((b) => { if (!b.flying) open = b; }); }
    if (!open) return { noHole: true };
    const free = () => gs.behaviors.shots.find((q) => !(q.life > 0));
    const mk = (dx, dy) => { const q = free(); q.x = open.x + dx; q.y = open.y + dy; q.vx = 0; q.vy = 0; q.life = 3; q.damage = 1; q.radius = 8; q.glow.setVisible(true); q.core.setVisible(true); return q; };
    const a0 = vo.absorbedShots || 0;
    const inside = mk(300, 0), outside = mk(0, 460);
    vo.update(1 / 30);
    const r = { name: vo.fusion.name, insideGone: !(inside.life > 0), outsideAlive: outside.life > 0, absorbed: (vo.absorbedShots || 0) - a0, horizon: Math.round(open.r * vo.def.horizon) };
    outside.life = 0; outside.glow.setVisible(false); outside.core.setVisible(false);
    // 冻结：把敌人放进视界，推进 1.25 秒
    e.x = open.x + 20; e.y = open.y;
    gs.enemies.grid && gs.update(0, 33);
    for (let t = 0; t < 1.25 && open.life > 0; t += 1 / 30) vo.update(1 / 30);
    r.frozen = e.frozen > 0;
    r.trails = (vo.frostTrails || []).length;
    for (let i = 0; i < 6; i++) gs.update(0, 33);
    return r;
  });

  // 画面：其余技能都带专精跑几帧（fx-ports 的冰阵 / 暗 / 风 / 土 / 毒 / 水分支）
  report.draw = await page.evaluate(async () => {
    const { SPECS } = await import('./src/config/specs.js');
    const gs = window.__ES.scene.getScene('Game');
    const w = gs.weapons, p = gs.player;
    for (const id of ['tornado', 'guard', 'trail', 'laser', 'chain']) { if (!w.owned.has(id)) w.add(id); const inst = w.owned.get(id); inst.level = 5; if (!inst.spec && !inst.fusion) inst.specWith(SPECS[id]); }
    for (let i = 0; i < 4; i++) { const e = gs.enemies.spawn('slime', p.x + 60 + i * 30, p.y + 40, 1); e.hp = e.maxHp = 1e9; }
    p.taken = p.taken || { contact: 0, shot: 0, skill: 0, other: 0, hits: 0 };
    p.taken.contact += 5;
    for (let i = 0; i < 20; i++) gs.update(0, 33);
    return { owned: [...w.owned.keys()].join(','), frames: 20 };
  });
  await page.screenshot({ path: `${out}/fx-ports.png` });
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const S = report.surge || {};
const j = (a) => (a || []).join(',');
A(j(S.l5_30) === '100,130,170' && j(S.l5_60) === '100,130,170', 'T-007/T-008: 满级近靶每轮 3 次，100 / 130 / 170（30 / 60 帧）');
A(j(S.spec30) === '100,130,170,100' && j(S.spec60) === '100,130,170,100', 'T-007/T-008: 专精每轮 4 次，近浪 100');
A(j(S.single) === '100,130,100', 'T-008: Lv1 单浪 100 → 130 → 100');
A(S.texts && S.texts.length === 4 && S.texts.every((t) => t.said === null || t.said === t.real) && S.texts.filter((t) => t.said !== null).map((t) => t.said).join() === '3,4,5' && S.texts.map((t) => t.waves).join() === '1,2,2,3', `T-028: 潮汐环升级说明 +3 / +4 / +5 与实际一致，水波数不变：${JSON.stringify(S.texts)}`);
A(S.unstacked && S.unstacked.moved && j(S.unstacked.seq) === '50', 'T-016: 未被三道水波叠满时近浪只打 50%');
const T = report.tide || {};
A(T.name === '蚀潮' && T.pools >= 1 && T.maxPools <= 4 && T.jets >= 1, 'T-010: 蚀潮生成毒潭（≤ 4）并炸成毒浪');
A(T.poisoned >= 3 && T.wet >= 3 && T.tooFast === 0, 'T-010: 中毒 + 潮湿，同一目标 0.5 秒内最多一次');
const D = report.darkIce || {};
A(D.name === '极寒奇点' && D.insideGone && D.outsideAlive && D.absorbed === 1, 'T-009: 展开时吸走 390 内的子弹，外面的不吸');
A(D.horizon === 180 && D.frozen, 'T-009: 视界 180，待够 1.1 秒冻住');
A(report.draw && report.draw.frames === 20, 'draw: 带专精的技能画面跑完');
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
