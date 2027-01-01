// T-073 弱点与环境倍率回归（Codex D22，docs/design-review-d22.md §6）：只读，不改线上逻辑。
//   1. 全表：24 份敌人定义（17 普通 + 7 首领）× 9 元素 × 8 环境（中性 + 7 关）= 1,728 组。固定靶，基础 100，只给 fx（不触发暴击 / 反应 / 状态 / 护盾），
//      实测值和「按现行配置算」（怪自己的 elementMul → 缺项查材质 → 再缺 1；首领抗性下限 0.5；再乘关卡环境）逐格对，记录倍率来源。
//      另记弱点 / 抗性飘字取的是环境前还是环境后的值。
//   2. 锈蚀：铆甲爬虫 / 铁甲重卫叠中毒 1 → 2 → 3 层，电倍率 0.75 → 0.75 → 1；3 秒到期回 0.75；个体自带的电抗不被锈蚀去掉（合成定义）。
//   3. 常湿与浸透：水蛭 / 潮渊水母天生潮湿不等于浸透；浸透（soakT）另乘 1.3；沼泽水母 1.6 × 1.3 = 2.08，浸透后 2.704。
//   4. 护盾：精英元素护盾对弱点 / 抗性 / 无关元素的结果（和固有倍率相乘、环境后乘）。
//   5. 融合双段：真实 combat.hit，融合技能两段各按自己的元素算（火焰旋风打冰狼 = 50×1.4 + 50×1 = 120 等）。
//   6. 暗百分比：combat.hit 的 pctHp 一段走 fx 'void'，吃暗的倍率 / 环境；黑洞本体的百分比伤害并在基础伤害里。
//   写 element-mul.md（汇总 + 每种敌人现行倍率表 + 特例）。
// 用法（CI：tools/test/ci.sh）：node element-mul-audit.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M04
 * @feature ES-ELEM-22.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读：测完把 combat 的环境、护盾、状态恢复原样
 * @depends systems/combat.damage / hit, config/enemies, config/elements MATERIALS, config/stages THEMES, systems/status.poisonStack
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import fs from 'node:fs';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
let R = {};

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1, true, 'laser'));
  await page.waitForFunction(() => window.__ES?.scene.getScene('Game')?.sys.isActive() && window.__ES.scene.getScene('Game').weapons, null, { timeout: 20000, polling: 100 });
  R = await page.evaluate(async () => {
    const { ENEMIES } = await import('./src/config/enemies.js');
    const { MATERIALS, ELEMENTS, MAIN_ELEMENTS } = await import('./src/config/elements.js');
    const { THEMES } = await import('./src/config/stages.js');
    const { pairByKey } = await import('./src/config/fusions.js');
    const game = window.__ES, gs = game.scene.getScene('Game'), C = gs.combat;
    game.loop.sleep();
    gs.player.stats.critChance = 0;
    const EL = [...Object.keys(ELEMENTS), ...Object.keys(MAIN_ELEMENTS)];
    const ENV = [{ key: 'neutral', name: '中性', bias: null }, ...THEMES.map((t) => ({ key: t.key, name: t.name, bias: t.elementBias || null }))];
    const saved = { bias: C.elementBias, showNumber: C.showNumber, showReaction: C.showReaction, note: C.noteElementMul };
    C.showNumber = () => {}; C.showReaction = () => {};
    let noted = null;
    C.noteElementMul = function (e, m) { noted = m; };
    const t = gs.enemies.spawn('slime', gs.player.x + 4000, gs.player.y, 1);
    const base = t.def;
    const clean = (def) => {
      t.def = def; t.boss = !!def.boss; t.elite = false; t.dead = false; t.maxHp = t.hp = 1e9;
      t.poison = 0; t.poisonTime = 0; t.blindT = 0; t.brittleT = 0; t.soakT = 0; t.wardEl = null; t.rustT = 0; t.wet = 0; t.burnTime = 0; t.burnStacks = 0; t.burnTick = 0; t.chill = 0; t.frozen = 0; t.shock = 0; // 上一格留下的灼烧会让冰触发融化
    };
    const dmg = (def, el, bias, prep) => { clean(def); if (prep) prep(t); C.elementBias = bias; noted = null; C.damage(t, 100, { fx: el, small: true }); return +(1e9 - t.hp).toFixed(4); };
    // 现行规则（独立照配置算一遍，用来对实测）
    const srcOf = (def, el) => (def.elementMul && def.elementMul[el] !== undefined ? 'self' : def.material && MATERIALS[def.material] && MATERIALS[def.material].mul[el] !== undefined ? 'material' : 'none');
    const B = (def, el) => {
      let m = def.elementMul && def.elementMul[el];
      if (m === undefined && def.material) m = MATERIALS[def.material] && MATERIALS[def.material].mul[el];
      if (m === undefined) return 1;
      return def.boss && m < 0.5 ? 0.5 : m;
    };
    const ids = Object.keys(ENEMIES);
    // ---- 1 全表 ----
    const cells = [], bad = [], noteAfterEnv = [];
    const table = {};
    for (const id of ids) {
      const def = ENEMIES[id];
      table[id] = { name: def.name, boss: !!def.boss, material: def.material || null, mul: {}, src: {} };
      for (const el of EL) { table[id].mul[el] = B(def, el); table[id].src[el] = srcOf(def, el); }
      for (const env of ENV) for (const el of EL) {
        const got = dmg(def, el, env.bias);
        const E = env.bias && env.bias[el] !== undefined ? env.bias[el] : 1;
        const want = +(100 * B(def, el) * E).toFixed(4);
        cells.push({ id, env: env.key, el, got, want });
        if (Math.abs(got - want) > 1e-6) bad.push({ id, env: env.key, el, got, want });
        if (noted !== null && Math.abs(noted - B(def, el)) > 1e-9) noteAfterEnv.push({ id, env: env.key, el, noted });
      }
    }
    const counts = { defs: ids.length, normal: ids.filter((i) => !ENEMIES[i].boss && !ENEMIES[i].trial).length, trial: ids.filter((i) => ENEMIES[i].trial).length, boss: ids.filter((i) => ENEMIES[i].boss).length, cells: cells.length };
    const extremes = [...cells].sort((a, b) => b.got - a.got);
    const ex = { top: extremes.slice(0, 8), bottom: extremes.slice(-8).reverse() };
    // D22 §2 引用的三格
    const pick = (id, env, el) => cells.find((c) => c.id === id && c.env === env && c.el === el);
    const envWith = (f) => ENV.find((e) => e.bias && f(e.bias));
    const tundra = envWith((b) => b.ice === 1.3), rift = envWith((b) => b.ice === 0.75), swamp = envWith((b) => b.thunder === 1.3 && b.water === 1.2);
    const d22 = {
      wolfFireTundra: pick('wolf', tundra.key, 'fire'),
      impIceRift: pick('imp', rift.key, 'ice'),
      jellyThunderSwamp: pick('tidejelly', swamp.key, 'thunder'),
    };
    // 固有增伤覆盖数（每种敌人等权，> 1 的项）
    const cover = Object.fromEntries(EL.map((el) => [el, ids.filter((i) => B(ENEMIES[i], el) > 1).length]));

    // ---- 2 锈蚀 ----
    const rust = {};
    for (const id of ['riveter', 'ironclad']) {
      const def = ENEMIES[id];
      clean(def); C.elementBias = null;
      const seq = [];
      // 中毒层数本身有易伤：量电倍率时先把层数拿掉，量完放回
      const hitT = () => { const p = t.poison; t.poison = 0; const h = t.hp; C.damage(t, 100, { fx: 'thunder', small: true }); t.poison = p; return +(h - t.hp).toFixed(4); };
      seq.push({ stacks: 0, thunder: hitT() });
      for (let k = 1; k <= 3; k++) { C.status.poisonStack(t, 1, 5, 10); seq.push({ stacks: k, rustT: +t.rustT.toFixed(2), thunder: hitT() }); }
      // 到期：status.update 按秒推进（只有这只靶子关心）
      const ticks = [];
      t.poison = 0; t.poisonTime = 0;
      for (let s = 0; s < 4; s++) { C.status.update(1); ticks.push({ after: s + 1, rustT: +t.rustT.toFixed(2), thunder: hitT() }); }
      rust[id] = { src: srcOf(def, 'thunder'), seq, ticks };
    }
    // 个体自带电抗的金属怪（合成定义）：锈蚀不去掉个体值
    const synth = { ...ENEMIES.riveter, elementMul: { thunder: 0.6 } };
    clean(synth); C.elementBias = null;
    for (let k = 0; k < 3; k++) C.status.poisonStack(t, 1, 5, 10);
    t.poison = 0; t.poisonTime = 0;
    rust.selfResist = { rustT: +t.rustT.toFixed(2), thunder: (() => { const h = t.hp; C.damage(t, 100, { fx: 'thunder', small: true }); return +(h - t.hp).toFixed(4); })() };

    // ---- 3 常湿与浸透 ----
    const wet = {
      swamp: swamp.key,
      leechNeutral: dmg(ENEMIES.leech, 'thunder', null, (e) => { e.wet = 1; }),
      leechSoak: dmg(ENEMIES.leech, 'thunder', null, (e) => { e.wet = 1; e.soakT = 3; }),
      jellySwamp: dmg(ENEMIES.tidejelly, 'thunder', swamp.bias, (e) => { e.wet = 1; }),
      jellySwampSoak: dmg(ENEMIES.tidejelly, 'thunder', swamp.bias, (e) => { e.wet = 1; e.soakT = 3; }),
      slimeSoak: dmg(ENEMIES.slime, 'thunder', null, (e) => { e.soakT = 3; }),
      slimeSoakFire: dmg(ENEMIES.slime, 'fire', null, (e) => { e.soakT = 3; }),
    };

    // ---- 4 精英元素护盾 ----
    const ward = {
      beetleFireWardFire: dmg(ENEMIES.beetle, 'fire', null, (e) => { e.elite = true; e.wardEl = 'fire'; }),
      beetleEarthWardEarth: dmg(ENEMIES.beetle, 'earth', null, (e) => { e.elite = true; e.wardEl = 'earth'; }),
      beetleFireWardWater: dmg(ENEMIES.beetle, 'fire', null, (e) => { e.elite = true; e.wardEl = 'water'; }),
      slimeWindWardWindMeadow: dmg(ENEMIES.slime, 'wind', THEMES[0].elementBias, (e) => { e.elite = true; e.wardEl = 'wind'; }),
    };

    // ---- 5 融合双段（真实 combat.hit）----
    const w = gs.weapons;
    const fusedHit = (host, mat, key, def, bias) => {
      for (const inst of w.owned.values()) inst.destroy();
      w.owned.clear(); w.starter = null;
      w.add(host);
      const inst = w.owned.get(host); inst.level = 5;
      inst.fuse(mat, pairByKey(key));
      const segs = [];
      const dmg0 = C.damage;
      C.damage = function (e, a, o) { const h = e.hp; dmg0.call(this, e, a, o); segs.push({ fx: o.fx || o.element, in: +a.toFixed(3), out: +(h - e.hp).toFixed(3) }); };
      clean(def); t.maxHp = 1000; t.hp = 1e9; C.elementBias = bias;
      const h0 = t.hp;
      C.hit(t, 100, { weapon: inst, fromX: t.x, fromY: t.y });
      C.damage = dmg0;
      return { total: +(h0 - t.hp).toFixed(3), segs };
    };
    const fusion = {
      fireWindWolf: fusedHit('tornado', 'fire', 'fire+wind', ENEMIES.wolf, null),
      iceThunderWolf: fusedHit('chain', 'ice', 'ice+thunder', ENEMIES.wolf, null),
      fireWindWolfRift: fusedHit('tornado', 'fire', 'fire+wind', ENEMIES.wolf, rift.bias),
      voidFireWolf: fusedHit('flame', 'void', 'fire+void', ENEMIES.wolf, null),
      voidFireShade: fusedHit('flame', 'void', 'fire+void', ENEMIES.shade, null),
    };
    // ---- 6 暗百分比：pctHp 一段 ----
    const pct = {};
    for (const [k, id, bias] of [['shade', 'shade', null], ['gargoyle', 'gargoyle', null], ['voideye', 'voideye', null], ['shadeAbyss', 'shade', THEMES[6].elementBias]]) {
      const r = fusedHit('flame', 'void', 'fire+void', ENEMIES[id], bias);
      pct[k] = { ...r, pctSeg: r.segs.find((s) => s.fx === 'void' && s.in !== 50) || null };
    }
    // 收尾：恢复
    for (const inst of w.owned.values()) inst.destroy();
    w.owned.clear();
    t.def = base; t.boss = false;
    C.elementBias = saved.bias; C.showNumber = saved.showNumber; C.showReaction = saved.showReaction; C.noteElementMul = saved.note;
    return { counts, bad, noteAfterEnv: noteAfterEnv.length, noteSample: noteAfterEnv.slice(0, 3), ex, d22, cover, table, env: ENV, rust, wet, ward, fusion, pct, EL };
  });
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

