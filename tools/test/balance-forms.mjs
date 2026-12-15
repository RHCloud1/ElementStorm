// 平衡对照实验（设计指导 §6）：同一起始技能、同一等级、同一关卡、没有副技能，分别测
//   基础满级 / 原路线一觉 / 新路线一觉 / 原路线二觉 / 新路线二觉，在固定的脚本波次里跑，记录：
//   有效伤害、溢出（单列）、击杀、碰撞伤 / 弹伤 / Boss 技能伤（分开）、首次突破时间（第一次有怪贴身）、
//   远程怪首次受击时间、死亡时间、Boss 击杀时间（没打死记为失败）、逻辑帧耗时 P95、对象池丢弃数。
// 随机源：每个样本用 Rng.seed(种子) 固定逻辑随机（core/rng.js；怪的随机行为、技能随机），波次用脚本自己的种子化随机，表现随机也顺手固定；同一种子在各配置之间成对比较。
// 场景：swarm 低血密群、chasers 高速追兵两侧突进、mixed 远射与近战混编、boss 高韧性 Boss；swarm / chasers 各测站立和缓慢绕圈两种移动。
// 用法（GitHub Actions balance.yml 手动触发）：node balance-forms.mjs [url] [outDir] [seeds=3] [seconds=20] [ids=flame,guard,chain,laser] [groups=all|r3]
//   groups=r3：第三轮对照（Codex 设计复核 docs/design-review-v2.md「第三轮对照」）——每个试验组和它的基准（同路线同档数、不加改动）、
//   以及对应的攻 / 守原路线放在一起；只启用一个改动（技能类里 exp* 开关 / 参数覆盖，默认关闭，正式游戏不受影响）；
//   多一个场景 boss-neutral（同一个石巨人，但元素倍率全部 1，对照石巨人的元素克制）；表格是 中位数（P25～P75），另列超时比例和触发次数。
//   → outDir/balance.json（全部样本）+ outDir/balance.md（按配置 × 场景取中位数，括号里是最小～最大）。
//   groups=t022：路线对照（Codex T-022，D16）——固定起始 guard（土，Lv5 不觉醒）、六种副元素（电 光 暗 冰 火 风）、研修清空、同一批种子：
//     A 三融合：闪电束（电光）+ 极寒奇点（暗冰）+ 火焰旋风（火风）；B 两融合 + 火专精「焚潮」+ 普通风 Lv5。
//     场景 swarm / chasers / elite（4 波各 2 个精英 + 10 只小怪，精英按 4 分钟强度）/ boss，都缓慢绕圈；血量 × 6 / 6 / 3 / 12（原场景成型构筑秒清）；只测成型后强度，自然成型时间见 balance-pace（T-021）。
// 样本数和阈值只是排查起点（设计指导：先 10 对排查机制，再 30 对以上看中位数和离散），不能据此宣称平衡。
/**
 * @module M10
 * @feature ES-BAL-03.a
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 同一种子同一配置结果可复现；失败样本（没打死 Boss / 死亡）保留；只读游戏状态、不改数值
 * @depends M04/Ledger, M01/routesOf awakenDef
 * @verify tools/test/balance-forms.mjs
 * @evidence pending
 * @completed pending
 */
import fs from 'node:fs';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const SEEDS = +(process.argv[4] || 3);
const SECONDS = +(process.argv[5] || 20);
const IDS = (process.argv[6] || 'flame,guard,chain,laser').split(',');
const GROUPS = process.argv[7] || 'all';
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
await page.goto(url);
await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
await page.evaluate(() => { window.__ES.scene.getScene('Menu').startStage(1, true, 'laser'); });
await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive() && window.__ES.scene.getScene('Game').weapons, null, { timeout: 20000 });
await page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  gs.scene.pause(); // 实时循环停掉，全部由脚本推进
  window.__ES.scene.getScene('Hud')?.scene.pause();
  gs.spawner.update = () => {};
  gs.openLevelUp = () => {};
  gs.endRun = () => {};
  gs.bosses.schedule = [];
  window.__dir = { x: 0, y: 0 };
  gs.inputCtl.getDirection = () => window.__dir;
});

