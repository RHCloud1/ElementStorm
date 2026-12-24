// T-083（Codex 战斗指导 12-21「单体、范围与先手距离」）实测：
//   光 / 灼星 / 暗 对 1000、5000、20000、100000 血量单体的首击与击杀时间（贴身 80、共同射程内远端 330），暗的实际跳数（每颗首跳 / 末跳）、
//   换目标专注重置、首领、暗多目标总伤；电的远端首击（600 内、优先屏幕内）、每次施放的实际命中数；土的实测每秒伤害；
//   电改前（融合表）/ 改后（纯电表）同一后期密集场景的帧耗时中位数 / P95、同屏粒子峰值、施放次数（无头桌面 Chromium，未测真机）。
// 逐帧手动推进（game.loop.sleep + scene.update 33.3 ms）。数据在 report，断言只查规则（光稳定领先、暗封顶、电射程 / 跳数、土节奏）。
// 用法（CI：tools/test/ci.sh）：node check-single-target.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
let page = null;
const newPage = async () => {
  if (page) await page.close();
  page = await browser.newPage({ viewport: { width: 405, height: 720 } });
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
};
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const R = {};

// 每组都重新加载页面再开一局：状态干净（同一局里反复重置时伤害会随累计运行越来越低，原因未查明），也避开手动推进后切场景偶尔卡住
const fresh = async () => {
  await newPage();
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000, polling: 100 });
  await page.evaluate(async () => { const { Energy } = await import('./src/systems/energy.js'); Energy.canStart = () => true; window.__ES.scene.getScene('Menu').startStage(1, true, 'laser'); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && g.run.time < 1; }, null, { timeout: 20000, polling: 100 });
  await page.evaluate(async () => {
    const { Rng } = await import('./src/core/rng.js');
    const { SPECS } = await import('./src/config/specs.js');
    const { WEAPONS } = await import('./src/config/weapons.js');
    const game = window.__ES;
    game.loop.sleep();
    const gs = game.scene.getScene('Game');
    Rng.seed(8301);
    gs.spawner.update = () => {};
    gs.openLevelUp = () => {};
    gs.openRelic = () => {};
    gs.openActiveTip = () => {};
    gs.xp.add = () => {};
    if (gs.bosses) gs.bosses.schedule = null;
    gs.enemies.releaseAll();
    const p = gs.player;
    p.stats.maxHp = p.hp = 1e8;
    p.takeDamage = () => false;
    const B = (window.__B = { t: 0, gs, p, SPECS, WEAPONS });
    B.render = () => { const r = game.renderer; r.preRender(); game.scene.render(r); r.postRender(); };
    B.step = (n = 1, draw = false) => { for (let i = 0; i < n; i++) { B.t += 1000 / 30; game.scene.update(B.t, 1000 / 30); if (draw) B.render(); } };
    B.reset = () => {
      gs.enemies.releaseAll();
      for (const i of gs.weapons.owned.values()) if (i.destroy) i.destroy();
      gs.weapons.owned.clear();
      gs.weapons.consumed.clear();
      gs.weapons.add('laser');
      gs.actives.cd = 0;
      p.x !== undefined && p.sprite && p.sprite.setPosition(B.x0, B.y0);
      Rng.seed(8301);
    };
    B.x0 = p.x;
    B.y0 = p.y;
    B.skill = (id, lv, spec) => { const w = gs.weapons; if (!w.owned.has(id)) w.add(id); const i = w.owned.get(id); i.level = lv; if (spec) i.specWith(spec); return i; };
    B.dummy = (dx, dy, hp) => { const e = gs.enemies.spawn('slime', p.x + dx, p.y + dy, 1); e.maxHp = e.hp = hp; e.speed = 0; e.kbResist = 1; e.homeX = e.x; e.homeY = e.y; return e; };
    // 木桩不会自己走：没被吸住 / 控制时按史莱姆速度（70）走回原位，模拟真实敌人追着玩家回来（否则会被黑洞拖出射程再也打不到）
    B.walkHome = (e, dt = 1 / 30) => {
      if (e.dead || e.harmlessT > 0 || e.frozen > 0 || e.stun > 0) return;
      const dx = e.homeX - e.x, dy = e.homeY - e.y, d = Math.hypot(dx, dy);
      if (d < 1) return;
      const k = Math.min(1, (70 * dt) / d);
      e.x += dx * k; e.y += dy * k;
    };
  });
};