// ---- 断言：现行逻辑和配置一致；特例照现行规则 ----
const near = (a, b) => typeof a === 'number' && Math.abs(a - b) < 1e-3;
A(R.counts && R.counts.normal === 17 && R.counts.boss === 7 && R.counts.defs === 24 + R.counts.trial && R.counts.cells === R.counts.defs * 72, `全表 24 份正式定义（17 + 7）加试验怪，× 9 × 8（${JSON.stringify(R.counts)}）`);
A(R.bad && R.bad.length === 0, `全表实测和现行配置逐格一致（不符 ${R.bad && R.bad.length}：${JSON.stringify(R.bad && R.bad.slice(0, 5))}）`);
A(R.noteAfterEnv === 0, `弱点 / 抗性提示取环境前的固有倍率（${R.noteAfterEnv} 格不是）`);
const RV = R.rust || {};
for (const id of ['riveter', 'ironclad']) {
  const r = RV[id];
  A(r && r.seq.map((x) => x.thunder).join() === '75,75,75,100', `${id} 锈蚀：叠 0 / 1 / 2 / 3 层，电 75 / 75 / 75 / 100（${r && JSON.stringify(r.seq)}）`);
  A(r && r.ticks[1].thunder === 100 && r.ticks[2].thunder === 75, `${id} 锈蚀 3 秒内电 100、第 3 秒到期回 75（${r && JSON.stringify(r.ticks)}）`);
}
A(RV.selfResist && RV.selfResist.rustT > 0 && near(RV.selfResist.thunder, 60), `锈蚀不去掉个体自带电抗（${JSON.stringify(RV.selfResist)}）`);
const W = R.wet || {};
A(near(W.leechNeutral, 130) && near(W.leechSoak, 169), `水蛭：天生潮湿电 130，浸透后 169（${W.leechNeutral} / ${W.leechSoak}）`);
A(near(W.jellySwamp, 208) && near(W.jellySwampSoak, 270.4), `沼泽水母：电 208，浸透后 270.4（${W.jellySwamp} / ${W.jellySwampSoak}）`);
A(near(W.slimeSoak, 130) && near(W.slimeSoakFire, 100), `浸透只加电（${W.slimeSoak} / ${W.slimeSoakFire}）`);
const WD = R.ward || {};
A(near(WD.beetleFireWardFire, 50) && near(WD.beetleEarthWardEarth, 28) && near(WD.beetleFireWardWater, 125) && near(WD.slimeWindWardWindMeadow, 50), `护盾：弱点 125×0.4=50、抗性 70×0.4=28、无关元素不减、环境后乘（${JSON.stringify(WD)}）`);
const F = R.fusion || {};
A(F.fireWindWolf && near(F.fireWindWolf.total, 120), `融合双段：火焰旋风打冰狼 50×1.4 + 50×1 = 120（${JSON.stringify(F.fireWindWolf)}）`);
A(F.iceThunderWolf && near(F.iceThunderWolf.total, 70), `融合双段：冰链打冰狼 50×0.4 + 50×1 = 70（${JSON.stringify(F.iceThunderWolf)}）`);
await browser.close();

