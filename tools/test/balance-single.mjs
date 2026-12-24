// 单元素平衡评估（负责人 12-24：「看看能不能对目前的平衡性做一下评估 只做单元素的 普通 专精 觉醒 融合元素先不管」「每个元素都要有自己的长处 不可替代的地方」）。
// 只带这一个技能，没有被动、没有别的技能；怪的弱点 / 抗性和关卡环境全部去掉（只比技能本身）。怪用第 4 分钟的真实血量，会死，死了从屏幕外补上。
// 12-24 起（ES-MAIN-01）形态换成：1级 / 满级 / 觉醒甲 / 觉醒乙（config/specs.js SPECS、AWAKEN_B），各自带不带主角按钮（+按钮，机器人看情况按）；拉满甲 / 拉满乙 = 觉醒 + 四个被动满级；
//   act = 伤害里主角按钮占百分之几，uses = 按了几次；「旧觉醒·」= 合并以前的两档觉醒，对照用。下面几行是合并以前的写法，id~try 还照旧
// 形态：1级 / 满级 / 专精 / 主动专精（风、冰）/ 觉醒·<路线>（两档都点）/ 拉满（原路线觉醒两档 + 伤害、冷却、范围、多重四个被动满级 = 训练场里点「觉醒版」和「被动满级」）
//   毒从 12-24 起几团叠在一起只算一团（ES-BAL-13）；原来的规则用 trail~try 量
//   风的主动多一种「只推一次」：改之前的规则，每次风暴每只怪只推一下（现在圈里的怪每秒推三下）
// 场景（怪都是真的会走、会冲、会射）：
//   boss   一个石巨人（第 5 分钟的血量，不召小怪），最多打 60 秒；dps 只算打在它身上的
//   swarm  虫潮：始终 45 只史莱姆 / 蝙蝠        heavy  重甲：始终 8 只石像鬼 / 甲壳虫
//   rush   突袭：始终 16 只冰狼 / 蝙蝠          shoot  远程：始终 10 只毒蟾 / 火焰小鬼
//   stand  被围住、站着不动：始终 45 只史莱姆
// 主角由机器人开：和 balance-intel 一样边躲边打，最近的怪留在技能打得到的距离（REACH）；主动技能看情况按（身边 3 只以上 / 260 内 8 只以上）。
// 前 6 秒让怪走过来，不计；之后 30 秒记（首领从头记到打死）：
//   dps 每秒打掉的血（只算真的打掉的）；kills 打死几只；ttk 首领几秒打死（没打死 = null，left 还剩百分之几）
//   hurt 每分钟挨多少伤害，contact 碰撞 / shot 子弹 / skill 首领技能；far 打死怪的时候它离主角平均多远
//   held 260 以内的怪平均百分之几动不了（冻住 / 眩晕 / 浮空）；tame 动得了但咬不了人的（被黑洞吸住、刚被推开）；slow 平均慢了百分之几；vuln 平均多吃百分之几的伤害；near 90 以内平均几只
//   hit / dot / other 伤害里 直接命中 / 持续毒伤火伤 / 其他（毒发、爆燃、反应）各占百分之几；layers 踩在毒里的怪平均同时踩着几团
//   stormIn / stormEnd 破阵风暴刮着的时候 / 刮完的那一刻圈里平均还有几只；stormHurt 每次风暴期间挨多少碰撞伤害；storms 放了几次
// id 后面加 ~try（例如 orbit~try；orbit~4+5 = 只量第 4、5 种）= 只量下面 TRY 里写的几种「试的改法」：打之前临时换数、打完还原，正式数值不动；同样的种子，可以和不改的直接比。
// 两个技能一起（负责人 12-24：「火毒配合之后伤害特别高 不知道是不是高频刷新这个毒爆」）：id 写 trail-flame = 只有毒 / 只有火 / 两个一起，火 × 毒换几种规则，再加融合后的腐炎喷射；
//   多一个场景 train = 训练场那 80 只厚血怪；多几列：booms 每秒毒爆几次、blazes 每秒爆燃几次、boomHit 每次炸到几只、src 伤害里 火直接 / 火烧 / 毒直接 / 毒跳 / 毒爆 / 爆燃 / 其他 各占百分之几、stk 怪身上平均几层毒
// 只看不断言。用法（GitHub Actions balance.yml，groups=single）：node balance-single.mjs [url] [outDir] [seeds=10 或 11-20] [id=trail] → single-<id>.json
/**
 * @module M10
 * @feature ES-BAL-12
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读游戏状态、不改正式数值；怪表的弱点只在测试页里去掉；机器人结果不代替真人
 * @depends M01/routesOf, M01/specs, M05/enemy-manager, M06/actives
 * @verify tools/test/balance-single.mjs
 * @evidence docs/balance-single-elements.md
 * @completed 2026-12-24
 */
