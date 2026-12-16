// T-063 角色机制实测（Codex D20，docs/design-review-d20.md）：给 Codex 的角色页提供数据，只做工具与报告，不改角色和菜单。
//   四个角色同起始技能（连锁闪电）、无成长（空白存档、Lv1），训练场试用开局（不产资源、不写进度）。逐帧手动推进（每帧 1/30 秒）：
//   漫游者   基准：移速、冷却、生命、伤害倍率
//   雷行者   一直走 / 走 1 秒停 1 秒，攒满电能（触发超载）要多久；超载首末帧（游戏时间）、持续、冷却倍率、劈了几道
//   寒霜骑士 连续冻住敌人：每 0.3 秒最多一层，4 层要多久；四层霜甲各挡一次，第 5 次才掉血；寒潮叠的寒冷层
//   深渊使徒 生命 100 / 95 / 90 / 85 / 80 / 50 / 10 / 1% 时的实际伤害加成，回血后的变化；描述（D20 统一文案）对照
//   存档：训练场试用后已拥有角色、上次选择、快照、金币都不变；正式局保存退出再继续，角色资源接得上
// 结果 chars-measure.md（显示值 / 实际效果 / 偏差）。用法（CI：tools/test/ci.sh）：node chars-measure.mjs [url] [outDir]
/**
 * @module M11
 * @feature ES-CHAR-02.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读 / 记录，不改角色数值和界面
 * @depends systems/character, config/characters, GameScene（trial / resume）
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
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const R = {};

const start = async (cid, trial = true) => {
  await page.evaluate(({ cid, trial }) => {
    window.__ES.scene.stop('GameOver');
    const g = window.__ES.scene.getScene('Game'); if (g.weapons) g.weapons.__old = true;
    g.openLevelUp = () => {}; g.openRelic = () => {}; g.openActiveTip = () => {};
    window.__ES.scene.getScenes(true)[0].scene.start('Game', { stage: 1, main: 'chain', character: cid, trial });
  }, { cid, trial });
  await page.waitForFunction((cid) => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && !g.weapons.__old && g.character && g.character.id === cid; }, cid, { timeout: 20000, polling: 100 });
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.spawner.update = () => {}; gs.bosses.update = () => {};
    gs.weapons.owned.forEach((w) => { w.update = () => {}; });
    window.__dir = { x: 0, y: 0 };
    gs.inputCtl.getDirection = () => window.__dir;
    window.__step = (n) => { for (let i = 0; i < n; i++) gs.update(0, 1000 / 30); };
  });
};
const base = () => page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); const s = gs.player.stats; return { speed: +s.moveSpeed.toFixed(2), cd: +s.cooldownMul.toFixed(3), hp: +s.maxHp.toFixed(2), dmg: +s.damageMul.toFixed(3) }; });

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); window.__S = Save; window.__CH = (await import('./src/config/characters.js')).CHARACTERS; Save.data.gold = 1234; Save.flush(); });
  const save0 = await page.evaluate(() => JSON.stringify({ chars: window.__S.data.characters || [], last: window.__S.data.lastChar || null, gold: window.__S.gold, run: !!window.__S.run, cores: window.__S.cores }));

  // ---- 漫游者 ----
  await start('wanderer');
  R.wanderer = await base();

  // ---- 雷行者 ----
  await start('thunderwalker');
  R.thunder = { stats: await base() };
  R.thunder.run = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game'), c = gs.character, d = c.def;
    const res = {};
    // 一直走：几秒攒满（超载那一帧）
    window.__dir = { x: 1, y: 0 };
    let t = 0;
    while (c.overT <= 0 && t < 60) { window.__step(1); t += 1 / 30; }
    res.fullWalk = +t.toFixed(2);
    // 超载：首帧 / 末帧（游戏时间）、冷却倍率、劈了几道（附近放 6 只怪）
    const p = gs.player;
    for (let i = 0; i < 6; i++) { const e = gs.enemies.spawn('slime', p.x + 120 + i * 20, p.y + 60, 1); e.speed = 0; e.hp = e.maxHp = 1e9; }
    window.__dir = { x: 0, y: 0 };
    const first = gs.run.time, b0 = c.stats.bolts;
    res.cdDuring = +p.stats.cooldownMul.toFixed(3);
    let last = first;
    while (c.overT > 0 && gs.run.time - first < 10) { last = gs.run.time; window.__step(1); }
    res.overFirst = +first.toFixed(3); res.overLast = +last.toFixed(3); res.overLen = +(last - first).toFixed(3);
    res.bolts = c.stats.bolts - b0;
    res.cdAfter = +p.stats.cooldownMul.toFixed(3);
    // 走 1 秒停 1 秒
    c.res = 0;
    let t2 = 0, walking = true, seg = 0;
    while (c.overT <= 0 && t2 < 120) { window.__dir = walking ? { x: 1, y: 0 } : { x: 0, y: 0 }; window.__step(1); t2 += 1 / 30; seg += 1 / 30; if (seg >= 1) { seg = 0; walking = !walking; } }
    res.fullStopGo = +t2.toFixed(2);
    res.perPx = d.perPx; res.overload = d.overload; res.speed = +p.stats.moveSpeed.toFixed(2);
    res.hud = c.hudText();
    return res;
  });

  // ---- 寒霜骑士 ----
  await start('frostknight');
  R.frost = { stats: await base() };
  R.frost.run = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game'), c = gs.character, p = gs.player, st = gs.combat.status;
    const res = { layers: [] };
    // 连续冻住敌人（每帧冻一只）：记每层到手的时间
    const t0 = gs.run.time;
    let n = 0;
    while (c.res < 4 && gs.run.time - t0 < 5) {
      const e = gs.enemies.spawn('slime', p.x + 200, p.y + (n++ % 10) * 10, 1); e.speed = 0; e.hp = e.maxHp = 1e9; e.frostMax = 0;
      const before = c.res;
      st.freeze(e, 1); // 冻住 → 事件总线 freeze → 霜甲（间隔 ≥ 0.3 秒）
      if (c.res > before) res.layers.push(+(gs.run.time - t0).toFixed(3));
      window.__step(1);
    }
    res.fullAt = res.layers[res.layers.length - 1] ?? null;
    // 受击：四层各挡一次，第 5 次掉血；寒潮给周围叠寒冷
    const near = gs.enemies.spawn('slime', p.x + 60, p.y, 1); near.speed = 0; near.hp = near.maxHp = 1e9;
    gs.enemies.grid.insert(near);
    res.hits = [];
    for (let i = 0; i < 5; i++) {
      p.invuln = 0;
      const hp0 = p.hp;
      const took = p.takeDamage(10, 'contact');
      res.hits.push({ took, hpLoss: +(hp0 - p.hp).toFixed(1), left: c.res, nearChill: near.chill, nearFrozen: near.frozen > 0 });
    }
    res.nearChill = near.chill;
    res.nearFrozen = near.frozen > 0;
    res.hud = c.hudText();
    return res;
  });

  // ---- 深渊使徒 ----
  await start('abyssal');
  R.abyssal = { stats: await base() };
  R.abyssal.run = await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game'), c = gs.character, p = gs.player;
    const d0 = p.stats.damageMul;
    const rows = [];
    for (const f of [1, 0.95, 0.9, 0.85, 0.8, 0.5, 0.1, 0.01]) {
      p.hp = p.stats.maxHp * f;
      window.__step(2);
      const actual = +(p.stats.damageMul - d0).toFixed(3);
      rows.push({ hp: f, actual, oldDesc: +Math.min(0.7, Math.floor((1 - f) * 10 + 1e-9) * 0.07).toFixed(2), formula: +((1 - f) * 0.7).toFixed(3), hud: c.hudText() });
    }
    p.hp = p.stats.maxHp * 0.1; window.__step(2);
    const low = +(p.stats.damageMul - d0).toFixed(3);
    p.heal(p.stats.maxHp * 0.5); window.__step(2);
    const healed = { hp: +(p.hp / p.stats.maxHp).toFixed(2), bonus: +(p.stats.damageMul - d0).toFixed(3) };
    return { rows, low, healed, desc: window.__CH.abyssal.desc, detail: window.__CH.abyssal.detail };
  });
  // 训练场之后存档不变
  await page.evaluate(() => { window.__ES.scene.getScene('Game').toMenu(); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  const save1 = await page.evaluate(() => JSON.stringify({ chars: window.__S.data.characters || [], last: window.__S.data.lastChar || null, gold: window.__S.gold, run: !!window.__S.run, cores: window.__S.cores }));
  R.trialClean = { before: save0, after: save1 };

  // ---- 续局：正式局（拥有深渊使徒、雷行者）保存退出再继续 ----
  await page.evaluate(() => { const S = window.__S; S.data.characters = ['thunderwalker', 'abyssal']; S.flush(); });
  await start('abyssal', false);
  R.resume = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); const p = gs.player; p.hp = p.stats.maxHp * 0.5; window.__step(2); return { res: gs.character.res, hp: +(p.hp / p.stats.maxHp).toFixed(2) }; });
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); g.weapons.__old = true; g.saveAndQuit(); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  await page.evaluate(() => window.__ES.scene.getScene('Menu').continueRun());
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && !g.weapons.__old && g.character; }, null, { timeout: 20000, polling: 100 });
  R.resume.after = await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.spawner.update = () => {}; gs.bosses.update = () => {}; gs.update(0, 1000 / 30); return { id: gs.character.id, res: gs.character.res, hp: +(gs.player.hp / gs.player.stats.maxHp).toFixed(2) }; });
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}

// ---- 断言（现状）+ 报告 ----
const W = R.wanderer || {}, T = (R.thunder || {}).run || {}, F = (R.frost || {}).run || {}, D = (R.abyssal || {}).run || {};
A(T.overLen >= 4.9 && T.overLen <= 5.05 && T.cdDuring === +(W.cd * 0.75).toFixed(3) && T.cdAfter === W.cd, `雷行者：超载约 5 秒、冷却 ×0.75、结束恢复（${T.overLen} 秒）`);
A(F.layers && F.layers.length === 4 && F.hits && F.hits.slice(0, 4).every((h) => !h.took && h.hpLoss === 0) && F.hits[4].took, `寒霜骑士：4 层、各挡一次、第 5 次掉血（${JSON.stringify(F.hits)}）`);
const row = (f) => (D.rows || []).find((r) => r.hp === f) || {};
A(row(0.9).actual === 0.05 && row(0.8).actual === 0.15 && row(0.5).actual === 0.35 && row(1).actual === 0, '深渊使徒：剩 90% +5%、80% +15%、半血 +35%、满血 0');
A(D.healed && D.healed.bonus < D.low, `深渊使徒：回血后加成跟着降（${D.low} → ${D.healed && D.healed.bonus}）`);
A(D.desc === '生命越低，伤害越高。半血时 +35%，最高 +70%。最大生命 −15%', `深渊使徒：D20 统一文案（${D.desc}）`);
A(R.trialClean && R.trialClean.before === R.trialClean.after, `训练场试用不改存档（${R.trialClean && R.trialClean.before} → ${R.trialClean && R.trialClean.after}）`);
A(R.resume && R.resume.after && R.resume.after.id === 'abyssal' && Math.abs(R.resume.after.res - 0.35) < 1e-6 && R.resume.after.hp === 0.5, `续局：角色和深渊加成接上（${JSON.stringify(R.resume)}）`);

let md = `# T-063 角色机制实测（chars-measure.mjs，空白存档、连锁闪电起手、Lv1、训练场；每帧 1/30 秒）\n\n`;
md += `| 角色 | 移速 | 冷却倍率 | 最大生命 | 伤害倍率 |\n|---|---|---|---|---|\n`;
for (const [k, v] of [['漫游者', W], ['雷行者', (R.thunder || {}).stats || {}], ['寒霜骑士', (R.frost || {}).stats || {}], ['深渊使徒', (R.abyssal || {}).stats || {}]]) md += `| ${k} | ${v.speed} | ${v.cd} | ${v.hp} | ${v.dmg} |\n`;
md += `\n## 雷行者\n\n- 一直走（移速 ${T.speed}，每像素 ${T.perPx} 电能）：${T.fullWalk} 秒攒满 → 超载。走 1 秒停 1 秒：${T.fullStopGo} 秒（停的时候不攒）。\n`;
md += `- 超载首帧 ${T.overFirst} 秒、末帧 ${T.overLast} 秒，持续 ${T.overLen} 秒（配置 ${T.overload}）；期间冷却 ×${T.cdDuring}（结束后 ${T.cdAfter}），附近 6 只怪时劈了 ${T.bolts} 道（每 0.5 秒一道）。\n`;
md += `\n## 寒霜骑士\n\n- 每帧冻住一只怪：霜甲到手时间 ${(F.layers || []).map((t) => `${t} 秒`).join('、')}（每层间隔至少 0.3 秒，4 层约 ${F.fullAt} 秒）。\n`;
md += `- 受击 10 点：${(F.hits || []).map((h, i) => `第 ${i + 1} 次${h.took ? `掉血 ${h.hpLoss}` : '被挡'}（剩 ${h.left} 层）`).join('；')}。\n- 寒潮（每次挡伤 +2 层寒冷）：旁边的怪 ${(F.hits || []).map((h, i) => `第 ${i + 1} 次后 ${h.nearFrozen ? '冻结' : `寒冷 ${h.nearChill} 层`}`).join('、')}（叠满 3 层冻结，冻结时寒冷清零）。\n`;
md += `\n## 深渊使徒（显示 vs 实际）\n\n| 生命 | 实际加成 | 旧描述「每损失 10% +7%」 | 连续公式（损失 × 70%） | HUD |\n|---|---|---|---|---|\n`;
for (const r of D.rows || []) md += `| ${Math.round(r.hp * 100)}% | +${Math.round(r.actual * 100)}% | +${Math.round(r.oldDesc * 100)}% | +${(r.formula * 100).toFixed(1)}% | ${r.hud} |\n`;
md += `\n- 回血：10% 生命时 +${Math.round((D.low || 0) * 100)}%，回 50% 后（${D.healed && Math.round(D.healed.hp * 100)}%）降到 +${D.healed && Math.round(D.healed.bonus * 100)}%。\n- 新描述（D20）：「${D.desc}」；详情：「${D.detail}」。旧描述在 90% / 80% 生命时写 +7% / +14%，实际 +5% / +15%。\n`;
md += `\n## 存档\n\n- 训练场试用四个角色后：${R.trialClean && R.trialClean.before === R.trialClean.after ? '已拥有角色、上次选择、金币、晶核、快照都没变' : `有变化：${R.trialClean && R.trialClean.before} → ${R.trialClean && R.trialClean.after}`}。\n- 正式局续局：深渊使徒半血时保存退出，继续后加成 +${R.resume && R.resume.after ? Math.round(R.resume.after.res * 100) : '?'}%、生命 ${R.resume && R.resume.after ? Math.round(R.resume.after.hp * 100) : '?'}%。\n`;
fs.writeFileSync(`${out}/chars-measure.md`, md);
await browser.close();
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
