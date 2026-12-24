// 研修 Lv11～15 元素特性（Codex D19 §B，docs/design-review-d19.md）：每组单独验证后开放。
//   T-043 水 基础潮湿维持 / 冰 寒冷层保留时间，每级 +2%（Lv15：4 → 4.4 秒、3 → 3.3 秒）
//   研修页：Lv10 结晶不够 → 第二次突破不扣任何东西；突破后 Lv11 倍率 1.02、金币不够不扣结晶；Lv15 倍率 1.10、最终突破仍禁用
//   局内（Lv10 / 11 / 15 各开一局，跑实际技能）：
//     水：潮汐环命中的潮湿时长；蚀潮（水毒融合，保留潮湿）一次；冰潮环寒潮范围内 / 外；反例：浸透（显式 6 秒）不变、火焰命中不挂潮湿
//     冰：霜棱环命中的寒冷保留时间；3 次命中冻结、冻结时长不变；毒冰棱（融合保留寒冷）一次；反例：潮汐环命中不挂寒冷
//   T-044 电 相邻跳跃距离每级 +1.5%（Lv15 +7.5%）/ 风 主旋风半径每级 +1%（Lv15 +5%）
//     电：连锁闪电下一跳（bounceRange）边界内外；首跳射程不变；冰链（融合，连锁宿主）同一倍率只乘一次；元素电弧（traits.arc）边界内外
//     风：主旋风半径 ×1.05、光环画面跟判定同一个半径；暴雪旋风（融合）同样只乘一次；反例：子旋风半径、移动速度不变
//   T-045 土 特性眩晕基础时长每级 +1%（0.5 → 0.525，再加技能等级段、乘韧性）/ 毒 基础中毒持续每级 +2%（4 → 4.4）
//     土：岩盾命中眩晕；精英韧性照乘；磐石射线（光土融合）一次；免疫的首领照旧抵抗；反例：雷岩柱等自带眩晕不变（不测，代码不经过）
//     毒：毒沼命中中毒时长；蚀潮（水毒）一次；深蚀额外延时另加（4×倍率 + 1）；层数上限 10 不变
//   T-046 光 激光第一道主光束直击精英 / 首领每级 +1%（Lv15 +5%）/ 暗 黑洞牵引普通小怪每级 +1.5%（Lv15 +7.5%）
//     光：直击小怪不变、精英 ×1.05、又是精英又是首领也只 ×1.05；磐石射线（光土融合）一样；真空射线不吃
//     暗：一帧里视界内普通地面小怪的位移 ×1.075、精英 / 首领 / 蝙蝠（飞行，T-062）不变、视界外都不动；极寒奇点（暗冰融合）一样只乘一次；土照常眩晕蝙蝠
//   重开 / 续局：保存退出再继续，倍率照旧
// 用法（CI：tools/test/ci.sh）：node check-study-traits.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M11
 * @feature ES-STUDY-03.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends config/study STUDY_TRAITS / studyTraitMul, systems/status wet / chill, StudyScene.buy
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const near = (a, b) => typeof a === 'number' && Math.abs(a - b) < 1e-6;
const report = {};
const GROUPS = ['water', 'ice', 'thunder', 'wind', 'earth', 'poison', 'light', 'void'];

const menuUp = () => page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
// 新一局：旧局的 weapons 对象做了标记（场景实例会复用，标记打在每局新建的对象上）
const gameUp = () => page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && !g.weapons.__old && g.run && !g.run.over; }, null, { timeout: 20000, polling: 100 });
const calm = () => page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.spawner.update = () => {};
  gs.bosses.update = () => {};
  gs.openLevelUp = () => {};
  gs.openRelic = () => {};
  gs.player.stats.maxHp = gs.player.hp = 1e7;
  gs.enemies.pool.forEachActive((e) => { e.dead = true; gs.enemies.pool.release(e); });
});
const startRun = async (lv) => {
  await page.evaluate((lv) => {
    const S = window.__S;
    S.data.study = { water: lv, ice: lv, thunder: lv, wind: lv, earth: lv, poison: lv, light: lv, void: lv };
    S.data.studyBreak = { water: 2, ice: 2, thunder: 2, wind: 2, earth: 2, poison: 2, light: 2, void: 2 };
    S.flush();
    const g = window.__ES.scene.getScene('Game');
    if (g) { if (g.weapons) g.weapons.__old = true; g.openLevelUp = () => {}; g.openRelic = () => {}; }
    const scn = window.__ES.scene.getScenes(true)[0];
    scn.scene.start('Game', { stage: 1, main: 'laser' });
  }, lv);
  await gameUp();
  await calm();
};