const configs = await page.evaluate(async ({ ids, r3 }) => {
  const { routesOf } = await import('./src/config/mains.js');
  const list = [];
  if (r3) {
    // 第三轮试验组：[起始技能, 路线, 档数, 名字, 改动]；改动为空 = 基准
    const R3 = {
      flame: [['fire.offense', 2, '攻★', null], ['fire.defense', 2, '守·基准', null], ['fire.defense', 2, '守·选向', { expEmberThreat: 1 }], ['fire.defense', 2, '守·宽弧', { emberHalf: 1.222, emberLife: 2.1 }]],
      guard: [['earth.defense', 2, '守★', null], ['earth.offense', 2, '攻·基准', null], ['earth.offense', 2, '攻·锁定', { expRidgeLock: 1 }]],
      chain: [['thunder.offense', 1, '攻★一觉·基准', null], ['thunder.offense', 1, '攻★一觉·A 预雷', { skyPerCast: 1 }], ['thunder.offense', 2, '攻★二觉·基准', null], ['thunder.offense', 2, '攻★二觉·B 两道', { skyPerCast: 2 }], ['thunder.defense', 2, '守·基准', null], ['thunder.defense', 2, '守·打断', { expChargeStun: 0.35 }]],
      laser: [['light.offense', 2, '攻★', null], ['light.defense', 2, '守·基准', null], ['light.defense', 2, '守·撞击时间', { expGuardTTC: 1 }]],
    };
    for (const id of ids) for (const [route, tiers, name, exp] of R3[id] || []) list.push({ id, label: `${id} ${tiers} 觉 ${name}`, route, tiers, exp });
    return list;
  }
  for (const id of ids) {
    const rs = routesOf(id);
    list.push({ id, label: `${id} 基础满级`, route: null, tiers: 0 });
    for (const t of [1, 2]) for (const r of rs) list.push({ id, label: `${id} ${r.id}${r.star ? '★' : ''} ${t} 觉`, route: r.id, tiers: t });
  }
  return list;
}, { ids: IDS, r3: GROUPS === 'r3' });
if (GROUPS === 't022') {
  configs.length = 0;
  const fuse2 = [['laser', 'chain', 'light+thunder'], ['voidorb', 'orbit', 'ice+void']];
  configs.push({ id: 'guard', label: 'A 三融合（闪电束 / 极寒奇点 / 火焰旋风）', route: null, tiers: 0, build: { fuse: [...fuse2, ['tornado', 'flame', 'fire+wind']] } });
  configs.push({ id: 'guard', label: 'B 两融合 + 火专精焚潮 + 风 Lv5', route: null, tiers: 0, build: { fuse: fuse2, spec: 'flame', plain: ['tornado'] } });
}

const SCENES = [
  { name: 'swarm', move: 'stand' }, { name: 'swarm', move: 'circle' },
  { name: 'chasers', move: 'stand' }, { name: 'chasers', move: 'circle' },
  { name: 'mixed', move: 'circle' },
  { name: 'boss', move: 'circle' },
];
if (GROUPS === 'r3') SCENES.push({ name: 'boss-neutral', move: 'circle' });
if (GROUPS === 't022') SCENES.splice(0, SCENES.length, { name: 'swarm', move: 'circle' }, { name: 'chasers', move: 'circle' }, { name: 'elite', move: 'circle' }, { name: 'boss', move: 'circle' });
const TRIG = ['emberDrops', 'emberHits', 'emberBlasts', 'emberThreatAims', 'ridgeCount', 'ridgeHits', 'peakHits', 'peakEliteKills', 'ridgeLocks',
  'chargeStored', 'chargeUsed', 'chargeGuardHits', 'chargeLoops', 'chargeStuns', 'guardSwitches', 'guardReturns'];

