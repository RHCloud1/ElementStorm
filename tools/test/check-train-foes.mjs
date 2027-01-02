// 训练场换一批敌人（ES-TRAIN-02）：点一下换下一批，种类 / 只数 / 血量 / 精英和 config/training.js 一致，六批转一圈回到混合；技能还在、每秒伤害重算；打死补满、什么都不掉；按在按钮上主角不走；存档不动
// 用法（CI：tools/test/ci.sh）：node check-train-foes.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M12
 * @feature ES-TRAIN-02.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends M12/ES-TRAIN-02, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = { 批: [] };
try {
  await page.evaluate(() => { const sc = window.__ES.scene; sc.getScenes(true)[0].scene.start('Game', { stage: 1, main: 'flame', training: true, kit: { main: 'flame', els: ['fire', 'ice'], goals: [] } }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'), h = window.__ES.scene.getScene('Hud'); return g?.sys.isActive() && g.training?.asked && g.weapons.owned.size === 2 && h.foeBtn; }, null, { timeout: 30000, polling: 100 });
  R.前 = await page.evaluate(async () => {
    const { Save } = await import('./src/systems/save.js'), { TRAINING } = await import('./src/config/training.js'), g = window.__ES.scene.getScene('Game'), h = window.__ES.scene.getScene('Hud'); window.__g = g; window.__T = TRAINING; g.scene.pause();
    window.__save = () => JSON.stringify([Save.gold, Save.data.shards, Save.data.best, Save.data.codex, Save.data.runes]); window.__was = window.__save();
    window.__look = () => { const L = g.enemies.list.filter((e) => !e.dead && e.active), n = {}; for (const e of L) n[e.typeId] = (n[e.typeId] || 0) + 1; return { text: h.foeText.text, n, hp: [...new Set(L.map((e) => Math.round(e.maxHp)))], elite: L.filter((e) => e.elite).length, affix: L.filter((e) => e.affixes && e.affixes.length).length, free: L.every((e) => e.free), skills: g.weapons.owned.size, dps: g.training.dps, 近: Math.round(Math.min(...L.map((e) => Math.hypot(e.x - g.player.x, e.y - g.player.y)))) }; };
    window.__left = () => { const on = new Set(g.enemies.list); return g.enemies.pool.free.filter((e) => !on.has(e) && (e.visible || e.ice.visible || e.aura.visible || e.rim.visible)).length; };
    window.__go = (s) => { for (let i = 0; i < s * 60; i++) { g.snapT = 1e9; g.step(0, 1000 / 60); } };
    const r = h.foeBtn; return { look: window.__look(), block: g.inputCtl.blocker(r.x, r.y), sets: TRAINING.foes.map((f) => ({ name: f.name, crowd: Object.fromEntries(f.crowd || TRAINING.crowd), hp: f.hp || TRAINING.hp, elite: !!f.elite })) };
  });
  A(R.前.look.text === '敌人：混合 ›' && R.前.block, `开头不是混合，或按在按钮上主角会走 ${JSON.stringify(R.前.look)}`);
  const same = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
  for (let i = 1; i <= R.前.sets.length; i++) {
    const want = R.前.sets[i % R.前.sets.length];
    const r = await page.evaluate(() => {
      const g = window.__g, h = window.__ES.scene.getScene('Hud'), b = h.foeBtn, p = { id: 1, downTime: 5, x: b.x, y: b.y, wasCanceled: false }; window.__go(1); for (const e of g.enemies.list.slice(0, 4)) { e.ice.setVisible(true); e.aura.setVisible(true); e.rim.setVisible(true); } b.emit('pointerdown', p); b.emit('pointerup', p); const o = { 换: window.__look(), 剩: window.__left() };
      window.__go(4); o.打 = window.__look().dps; for (const e of g.enemies.list.slice(0, 5)) if (!e.dead && e.active) g.combat.damage(e, 1e9, {}); window.__go(0.2); o.补 = window.__look(); o.掉 = [g.xp.pool.active.length, g.coins.pool.active.length, g.shards.pool ? g.shards.pool.active.length : 0, g.run.gold, g.run.level].join(); o.活 = g.player.alive && !g.run.over && !g.run.sweep; return o;
    });
    A(r.剩 === 0, `换成${want.name}以后，地上还留着 ${r.剩} 只旧怪的冰壳或光环`);
    R.批.push({ name: want.name, dps: Math.round(r.打), 近: r.换.近, hp: r.换.hp.join() });
    A(r.换.text === `敌人：${want.name} ›` && same(r.换.n, want.crowd) && r.换.hp.length === 1 && Math.abs(r.换.hp[0] - want.hp) <= 2 && (r.换.elite > 0) === want.elite && !r.换.affix && r.换.free && r.换.skills === 2 && r.换.dps === 0 && r.换.近 > 90, `${want.name} 和配置对不上 ${JSON.stringify(r.换)}`);
    A(same(r.补.n, want.crowd) && r.补.free && r.掉 === '0,0,0,0,1' && r.活, `${want.name} 打死以后没补满，或掉了东西 ${JSON.stringify([r.补.n, r.掉, r.活])}`);
    if (want.name === '单个首领' || want.name === '精英') { await page.evaluate(() => { window.__g.scene.resume(); }); await S.shot(want.elite ? 'train-elite' : 'train-boss', 900); await page.evaluate(() => { window.__g.scene.pause(); }); }
  }
  A(R.批.every((b) => b.dps > 0), `有的批打不出伤害 ${JSON.stringify(R.批)}`);
  A(await page.evaluate(() => window.__save() === window.__was), '存档变了');
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