// 一局里跑实际技能，记录每次挂潮湿 / 寒冷后的时长
const measure = () => page.evaluate(async () => {
  const { pairByKey } = await import('./src/config/fusions.js');
  const { STATUS } = await import('./src/config/elements.js');
  const gs = window.__ES.scene.getScene('Game');
  const w = gs.weapons, p = gs.player, st = gs.combat.status;
  // 测试怪：半径 0（范围查询按中心距离比），立刻放进网格（平时下一帧才进）
  const mk = (dx, dy = 0) => { const e = gs.enemies.spawn('slime', p.x + dx, p.y + dy, 1); e.speed = 0; e.hp = e.maxHp = 1e9; e.ccMul = 1; e.radius = 0; e._laserLock = false; gs.enemies.grid.insert(e); return e; };
  const fresh = (id) => { const old = w.owned.get(id); if (old) { old.destroy(); w.owned.delete(id); } w.add(id); const i = w.owned.get(id); i.level = 3; i.update = () => {}; return i; };
  const logW = [], logC = [];
  const W = st.wet, C = st.chill;
  st.wet = function (e, ...a) { W.call(this, e, ...a); logW.push({ s: e.serial, t: e.wet }); };
  st.chill = function (e, ...a) { C.call(this, e, ...a); logC.push({ s: e.serial, t: e.chillTime, n: e.chill }); };
  const wetOf = (e) => { const r = logW.filter((x) => x.s === e.serial); return r.length ? r[r.length - 1].t : null; };
  const chillOf = (e) => { const r = logC.filter((x) => x.s === e.serial); return r.length ? r[r.length - 1].t : null; };
  const r = { wetMul: st.wetMul, chillMul: st.chillMul };
  try {
    // ---- 水 ----
    const nova = fresh('nova');
    const a = mk(120); nova.hit(a, 10, p.x, p.y, 0); r.waterBase = wetOf(a);
    const soak = mk(140); st.wet(soak, 6); r.soak = wetOf(soak);
    const fl = fresh('flame');
    const f = mk(-120); fl.hit(f, 10, p.x, p.y, 0); r.flameWet = wetOf(f);
    nova.fuse('poison', pairByKey('poison+water'));
    const b = mk(160); nova.hit(b, 10, p.x, p.y, 0); r.waterFusion = wetOf(b); r.waterFusionCalls = logW.filter((x) => x.s === b.serial).length;
    r.poisonFusion = b.poisonTime; // 蚀潮同时挂中毒（T-045）
    const orbW = fresh('orbit');
    orbW.fuse('water', pairByKey('ice+water'));
    const R = orbW.mod('novaRadius', 220) * orbW.area;
    const inn = mk(0, R - 30), outE = mk(0, -(R + 60));
    orbW.frostNova(p);
    r.novaR = Math.round(R); r.novaIn = wetOf(inn); r.novaOut = wetOf(outE);
    // ---- 冰 ----
    const orb = fresh('orbit');
    const c = mk(-140, 40); orb.hit(c, 10, p.x, p.y, 0); r.iceBase = chillOf(c); r.iceStacks1 = c.chill;
    let hits = 1;
    while (!(c.frozen > 0) && hits < 6) { orb.hit(c, 10, p.x, p.y, 0); hits++; }
    r.freezeHits = hits; r.frozen = c.frozen; r.freezeTime = STATUS.freezeTime;
    const nv = mk(-160, -40); nova.hit(nv, 10, p.x, p.y, 0); r.waterChill = chillOf(nv);
    orb.fuse('poison', pairByKey('ice+poison'));
    const d = mk(-180, 80); orb.hit(d, 10, p.x, p.y, 0); r.iceFusion = chillOf(d); r.iceFusionCalls = logC.filter((x) => x.s === d.serial).length;
    // ---- 电：连锁闪电下一跳 / 首跳 / 元素电弧 ----
    const { TRAITS } = await import('./src/config/elements.js');
    r.arcMul = gs.combat.traits.arcMul;
    const clear = () => { gs.enemies.pool.forEachActive((e) => { e.dead = true; gs.enemies.pool.release(e); }); gs.enemies.grid.clear(); };
    const jump = (ch, k) => { clear(); ch._hit.clear(); const B = ch.dv('bounceRange') * ch.reach; const e = mk(B * k, 0); return !!ch.nextTarget(p.x, p.y) && ch.nextTarget(p.x, p.y) === e; };
    let ch = fresh('chain');
    r.jump = { in106: jump(ch, 1.06), out109: jump(ch, 1.09), in99: jump(ch, 0.99) };
    clear(); ch._hit.clear();
    const F = ch.dv('range') * ch.reach; const fe = mk(0, F * 1.03); // 竖着放：横向超过 360 已经在屏幕外
    r.firstOut = ch.firstTarget() === fe;
    ch.fuse('ice', pairByKey('ice+thunder'));
    r.jumpFusion = { in106: jump(ch, 1.06), out109: jump(ch, 1.09) };
    const arc = (k) => { clear(); gs.combat.hitSeq++; const src = mk(0, 200); const o = mk(TRAITS.thunder.range * k, 200); const h0 = o.hp; gs.combat.traits.arc(src, 100, src.x, src.y, TRAITS.thunder); return o.hp < h0; };
    r.arc = { in106: arc(1.06), out109: arc(1.09), in99: arc(0.99) };
    // ---- 风：主旋风半径 ----
    clear();
    r.galeMul = gs.combat.traits.galeMul;
    let tor = fresh('tornado');
    const t1 = tor.spawn(0, 1);
    tor.updateTornados(1 / 30);
    r.tornado = { radius: t1.radius, raw: tor.stats.radius * p.stats.areaMul * tor.mod('radiusMul', 1), halo: t1.halo.scaleX, haloWant: (t1.radius * 2.2) / 128, speed: t1.speed };
    tor.spawnChild(t1, 1);
    let child = null; tor.pool.forEachActive((t) => { if (t.child) child = t; });
    r.tornado.child = child && child.radius;
    tor = fresh('tornado');
    tor.fuse('ice', pairByKey('ice+wind'));
    const t2 = tor.spawn(0, 1);
    r.tornadoFusion = { radius: t2.radius, raw: tor.stats.radius * p.stats.areaMul * tor.mod('radiusMul', 1) };
    // T-062：火焰旋风（风火，风系主体）同样只乘一次；专属的火焰轨迹参数不变
    tor = fresh('tornado');
    tor.fuse('fire', pairByKey('fire+wind'));
    const t3 = tor.spawn(0, 1);
    r.fireWhirl = { radius: t3.radius, raw: tor.stats.radius * p.stats.areaMul * tor.mod('radiusMul', 1) };
    tor.trailT = 0; tor.updateTornados(0.3);
    let fire1 = null; if (tor.fires) tor.fires.forEachActive((f) => { fire1 = fire1 || f; }); // 火焰地面（火焰旋风专属，TRAIL.radius）
    r.fireWhirl.trailScale = fire1 ? +fire1.scaleX.toFixed(4) : null;
    // ---- 土：特性眩晕 ----
    clear();
    const { TRAITS: TR } = await import('./src/config/elements.js');
    r.quakeMul = gs.combat.traits.quakeMul;
    const gd = fresh('guard');
    r.guardLevel = gd.level;
    const s1 = mk(150); gd.hit(s1, 10, p.x, p.y, 0); r.stun = s1.stun;
    const s2 = mk(-150); s2.ccMul = 0.6; gd.hit(s2, 10, p.x, p.y, 0); r.stunElite = s2.stun;
    const bt = gs.enemies.spawn('bat', p.x + 120, p.y + 150, 1); bt.speed = 0; bt.hp = bt.maxHp = 1e9; bt.ccMul = 1; gd.hit(bt, 10, p.x, p.y, 0); r.stunBat = bt.stun; // T-062：飞行标记不影响土
    const boss = gs.enemies.spawn('golem', p.x, p.y + 220, 1); boss.hp = boss.maxHp = 1e9; boss.speed = 0;
    gd.hit(boss, 10, p.x, p.y, 0); r.stunBoss = boss.stun || 0;
    boss.dead = true; gs.enemies.pool.release(boss);
    const lz = w.owned.get('laser');
    const lzF = lz.fused, lzP = lz.fusion;
    lz.fused = null; lz.fusion = null; lz.fuse('earth', pairByKey('earth+light'));
    const s3 = mk(0, 150); lz.hit(s3, 10, p.x, p.y, 0); r.stunFusion = s3.stun;
    lz.fused = lzF; lz.fusion = lzP;
    r.stunWant = (TR.earth.time * r.quakeMul + TR.earth.perLevel * (gd.level - 1));
    r.stunWantFusion = (TR.earth.time * r.quakeMul + TR.earth.perLevel * 4);
    // ---- 毒：基础中毒持续 ----
    r.poisonMul = st.poisonMul;
    const tr = fresh('trail');
    const q1 = mk(130, 130); tr.hit(q1, 10, p.x, p.y, 0); r.poison = q1.poisonTime;
    const q2 = mk(-130, 130); tr.deepen(q2, { uid: 987654, dmg: 10 }); r.poisonDeep = q2.poisonTime; r.linger = tr.mod('patchLinger', 1);
    const q3 = mk(-130, -130); for (let i = 0; i < 14; i++) tr.hit(q3, 10, p.x, p.y, 0); r.poisonStacks = q3.poison; r.poisonMax = TR.poison.maxStacks;
    // ---- 光：主光束直击 ----
    r.lumenMul = gs.combat.traits.lumenMul;
    const shoot = (lz, mark) => {
      clear();
      const e = mk(150, 0); mark(e);
      const log = [];
      lz.strike = function (x, dmg) { log.push({ s: x.serial, dmg }); };
      for (const b of lz.beams) { lz.lock(b, null); b.tickT = 0; }
      lz.update(0.05);
      delete lz.strike;
      const hit = log.find((x) => x.s === e.serial);
      return hit ? hit.dmg : null;
    };
    const L0 = w.owned.get('laser');
    r.beam = {
      normal: shoot(L0, () => {}),
      elite: shoot(L0, (e) => { e.elite = true; }),
      eliteBoss: shoot(L0, (e) => { e.elite = true; e.boss = true; }),
    };
    const keepF = L0.fused, keepP = L0.fusion;
    L0.fused = null; L0.fusion = null; L0.fuse('earth', pairByKey('earth+light'));
    r.beam.fusionNormal = shoot(L0, () => {});
    r.beam.fusionElite = shoot(L0, (e) => { e.elite = true; });
    L0.fused = keepF; L0.fusion = keepP;
    const vac = fresh('vacuum');
    delete vac.update;
    r.beam.vacuumNormal = shoot(vac, () => {});
    r.beam.vacuumElite = shoot(vac, (e) => { e.elite = true; });
    vac.update = () => {};
    // ---- 暗：黑洞牵引 ----
    clear();
    r.voidMul = gs.combat.traits.voidMul;
    const pullOnce = (vo) => {
      clear();
      vo.spawn(0, p.x + 400, p.y);
      let b = null; vo.pool.forEachActive((x) => { b = x; });
      b.x = b.tx; b.y = b.ty; b.vx = 0; b.vy = 0;
      vo.open(b);
      b.age = 1; b.life = b.maxLife = 30;
      const h = b.r * vo.def.horizon; // 怪的半径 0.5 h：在 0.8 h 处身体碰得到黑洞实体（0.35 h），在 1.08 h 处碰不到
      const at = (ang, k, elite) => { const e = mk(b.x - p.x + Math.cos(ang) * h * k, b.y - p.y + Math.sin(ang) * h * k); e.radius = h * 0.5; if (elite) { e.elite = true; } return { e, x: e.x, y: e.y }; };
      const a = at(0.3, 0.8, false), el = at(2.4, 0.8, true), o = at(4.2, 1.08, false);
      // T-062：蝙蝠（飞行）只吃基础吸力；首领也不加
      const bat = (() => { const e = gs.enemies.spawn('bat', b.x + Math.cos(1.4) * h * 0.8, b.y + Math.sin(1.4) * h * 0.8, 1); e.speed = 0; e.hp = e.maxHp = 1e9; e.ccMul = 1; e.radius = h * 0.5; gs.enemies.grid.insert(e); return { e, x: e.x, y: e.y }; })();
      const bos = (() => { const e = gs.enemies.spawn('slime', b.x + Math.cos(3.3) * h * 0.8, b.y + Math.sin(3.3) * h * 0.8, 1); e.speed = 0; e.hp = e.maxHp = 1e9; e.ccMul = 1; e.radius = h * 0.5; e.boss = true; gs.enemies.grid.insert(e); return { e, x: e.x, y: e.y }; })();
      // T-070：雷灵 / 小眼魔（飞行）、火焰小鬼（地面）、精英雷灵、首领召唤出来的雷灵
      const put = (type, ang, mod) => { const e = gs.enemies.spawn(type, b.x + Math.cos(ang) * h * 0.8, b.y + Math.sin(ang) * h * 0.8, 1); e.speed = 0; e.hp = e.maxHp = 1e9; e.ccMul = 1; e.radius = h * 0.5; e.behavior = null; if (mod) mod(e); gs.enemies.grid.insert(e); return { e, x: e.x, y: e.y }; };
      const wisp = put('wisp', 0.9), eyel = put('eyeling', 1.9), imp = put('imp', 2.9), ewisp = put('wisp', 3.8, (e) => { e.elite = true; });
      // 召唤：真的让雷霆君主放一次召唤，拿新出来的一只雷灵挪到视界里
      const lord = gs.enemies.spawn('stormlord', b.x + 600, b.y, 1); lord.speed = 0; lord.hp = lord.maxHp = 1e9;
      const serial0 = gs.enemies.serialSeq;
      const bd = gs.bosses; const keepBoss = bd.boss, keepId = bd.bossId, keepSk = bd.skills, keepTm = bd.timers;
      bd.boss = lord; bd.bossId = 'stormlord'; bd.skills = { summon: { every: 13, count: 4, type: 'wisp', radius: 120 } }; bd.timers = { summon: 0 };
      try { bd.bossAI(0.01); } catch (err) { window.__sumErr = String(err); } // 首领技能循环里只放召唤
      bd.boss = keepBoss; bd.bossId = keepId; bd.skills = keepSk; bd.timers = keepTm;
      let summoned = null; gs.enemies.pool.forEachActive((e) => { if (!summoned && e.typeId === 'wisp' && e.serial > serial0) summoned = e; });
      lord.dead = true; gs.enemies.pool.release(lord);
      let sw = null;
      if (summoned) { summoned.x = b.x + Math.cos(4.7) * h * 0.8; summoned.y = b.y + Math.sin(4.7) * h * 0.8; summoned.speed = 0; summoned.hp = summoned.maxHp = 1e9; summoned.ccMul = 1; summoned.radius = h * 0.5; summoned.behavior = null; gs.enemies.grid.insert(summoned); sw = { e: summoned, x: summoned.x, y: summoned.y }; }
      vo.updateOrbs(0.05);
      const mv = (q) => Math.hypot(q.e.x - q.x, q.e.y - q.y);
      bos.e.boss = false;
      const res = { normal: mv(a), elite: mv(el), outside: mv(o), bat: mv(bat), boss: mv(bos), wisp: mv(wisp), eyeling: mv(eyel), imp: mv(imp), eliteWisp: mv(ewisp), summoned: sw ? mv(sw) : null, h };
      vo.pool.forEachActive((x) => vo.release ? vo.release(x) : vo.pool.release(x));
      return res;
    };
    const vo = fresh('voidorb');
    r.hole = pullOnce(vo);
    const vo2 = fresh('voidorb');
    vo2.fuse('ice', pairByKey('ice+void'));
    r.holeFusion = pullOnce(vo2);
  } finally { st.wet = W; st.chill = C; }
  return r;
});

