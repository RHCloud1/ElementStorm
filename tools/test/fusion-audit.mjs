// T-101 融合属性继承审计：36 组逐一用真实升级卡融合（两种学习顺序）+ 存档续局，读运行时的等级表 / 技能常数 / 融合修正，
// 和单独技能的纯系取值（T-083 pureLevels / pure）对照。只报告，不改数值。用法：node fusion-audit.mjs [url] [outDir] → fusion-audit.md / JSON
import fs from 'node:fs';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/', out = process.argv[3] || '.';
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 405, height: 720 } });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
let rows = [];
try {
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 40000, polling: 100 });
  await page.evaluate(() => window.__ES.scene.getScene('Menu').startStage(1, true, 'laser'));
  await page.waitForFunction(() => { const g = window.__ES.scene.getScene('Game'); return g?.sys.isActive() && g.weapons && g.run; }, null, { timeout: 30000, polling: 100 });
  rows = await page.evaluate(async () => {
    const { PAIRS } = await import('./src/config/fusions.js');
    const { MAIN_WEAPONS } = await import('./src/config/mains.js');
    const { snapshot, restore } = await import('./src/systems/run-save.js');
    window.__ES.loop.sleep();
    const gs = window.__ES.scene.getScene('Game'), w = gs.weapons, id = Object.fromEntries(MAIN_WEAPONS.map((m) => [m.el, m.id]));
    const reset = () => { for (const i of w.owned.values()) i.destroy(); w.owned.clear(); w.consumed.clear(); w.starter = null; };
    const num = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k, v]) => k !== 'desc' && k !== 'name' && (typeof v === 'number' || typeof v === 'boolean')));
    const finger = (i) => ({ id: i.id, level: i.level, fused: i.fused || null, key: i.fusion && i.fusion.key, stats: num(i.stats), dv: Object.fromEntries(Object.keys(i.def.pure || {}).map((k) => [k, i.dv(k)])), def: num(i.def),
      mods: (i.fusion && i.fusion.mods) || {}, dmgMul: i.fused ? i.fusion.dmgMul ?? null : 1, awk: i.awakenDmg, range: i.id === 'laser' || i.id === 'vacuum' ? Math.round(i.range) : undefined });
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const learn = (ids) => { reset(); for (const x of ids) { w.add(x); w.owned.get(x).level = 5; } };
    const rows = [];
    for (const p of PAIRS.filter((x) => !x.reserved)) {
      const ids = p.els.map((e) => id[e]), row = { key: p.key, name: p.name, ids };
      learn(ids);
      row.pure = ids.map((x) => finger(w.owned.get(x)));
      row.table = ids.map((x) => { const d = w.owned.get(x).def; return num(d.levels[4]); });
      const prints = [];
      for (const order of [ids, ids.slice().reverse()]) {
        learn(order);
        const c = gs.upgrades.candidates().find((x) => x.kind === 'fusion' && x.fusion.key === p.key);
        if (!c || gs.upgrades.apply(c) === false) { prints.push(null); continue; }
        prints.push(finger([...w.owned.values()].find((i) => i.fusion && i.fusion.key === p.key)));
      }
      row.fused = prints[0]; row.orderSame = !!prints[0] && same(prints[0], prints[1]);
      const snap = JSON.parse(JSON.stringify(snapshot(gs)));
      restore(gs, snap);
      row.resumeSame = same(prints[1], finger([...w.owned.values()].find((i) => i.fusion && i.fusion.key === p.key) || {})) && !gs.restoreWarnings.length;
      rows.push(row);
    }
    return rows;
  });
  let md = '| 配方 | 名字 | 主体 | 主体纯系有而融合没有的取值（纯系 → 融合） | 融合修正 | 伤害倍率 | 学习顺序一致 | 续局一致 |\n|---|---|---|---|---|---|---|---|\n';
  for (const r of rows) {
    const f = r.fused;
    if (!f) { md += `| ${r.key} | ${r.name} | — | 没出融合卡 | | | | |\n`; continue; }
    const own = r.pure.find((x) => x.id === f.id), diff = [];
    if (own) {
      for (const k of new Set([...Object.keys(own.stats), ...Object.keys(f.stats)])) if (own.stats[k] !== f.stats[k]) diff.push(`${k} ${own.stats[k]} → ${f.stats[k]}`);
      for (const k of Object.keys(own.dv)) if (JSON.stringify(own.dv[k]) !== JSON.stringify(f.dv[k])) diff.push(`${k} ${typeof own.dv[k] === 'object' ? '有' : own.dv[k]} → ${f.dv[k] === undefined ? '无' : f.dv[k]}`);
      if (own.range) diff.push(`实际射程 ${own.range} → ${f.range}`);
    }
    r.diff = diff;
    md += `| ${r.key} | ${r.name} | ${f.id}${own ? '' : '（独立技能）'} | ${diff.join('；') || (own ? '没有差异' : `自己的表：${JSON.stringify(f.stats)}`)} | ${JSON.stringify(f.mods)} | ×${f.dmgMul ?? '默认'} | ${r.orderSame ? '是' : '否'} | ${r.resumeSame ? '是' : '否'} |\n`;
  }
  fs.writeFileSync(`${out}/fusion-audit.md`, md);
  fs.writeFileSync(`${out}/fusion-audit-rows.json`, JSON.stringify(rows));
  if (rows.length !== 36) errs.push(`ASSERT: 应当 36 组，实际 ${rows.length}`);
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await browser.close();
console.log(JSON.stringify({ errors: errs, report: rows.map((r) => ({ key: r.key, diff: r.diff, order: r.orderSame, resume: r.resumeSame })) }));