const samples = [];
for (const cfg of configs) {
  for (const sc of SCENES) {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const r = await page.evaluate(async ({ cfg, sc, seed, seconds, TRIG }) => {
        const { awakenDef } = await import('./src/config/mains.js');
        const { Ledger } = await import('./src/systems/ledger.js');
        const { Pool } = await import('./src/core/pool.js');
        // 带种子的随机源
        let a = seed * 0x9e3779b9;
        const rnd = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
        const realRandom = Math.random;
        Math.random = rnd; // 表现随机（fxRand）也固定下来，方便对照截图
        const { Rng } = await import('./src/core/rng.js');
        Rng.seed(seed * 0x9e3779b9); // 逻辑随机（ES-CORE-01：游戏代码不再直接用 Math.random）
        const gs = window.__ES.scene.getScene('Game');
        const p = gs.player;
        try {
          // 重置
          gs.enemies.releaseAll();
          gs.bosses.clearAttacks();
          gs.bosses.boss = null;
          gs.bosses.eliteT = 1e9;
          const w = gs.weapons;
          for (const inst of w.owned.values()) inst.destroy();
          w.owned.clear();
          w.consumed.clear();
          w.starter = cfg.id;
          w.add(cfg.id);
          const inst = w.owned.get(cfg.id);
          inst.level = 5;
          for (let i = 0; i < cfg.tiers; i++) { inst.route = cfg.route; inst.awakenWith(awakenDef(cfg.id, cfg.route, i)); }
          if (cfg.exp) inst.awakenMods = { ...(inst.awakenMods || {}), ...cfg.exp }; // 第三轮试验组：只改这一处
          // T-022：成型构筑（融合 / 专精 / 普通满级副技能），研修清空
          if (cfg.build) {
            const { PAIRS } = await import('./src/config/fusions.js');
            const { SPECS } = await import('./src/config/specs.js');
            const { Save } = await import('./src/systems/save.js');
            Save.data.study = {};
            for (const sk of w.owned.values()) sk._studyAt = undefined;
            for (const [host, mat, key] of cfg.build.fuse) { for (const id of [host, mat]) { w.add(id); w.owned.get(id).level = 5; } w.fuse(host, mat, PAIRS.find((q) => q.key === key)); }
            for (const id of cfg.build.plain || []) { w.add(id); w.owned.get(id).level = 5; }
            if (cfg.build.spec) { w.add(cfg.build.spec); const sp = w.owned.get(cfg.build.spec); sp.level = 5; sp.specWith(SPECS[cfg.build.spec]); }
            for (const sk of w.owned.values()) sk._studyAt = undefined;
          }
          gs.run.time = 0;
          gs.run.kills = 0;
          gs.combat.ledger = new Ledger(gs.run);
          p.alive = true;
          p.stats.maxHp = p.hp = 1000;
          p.invuln = 0;
          p.taken = null;
          p.contactDR = 0;
          const ox = p.x, oy = p.y;
          const drops0 = Pool.drops;
          // 脚本波次
          const ranged = new Set(['toad', 'imp']);
          // T-022：成型构筑把原场景秒清（第一次跑：两条路线击杀、首领 5.18 秒完全一样），按场景加血才分得出差别
          const HPK = cfg.build ? ({ swarm: 6, chasers: 6, elite: 3, boss: 12 }[sc.name] || 1) : 1;
          const spawnAt = (type, ang, d, hp) => gs.enemies.spawn(type, p.x + Math.cos(ang) * d, p.y + Math.sin(ang) * d, hp * HPK);
          const waves = [];
          // 第一次实验（3 种子）所有配置都能清光 swarm / chasers，数字一样比不出差别 → 加量加血，让场景"打不完"
          if (sc.name === 'swarm') for (let i = 0; i < 6; i++) waves.push({ t: i * 3, fn: () => { for (let k = 0; k < 40; k++) spawnAt('slime', rnd() * 6.283, 300 + rnd() * 160, 4); } });
          if (sc.name === 'chasers') for (let i = 0; i < 10; i++) waves.push({ t: i * 1.8, fn: () => { const side = i % 2 ? 0 : Math.PI; for (let k = 0; k < 10; k++) spawnAt('bat', side + (rnd() - 0.5) * 0.6, 380 + rnd() * 60, 5); } });
          if (sc.name === 'mixed') for (let i = 0; i < 4; i++) waves.push({ t: i * 4.5, fn: () => { for (let k = 0; k < 4; k++) spawnAt(k % 2 ? 'toad' : 'imp', rnd() * 6.283, 320 + rnd() * 80, 2); for (let k = 0; k < 14; k++) spawnAt('slime', rnd() * 6.283, 300 + rnd() * 140, 1.5); } });
          // T-022 精英：按 4 分钟强度生成（spawnElite 用 run.time 算血量 / 伤害），记 serial 判断是否被打死
          const elites = [];
          const spawnElites = (n) => {
            const t0 = gs.run.time; gs.run.time = 240;
            for (let k = 0; k < n; k++) { const before = new Set(gs.enemies.list); gs.bosses.spawnElite(); for (const e of gs.enemies.list) if (!before.has(e) && e.elite) { e.maxHp *= HPK; e.hp = e.maxHp; elites.push({ e, serial: e.serial }); } }
            gs.run.time = t0;
          };
          if (sc.name === 'elite') for (let i = 0; i < 4; i++) waves.push({ t: i * 5, fn: () => { spawnElites(2); for (let k = 0; k < 10; k++) spawnAt('slime', rnd() * 6.283, 300 + rnd() * 140, 2); } });
          let boss = null;
          if (sc.name === 'boss' || sc.name === 'boss-neutral') waves.push({ t: 0, fn: () => { gs.bosses.nextBossFinal = false; gs.bosses.spawnBoss('golem'); boss = gs.bosses.boss; if (boss && HPK !== 1) { boss.maxHp *= HPK; boss.hp = boss.maxHp; } if (sc.name === 'boss-neutral' && boss) boss.def = { ...boss.def, elementMul: undefined }; } });
          const res = { breachAt: null, firstRangedHit: null, deathAt: null, bossKillAt: null };
          const ts = [];
          const dt = 0.033;
          const limit = sc.name.startsWith('boss') ? Math.max(seconds, 40) : seconds; // Boss 给够时间，没打死才算失败
          for (let f = 0; f * dt < limit; f++) {
            const t = f * dt;
            for (const wv of waves) if (!wv.done && t >= wv.t) { wv.done = true; wv.fn(); }
            // 移动：站立 / 绕着起点缓慢转圈（半径 120，速度 60%）
            if (sc.move === 'circle') {
              const dx = p.x - ox, dy = p.y - oy;
              const d = Math.hypot(dx, dy) || 1;
              const radial = (120 - d) / 120;
              let mx = -dy / d + (dx / d) * radial, my = dx / d + (dy / d) * radial;
              if (d < 5) { mx = 1; my = 0; }
              const m = Math.hypot(mx, my) || 1;
              window.__dir = { x: (mx / m) * 0.6, y: (my / m) * 0.6 };
            } else window.__dir = { x: 0, y: 0 };
            const t0 = performance.now();
            gs.update(0, dt * 1000);
            ts.push(performance.now() - t0);
            if (res.breachAt === null && gs.enemies.list.some((e) => !e.dead && Math.hypot(e.x - p.x, e.y - p.y) < p.radius + e.radius + 6)) res.breachAt = +t.toFixed(2);
            if (res.firstRangedHit === null && gs.enemies.list.some((e) => !e.dead && ranged.has(e.typeId) && e.hp < e.maxHp)) res.firstRangedHit = +t.toFixed(2);
            if (boss && res.bossKillAt === null && boss.dead) res.bossKillAt = +t.toFixed(2);
            if (!p.alive) { res.deathAt = +t.toFixed(2); break; }
          }
          ts.sort((x, y) => x - y);
          const sum = gs.combat.ledger.summary();
          const tk = p.taken || {};
          return {
            ...res, eff: Math.round(sum.total), over: Math.round(sum.overkill), kills: sum.kills,
            contact: Math.round(tk.contact || 0), shot: Math.round(tk.shot || 0), skill: Math.round(tk.skill || 0),
            taken: Math.round((tk.contact || 0) + (tk.shot || 0) + (tk.skill || 0) + (tk.other || 0)),
            eliteKills: elites.length ? elites.filter((x) => x.e.serial !== x.serial || x.e.dead).length : null, elites: elites.length || null,
            p95: +ts[Math.floor(ts.length * 0.95)].toFixed(2), drops: Pool.drops - drops0,
            bossFailed: sc.name.startsWith('boss') ? res.bossKillAt === null : null,
            bossHpLeft: boss && !boss.dead ? Math.round((boss.hp / boss.maxHp) * 100) : null,
            trig: Object.fromEntries(TRIG.filter((k) => typeof inst[k] === 'number').map((k) => [k, inst[k]])),
          };
        } finally {
          Math.random = realRandom;
          p.alive = true;
          p.hp = p.stats.maxHp;
        }
      }, { cfg, sc, seed, seconds: SECONDS, TRIG });
      samples.push({ cfg: cfg.label, scene: `${sc.name}/${sc.move}`, seed, ...r });
    }
  }
}

