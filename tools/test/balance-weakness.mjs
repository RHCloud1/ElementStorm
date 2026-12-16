// T-074 同种子离线对比（Codex D22，docs/design-review-d22.md §3 / §4 / §6）：只测、不改正式数值。三组：
//     current  现行怪表 + 现行环境（固有 × 环境直接相乘）
//     table    只换 D22 §3 拟定怪表（主弱点 / 备选 / 抗性；金属的毒 1.3、电 0.75 仍走材质，重卫另配暗 1.2），环境照现行相乘
//     tableEnv 拟定怪表 + §4.2 环境规则：clamp(B × E', 0.70, 1.65)，B > 1 时 E' = max(1, E)，B < 1 时 E' = min(1, E)，中性照用 E
//              （测试页里把每只怪 9 个元素的最终静态倍率折进 elementMul、关掉 combat.elementBias；金属材质电抗不折，锈蚀照旧能去掉）
//   场景：第 1～7 关 + 独立无尽，同一组种子。机器人同 balance-opening（绕圈 + 预警闪避），起始技能开局直接 Lv5、全程不选卡（同成本、纯系），
//   主角不死（只记受伤）。前 MOB 秒清群，之后生成本关终局首领，再跑 BOSS 秒。
//   记录：每只怪出生 → 死亡耗时（按种类）、首领耗时（没打死记打掉的血量比例）、漏怪（贴身的不同怪数）、受伤。
//   复核标记（§6）：同一起始技能，「每点生命的击杀耗时」对比它打中性怪的中位数：弱点怪快 35% 以上、抗性怪慢 1.6 倍以上单列。
//   缺少模拟能力的项（真人走位、选卡、反应链、精英词缀分布）标未测。
// 用法（balance.yml groups=weakness，ids 按起始技能分任务）：node balance-weakness.mjs [url] [outDir] [seeds=10] [ids=flame] [mob=90] [boss=60]
//   → weakness-<id>.md / weakness-<id>.json
/**
 * @module M10
 * @feature ES-BAL-07
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只在测试页里改怪表 / 环境，不改正式配置；机器人结果不代替真人
 * @depends config/enemies ENEMIES, config/elements MATERIALS, GameScene, systems/bosses.spawnBoss, systems/combat.kill
 * @verify tools/test/balance-weakness.mjs
 * @evidence pending
 * @completed pending
 */
import fs from 'node:fs';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const SEEDS = +(process.argv[4] || 10);
const IDS = (process.argv[5] || 'flame').split(',').map((s) => s.trim()).filter(Boolean);
const MOB = +(process.argv[6] || 90);
const BOSS = +(process.argv[7] || 60);
const VARIANTS = ['current', 'table', 'tableEnv'];
const SCENES = [1, 2, 3, 4, 5, 6, 7, 'endless'];
fs.mkdirSync(out, { recursive: true });

// D22 §3 拟定怪表（只写非 1 的项；金属怪的毒 / 电走材质，这里不写）
const D22_TABLE = {
  slime: { ice: 1.3 }, bat: { wind: 1.35 }, beetle: { fire: 1.25, earth: 0.7, poison: 0.8 },
  riveter: {}, ironclad: { void: 1.2 }, leech: { thunder: 1.4, water: 0.7 }, toad: { ice: 1.35, fire: 1.15, poison: 0.7 },
  imp: { water: 1.4, ice: 1.2, fire: 0.7 }, exploder: { ice: 1.4, water: 1.3, fire: 0.7 }, wolf: { fire: 1.4, ice: 0.7 },
  crystal: { fire: 1.4, earth: 1.2, water: 0.7, ice: 0.7 }, wisp: { earth: 1.4, wind: 1.2, thunder: 0.7 },
  gargoyle: { void: 1.35, thunder: 1.2, earth: 0.7, poison: 0.7 }, spider: { fire: 1.3, poison: 0.7 },
  shroom: { wind: 1.4, fire: 1.15, poison: 0.7 }, shade: { light: 1.4, void: 0.7 }, eyeling: { light: 1.4, wind: 1.2, void: 0.7 },
  golem: { void: 1.35, water: 1.3, thunder: 0.7, poison: 0.7 }, tidejelly: { thunder: 1.4, fire: 0.7, water: 0.7 },
  magmafiend: { water: 1.4, ice: 1.2, fire: 0.7, poison: 0.7 }, frostwitch: { fire: 1.4, earth: 1.2, water: 0.7, ice: 0.7 },
  stormlord: { earth: 1.4, poison: 1.2, thunder: 0.7, wind: 0.7 }, broodmother: { wind: 1.35, fire: 1.25, earth: 0.8, poison: 0.7 },
  voideye: { light: 1.4, thunder: 0.8, void: 0.7 },
};

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
await page.goto(url);
await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
const ELS = await page.evaluate(async () => {
  const { ENEMIES } = await import('./src/config/enemies.js');
  const { ELEMENTS, MAIN_ELEMENTS } = await import('./src/config/elements.js');
  // 原表备份（每局先恢复）
  window.__origMul = Object.fromEntries(Object.entries(ENEMIES).map(([id, d]) => [id, d.elementMul ? { ...d.elementMul } : null]));
  window.__ENEMIES = ENEMIES;
  return [...Object.keys(ELEMENTS), ...Object.keys(MAIN_ELEMENTS)];
});
const known = await page.evaluate(() => Object.keys(window.__origMul));
const unknown = Object.keys(D22_TABLE).filter((id) => !known.includes(id));
if (unknown.length) errs.push('D22 表里有游戏里没有的怪：' + unknown.join(','));