import fs from 'node:fs';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const [S0, S1] = (/^\d+-\d+$/.test(process.argv[4] || '') ? process.argv[4] : `1-${process.argv[4] || 10}`).split('-').map(Number); // 10 = 第 1～10 个种子；11-20 = 第 11～20 个（分几次并行跑）
const [ID0, ONLY] = (process.argv[5] || 'trail').split('.'); // trail.boss+swarm = 只跑这几个场景
const [PAIR, TRYING] = ID0.split('~'), [ID, MATE] = PAIR.split('-');
const PAGES = 4;
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [], samples = [];

// 页面里：run(形态, 场景, 种子) → 一行结果
const install = async ([id, mate]) => {
  const { routesOf, awakenDef } = await import('./src/config/mains.js');
  const { SPECS, ACTIVE_SPECS, AWAKEN_B } = await import('./src/config/specs.js');
  const { ENEMIES, enemyHpMul, enemyDmgMul } = await import('./src/config/enemies.js');
  const { Rng } = await import('./src/core/rng.js');
  const { TRAITS, BUILDUP } = await import('./src/config/elements.js');
  const { TRAINING } = await import('./src/config/training.js');
  const { pairByKey } = await import('./src/config/fusions.js');
  const { WEAPONS } = await import('./src/config/weapons.js');
  for (const e of Object.values(ENEMIES)) { delete e.elementMul; delete e.material; delete e.alwaysWet; }
  const gs = window.__ES.scene.getScene('Game'), p = gs.player, w = gs.weapons;
  gs.scene.pause();
  window.__ES.scene.getScene('Hud')?.scene.pause();
  gs.spawner.update = () => {};
  gs.openLevelUp = () => {}; gs.openRelic = () => {}; gs.openActiveTip = () => { gs.activeTip = null; };
  gs.endRun = () => {}; gs.settle = () => {};
  if (gs.encounters) gs.encounters.update = () => {};
  gs.combat.elementBias = null;
  gs.xp.drop = () => {};
  gs.combat.showNumber = () => {}; gs.combat.showReaction = () => {}; // 飘字不影响结果；几千局下来文字画布不够用
  let dir = { x: 0, y: 0 };
  gs.inputCtl.getDirection = () => dir;

  // 试的改法（只在这里换着量，没进正式数值）：[用哪几种形态, 名字, 改什么]
  const undo = [], put = (o, k, v) => { undo.push([o, k, o[k]]); o[k] = v; };
  const W = WEAPONS[id], LV = W.pureLevels || W.levels, dmg = (k, from = 0) => () => LV.forEach((L, i) => { if (i >= from) put(L, L.dps ? 'dps' : 'damage', +((L.dps || L.damage) * k).toFixed(1)); });
  // 第一轮的五条（毒只算一团、冰 28、风、土、光和水的 1 级）12-24 已经进游戏；这里只留「原来的规则」和觉醒加成的几种，做对照用
  const aw = (r, a, b) => () => { const t = routesOf(id)[r].tiers; put(t[0], 'dmgMul', a); put(t[1], 'dmgMul', b); };
  const FIRE = BUILDUP.fire, NOW = { snow: FIRE.snow, pct: FIRE.pct };
  const NM = SPECS.nova.mods;
  const TRY = {
    // 水「几乎可以挂机」（负责人 12-24）：站着不动时叠浪一下都不挨，看推力压到多少才会挨打
    nova: [['连推衰减更狠（×0.4，最低 0）', () => { put(W.tire, 'mul', 0.4); put(W.tire, 'min', 0); }], ['推力减半', () => put(NM, 'knockMul', 0.5)], ['完全不推', () => put(NM, 'knockMul', 0)],
      ['不推、近浪不加伤害', () => { put(NM, 'knockMul', 0); put(NM, 'echoMul', 0); }],
      ['推力减半、伤害 1.7', () => { put(NM, 'knockMul', 0.5); put(SPECS.nova, 'dmgMul', 1.7); }], ['推力减半、伤害 1.9', () => { put(NM, 'knockMul', 0.5); put(SPECS.nova, 'dmgMul', 1.9); }],
      ['推力 0.35、伤害 1.8', () => { put(NM, 'knockMul', 0.35); put(SPECS.nova, 'dmgMul', 1.8); }]].map(([n, f]) => [['专精'], n, f]),
    // 火的爆燃（负责人 12-24：「爆燃的伤害有点夸张 …… 只要死一个基本就全死了」）：滚不滚雪球、扣几成最大生命
    flame: [['原来的：滚雪球、4%', true, 0.04], ['不滚、3%', false, 0.03], ['不滚、1%', false, 0.01]]
      .map(([n, snow, pct]) => [['1级', '满级', '觉醒·双向喷射', '拉满'], n, () => { put(FIRE, 'snow', snow); put(FIRE, 'pct', pct); }]),
    trail: [[['1级', '满级', '拉满'], '叠着算（原来的规则）', () => put(W.pure, 'stack', 'all')]],
    guard: [[['觉醒·不动如山', '拉满'], '觉醒加成 1.4、1.6（原来的）', aw(0, 1.4, 1.6)], [['觉醒·不动如山', '拉满'], '觉醒加成 1.2、1.4', aw(0, 1.2, 1.4)]],
    tornado: [[['觉醒·风暴延长'], '两档都不加伤害（原来的）', aw(1, 1, 1)]],
    // 拉满的电清虫潮 6310（第二名火 3449）是怎么来的：给多重封到 +1 道还有 5307，天雷每次 3 → 1 道还有 5874，都不是主因；再看射程（怪平均死在离主角 430 的地方，火 265）
    chain: [['射程 480 → 300', 300, 0], ['不劈天雷', 480, 1], ['射程 480 → 300，也不劈天雷', 300, 1]].map(([name, r, noSky]) => [['拉满'], name, () => { put(W.pure, 'range', r); if (noSky) { const m = routesOf(id)[0].tiers[1].mods; put(m, 'skyPerCast', 0); put(m, 'skyStrike', 0); } }]),
    // 黑洞伤害按离中心远近算（ES-HOLE-01）：黑球里 × 近、外圈边上 × 远。近 1 远 1 = 只有「吸住的怪不占地方」这一项的变化
    voidorb: [[1, 1], [1.3, 0.6], [1.5, 0.6], [1.5, 0.4], [1.8, 0.5]].map(([n, f]) => [['1级', '满级', '拉满'], `近 ${n} 远 ${f}`, () => { for (const L of LV) { put(L, 'near', n); put(L, 'far', f); } }]),
  }[id] || [];

  const R = window.__single = {};
  R.forms = (trying) => {
    if (mate && trying) { // trail-flame~snow：爆燃现在的和原来的
      const two = [['现在', {}], ['爆燃原来的', { snow: true, pct: 0.04 }]];
      return [0, 1].flatMap((full) => [['火 + 毒', {}], ['腐炎喷射', { fuse: 1 }]].flatMap(([n, a]) => two.map(([k, o]) => ({ key: `${full ? '被动满级 ' : ''}${n}：${k}`, lv: 5, full, ...a, ...o }))));
    }
    if (mate) {
      const both = [['现在', {}], ['毒爆不炸', { noArea: 1 }], ['爆燃不炸', { noBlaze: 1 }], ['都不炸', { noArea: 1, noBlaze: 1 }]];
      return [0, 1].flatMap((full) => [{ key: '只有毒', alone: id }, { key: '只有火', alone: mate }, { key: '只有火：爆燃不炸', alone: mate, noBlaze: 1 }, ...both.map(([k, o]) => ({ key: `火 + 毒：${k}`, ...o })), ...both.map(([k, o]) => ({ key: `腐炎喷射：${k}`, fuse: 1, ...o }))]
        .map((f) => ({ ...f, lv: 5, full, key: `${full ? '被动满级 ' : ''}${f.key}` })));
    }
    const rs = routesOf(id);
    if (!trying) {
      const base = [{ key: '1级', lv: 1 }, { key: '满级', lv: 5 }, { key: `觉醒甲·${SPECS[id].name}`, lv: 5, spec: 1 }, { key: `觉醒乙·${AWAKEN_B[id].name}`, lv: 5, spec: 2 }];
      return [...base, ...base.map((f) => ({ ...f, key: f.key + '+按钮', btn: 1 })),
        { key: '拉满甲', lv: 5, spec: 1, full: 1 }, { key: '拉满乙', lv: 5, spec: 2, full: 1 }, { key: '拉满甲+按钮', lv: 5, spec: 1, full: 1, btn: 1 },
        ...rs.map((r) => ({ key: `旧觉醒·${r.tiers[1].name}`, lv: 5, route: r.id, offer: r.offer }))];
    }
    const list = [{ key: '1级', lv: 1 }, { key: '满级', lv: 5 }, { key: '专精', lv: 5, spec: 1 }];
    if (ACTIVE_SPECS[id]) list.push({ key: '主动专精', lv: 5, act: 1 });
    for (const r of rs) list.push({ key: `觉醒·${r.tiers[1].name}`, lv: 5, route: r.id, offer: r.offer });
    list.push({ key: '拉满', lv: 5, route: rs[0].id, full: 1 });
    if (trying) return TRY.flatMap(([bases, name], i) => (trying !== 'try' && !trying.split('+').includes(String(i + 1)) ? [] : bases).map((b) => ({ ...list.find((f) => f.key === b), key: `${b}（试：${name}）`, fix: i + 1 })));
    return list;
  };
  const SC = {
    boss: { sec: 60, warm: 0 },
    swarm: { sec: 30, warm: 6, keep: 45, kinds: ['slime', 'slime', 'slime', 'bat'] },
    heavy: { sec: 30, warm: 6, keep: 8, kinds: ['gargoyle', 'beetle'] },
    rush: { sec: 30, warm: 6, keep: 16, kinds: ['wolf', 'wolf', 'bat'] },
    shoot: { sec: 30, warm: 6, keep: 10, kinds: ['toad', 'imp'] },
    stand: { sec: 20, warm: 6, keep: 45, kinds: ['slime'], stand: true },
  };
  if (mate || id === 'flame') SC.train = { sec: 30, warm: 4, keep: 80, kinds: TRAINING.crowd.flatMap(([k, n]) => Array(n).fill(k)), hp: TRAINING.hp };
  R.scenes = Object.keys(SC);
  const REACH = { laser: 270, voidorb: 250, flame: 170, nova: 150, chain: 300, tornado: 190, orbit: 120, trail: 110, guard: 120 }[id] || 150;

  // 伤害、击杀、挨打的记录（每次开始清零）
  let M = null, inHit = 0;
  const dmg0 = gs.combat.damage.bind(gs.combat), hit0 = gs.combat.hit.bind(gs.combat);
  gs.combat.hit = (e, a, o) => { inHit++; try { return hit0(e, a, o); } finally { inHit--; } };
  gs.combat.damage = (e, v, o = {}) => {
    const h0 = Math.max(0, e.hp), r = dmg0(e, v, o), d = Math.max(0, h0 - Math.max(0, e.hp));
    if (M) { M.dealt += d; M[o.direct || (inHit && o.element) ? 'hit' : o.small && (o.fx === 'poison' || o.fx === 'fire') ? 'dot' : 'other'] += d; }
    return r;
  };
  // 火 + 毒：每秒毒爆几次、每次炸到几只、伤害是谁打的
  const RE = gs.combat.reactions, toxic0 = RE.toxic.bind(RE), area0 = RE.areaOk.bind(RE);
  let boom = false, noArea = false, blaze = false, noBlaze = false;
  // 火自己的「爆燃」（累积满了炸一圈，按最大生命扣血）单独记，也可以关掉
  const BU = gs.combat.buildup, trig0 = BU.trigger.bind(BU);
  BU.trigger = (e, el) => { if (el !== 'fire') return trig0(e, el); if (noBlaze) return undefined; if (M) M.blazes++; const was = blaze; blaze = true; try { return trig0(e, el); } finally { blaze = was; } };
  RE.areaOk = (e) => (boom && noArea ? false : area0(e));
  RE.toxic = (e, a) => { if (M) M.booms++; const was = boom; boom = true; try { return toxic0(e, a); } finally { boom = was; } };
  const dmg1 = gs.combat.damage;
  gs.combat.damage = (e, v, o = {}) => {
    const h0 = Math.max(0, e.hp), inBoom = boom && !o.element; // 炸到别的怪那一下
    const r = dmg1(e, v, o), d = Math.max(0, h0 - Math.max(0, e.hp));
    if (M && mate) { const f = o.fx || o.element, k = blaze ? 'blaze' : inBoom ? 'boom' : o.direct || inHit ? (f === 'fire' ? 'fireHit' : f === 'poison' ? 'poisonHit' : 'rest') : o.small && f === 'fire' ? 'fireDot' : o.small && f === 'poison' ? 'poisonDot' : 'rest'; M.src[k] = (M.src[k] || 0) + d; if (inBoom) M.boomHits++; }
    return r;
  };
  let inAct = 0;
  const act0 = gs.actives.hit.bind(gs.actives);
  gs.actives.hit = (...a) => { inAct++; try { return act0(...a); } finally { inAct--; } };
  const dmg2 = gs.combat.damage;
  gs.combat.damage = (e, v, o) => { const h0 = Math.max(0, e.hp), r = dmg2(e, v, o); if (M && inAct) M.act += Math.max(0, h0 - Math.max(0, e.hp)); return r; };
  gs.combat.killListeners = [(e) => { if (M) { M.kills++; M.when.push(M.frames); M.far += Math.hypot(e.x - p.x, e.y - p.y); } }];
  const td0 = p.takeDamage.bind(p);
  p.takeDamage = (amount, kind = 'other') => { const h0 = p.hp, ok = td0(amount, kind); if (M && ok) { M.hurt += h0 - p.hp; M[kind] = (M[kind] || 0) + h0 - p.hp; M.hits++; } p.hp = p.stats.maxHp; p.alive = true; return ok; };

  let cur = 0, wait = 0;
  const near = [];
  const kite = () => {
    if (wait-- > 0) return dir;
    wait = 5;
    near.length = 0;
    gs.enemies.pool.forEachActive((e) => { if (!e.dead && Math.abs(e.x - p.x) < 700 && Math.abs(e.y - p.y) < 800) near.push(e); });
    const full = (p.stats.moveSpeed || 230) * 0.8;
    let best = 1e18, pickK = -1;
    for (let k = -1; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2, s = k < 0 ? 0 : full * 0.4;
      const x = p.x + Math.cos(a) * s, y = p.y + Math.sin(a) * s;
      let c = k === cur ? 0 : 0.0003, low = 1e9;
      for (const e of near) {
        const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1, m = Math.min(d, (e.speed || 60) * 0.4);
        const far = Math.hypot(e.x + (dx / d) * m - x, e.y + (dy / d) * m - y), gap = Math.max(5, far - (e.radius || 20) - 18);
        low = Math.min(low, far);
        if (gap < 70) c += (1 / gap - 1 / 70) ** 2 * 4;
      }
      c += (Math.max(0, Math.min(low, 700) - REACH) / 100) * 0.004;
      for (const q of gs.bosses.slams) { if (q.t < 0) continue; const d = Math.hypot(x - q.x, y - q.y); if (d < q.slam.radius + 30) c += 1; }
      if (c < best) { best = c; pickK = k; }
    }
    cur = pickK;
    if (pickK < 0) return { x: 0, y: 0 };
    const a = (pickK / 16) * Math.PI * 2;
    return { x: Math.cos(a) * 0.8, y: Math.sin(a) * 0.8 };
  };

  R.run = (cfg, scene, seed) => {
    if (cfg.fix) TRY[cfg.fix - 1][2]();
    try { return play(cfg, scene, seed); } finally { while (undo.length) { const [o, k, v] = undo.pop(); o[k] = v; } }
  };
  const play = (cfg, scene, seed) => {
    const sc = SC[scene], A = gs.actives;
    let s0 = seed * 0x9e3779b9;
    Math.random = () => { s0 |= 0; s0 = (s0 + 0x6d2b79f5) | 0; let t = Math.imul(s0 ^ (s0 >>> 15), 1 | s0); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    Rng.seed(seed * 0x9e3779b9);
    gs.enemies.releaseAll();
    gs.bosses.clearAttacks(); gs.bosses.boss = null; gs.bosses.schedule = []; gs.bosses.eliteT = 1e9;
    for (const inst of w.owned.values()) inst.destroy();
    w.owned.clear(); w.consumed.clear();
    w.starter = id;
    noArea = !!cfg.noArea; noBlaze = !!cfg.noBlaze; if (mate) Object.assign(BUILDUP.fire, { snow: cfg.snow ?? NOW.snow, pct: cfg.pct || NOW.pct });
    if (cfg.fuse) { w.add(mate); w.add(id); w.owned.get(mate).level = w.owned.get(id).level = 5; w.fuse(mate, id, pairByKey('fire+poison')); }
    else for (const k of mate ? (cfg.alone ? [cfg.alone] : [id, mate]) : [id]) { w.add(k); w.owned.get(k).level = cfg.lv; }
    const inst = w.owned.get(cfg.fuse || cfg.alone === mate ? mate || id : id);
    if (cfg.route) for (let i = 0; i < 2; i++) { inst.route = cfg.route; inst.awakenWith(awakenDef(id, cfg.route, i)); }
    if (cfg.spec) inst.specWith((cfg.spec === 2 ? AWAKEN_B : SPECS)[id]);
    A.setMain(cfg.btn ? id : null); A.stats.uses = 0;
    if (cfg.act) inst.specWith({ ...ACTIVE_SPECS[id], act: { ...ACTIVE_SPECS[id].act } });
    if (cfg.once) (inst.activeCfg || inst.spec).act.every = 1e9;
    gs.upgrades.passives.clear();
    if (cfg.full) for (const k of ['power', 'haste', 'area', 'multicast']) gs.upgrades.passives.set(k, 5); // DebugScene BUILD
    gs.upgrades.recalcPlayer();
    A.cd = 0; A.galeT = 0; A.lastX = A.lastY = null;
    p.stats.maxHp = p.hp = 1000; p.alive = true; p.invuln = 0; p.contactDR = 0; p.contactMul = 1; p.taken = null;
    cur = 0; wait = 0; dir = { x: 0, y: 0 };
    const T0 = cfg.lv === 1 ? 20 : 240;
    gs.run.time = T0; gs.run.kills = 0;
    let boss = null;
    const spawn = (type) => { const q = gs.spawner.ringPoint(); const e = gs.enemies.spawn(type, q.x, q.y, enemyHpMul(T0), enemyDmgMul(T0)); if (sc.hp && e) e.maxHp = e.hp = sc.hp; };
    const pick = (list) => list[Math.floor(Math.random() * list.length)];
    if (scene === 'boss') {
      gs.run.time = T0 === 240 ? 300 : 60;
      gs.bosses.nextBossFinal = false; gs.bosses.spawnBoss('golem'); boss = gs.bosses.boss;
      boss.x = p.x + 260; boss.y = p.y;
      delete gs.bosses.skills.summon; delete gs.bosses.timers.summon;
    } else for (let i = 0; i < sc.keep; i++) spawn(pick(sc.kinds));
    const dt = 1 / 30, zero = () => ({ when: [], act: 0, dealt: 0, hit: 0, dot: 0, other: 0, kills: 0, far: 0, hurt: 0, hits: 0, frames: 0, held: 0, tame: 0, slow: 0, vuln: 0, seen: 0, near: 0, layers: 0, inPool: 0, storms: 0, stormF: 0, stormIn: 0, stormEnd: 0, stormHurt: 0, booms: 0, blazes: 0, boomHits: 0, src: {}, stk: 0 });
    M = zero();
    let t = 0, ttk = null, galeHurt = null;
    const hp0 = boss ? boss.maxHp : 0;
    for (; t < sc.warm + sc.sec; t += dt) {
      if (sc.warm && M && !M.on && t >= sc.warm) { M = zero(); M.on = true; galeHurt = null; }
      dir = sc.stand ? { x: 0, y: 0 } : kite();
      if (A.cfg && A.ready) {
        let c1 = 0, c2 = 0;
        gs.enemies.pool.forEachActive((e) => { if (e.dead) return; const d = Math.hypot(e.x - p.x, e.y - p.y); if (d < 115) c1++; if (d < 260) c2++; });
        const close = ['gale', 'armor', 'bulwark'].includes(A.cfg.active); // 贴身的：身边有 3 只；其余：附近有场上的三分之一（最多 8 只）；首领靠近就按
        if (boss ? (close ? c1 : c2) : close ? c1 >= (sc.keep > 20 ? 3 : 2) : c2 >= Math.min(8, sc.keep * 0.35)) A.trigger();
      }
      gs.snapT = 1e9;
      gs.update(0, dt * 1000);
      gs.cameras.main.preRender(); // 场景停着，镜头要自己推着跟主角走：天雷、大黑洞、蓄电、断层都只在屏幕里找怪
      p.stats.maxHp = 1000; if (p.hp < 1000) p.hp = 1000;
      if (A.cfg && A.cfg.active === 'gale') { // 风暴：刮着的时候圈里有几只，刮完还剩几只，期间挨了多少
        let n = 0;
        const R0 = A.cfg.act.radius * p.stats.areaMul;
        gs.enemies.pool.forEachActive((e) => { if (!e.dead && Math.hypot(e.x - p.x, e.y - p.y) < R0) n++; });
        if (A.galeT > 0) { if (galeHurt === null) galeHurt = M.contact || 0; M.stormF++; M.stormIn += n; } else if (galeHurt !== null) { M.storms++; M.stormEnd += n; M.stormHurt += Math.max(0, (M.contact || 0) - galeHurt); galeHurt = null; }
      }
      if (!boss) { let n = gs.enemies.count, k = 0; while (n + k < sc.keep && k < 3) { spawn(pick(sc.kinds)); k++; } }
      M.frames++;
      gs.enemies.pool.forEachActive((e) => {
        if (e.dead) return;
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d < 90) M.near++;
        if (d > 260 && !e.boss) return;
        M.seen++; M.stk += e.poison || 0;
        if (e.frozen > 0 || e.stun > 0 || e.airborne > 0) M.held++;
        else { M.slow += 1 - Math.min(1, e.slowMul ?? 1); if (e.harmlessT > 0) M.tame++; }
        M.vuln += (1 + (e.poison || 0) * TRAITS.poison.vuln) * (1 + (e.brittleT > 0 ? e.brittleVuln : 0)) - 1;
        if (id === 'trail' && !mate) { let n = 0; inst.pool.forEachActive((f) => { if (Math.hypot(e.x - f.x, e.y - f.y) < f.r + e.radius) n++; }); if (n) { M.inPool++; M.layers += n; } }
      });
      if (boss && (boss.dead || gs.bosses.boss !== boss)) { ttk = t; break; }
    }
    const L = M, sec = boss ? (ttk ?? sc.sec) : L.frames * dt, r = (v, k = 1) => +v.toFixed(k), pc = (v, n) => (n ? r((v / n) * 100) : 0);
    M = null;
    Math.random = window.__realRandom;
    return {
      dps: r((boss ? hp0 - Math.max(0, ttk === null ? boss.hp : 0) : L.dealt) / sec, 0), kills: L.kills, burst: L.when.reduce((best, t, i, w) => { let n = 0; while (i + n < w.length && w[i + n] < t + 30) n++; return Math.max(best, n); }, 0), ttk: ttk === null ? null : r(ttk), left: boss ? (ttk === null ? r((boss.hp / hp0) * 100, 0) : 0) : undefined,
      hurt: r((L.hurt / sec) * 60, 0), contact: r(((L.contact || 0) / sec) * 60, 0), shot: r(((L.shot || 0) / sec) * 60, 0), skill: r(((L.skill || 0) / sec) * 60, 0), hits: r((L.hits / sec) * 60),
      far: L.kills ? r(L.far / L.kills, 0) : null, held: pc(L.held, L.seen), tame: pc(L.tame, L.seen), slow: pc(L.slow, L.seen - L.held), vuln: pc(L.vuln, L.seen), near: r(L.near / L.frames),
      hit: pc(L.hit, L.dealt), dot: pc(L.dot, L.dealt), other: pc(L.other, L.dealt), act: pc(L.act, L.dealt), uses: A.stats.uses, layers: L.inPool ? r(L.layers / L.inPool) : undefined,
      ...(mate ? { booms: r(L.booms / sec, 1), blazes: r(L.blazes / sec, 1), boomHit: L.booms ? r(L.boomHits / L.booms) : 0, stk: L.seen ? r(L.stk / L.seen) : 0, src: Object.fromEntries(Object.entries(L.src).map(([k, v]) => [k, pc(v, L.dealt)])) } : {}),
      ...(L.storms ? { storms: L.storms, stormIn: r(L.stormIn / Math.max(1, L.stormF)), stormEnd: r(L.stormEnd / L.storms), stormHurt: r(L.stormHurt / L.storms) } : {}),
    };
  };
};