// 单体：kind = light / star / void；返回首击、击杀时间（秒）
const single = async (kind, hp, dist, boss = false) => {
  await fresh();
  return page.evaluate(({ kind, hp, dist, boss }) => {
    const B = window.__B, gs = B.gs;
    const laser = gs.weapons.owned.get('laser');
    let vo = null;
    if (kind === 'void') { laser.update = () => {}; vo = B.skill('voidorb', 5); }
    else { laser.level = 5; if (kind === 'star') laser.specWith(B.SPECS.laser); }
    const e = B.dummy(dist, 0, hp);
    const hp0 = e.hp;
    let first = null, t = 0, maxRamp = 1;
    const ticksAt = [];
    let lastTicks = 0;
    for (let f = 0; f < 30 * 700 && !e.dead && e.hp > 0; f++) { // 最长 700 秒（暗打 10 万血约 400 多秒）
      B.step(1);
      B.walkHome(e);
      if (boss && f === 0) e.boss = true; // 首领标记放在进网格之后（首领减免按 boss 标记结算）
      t = (f + 1) / 30;
      if (first === null && e.hp < hp0) first = +t.toFixed(2);
      if (laser.beams && laser.beams[0].ramp) maxRamp = Math.max(maxRamp, laser.beams[0].ramp);
      if (vo && (vo.ticks || 0) > lastTicks) { lastTicks = vo.ticks; if (ticksAt.length < 40) ticksAt.push(+t.toFixed(2)); }
    }
    const out = { kind, hp, dist, boss, first, kill: e.dead || e.hp <= 0 ? +t.toFixed(2) : null, maxRamp: +maxRamp.toFixed(2) };
    if (vo) out.ticksAt = ticksAt.slice(0, 16);
    return out;
  }, { kind, hp, dist, boss });
};

