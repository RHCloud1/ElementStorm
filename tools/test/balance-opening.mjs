// T-069 开局包围与选卡对照（Codex D21，docs/design-review-d21.md）：只测、不改刷怪和伤害。独立无尽开局 90 秒，同 balance-endless 的机器人
//   （绕圈 + 只按预警闪避，升级 / 遗物选第一项，逻辑按 1/30 秒推进，CI 空白存档）。两组：
//     fixed  电起始、种子 6（T-061 那个 29 秒死亡的种子），第一次升级强制拿旋风 / 烈焰喷射 / 霜棱环（之后照常选第一项）
//     sweep  火 / 电 / 光起始各 N 个种子，同一选卡策略（选第一项）
//   记录：30 / 60 / 90 秒存活；第一次升级前后 3 秒内主角 100 像素内敌人数峰值和受到的伤害（机器人选卡不暂停：「前」= 选卡之前，「后」= 选完继续）；
//   死前 5 秒每 0.5 秒看 8 个方向（走 120 像素、终点 45 像素内没有怪 = 可走）的可走方向数。
// 用法（balance.yml groups=opening）：node balance-opening.mjs [url] [outDir] [seeds=30] [ids=flame,chain,laser] → opening.md / opening.json
/**
 * @module M10
 * @feature ES-BAL-06
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读游戏状态、不改数值；机器人结果不代替真人
 * @depends GameScene（独立无尽）, systems/upgrades, systems/bosses.slams
 * @verify tools/test/balance-opening.mjs
 * @evidence pending
 * @completed pending
 */
import fs from 'node:fs';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const SEEDS = +(process.argv[4] || 30);
const IDS = (process.argv[5] || 'flame,chain,laser').split(',').map((s) => s.trim()).filter(Boolean);
const LIMIT = 90;
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
await page.goto(url);
await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });

