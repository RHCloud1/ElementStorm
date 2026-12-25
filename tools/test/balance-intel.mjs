// 敌情实测（ES-INTEL-01，负责人 2026-12-24：「数量多血量少的怪为主，开局就应该选 aoe；怪少血厚就可以选光暗」「带突进的怪不能大量刷 不然难度太高」）：
// 同一个种子、同一个机器人、同一套选卡，把每个起始元素放进 原刷怪表 / 虫潮 / 重甲 / 突袭 四种开局各打 100 秒，回答三个问题：
//   1. 选对元素是不是更快（90 秒时的等级、击杀、打掉的血）；2. 选错是不是只慢一点（不会暴毙）；3. 突袭会不会比原来难太多（掉血、死亡率）。
// 机器人（像真人那样边躲边打）：每 0.2 秒看 16 个方向，不让怪贴到身上，又把最近的怪留在起始技能打得到的距离（REACH），顺路捡经验；预警圈里往外跑。
//   升级先拿起始技能的升级卡，没有就拿第一张；选卡不暂停。首领、精英照常。bot=circle：绕圈（半径 120、速度 60%，不躲普通怪），当「站着不太动」的下限看。
// ids 里可以写 laser.armor+rush 只测这几类（省时间）；后面加 @thick=2@weak=1.5 临时换这一类的数值（config/intel.js INTEL 里的字段），调数用；@dmg1=1.4 = 起始技能 1 级伤害 ×1.4（@dmg2 ～ @dmg5 同理）；@crowd=30 = 开局场上满 30 只就先不来（正式是 config/intel.js CROWD）。都只在这一页里换。
// 用法（GitHub Actions balance.yml，groups=intel / intel-circle）：node balance-intel.mjs [url] [outDir] [seeds=6] [ids=laser] [stage=2] [bot=kite] → intel-<id>.json / intel-<id>.md
/**
 * @module M10
 * @feature ES-BAL-11
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读游戏状态、不改数值；机器人结果不代替真人
 * @depends config/intel.js applyIntel, M05/spawner, M02/upgrades.choices apply
 * @verify tools/test/balance-intel.mjs
 * @evidence pending
 * @completed pending
 */
import fs from 'node:fs';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const [S0, S1] = String(process.argv[4] || 6).includes('-') ? String(process.argv[4]).split('-').map(Number) : [1, +(process.argv[4] || 6)]; // 40 = 种子 1～40；41-80 = 只打这一段，几个任务分着打
const SEEDS = S1 - S0 + 1;
const IDS = (process.argv[5] || 'laser').split(',').map((s) => s.trim()).filter(Boolean);
const STAGE = +(process.argv[6] || 2);
const BOT = process.argv[7] || 'kite';
const LIMIT = 100;
// 每个起始技能打一级怪时站多远（最近的怪离主角中心多少像素）：贴身的环放近一点，射程长的站远一点
const REACH = { laser: 200, voidorb: 210, flame: 130, nova: 105, chain: 230, tornado: 170, orbit: 95, trail: 110, guard: 85 };
const ALL_KINDS = ['base', 'swarm', 'armor', 'rush'];
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
const pages = await Promise.all([0, 1, 2, 3].map(async () => { // 四个页面一起打（各自一份存档）；同时开，先开的先画起来会把后开的拖到超时
  const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  await page.goto(url, { timeout: 90000 });
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 90000 });
  return page;
}));

