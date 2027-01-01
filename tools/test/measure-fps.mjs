// 帧率会不会改变技能强弱：每个技能的满级、两种觉醒和 36 种双融合，在每秒 30 / 60 / 120 步下各打 20 秒，比打出的伤害和把怪挡在多远（大纲第 14 章「稳定 60 帧和低档 30 帧」）。
//   still 24 只不动的怪，主角绕小圈走；crowd 30 只会走过来的怪，主角站着不动。怪 3000 血，每步补满（第一版用 1 亿血：爆燃、毒爆按最大生命扣，把别的伤害全盖住，作废）。同样的种子，5 个种子取平均；分三份同时跑（measure-fps、-b、-c）。只量不断言，差得多的列在 odd 里
// 用法：gh workflow run check.yml --ref 分支 -f only="measure-fps" → measure-fps.json（不在常规测试里）
/**
 * @module M10
 * @feature ES-PERF-03.m
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码；步长固定，不看真实时间
 * @depends tools/test/lib/sandbox.js, config/fusions.js, config/specs.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const FPS = [30, 60, 120], SEEDS = [1, 2, 3, 4, 5], SEC = 20, PART = globalThis.PART || 0, errs = [], rows = {};
const ELS = ['fire', 'wind', 'light', 'thunder', 'ice', 'void', 'poison', 'water', 'earth'];
const MAIN = { fire: 'flame', wind: 'tornado', light: 'laser', thunder: 'chain', ice: 'orbit', void: 'voidorb', poison: 'trail', water: 'nova', earth: 'guard' };

// 页面里：做好这一样 → 布置怪 → 打 SEC 秒
const cell = async ([form, arena, fps, seed, sec]) => {
  const { T } = window, { g, p, w, u } = T, main = w.mainInst; T.enc && (T.enc.update = () => {}); g.xp.drop = () => {}; g.coins.drop = () => {}; g.onDiscover = () => {}; g.firstTips.enabled = false; g.combat.showNumber = () => {}; g.combat.showReaction = () => {};
  main.level = 5;
  if (form[0] === 'spec') { const list = u.candidates().filter((c) => c.kind === 'spec' && c.id === main.id); if (!list[form[2]]) return { skip: '没有这条觉醒' }; u.apply(list[form[2]]); }
  if (form[0] === 'fuse') { const [a, b] = form[1].split('+'); if (!T.learn(b) || !T.fuse(form[1])) return { skip: '融不出来' }; }
  p.stats.critChance = 0; g.combat.elementBias = null; T.Rng.seed(seed * 7919);
  const mobs = []; for (let i = 0; i < (arena === 'still' ? 24 : 30); i++) { const a = i * 2.399, d = arena === 'still' ? 80 + (i * 53) % 300 : 340 + (i * 37) % 160, e = T.mob(Math.cos(a) * d, Math.sin(a) * d, { hp: 3000 }); if (arena === 'crowd') { e.speed = e.def.speed; e.kbResist = 0; } mobs.push(e); }
  const x0 = p.x, y0 = p.y, dt = 1000 / fps; let t = 0, far = 0, held = 0, n = 0; g.inputCtl.getDirection = () => (arena === 'still' ? { x: Math.cos(t * 1.3), y: Math.sin(t * 1.3) } : { x: 0, y: 0 });
  for (let i = 0; i < sec * fps; i++) { g.snapT = 1e9; p.hp = p.stats.maxHp; for (const e of mobs) if (!e.dead) e.hp = e.maxHp; g.step(0, dt); t += dt / 1000; if (i % (fps / 10) === 0) for (const e of mobs) if (!e.dead) { far += Math.hypot(e.x - p.x, e.y - p.y); n++; } }
  const s = g.combat.ledger.summary(); return { dmg: s.total, far: far / n, left: mobs.filter((e) => !e.dead).length, hits: [...g.combat.ledger.src.values()].reduce((a, r) => a + r.hits, 0), moved: Math.round(Math.hypot(p.x - x0, p.y - y0)) };
};
const first = await sandbox(process.argv), pairs = await first.page.evaluate(async () => { const { PAIRS } = await import('./src/config/fusions.js'); return PAIRS.map((c) => c.key || c.els.slice().sort().join('+')).filter((k) => k.split('+').length === 2); });
const forms = [...ELS.flatMap((el) => [['lv5', el], ['spec', el, 0], ['spec', el, 1]]), ...pairs.map((k) => ['fuse', k])].filter((_, i) => i % 3 === PART), jobs = [];
for (const form of forms) for (const arena of ['still', 'crowd']) for (const seed of SEEDS) for (const fps of FPS) jobs.push([form, arena, fps, seed]);
const work = async (S) => {
  while (jobs.length) {
    const [form, arena, fps, seed] = jobs.shift(), name = `${form.join(' ')} ${arena}`;
    try {
      await S.start([], { stage: 1, main: MAIN[form[1].split('+')[0]], seed });
      const r = await S.page.evaluate(cell, [form, arena, fps, seed, SEC]);
      if (r.skip) { errs.push(`ASSERT: ${name} ${r.skip}`); for (let i = jobs.length - 1; i >= 0; i--) if (jobs[i][0] === form) jobs.splice(i, 1); continue; }
      ((rows[name] ||= {})[fps] ||= []).push(r);
    } catch (e) { errs.push(`EXCEPTION: ${name} ${fps} ${String(e.message || e).slice(0, 200)}`); }
  }
  errs.push(...S.errs); await S.page.context().browser().close();
};
await Promise.all([first, ...await Promise.all([1, 2, 3].map(() => sandbox(process.argv)))].map(work));
const avg = (L, k) => L.reduce((a, r) => a + r[k], 0) / L.length, table = {}, odd = [];
for (const [name, by] of Object.entries(rows)) {
  if (!FPS.every((f) => by[f] && by[f].length)) continue;
  const d = FPS.map((f) => avg(by[f], 'dmg')), far = FPS.map((f) => Math.round(avg(by[f], 'far'))), lo = d[0] / d[1], hi = d[2] / d[1], one = by[60].map((r) => r.dmg), noise = (Math.max(...one) - Math.min(...one)) / d[1];
  table[name] = `30 帧 ${Math.round(lo * 100)}%　120 帧 ${Math.round(hi * 100)}%　换种子差 ${Math.round(noise * 100)}%　每秒 ${Math.round(d[1] / SEC)}　距离 ${far.join(' / ')}`;
  if (Math.abs(lo - 1) > 0.08 || Math.abs(hi - 1) > 0.08 || Math.max(...far) - Math.min(...far) > 30) odd.push(`${name}：${table[name]}`);
}
console.log(JSON.stringify({ errors: errs, report: { odd, table } }, null, 1));
