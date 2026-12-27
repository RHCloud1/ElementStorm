// 元素风暴（T-109～115，试验，默认关）。直接推进逻辑，不依赖机器帧率：
//   关着：什么都不变；开着：
//   共鸣（T-109）：一点一阶到 8 阶、来源清单对得上、主角融合后不多算；7 比 8、同分主角在前、同分没主角按固定次序、学的先后不影响
//   充能（T-110）：重现「330 秒只有 96 点」和 212 点两个算例；空打、风暴自己的击杀、暂停不加；本系补偿按占比
//   风眼（T-111）：差点数先等、下一个事件是祭坛；离主角 300、挑怪少的那边；20 秒没进去、隔 10 秒重新排名再出；存档读档位置 / 时间 / 元素照旧，不认识的版本只留充能
//   天罚（T-112）：先劈精英和湿怪、一轮里同一只最多两下、空场不算伤害、首领也劈得到；反应不回充
//   绝寒（T-113）：怪转弯慢、子弹慢，冲刺照旧、冻住的照旧、半路出生的子弹也慢；结束立刻恢复
//   永夜（T-114）：普通怪收拢、首领不动、子弹不少；和暗的按钮叠着也一样；结束后没有残余的力
//   入口（T-115）：第一次融合选一边、量表和说明、训练场一点就刮
// 截图 storm-*.png
// 用法（CI：tools/test/ci.sh）：node check-storm.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M10
 * @feature ES-STORM-01.t1
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends config/storm, systems/storm, systems/storm-fields, systems/resonance, scenes/hud-storm
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [], R = {};
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const start = async (data, trials = ['storm']) => {
  await page.evaluate(async ({ data, trials }) => {
    const { Save } = await import('./src/systems/save.js');
    Save.data.trials = trials;
    window.T = null;
    const sc = window.__ES.scene, g = sc.getScene('Game');
    for (const k of ['Hud', 'Pause', 'ActiveTip', 'LevelUp', 'Debug']) if (sc.isActive(k) || sc.isPaused(k)) sc.stop(k);
    if (g) g.__old = g.run;
    if (g && (sc.isActive('Game') || sc.isPaused('Game'))) g.scene.start('Game', data); else sc.getScene('Menu').scene.start('Game', data);
  }, { data, trials });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return (g?.sys.isActive() || g?.sys.isPaused()) && g.run && g.run !== g.__old && g.storm && (g.run.time > 0.05 || g.sys.isPaused()) && window.__ES.scene.getScene('Hud')?.stormGauge; }, null, { timeout: 60000, polling: 30 });
  await page.evaluate(async () => {
    const g = window.__ES.scene.getScene('Game'), p = g.player;
    const cfg = await import('./src/config/storm.js'), { Rng } = await import('./src/core/rng.js'), { snapshot } = await import('./src/systems/run-save.js');
    g.scene.pause(); // 只靠 T.go 推进
    g.spawner.update = () => {}; g.openLevelUp = () => {}; g.openRelic = () => {}; if (g.encounters) g.encounters.update = () => {};
    g.pickups.update = () => {};
    g.inputCtl.getDirection = () => window.T.dir;
    p.stats.maxHp = p.hp = 1e6;
    const own = () => [...g.weapons.owned.values()];
    const T = (window.T = {
      ...cfg, Rng, snapshot, g, p, S: g.storm, L: g.combat.ledger, dir: { x: 0, y: 0 },
      go: (sec) => { for (let i = 0; i < Math.round(sec * 60); i++) { g.snapT = 1e9; p.invuln = 0; g.step(0, 1000 / 60); } },
      quiet: () => { for (const w of own()) w.update = () => {}; },
      mob: (type, dx, dy, o = {}) => { const e = g.enemies.spawn(type, p.x + dx, p.y + dy, 1e4); if (!o.move) e.speed = 0; if (o.boss) e.boss = true; if (o.elite) e.elite = true; if (o.wet) e.wet = 99; return e; },
      clear: () => g.enemies.releaseAll(),
      lost: (e) => e.maxHp - e.hp,
      // 过 n 个 10 秒：每个窗里打出 dmg（按元素）、触发 react 这些反应
      win: (n, dmg = {}, react = []) => { const L = g.combat.ledger; for (let i = 0; i < n; i++) { for (const [el, v] of Object.entries(dmg)) L.byEl[el] = (L.byEl[el] || 0) + v; for (const r of react) L.reactions[r] = (L.reactions[r] || 0) + 1; g.storm.update(cfg.STORM.window); } },
      elite: (src) => { const e = T.mob('slime', 900, 0, { elite: true }); e.lastSrc = src || null; g.combat.kill(e); },
    });
    { const b = window.__ES.scene.getScene('Hud').banner; if (b && b.setVisible) b.setVisible(false); else if (Array.isArray(b)) b.forEach((x) => x.setVisible(false)); }
    T.clear();
    T.quiet();
  });
};
const shot = async (name) => {
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.scene.resume(); g.__step = g.sys.sceneUpdate; g.sys.sceneUpdate = () => { g.elementArt.update(g); }; });
  const f = await page.evaluate(() => window.__ES.loop.frame);
  await page.waitForFunction((f) => window.__ES.loop.frame >= f + 3, f, { timeout: 60000, polling: 30 });
  await page.screenshot({ path: `${out}/storm-${name}.png` });
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.sys.sceneUpdate = g.__step; g.scene.pause(); });
};

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 60000 });
  await page.evaluate(async () => { const { Energy } = await import('./src/systems/energy.js'); Energy.canStart = () => true; });

  // ---- 关着 ----
  await start({ stage: 3, main: 'flame' }, []);
  R.off = await page.evaluate(() => {
    const { g, S, go, mob } = window.T, h = window.__ES.scene.getScene('Hud');
    mob('slime', 200, 0, { elite: true });
    g.upgrades.note('spec', 'x'); go(1); h.stormGauge.update(0.1);
    return { on: S.on, state: S.state, charge: S.charge, save: window.T.snapshot(g).storm, steps: g.resonance.steps.length, react: g.resonance.reactMul('fire'), slip: g.enemies.slip, gauge: h.stormGauge.box.visible, test: S.test('thunder') };
  });
  A(!R.off.on && R.off.state === 'off' && R.off.charge === 0 && R.off.save === undefined && R.off.steps === 6 && R.off.react === 1 && R.off.slip === 0 && !R.off.gauge && R.off.test === false, `关着什么都不变 ${JSON.stringify(R.off)}`);

  // ---- T-109 共鸣 ----
  await start({ stage: 3, main: 'flame' });
  R.res = await page.evaluate(async () => {
    const { g } = window.T, res = g.resonance, w = g.weapons, { SPECS } = await import('./src/config/specs.js'), o = {};
    const rank = (pts, main = 'fire') => { const old = res.points; res.points = pts; const r = res.rank(main).map((x) => x.el).join(); res.points = old; return r; };
    o.rank = { more: rank({ fire: 7, ice: 8 }), main: rank({ ice: 5, thunder: 5, fire: 5 }), rest: rank({ void: 4, ice: 4, thunder: 4, fire: 1 }), swap: rank({ thunder: 4, fire: 1, void: 4, ice: 4 }) };
    const sum = (el) => (res.sources[el] || []).reduce((a, s) => a + s.n, 0);
    res.refresh(); o.p1 = { ...res.points };
    w.owned.get('flame').level = 5; w.owned.get('flame').specWith(SPECS.flame); res.refresh(); o.p2 = { ...res.points }; o.dmg = w.owned.get('flame').resDmg;
    res.extra.fire = 4; res.refresh(); o.p3 = { ...res.points }; o.tier = res.tiers.fire; o.dmg8 = w.owned.get('flame').resDmg; o.room = res.room('fire'); o.react = res.reactMul('fire'); o.sum = sum('fire');
    return o;
  });
  A(R.res.rank.more === 'ice,fire' && R.res.rank.main === 'fire,thunder,ice' && R.res.rank.rest === 'thunder,ice,void,fire' && R.res.rank.swap === R.res.rank.rest, `排名：点数 → 主角 → 固定次序，换先后不变 ${JSON.stringify(R.res.rank)}`);
  A(R.res.p1.fire === 2 && R.res.p2.fire === 4 && R.res.p3.fire === 8 && R.res.tier === 8 && R.res.room === 0 && R.res.sum === 8, `起手 2 + 觉醒 2 + 额外 4 = 8 阶，来源对得上 ${JSON.stringify(R.res)}`);
  A(Math.abs(R.res.dmg - 1.12) < 1e-9 && Math.abs(R.res.dmg8 - 1.18) < 1e-9 && R.res.react === 1.2, `伤害加成最多 6 阶，5 阶起反应加强 ${R.res.dmg} ${R.res.dmg8} ${R.res.react}`);
  await start({ stage: 3, main: 'flame' });
  R.kept = await page.evaluate(() => {
    const { g } = window.T, w = g.weapons, res = g.resonance, u = g.upgrades;
    w.owned.get('flame').level = 5; w.add('nova'); w.owned.get('nova').level = 5; w.add('orbit');
    const c = u.candidates().flatMap((x) => x.pairs || [x]).find((x) => x.kind === 'fusion' && [x.id, x.material].includes('flame') && [x.id, x.material].includes('nova'));
    if (!c) return { none: true, cards: u.candidates().map((x) => x.name) };
    u.apply(c); g.storm.update(0.001); res.refresh();
    return { kept: !!w.kept, points: { ...res.points }, src: res.sources, pick: g.storm.pick, state: g.storm.state, charge: g.storm.charge };
  });
  A(!R.kept.none && R.kept.kept && R.kept.points.fire === 2 && R.kept.points.water === 1 && R.kept.points.ice === 1, `主角融合后：主角元素还是 2 点，另一种只算 1 点 ${JSON.stringify(R.kept)}`);
  A(R.kept.state === 'charge' && R.kept.charge === 10 && R.kept.pick && [...R.kept.pick].sort().join() === 'fire,water', '第一次融合：开始充能、送 10 点、等玩家选一边');
  // 选一边：和升级界面同一套卡片
  await page.evaluate(() => { const g = window.T.g; g.openCards(g.storm.open()); });
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('LevelUp'); return s && s.sys.isActive() && s.cardLayer && s.cardLayer.length; }, null, { timeout: 15000, polling: 50 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/storm-pick.png` });
  R.gave = await page.evaluate(() => { const s = window.__ES.scene.getScene('LevelUp'), c = s.choices.find((x) => x.id === 'water'), g = window.T.g; const n = s.choices.length; s.onPick(c); g.scene.pause(); g.resonance.refresh(); g.storm.note('fusion'); return { n, water: g.resonance.points.water, pick: g.storm.pick, charge: g.storm.charge }; });
  A(R.gave.n === 2 && R.gave.water === 2 && !R.gave.pick && R.gave.charge === 20, `选了水：水 +1；只送这一次；第二次融合再加 10 ${JSON.stringify(R.gave)}`);

  // ---- T-110 充能 ----
  await start({ stage: 3, main: 'flame' });
  R.gain = await page.evaluate(() => {
    const { S, STORM, win, elite, L } = window.T, o = {}, need = STORM.need;
    STORM.need = 1000; // 只看加了多少，不让它满
    const fresh = (own) => { S.state = 'off'; S.charge = 0; S.gave = true; S.log.gains = {}; S.ownGain = own; };
    fresh(false); S.note('spec'); win(33, { fire: 100 }); for (let i = 0; i < 4; i++) elite(); o.a96 = S.charge;
    fresh(false); for (let i = 0; i < 4; i++) S.note('fusion'); win(33, { fire: 100 }, ['蒸发']); for (let i = 0; i < 8; i++) elite(); o.a212 = S.charge;
    fresh(false); S.note('spec'); win(5); o.idle = S.charge;                                       // 空打
    win(1, { fire: 5 }, ['蒸发', '蒸发', '蒸发']); o.once = S.charge;                                // 同一种反应 10 秒只算一次
    elite('风暴 · 天罚'); o.mine = S.charge; elite('烈焰'); o.elite = S.charge;
    fresh(true); S.note('spec'); win(1, { fire: 100 }); o.pure = S.charge; win(1, { fire: 50, water: 50 }); o.half = S.charge; win(1, { water: 100 }); o.none = S.charge;
    fresh(true); S.note('spec'); S.event('altar'); S.event('cursed'); o.event = S.charge;
    fresh(true); win(3, { fire: 100 }); S.event('altar'); o.before = S.charge;                      // 还没第一次融合 / 觉醒
    STORM.need = need;
    o.keys = Object.keys(L.reactions);
    return o;
  });
  const G = R.gain;
  A(G.a96 === 96 && G.a212 === 212, `两个算例 ${G.a96} ${G.a212}`);
  A(G.idle === 10 && G.once === 14 && G.mine === 14 && G.elite === 19, `空打不加、同一种反应 10 秒一次、风暴自己打死的精英不加 ${JSON.stringify(G)}`);
  A(G.pure === 16 && G.half === 20 && G.none === 22 && G.event === 30 && G.before === 0, `本系补偿按占比，事件加点，没开始不加 ${JSON.stringify(G)}`);

  // ---- T-111 风眼 ----
  await start({ stage: 3, main: 'laser' });
  R.eye = await page.evaluate(() => {
    const { g, S, p, go, mob, clear, STORM, Rng, snapshot } = window.T, res = g.resonance, en = g.encounters, o = {};
    g.behaviors.lit = false;
    S.note('spec'); S.pick = null; S.gave = true; res.extra = {}; res.refresh();
    S.charge = STORM.need; go(0.1);
    en.count = 1; o.wait = { state: S.state, altar: en.nextKind(), want: S.wantAltar, eye: !!S.eye };
    // 光够了 4 点也没有风暴（没做）→ 还是等；电 5 点 → 出天罚
    res.extra = { light: 2 }; go(0.7); o.light = { state: S.state, why: S.why(), want: S.wantAltar };
    res.extra = { light: 6, thunder: 4 }; res.refresh(); o.fall = [S.lead().el, S.target().el].join(); // 最高的还没做：用做好的里面够点数的
    res.extra = { thunder: 5 };
    // 把怪全堆在右边，只留左上一小块空着
    for (let k = 0; k < 40; k++) { const a = -1.9 + (k / 40) * 4.4; mob('slime', Math.cos(a) * 300, Math.sin(a) * 300); }
    go(0.7);
    const e = S.eye, a = Math.atan2(e.y - p.y, e.x - p.x);
    o.eye = { state: S.state, el: e.el, tier: e.tier, d: Math.round(Math.hypot(e.x - p.x, e.y - p.y)), a: +a.toFixed(2), life: +e.life.toFixed(1) };
    o.crowd = g.enemies.list.filter((m) => Math.hypot(m.x - e.x, m.y - e.y) < 190).length;
    clear();
    // 出来以后换排名：这个风眼不变
    res.extra = { thunder: 5, ice: 6 }; go(1); o.lock = S.eye.el;
    // 存档 → 换个地方读回来
    const before = Rng.state(), snap = JSON.parse(JSON.stringify(snapshot(g).storm)), rel = [S.eye.x - p.x, S.eye.y - p.y].map(Math.round), life = S.eye.life;
    p.sprite.setPosition(p.x + 500, p.y - 300); S.eye = null; S.state = 'charge'; S.loadState(snap);
    o.load = { same: [S.eye.x - p.x, S.eye.y - p.y].map(Math.round).join() === rel.join(), life: Math.abs(S.eye.life - life) < 1e-6, el: S.eye.el, rng: JSON.stringify(Rng.state()) === JSON.stringify(before), second: snap.second, v: snap.v };
    S.eye = null; S.loadState({ ...snap, v: 99 }); o.other = { state: S.state, eye: !!S.eye, charge: S.charge };
    S.loadState(snap);
    // 没走进去：20 秒后没了，隔 10 秒重新排名（冰领先了）、换个地方
    const at = [S.eye.x, S.eye.y]; go(STORM.eyeLife); o.gone = { state: S.state, missed: S.log.missed, charge: S.charge };
    go(STORM.gap + 0.3); o.again = { el: S.eye && S.eye.el, moved: !!S.eye && Math.hypot(S.eye.x - at[0], S.eye.y - at[1]) > 5, full: S.log.full.length };
    return o;
  });
  const E = R.eye;
  A(E.wait.state === 'wait' && E.wait.altar === 'altar' && E.wait.want && !E.wait.eye, `满了但只有 2 点：等着，下一个事件一定是祭坛 ${JSON.stringify(E.wait)}`);
  A(E.light.state === 'wait' && /光的风暴还没做/.test(E.light.why) && !E.light.want, `光领先：说清楚还没做 ${JSON.stringify(E.light)}`);
  A(E.fall === 'light,thunder', `最高的没做就用做好的 ${E.fall}`);
  A(E.eye.state === 'eye' && E.eye.el === 'thunder' && E.eye.tier === 5 && E.eye.d >= 230 && E.eye.d <= 300 && E.crowd <= 2, `风眼：电 5 点、离主角最多 300、挑怪少的那边 ${JSON.stringify(E.eye)} 边上 ${E.crowd} 只`);
  A(E.lock === 'thunder' && E.load.same && E.load.life && E.load.el === 'thunder' && E.load.rng && E.load.second === null && E.load.v === 1, `锁住元素；读档位置、时间、元素照旧，不重新掷 ${E.lock} ${JSON.stringify(E.load)}`);
  A(E.other.state === 'charge' && !E.other.eye && E.other.charge === 100, `不认识的快照版本只留充能 ${JSON.stringify(E.other)}`);
  A(E.gone.state === 'gap' && E.gone.missed === 1 && E.gone.charge === 100 && E.again.el === 'ice' && E.again.moved && E.again.full === 1, `没进去：留着满能，10 秒后重新排名换地方 ${JSON.stringify([E.gone, E.again])}`);
  // 走进去：开始；选卡 / 暂停不走时间（只有 step 会推进）
  R.enter = await page.evaluate(() => {
    const { S, p, go } = window.T;
    p.sprite.setPosition(S.eye.x - 40, S.eye.y); go(0.05);
    const o = { state: S.state, dur: S.act.dur, starts: S.log.starts.length };
    const left = S.act.left; window.__ES.scene.getScene('Hud').stormGauge.update(1); o.still = S.act.left === left;
    S.event('altar'); o.charge = S.charge; go(o.dur); o.end = { state: S.state, charge: S.charge };
    return o;
  });
  A(R.enter.state === 'active' && R.enter.dur === 14 && R.enter.starts === 1 && R.enter.still && R.enter.charge === 100 && R.enter.end.state === 'charge' && R.enter.end.charge < 1, `走进去就刮，6 点 14 秒，刮完从头充 ${JSON.stringify(R.enter)}`);

  // ---- T-112 天罚 ----
  await start({ stage: 3, main: 'chain' });
  R.bolt = await page.evaluate(() => {
    const { g, S, L, go, mob, clear, lost, STORMS } = window.T, o = {}, c = STORMS.thunder;
    const src = () => L.src.get('风暴 · 天罚') || { eff: 0, hits: 0 };
    const eff = () => src().eff;
    S.note('spec');
    // 空场：不算伤害、不报错
    S.test('thunder', 4); go(10.2); o.empty = { eff: eff(), state: S.state };
    // 先劈精英和湿的
    const dry = [], wet = [mob('slime', 250, 200, { wet: true }), mob('slime', -260, 200, { wet: true })], elite = mob('ironclad', 0, -300, { elite: true });
    for (let k = 0; k < 30; k++) dry.push(mob('slime', -300 + (k % 10) * 60, 330 + Math.floor(k / 10) * 45));
    S.test('thunder', 4); go(0.35);
    o.first = { elite: lost(elite) > 0, wet: wet.every((e) => lost(e) > 0), dry: dry.filter((e) => lost(e) > 0).length };
    go(9.8); o.crowd = { hit: dry.filter((e) => lost(e) > 0).length, eff: Math.round(eff()) };
    clear();
    // 单独一个首领：每轮只挨一下
    const boss = mob('golem', 150, 0, { boss: true }), h0 = src().hits, f0 = eff(); S.test('thunder', 4); go(10.2);
    o.boss = { hits: src().hits - h0, rounds: Math.floor(10 / c.every) + 1, eff: Math.round(eff() - f0) };
    clear();
    // 刮的时候反应、击杀都不充能
    const w = Array.from({ length: 12 }, (_, k) => mob('slime', -200 + k * 36, 120, { wet: true })); w[0].elite = true;
    S.charge = 0; S.test('thunder', 8); const r0 = Object.values(L.reactions).reduce((a, b) => a + b, 0); go(5); const e2 = mob('slime', 60, 60, { elite: true }); e2.lastSrc = '连锁'; g.combat.kill(e2); go(9.2);
    o.react = { n: Object.values(L.reactions).reduce((a, b) => a + b, 0) - r0, charge: S.charge, state: S.state };
    clear();
    return o;
  });
  const B = R.bolt;
  A(B.empty.eff === 0 && B.empty.state === 'charge', `空场空劈不算伤害 ${JSON.stringify(B.empty)}`);
  A(B.first.elite && B.first.wet && B.crowd.hit >= 12, `第一轮就劈精英和两只湿的，后面劈怪堆 ${JSON.stringify([B.first, B.crowd])}`);
  A(B.boss.hits > 0 && B.boss.hits <= B.boss.rounds, `单个首领每轮只挨一下 ${JSON.stringify(B.boss)}`);
  A(B.react.n > 0 && B.react.charge < 5 && B.react.state === 'charge', `湿怪会导电，风暴里不充能 ${JSON.stringify(B.react)}`);

  // ---- T-113 绝寒 ----
  await start({ stage: 3, main: 'orbit' });
  R.ice = await page.evaluate(() => {
    const { g, S, p, go, mob, clear, STORMS } = window.T, o = {}, c = STORMS.ice;
    S.note('spec');
    // 怪朝主角走，主角突然跳到它背后：结霜时要滑一段才转过来
    const turn = (ice) => { clear(); p.sprite.setPosition(0, 0); if (ice) S.test('ice', 4); const e = mob('slime', 420, 0, { move: true }); e.hp = e.maxHp = 1e9; go(0.4); const x0 = e.x; p.sprite.setPosition(840, 0); go(0.3); const slide = e.x - x0; go(2.2); const back = e.x - x0; if (ice) S.finish(); return { slide: +slide.toFixed(1), back: +back.toFixed(1), slip: g.enemies.slip }; };
    o.dry = turn(false); o.ice = turn(true);
    // 刚结束那一刻：马上按原来的走法走
    clear(); p.sprite.setPosition(0, 0); S.test('ice', 4); const e = mob('slime', 420, 0, { move: true }); e.hp = e.maxHp = 1e9; go(0.4); S.finish(); p.sprite.setPosition(840, 0); const x1 = e.x; go(0.2); o.after = { d: +(e.x - x1).toFixed(1), want: +(e.speed * e.slowMul * 0.2).toFixed(1) };
    // 子弹：刮之前打出来的、刮的时候打出来的都慢；结束恢复。小怪和首领的都算
    clear(); p.sprite.setPosition(0, 5000);
    const shoot = (list, r) => { const s = list.find((q) => q.life <= 0); s.x = 0; s.y = 0; s.vx = 200; s.vy = 0; s.life = 9; s.damage = 1; s.radius = s.r = r; return s; };
    const run = (s) => { const x = s.x; go(0.5); return +((s.x - x) / 0.5).toFixed(0); };
    const s1 = shoot(g.behaviors.shots, 10), b1 = shoot(g.bosses.shots, 10); o.before = [run(s1), run(b1)];
    S.test('ice', 4); o.during = [run(s1), run(b1)]; const s2 = shoot(g.behaviors.shots, 10); o.born = run(s2);
    S.finish(); o.restored = [run(s1), run(s2), run(b1)];
    for (const s of [s1, s2, b1]) s.life = 0.001; go(0.1);
    // 冲刺照旧；冻住的照样不动，化了照旧走
    const dash = (ice) => { clear(); p.sprite.setPosition(0, 0); if (ice) S.test('ice', 8); const w = mob('wolf', 300, 0, { move: true }); w.hp = w.maxHp = 1e9; w.dashing = true; w.dashPX = null; w.bState = 2; w.bT = 5; w.bX = -1; w.bY = 0; const x = w.x; g.enemies.behaviors.steer = () => ({ x: -1, y: 0, s: 1 }); go(0.2); delete g.enemies.behaviors.steer; const d = +(x - w.x).toFixed(1); if (ice) S.finish(); w.dashing = false; return d; };
    o.dash = [dash(false), dash(true)];
    clear(); p.sprite.setPosition(0, 0); S.test('ice', 4); const f = mob('slime', 400, 0, { move: true }); f.hp = f.maxHp = 1e9; go(0.2); g.combat.status.freeze ? g.combat.status.freeze(f, 1) : (f.frozen = 1); go(0.6); const fx = f.x; go(0.3); o.frozen = +Math.abs(f.x - fx).toFixed(2); S.finish();
    // 霜线打得到、不会把湿怪冻住
    clear(); p.sprite.setPosition(0, 0); const wet = Array.from({ length: 10 }, (_, k) => mob('slime', 120 + k * 40, (k % 3) * 14, { wet: true })); S.test('ice', 4); let froze = 0; for (let k = 0; k < 100; k++) { go(0.1); if (wet.some((q) => q.frozen > 0)) froze++; } o.line = { hurt: wet.filter((q) => window.T.lost(q) > 0).length, froze };
    clear();
    return o;
  });
  const I = R.ice, cfg = await page.evaluate(() => window.T.STORMS.ice);
  A(I.dry.slide > 10 && I.ice.slide < I.dry.slide * 0.3 && I.ice.slip === 0, `结霜时转弯慢 ${JSON.stringify([I.dry, I.ice])}`);
  A(Math.abs(I.after.d - I.after.want) < 1.5, `结束立刻按原来的走 ${JSON.stringify(I.after)}`);
  A(I.before.join() === '200,200' && I.during.every((v) => Math.abs(v - 200 * cfg.shot[0]) <= 4) && Math.abs(I.born - 200 * cfg.shot[0]) <= 4 && I.restored.every((v) => Math.abs(v - 200) <= 2), `子弹变慢再恢复 ${JSON.stringify([I.before, I.during, I.born, I.restored])}`);
  A(I.dash[0] > 5 && Math.abs(I.dash[0] - I.dash[1]) < 0.6 && I.frozen < 0.5, `冲刺照旧、冻住的不动 ${JSON.stringify([I.dash, I.frozen])}`);
  A(I.line.hurt >= 8 && I.line.froze === 0, `霜线打得到，不冻住湿怪 ${JSON.stringify(I.line)}`);

  // ---- T-114 永夜 ----
  await start({ stage: 3, main: 'voidorb' });
  R.night = await page.evaluate(() => {
    const { g, S, p, go, mob, clear, L } = window.T, o = {};
    S.note('spec');
    const spread = (l, s) => l.reduce((a, e) => a + Math.hypot(e.x - s.x, e.y - s.y), 0) / l.length;
    const run = (button) => {
      clear(); p.sprite.setPosition(0, 0);
      const mobs = Array.from({ length: 40 }, (_, k) => { const a = k * 2.4, r = 60 + (k % 8) * 42; return mob('slime', 270 + Math.cos(a) * r, Math.sin(a) * r, { move: true }); }), boss = mob('golem', 330, 60, { boss: true });
      for (const e of [...mobs, boss]) { e.hp = e.maxHp = 1e9; }
      g.behaviors.shots.filter((s) => s.life <= 0).slice(0, 10).forEach((s, k) => { s.x = 270 + k * 10; s.y = 30; s.vx = s.vy = 0; s.life = 30; s.damage = 1; s.radius = 5; });
      S.test('void', 4);
      const s = S.act.s, d0 = spread(mobs, s), bx = boss.x, by = boss.y;
      if (button) { g.actives.cd = 0; g.actives.trigger(); }
      go(9); const d1 = spread(mobs, s), shots = g.behaviors.shots.filter((q) => q.life > 0).length, held = mobs.filter((e) => e.harmlessT > 0).length;
      const e0 = L.src.get('风暴 · 永夜').eff; go(1.1);
      const r = { d0: Math.round(d0), d1: Math.round(d1), held, shots, boss: Math.round(Math.hypot(boss.x - bx, boss.y - by)), state: S.state, burst: Math.round(L.src.get('风暴 · 永夜').eff - e0) };
      // 结束后没有残余的力：让怪站住，两秒里不再往里挪
      for (const e of mobs) e.speed = 0; go(1.8); const d2 = spread(mobs, s); go(1); r.rest = +Math.abs(spread(mobs, s) - d2).toFixed(1); r.pin = mobs.filter((e) => e.pin).length;
      for (const q of g.behaviors.shots) if (q.life > 0) q.life = 0.001; go(0.1);
      return r;
    };
    o.alone = run(false); o.both = run(true);
    // 读档：黑日的位置照旧
    clear(); p.sprite.setPosition(0, 0); mob('slime', 300, 0); S.test('void', 8); go(3); const s = S.act.s, rel = [s.x - p.x, s.y - p.y].map(Math.round), left = S.act.left, snap = JSON.parse(JSON.stringify(S.saveState())); p.sprite.setPosition(700, 700); S.finish(); S.loadState(snap);
    o.load = { same: [S.act.s.x - p.x, S.act.s.y - p.y].map(Math.round).join() === rel.join(), left: Math.abs(S.act.left - left) < 1e-6, starts: S.log.starts.length }; S.finish(); clear();
    return o;
  });
  for (const [k, n] of Object.entries({ alone: R.night.alone, both: R.night.both })) {
    A(n.d1 < n.d0 * 0.75 && n.held >= 10 && n.shots === 10 && n.state === 'charge' && n.burst > 0, `永夜（${k}）：收拢、不吃子弹、最后塌下去 ${JSON.stringify(n)}`);
    A(n.rest < 6 && n.pin === 0, `永夜（${k}）：结束后没有残余的力 ${JSON.stringify(n)}`);
  }
  A(R.night.alone.boss <= 45, `首领没被拖走 ${R.night.alone.boss}`);
  A(R.night.load.same && R.night.load.left, `读档：黑日位置、剩余时间照旧 ${JSON.stringify(R.night.load)}`);

  // ---- T-115 画面和入口 ----
  for (const [el, main] of [['thunder', 'chain'], ['ice', 'orbit'], ['void', 'voidorb']]) {
    await start({ stage: 4, main });
    await page.evaluate(({ el }) => {
      const { g, S, p, go, mob, STORM } = window.T;
      S.note('spec'); g.resonance.extra = { [el]: 4 }; S.charge = STORM.need;
      for (let k = 0; k < 46; k++) { const a = k * 2.4, r = 150 + (k % 9) * 42; const e = mob(['slime', 'beetle', 'bat'][k % 3], Math.cos(a) * r, Math.sin(a) * r * 1.4, { move: true, wet: k % 4 === 0, elite: k === 7 }); e.hp = e.maxHp = 1e9; }
      go(0.4);
    }, { el });
    await shot(`eye-${el}`);
    await page.evaluate(({ el }) => { const { S, p, go } = window.T; const e = S.eye; S.log.at = { x: e.x, y: e.y }; p.sprite.setPosition(e.x, e.y); go(el === 'void' ? 6 : 4.3); }, { el });
    await shot(el);
  }
  R.gauge = await page.evaluate(() => { const h = window.__ES.scene.getScene('Hud'), G = h.stormGauge; G.update(0.1); const o = { on: G.box.visible, name: G.name.text, side: G.side.text }; G.toggle(); o.tip = G.tip.text; o.w = Math.round(G.tip.displayWidth); return o; });
  await page.waitForTimeout(200);
  await shot('gauge');
  A(R.gauge.on && /^暗 \d/.test(R.gauge.name) && /永夜/.test(R.gauge.side) && /主角技能/.test(R.gauge.tip) && R.gauge.w <= 680, `量表和来源说明 ${JSON.stringify(R.gauge)}`);
  await start({ stage: 1, main: 'flame', training: true, trial: true }, []);
  R.train = await page.evaluate(() => {
    const { S, go, g } = window.T, o = { on: S.on };
    o.ok = S.test('thunder', 8); g.training.asked = true; go(1); o.state = S.state; o.lv = S.act.lv; go(14); o.end = S.state; return o;
  });
  A(!R.train.on && R.train.ok && R.train.state === 'active' && R.train.lv === 2 && R.train.end === 'off', `训练场：一点就刮，刮完不自己再来 ${JSON.stringify(R.train)}`);
  await page.evaluate(() => { const g = window.T.g; g.scene.resume(); window.__ES.scene.getScene('Hud').openDebug(); });
  await page.waitForFunction(() => window.__ES.scene.isActive('Debug'), null, { timeout: 15000, polling: 50 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/storm-training.png` });
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