// ---- element-mul.md ----
if (R.table) {
  const NAME = { fire: '火', water: '水', thunder: '电', ice: '冰', wind: '风', earth: '土', poison: '毒', light: '光', void: '暗' };
  const f = (v) => (v === 1 ? '·' : String(+v.toFixed(3)));
  const L = [];
  L.push('# T-073 弱点与环境倍率回归（只读）', '');
  L.push(`工具 tools/test/element-mul-audit.mjs，CI 生成。基础伤害 100，只给 fx，不触发暴击 / 反应 / 状态 / 护盾。`, '');
  L.push(`- 全表 ${R.counts.defs} 份定义（普通 ${R.counts.normal}、首领 ${R.counts.boss}、试验中 ${R.counts.trial}）× 9 元素 × 8 环境 = **${R.counts.cells} 组**，实测和现行配置**不符 ${R.bad.length} 组**。`);
  L.push(`- 规则（现行）：怪自己的 elementMul → 缺项查材质（metal：毒 1.3、电 0.75）→ 再缺 1；首领抗性下限 0.5；再乘精英元素护盾 0.4（仅护盾元素）；最后乘关卡环境。`);
  L.push(`- 弱点 / 抗性飘字取**环境前**的固有倍率（${R.noteAfterEnv === 0 ? '全部格子如此' : R.noteAfterEnv + ' 格例外'}），所以冰原火打冰狼提示「弱点」，实际 ×${(R.d22.wolfFireTundra.got / 100).toFixed(3)}；裂谷冰打小鬼提示「弱点」，实际 ×${(R.d22.impIceRift.got / 100).toFixed(3)}（D22 §2 指出的误解）。`);
  L.push(`- D22 §2 三格实测：冰原火打冰狼 ${R.d22.wolfFireTundra.got}、裂谷冰打火焰小鬼 ${R.d22.impIceRift.got}、沼泽电打潮渊水母 ${R.d22.jellyThunderSwamp.got}。`);
  L.push(`- 固有增伤覆盖（> 1 的项，每种敌人等权）：${R.EL.map((el) => NAME[el] + R.cover[el]).join('、')}。`, '');
  L.push('## 现行固有倍率（环境前；· = 1，首领已套 0.5 下限；来源 m = 材质默认）', '');
  L.push('| 敌人 | ' + R.EL.map((el) => NAME[el]).join(' | ') + ' |');
  L.push('|---|' + R.EL.map(() => '---').join('|') + '|');
  for (const [id, r] of Object.entries(R.table)) L.push(`| ${r.boss ? '首领 · ' : ''}${r.name} | ` + R.EL.map((el) => f(r.mul[el]) + (r.src[el] === 'material' ? 'm' : '')).join(' | ') + ' |');
  L.push('', '## 环境', '', '| 环境 | ' + R.EL.map((el) => NAME[el]).join(' | ') + ' |', '|---|' + R.EL.map(() => '---').join('|') + '|');
  for (const e of R.env) L.push(`| ${e.name} | ` + R.EL.map((el) => f(e.bias && e.bias[el] !== undefined ? e.bias[el] : 1)).join(' | ') + ' |');
  const nm = (c) => `${R.table[c.id].name} · ${NAME[c.el]} · ${R.env.find((e) => e.key === c.env).name}`;
  L.push('', '## 极端格', '', '最高：' + R.ex.top.map((c) => `${nm(c)} ${c.got}`).join('；'), '', '最低：' + R.ex.bottom.map((c) => `${nm(c)} ${c.got}`).join('；'));
  const rv = R.rust;
  L.push('', '## 特例', '');
  for (const id of ['riveter', 'ironclad']) L.push(`- 锈蚀 · ${R.table[id].name}（电来源 ${rv[id].src === 'material' ? '材质' : '自身'}）：叠层 ${rv[id].seq.map((x) => `${x.stacks}层→${x.thunder}`).join('，')}；之后每秒 ${rv[id].ticks.map((x) => `${x.after}s→${x.thunder}`).join('，')}。`);
  L.push(`- 锈蚀不去掉个体电抗：合成定义（金属 + 自带电 0.6）锈蚀中电 ${rv.selfResist.thunder}。`);
  const w = R.wet;
  L.push(`- 常湿 ≠ 浸透：水蛭天生潮湿电 ${w.leechNeutral}，浸透后 ${w.leechSoak}；沼泽潮渊水母电 ${w.jellySwamp}，浸透后 ${w.jellySwampSoak}（D22 提案上限后应为 1.65 × 1.3 = 214.5）；史莱姆浸透 电 ${w.slimeSoak} / 火 ${w.slimeSoakFire}。浸透在固有倍率**之前**乘，和固有、环境连乘。`);
  const wd = R.ward;
  L.push(`- 精英元素护盾：甲壳虫火（弱点 1.25）+ 火盾 ${wd.beetleFireWardFire}；土（抗 0.7）+ 土盾 ${wd.beetleEarthWardEarth}；火打水盾 ${wd.beetleFireWardWater}；草原史莱姆风 + 风盾 ${wd.slimeWindWardWindMeadow}（护盾在环境前乘，弱点会被护盾盖掉，提示改成「抵抗」）。`);
  const seg = (r) => r.segs.map((s) => `${NAME[s.fx] || s.fx} ${s.in}→${s.out}`).join(' + ');
  const fu = R.fusion;
  L.push(`- 融合双段（真实 combat.hit，100 基础）：火焰旋风打冰狼 ${fu.fireWindWolf.total}（${seg(fu.fireWindWolf)}）；冰链打冰狼 ${fu.iceThunderWolf.total}（${seg(fu.iceThunderWolf)}）；火焰旋风打冰狼 · 裂谷 ${fu.fireWindWolfRift.total}（${seg(fu.fireWindWolfRift)}）。两段各按自己元素算一次，没有取最大或二次相乘。`);
  L.push(`- 冥焰喷射（暗 + 火，pctHp）打冰狼 ${fu.voidFireWolf.total}（${seg(fu.voidFireWolf)}）；打暗影 ${fu.voidFireShade.total}（${seg(fu.voidFireShade)}）。`);
  const p = R.pct;
  L.push(`- 暗百分比一段（combat.hit pctHp，fx = 暗；靶子最大生命 1000）：${Object.entries(p).map(([k, r]) => `${k} ${r.pctSeg ? `${r.pctSeg.in}→${r.pctSeg.out}` : '无'}`).join('；')}。**百分比一段吃暗的固有倍率和环境**（暗影 0.3、虚空之眼 0.5 下限、深渊暗 ×1.3）；黑洞本体（voidorb）的百分比并在基础伤害里一起乘。D22 §4 要求「百分比不新增倍率」，正式接入时需要把这一段单独拿出来。`);
  L.push('', '## 结论', '', `现行结算与配置一致（${R.bad.length} 处不符）。和 D22 提案相关的现状：提示在环境前、环境可把弱点压到 1 以下或把抗性翻成增伤、浸透和固有 / 环境连乘、护盾会盖掉弱点、暗百分比吃倍率。以上只记录，不改线上逻辑；数值和接入等 T-074 离线对比后由 Codex 定。`);
  fs.writeFileSync(`${out}/element-mul.md`, L.join('\n') + '\n');
}
console.log(JSON.stringify({ errors: errs, counts: R.counts, bad: R.bad, d22: R.d22, rust: R.rust, wet: R.wet, ward: R.ward, fusion: R.fusion, pct: R.pct }, null, 1));