// 汇总：配置 × 场景，中位数（最小～最大）
const med = (xs) => { const v = xs.filter((x) => x !== null && x !== undefined).sort((p, q) => p - q); return v.length ? v[Math.floor(v.length / 2)] : null; };
const rng = (xs) => { const v = xs.filter((x) => x !== null && x !== undefined); return v.length ? `${Math.min(...v)}～${Math.max(...v)}` : '—'; };
const fmt = (xs) => { const m = med(xs); return m === null ? '—' : `${m}（${rng(xs)}）`; };
// 第三轮：中位数（P25～P75），伤害类看 P25（差的四分之一），受伤类看 P75
const pq = (xs, p) => { const v = xs.filter((x) => x !== null && x !== undefined).sort((a, b) => a - b); return v.length ? v[Math.min(v.length - 1, Math.floor(v.length * p))] : null; };
const fmtQ = (xs) => { const m = med(xs); return m === null ? '—' : `${m}（${pq(xs, 0.25)}～${pq(xs, 0.75)}）`; };
const groups = new Map();
for (const s of samples) {
  const k = `${s.scene}\u0000${s.cfg}`;
  if (!groups.has(k)) groups.set(k, []);
  groups.get(k).push(s);
}
let md = GROUPS === 't022'
  ? `# 路线对照 T-022（${new Date().toISOString().slice(0, 16)}，起始 guard Lv5、研修清空，每格 ${SEEDS} 对种子、每局 ${SECONDS} 秒（首领至少 40 秒），血量 群怪 / 追兵 ×6、精英 ×3、首领 ×12；中位数（P25～P75））\n\n只测成型后强度；自然选卡的成型时间见 balance-pace（T-021）。暂不改技能倍率。\n\n`
  : GROUPS === 'r3'
  ? `# 第三轮对照（${new Date().toISOString().slice(0, 16)}，${IDS.join(' / ')}，每格 ${SEEDS} 对种子、每局 ${SECONDS} 秒；中位数（P25～P75））\n\n`
  : `# 平衡对照（${new Date().toISOString().slice(0, 16)}，每格 ${SEEDS} 个种子、每局 ${SECONDS} 秒；中位数（最小～最大））\n\n`;
