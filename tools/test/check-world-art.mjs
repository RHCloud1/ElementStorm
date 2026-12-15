// T-034（Codex docs/art/world-01 / world-02）：主角、史莱姆、蝙蝠、三种甲虫新贴图 + 精英皇冠。
//   - 贴图：每种用自己的新图（铆甲爬虫 / 铁甲重卫不再借甲壳虫 + tint），显示高度 = 规格（缩放和呼吸 / 朝向 / 精英 1.45 相乘，不累积）
//   - 材质：甲壳虫仍非金属；铆甲 / 铁甲仍是金属（怕酸、抗电倍率照旧）
//   - 皇冠：只给屏内精英（无词缀 / 双词缀都有），Boss 不戴；位置 (x − 0.85r − 20, y − r − 6)；关闭血条仍显示；
//     精英死亡回收后皇冠不再分配，同一池对象复用成普通怪不戴冠、缩放复位
//   - 受击、冻结、锈蚀着色仍走原逻辑；主角胸口核心 +14
//   - 截图 world-<宽>x<高>.png（列阵：普通 / 金属 / 精英并排）
// 用法（CI：tools/test/ci.sh）：node check-world-art.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）。
/**
 * @module M05
 * @feature ES-WORLDART-01.t
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 见文件头
 * @depends config/world-art, M05/enemy-manager spawn drawCrowns, entities/player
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
const errs = [];
const report = { shots: [] };
const A = (ok, msg) => { if (!ok) errs.push('ASSERT: ' + msg); };

for (const view of [{ width: 360, height: 640 }, { width: 390, height: 844 }]) {
  const page = await browser.newPage({ viewport: view });
  page.on('pageerror', (e) => errs.push(String(e.stack || e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  const tag = `${view.width}x${view.height}`;
  try {
    await page.goto(url);
    await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
    await page.evaluate(async () => {
      const { Save } = await import('./src/systems/save.js');
      Save.data.perfHud = false;
      window.__ES.scene.getScene('Menu').scene.start('Game', { stage: 1, main: 'laser', seed: 20261215 });
    });
    await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.enemies && g.run && g.run.time < 2; }, null, { timeout: 20000 });
    const r = await page.evaluate(async () => {
      const { ELITE, TENACITY } = await import('./src/config/bosses.js');
      const { WORLD_ART } = await import('./src/config/world-art.js');
      const gs = window.__ES.scene.getScene('Game');
      gs.spawner.update = () => {};
      gs.bosses.update = () => {};
      gs.openLevelUp = () => {};
      gs.openRelic = () => {};
      gs.weapons.owned.forEach((w) => { w.update = () => {}; });
      gs.player.stats.maxHp = gs.player.hp = 1e7;
      const p = gs.player;
      const E = gs.enemies;
      const elite = (e, affix) => {
        e.elite = true; e.sizeMul = ELITE.sizeMul; e.radius *= ELITE.sizeMul;
        const t = TENACITY.elite; e.ccMul = t.ccMul; e.slowResist = t.slowResist; e.frostMax = t.frostMax; e.frostFreeze = t.frostFreeze;
        e.rim.setVisible(true);
        if (affix && gs.bosses.affixes) gs.bosses.affixes.apply(e);
        return e;
      };
      const still = (e) => { e.speed = 0; e.kbResist = 1; return e; };
      const row = [['slime', -240, -150], ['bat', -80, -150], ['beetle', 80, -150], ['riveter', 240, -150]];
      const out = { mobs: {} };
      for (const [id, dx, dy] of row) out.mobs[id] = still(E.spawn(id, p.x + dx, p.y + dy, 50));
      out.mobs.ironclad = elite(still(E.spawn('ironclad', p.x - 160, p.y + 150, 50)), false);
      out.mobs.eliteSlime = elite(still(E.spawn('slime', p.x + 160, p.y + 150, 50)), true);
      out.mobs.eliteBeetle = elite(still(E.spawn('beetle', p.x, p.y + 260, 50)), true);
      out.mobs.eliteBeetle.hp *= 0.6; // 受伤，血条出来
      out.mobs.riveter.rustT = 3; E.refreshTint(out.mobs.riveter);
      window.__wa = out.mobs;
      return { want: Object.fromEntries(Object.entries(WORLD_ART).map(([k, v]) => [k, v.h])), player: { key: p.sprite.texture.key, h: Math.round(p.sprite.displayHeight), coreDy: Math.round(p.core.y - p.sprite.y) } };
    });
    await page.waitForTimeout(600);
    const s = await page.evaluate(() => {
      const gs = window.__ES.scene.getScene('Game');
      const E = gs.enemies;
      const m = window.__wa;
      const info = (e) => ({ key: e.texture.key, h: Math.round(Math.abs(e.displayHeight) / e.sizeMul), sizeMul: e.sizeMul, texScale: Math.round(e.texScale * 1000) / 1000, tint: e.isTinted ? e.tintTopLeft : null, metal: e.def.material === 'metal', elite: e.elite, serial: e.serial, x: e.x, y: e.y, r: e.radius });
      const res = Object.fromEntries(Object.entries(m).map(([k, e]) => [k, info(e)]));
      const crowns = (E.crowns || []).filter((c) => c.visible).map((c) => ({ x: Math.round(c.x), y: Math.round(c.y), w: Math.round(c.displayWidth), h: Math.round(c.displayHeight) }));
      return { mobs: res, crowns, crownSerial: [...(E.crownSerial || [])] };
    });
    await page.screenshot({ path: `${out}/world-${tag}.png` });
    report.shots.push(`world-${tag}.png`);
    report[tag] = { ...r, ...s };
    const W = r.want;
    for (const [k, id] of [['slime', 'slime'], ['bat', 'bat'], ['beetle', 'beetle'], ['riveter', 'riveter'], ['ironclad', 'ironclad'], ['eliteSlime', 'slime'], ['eliteBeetle', 'beetle']]) {
      const e = s.mobs[k];
      A(e.key === `w-${id}`, `${tag} ${k} 用新图 w-${id}：${e.key}`);
      // 呼吸 / 扇翅让高度在 ±15% 内浮动
      A(Math.abs(e.h - W[id]) <= W[id] * 0.2, `${tag} ${k} 显示高度约 ${W[id]}（除去精英倍数）：${e.h}`);
    }
    A(s.mobs.riveter.metal && s.mobs.ironclad.metal && !s.mobs.beetle.metal, `${tag} 材质：铆甲 / 铁甲金属、甲壳虫非金属`);
    A(s.mobs.ironclad.tint === null && s.mobs.beetle.tint === null, `${tag} 不再固定 tint：${s.mobs.ironclad.tint} ${s.mobs.beetle.tint}`);
    A(s.mobs.riveter.tint !== null, `${tag} 锈蚀着色仍生效`);
    A(r.player.key === 'w-player' && Math.abs(r.player.h - 86) <= 6 && r.player.coreDy === 14, `${tag} 主角新图 86 高、核心 +14：${JSON.stringify(r.player)}`);
    const elites = ['ironclad', 'eliteSlime', 'eliteBeetle'].map((k) => s.mobs[k]);
    A(s.crowns.length === 3 && elites.every((e) => s.crownSerial.includes(e.serial)), `${tag} 三只精英（无词缀 / 有词缀）各一顶皇冠：${s.crowns.length} ${s.crownSerial}`);
    for (const e of elites) {
      const c = s.crowns[s.crownSerial.indexOf(e.serial)];
      A(c && Math.abs(c.x - Math.round(e.x - 0.85 * e.r - 20)) <= 1 && Math.abs(c.y - Math.round(e.y - e.r - 6)) <= 1 && Math.abs(c.h - 22) <= 1 && Math.abs(c.w - 33) <= 2, `${tag} 皇冠位置 / 尺寸 ${JSON.stringify(c)} r ${e.r}`);
    }
    // 关血条仍戴冠；冻结着色；精英死亡回收 → 皇冠不再分配；同一池对象复用成普通怪 → 不戴冠、缩放复位
    const life = await page.evaluate(async () => {
      const gs = window.__ES.scene.getScene('Game');
      const E = gs.enemies;
      const m = window.__wa;
      const frame = () => new Promise((res) => setTimeout(res, 250));
      E.showBars = false;
      await frame();
      const noBars = E.crowns.filter((c) => c.visible).length;
      E.showBars = true;
      m.eliteSlime.frozen = 2; E.refreshTint(m.eliteSlime);
      const frozenTint = m.eliteSlime.tintFill;
      m.eliteSlime.frozen = 0; E.refreshTint(m.eliteSlime);
      const obj = m.eliteSlime;
      const deadSerial = obj.serial;
      gs.combat.kill(obj);
      await frame();
      const afterKill = { crowns: E.crowns.filter((c) => c.visible).length, serials: [...E.crownSerial], hasDead: E.crownSerial.includes(deadSerial) };
      // 把池子里所有空闲对象都拿出来当普通怪 → 必然复用刚死的那只
      const fresh = [];
      for (let i = 0; i < 400; i++) { const e = E.spawn('bat', gs.player.x + 300, gs.player.y + 900, 1); if (!e) break; fresh.push(e); if (e === obj) break; }
      const reused = fresh.includes(obj);
      await frame();
      const reuse = { reused, elite: obj.elite, sizeMul: obj.sizeMul, key: obj.texture.key, crownOnIt: E.crownSerial.includes(obj.serial), crowns: E.crowns.filter((c) => c.visible).length };
      return { noBars, frozenTint, afterKill, reuse, crownObjs: E.crowns.length };
    });
    report[tag].life = life;
    A(life.noBars === 3, `${tag} 关闭血条仍戴冠：${life.noBars}`);
    A(life.frozenTint === true, `${tag} 冻结仍整体填色`);
    A(life.afterKill.crowns === 2 && !life.afterKill.hasDead, `${tag} 精英死亡后皇冠释放：${JSON.stringify(life.afterKill)}`);
    A(!life.reuse.reused || (!life.reuse.elite && life.reuse.sizeMul === 1 && life.reuse.key === 'w-bat' && !life.reuse.crownOnIt && life.reuse.crowns === 2), `${tag} 池复用成普通怪不戴冠：${JSON.stringify(life.reuse)}`);
    A(life.crownObjs <= 3, `${tag} 皇冠对象只按精英数建（${life.crownObjs}）`);
  } catch (e) {
    errs.push(String(e.stack || e));
  }
  await page.close();
}
await browser.close();
report.errors = errs;
console.log(JSON.stringify(report, null, 1));
