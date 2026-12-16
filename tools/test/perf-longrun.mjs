// T-054 长局性能与资源回收（Codex D19 §C，docs/design-review-d19.md）：测量脚本，不是通过 / 失败的检查（无头 Chrome 的帧时间不能代表手机）。
//   固定场景：同屏 60 / 150 / 260 只怪（不移动、不会死，数量不靠调刷怪），每档分四段各 SEG 秒（实时循环）：
//     a 只有激光   b + 九元素技能   c + 敌方弹幕（毒蟾一直开火）   d + 地上 200 颗经验 / 60 枚金币
//   每段记录：原始帧间隔（requestAnimationFrame 时间戳差，不平滑）的 P50 / P95 / 最大、帧数、活跃池（怪 / 经验 / 金币 / 光效 / 数字 / 尸体 / 子弹）。
//   连续重开五次（scene.restart，每次走完一档 150 只的 b 段）：每次重开后记事件总线监听、Game 场景事件、全局事件、纹理数，看有没有越来越多。
//   结果 perf-longrun.md / perf-longrun.json。真机复测步骤写在 md 末尾（测试版暂停菜单的性能面板）。
// 用法（GitHub Actions balance.yml，groups=perf）：node perf-longrun.mjs [url] [outDir] [segSeconds=5]
/**
 * @module M09
 * @feature ES-PERF-06
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读 / 记录；不改刷怪数、战斗节奏和任何数值；无头结果单列，不能代替真机
 * @depends GameScene, systems/enemy-manager, systems/combat, systems/events
 * @verify tools/test/perf-longrun.mjs
 * @evidence pending
 * @completed pending
 */
import fs from 'node:fs';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const SEG = +(process.argv[4] || 5);
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
const report = { seg: SEG, levels: {}, restarts: [], ua: null };

const start = async () => {
  await page.evaluate(() => { const g = window.__ES.scene.getScene('Game'); if (g.weapons) g.weapons.__old = true; g.openLevelUp = () => {}; g.openRelic = () => {}; g.openActiveTip = () => {}; window.__ES.scene.getScenes(true)[0].scene.start('Game', { stage: 1, main: 'laser' }); });
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && !g.weapons.__old && g.run; }, null, { timeout: 30000, polling: 100 });
  await page.evaluate(() => {
    const gs = window.__ES.scene.getScene('Game');
    gs.spawner.update = () => {};
    gs.bosses.update = () => {};
    gs.player.stats.maxHp = gs.player.hp = 1e9;
    gs.snapT = 1e9;
    gs.inputCtl.getDirection = () => ({ x: 0, y: 0 });
  });
};
// 一段：开始记帧 → 等 SEG 秒 → 收帧间隔和池
const segment = async (label) => {
  await page.evaluate(() => {
    const P = (window.__perf = { d: [], last: null, peak: {} });
    const loop = (ts) => { if (P.last !== null) P.d.push(ts - P.last); P.last = ts; if (!P.stop) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    const gs = window.__ES.scene.getScene('Game');
    P.iv = setInterval(() => {
      const c = gs.combat;
      const now = { enemies: gs.enemies.pool.active.length, gems: gs.xp.pool.active.length, coins: gs.coins.pool.active.length, flashes: c.flashes.active.length, numbers: c.texts.active.length, corpses: c.deathFx.pool.active.length, shots: gs.behaviors.shots.filter((s) => s.life > 0).length };
      for (const [k, v] of Object.entries(now)) P.peak[k] = Math.max(P.peak[k] || 0, v);
    }, 200);
  });
  await page.waitForTimeout(SEG * 1000);
  return page.evaluate((label) => {
    const P = window.__perf;
    P.stop = true;
    clearInterval(P.iv);
    const d = P.d.slice().sort((a, b) => a - b);
    const q = (p) => (d.length ? +d[Math.min(d.length - 1, Math.floor(p * d.length))].toFixed(1) : null);
    return { label, frames: P.d.length, p50: q(0.5), p95: q(0.95), max: d.length ? +d[d.length - 1].toFixed(1) : null, peak: P.peak };
  }, label);
};
const crowd = (n) => page.evaluate((n) => {
  const gs = window.__ES.scene.getScene('Game');
  const p = gs.player;
  gs.enemies.pool.forEachActive((e) => { e.dead = true; gs.enemies.pool.release(e); });
  const types = ['slime', 'bat', 'beetle'];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 * 3, r = 140 + (i % 40) * 9;
    const e = gs.enemies.spawn(types[i % 3], p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, 1);
    if (!e) break;
    e.speed = 0; e.kbResist = 1; e.hp = e.maxHp = 1e12;
  }
  return gs.enemies.pool.active.length;
}, n);
const addElements = () => page.evaluate(() => {
  const w = window.__ES.scene.getScene('Game').weapons;
  for (const id of ['flame', 'nova', 'orbit', 'chain', 'tornado', 'guard', 'trail', 'voidorb']) if (!w.owned.has(id)) w.add(id);
  return [...w.owned.keys()];
});
const addBullets = () => page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  const p = gs.player;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const t = gs.enemies.spawn('toad', p.x + Math.cos(a) * 330, p.y + Math.sin(a) * 330, 1);
    if (t) { t.hp = t.maxHp = 1e12; t.kbResist = 1; }
  }
});
const addDrops = () => page.evaluate(() => {
  const gs = window.__ES.scene.getScene('Game');
  const p = gs.player;
  for (let i = 0; i < 200; i++) { const a = i * 2.39, r = 260 + (i % 30) * 14; gs.xp.drop(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, 1); }
  for (let i = 0; i < 60; i++) { const a = i * 1.7, r = 300 + (i % 20) * 12; gs.coins.drop(p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, 1, 1); }
});
const counts = () => page.evaluate(() => {
  const game = window.__ES, gs = game.scene.getScene('Game');
  const bus = Object.values(gs.bus.listeners).reduce((a, v) => a + v.length, 0);
  const sceneEv = gs.events.eventNames().reduce((a, k) => a + gs.events.listenerCount(k), 0);
  const gameEv = game.events.eventNames().reduce((a, k) => a + game.events.listenerCount(k), 0);
  const hud = game.scene.getScene('Hud');
  const hudEv = hud ? hud.events.eventNames().reduce((a, k) => a + hud.events.listenerCount(k), 0) : 0;
  return { bus, sceneEv, gameEv, hudEv, textures: Object.keys(game.textures.list).length, displayList: gs.children.list.length, heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null };
});