md += '> 只是排查起点：样本少、CI 无头环境，不能据此宣称平衡（设计指导 §6）。死亡 / 没打死 Boss 的样本保留。\n\n';
let lastScene = null;
const order = [...groups.keys()].sort((x, y) => x.split('\u0000')[0].localeCompare(y.split('\u0000')[0]) || configs.findIndex((c) => c.label === x.split('\u0000')[1]) - configs.findIndex((c) => c.label === y.split('\u0000')[1]));
for (const k of order) {
  const list = groups.get(k);
  const [scene, cfg] = k.split('\u0000');
  if (scene !== lastScene) {
    if (GROUPS === 't022') {
      md += `\n## ${scene}\n\n| 配置 | 有效伤害 | 击杀 | 承伤合计 | 碰撞伤 | 弹伤 | 首领技能伤 | 精英击杀 | 首领击杀(s) / 超时 / 剩血 |\n|---|---|---|---|---|---|---|---|---|\n`;
    } else if (GROUPS === 'r3') {
      md += `\n## ${scene}\n\n| 配置 | 有效伤害 | 击杀 | 碰撞伤 | 弹伤 | 首次突破(s) | Boss 击杀(s) / 超时 / 剩血 | 触发（中位数） |\n|---|---|---|---|---|---|---|---|\n`;
      lastScene = scene;
    } else
    md += `\n## ${scene}\n\n| 配置 | 有效伤害 | 溢出 | 击杀 | 碰撞伤 | 弹伤 | 首次突破(s) | 远程首次受击(s) | 死亡(s) | Boss 击杀(s) / 失败 | 帧 P95(ms) | 池丢弃 |\n|---|---|---|---|---|---|---|---|---|---|---|---|\n`;
    lastScene = scene;
  }
  const col = (f) => fmt(list.map((s) => s[f]));
  const fails = list.filter((s) => s.bossFailed).length;
  if (GROUPS === 't022') {
    const q = (f) => fmtQ(list.map((s) => s[f]));
    const isBoss = scene.startsWith('boss');
    md += `| ${cfg} | ${q('eff')} | ${q('kills')} | ${q('taken')} | ${q('contact')} | ${q('shot')} | ${q('skill')} | ${scene.startsWith('elite') ? `${q('eliteKills')} / ${med(list.map((s) => s.elites))}` : '—'} | ${isBoss ? `${q('bossKillAt')} / 超时 ${Math.round((fails / list.length) * 100)}% / 剩血 ${q('bossHpLeft')}%` : '—'} |\n`;
    continue;
  }
  if (GROUPS === 'r3') {
    const q = (f) => fmtQ(list.map((s) => s[f]));
    const trigKeys = [...new Set(list.flatMap((s) => Object.keys(s.trig || {})))];
    const trig = trigKeys.map((k) => `${k} ${med(list.map((s) => (s.trig || {})[k]))}`).join('，') || '—';
    const isBoss = scene.startsWith('boss');
    md += `| ${cfg} | ${q('eff')} | ${q('kills')} | ${q('contact')} | ${q('shot')} | ${q('breachAt')} | ${isBoss ? `${q('bossKillAt')} / 超时 ${Math.round((fails / list.length) * 100)}% / 剩血 ${q('bossHpLeft')}%` : '—'} | ${trig} |\n`;
    continue;
  }
  md += `| ${cfg} | ${col('eff')} | ${col('over')} | ${col('kills')} | ${col('contact')} | ${col('shot')} | ${col('breachAt')} | ${col('firstRangedHit')} | ${col('deathAt')} | ${scene.startsWith('boss') ? `${col('bossKillAt')} / ${fails}` : '—'} | ${col('p95')} | ${col('drops')} |\n`;
}
fs.writeFileSync(`${out}/balance.json`, JSON.stringify({ seeds: SEEDS, seconds: SECONDS, samples, errors: errs }, null, 1));
fs.writeFileSync(`${out}/balance.md`, md);
console.log(md);
console.log(JSON.stringify({ samples: samples.length, errors: errs }));
await browser.close();
if (errs.length) process.exit(1);