async function runOne(id, seed, forced) {
  await page.evaluate(() => {
    const sm = window.__ES.scene;
    for (const k of ['LevelUp', 'Pause', 'ActiveTip', 'GameOver', 'Hud', 'Game']) { const sc = sm.getScene(k); if (sc && (sc.sys.isActive() || sc.sys.isPaused())) sm.stop(k); }
    if (!sm.getScene('Menu').sys.isActive()) sm.start('Menu');
  });
  await page.waitForFunction(() => window.__ES.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });
  await page.waitForTimeout(100);
  await page.evaluate(async ({ id, seed }) => {
    const { Rng } = await import('./src/core/rng.js');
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
    sm.getScene('Menu').scene.start('Game', { stage: 1, main: id, endless: 'solo' });
  }, { id, seed });
  await page.waitForFunction(() => { const g = window.__ES?.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run && g.run.time < 1; }, null, { timeout: 30000 });
  return page.evaluate(({ limit, forced }) => {
    const gs = window.__ES.scene.getScene('Game');
    gs.scene.pause();
    window.__ES.scene.getScene('Hud')?.scene.pause();
    gs.openLevelUp = () => {}; gs.openRelic = () => {}; gs.openActiveTip = () => { gs.activeTip = null; };
    let end = null;
    gs.endRun = () => { end = gs.run.time; };
    gs.settle = () => {};
    let dir = { x: 0, y: 0 };
    gs.inputCtl.getDirection = () => dir;
    const p = gs.player, u = gs.upgrades, run = gs.run;
    const ox = p.x, oy = p.y;
    const hits = [];
    const td = p.takeDamage.bind(p);
    p.takeDamage = (amount, kind = 'other') => { const hp0 = p.hp; const ok = td(amount, kind); if (ok) hits.push({ t: run.time, v: Math.min(amount, hp0), kind }); return ok; };
    const near = (r) => { let n = 0; gs.enemies.pool.forEachActive((e) => { if (!e.dead && (e.x - p.x) ** 2 + (e.y - p.y) ** 2 < r * r) n++; }); return n; };
    const freeDirs = () => {
      let n = 0;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2, tx = p.x + Math.cos(a) * 120, ty = p.y + Math.sin(a) * 120;
        let ok = true;
        gs.enemies.pool.forEachActive((e) => { if (ok && !e.dead && (e.x - tx) ** 2 + (e.y - ty) ** 2 < 45 * 45) ok = false; });
        if (ok) n++;
      }
      return n;
    };
    const pick = (c) => (c.pairs ? c.pairs[0] : c.routes && c.routes.length > 1 ? { ...c, routes: undefined, route: c.routes[0].id, awaken: c.routes[0].cfg } : c);
    const dt = 1 / 30;
    let firstLv = null, forcedDone = !forced;
    const nearLog = [], dirLog = [];
    let sampleT = 0;
    while (run.time < limit && end === null) {
      // 绕圈 + 预警闪避（同 balance-endless dodge）
      const dx = p.x - ox, dy = p.y - oy, d = Math.hypot(dx, dy) || 1, radial = (120 - d) / 120;
      let mx = -dy / d + (dx / d) * radial, my = dx / d + (dy / d) * radial, speed = 0.6;
      if (d < 5) { mx = 1; my = 0; }
      let ex = 0, ey = 0, danger = false;
      for (const s of gs.bosses.slams) { if (s.t < 0) continue; const vx = p.x - s.x, vy = p.y - s.y, dd = Math.hypot(vx, vy); if (dd < s.slam.radius + 40) { danger = true; if (dd > 1) { ex += vx / dd; ey += vy / dd; } else ex += 1; } }
      if (danger) { mx = ex; my = ey; speed = 1; }
      const m = Math.hypot(mx, my) || 1;
      dir = { x: (mx / m) * speed, y: (my / m) * speed };
      gs.snapT = 1e9;
      window.__gameUpdate.call(gs, 0, dt * 1000);
      while (gs.relicPending > 0) { gs.relicPending--; const cards = gs.relics.offer(3); if (cards.length) gs.relics.add(cards[0].id); else gs.xp.pending++; }
      let guard = 0;
      while (gs.xp.pending > 0 && guard++ < 20) {
        if (firstLv === null) firstLv = run.time;
        if (!forcedDone) { // 第一次升级：强制拿指定副技
          forcedDone = true;
          if (!gs.weapons.owned.has(forced)) gs.weapons.add(forced);
          gs.xp.pending--;
          continue;
        }
        const ch = u.choices(3);
        if (!ch.length) { gs.xp.pending = 0; break; }
        if (u.apply(pick(ch[0])) !== false) gs.xp.pending--;
      }
      gs.xp.pending = 0;
      if (gs.potions && gs.player.hp < gs.player.stats.maxHp * 0.5) gs.potions.drink(); // 技能学完后升级存成技能点（ES-POTION-01）：半血以下就回血
      sampleT += dt;
      if (sampleT >= 0.5) { sampleT = 0; nearLog.push({ t: +run.time.toFixed(2), n: near(100) }); dirLog.push({ t: +run.time.toFixed(2), free: freeDirs() }); }
    }
    const death = end;
    const win = (a, b) => hits.filter((h) => h.t >= a && h.t < b).reduce((s, h) => s + h.v, 0);
    const peak = (a, b) => Math.max(0, ...nearLog.filter((x) => x.t >= a && x.t < b).map((x) => x.n));
    const last5 = death !== null ? dirLog.filter((x) => x.t >= death - 5) : [];
    Math.random = window.__realRandom;
    return {
      death: death !== null ? +death.toFixed(1) : null, firstLv: firstLv !== null ? +firstLv.toFixed(2) : null,
      before: firstLv !== null ? { near: peak(firstLv - 3, firstLv), dmg: Math.round(win(firstLv - 3, firstLv)) } : null,
      after: firstLv !== null ? { near: peak(firstLv, firstLv + 3), dmg: Math.round(win(firstLv, firstLv + 3)) } : null,
      freeDirs: last5.map((x) => x.free), killedBy: hits.length && death !== null ? hits[hits.length - 1].kind : null,
      build: [...gs.weapons.owned.values()].map((i) => `${i.def.name}${i.level}`).join(' '), level: run.level,
    };
  }, { limit: LIMIT, forced });
}

