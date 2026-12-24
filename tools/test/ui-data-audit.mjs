// T-072 升级与结算数据核对（Codex D21，docs/design-review-d21.md）：给新版界面准备的测试输出，只写样例和差异表，不移植预览、不改规则。
//   1 九元素技能 Lv1→5 相邻等级的真实增量（damage / dps / cooldown / 数量类字段），和每级旧文案里写的数字对比（例：连锁闪电 Lv3→4 伤害 32→39，旧文案写 +6）
//   2 八个被动 Lv0→5 每级真实增量（按 apply 实算）和 levelDesc 对比
//   3 融合配方：36 组是否都有图标（独立原画或图集格），没有的列出来
//   4 实际局面：在场满 / 累计满时出不出新元素、某个技能专精会放弃哪些配方、闯关 / 无尽的主动与专精上限
//   5 结算：首通转无尽、两次复活、钱包不够但待领够——每一步的拾取、已到账、待领、最后钱包
// 结果 ui-data.md / ui-data.json。用法（CI：tools/test/ci.sh）：node ui-data-audit.mjs [url] [outDir]
/**
 * @module M07
 * @feature ES-UIDATA-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读 / 记录；不改规则和文案
 * @depends config/weapons, config/upgrades PASSIVES / RUN_CAPS, config/fusions, config/fusion-art, systems/upgrades, GameScene 结算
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
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };
const R = {};
const ELS = { fire: 'flame', water: 'nova', ice: 'orbit', thunder: 'chain', wind: 'tornado', earth: 'guard', poison: 'trail', light: 'laser', void: 'voidorb' };

const start = async (data) => {
  await page.evaluate((data) => { const sm = window.__ES.scene; for (const k of ['GameOver', 'Hud', 'Game', 'Menu']) if (sm.isActive(k) || sm.isPaused(k)) sm.stop(k); const g = sm.getScene('Game'); if (g.weapons) g.weapons.__old = true; g.openLevelUp = () => {}; g.openRelic = () => {}; g.openActiveTip = () => {}; sm.start('Game', data); }, data);
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && !g.weapons.__old && g.run; }, null, { timeout: 20000, polling: 100 });
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.spawner.update = () => {}; gs.bosses.update = () => {}; gs.player.stats.maxHp = gs.player.hp = 1e7; gs.coins.pool.releaseAll(); });
};

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 });
  // ---- 1 / 2 / 3：配置 ----
  Object.assign(R, await page.evaluate(async (ELS) => {
    const { WEAPONS } = await import('./src/config/weapons.js');
    const { PASSIVES, PASSIVE_MAX_LEVEL, RUN_CAPS } = await import('./src/config/upgrades.js');
    const { PAIRS } = await import('./src/config/fusions.js');
    const { FUSION_ART_FRAME, FUSION_SOLO_ART } = await import('./src/config/fusion-art.js');
    const weapons = [];
    for (const [el, id] of Object.entries(ELS)) {
      const L = WEAPONS[id].pureLevels || WEAPONS[id].levels; // 升级卡上的技能都没融合
      for (let i = 1; i < L.length; i++) {
        const a = L[i - 1], b = L[i];
        const diff = {};
        for (const k of Object.keys(b)) if (typeof b[k] === 'number' && a[k] !== b[k]) diff[k] = [a[k], b[k]];
        const main = 'damage' in b ? 'damage' : 'dps' in b ? 'dps' : null;
        const m = /伤害\s*\+\s*(\d+)(%)?/.exec(b.desc || '');
        let claim = null, actual = null, mismatch = false;
        if (m && main) {
          claim = m[2] ? `+${m[1]}%` : `+${m[1]}`;
          actual = m[2] ? `+${Math.round((b[main] / a[main] - 1) * 100)}%` : `+${+(b[main] - a[main]).toFixed(2)}`;
          mismatch = claim !== actual;
        }
        weapons.push({ el, id, name: WEAPONS[id].name, from: i, to: i + 1, diff, desc: b.desc || '', claim, actual, mismatch });
      }
    }
    // 被动：在一份干净属性上按 apply 实算每级增量
    const base = () => ({ damageMul: 1, maxHp: 100, regen: 0, moveSpeed: 200, cooldownMul: 1, areaMul: 1, projectileBonus: 0, multicastDamage: 0, luck: 0, critChance: 0, pickupRadius: 100, xpMul: 1, magnet: 0 });
    const passives = [];
    for (const [k, p] of Object.entries(PASSIVES)) {
      for (let lv = 1; lv <= PASSIVE_MAX_LEVEL; lv++) {
        const s0 = base(), s1 = base();
        p.apply(s0, lv - 1); p.apply(s1, lv);
        const d = {};
        for (const f of Object.keys(s1)) if (Math.abs(s1[f] - s0[f]) > 1e-9) d[f] = +(s1[f] - s0[f]).toFixed(4);
        passives.push({ key: k, name: p.name, lv, desc: p.levelDesc ? p.levelDesc(lv) : '', delta: d });
      }
    }
    const recipes = PAIRS.filter((x) => !x.reserved).map((x) => ({ key: x.key, name: x.name, host: x.host, result: x.result || null, art: FUSION_SOLO_ART[x.key] ? 'solo' : FUSION_ART_FRAME[x.key] !== undefined ? `atlas#${FUSION_ART_FRAME[x.key]}` : null }));
    return { weapons, passives, recipes, caps: RUN_CAPS, passiveCount: Object.keys(PASSIVES).length };
  }, ELS));

  // ---- 4：实际局面（闯关 / 无尽各一局） ----
  R.board = {};
  for (const mode of ['stage', 'endless']) {
    await start(mode === 'stage' ? { stage: 1, main: 'laser' } : { stage: 1, main: 'laser', endless: 'solo' });
    R.board[mode] = await page.evaluate(() => {
      const gs = window.__ES.scene.getScene('Game'), u = gs.upgrades, w = gs.weapons;
      const r = { caps: u.capStatus() };
      const add = (id) => { if (!w.owned.has(id)) { w.add(id); w.owned.get(id).update = () => {}; } };
      // 专精会放弃哪些配方：火（烈焰喷射）满级时
      add('flame'); w.owned.get('flame').level = 5;
      r.forfeitFlame = u.forfeits(w.owned.get('flame'));
      // 在场满
      for (const id of ['nova', 'orbit', 'tornado', 'chain', 'guard', 'trail']) { if (u.capStatus().slots[0] >= u.capStatus().slots[1]) break; add(id); }
      const kinds = () => { const c = u.choices(3); return c.map((x) => `${x.kind}${x.isNew ? '·新' : ''}`); };
      r.slotsFull = { status: u.capStatus(), why: u.capText().why, choices: kinds() };
      // 累计满（多放几个让累计元素满）
      for (const id of ['chain', 'guard', 'trail', 'tornado', 'orbit', 'nova']) add(id);
      r.elementsFull = { status: u.capStatus(), why: u.capText().why, choices: kinds() };
      return r;
    });
  }

  // ---- 5：结算 ----
  await page.evaluate(async () => { const { Save } = await import('./src/systems/save.js'); window.__S = Save; });
  const wallet = () => page.evaluate(() => window.__S.gold);
  const snap = (label) => page.evaluate((label) => { const gs = window.__ES.scene.getScene('Game'), run = gs.run, S = window.__S; return { label, runGold: run.gold, pending: run.endlessPendGold || 0, credited: (run.gold || 0) - (run.endlessPendGold || 0), wallet: S.gold, mat: { ...(run.endlessMat || {}) } }; }, label);
  const die = async () => { await page.evaluate(() => { window.__ES.scene.getScene('Game').player.alive = false; }); await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive(), null, { timeout: 30000, polling: 100 }).catch(async (e) => { throw new Error(`死了没进结算页：${JSON.stringify(await page.evaluate(() => { const sm = window.__ES.scene, g = sm.getScene('Game'); return { on: sm.scenes.filter((s) => sm.isActive(s.sys.settings.key) || sm.isPaused(s.sys.settings.key)).map((s) => s.sys.settings.key + (sm.isPaused(s.sys.settings.key) ? '(停)' : '')), alive: g.player.alive, over: g.run && g.run.over, pending: g.xp.pending, meet: !!(g.encounters && g.encounters.pending) }; }))}\n${e.message}`); }); };
  const toMenu = async () => { await page.evaluate(() => window.__ES.scene.getScene('Game').toMenu()); await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000, polling: 100 }); };
  R.settle = {};
  // a 首通转无尽
  await page.evaluate(() => { window.__S.data.gold = 1000; window.__S.flush(); });
  await start({ stage: 1, main: 'laser' });
  const steps = [];
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.run.gold += 37; window.__S.addGold(37); gs.run.time = 420; gs.bosses.update = Object.getPrototypeOf(gs.bosses).update.bind(gs.bosses); gs.bosses.schedule = [{ at: gs.run.time + 0.05, id: 'golem', final: true }]; gs.bosses.bossIndex = 0; });
  steps.push(await snap('拾取 37 金（主线中）'));
  await page.waitForFunction(() => !!window.__ES.scene.getScene('Game').bosses.boss, null, { timeout: 30000, polling: 100 });
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); const b = gs.bosses.boss; gs.combat.damage(b, b.hp + 1, {}); });
  await page.waitForFunction(() => window.__ES.scene.getScene('GameOver')?.sys.isActive() && window.__ES.scene.getScene('GameOver').endlessButton, null, { timeout: 30000, polling: 100 });
  steps.push(await snap('首通结算（通关奖励已到账）'));
  await page.evaluate(() => window.__ES.scene.getScene('Game').startEndless());
  await page.waitForFunction(() => !window.__ES.scene.getScene('GameOver').sys.isActive(), null, { timeout: 5000, polling: 100 });
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.spawner.update = () => {}; gs.bosses.update = () => {}; gs.run.time = gs.run.endlessAt + 300.01; gs.update(0, 1000 / 30); });
  steps.push(await snap('续战 5 分钟'));
  await die();
  steps.push(await snap('死亡（结算页）'));
  await toMenu();
  steps.push({ label: '离开结算页（入账）', wallet: await wallet() });
  R.settle.firstClearContinue = steps;
  // b 两次复活
  const s2 = [];
  await page.evaluate(() => { window.__S.data.gold = 5000; window.__S.flush(); });
  await start({ stage: 1, main: 'laser', endless: 'solo' });
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.run.time = gs.run.endlessAt + 120.01; gs.update(0, 1000 / 30); });
  s2.push(await snap('无尽 2 分钟'));
  for (let k = 1; k <= 2; k++) {
    await die();
    const cost = await page.evaluate(() => window.__ES.scene.getScene('Game').reviveCost);
    s2.push({ ...(await snap(`第 ${k} 次死亡`)), reviveCost: cost });
    await page.evaluate(() => window.__ES.scene.getScene('Game').revive());
    await page.waitForFunction(() => !window.__ES.scene.getScene('GameOver').sys.isActive(), null, { timeout: 5000, polling: 100 });
    s2.push(await snap(`第 ${k} 次复活后`));
    await page.evaluate((k) => { const gs = window.__ES.scene.getScene('Game'); gs.spawner.update = () => {}; gs.bosses.update = () => {}; gs.run.time = gs.run.endlessAt + 120.01 + k * 60; gs.update(0, 1000 / 30); }, k);
  }
  await die();
  s2.push({ ...(await snap('第 3 次死亡（不能再复活）')), reviveCost: await page.evaluate(() => window.__ES.scene.getScene('Game').reviveCost) });
  await toMenu();
  s2.push({ label: '离开结算页（入账）', wallet: await wallet() });
  R.settle.twoRevives = s2;
  // c 钱包不够、待领够
  const s3 = [];
  await page.evaluate(() => { window.__S.data.gold = 0; window.__S.flush(); });
  await start({ stage: 1, main: 'laser', endless: 'solo' });
  await page.evaluate(() => { const gs = window.__ES.scene.getScene('Game'); gs.run.time = gs.run.endlessAt + 599.9; gs.update(0, 1000 / 30); gs.run.time = gs.run.endlessAt + 600.01; gs.update(0, 1000 / 30); });
  await die();
  s3.push({ ...(await snap('死亡：钱包 0、待领够复活')), reviveCost: await page.evaluate(() => window.__ES.scene.getScene('Game').reviveCost), revive: await page.evaluate(() => window.__ES.scene.getScene('Game').revive()) });
  await toMenu();
  s3.push({ label: '离开结算页（入账）', wallet: await wallet() });
  R.settle.poorWallet = s3;
} catch (e) {
  errs.push('EXCEPTION: ' + (e.stack || e));
}

// ---- 断言（只查输出完整和明显问题）+ 报告 ----
A(R.weapons && R.weapons.length === 36, `九元素各 4 段相邻等级（${R.weapons && R.weapons.length}）`);
A(R.passiveCount === 8 && R.passives.length === 40, `八个被动各 5 级（${R.passiveCount} / ${R.passives && R.passives.length}）`);
A(R.recipes && R.recipes.length === 36, `36 组配方（${R.recipes && R.recipes.length}）`);
const off = (R.weapons || []).filter((x) => x.mismatch).map((x) => `${x.name} ${x.from}→${x.to} 写 ${x.claim} 实际 ${x.actual}`);
A(!off.length, `升级卡上写的伤害和实际一样（纯技能表；T-072 时电的旧文案对不上，ES-BAL-13 起全部对齐）：${off.join('；')}`);
let md = '# T-072 升级与结算数据核对（ui-data-audit.mjs，只输出、不改规则）\n\n## 1 九元素技能相邻等级\n\n| 技能 | 等级 | 真实变化 | 旧文案 | 文案写的伤害 | 实际伤害变化 | 差异 |\n|---|---|---|---|---|---|---|\n';
for (const x of R.weapons || []) md += `| ${x.name} | ${x.from}→${x.to} | ${Object.entries(x.diff).map(([k, [a, b]]) => `${k} ${a}→${b}`).join('，')} | ${x.desc} | ${x.claim ?? '—'} | ${x.actual ?? '—'} | ${x.mismatch ? '**不一致**' : ''} |\n`;
md += `\n文案和实际伤害不一致：${(R.weapons || []).filter((x) => x.mismatch).map((x) => `${x.name} Lv${x.from}→${x.to}（写 ${x.claim}，实际 ${x.actual}）`).join('；') || '无'}。\n`;
md += '\n## 2 八个被动每级\n\n| 被动 | 等级 | 文案 | 实际增量（相对上一级） |\n|---|---|---|---|\n';
for (const p of R.passives || []) md += `| ${p.name} | ${p.lv} | ${p.desc} | ${Object.entries(p.delta).map(([k, v]) => `${k} ${v > 0 ? '+' : ''}${v}`).join('，') || '—'} |\n`;
md += `\n## 3 融合配方图标（${(R.recipes || []).length} 组）\n\n缺图标：${(R.recipes || []).filter((r) => !r.art).map((r) => `${r.name}（${r.key}）`).join('、') || '无'}。\n\n| 配方 | 键 | 主体 | 合成技能 | 图标 |\n|---|---|---|---|---|\n`;
for (const r of R.recipes || []) md += `| ${r.name} | ${r.key} | ${r.host} | ${r.result || '—'} | ${r.art || '**缺**'} |\n`;
md += `\n## 4 局面与上限\n\n- 上限（config/upgrades.js RUN_CAPS）：闯关 ${JSON.stringify((R.caps || {}).stage)}；无尽 ${JSON.stringify((R.caps || {}).endless)}。\n`;
for (const [mode, b] of Object.entries(R.board || {})) {
  md += `- **${mode === 'stage' ? '闯关' : '无尽'}**：开局 在场 ${b.caps.slots.join('/')}、累计元素 ${b.caps.elements.join('/')}、专精 ${b.caps.specs.join('/')}、融合 ${b.caps.fusions.join('/')}；烈焰喷射专精会放弃 ${b.forfeitFlame.length} 种融合（${b.forfeitFlame.join('、') || '无'}）。\n`;
  md += `  - 在场满（${b.slotsFull.status.slots.join('/')}）：${b.slotsFull.why}；候选 ${b.slotsFull.choices.join('、')}\n`;
  md += `  - 累计满（${b.elementsFull.status.elements.join('/')}）：${b.elementsFull.why}；候选 ${b.elementsFull.choices.join('、')}\n`;
}
md += '\n## 5 结算样例（拾取 / 已到账 / 待领 / 钱包）\n\n';
for (const [k, steps] of Object.entries(R.settle || {})) {
  md += `### ${{ firstClearContinue: '首通转无尽', twoRevives: '无尽两次复活', poorWallet: '钱包不够、待领够' }[k]}\n\n| 步骤 | 本局金币（含待领） | 已到账 | 待领金币 | 钱包 | 复活价 |\n|---|---|---|---|---|---|\n`;
  for (const s of steps) md += `| ${s.label} | ${s.runGold ?? '—'} | ${s.credited ?? '—'} | ${s.pending ?? '—'} | ${s.wallet} | ${s.reviveCost ?? '—'}${s.revive === false ? '（复活失败，没扣）' : ''} |\n`;
  md += '\n';
}
fs.writeFileSync(`${out}/ui-data.md`, md);
fs.writeFileSync(`${out}/ui-data.json`, JSON.stringify({ ...R, errors: errs }, null, 1));
await browser.close();
console.log(JSON.stringify({ errors: errs, mismatches: (R.weapons || []).filter((x) => x.mismatch).length, missingArt: (R.recipes || []).filter((r) => !r.art).length }, null, 1));