try {
  await page.goto(url);
  await menuUp();
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); window.__S = Save; });

  // ---------- 研修页：Lv10 → 突破 → Lv11 → Lv15 ----------
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Study'); }); // 花括号：start 返回整个场景，别传回来
  await page.waitForFunction(() => window.__ES.scene.getScene('Study')?.sys.isActive() && window.__ES.scene.getScene('Study').rows, null, { timeout: 10000, polling: 100 });
  report.ladder = {};
  for (const el of GROUPS) {
    report.ladder[el] = await page.evaluate((el) => {
      const S = window.__S;
      const s = window.__ES.scene.getScene('Study');
      S.data.study = { ...(S.data.study || {}), [el]: 10 };
      S.data.studyBreak = { ...(S.data.studyBreak || {}), [el]: 1 };
      S.data.materials = { essence: 0, crystal: 0, heart: 0 };
      S.data.shards = { [el]: 140 + 160 + 180 + 200 + 220 }; // Lv11～15 正好够
      S.data.gold = 100000;
      s.render();
      const row = () => { const x = s.rows.find((q) => q.el === el); return { lv: x.level, br: x.breaks, mul: +x.traitMul.toFixed(4), next: x.next.kind + ':' + x.next.label, enabled: x.next.enabled, effect: x.next.effect, gold: S.gold, crystal: S.data.materials.crystal, shard: S.shards(el) }; };
      const out = { lv10: row() };
      out.short = [s.buy(el), row()];                       // 结晶 0：不扣
      S.data.materials.crystal = 8;
      out.break2 = [s.buy(el), row()];                      // 结晶 8 → 5
      out.lv11 = [s.buy(el), row()];                        // 300 金 + 碎片 140
      S.data.gold = 0;
      out.noGold = [s.buy(el), row()];                      // 金币不够：碎片不扣
      S.data.gold = 100000;
      for (let i = 0; i < 4; i++) s.buy(el);
      out.lv15 = row();
      out.final = [s.buy(el), row()];
      return out;
    }, el);
  }
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${out}/study-traits.png` });

  // ---------- 局内：Lv10 / 11 / 15 ----------
  report.run = {};
  for (const lv of [10, 11, 15]) {
    await startRun(lv);
    report.run[lv] = await measure();
  }
  // 续局：Lv15 保存退出再继续
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.saveAndQuit(); });
  await menuUp();
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.weapons.__old = true; window.__ES.scene.getScene('Menu').continueRun(); });
  await gameUp();
  await calm();
  report.run.resume = await measure();
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}

const L = report.ladder || {};
const PER = { water: 0.02, ice: 0.02, thunder: 0.015, wind: 0.01, earth: 0.01, poison: 0.02, light: 0.01, void: 0.015 };
const r4 = (x) => +x.toFixed(4);
for (const el of GROUPS) {
  const m11 = r4(1 + PER[el]), m15 = r4(1 + 5 * PER[el]);
  const x = L[el];
  if (!x) { A(false, `${el} 研修页没跑完`); continue; }
  A(x.lv10.mul === 1 && x.lv10.next === 'break:第二次突破' && x.lv10.enabled, `${el} Lv10：倍率 1、第二次突破可用（${JSON.stringify(x.lv10)}）`);
  A(x.short[0] === false && x.short[1].crystal === 0 && x.short[1].gold === 100000 && x.short[1].br === 1, `${el} 结晶不够：不扣任何东西`);
  A(x.break2[0] && x.break2[1].br === 2 && x.break2[1].crystal === 5, `${el} 第二次突破扣结晶 3`);
  A(x.lv11[0] && x.lv11[1].lv === 11 && x.lv11[1].mul === m11 && x.lv11[1].crystal === 5 && x.lv11[1].shard === 760 && x.lv11[1].gold === 100000 - 300, `${el} Lv11：倍率 ${m11}、扣 300 金 + 碎片 140（${JSON.stringify(x.lv11[1])}）`);
  A(x.noGold[0] === false && x.noGold[1].lv === 11 && x.noGold[1].shard === 760, `${el} 金币不够：碎片不扣`);
  A(x.lv15.lv === 15 && x.lv15.shard === 0 && x.lv15.mul === m15 && x.lv15.next === 'break:最终突破' && x.lv15.enabled === false, `${el} Lv15：倍率 ${m15}、最终突破仍禁用（${JSON.stringify(x.lv15)}）`);
  A(x.final[0] === false && x.final[1].lv === 15, `${el} 最终突破不扣材料`);
}
const R = report.run || {};
for (const [lv, mul] of [[10, 1], [11, 1.02], [15, 1.1], ['resume', 1.1]]) {
  const r = R[lv];
  if (!r) { A(false, `Lv${lv} 局内没跑完`); continue; }
  const wet = 4 * mul, chill = 3 * mul;
  A(near(r.wetMul, mul) && near(r.chillMul, mul), `Lv${lv}：开局读到倍率 ${mul}（${r.wetMul} / ${r.chillMul}）`);
  A(near(r.waterBase, wet), `Lv${lv} 水：潮汐环命中潮湿 ${wet} 秒（${r.waterBase}）`);
  A(near(r.waterFusion, wet) && r.waterFusionCalls === 1, `Lv${lv} 水：蚀潮保留潮湿 ${wet} 秒、只挂一次（${r.waterFusion}，${r.waterFusionCalls} 次）`);
  A(near(r.novaIn, wet) && r.novaOut === null, `Lv${lv} 水：冰潮环寒潮半径 ${r.novaR} 内 ${wet} 秒、外面不挂（${r.novaIn} / ${r.novaOut}）`);
  A(near(r.soak, 6) && r.flameWet === null, `Lv${lv} 水反例：浸透 6 秒不变、火焰不挂潮湿（${r.soak} / ${r.flameWet}）`);
  A(near(r.iceBase, chill) && r.iceStacks1 === 1, `Lv${lv} 冰：霜棱环命中寒冷保留 ${chill} 秒（${r.iceBase}）`);
  A(r.freezeHits === 3, `Lv${lv} 冰：3 次命中冻结（${r.freezeHits}）`);
  A(near(r.iceFusion, chill) && r.iceFusionCalls === 1, `Lv${lv} 冰：毒冰棱保留寒冷 ${chill} 秒、只挂一次（${r.iceFusion}，${r.iceFusionCalls} 次）`);
  A(r.waterChill === null, `Lv${lv} 冰反例：潮汐环不挂寒冷（${r.waterChill}）`);
}
if (R[10] && R[15]) A(near(R[10].frozen, R[15].frozen), `冻结时长不随研修变（Lv10 ${R[10].frozen} / Lv15 ${R[15].frozen}）`);
for (const [lv, k] of [[10, 0], [11, 1], [15, 5], ['resume', 5]]) {
  const r = R[lv];
  if (!r) continue;
  const am = 1 + k * 0.015, gm = 1 + k * 0.01;
  A(near(r.arcMul, am) && near(r.galeMul, gm), `Lv${lv}：电 / 风倍率 ${am} / ${gm}（${r.arcMul} / ${r.galeMul}）`);
  const j = r.jump || {}, jf = r.jumpFusion || {}, a = r.arc || {};
  A(j.in99 && j.in106 === (am > 1.06) && j.out109 === false, `Lv${lv} 电：下一跳 0.99 / 1.06 / 1.09 倍距离（${JSON.stringify(j)}）`);
  A(r.firstOut === false, `Lv${lv} 电：首跳射程不变（1.03 倍外打不到）`);
  A(jf.in106 === (am > 1.06) && jf.out109 === false, `Lv${lv} 电：冰链同一倍率只乘一次（${JSON.stringify(jf)}）`);
  A(a.in99 && a.in106 === (am > 1.06) && a.out109 === false, `Lv${lv} 电：元素电弧 0.99 / 1.06 / 1.09 倍距离（${JSON.stringify(a)}）`);
  const t = r.tornado || {}, tf = r.tornadoFusion || {};
  A(near(t.radius, t.raw * gm) && near(t.halo, t.haloWant), `Lv${lv} 风：主旋风半径 ×${gm}、光环按同一半径（${t.radius} / ${t.raw}，光环 ${t.halo} / ${t.haloWant}）`);
  A(near(t.child, t.raw * 0.6), `Lv${lv} 风反例：子旋风半径不变（${t.child} / ${t.raw * 0.6}）`);
  A(near(tf.radius, tf.raw * gm), `Lv${lv} 风：暴雪旋风只乘一次（${tf.radius} / ${tf.raw}）`);
  const fw = r.fireWhirl || {};
  A(near(fw.radius, fw.raw * gm), `Lv${lv} 风：火焰旋风只乘一次（${fw.radius} / ${fw.raw}）`);
}
if (R[10] && R[15]) A(R[10].tornado && R[15].tornado && R[10].tornado.speed === R[15].tornado.speed, '风反例：旋风移动速度不变');
if (R[10] && R[15] && R[10].fireWhirl && R[15].fireWhirl) A(R[10].fireWhirl.trailScale === R[15].fireWhirl.trailScale, `风反例：火焰旋风的火焰轨迹大小不随研修变（${R[10].fireWhirl.trailScale} / ${R[15].fireWhirl.trailScale}）`);
for (const [lv, k] of [[10, 0], [11, 1], [15, 5], ['resume', 5]]) {
  const r = R[lv];
  if (!r) continue;
  const em = 1 + k * 0.01, pm = 1 + k * 0.02;
  A(near(r.quakeMul, em) && near(r.poisonMul, pm), `Lv${lv}：土 / 毒倍率 ${em} / ${pm}（${r.quakeMul} / ${r.poisonMul}）`);
  A(near(r.stun, r.stunWant) && near(r.stunWant, 0.5 * em + 0.08 * (r.guardLevel - 1)), `Lv${lv} 土：岩盾眩晕 ${r.stunWant}（${r.stun}）`);
  A(near(r.stunElite, r.stunWant * 0.6), `Lv${lv} 土：韧性照乘（${r.stunElite} / ${r.stunWant * 0.6}）`);
  A(r.stunBoss === 0, `Lv${lv} 土：免疫眩晕的首领照旧抵抗（${r.stunBoss}）`);
  A(near(r.stunBat, r.stunWant), `Lv${lv} 土：蝙蝠照常被眩晕（飞行标记只给暗研修用）（${r.stunBat}）`);
  A(near(r.stunFusion, r.stunWantFusion), `Lv${lv} 土：磐石射线只乘一次（${r.stunFusion} / ${r.stunWantFusion}）`);
  A(near(r.poison, 4 * pm), `Lv${lv} 毒：毒沼命中中毒 ${4 * pm} 秒（${r.poison}）`);
  A(near(r.poisonFusion, 4 * pm), `Lv${lv} 毒：蚀潮中毒 ${4 * pm} 秒（${r.poisonFusion}）`);
  A(near(r.poisonDeep, 4 * pm + r.linger), `Lv${lv} 毒：深蚀额外延时另加（${r.poisonDeep} / ${4 * pm} + ${r.linger}）`);
  A(r.poisonStacks === r.poisonMax && r.poisonMax === 10, `Lv${lv} 毒：层数上限 10 不变（${r.poisonStacks}）`);
}
// 光 / 暗：和 Lv10 那一局比（同样的位置、同样的技能等级）
const base = R[10];
for (const [lv, k] of [[11, 1], [15, 5], ['resume', 5]]) {
  const r = R[lv];
  if (!r || !base || !r.beam || !base.beam) continue;
  const lm = 1 + k * 0.01, vm = 1 + k * 0.015;
  A(near(r.lumenMul, lm) && near(r.voidMul, vm), `Lv${lv}：光 / 暗倍率 ${lm} / ${vm}（${r.lumenMul} / ${r.voidMul}）`);
  const b = r.beam, b0 = base.beam, ratio = (x, y) => (x && y ? x / y : null);
  A(near(ratio(b.normal, b0.normal), 1), `Lv${lv} 光反例：直击小怪不变（${b.normal} / ${b0.normal}）`);
  A(near(ratio(b.elite, b0.elite), lm), `Lv${lv} 光：直击精英 ×${lm}（${b.elite} / ${b0.elite}）`);
  A(near(ratio(b.eliteBoss, b0.eliteBoss), lm), `Lv${lv} 光：精英又是首领只乘一次（${b.eliteBoss} / ${b0.eliteBoss}）`);
  A(near(ratio(b.fusionElite, b0.fusionElite), lm) && near(ratio(b.fusionNormal, b0.fusionNormal), 1), `Lv${lv} 光：磐石射线同样只对精英 ×${lm}（${b.fusionElite} / ${b0.fusionElite}）`);
  A(near(ratio(b.vacuumElite, b0.vacuumElite), 1), `Lv${lv} 光反例：真空射线不吃（${b.vacuumElite} / ${b0.vacuumElite}）`);
  const h = r.hole, h0 = base.hole, hf = r.holeFusion, hf0 = base.holeFusion;
  A(near(ratio(h.normal, h0.normal), vm), `Lv${lv} 暗：黑洞牵引普通小怪 ×${vm}（${h.normal} / ${h0.normal}）`);
  A(near(ratio(h.elite, h0.elite), 1) && h.elite > 0, `Lv${lv} 暗反例：精英不变（${h.elite} / ${h0.elite}）`);
  A(near(ratio(h.bat, h0.bat), 1) && h.bat > 0, `Lv${lv} 暗反例：蝙蝠（飞行）保留基础吸力、不加（${h.bat} / ${h0.bat}）`);
  A(near(ratio(h.boss, h0.boss), 1) && h.boss > 0, `Lv${lv} 暗反例：首领不加（${h.boss} / ${h0.boss}）`);
  A(near(ratio(h.wisp, h0.wisp), 1) && near(ratio(h.eyeling, h0.eyeling), 1) && h.wisp > 0 && h.eyeling > 0, `Lv${lv} 暗反例：雷灵 / 小眼魔（飞行）只吃基础吸力（${h.wisp} / ${h0.wisp}，${h.eyeling} / ${h0.eyeling}）`);
  A(near(ratio(h.imp, h0.imp), vm), `Lv${lv} 暗：火焰小鬼按地面算，加牵引 ×${vm}（${h.imp} / ${h0.imp}）`);
  A(near(ratio(h.eliteWisp, h0.eliteWisp), 1), `Lv${lv} 暗反例：精英雷灵不加（${h.eliteWisp} / ${h0.eliteWisp}）`);
  A(h.summoned !== null && h0.summoned !== null && near(ratio(h.summoned, h0.summoned), 1), `Lv${lv} 暗反例：首领召唤的雷灵也按飞行（${h.summoned} / ${h0.summoned}）`);
  A(h.outside === 0 && h0.outside === 0 && near(h.h, h0.h), `Lv${lv} 暗：视界大小不变、视界外不动（${h.h} / ${h.outside}）`);
  A(near(ratio(hf.normal, hf0.normal), vm), `Lv${lv} 暗：极寒奇点只乘一次（${hf.normal} / ${hf0.normal}）`);
}

await browser.close();
console.log(JSON.stringify({ errors: errs, report }, null, 1));