try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
  report.ua = await page.evaluate(() => navigator.userAgent);
  for (const n of [60, 150, 260]) {
    await start();
    const got = await crowd(n);
    const L = (report.levels[n] = { enemies: got, segs: [] });
    L.segs.push(await segment('a 激光'));
    L.weapons = await addElements();
    L.segs.push(await segment('b +九元素'));
    await addBullets();
    L.segs.push(await segment('c +弹幕'));
    await addDrops();
    L.segs.push(await segment('d +掉落物'));
  }
  // 连续重开五次
  for (let i = 0; i < 5; i++) {
    await start();
    await crowd(150);
    await addElements();
    const s = await segment(`重开 ${i + 1}`);
    report.restarts.push({ ...(await counts()), p50: s.p50, p95: s.p95, frames: s.frames });
  }
} catch (e) {
  errs.push('TEST: ' + String(e.stack || e));
}

let md = `# 长局性能与资源回收（T-054，perf-longrun.mjs，${new Date().toISOString().slice(0, 16)}）\n\n`;
md += `> **无头 Chrome（swiftshader 软件渲染）结果**，帧间隔是 requestAnimationFrame 原始时间戳差（不平滑），每段 ${SEG} 秒。不能代表手机，真机结果见下面复测步骤，单独记录。\n> UA：${report.ua}\n\n`;
md += '| 同屏怪 | 段 | 帧数 | P50 ms | P95 ms | 最大 ms | 峰值：怪 / 经验 / 金币 / 光效 / 数字 / 尸体 / 子弹 |\n|---|---|---|---|---|---|---|\n';
for (const [n, L] of Object.entries(report.levels)) for (const s of L.segs) {
  const p = s.peak || {};
  md += `| ${n}（实际 ${L.enemies}） | ${s.label} | ${s.frames} | ${s.p50} | ${s.p95} | ${s.max} | ${p.enemies} / ${p.gems} / ${p.coins} / ${p.flashes} / ${p.numbers} / ${p.corpses} / ${p.shots} |\n`;
}
md += '\n## 连续重开五次（每次 150 只 + 九元素）\n\n| 次 | 总线监听 | Game 事件 | 全局事件 | HUD 事件 | 纹理 | 显示列表 | JS 堆 MB | P50 / P95 ms |\n|---|---|---|---|---|---|---|---|---|\n';
report.restarts.forEach((r, i) => { md += `| ${i + 1} | ${r.bus} | ${r.sceneEv} | ${r.gameEv} | ${r.hudEv} | ${r.textures} | ${r.displayList} | ${r.heapMB ?? '—'} | ${r.p50} / ${r.p95} |\n`; });
const R = report.restarts;
if (R.length >= 2) {
  const grow = ['bus', 'sceneEv', 'gameEv', 'hudEv', 'textures'].filter((k) => R[R.length - 1][k] > R[0][k]);
  md += `\n重开后增长的计数：${grow.length ? grow.map((k) => `${k} ${R[0][k]} → ${R[R.length - 1][k]}`).join('；') : '无（监听、纹理在五次重开后不变）'}\n`;
  report.growth = grow;
}
md += '\n## 真机复测步骤\n\n1. 装测试版 APK（`ElementStorm-x.y.z-test.apk`），进第一关，暂停菜单打开「性能面板」（ES-PERF-03，左下角显示帧时间和活跃池）。\n2. 用测试面板加满九元素技能，站在原地让怪堆到 60 / 150 / 260 左右（或独立无尽 10 分钟后），每档记 30 秒面板上的帧时间和池数。\n3. 从暂停菜单「重新开始」五次，每次进局 30 秒后记一次面板，看帧时间和池数是否逐次变差。\n4. 机型、系统版本、电量 / 发热状态一起记下，和本表分开填。\n';
fs.writeFileSync(`${out}/perf-longrun.json`, JSON.stringify({ ...report, errors: errs }, null, 1));
fs.writeFileSync(`${out}/perf-longrun.md`, md);
console.log(md);
await browser.close();
if (errs.length) { console.log(JSON.stringify(errs)); process.exit(1); }