async function runOne(variant, scene, id, seed) {
  await page.evaluate(() => {
    const sm = window.__ES.scene;
    for (const k of ['LevelUp', 'Pause', 'ActiveTip', 'GameOver', 'Hud', 'Game']) { const sc = sm.getScene(k); if (sc && (sc.sys.isActive() || sc.sys.isPaused())) sm.stop(k); }
    if (!sm.getScene('Menu').sys.isActive()) sm.start('Menu');
  });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
  await page.waitForTimeout(50);
  await page.evaluate(async ({ id, seed, scene, variant, table }) => {
    const { Rng } = await import('./src/core/rng.js');
    const E = window.__ENEMIES;
    for (const [k, m] of Object.entries(window.__origMul)) { if (m) E[k].elementMul = { ...m }; else delete E[k].elementMul; }
    if (variant !== 'current') for (const [k, m] of Object.entries(table)) { if (E[k]) E[k].elementMul = { ...m }; }
    const sm = window.__ES.scene;
    const G = sm.getScene('Game');
    const proto = Object.getPrototypeOf(G);
    window.__gameUpdate = proto.update;
    window.__realRandom = window.__realRandom || Math.random;
    G.update = function () {};
    G.create = function (data) {
      let a = seed * 0x9e3779b9;
      Math.random = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
      Rng.seed(seed * 0x9e3779b9);
      return proto.create.call(this, data);
    };
    sm.getScene('Menu').scene.start('Game', scene === 'endless' ? { stage: 1, main: id, endless: 'solo' } : { stage: scene, main: id });
  }, { id, seed, scene, variant, table: D22_TABLE });
  await page.waitForFunction(() => { const g = window.__ES?.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && g.run.time < 1; }, null, { timeout: 30000 });
  return page.evaluate(async ({ MOB, BOSS, variant, ELS }) => {
    const { MATERIALS } = await import('./src/config/elements.js');
    const gs = window.__ES.scene.getScene('Game');
    gs.scene.pause();
    window.__ES.scene.getScene('Hud')?.scene.pause();
    gs.openLevelUp = () => {}; gs.openRelic = () => {}; gs.openActiveTip = () => { gs.activeTip = null; };
    gs.endRun = () => {}; gs.settle = () => {};
    const C = gs.combat;
    // §4.2 环境规则：折进每只怪的 elementMul，关掉全局环境
    if (variant === 'tableEnv') {
      const bias = C.elementBias || {};
      for (const def of Object.values(window.__ENEMIES)) {
        const m = { ...(def.elementMul || {}) };
        const mat = def.material && MATERIALS[def.material] ? MATERIALS[def.material].mul : {};
        for (const el of ELS) {
          const self = m[el] !== undefined;
          const B = self ? m[el] : mat[el] !== undefined ? mat[el] : 1;
          if (!self && mat[el] !== undefined && B < 1) continue; // 材质抗性留给材质（锈蚀能去掉）；没有关卡把电压到 1 以下，所以结果同规则
          const Ev = bias[el] !== undefined ? bias[el] : 1;
          const Ep = B > 1 ? Math.max(1, Ev) : B < 1 ? Math.min(1, Ev) : Ev;
          m[el] = Math.min(1.65, Math.max(0.7, B * Ep));
        }
        def.elementMul = m;
      }
      C.elementBias = null;
    }
    let dir = { x: 0, y: 0 };
    gs.inputCtl.getDirection = () => dir;
    const p = gs.player, run = gs.run;
    p.stats.maxHp = p.hp = 1e9;
    const st = gs.weapons.owned.get(gs.weapons.starter); st.level = 5;
    const ox = p.x, oy = p.y;
    let dmg = 0;
    const td = p.takeDamage.bind(p);
    p.takeDamage = (amount, kind = 'other') => { const ok = td(amount, kind); if (ok) dmg += amount; p.hp = 1e9; return ok; };
    const sp = gs.enemies.spawn.bind(gs.enemies);
    gs.enemies.spawn = (...a) => { const e = sp(...a); if (e) { e.__born = run.time; e.__hp0 = e.maxHp; } return e; };
    const kills = [];
    const k0 = C.kill.bind(C);
    C.kill = (e) => { if (!e.dead && e.__born !== undefined && !e.boss) kills.push([e.typeId, +(run.time - e.__born).toFixed(2), Math.round(e.__hp0), !!e.elite]); return k0(e); };
    const leaked = new Set();
    const dt = 1 / 30;
    let boss = null, bossAt = 0, bossT = null;
    while (run.time < MOB + BOSS) {
      if (!boss && run.time >= MOB) {
        const sch = gs.bosses.schedule;
        const bid = sch && sch.length ? (sch.find((s) => s.final) || sch[sch.length - 1]).id : undefined;
        gs.bosses.spawnBoss(bid);
        boss = gs.bosses.boss; bossAt = run.time;
      }
      if (boss && bossT === null && boss.dead) bossT = run.time - bossAt;
      if (boss && bossT !== null) break;
      const dx = p.x - ox, dy = p.y - oy, d = Math.hypot(dx, dy) || 1, radial = (120 - d) / 120;
      let mx = -dy / d + (dx / d) * radial, my = dx / d + (dy / d) * radial, speed = 0.6;
      if (d < 5) { mx = 1; my = 0; }
      let ex = 0, ey = 0, danger = false;
      for (const s of gs.bosses.slams) { if (s.t < 0) continue; const vx = p.x - s.x, vy = p.y - s.y, dd = Math.hypot(vx, vy); if (dd < s.slam.radius + 40) { danger = true; if (dd > 1) { ex += vx / dd; ey += vy / dd; } else ex += 1; } }
      if (danger) { mx = ex; my = ey; speed = 1; }
      const mm = Math.hypot(mx, my) || 1;
      dir = { x: (mx / mm) * speed, y: (my / mm) * speed };
      gs.snapT = 1e9;
      window.__gameUpdate.call(gs, 0, dt * 1000);
      gs.relicPending = 0; gs.xp.pending = 0; // 同成本：不选卡、不拿遗物
      gs.enemies.pool.forEachActive((e) => { if (!e.dead && (e.x - p.x) ** 2 + (e.y - p.y) ** 2 < (e.radius + p.radius + 4) ** 2) leaked.add(e.serial); });
    }
    Math.random = window.__realRandom;
    return {
      kills, leaks: leaked.size, dmg: Math.round(dmg),
      boss: boss ? { id: boss.typeId, t: bossT !== null ? +bossT.toFixed(1) : null, frac: +(1 - Math.max(0, boss.hp) / boss.maxHp).toFixed(3) } : null,
    };
  }, { MOB, BOSS, variant, ELS });
}

