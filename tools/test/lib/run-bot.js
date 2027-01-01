// 同种子整局（ES-REC-01）：一局从开局打到通关 / 死 / 到点，逻辑每步 1/30 秒，由脚本推进；升级、宝箱、事件、技能点都走游戏自己的流程，只把「弹窗等人点」换成机器人当场选。
// 可复现：全新存档、固定日期、固定种子（Math.random 也固定）、实时循环停掉，所以同一份代码 + 同样的参数 = 逐位相同的结算（digest）。
// 记录是旁听：只听战斗总线、包一层受伤，不改数值；record = false 时一样都不装，digest 要和开着时一样（check-record.mjs 量）。
// 逻辑帧 = 推进一步的耗时；渲染帧 = 每 30 秒单独画几张量的（无头浏览器软件渲染，只能前后比，不是真机帧率），两样分开记。
/**
 * @module M10
 * @feature ES-REC-01.a
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读游戏状态、不改数值；同参数重放 digest 相同；关掉记录 digest 也相同；机器人结果不代替真人
 * @depends M12/GameScene.step openLevelUp openRelic openEncounter openPotions, M02/upgrades.choices apply, M12/encounters.open
 * @verify tools/test/check-record.mjs
 * @evidence pending
 * @completed pending
 */
const DAY = Date.UTC(2026, 11, 27, 4); // 敌情、每日这些看日期的都按这一天算
export const POPUPS = { level: '升级', relic: '遗物', event: '事件', tip: '教学', power: '强化' };

/**
 * 打一局。opts：stage、main（起始技能 id）、seed、
 *   els    只学这几个技能（id 数组；不给 = 像会玩的人那样随便学、能融合就融合、能觉醒就觉醒），[] = 纯系（只有起始技能）
 *   trials 打开哪些试验（config/trials.js 的 id 数组）  grow 每个元素研修几级（0 = 白板号）  character 角色
 *   limit  最多打多少秒（不给 = 关底时间 + 180）  record 记不记  render 量不量渲染帧  shots 哪几秒截图  mortal false = 打不死（只看节奏）
 *   regalia 开局带哪件圣器（元素；要同时打开试验 regalia）
 *   realm  打哪个秘境（stage 不用）  legend 带哪件领域传奇（hourglass / eternal；不给 = 不带，也不借）
 *   tune   秘境试数值：{ hp 怪血, dmg 怪伤害, xp 经验, boss 首领血另乘, n 每队几只 × }
 *   mode   领域什么时候开：auto 攒满就开 / hand 看见精英、首领或被围紧才点；不给 = 智能  chain 秘境连着选卡的间隔 { gap, wait }
 *   settings 画质、震动、飘字 { fx: high / mid / low, shake, numbers }
 *   solo   独立无尽  thin 领域的满屏画隔几步才画一次（只省时间：画不影响打，要量画面的那几步照画；不给 = 每步都画）
 */
export async function playRun(browser, url, opts) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 640 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.addInitScript((day) => {
    const R = Date, t0 = R.now();
    let at = null; // null = 开机时照常走，接管以后只跟着局内时间走
    const now = () => (at === null ? day + (R.now() - t0) : at);
    window.Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(now()); } static now() { return now(); } };
    window.__clock = { take: () => { at = day + 1e6; }, add: (ms) => { at += ms; } };
  }, DAY);
  try {
    await page.goto(url, { timeout: 90000 });
    await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 90000 });
    await page.evaluate(start, opts);
    let out;
    do { out = await page.evaluate(advance, 30); } while (!out);
    return { ...out, errors };
  } finally {
    await ctx.close();
  }
}

/* ---- 下面两个函数在页面里跑 ---- */