const samples = [];
for (const forced of IDS.includes('chain') ? ['tornado', 'flame', 'orbit'] : []) { // 只在电起始那个任务里跑
  const r = await runOne('chain', 6, forced);
  samples.push({ group: 'fixed', id: 'chain', seed: 6, forced, ...r });
  console.log(JSON.stringify({ forced, death: r.death, firstLv: r.firstLv }));
}
for (const id of IDS) for (let seed = 1; seed <= SEEDS; seed++) {
  const r = await runOne(id, seed, null);
  samples.push({ group: 'sweep', id, seed, forced: null, ...r });
}

const med = (xs) => { const v = xs.filter((x) => x !== null && x !== undefined).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
const life = (s) => (s.death ?? LIMIT);
let md = `# T-069 开局包围与选卡对照（balance-opening.mjs，独立无尽开局 ${LIMIT} 秒，${new Date().toISOString().slice(0, 16)}）\n\n> 机器人：绕圈 + 只按预警闪避，升级选第一项，选卡不暂停（「前 / 后」= 第一次升级前 / 后 3 秒）。不改任何数值，机器人结果不代替真人。\n\n`;
md += '## 电起始 · 种子 6 · 第一次升级强制拿\n\n| 第一个副技 | 死亡(s) | 第一次升级(s) | 前 3 秒：100 像素内怪峰值 / 受伤 | 后 3 秒：峰值 / 受伤 | 死前 5 秒可走方向（8 向） | 致死 | 构筑 |\n|---|---|---|---|---|---|---|---|\n';
for (const s of samples.filter((x) => x.group === 'fixed')) md += `| ${s.forced} | ${s.death ?? '活过 90'} | ${s.firstLv ?? '—'} | ${s.before ? `${s.before.near} / ${s.before.dmg}` : '—'} | ${s.after ? `${s.after.near} / ${s.after.dmg}` : '—'} | ${s.freeDirs.join(',') || '—'} | ${s.killedBy || '—'} | ${s.build} |\n`;
md += `\n## 同选卡策略 · 各 ${SEEDS} 个种子\n\n| 起始 | 30 / 60 / 90 秒存活 | 第一次升级（中位秒） | 前 3 秒 峰值 / 受伤（中位） | 后 3 秒 峰值 / 受伤（中位） | 90 秒内死亡的局：死前可走方向（中位，8 向） | 致死来源 |\n|---|---|---|---|---|---|---|\n`;
for (const id of IDS) {
  const L = samples.filter((s) => s.group === 'sweep' && s.id === id);
  const D = L.filter((s) => s.death !== null);
  const kb = {}; for (const s of D) kb[s.killedBy || '?'] = (kb[s.killedBy || '?'] || 0) + 1;
  md += `| ${id} | ${[30, 60, 90].map((t) => L.filter((s) => life(s) >= t).length).join(' / ')}（共 ${L.length}） | ${med(L.map((s) => s.firstLv))} | ${med(L.map((s) => s.before && s.before.near))} / ${med(L.map((s) => s.before && s.before.dmg))} | ${med(L.map((s) => s.after && s.after.near))} / ${med(L.map((s) => s.after && s.after.dmg))} | ${D.length ? med(D.map((s) => med(s.freeDirs))) : '—'} | ${Object.entries(kb).map(([k, n]) => `${k} ${n}`).join('、') || '—'} |\n`;
}
const early = samples.filter((s) => s.group === 'sweep' && s.death !== null);
md += `\n## 90 秒内死亡的局\n\n${early.length ? '| 起始 | 种子 | 死亡(s) | 第一次升级(s) | 前 / 后 3 秒受伤 | 死前可走方向 | 致死 | 构筑 |\n|---|---|---|---|---|---|---|---|\n' + early.map((s) => `| ${s.id} | ${s.seed} | ${s.death} | ${s.firstLv ?? '—'} | ${s.before ? s.before.dmg : '—'} / ${s.after ? s.after.dmg : '—'} | ${s.freeDirs.join(',')} | ${s.killedBy} | ${s.build} |`).join('\n') : '无'}\n`;
fs.writeFileSync(`${out}/opening.json`, JSON.stringify({ seeds: SEEDS, samples, errors: errs }, null, 1));
fs.writeFileSync(`${out}/opening.md`, md);
console.log(md);
await browser.close();
if (errs.length) { console.log(JSON.stringify(errs)); process.exit(1); }