async function runOne(page, id, kind, seed, tweak) {
  await page.evaluate(() => {
    const sm = window.__ES.scene;
    for (const k of ['LevelUp', 'Pause', 'ActiveTip', 'GameOver', 'Hud', 'Game']) { const sc = sm.getScene(k); if (sc && (sc.sys.isActive() || sc.sys.isPaused())) sm.stop(k); }
    if (!sm.getScene('Menu').sys.isActive()) sm.start('Menu');
  });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 60000 });
  await page.waitForTimeout(60);
  await page.evaluate(async ({ id, kind, seed, stage, tweak }) => {
    const { Rng } = await import('./src/core/rng.js');
    const { Save } = await import('./src/systems/save.js');
    const { applyIntel, applyTide, INTEL, DASH } = await import('./src/config/intel.js');
    if (tweak.some(([k]) => /^dmg\d$/.test(k))) { // 起始技能某一级的伤害临时乘一下（每局从原值算，不累乘）
      const { WEAPONS } = await import('./src/config/weapons.js');
      const T = WEAPONS[id].pureLevels || WEAPONS[id].levels, base = (window.__dmg0 = window.__dmg0 || {});
      base[id] = base[id] || T.map((L) => L.damage);
      T.forEach((L, i) => { const m = tweak.find(([k]) => k === `dmg${i + 1}`); if (base[id][i]) L.damage = base[id][i] * (m ? m[1] : 1); });
    }
    if (tweak.some(([k]) => /^pc(ap|boss)$/.test(k))) { // @pcap=12 @pcboss=0.25：极寒奇点百分比伤害的上限（基础的几倍，0 = 不封顶）和首领减免（T-102）
      const { PAIRS } = await import('./src/config/fusions.js');
      const m = PAIRS.find((p) => p.host === 'voidorb' && p.els.includes('ice')).mods, q = Object.fromEntries(tweak);
      if (q.pcap !== undefined) m.pctCap = q.pcap;
      if (q.pcboss !== undefined) m.pctBoss = q.pcboss;
    }
    const T = Object.fromEntries(tweak);
    if (id === 'voidorb') { // 黑洞（ES-HOLE-01）：@near1= / @far= 换远近倍数（far 每一级都换）
      const { WEAPONS } = await import('./src/config/weapons.js'), P = WEAPONS.voidorb.pureLevels, h0 = (window.__hole0 = window.__hole0 || P.map((L) => ({ near: L.near, far: L.far })));
      P.forEach((L, i) => { L.far = T.far ?? h0[i].far; L.near = (i === 0 && T.near1) || h0[i].near; });
    }
    if (kind !== 'base') for (const [k, v] of tweak) if (/^dash/.test(k)) DASH[k.slice(4)] = v; else if (!/^(dmg|near1|far|brave|nopin|noroom|keep|sink|oldspawn|whole|flankopen|rules|mortal|btn|afk|wdr|wreg|wfrom|rune|auto|mate|bosslog|pc|tide)/.test(k)) INTEL[kind][k] = v; // @crowd= 场上上限、@calm= 掺多少慢怪、@xp= 经验倍数、@dashfrom= / @dashmax= / @dashgap= 突进怪
    const { stageAt } = await import('./src/config/stages.js');
    delete Save.data.best[stage];
    { // @rune=5：带三枚这一档的元素核心（1 白～5 橙），起始元素一枚 + 按种子轮的另外两种；不写 = 没带（ES-RUNE-01）
      const { Runes } = await import('./src/systems/runes.js'), C = await import('./src/config/runes.js'), { WEAPONS } = await import('./src/config/weapons.js'), { elementOfSkill } = await import('./src/config/fusions.js');
      Save.data.runes = { list: [], on: [], next: 1, seen: 0 };
      if (T.rune) {
        let k = seed * 7919 + 13;
        const rnd = () => ((k = (k * 48271) % 2147483647) / 2147483647), own = elementOfSkill(WEAPONS[id]), rest = C.RUNE_ELEMENTS.filter((e) => e !== own);
        const els = [own, rest.splice(Math.floor(rnd() * rest.length), 1)[0], rest.splice(Math.floor(rnd() * rest.length), 1)[0]];
        for (const el of els) Runes.equip(Runes.add(C.rollRune(el, T.rune, rnd)).rune.id);
      }
    }
    const sm = window.__ES.scene, G = sm.getScene('Game'), proto = Object.getPrototypeOf(G);
    window.__gameUpdate = proto.update;
    window.__realRandom = window.__realRandom || Math.random;
    G.update = function () {};
    G.create = function (data) {
      let a = seed * 0x9e3779b9;
      Math.random = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      Rng.seed(seed * 0x9e3779b9);
      const r = proto.create.call(this, data);
      const st = applyIntel(stageAt(stage), kind === 'base' ? null : kind); // 换成这次要测的那一类
      this.spawner.table = (kind === 'base' || T.tide === 0 ? st : applyTide(st)).spawn; // @tide=0：没有怪潮（ES-WAVE-01），同种子对照
      this.spawner.seg = null;
      return r;
    };
    sm.getScene('Menu').scene.start('Game', { stage, main: id });
  }, { id, kind, seed, stage: STAGE, tweak });
  await page.waitForFunction(() => { const g = window.__ES?.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && g.run.time < 1; }, null, { timeout: 60000 });
  return page.evaluate(async ({ limit, id, bot, reach, T }) => {
    const { isDasher } = await import('./src/config/intel.js'), { WEAPONS } = await import('./src/config/weapons.js');
    const gs = window.__ES.scene.getScene('Game');
    gs.scene.pause();
    window.__ES.scene.getScene('Hud')?.scene.pause();
    gs.openLevelUp = () => {}; gs.openRelic = () => {}; gs.openActiveTip = () => { gs.activeTip = null; };
    let end = null;
    gs.endRun = () => { end = gs.run.time; };
    gs.settle = () => {};
    let dir = { x: 0, y: 0 };
    gs.inputCtl.getDirection = () => dir;
    const H = gs.weapons.owned.get(id) && gs.weapons.owned.get(id).hole; // @sink= 换下沉速度；@nopin=1 抓住的照样走路；@noroom=1 抓住的照样占地方；@keep=1 只有抓住的不占地方，没抓住的不变小
    if (H && T.sink) H.sink = T.sink;
    if (H && (T.nopin || T.noroom || T.keep)) { const s = H.suck.bind(H); H.suck = (dt, pull) => { s(dt, pull); for (const e of gs.enemies.list) { if (T.nopin) e.pin = false; if (T.noroom || (T.keep && !e.pin)) e.roomTo = 2; } }; }
    if (T.oldspawn) { // @oldspawn=1：原来的刷怪位置（跑的方向上照刷、甩掉的挪到前面），做对照用
      const { SPAWN } = await import('./src/config/enemies.js'), S = gs.spawner, q = gs.player;
      SPAWN.ahead = 1;
      gs.enemies.onRecycle = (e) => { const t = S.edgePoint(Math.atan2(q.facingY, q.facingX) + (Math.random() * 1.8 - 0.9), e.elite ? SPAWN.elite : SPAWN.margin); e.x = t.x; e.y = t.y; e.kbX = e.kbY = 0; };
    }
    if (T.flankopen) (await import('./src/config/enemies.js')).SPAWN.flankOpen = true; // @flankopen=1：开局也从斜前方来
    // @whole=1：整局打到通关（主角不掉血），看几级几分钟觉醒 / 融合 / 学完；选卡像会玩的人：觉醒 > 融合 > 起始 > 升已有的 > 学新的 > 词缀 > 被动。@whole=2：随便选
    const log = [], stop = T.whole ? gs.stage.bosses[gs.stage.bosses.length - 1].at + 180 : limit;
    if (T.whole && !T.mortal) gs.player.immortal = true; // @mortal=1：会死
    // @afk=240：前 240 秒照常打（不会死），之后站着不动、不按按钮、不喝血，看成型的整套能不能挂机（负责人 12-25）
    if (T.wdr !== undefined || T.wreg !== undefined) { // @wdr=0.08@wreg=0.01：元素护体（站着不动才有）每层减伤 / 每秒回血（config/resonance.js WARD）；都写 0 = 没有护体
      const { WARD } = await import('./src/config/resonance.js');
      Object.assign(WARD, { dr: T.wdr || 0, regen: T.wreg || 0, from: T.wfrom || WARD.from });
    }
    if (T.afk && T.afk < 1) T.afk *= gs.stage.bosses[gs.stage.bosses.length - 1].at; // @afk=0.75 = 关底首领出场时间的 75%
    if (T.auto) gs.xp.auto = Object.values((await import('./src/config/characters.js')).CHARACTERS).map((c) => c.fly || Object.values(c).find((v) => v && v.fly)?.fly).find(Boolean); // @auto=1：经验一掉就飞过来（@auto=30 = 只有前 30 秒），把「打不动」和「捡不到」分开（机器人一直往外绕，远处掉的捡不到）
    if (T.rules) gs.setRules(T.rules); // @rules=1：12-24 以前的规则（两档觉醒、起始不能融合、没有按钮），和新规则（ES-MAIN-01）同种子对照
    if (T.btn === 0) gs.actives.setMain(null); // @btn=0：不用主角按钮
    const A = gs.actives, NEW = gs.run.rules === 2;
    const order = (x) => (!NEW ? (x.kind === 'fusion' ? 0 : 1) : x.kind === 'spec' ? (x.id === id ? 0 : 2) : [x.id, x.material].includes(id) ? 3 : 1); // 新规则：主角觉醒 > 不带主角的融合 > 别的觉醒 > 带主角的融合
    // @mate=voidorb：整局专门去凑「起始 + 这个技能」的融合：先学、先升它们两个，第一次融合就选这一对（T-102 真实首领战）
    const isMate = (x) => T.mate && x.kind === 'fusion' && [x.id, x.material].includes(id) && [x.id, x.material].includes(T.mate);
    const mateKey = T.mate && [id, T.mate].map((k) => WEAPONS[k].mainElement || WEAPONS[k].element).sort().join('+');
    const mated = () => [...gs.weapons.owned.values()].some((w) => w.fusion && w.fusion.key === mateKey);
    const spoil = (x) => !isMate(x) && [x.id, x.material].some((k) => k === id || k === T.mate); // 会用掉这两个之一（觉醒，或者和别的融合）：没凑成之前不选
    const pre = (c) => {
      if (!T.mate || mated()) return 0;
      if ((c.pairs && c.pairs.some(isMate)) || isMate(c)) return -3;
      if (c.kind === 'weapon') return [id, T.mate].includes(c.id) ? -2 : 0;
      return (c.pairs ? c.pairs.every(spoil) : ['spec', 'fusion', 'awaken'].includes(c.kind) && spoil(c)) ? 60 : 0;
    };
    const rank = (c) => pre(c) || (c.kind === 'awaken' ? 0 : c.kind === 'fusion' || (c.pairs && (NEW || c.pairs.some((x) => x.kind === 'fusion'))) ? 1 : c.pairs ? 7 : c.kind === 'weapon' && c.id === id ? 2 : c.kind === 'weapon' && !c.isNew ? 3 : c.kind === 'weapon' ? 4 : c.kind === 'affix' ? 5 : c.kind === 'spec' ? 7 : 6);
    const p = gs.player, u = gs.upgrades, run = gs.run, ox = p.x, oy = p.y;
    const cnt = { elites: 0, reacts: 0, fuse: 0, awake: 0, chains: [], peak: 0, ms: [0, 0, 0, 0], at: {} }; // 任务 / 连杀 / 怪潮用的数：精英、反应、融合、觉醒、每串连杀（≥ 20）、怪潮时最多几只、每帧耗时（怪潮前 60 秒 / 怪潮）
    gs.bus.on('kill', (ev) => { if (ev.e.elite) cnt.elites++; });
    gs.bus.on('reaction', () => cnt.reacts++);
    gs.bus.on('chainEnd', (ev) => { if (ev.count >= 20) cnt.chains.push(ev.count); });
    const tideTo = gs.stage.bosses[gs.stage.bosses.length - 1].at - 45, tideFrom = tideTo - 30;
    const afkBy = {};
    let hurt = 0, hurtAt = 0, dashers = 0, spawned = 0;
    const td = p.takeDamage.bind(p);
    p.takeDamage = (amount, kind = 'other') => { const hp0 = p.hp; const ok = td(amount, kind); if (ok) {
      hurt += Math.min(amount, hp0);
      if (T.afk && run.time >= T.afk) { // 站着的时候是谁打的：碰撞算贴着的怪里最疼的那只（精英加 *）
        let who = kind, top = 0;
        if (kind === 'contact') gs.enemies.pool.forEachActive((e) => { if (!e.dead && e.damage > top && Math.hypot(e.x - p.x, e.y - p.y) < e.radius + p.radius + 6) { top = e.damage; who = (e.boss ? '首领' : e.typeId) + (e.elite ? '*' : ''); } });
        afkBy[who] = Math.round((afkBy[who] || 0) + Math.min(amount, hp0));
      }
    } return ok; };
    const sp = gs.enemies.spawn.bind(gs.enemies);
    gs.enemies.spawn = (type, ...a) => { spawned++; if (isDasher(type)) dashers++; return sp(type, ...a); };
    // @bosslog=1：每个首领单独记账：几秒出场、多少血、从第一下打到死用了几秒、每个来源打掉多少（T-102）
    const bossLog = [], bossOf = new Map();
    if (T.bosslog) {
      const sb = gs.bosses.spawnBoss.bind(gs.bosses);
      gs.bosses.spawnBoss = (...a) => { sb(...a); const b = gs.bosses.boss; if (b && !bossOf.has(b.serial)) { const x = { id: b.typeId, final: !!gs.bosses.bossFinal, at: +run.time.toFixed(1), hp: Math.round(b.maxHp), first: null, dead: null, by: {} }; bossOf.set(b.serial, x); bossLog.push(x); } };
      gs.combat.bus.on('damage', (d) => { const x = d.e.boss && bossOf.get(d.e.serial); if (!x) return; if (x.first === null) x.first = +run.time.toFixed(1); x.last = +run.time.toFixed(1); x.by[d.src || '?'] = (x.by[d.src || '?'] || 0) + d.eff; });
      gs.combat.onKill((e) => { const x = bossOf.get(e.serial); if (x) x.dead = +run.time.toFixed(1); });
    }
    let dealt = 0, xpOut = 0, firstLv = null, firstKill = null; // firstKill：第几秒打死第一只
    gs.combat.onKill((e) => { xpOut += e.xpValue || 0; });
    const dmg = gs.combat.damage.bind(gs.combat);
    gs.combat.damage = (e, v, o) => { const h0 = Math.max(0, e.hp); const r = dmg(e, v, o); dealt += Math.max(0, h0 - Math.max(0, e.hp)); return r; };
    const pick = (c) => (c.pairs ? c.pairs[0] : c.routes && c.routes.length > 1 ? { ...c, routes: undefined, route: c.routes[0].id, awaken: c.routes[0].cfg } : c);
    const dt = 1 / 30, marks = {};
    let near = 0, frames = 0, aliveHp = 0;
    // 边躲边打：看 0.4 秒后的位置，怪贴得越近代价越大，最近的怪超出打得到的距离也算代价；顺路捡经验。速度留两成余量，不当神仙
    const full = (p.stats.moveSpeed || 230) * 0.8;
    let cur = 0, wait = 0;
    const kite = () => {
      if (wait-- > 0) return dir;
      wait = 5;
      const near = [];
      gs.enemies.pool.forEachActive((e) => { if (!e.dead && !(T.brave && e.harmlessT > 0.05) && Math.abs(e.x - p.x) < 700 && Math.abs(e.y - p.y) < 800) near.push(e); }); // @brave=1：知道被抓住的怪不咬人，不绕着它们走
      const gems = [];
      gs.xp.pool.forEachActive((g) => { const d = Math.hypot(g.x - p.x, g.y - p.y); if (d < 420) gems.push(g); });
      let best = 1e18, pickK = -1;
      for (let k = -1; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2, s = k < 0 ? 0 : full * 0.4;
        const x = p.x + Math.cos(a) * s, y = p.y + Math.sin(a) * s;
        let c = k === cur ? 0 : 0.0003, low = 1e9; // 少来回抖
        for (const e of near) {
          const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1, m = Math.min(d, (e.speed || 60) * 0.4);
          const ex = e.x + (dx / d) * m, ey = e.y + (dy / d) * m;
          const far = Math.hypot(ex - x, ey - y), gap = Math.max(5, far - (e.radius || 20) - 18);
          low = Math.min(low, far);
          if (gap < 70) c += (1 / gap - 1 / 70) ** 2 * 4;
        }
        c += (Math.max(0, Math.min(low, 700) - reach) / 100) * 0.004; // 离得太远打不到
        for (const q of gs.bosses.slams) { if (q.t < 0) continue; const d = Math.hypot(x - q.x, y - q.y); if (d < q.slam.radius + 30) c += 1; }
        for (const g of gems) c -= 0.02 / (Math.hypot(g.x - x, g.y - y) + 90);
        if (c < best) { best = c; pickK = k; }
      }
      cur = pickK;
      if (pickK < 0) return { x: 0, y: 0 };
      const a = (pickK / 16) * Math.PI * 2;
      return { x: Math.cos(a) * 0.8, y: Math.sin(a) * 0.8 };
    };
    while (run.time < Math.min(limit, stop) && end === null && !(T.whole && run.victory)) {
      const dx = p.x - ox, dy = p.y - oy, d = Math.hypot(dx, dy) || 1, radial = (120 - d) / 120;
      let mx = -dy / d + (dx / d) * radial, my = dx / d + (dy / d) * radial, speed = 0.6;
      if (d < 5) { mx = 1; my = 0; }
      let ex = 0, ey = 0, danger = false;
      for (const s of gs.bosses.slams) { if (s.t < 0) continue; const vx = p.x - s.x, vy = p.y - s.y, dd = Math.hypot(vx, vy); if (dd < s.slam.radius + 40) { danger = true; if (dd > 1) { ex += vx / dd; ey += vy / dd; } else ex += 1; } }
      if (danger) { mx = ex; my = ey; speed = 1; }
      const m = Math.hypot(mx, my) || 1;
      const idle = T.afk && run.time >= T.afk;
      if (T.afk) { if (idle && p.immortal) { hurtAt = hurt; p.hp = p.stats.maxHp; } p.immortal = !idle; }
      dir = idle ? { x: 0, y: 0 } : bot === 'kite' ? kite() : { x: (mx / m) * speed, y: (my / m) * speed };
      if (A.main && A.ready && !idle) { // 主角按钮：身边 / 附近怪多就按，首领靠近也按（和 balance-single 一样）
        const close = ['gale', 'armor', 'bulwark'].includes(A.cfg.active);
        let c1 = 0, c2 = 0, boss = false;
        gs.enemies.pool.forEachActive((e) => { if (e.dead) return; const q = Math.hypot(e.x - p.x, e.y - p.y); if (q < 115) c1++; if (q < 260) { c2++; if (e.boss) boss = true; } });
        if (close ? c1 >= 3 : c2 >= 8 || boss) A.trigger();
      }
      gs.snapT = 1e9;
      const w0 = performance.now();
      window.__gameUpdate.call(gs, 0, dt * 1000);
      if (run.time > tideFrom - 60 && run.time < tideTo) { const i = run.time < tideFrom ? 0 : 2; cnt.ms[i] += performance.now() - w0; cnt.ms[i + 1]++; if (i) cnt.peak = Math.max(cnt.peak, gs.enemies.count); }
      for (const [k, t] of [['a', tideFrom], ['b', tideTo], ['c', tideTo + 45]]) if (!cnt.at[k] && run.time >= t) cnt.at[k] = { kills: run.kills, lv: run.level, gold: run.gold, alive: gs.enemies.count, hurt: Math.round(hurt) };
      gs.cameras.main.preRender(); // 场景停着，镜头要自己推着跟主角走（按屏幕找怪的技能、屏幕外回收都看它）
      while (gs.relicPending > 0) { gs.relicPending--; const cards = gs.relics.offer(3); if (cards.length) gs.relics.add(cards[0].id); else gs.xp.pending++; }
      let guard = 0;
      while (gs.xp.pending > 0 && guard++ < 20) {
        if (firstLv === null) firstLv = +run.time.toFixed(1);
        const ch = u.choices(3);
        if (!ch.length) { gs.xp.pending = 0; break; }
        let own = ch.find((c) => c.id === id) || ch[0]; // 起始技能自己的升级 / 专精 / 觉醒卡优先
        if (T.whole === 1) own = [...ch].sort((a, b) => rank(a) - rank(b))[0];
        if (T.whole === 2) own = ch[Math.floor(Math.random() * ch.length)];
        if (T.whole === 1 && own.pairs) own = { ...own, pairs: [...own.pairs].sort((a, b) => (T.mate && !mated() ? (isMate(b) ? 1 : 0) - (isMate(a) ? 1 : 0) || spoil(a) - spoil(b) : 0) || order(a) - order(b)) }; // 能融合就不专精
        const card = pick(own);
        if (u.apply(card) !== false) gs.xp.pending--;
        if (card.kind === 'fusion') cnt.fuse++; else if (card.kind === 'spec' || card.kind === 'awaken') cnt.awake++;
        if (T.whole) log.push([+run.time.toFixed(1), run.level, card.kind === 'weapon' ? (card.isNew ? 'new' : 'up') : card.kind, card.kind === 'fusion' ? card.fusion.key : card.id, ch.filter((c) => c.kind !== 'heal').length]);
      }
      gs.xp.pending = 0;
      if (!idle && gs.potions && gs.player.hp < gs.player.stats.maxHp * 0.5) gs.potions.drink(); // 技能学完后升级存成技能点（ES-POTION-01）：半血以下就回血
      let n = 0;
      gs.enemies.pool.forEachActive((e) => { if (e.dead) return; if (run.time < 90) aliveHp += e.hp; if ((e.x - p.x) ** 2 + (e.y - p.y) ** 2 < 150 * 150) n++; });
      if (T.auto > 1 && run.time > T.auto) gs.xp.auto = null;
      if (firstKill === null && run.kills > 0) firstKill = +run.time.toFixed(1);
      near += n; frames++;
      for (const t of [30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 360, 420, 480]) if (!marks[t] && run.time >= t) marks[t] = { lv: run.level, kills: run.kills, hurt: Math.round(hurt), dealt: Math.round(dealt), xp: Math.round(xpOut), alive: gs.enemies.count };
    }
    Math.random = window.__realRandom;
    const build = T.whole ? { log, cnt: { ...cnt, best: gs.bus.bestChain, bosses: run.bossKills, gold: run.gold }, won: !!run.victory, t: +run.time.toFixed(0), last: gs.stage.bosses[gs.stage.bosses.length - 1].at, afk: T.afk, bossLeft: gs.bosses.boss ? +(gs.bosses.boss.hp / gs.bosses.boss.maxHp).toFixed(2) : null, bossId: gs.bosses.boss ? gs.bosses.boss.typeId : null, skills: [...gs.weapons.owned.values()].map((w) => [w.id, w.level, w.fusion ? w.fusion.key : w.spec ? 'spec' : w.awaken || 0]), passives: [...u.passives] } : undefined;
    for (const x of bossLog) for (const k in x.by) x.by[k] = Math.round(x.by[k]);
    return { build, bossLog: T.bosslog ? bossLog : undefined, firstLv, firstKill, aliveHp: Math.round(aliveHp / Math.max(1, Math.min(frames, 90 * 30))), death: end !== null ? +end.toFixed(1) : null, marks, level: run.level, kills: run.kills, hurt: Math.round(hurt), afkBy, afkHurt: T.afk ? Math.round(hurt - hurtAt) : undefined, dealt: Math.round(dealt), hp: Math.round(p.hp), maxHp: Math.round(p.stats.maxHp), spawned, dashers, near: +(near / frames).toFixed(1) };
  }, { limit: tweak.some(([k]) => k === 'whole') ? 900 : LIMIT, id, bot: BOT, reach: REACH[id] || 150, T: Object.fromEntries(tweak) });
}