const open = async () => {
  const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 30000 });
  await page.evaluate((id) => { window.__realRandom = Math.random; window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 1, main: id, trial: true }); }, ID);
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run; }, null, { timeout: 30000 });
  await page.evaluate(install, [ID, MATE]);
  return page;
};
try {
  const pages = await Promise.all(Array.from({ length: PAGES }, open));
  const [forms, scenes] = await pages[0].evaluate((t) => [window.__single.forms(t), window.__single.scenes], TRYING);
  const queue = [];
  for (let seed = S0; seed <= S1; seed++) for (const f of forms) for (const s of scenes) if (!ONLY || ONLY.split('+').includes(s)) queue.push([f, s, seed]);
  await Promise.all(pages.map(async (page) => {
    for (let j = queue.shift(); j; j = queue.shift()) {
      let timer; // 一局平时不到 2 秒；60 秒还没完就是卡死了：记下是哪一局，换一个新页面接着跑
      const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error('HANG')), 60000); });
      try { samples.push({ form: j[0].key, offer: j[0].offer, scene: j[1], seed: j[2], ...(await Promise.race([page.evaluate(([f, s, k]) => window.__single.run(f, s, k), j), late])) }); } catch (e) {
        errs.push(`${j[0].key} ${j[1]} ${j[2]}: ${String(e.stack || e).slice(0, 500)}`);
        if (String(e.message).includes('HANG')) page = await open();
      }
      clearTimeout(timer);
    }
  }));
} catch (e) { errs.push('TEST: ' + String(e.stack || e)); }
await browser.close();
const med = (xs) => { const v = xs.filter((x) => x !== null && x !== undefined).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
const KEYS = ['dps', 'kills', 'burst', 'ttk', 'left', 'hurt', 'contact', 'shot', 'far', 'held', 'tame', 'slow', 'vuln', 'near', 'hit', 'dot', 'other', 'act', 'uses', 'layers', 'storms', 'stormIn', 'stormEnd', 'stormHurt', ...(MATE ? ['booms', 'boomHit', 'blazes', 'stk'] : [])];
const rows = {};
for (const x of samples) ((rows[`${x.scene} ${x.form}`] ||= [])).push(x);
console.log(Object.entries(rows).map(([k, L]) => `${PAIR} ${k} n=${L.length} ` + KEYS.map((q) => `${q}=${med(L.map((x) => x[q]))}`).join(' ')).join('\n'));
fs.writeFileSync(`${out}/single-${PAIR}${TRYING ? '-try' : ''}.json`, JSON.stringify({ id: PAIR, seeds: `${S0}-${S1}`, samples, errors: errs }));
console.log(JSON.stringify({ samples: samples.length, errors: errs.slice(0, 5) }));
if (errs.length) process.exit(1);
