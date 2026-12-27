// T-097 / T-098 融合基线（手动跑，不进 ALL）：用实验场（T-089）的固定步长和种子，比较「两个 Lv5 单技能」和「融合后」（腾出的格子空着）。
//   全部 36 组：高血单体 2 万、两团分散、突进夹远程，各 15 秒，站着不动；首批四组另加：首领标记单体、移动、两边各自的专精。
//   没有起始技能、觉醒、天赋、词缀、研修；玩家属性是基础值。无头桌面 Chromium，不渲染。
// 用法：node fusion-baseline.mjs [url] [outDir] → 打印 JSON，另写 outDir/fusion-baseline.md
import { chromium } from 'playwright';
import fs from 'node:fs';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
const FOCUS = ['fire+void', 'thunder+void', 'void+water', 'fire+ice', 'water+wind', 'earth+water', 'thunder+wind']; // 后三组：T-138 复量
const open = async () => {
  const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
  page.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 400)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 300)); });
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 40000, polling: 100 });
  await page.evaluate(() => { window.__ES.scene.getScene('Menu').scene.start('Game', { trial: true, stage: 1, main: 'laser', seed: 9, lab: { v: 1, scene: 'single', seed: 9, main: 'laser', char: 'wanderer', load: null } }); });
  await page.waitForFunction(() => window.__ES.scene.getScene('Game')?.lab, null, { timeout: 20000, polling: 50 });
  return page;
};
const sim = async (page, job) => {
  await page.evaluate(async (job) => {
    const { startLab } = await import('./src/systems/lab.js');
    const { LAB_SCENES } = await import('./src/config/lab.js');
    const g = window.__ES, gs = g.scene.getScene('Game');
    window.__old = gs.lab;
    g.loop.wake();
    void LAB_SCENES;
    startLab(gs, { v: 1, scene: job.scene, seed: 9, main: 'laser', char: 'wanderer', terrain: false, load: { weapons: job.weapons, consumed: [], passives: [] } });
  }, job);
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('Game'); return s.sys.isActive() && s.lab && s.lab !== window.__old; }, null, { timeout: 20000, polling: 20 });
  return page.evaluate((job) => {
    const g = window.__ES, gs = g.scene.getScene('Game'), p = gs.player;
    g.loop.sleep();
    gs.shotsBlocked = gs.shotsIntercepted = 0; // 场景实例复用，重开时这两个计数不会自己清零
    if (job.boss) for (const e of gs.enemies.list) e.boss = true;
    if (job.move) gs.inputCtl.getDirection = () => (gs.run.time < 1 ? { x: 0, y: 0 } : { x: Math.cos(gs.run.time * 0.7), y: Math.sin(gs.run.time * 0.7) }); // 前 1 秒站着：接手前可能已经实时跑了几帧，不站着就每次不一样
    let t = performance.now(), n = 0, alive = 0, held = 0, near = 0;
    while (gs.run.time < 15 && !(gs.lab.s.clearAt !== null)) {
      t += 1000 / 60; g.scene.update(t, 1000 / 60);
      if (++n % 6 === 0) for (const e of gs.enemies.list) { if (e.dead) continue; alive++; if (e.frozen > 0 || e.stun > 0 || e.airborne > 0) held++; if (Math.hypot(e.x - p.x, e.y - p.y) < 130) near++; }
    }
    const r = gs.lab.report();
    return { dps: r.dps, dealt: r.dealt, targets: r.targets, kills: r.kills, clearAt: r.clearAt, first: r.firstDealt, hurts: r.hurts, hurtSum: r.hurtSum, firstHurt: r.firstHurt, held: +(held / Math.max(1, alive)).toFixed(2), near: +(near / Math.max(1, alive)).toFixed(2), blocked: (gs.shotsIntercepted || 0) + (gs.shotsBlocked || 0) };
  }, job);
};
let result = {};
try {
  const pages = await Promise.all([0, 1, 2, 3].map(open));
  const meta = await pages[0].evaluate(async () => {
    const { PAIRS } = await import('./src/config/fusions.js');
    const { MAIN_WEAPONS } = await import('./src/config/mains.js');
    const { SPECS } = await import('./src/config/specs.js');
    const id = Object.fromEntries(MAIN_WEAPONS.map((m) => [m.el, m.id]));
    return { pairs: PAIRS.filter((p) => !p.reserved).map((p) => ({ key: p.key, els: p.els, name: p.name, host: p.host, result: p.result || null, ids: p.els.map((e) => id[e]), fused: p.els.find((e) => id[e] !== p.host) })), specs: Object.fromEntries(Object.entries(SPECS).map(([k, v]) => [k, v.name])) };
  });
  const jobs = [];
  for (const p of meta.pairs) {
    const dual = p.ids.map((id) => ({ id, level: 5, formVer: 2 }));
    const fused = p.result ? [{ id: p.result, level: 5, pairKey: p.key, result: true, formVer: 2 }] : [{ id: p.host, level: 5, fused: p.fused, pairKey: p.key, formVer: 2 }];
    for (const scene of ['single', 'clusters', 'charge']) { jobs.push({ key: p.key, kind: 'dual', scene, weapons: dual }); jobs.push({ key: p.key, kind: 'fused', scene, weapons: fused }); }
    for (const [kind, w] of [['dual', dual], ['fused', fused]]) for (const scene of ['clusters', 'charge']) jobs.push({ key: p.key, kind, scene, move: true, weapons: w }); // 路径类（毒）站着不动没有意义
    if (FOCUS.includes(p.key)) {
      for (const [kind, w] of [['dual', dual], ['fused', fused]]) { jobs.push({ key: p.key, kind, scene: 'single', boss: true, weapons: w }); }
      for (const i of [0, 1]) for (const scene of ['single', 'clusters', 'charge']) jobs.push({ key: p.key, kind: 'spec:' + p.ids[i], scene, weapons: dual.map((d, k) => (k === i ? { ...d, spec: d.id } : d)) });
    }
  }
  const rows = [];
  let k = 0;
  await Promise.all(pages.map(async (page) => { while (k < jobs.length) { const j = jobs[k++]; const r = await sim(page, j); rows.push({ key: j.key, kind: j.kind, scene: j.scene + (j.boss ? ':boss' : '') + (j.move ? ':move' : ''), ...r }); } }));
  const get = (key, kind, scene) => rows.find((r) => r.key === key && r.kind === kind && r.scene === scene);
  let md = '| 配方 | 名字 | 单体每秒 双技→融合 | 两团 清完或击杀 双→融 | 两团命中 双→融 | 突进场 受击伤害 双→融 | 突进场 击杀 双→融 | 控制占比 双→融 | 拦弹 双→融 | 移动两团 双→融 | 移动突进 受击/击杀 双→融 |\n|---|---|---|---|---|---|---|---|---|---|---|\n';
  const c = (r) => (r.clearAt !== null ? `${r.clearAt.toFixed(1)} 秒` : `${r.kills}/32`);
  for (const p of meta.pairs) {
    const [a, b] = ['dual', 'fused'].map((x) => ({ s: get(p.key, x, 'single'), c: get(p.key, x, 'clusters'), h: get(p.key, x, 'charge'), m: get(p.key, x, 'clusters:move'), q: get(p.key, x, 'charge:move') }));
    md += `| ${p.key} | ${p.name} | ${a.s.dps} → ${b.s.dps} | ${c(a.c)} → ${c(b.c)} | ${a.c.targets} → ${b.c.targets} | ${a.h.hurtSum} → ${b.h.hurtSum} | ${a.h.kills} → ${b.h.kills} | ${a.h.held} → ${b.h.held} | ${a.h.blocked} → ${b.h.blocked} | ${c(a.m)} → ${c(b.m)} | ${a.q.hurtSum}/${a.q.kills} → ${b.q.hurtSum}/${b.q.kills} |\n`;
  }
  fs.writeFileSync(`${out}/fusion-baseline.md`, md);
  result = { jobs: rows.length, focus: rows.filter((r) => FOCUS.includes(r.key)).sort((x, y) => (x.key + x.scene + x.kind).localeCompare(y.key + y.scene + y.kind)), specs: meta.specs };
  fs.writeFileSync(`${out}/fusion-baseline-rows.json`, JSON.stringify(rows));
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: result }));
