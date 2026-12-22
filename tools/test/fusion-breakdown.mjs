// T-102 伤害来源拆分：双 Lv5 / 融合（空一格）/ 融合 + 补学一技 / 单系专精 + 另一技能 / 灼星参照，多场景、多种子、站定和移动。只报告，不改数值。
// 配方由 fb-*.mjs 设 PAIR 后引入。用法：node fb-<名>.mjs [url] [outDir] → breakdown-<配方>.json
//   分类（全部按实际扣血，溢出另记）：direct 直伤；hole 虚空球每跳里的百分比部分；collapse 坍缩整下；pct 融合附带的最大生命百分比；
//   dot:元素 持续伤害；build:元素 元素累积触发；react 反应连带。reactGain = 反应倍率让直伤多出来的部分（已含在 direct 里）
import fs from 'node:fs';
import { chromium } from 'playwright';
const PAIR = process.env.PAIR, url = process.argv[2] || 'http://127.0.0.1:8080/', out = process.argv[3] || '.';
const errs = [], browsers = [];
const open = async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  browsers.push(b);
  const page = await b.newPage({ viewport: { width: 405, height: 720 } });
  page.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 400)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 300)); });
  await page.goto(url);
  await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 40000, polling: 100 });
  await page.evaluate(async () => {
    const { LAB_SCENES } = await import('./src/config/lab.js');
    const slime = (hp) => () => [{ type: 'slime', x: 0, y: -250, hp }];
    Object.assign(LAB_SCENES, { hp2k: { name: 'x', stage: 1, wave: slime(2000) }, hp20k: { name: 'x', stage: 1, wave: slime(20000) }, hp100k: { name: 'x', stage: 1, wave: slime(100000) },
      boss: { name: 'x', stage: 1, wave: () => [] }, elites: { name: 'x', stage: 1, wave: () => [] } });
    window.__ES.scene.getScene('Menu').scene.start('Game', { trial: true, stage: 1, main: 'laser', seed: 9, lab: { v: 1, scene: 'single', seed: 9, main: 'laser', char: 'wanderer', load: null } });
  });
  await page.waitForFunction(() => window.__ES.scene.getScene('Game')?.lab, null, { timeout: 30000, polling: 50 });
  return page;
};
const sim = async (page, job) => {
  await page.evaluate(async (job) => {
    const { startLab } = await import('./src/systems/lab.js');
    const g = window.__ES, gs = g.scene.getScene('Game');
    window.__old = gs.lab; g.loop.wake();
    startLab(gs, { v: 1, scene: job.scene, seed: job.seed, main: 'laser', char: 'wanderer', terrain: false, load: { weapons: job.weapons, consumed: [], passives: [] } });
  }, job);
  await page.waitForFunction(() => { const s = window.__ES.scene.getScene('Game'); return s.sys.isActive() && s.lab && s.lab !== window.__old; }, null, { timeout: 30000, polling: 20 });
  return page.evaluate((job) => {
    const g = window.__ES, gs = g.scene.getScene('Game'), p = gs.player, C = gs.combat;
    g.loop.sleep();
    if (job.scene === 'boss') { gs.bosses.spawnBoss(); const b = gs.bosses.boss; b.x = p.x; b.y = p.y - 280; b.maxHp = b.hp = 40000; delete gs.bosses.update; gs.bosses.eliteFrom = Infinity; }
    if (job.scene === 'elites') for (let i = 0; i < 6; i++) { const n = gs.enemies.list.length; gs.bosses.spawnElite([]); const e = gs.enemies.list[n]; if (!e) continue; e.x = p.x + Math.cos(i * 1.047) * 320; e.y = p.y + Math.sin(i * 1.047) * 320; e.maxHp = e.hp = 4000; }
    if (job.move) gs.inputCtl.getDirection = () => (gs.run.time < 1 ? { x: 0, y: 0 } : { x: Math.cos(gs.run.time * 0.7), y: Math.sin(gs.run.time * 0.7) });
    const cat = {}, over = {}, rep = {}; let hole = null, col = false, depth = 0, maxDepth = 0, gain = 0, frame = 0, total = 0;
    const damage = C.damage.bind(C);
    for (const vo of gs.weapons.owned.values()) if (vo.tickDamage) {
      const td = vo.tickDamage.bind(vo), cl = vo.collapse && vo.collapse.bind(vo);
      vo.tickDamage = (b, e) => { const v = td(b, e); hole = { e, share: v > 0 ? 1 - b.dmg / v : 0 }; return v; };
      if (cl) vo.collapse = (b) => { col = true; cl(b); col = false; };
    }
    const rs = C.reactions.resolve.bind(C.reactions);
    C.reactions.resolve = (e, a, el, o) => { const r = rs(e, a, el, o); gain += r - a; return r; };
    C.damage = (e, a, o = {}) => {
      if (e.dead || a <= 0) return;
      const h0 = e.hp, s0 = C.ledger.src, el = o.element || o.fx; let k;
      const eff0 = [...s0.values()].reduce((q, x) => q + x.eff, 0);
      if (o.direct) k = col ? 'collapse' : 'direct';
      else if (o.weapon && el === 'void' && o.small) k = 'pct';
      else if (o.src) k = `dot:${el}`;
      else if (!o.small && (el === 'poison' || el === 'earth')) k = `build:${el}`;
      else k = 'react';
      if (o.direct && o.weapon) { const id = `${frame}|${e.serial}|${o.weapon.id}`; rep[id] = (rep[id] || 0) + 1; }
      const share = o.direct && !col && hole && hole.e === e ? hole.share : 0;
      let inner = 0; const before = total; depth++; maxDepth = Math.max(maxDepth, depth);
      const ov0 = [...s0.values()].reduce((q, x) => q + x.over, 0);
      damage(e, a, o);
      depth--;
      const eff = [...C.ledger.src.values()].reduce((q, x) => q + x.eff, 0) - eff0, ov = [...C.ledger.src.values()].reduce((q, x) => q + x.over, 0) - ov0;
      inner = total - before; // 嵌套触发的已经各自记过
      const mine = eff - inner; total += mine;
      if (share) { cat.hole = (cat.hole || 0) + mine * share; cat[k] = (cat[k] || 0) + mine * (1 - share); } else cat[k] = (cat[k] || 0) + mine;
      over[k] = (over[k] || 0) + ov; void h0;
    };
    let t = performance.now(), n = 0, alive = 0, held = 0, clear = null; const T = job.scene === 'hp100k' || job.scene === 'boss' ? 30 : 15, cum = []; let lastT = -1, still = 0, stopped = null;
    while (gs.run.time < T) {
      // 游戏时间停了（例如首领倒下进结算）就结束，并记下原因，不空转
      if (gs.run.time === lastT) { if (++still > 120) { const b = gs.bosses.boss; stopped = { at: +gs.run.time.toFixed(2), over: !!gs.over, hp: p.hp, boss: b ? { dead: b.dead, hp: Math.round(b.hp) } : null, scenes: g.scene.scenes.filter((x) => x.sys.settings.status > 1 && x.sys.settings.status < 8).map((x) => `${x.sys.settings.key}:${x.sys.settings.status}`) }; break; } } else { still = 0; lastT = gs.run.time; }
      frame++; hole = null; t += 1000 / 60; g.scene.update(t, 1000 / 60);
      if (++n % 60 === 0) cum.push(Math.round(total));
      let live = 0; for (const e of gs.enemies.list) if (!e.dead) { live++; if (n % 6 === 0) { alive++; if (e.frozen > 0 || e.stun > 0 || e.airborne > 0) held++; } }
      if (!live) { clear = +gs.run.time.toFixed(2); break; }
    }
    const sec = clear || gs.run.time, r = gs.lab.report();
    return { clear, stopped, dps: Math.round(total / sec), kills: r.kills, hurt: r.hurtSum, held: +(held / Math.max(1, alive)).toFixed(2), cat: Object.fromEntries(Object.entries(cat).map(([k, v]) => [k, Math.round(v / sec)])),
      over: Math.round(Object.values(over).reduce((a, b) => a + b, 0)), gain: Math.round(gain / sec), rep: Math.max(0, ...Object.values(rep)), depth: maxDepth, cum };
  }, job);
};
let report = {};
try {
  const pages = await Promise.all([0, 1, 2, 3].map(open));
  const m = await pages[0].evaluate(async (key) => {
    const { pairByKey } = await import('./src/config/fusions.js'); const { MAIN_WEAPONS } = await import('./src/config/mains.js');
    const p = pairByKey(key), id = Object.fromEntries(MAIN_WEAPONS.map((x) => [x.el, x.id]));
    return { name: p.name, ids: p.els.map((e) => id[e]), host: p.host, result: p.result || null, fused: p.els.find((e) => id[e] !== p.host) };
  }, PAIR);
  const w = (id, o = {}) => ({ id, level: 5, formVer: 2, ...o }), dual = m.ids.map((x) => w(x));
  const fused = m.result ? w(m.result, { pairKey: PAIR, result: true }) : w(m.host, { fused: m.fused, pairKey: PAIR });
  const extra = ['chain', 'orbit', 'guard'].find((x) => !m.ids.includes(x));
  const kinds = { dual, fused: [fused], [`fused+${extra}`]: [fused, w(extra)], [`spec:${m.ids[0]}`]: [w(m.ids[0], { spec: m.ids[0] }), w(m.ids[1])], [`spec:${m.ids[1]}`]: [w(m.ids[0]), w(m.ids[1], { spec: m.ids[1] })], star: [w('laser', { spec: 'laser' })] };
  const jobs = [];
  for (const [kind, weapons] of Object.entries(kinds)) for (const seed of [9, 21, 77]) {
    for (const scene of ['hp2k', 'hp20k', 'hp100k', 'boss', 'elites', 'clusters', 'charge']) jobs.push({ kind, scene, seed, weapons });
    for (const scene of ['elites', 'clusters', 'charge']) jobs.push({ kind, scene, seed, weapons, move: true });
  }
  // PART=第几份/共几份：按场景拆开并行跑（每份 = 部分场景 × 全部配装 × 全部种子）
  const [part, parts] = (process.env.PART || '0/1').split('/').map(Number), names = [...new Set(jobs.map((j) => j.scene + (j.move ? ':move' : '')))];
  const mine = process.env.SCENES ? process.env.SCENES.split(',') : names.filter((_, i) => i % parts === part);
  jobs.splice(0, jobs.length, ...jobs.filter((j) => mine.includes(j.scene + (j.move ? ':move' : ''))));
  const rows = []; let k = 0;
  await Promise.all(pages.map(async (page) => { while (k < jobs.length) { const j = jobs[k++]; rows.push({ kind: j.kind, scene: j.scene + (j.move ? ':move' : ''), seed: j.seed, ...(await sim(page, j)) }); } }));
  fs.writeFileSync(`${out}/breakdown-${PAIR}${process.env.SCENES ? `-${process.env.SCENES.replace(/\W/g, '_')}` : parts > 1 ? `-${part}` : ''}.json`, JSON.stringify({ pair: PAIR, name: m.name, rows }));
  report = { pair: PAIR, name: m.name, scenes: mine, jobs: rows.length };
} catch (e) { errs.push('EXCEPTION: ' + (e.stack || e)); }
await Promise.all(browsers.map((b) => b.close()));
console.log(JSON.stringify({ errors: [...new Set(errs)], report }));