try {

  // ---------- 1) 光 / 灼星 / 暗 单体 ----------
  R.single = [];
  for (const hp of [1000, 5000, 20000, 100000]) for (const dist of [80, 330]) for (const kind of ['light', 'star', 'void']) R.single.push(await single(kind, hp, dist));
  R.boss = [];
  for (const kind of ['light', 'void']) R.boss.push(await single(kind, 20000, 200, true));
  const get = (k, hp, d) => R.single.find((r) => r.kind === k && r.hp === hp && r.dist === d) || {};
  for (const hp of [1000, 5000, 20000, 100000]) for (const d of [80, 330]) {
    const L = get('light', hp, d), S = get('star', hp, d), V = get('void', hp, d);
    // 暗打 10 万血要 430～700 秒（每次差很多），超过 700 秒没打死 = 比光慢，也算过；但一定要打到过（first）
    A(L.kill !== null && V.first !== null && L.kill < (V.kill ?? 700), `光单体领先暗 hp=${hp} d=${d} ${JSON.stringify([L.kill, V.kill])}`);
    A(S.kill !== null && S.kill <= L.kill + 0.05, `灼星不慢于普通光 hp=${hp} d=${d} ${JSON.stringify([S.kill, L.kill])}`);
  }
  A(get('light', 100000, 80).maxRamp <= 4.001 && get('star', 100000, 80).maxRamp > 6.5, `普通专注封顶 4 倍、灼星 7 秒后继续涨 ${JSON.stringify([get('light', 100000, 80).maxRamp, get('star', 100000, 80).maxRamp])}`);

  // ---------- 2) 规则细节：灼星曲线 / 换目标重置、暗每跳封顶与跳数、暗多目标 ----------
  await fresh();
  R.rules = await page.evaluate(() => {
    const B = window.__B, gs = B.gs, p = B.p;
    const r = {};
    const laser = gs.weapons.owned.get('laser');
    laser.level = 5;
    laser.specWith(B.SPECS.laser);
    const a = B.dummy(100, 0, 1e9);
    const ramps = {};
    for (let f = 1; f <= 30 * 9; f++) { B.step(1); if (f % 30 === 0) ramps[f / 30] = +laser.beams[0].ramp.toFixed(2); }
    r.starCurve = ramps; // 期望：第 7 秒 6，第 8 秒 6.15，第 9 秒 6.3
    const b = B.dummy(-100, 0, 1e9); // 先生成新目标再清旧目标（对象池会把旧对象复用成新目标）
    gs.combat.kill(a);
    B.step(3);
    r.switchRamp = +laser.beams[0].ramp.toFixed(2); // 换目标：重置到约 1
    gs.enemies.releaseAll();
    laser.update = () => {};
    const vo = B.skill('voidorb', 5);
    r.voidTick = { tick: vo.dv('tick'), range: vo.dv('range'), dmg: vo.stats.damage };
    const big = B.dummy(200, 0, 1e7); // 最大生命 1000 万：百分比封顶
    const small = B.dummy(200, 40, 1000); // 1000 血：2% = 20，不封顶
    const tickBig = vo.tickDamage({ dmg: vo.stats.damage * p.stats.damageMul }, big);
    const tickSmall = vo.tickDamage({ dmg: vo.stats.damage * p.stats.damageMul }, small);
    r.voidCap = { big: +tickBig.toFixed(1), small: +tickSmall.toFixed(1), collapseBig: +(tickBig * 3).toFixed(1) };
    gs.enemies.releaseAll();
    // 暗多目标：8 只 5000 血围在一处，一颗黑洞的总伤
    const pack = [];
    for (let i = 0; i < 8; i++) pack.push(B.dummy(220 + (i % 3) * 14, -20 + Math.floor(i / 3) * 14, 5000));
    const sum0 = pack.reduce((s, e) => s + e.hp, 0);
    vo.timer = 0;
    for (let f = 0; f < 30 * 6; f++) { B.step(1); for (const e of pack) B.walkHome(e); }
    r.voidPack = { dealt: Math.round(sum0 - pack.reduce((s, e) => s + Math.max(0, e.hp), 0)), ticks: vo.ticks || 0 };
    return r;
  });
  const RR = R.rules;
  A(RR.starCurve[7] >= 5.95 && RR.starCurve[7] <= 6.05 && Math.abs(RR.starCurve[9] - 6.3) < 0.05, `灼星第 7 秒 6 倍、之后每秒 +0.15 ${JSON.stringify(RR.starCurve)}`);
  A(RR.switchRamp < 1.2, `换目标专注重置 ${RR.switchRamp}`);
  A(RR.voidTick.tick === 0.6 && RR.voidTick.range === 350 && RR.voidTick.dmg === 35, `纯暗 0.6 秒 / 投放 350 / 基础 35 ${JSON.stringify(RR.voidTick)}`);
  A(RR.voidCap.big <= 140.5 && RR.voidCap.collapseBig <= 420.5 && Math.abs(RR.voidCap.small - 55) < 0.6, `暗每跳封顶 140、坍缩 420、低血不封顶 ${JSON.stringify(RR.voidCap)}`);

  // ---------- 3) 电：远端首击、每次施放命中数 ----------
  await fresh();
  R.chain = await page.evaluate(() => {
    const B = window.__B, gs = B.gs;
    gs.weapons.owned.get('laser').update = () => {};
    const ch = B.skill('chain', 5);
    const r = { range: ch.dv('range'), bounce: ch.dv('bounceRange'), cd: ch.stats.cooldown, dmg: ch.stats.damage };
    // 屏幕外 400（水平，半宽 360）在射程内也不打；屏幕内 460 远（竖直方向，屏幕半高 640）打得到
    const off = B.dummy(400, 0, 1e9);
    B.step(1);
    ch._hit.clear();
    r.offOnly = ch.firstTarget() === off;
    const on = B.dummy(0, 460, 1e9);
    B.step(1);
    ch._hit.clear();
    r.firstPick = ch.firstTarget() === on ? 'onscreen' : ch.firstTarget() === off ? 'offscreen' : 'none';
    gs.enemies.releaseAll();
    // 远端首击：一只 460 外（屏幕内）
    const far = B.dummy(0, -460, 1e9);
    ch.timer = 0;
    const h0 = far.hp;
    let t = null;
    for (let f = 0; f < 60 && t === null; f++) { B.step(1); if (far.hp < h0) t = +((f + 1) / 30).toFixed(2); }
    r.farFirstHit = t;
    gs.enemies.releaseAll();
    // 实际跳数：竖着一串 10 只（间距 184，都在屏幕里）
    const line = [];
    for (let i = 0; i < 10; i++) line.push(B.dummy((i % 2) * 140, -560 + i * 120, 1e9));
    let hits = 0;
    const real = ch.hit.bind(ch);
    ch.hit = (...a) => { hits++; return real(...a); };
    let casts = 0;
    const fire = ch.fire.bind(ch);
    ch.fire = () => { const ok = fire(); if (ok) casts++; return ok; };
    ch.timer = 0;
    B.step(90);
    r.perCast = +(hits / Math.max(1, casts)).toFixed(2);
    r.casts3s = casts;
    return r;
  });
  const C = R.chain;
  A(C.range === 480 && C.bounce === 220 && C.cd === 0.6 && C.dmg === 40, `纯电 480 / 220 / 0.6 秒 / 40 ${JSON.stringify(C)}`);
  A(!C.offOnly && C.firstPick === 'onscreen' && C.farFirstHit !== null, `电只打屏幕内、远端 460 首击 ${JSON.stringify(C)}`);
  A(C.perCast <= 14.01, `每次施放命中不超过 2 链 × 7 ${C.perCast}`);

  // ---------- 4) 土：实测每秒伤害（一只贴身木桩，三段全中） ----------
  await fresh();
  R.earth = await page.evaluate(() => {
    const B = window.__B, gs = B.gs;
    gs.weapons.owned.get('laser').update = () => {};
    const g = B.skill('guard', 5);
    const e = B.dummy(40, 0, 1e9);
    g.pulseT = 0.01;
    let sum = 0, hits = 0;
    const real = g.hit.bind(g);
    g.hit = (t, amount, ...a) => { if (t === e) { sum += amount; hits++; } return real(t, amount, ...a); }; // 只算震地本身（不含土的元素累积「崩裂」等按最大生命的部分）
    for (let f = 0; f < 30 * 24; f++) { B.step(1); e.x = e.homeX; e.y = e.homeY; e.kbX = 0; e.kbY = 0; } // 木桩钉在贴身位置（三段全中）
    return { pulse: g.stats.pulse, damage: g.stats.damage, dps: +(sum / 24).toFixed(2), hits };
  });
  A(R.earth.pulse === 2.4 && R.earth.damage === 54, `纯土 2.4 秒 / 每击 54（ES-BAL-13：27 → 54） ${JSON.stringify(R.earth)}`);

  // ---------- 5) 电帧耗时：改前（融合表）/ 改后（纯电表），同一后期密集场景 ----------
  const perf = async (old) => {
    await fresh();
    return page.evaluate((old) => {
      const B = window.__B, gs = B.gs, W = B.WEAPONS.chain;
      const keep = { pure: W.pure, pl: W.pureLevels };
      if (old) { delete W.pure; delete W.pureLevels; }
      try {
        const laser = gs.weapons.owned.get('laser');
        laser.level = 5;
        const ch = B.skill('chain', 5);
        for (let i = 0; i < 160; i++) { const a = i * 2.39996, r = 90 + (i % 40) * 13; const e = gs.enemies.spawn('slime', B.p.x + Math.cos(a) * r, B.p.y + Math.sin(a) * r * 1.4, 1e6); e.speed = 0; }
        let casts = 0;
        const fire = ch.fire.bind(ch);
        ch.fire = () => { const ok = fire(); if (ok) casts++; return ok; };
        B.step(20, true);
        const times = [];
        let peak = 0;
        for (let f = 0; f < 300; f++) {
          const t0 = performance.now();
          B.step(1, true);
          times.push(performance.now() - t0);
          let n = 0;
          for (const o of gs.children.list) if (o.type === 'ParticleEmitter' && o.getAliveParticleCount) n += o.getAliveParticleCount();
          peak = Math.max(peak, n);
        }
        times.sort((a, b) => a - b);
        return { old, casts, median: +times[150].toFixed(2), p95: +times[284].toFixed(2), particlePeak: peak };
      } finally {
        if (old) { W.pure = keep.pure; W.pureLevels = keep.pl; }
      }
    }, old);
  };
  R.perf = { before: await perf(true), after: await perf(false), env: 'CI 无头 Chromium（SwiftShader 软件渲染，桌面），未测真机' };
  A(R.perf.after.casts >= R.perf.before.casts, `纯电施放次数不少于改前 ${JSON.stringify(R.perf)}`);
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