async function start(o) {
  const { Save } = await import('./src/systems/save.js');
  const { STUDY_ELEMENTS } = await import('./src/config/study.js');
  const { Rng } = await import('./src/core/rng.js');
  const game = window.__ES, sm = game.scene;
  game.loop.stop();
  window.__clock.take();
  let a = (o.seed * 0x9e3779b9) | 0;
  Math.random = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  Save.data.trials = o.trials || [];
  if (o.settings) Save.data.settings = { ...Save.data.settings, ...o.settings }; // 画质、震动、飘字（check-quality）
  if (o.pace) Object.assign((await import('./src/config/game.js')).PACE, o.pace); // 试不同的开场节奏
  if (o.stage > 1) { Save.data.unlocked = o.stage; for (let n = 1; n < o.stage; n++) Save.data.best[n] = { cleared: true, time: 600, kills: 1, stars: 1 }; }
  if (o.grow) Save.data.study = Object.fromEntries(STUDY_ELEMENTS.map((el) => [el, o.grow]));
  if (o.regalia) Save.data.regalia = { own: [o.regalia], by: { [o.character || 'wanderer']: o.regalia } };
  if (o.realm) { Save.data.best[3] = { cleared: true, time: 600, kills: 1, stars: 1 }; Save.data.realm = { aim: null, miss: {}, got: {}, clears: 1, last: 0 }; if (o.legend) Save.data.runes = { list: [{ id: 1, el: 'water', q: 1, l: [['xp', 1]], d: o.legend }], on: [1], next: 2, seen: 1 }; }
  if (o.chain) Object.assign((await import('./src/config/game.js')).CHAIN, o.chain); // 秘境连着选卡：试不同的间隔
  if (o.realm && o.tune) { const d = (await import('./src/config/realms.js')).REALMS[o.realm], t = o.tune; for (const [k, f] of [['hp', 'hpMul'], ['dmg', 'dmgMul'], ['xp', 'xpMul'], ['boss', 'bossHp']]) if (t[k]) d[f] = t[k]; if (t.n) for (const w of d.packs) w.n = w.n.map((x) => x * t.n); }
  const step = (n = 1) => { for (let k = 0; k < n; k++) { window.__clock.add(1000 / 30); sm.update(Date.now(), 1000 / 30); } };
  sm.getScene('Menu').scene.start('Game', { stage: o.stage, main: o.main, seed: (o.seed * 7919) >>> 0, character: o.character || undefined, endless: o.solo ? 'solo' : undefined, realm: o.realm || undefined });
  const G = sm.getScene('Game');
  // Game 一准备好就停 HUD，开局第 0 步起由机器人推进
  for (let k = 0; k < 600 && !(G.sys.isActive() && G.run && G.run.time < 1); k++) { sm.processQueue ? sm.processQueue() : step(); if (!(G.sys.isActive() && G.run)) await new Promise((ok) => setTimeout(ok, 5)); }
  if (!G.run) throw new Error('Game did not start');
  sm.processQueue && sm.processQueue();
  const hud = sm.getScene('Hud');
  const gs = G, run = gs.run, p = gs.player, u = gs.upgrades, w = gs.weapons, en = gs.encounters;
  const last = gs.stage.bosses[gs.stage.bosses.length - 1].at;
  const R = (window.__R = {
    o, end: null, limit: o.limit || last + 180, last, digest: [], nextDigest: 30, logic: [], render: [], shots: [], frames: 0,
    pops: [], first: {}, hurtBy: {}, reactAt: {}, marks: [], near: 0, spikes: 0, stats: {},
  });
  const mark = (k) => { if (R.first[k] === undefined) R.first[k] = +run.time.toFixed(1); };
  const pop = (kind, more) => { if (o.record !== false) R.pops.push({ t: +run.time.toFixed(1), kind, lv: run.level, ...more }); };
  if (o.mortal === false) p.immortal = true;

  // 选卡：觉醒主角 > 不带主角的融合 > 别的觉醒 > 带主角的融合 > 升起始 > 升已有 > 学新的 > 词缀 > 被动。els：名单外的不学、不融合，没有想要的就跳过
  const allow = o.els ? new Set([o.main, ...o.els]) : null;
  // fuse：先等融合，融合出来以前不拿觉醒（两种元素的对照局不这样就永远先觉醒、合不成）
  const early = (c) => o.fuse && c.kind === 'spec' && ![...w.owned.values()].some((i) => i.fusion);
  const ok = (c) => !early(c) && !(o.deep === false && c.kind === 'grow' && !(w.owned.get(c.id) || {}).fusion) && (!allow || (c.kind === 'weapon' ? allow.has(c.id) : c.kind === 'fusion' ? o.els.length > 0 : true));
  const special = (c) => (c.kind === 'spec' ? (c.id === o.main ? 0 : 2) : [c.id, c.material].includes(o.main) ? 3 : 1);
  // 成品成长（T-116）：side = a 一直选第一种元素 / b 第二种 / m（默认）轮着来；deep = false 不拿觉醒的深化
  const lean = (c) => { const inst = w.owned.get(c.id), els = u.candidates().filter((x) => x.kind === 'grow' && x.id === c.id).map((x) => x.el), i = els.indexOf(c.el); return o.side === 'a' ? i : o.side === 'b' ? 1 - i : i === inst.grown.length % 2 ? 0 : 1; };
  const rank = (c) => (c.kind === 'grow' ? 0.5 + lean(c) / 10 : c.pairs || c.kind === 'spec' || c.kind === 'fusion' || c.kind === 'awaken' ? 0 : c.kind === 'weapon' && c.id === o.main ? 1 : c.kind === 'weapon' && !c.isNew ? 2 : c.kind === 'weapon' ? 3 : c.kind === 'affix' ? 4 : c.kind === 'passive' ? 5 : c.kind === 'heal' ? 8 : 6);
  const choose = (cards) => {
    const flat = cards.map((c) => (c.pairs ? { ...c, pairs: c.pairs.filter(ok).sort((x, y) => special(x) - special(y)) } : c)).filter((c) => (c.pairs ? c.pairs.length : ok(c)));
    const c = [...flat].sort((x, y) => rank(x) - rank(y))[0];
    if (!c || (c.kind === 'heal' && cards.length > 1)) return { kind: 'skip', id: 'skip', name: '跳过' };
    return c.pairs ? c.pairs[0] : c.routes && c.routes.length > 1 ? { ...c, routes: undefined, route: c.routes[0].id, awaken: c.routes[0].cfg } : c;
  };
  let burst = 0;
  gs.openLevelUp = () => {
    const n = gs.xp.batch ? gs.xp.pending : 1;
    for (burst = 0; burst < n && gs.xp.pending > 0 && !(burst && gs.potions.collect()); burst++) pickOne();
    gs.xp.since = 0;
  };
  const pickOne = () => {
    const cards = u.choices(3), c = choose(cards), real = cards.filter((x) => x.kind !== 'heal').length;
    pop('level', { n: real, pick: c.kind === 'weapon' ? (c.isNew ? 'new' : 'up') : c.kind, id: c.kind === 'fusion' ? c.fusion.key : c.id, more: burst > 0 || undefined });
    if (!gs.potions.putBack(c) && u.apply(c) !== false) { gs.xp.pending--; gs.potions.learned(c); gs.relics.acts.picked(cards, c); }
    if (c.kind === 'fusion' || c.kind === 'spec' || c.kind === 'awaken') { mark(c.kind === 'fusion' ? 'fusion' : 'awaken'); mark('final'); }
    if (c.kind === 'weapon' || c.kind === 'grow') R.first.lastSkill = +run.time.toFixed(1); // 末张技能卡：一直更新到最后一次
    if (c.kind !== 'heal' && c.kind !== 'skip') { mark('choice'); R.first.lastChoice = +run.time.toFixed(1); }
  };
  gs.openSpare = () => { const c = gs.relics.acts.nextSpare(); if (c) u.apply(c.pairs ? c.pairs[0] : c.routes && c.routes.length > 1 ? { ...c, routes: undefined, route: c.routes[0].id, awaken: c.routes[0].cfg } : c); };
  gs.openRelic = () => {
    const cards = gs.relics.offer(3);
    gs.relicPending--;
    if (!cards.length) { gs.xp.pending++; return; }
    pop('relic', { id: cards[0].id });
    gs.xp.since = 0;
    gs.relics.add(cards[0].id);
  };
  gs.openEncounter = () => {
    const kind = en.pending, ev = en.open(kind);
    en.pending = null;
    if (!ev) { pop('event', { id: kind, pick: 'none' }); return; }
    const c = ev.cards[0];
    pop('event', { id: kind, pick: c.id });
    gs.xp.since = 0;
    ev.pick(c);
    if (gs.storm && c.id !== 'leave' && !c.later) gs.storm.event(kind);
  };
  gs.openCards = (ev) => { // 第一次融合选投哪一边（元素风暴）：投点数多的那一边
    const pts = gs.resonance.points, c = [...ev.cards].sort((a, b) => (pts[b.id] || 0) - (pts[a.id] || 0))[0];
    pop('event', { id: 'storm', pick: c.id });
    ev.pick(c);
  };
  // 主线元素领域（T-156）：主领域选第一种学过的，共鸣优先别的元素，终阶 o.trait（默认逆转 / 再临）；释放方式不动（智能）
  if (gs.storm && gs.storm.domain && o.debut === false) gs.storm.d.debut = false; // 首关提前（T-164）关掉，用来前后对照
  if (gs.storm && gs.storm.domain) gs.storm.choose = () => {
    const S = gs.storm, d = S.d, k = S.phase;
    if (k === 0) d.main = d.known[0]; else if (k === 1) d.sub = (o.pure ? null : d.known.find((el) => el !== d.main)) || d.main; else if (k === 2) d.trait = o.trait || 'echo';
    if (o.mode) d.mode = o.mode === 'auto' ? 2 : 1;
    S.due = S.settings = false; S.timer = 0; gs.xp.since = 0;
    pop('event', { id: 'domain', pick: [d.main, d.sub, d.trait][k] });
    mark('domainPick');
  };
  if (gs.storm && gs.storm.domain && o.thin) { // 每步重画一张满屏大图，五局一起跑要四十多分钟（2027-01-01）；量渲染、截图前的几步不省
    const S = gs.storm, paint = S.draw.bind(S), soon = (at) => at !== undefined && run.time > at - 0.2;
    S.draw = (ports) => { if (R.frames % o.thin === 0 || soon(R.nextDigest) || soon((o.shots || [])[0])) paint(ports); };
  }
  // 第一次：选到主领域、能量充满、真的展开、展开以后真的打到怪；之后只数次数
  if (gs.storm && gs.storm.domain) {
    const S = gs.storm, up = S.update.bind(S), go = S.launch.bind(S);
    R.domain = { opens: [], press: [], up: 0 };
    // 手动（o.mode）：hand = 屏上有精英、首领，或者被围紧才点；auto = 攒满就开；不给 = 智能
    const tap = () => { if (o.mode !== 'hand' || S.act || S.echoWait || S.charge < 100 || S.due) return; if (S.pressure >= 0.62 || gs.enemies.list.some((e) => !e.dead && (e.elite || e.boss) && Math.hypot(e.x - p.x, e.y - p.y) < 420)) S.cast = true; };
    S.update = (dt) => { tap(); up(dt); R.domain.tally = { ...S.tally }; if (S.act) R.domain.up += dt; if (S.charge >= 100) mark('domainFull'); if (run.time > 40 && run.time < 70 && R.frames % 15 === 0) R.domain.press.push(+S.pressure.toFixed(2)); };
    S.launch = (el, sub, dur, first, restore) => {
      if (first && !restore) { R.domain.opens.push(+run.time.toFixed(1)); mark('domainOpen'); }
      go(el, sub, dur, first, restore);
      const src = S.act && S.act.src, hit = src && src.hit;
      if (hit) src.hit = (...a) => { mark('domainHit'); return hit(...a); };
    };
  }
  // 风把状态带给原来没有的怪几次（T-128：研究经验按伤害算，风的功劳看不见，这里单独数）
  let carried = 0;
  { const st = gs.combat.status, real = st.carryTo.bind(st); st.carryTo = (e, c) => { const had = st.isCarried(e, c.kind); real(e, c); if (!had && st.isCarried(e, c.kind)) carried++; }; }
  if (gs.storm && o.stormBase) gs.storm.ownGain = false; // 充能只算基础版，不算本系补偿（T-110 对照）
  gs.openActiveTip = (cfg) => { gs.activeTip = null; const seen = Save.data.seenActiveTips || (Save.data.seenActiveTips = {}); seen[cfg.key] = true; pop('tip', { id: cfg.key }); };
  gs.openPotions = () => { gs.potions.again = false; };
  gs.endRun = (victory) => { if (!R.end) { run.over = true; R.end = { victory, t: +run.time.toFixed(1) }; } };

  if (o.record !== false) {
    gs.bus.on('kill', () => mark('kill'));
    gs.bus.on('reaction', (e) => { const m = Math.floor(run.time / 60), r = (R.reactAt[e.name] = R.reactAt[e.name] || { n: 0, by: {}, min: [] }); r.n++; r.by[e.src || '?'] = (r.by[e.src || '?'] || 0) + 1; r.min[m] = (r.min[m] || 0) + 1; });
    const td = p.takeDamage.bind(p);
    p.takeDamage = (amount, kind = 'other') => {
      const hp0 = p.hp, hit = td(amount, kind);
      if (hit) {
        let who = kind, top = 0;
        if (kind === 'contact') for (const e of gs.enemies.pool.active) if (!e.dead && e.damage > top && Math.hypot(e.x - p.x, e.y - p.y) < e.radius + p.radius + 6) { top = e.damage; who = (e.boss ? '首领 ' : e.elite ? '精英 ' : '') + e.typeId; }
        const h = (R.hurtBy[who] = R.hurtBy[who] || { n: 0, hp: 0, first: +run.time.toFixed(1) });
        h.n++; h.hp += hp0 - p.hp;
      }
      return hit;
    };
  }

  // 走位：每 0.2 秒看 16 个方向，不让怪贴身，又把最近的怪留在打得到的距离；顺路捡经验，事件点和宝箱会去拿；预警圈里往外跑
  const REACH = { laser: 200, voidorb: 210, flame: 130, nova: 105, chain: 230, tornado: 170, orbit: 95, trail: 110, guard: 85 }, reach = REACH[o.main] || 150;
  let dir = { x: 0, y: 0 }, cur = -1, wait = 0;
  gs.inputCtl.getDirection = () => dir;
  const full = (p.stats.moveSpeed || 230) * 0.8;
  const goals = () => { const g = []; if (en && en.active) g.push(en.active); for (const c of gs.pickups.pool.active) g.push({ x: c.bx, y: c.by }); if (gs.storm && gs.storm.eye) g.push(gs.storm.eye); return g; };
  const kite = () => {
    if (wait-- > 0) return;
    wait = 5;
    const near = [], gems = [], aims = goals();
    for (const e of gs.enemies.pool.active) if (!e.dead && Math.abs(e.x - p.x) < 700 && Math.abs(e.y - p.y) < 800) near.push(e);
    for (const g of gs.xp.pool.active) { if (Math.abs(g.x - p.x) < 420 && Math.abs(g.y - p.y) < 420) gems.push(g); if (gems.length >= 60) break; }
    // 首领新打法（试验 golem）画在地上的危险：地缝、雷柱、冰枪落点、孢子、水墙、石巨人冲锋的路。没打开时 driver 是空的，结果和以前逐局一样
    const D = gs.bosses.driver, G = gs.terrain, drawn = (x, y) => {
      if (G && G.risky && G.risky(x, y, 40)) return true; // 地缝、雷柱、孢子
      if (!D) return false;
      if (D.marks && D.marks.some((m) => D.inside(m, x, y, 48))) return true;
      if (D.pods && D.pods.some((q) => Math.hypot(q.x - x, q.y - y) < 80)) return true;
      if (D.walls && D.walls.some((w) => D.gapTo(w, { x, y }) < 48)) return true;
      if (D.lane && (D.state === 'aim' || D.state === 'rush')) { const e = D.e, dx = x - e.x, dy = y - e.y, u = dx * D.ux + dy * D.uy; return u > 0 && Math.abs(dy * D.ux - dx * D.uy) < e.radius + 58; }
      return false;
    };
    let best = 1e18, k1 = -1;
    for (let k = -1; k < 16; k++) {
      const an = (k / 16) * Math.PI * 2, s = k < 0 ? 0 : full * 0.4, x = p.x + Math.cos(an) * s, y = p.y + Math.sin(an) * s;
      let c = k === cur ? 0 : 0.0003, low = 1e9;
      for (const e of near) {
        const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1, m = Math.min(d, (e.speed || 60) * 0.4);
        const far = Math.hypot(e.x + (dx / d) * m - x, e.y + (dy / d) * m - y), gap = Math.max(5, far - (e.radius || 20) - 18);
        if (far < low) low = far;
        if (gap < 70) c += (1 / gap - 1 / 70) ** 2 * 4;
      }
      c += (Math.max(0, Math.min(low, 700) - reach) / 100) * 0.004;
      for (const q of gs.bosses.slams) if (q.t >= 0 && Math.hypot(x - q.x, y - q.y) < q.slam.radius + 30) c += 1;
      if (drawn(x, y)) c += 1; // 首领新打法画出来的范围，和老的落点圈一样看得见
      for (const g of gems) c -= 0.02 / (Math.hypot(g.x - x, g.y - y) + 90);
      for (const g of aims) c += Math.hypot(g.x - x, g.y - y) * 0.00004;
      if (c < best) { best = c; k1 = k; }
    }
    cur = k1;
    dir = k1 < 0 ? { x: 0, y: 0 } : { x: Math.cos((k1 / 16) * Math.PI * 2) * 0.8, y: Math.sin((k1 / 16) * Math.PI * 2) * 0.8 };
  };
  const press = () => {
    const A = gs.actives;
    if (!A.main || !A.ready) return;
    const close = ['gale', 'armor', 'bulwark'].includes(A.cfg.active);
    let c1 = 0, c2 = 0, boss = false;
    for (const e of gs.enemies.pool.active) { if (e.dead) continue; const q = Math.hypot(e.x - p.x, e.y - p.y); if (q < 115) c1++; if (q < 260) { c2++; if (e.boss) boss = true; } }
    if (close ? c1 >= 3 : c2 >= 8 || boss) A.trigger();
  };
  const build = () => [...w.owned.values()].map((i) => (i.fusion ? i.fusion.name : i.spec ? `${i.def.name}·${i.spec.name}` : `${i.def.name}${i.level}`)).concat(w.kept ? `（留 ${w.kept.def.name}）` : []).join(' ');
  const digest = () => R.digest.push([run.time.toFixed(2), run.level, run.kills, p.hp.toFixed(1), p.x.toFixed(1), p.y.toFixed(1), Rng.state(), run.gold, gs.enemies.count, build()].join('|'));

  // 画一张：量渲染耗时（读一个像素逼它画完），要截图就顺手留下
  const gl = game.renderer.gl, px = new Uint8Array(4);
  const draw = () => {
    const t = performance.now();
    game.renderer.preRender();
    sm.render(game.renderer);
    game.renderer.postRender();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return performance.now() - t;
  };

  window.__advance = (sec) => {
    if (hud.sys.isActive()) hud.sys.pause();
    const until = run.time + sec;
    while (run.time < until && !R.end && run.time < R.limit) {
      kite();
      press();
      const t = performance.now();
      step();
      const ms = performance.now() - t;
      gs.cameras.main.preRender(); // 镜头每步跟上主角：按屏幕找怪、屏幕外回收都看它
      if (gs.potions && p.hp < p.stats.maxHp * 0.5) gs.potions.drink();
      R.frames++;
      if (o.record !== false) {
        R.logic.push(ms);
        if (ms > 16) R.spikes++;
        const m = Math.floor(run.time / 60);
        if (!R.marks[m]) R.marks[m] = { lv: run.level, kills: run.kills, points: gs.potions.n, alive: gs.enemies.count, hp: Math.round((p.hp / p.stats.maxHp) * 100) };
        if (gs.bosses.boss && gs.bosses.bossFinal) mark('boss');
        if (run.sweep) mark('bossDead');
        if (gs.xp.pool.active.length > (R.stats.gems || 0)) R.stats.gems = gs.xp.pool.active.length;
        if (gs.enemies.count > (R.stats.enemies || 0)) R.stats.enemies = gs.enemies.count;
        if (gs.realmRun) R.stats.realm = gs.realmRun.stats;
        if (run.regalia) R.stats.regalia = run.regalia;
        if (gs.foes && gs.foes.on) R.stats.foes = gs.foes.stats.groups;
        if (gs.storm && gs.storm.log) R.stats.storm = gs.storm.log;
        if (gs.land && gs.land.cfg) R.stats.land = { n: gs.land.n, moves: gs.land.moves, ...gs.land.sum() };
      }
      if (run.time >= R.nextDigest) {
        digest();
        R.nextDigest += 30;
        if (o.render) { draw(); for (let k = 0; k < 4; k++) R.render.push(draw()); }
      }
      if (o.shots && o.shots.length && run.time >= o.shots[0]) {
        const at = o.shots.shift();
        hud.sys.resume(); // HUD 平时停着：截图前补几帧
        for (let k = 0; k < 3; k++) hud.sys.step(Date.now(), 1000 / 30);
        hud.sys.pause();
        draw();
        R.shots.push([at, game.canvas.toDataURL('image/png')]);
      }
    }
    if (!R.end && run.time < R.limit) return null;
    digest();
    gs.settle();
    const pct = (xs, q) => { const v = xs.slice().sort((x, y) => x - y); return v.length ? +v[Math.min(v.length - 1, Math.floor(v.length * q))].toFixed(2) : null; };
    const L = gs.combat.ledger.summary(), rw = gs.reward || {};
    const base = {
      stage: o.stage, main: o.main, seed: o.seed, els: o.els || null, trials: run.trials || [], solo: !!o.solo, record: o.record !== false,
      time: +run.time.toFixed(1), result: R.end ? (R.end.victory ? '通关' : '死亡') : '到点', level: run.level, kills: run.kills, build: build(), fx: (Save.data.settings || {}).fx || 'high', digest: R.digest, shots: R.shots,
      canvas: [gs.storm && gs.storm.domain ? gs.storm.d.main : '', ...Object.keys(game.textures.list).filter((k) => k.startsWith('storm-celestial'))], // 领域背景用了哪几张画布（T-180）
      reward: { gold: run.gold, total: rw.total || 0, stars: rw.stars || 0, cores: rw.cores || 0, shards: (run.loot && run.loot.got) || {}, relics: [...gs.relics.owned] },
    };
    if (o.record === false) return base;
    return {
      ...base, domain: R.domain, first: R.first, last: R.last, pops: R.pops, marks: R.marks, resonance: { ...gs.resonance.points },
      hurt: Object.entries(R.hurtBy).map(([who, h]) => ({ who, n: h.n, hp: Math.round(h.hp), first: h.first })).sort((x, y) => y.hp - x.hp),
      damage: L.rows.slice(0, 14).map((r) => ({ name: r.name, eff: r.eff, share: +r.share.toFixed(3), kills: r.kills })), perMin: L.perMin,
      reactions: R.reactAt, stats: { ...R.stats, work: { byEl: Object.fromEntries(Object.entries(gs.combat.ledger.byEl).map(([k, v]) => [k, Math.round(v)])), blocked: gs.shotsBlocked || 0, cuts: (gs.behaviors.stats && gs.behaviors.stats.dashCut) || 0, carried }, points: gs.potions.n, drunk: gs.potions.used, bosses: run.bossKills },
      logicMs: { p50: pct(R.logic, 0.5), p95: pct(R.logic, 0.95), max: pct(R.logic, 1), over16: R.spikes, frames: R.frames },
      renderMs: o.render ? { p50: pct(R.render, 0.5), p95: pct(R.render, 0.95), frames: R.render.length } : null,
    };
  };
}

function advance(sec) { return window.__advance(sec); }
