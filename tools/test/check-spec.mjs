// 九元素普通专精（ES-SPEC-01，Codex 单系进化第一稿 docs/art/single-evolution-v1.md）回归：
//   候选：任何技能满级（含主角技能）→ 两张觉醒卡（甲 / 乙，ES-MAIN-01 12-24 起），和融合合成一张卡；卡上带本局放弃的融合配方
//   应用：只能一次；专精后退出融合候选（主体 / 材料都不行）；旧卡提交被拒；快照恢复
//   机制：九个技能各自的专精效果（直接调用技能方法，不依赖 CI 帧率）
//   界面：融合 / 专精组 → 专精卡 → 确认页（列出放弃的配方）→ 确认后生效
// 用法（CI：tools/test/ci.sh）：node check-spec.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M02
 * @feature ES-SPEC-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends M07/HudScene.updateSkills（T-019 角标）, M02/upgrades.specChoices applySpec, M07/LevelUpScene.openSpec, M08/run-save, M03/各技能专精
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
  report.logic = await page.evaluate(async () => {
    const { snapshot, restore } = await import('./src/systems/run-save.js');
    const { SPECS } = await import('./src/config/specs.js');
    const gs = window.__ES.scene.getScene('Game');
    gs.spawner.update = () => {};
    window.__open = gs.openLevelUp.bind(gs);
    gs.openLevelUp = () => {};
    const w = gs.weapons, u = gs.upgrades;
    gs.run.endless = true;
    w.owned.get('flame').level = 5; // 主角技能满级：和别的一样，融合或觉醒
    for (const id of ['chain', 'nova']) { w.add(id); w.owned.get(id).level = 5; }
    const cands = () => u.candidates();
    const r = {};
    let c = cands();
    r.specIds = c.filter((x) => x.kind === 'spec').map((x) => x.spec.key).sort();
    r.fusions = c.filter((x) => x.kind === 'fusion').length;
    r.chainForfeits = (c.find((x) => x.kind === 'spec' && x.id === 'chain') || {}).forfeits || [];
    let grouped = null;
    for (let i = 0; i < 20 && !grouped; i++) grouped = u.choices(3).find((x) => x.pairs);
    r.group = grouped ? { kinds: [...new Set(grouped.pairs.map((p) => p.kind))].sort(), name: grouped.name } : null;
    r.oneSlot = u.choices(3).filter((x) => x.kind === 'fusion' || x.kind === 'spec').length <= 1;
    // 应用专精
    const card = c.find((x) => x.kind === 'spec' && x.id === 'chain');
    r.apply = u.apply(card);
    r.chainSpec = w.owned.get('chain').spec && w.owned.get('chain').spec.name;
    c = cands();
    r.after = { fusions: c.filter((x) => x.kind === 'fusion').length, chain: c.some((x) => x.kind === 'fusion' && (x.id === 'chain' || x.material === 'chain')), specIds: c.filter((x) => x.kind === 'spec').map((x) => x.spec.key).sort() };
    r.applyAgain = u.apply(card);
    r.history = u.history.some((h) => h.kind === 'spec');
    r.targetsAdd = w.owned.get('chain').mod('targetsAdd', 0);
    // 快照
    const snap = snapshot(gs);
    w.owned.get('chain').spec = null; w.owned.get('chain').specMods = null;
    restore(gs, snap);
    const ch = gs.weapons.owned.get('chain');
    r.restored = !!(ch && ch.spec && ch.spec.name === SPECS.chain.name && ch.mod('forkCount', 0) === 2);
    r.restoredNova = !gs.weapons.owned.get('nova').spec;
    return r;
  });

  report.mech = await page.evaluate(async () => {
    const { SPECS } = await import('./src/config/specs.js');
    const gs = window.__ES.scene.getScene('Game');
    const w = gs.weapons;
    const p = gs.player;
    p.stats.maxHp = p.hp = 1e6;
    const give = (id) => { if (!w.owned.has(id)) w.add(id); const inst = w.owned.get(id); inst.level = 5; if (!inst.spec) inst.specWith(SPECS[id]); return inst; };
    const sp = (dx, dy) => { const e = gs.enemies.spawn('slime', p.x + dx, p.y + dy, 1e6); e.speed = 0; return e; };
    const r = {};
    gs.enemies.releaseAll && gs.enemies.releaseAll();
    // 电「余震」：一排 12 只，弹跳 7+2=9 跳后分叉打剩下的
    const ch = give('chain');
    const line = [];
    for (let i = 0; i < 12; i++) line.push(sp(60, 60 + i * 45)); // 竖着排，都在屏幕里（只打看得见的怪）
    gs.update(0, 33); // 生成的怪下一帧才进网格
    ch._hit.clear();
    const f0 = ch.forkHits || 0;
    ch.fire();
    r.chain = { forks: (ch.forkHits || 0) - f0, hit: ch._hit.size };
    gs.enemies.releaseAll && gs.enemies.releaseAll();
    // 冰「凝霜」：同一敌人第 3 次命中额外叠寒冷，1 秒内不重复
    const ob = give('orbit');
    const e1 = sp(300, -200);
    ob.time = 10;
    const chill0 = e1.chill || 0;
    ob.frostBranch(e1); ob.frostBranch(e1);
    const mid = e1.chill || 0;
    ob.frostBranch(e1);
    const third = e1.chill || 0;
    ob.frostBranch(e1); ob.frostBranch(e1); ob.frostBranch(e1); // 1 秒冷却内
    r.orbit = { chill0, mid, third, cooled: (e1.chill || 0) === third || e1.frozen > 0, extra: ob.frostExtra };
    // 火「焚潮」：连续 2.6 秒到满温 ×1.6，断火 1 秒掉 2 层
    const fl = w.owned.get('flame');
    fl.specMods = SPECS.flame.mods; // 起始技能本身不出专精卡，这里直接挂上专精层只测机制
    const e2 = sp(-300, -200);
    fl.time = 50;
    let m = fl.heat(e2);
    const first = m;
    for (let i = 0; i < 13; i++) { fl.time += 0.2; m = fl.heat(e2); }
    const hot = m;
    fl.time += 1.0;
    const cooled = fl.heat(e2);
    const e3 = sp(-300, 200);
    const other = fl.heat(e3);
    fl.specMods = null;
    r.flame = { first, hot, cooled, other };
    // 风「长风」：每个新敌人 +0.2 秒，最多 +1 秒，半径最多 ×1.25，同一敌人不重复
    const tn = give('tornado');
    const t = { caught: new Set(), extended: 0, life: 2, maxLife: 2, radius: 64, baseR: 64 };
    const es = [0, 1, 2, 3, 4, 5, 6].map((i) => ({ serial: 900000 + i }));
    tn.gust(t, es[0]); tn.gust(t, es[0]);
    const one = { life: t.life, ext: t.extended };
    for (const e of es) tn.gust(t, e);
    r.tornado = { one, life: t.life, maxLife: t.maxLife, ext: t.extended, radius: t.radius };
    // 暗「坍缩」：消失前收拢一次，Boss 除外
    const vo = give('voidorb');
    const e4 = sp(260, 0);
    const b = { x: p.x + 100, y: p.y };
    const d0 = Math.hypot(e4.x - b.x, e4.y - b.y);
    gs.update(0, 33);
    const d1 = Math.hypot(e4.x - b.x, e4.y - b.y);
    vo.tighten(b, 300); // 外圈 300、黑球 105：离 160 的怪在黑球外面，收拢一把往里进一截（黑球里的已经各就各位，不再动）
    const d2 = Math.hypot(e4.x - b.x, e4.y - b.y);
    r.voidorb = { d0, d1, d2, inner: vo.mod('innerPullMul', 1), tightens: vo.tightens };
    // 土「磐心」：被撞一次一层，最多三层（×0.92³），3 秒后逐层掉
    const gd = give('guard');
    p.taken = p.taken || { contact: 0, shot: 0, skill: 0, other: 0, hits: 0 };
    gd.updatePlates(0.016);
    const mul = [];
    for (let i = 0; i < 4; i++) { p.taken.contact += 5; gd.updatePlates(0.016); mul.push(+p.contactMul.toFixed(4)); }
    for (let i = 0; i < 26; i++) gd.updatePlates(0.16); // 4.16 秒没被撞
    r.guard = { mul, plates: gd.plateN, after: +p.contactMul.toFixed(4) };
    // 毒「深蚀」：新毒斑额外叠层，同一毒斑 / 0.5 秒内不重复，中毒时间 = 基础 + 1
    const tr = give('trail');
    const e5 = sp(-200, 0);
    tr.time = 20;
    tr.deepen(e5, { uid: 1, dmg: 10 });
    const s1 = e5.poison;
    tr.deepen(e5, { uid: 1, dmg: 10 });
    const s1b = e5.poison;
    tr.time += 0.2;
    tr.deepen(e5, { uid: 2, dmg: 10 });
    const s2gap = e5.poison;
    tr.time += 0.4;
    tr.deepen(e5, { uid: 3, dmg: 10 });
    r.trail = { s1, s1b, s2gap, s3: e5.poison, time: e5.poisonTime };
    // 水「叠浪」：最后一道波后补一道近浪
    const nv = give('nova');
    const n0 = nv.echoes || 0;
    nv.timer = 0;
    for (let i = 0; i < 90 && (nv.echoes || 0) === n0; i++) nv.update(0.05);
    r.nova = { echoes: (nv.echoes || 0) - n0 };
    // 光「灼星」：专注更快、满专注加伤，三枚金菱
    const L = give('laser');
    L.drawFocusGems(p.x, p.y, 1, 0, 220, 1, true);
    r.laser = { rate: +L.mod('rampRateMul', 1).toFixed(3), max: L.mod('rampMaxMul', 1), tail: L.mod('rampTail', 0), full: L.mod('focusFullMul', 1), gems: L.focusGems.filter((g) => g.visible).length };
    // 暗「坍缩」再用真的黑洞走一遍：出手 → 展开 → 消失前收拢，要真的拽到怪（上面的假黑洞只量拽多远，正式代码改了写法它不会知道）。
    // 放在最后；别的技能先停手，不然怪被潮汐、旋风推开，黑洞够不着
    gs.enemies.releaseAll && gs.enemies.releaseAll();
    const rest = [...w.owned.values()].filter((i) => i !== vo);
    for (const i of rest) i.update = () => {};
    for (let i = 0; i < 6; i++) sp(230 + (i % 3) * 22, (i >> 1) * 22 - 22);
    vo.tightens = vo.tightenPulled = 0;
    for (let i = 0; i < 500 && !vo.tightenPulled; i++) { gs.update(0, 33); }
    for (const i of rest) delete i.update;
    r.voidReal = { tightens: vo.tightens, pulled: vo.tightenPulled };
    return r;
  });

  // T-019：技能栏角标 —— 普通 Lv5 → 自动专精 / 主动专精 / 融合各不相同，续局一致，暂停页显示专精名
  report.hud = await page.evaluate(async () => {
    const gs = window.__ES.scene.getScene('Game');
    const hud = window.__ES.scene.getScene('Hud');
    const w = gs.weapons;
    for (const inst of w.owned.values()) { inst.spec = null; inst.specMods = null; }
    if (!w.owned.has('tornado')) w.add('tornado');
    const t = w.owned.get('tornado');
    t.level = 5;
    const slot = () => { hud.skillBar.update(gs); const o = hud.skillBar.slotOf('tornado') || {}; return { kind: o.kind, badge: o.badge, level: o.level }; }; // T-024A：底栏 SkillBar
    return { lv5: slot() };
  });
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${out}/hud-lv5.png` });
  Object.assign(report.hud, await page.evaluate(async () => {
    const { SPECS, ACTIVE_SPECS } = await import('./src/config/specs.js');
    const { snapshot, restore } = await import('./src/systems/run-save.js');
    const gs = window.__ES.scene.getScene('Game');
    const hud = window.__ES.scene.getScene('Hud');
    const w = gs.weapons;
    const t = w.owned.get('tornado');
    const slot = () => { hud.skillBar.update(gs); const o = hud.skillBar.slotOf('tornado') || {}; return { kind: o.kind, badge: o.badge, level: o.level }; }; // T-024A：底栏 SkillBar
    const r = {};
    t.specWith(SPECS.tornado);
    r.spec = slot();
    const snap = snapshot(gs);
    t.spec = null; t.specMods = null;
    r.cleared = slot();
    restore(gs, snap);
    r.restored = slot();
    const t2 = w.owned.get('tornado');
    t2.spec = null; t2.specMods = null;
    t2.specWith(ACTIVE_SPECS.tornado);
    r.active = slot();
    t2.spec = null; t2.specMods = null;
    t2.specWith(SPECS.tornado); // 截图用：自动专精
    return r;
  }));
  await page.waitForTimeout(150);
  await page.screenshot({ path: `${out}/hud-spec.png` });
  report.hud.pause = await page.evaluate(async () => {
    const gs = window.__ES.scene.getScene('Game');
    gs.scene.pause();
    gs.scene.launch('Pause');
    const ps = window.__ES.scene.getScene('Pause');
    for (let i = 0; i < 150 && !(ps.sys.isActive() && ps.detail); i++) await new Promise((res) => setTimeout(res, 100)); // 慢的机器要隔好几帧才建好，等真的建好
    ps.select('tornado'); // T-032：点开旋风那一格
    const texts = ps.children.list.filter((o) => o.type === 'Text').map((o) => o.text);
    return texts.some((x) => x.includes('觉醒 · 长风'));
  });
  await page.screenshot({ path: `${out}/pause-spec.png` });
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    window.__ES.scene.getScene('Pause').scene.stop();
    gs.scene.resume();
    const t = gs.weapons.owned.get('tornado'); t.spec = null; t.specMods = null;
  });

  // 界面：专精确认页
  await page.evaluate(async () => {
    const gs = window.__ES.scene.getScene('Game');
    const w = gs.weapons;
    for (const id of ['guard']) { if (!w.owned.has(id)) w.add(id); }
    for (const inst of w.owned.values()) { inst.spec = null; inst.specMods = null; } // D16 专精名额：先清掉机制测试挂上的专精
    const g = w.owned.get('guard'); g.spec = null; g.specMods = null; g.level = 5;
    gs.xp.pending = 1;
    window.__open();
  });
  await page.waitForFunction(() => window.__ES.scene.getScene('LevelUp')?.sys.isActive(), null, { timeout: 30000 });
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s.time.now - s.openedAt > 450; }, null, { timeout: 20000 });
  report.ui = await page.evaluate(() => {
    const s = window.__ES.scene.getScene('LevelUp');
    const gs = window.__ES.scene.getScene('Game');
    const u = gs.upgrades;
    // 保证有一张融合 / 专精组卡
    let g = s.choices.find((c) => c.pairs);
    if (!g) {
      const all = u.candidates().filter((c) => c.kind === 'spec' || c.kind === 'fusion');
      g = u.groupFusion(all);
      s.choices = [g, ...s.choices.slice(1)];
    }
    s.choose(g);
    const spec = g.pairs.find((c) => c.kind === 'spec' && c.id === 'guard');
    if (!spec) return { noSpec: true, kinds: g.pairs.map((c) => c.kind + ':' + c.id) };
    s.openSpec(spec);
    const sh = s.sheet || {};
    return { kind: sh.kind, ok: sh.ok, desc: sh.desc, after: sh.after, specCard: s.specCard === spec, forfeits: spec.forfeits };
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/spec-confirm.png` });
  report.ui.confirm = await page.evaluate(() => {
    const s = window.__ES.scene.getScene('LevelUp');
    if (!s.specCard) return null;
    s.confirm(s.specCard);
    const g = window.__ES.scene.getScene('Game').weapons.owned.get('guard');
    return { spec: g.spec && g.spec.name };
  });
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const L = report.logic || {};
A(L.specIds && L.specIds.join() === 'chain,chain.b,flame,flame.b,nova,nova.b', 'logic: 三个满级技能（含主角）各出甲乙两张觉醒卡');
A(L.fusions >= 1, 'logic: 融合候选照常');
A(L.chainForfeits && L.chainForfeits.length >= 1, 'logic: 专精卡列出放弃的融合配方');
A(L.group && L.group.kinds.join() === 'fusion,spec' && L.oneSlot, 'logic: 融合和专精合成一张卡、只占一个候选位');
A(L.apply !== false && L.chainSpec, 'logic: 专精生效');
A(L.after && L.after.fusions >= 1 && !L.after.chain && L.after.specIds.join() === 'flame,flame.b,nova,nova.b', 'logic: 觉醒后退出融合候选，不再出觉醒卡');
A(L.applyAgain === false, 'logic: 不能专精两次');
A(L.history && L.targetsAdd === 2, 'logic: 构筑路径记一笔，mods 生效');
A(L.restored && L.restoredNova, 'logic: 专精进快照，未专精的不变');
const M = report.mech || {};
A(M.chain && M.chain.forks === 2, 'chain: 末跳分叉打 2 个新目标');
A(M.orbit && M.orbit.mid === M.orbit.chill0 && M.orbit.third === M.orbit.chill0 + 1 && M.orbit.extra === 1 && M.orbit.cooled, 'orbit: 第 3 次命中额外叠寒冷，1 秒内不重复');
A(M.flame && M.flame.first === 1 && Math.abs(M.flame.hot - 1.6) < 1e-6 && Math.abs(M.flame.cooled - 1.3) < 1e-6 && M.flame.other === 1, 'flame: 升温到 ×1.6，断火 1 秒降两层，敌人分别计时');
A(M.tornado && Math.abs(M.tornado.one.ext - 0.2) < 1e-6 && Math.abs(M.tornado.ext - 1) < 1e-6 && Math.abs(M.tornado.radius - 80) < 1e-6 && Math.abs(M.tornado.life - 3) < 1e-6, 'tornado: 新敌人续时、上限 1 秒、半径 ×1.25、同一敌人不重复');
A(M.voidorb && M.voidorb.d1 - M.voidorb.d2 > 12 && M.voidorb.inner === 1.35 && M.voidorb.tightens === 1, 'voidorb: 收拢一次、内圈吸力 ×1.35');
A(M.voidReal && M.voidReal.pulled > 0, `voidorb: 真的放一个，消失前收拢拽到怪 ${JSON.stringify(M.voidReal)}`);
A(M.guard && M.guard.mul.join() === '0.92,0.8464,0.7787,0.7787' && M.guard.plates < 3, 'guard: 三层岩甲 ×0.92³，3 秒后逐层消退');
A(M.trail && M.trail.s1 === 1 && M.trail.s1b === 1 && M.trail.s2gap === 1 && M.trail.s3 === 2 && Math.abs(M.trail.time - 5) < 1e-6, 'trail: 新毒斑额外叠层、间隔 0.5 秒、中毒多 1 秒');
A(M.nova && M.nova.echoes >= 1, 'nova: 最后一道波后补近浪');
A(M.laser && M.laser.rate === 1.429 && M.laser.max === 1.5 && M.laser.tail === 0.15 && M.laser.full === 1 && M.laser.gems === 3, `laser: 灼星（T-083）第 7 秒 6 倍、之后每秒 +0.15、不再 ×1.25、三枚金菱 ${JSON.stringify(M.laser)}`);
const H = report.hud || {};
A(H.lv5 && H.lv5.kind === 'max' && H.lv5.badge === 'level' && H.lv5.level === 5 && H.spec && H.spec.kind === 'spec' && H.spec.badge === 'gold', 'T-019 / T-024A: Lv5（满级框 + 等级 5）转自动专精后底栏立即变金冠');
A(H.cleared && H.cleared.kind === 'max' && H.restored && H.restored.kind === 'spec', 'T-019: 续局（快照恢复）后底栏一致');
A(H.active && H.active.kind === 'active' && H.active.badge === 'cyan', 'T-019 / T-024A: 主动专精是青冠');
A(H.pause === true, 'T-019: 暂停页显示专精名');
const U = report.ui || {};
A(U.kind === 'inspect' && U.ok === '确认觉醒' && U.specCard && /觉醒名额/.test(U.desc) && (U.after || []).some((t) => /放弃|不放弃/.test(t)), 'ui: 专精详情写名额、放弃的配方，确认按钮「确认专精」');
A(U.confirm && U.confirm.spec, 'ui: 确认后专精生效');
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
await browser.close();