const med = (xs) => { const v = xs.filter((x) => x !== null && x !== undefined).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
for (const spec of IDS) {
  const [what, ...tw] = spec.split('@'), tweak = tw.map((s) => { const [k, v] = s.split('='); return [k, Number.isNaN(+v) ? v : +v]; });
  const [id, only] = what.split('.'), tag = tw.length ? '@' + tw.join('@') : '', KINDS = only ? only.split('+') : ALL_KINDS;
  const samples = [], queue = [];
  for (const kind of KINDS) for (let seed = S0; seed <= S1; seed++) queue.push([kind, seed]);
  await Promise.all(pages.map(async (page) => { while (queue.length) { const [kind, seed] = queue.shift(); samples.push({ id, kind, seed, tag, ...(await runOne(page, id, kind, seed, tweak)) }); } }));
  samples.sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.seed - b.seed);
  let md = `| 起始 | 开局 | 死亡 | 30 秒等级 | 60 秒等级 | 90 秒等级 | 90 秒击杀 | 杀出的经验 | 场上剩的血（平均） | 第一次升级 | 掉血 | 身边怪数 | 刷出 / 突进怪 |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|\n`;
  for (const kind of KINDS) {
    const L = samples.filter((s) => s.kind === kind), at = (t, k) => med(L.map((s) => s.marks[t]?.[k]));
    md += `| ${id} | ${kind} | ${L.filter((s) => s.death !== null).length}/${L.length} | ${at(30, 'lv')} | ${at(60, 'lv')} | ${at(90, 'lv')} | ${at(90, 'kills')} | ${at(90, 'xp')} | ${med(L.map((s) => s.aliveHp))} | ${med(L.map((s) => s.firstLv))} | ${med(L.map((s) => s.hurt))} | ${med(L.map((s) => s.near))} | ${med(L.map((s) => s.spawned))} / ${med(L.map((s) => s.dashers))} |\n`;
  }
  console.log(md);
  fs.writeFileSync(`${out}/intel-${id}${only ? '-' + only : ''}${tag}.json`, JSON.stringify({ stage: STAGE, bot: BOT, seeds: SEEDS, samples, errors: errs }, null, 1));
  fs.writeFileSync(`${out}/intel-${id}${only ? '-' + only : ''}${tag}.md`, md);
}
await browser.close();
if (errs.length) { console.log(JSON.stringify(errs)); process.exit(1); }