// ---- 跑 ----
const samples = [];
for (const id of IDS) for (const scene of SCENES) for (let seed = 1; seed <= SEEDS; seed++) for (const variant of VARIANTS) {
  try {
    const r = await runOne(variant, scene, id, seed);
    samples.push({ id, scene, seed, variant, ...r });
  } catch (e) {
    errs.push(`${id} ${scene} ${seed} ${variant}: ${String(e.message || e).slice(0, 300)}`);
  }
}
const meta = await page.evaluate(async () => {
  const { ENEMIES } = await import('./src/config/enemies.js');
  const { MATERIALS } = await import('./src/config/elements.js');
  const { MAIN_WEAPONS } = await import('./src/config/mains.js');
  const names = Object.fromEntries(Object.entries(ENEMIES).map(([k, d]) => [k, d.name]));
  return { names, orig: window.__origMul, mat: Object.fromEntries(Object.entries(ENEMIES).map(([k, d]) => [k, d.material ? MATERIALS[d.material].mul : null])), el: Object.fromEntries(MAIN_WEAPONS.map((m) => [m.id, m.el])) };
});
await browser.close();

// ---- 汇总 ----
const med = (xs) => { const v = xs.filter((x) => x !== null && x !== undefined && !Number.isNaN(x)).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const r2 = (x) => (x === null ? '—' : +x.toFixed(2));
// 某组对某种怪、某元素的静态倍率（不含环境；current / table 的环境另乘，tableEnv 已折进去但这里只看固有，用来分弱点 / 中性 / 抗性）
const baseMul = (variant, type, el) => {
  const self = variant === 'current' ? meta.orig[type] : D22_TABLE[type];
  if (self && self[el] !== undefined) return self[el];
  if (meta.mat[type] && meta.mat[type][el] !== undefined) return meta.mat[type][el];
  return 1;
};
let md = `# T-074 同种子离线对比（balance-weakness.mjs，${new Date().toISOString().slice(0, 16)}）\n\n`;
md += `> 起始技能 ${IDS.join('、')} 开局 Lv5、全程不选卡、主角不死；机器人绕圈 + 预警闪避。每格 ${SEEDS} 个种子，清群 ${MOB} 秒后生成本关终局首领再跑 ${BOSS} 秒。三组：current 现行 / table 只换 D22 怪表 / tableEnv 怪表 + §4.2 环境规则。\n`;
md += `> 未测：真人走位与选卡、多元素构筑与反应链、精英词缀与元素护盾分布、首领被控时长。击杀耗时含出生到进入攻击范围的路程，适合三组互比，不是绝对 DPS。\n\n`;
for (const id of IDS) {
  const el = meta.el[id];
  md += `## 起始 ${id}（${el}）\n\n| 场景 | 组 | 击杀数 | 击杀耗时中位(s) | 每百血耗时中位(s) | 漏怪 | 受伤 | 首领 | 首领耗时(s) / 打掉血量 |\n|---|---|---|---|---|---|---|---|---|\n`;
  for (const scene of SCENES) for (const variant of VARIANTS) {
    const L = samples.filter((s) => s.id === id && s.scene === scene && s.variant === variant);
    if (!L.length) continue;
    const K = L.flatMap((s) => s.kills);
    const bs = L.map((s) => s.boss).filter(Boolean);
    const killed = bs.filter((b) => b.t !== null);
    md += `| ${scene === 'endless' ? '无尽' : '第 ' + scene + ' 关'} | ${variant} | ${r2(avg(L.map((s) => s.kills.length)))} | ${r2(med(K.map((k) => k[1])))} | ${r2(med(K.map((k) => (k[1] / k[2]) * 100)))} | ${r2(avg(L.map((s) => s.leaks)))} | ${r2(avg(L.map((s) => s.dmg)))} | ${bs[0] ? meta.names[bs[0].id] || bs[0].id : '—'} | ${killed.length}/${bs.length} 打死${killed.length ? `，中位 ${r2(med(killed.map((b) => b.t)))}` : ''}；打掉 ${r2(med(bs.map((b) => b.frac * 100)))}% |\n`;
  }
  // 复核标记：每点生命耗时 vs 中性怪中位
  md += `\n### 弱点 / 抗性对比（每百血耗时 ÷ 打中性怪的中位，全部场景合并，样本 ≥ 5）\n\n| 组 | 怪 | 固有倍率 | 样本 | 每百血耗时 | 对中性 | 标记 |\n|---|---|---|---|---|---|---|\n`;
  const flags = [];
  for (const variant of VARIANTS) {
    const K = samples.filter((s) => s.id === id && s.variant === variant).flatMap((s) => s.kills);
    const by = {};
    for (const k of K) (by[k[0]] = by[k[0]] || []).push((k[1] / k[2]) * 100);
    const neutral = med(Object.entries(by).filter(([t]) => baseMul(variant, t, el) === 1).flatMap(([, v]) => v));
    for (const [t, v] of Object.entries(by).sort()) {
      const b = baseMul(variant, t, el);
      if (b === 1 || v.length < 5 || !neutral) continue;
      const ratio = med(v) / neutral;
      const flag = b > 1 && ratio < 1 / 1.35 ? '弱点快 35% 以上' : b < 1 && ratio > 1.6 ? '抗性慢 1.6 倍以上' : '';
      if (flag) flags.push(`${variant} · ${meta.names[t] || t}`);
      md += `| ${variant} | ${meta.names[t] || t} | ${b} | ${v.length} | ${r2(med(v))} | ×${r2(ratio)} | ${flag} |\n`;
    }
    md += `| ${variant} | （中性怪） | 1 | — | ${r2(neutral)} | ×1 | |\n`;
  }
  md += `\n单列复核：${flags.length ? flags.join('；') : '无'}\n\n`;
}
fs.writeFileSync(`${out}/weakness-${IDS.join('-')}.json`, JSON.stringify({ seeds: SEEDS, mob: MOB, boss: BOSS, samples, errors: errs }, null, 1));
fs.writeFileSync(`${out}/weakness-${IDS.join('-')}.md`, md);
console.log(md);
if (errs.length) { console.log(JSON.stringify(errs.slice(0, 20))); process.exit(1); }
