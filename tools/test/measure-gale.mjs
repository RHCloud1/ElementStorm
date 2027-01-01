// 旋风 60 秒放出几个、打多少：满了就丢（旧）和满了就等（新）× 冷却 × 帧率（手动跑，只量不判定）。用法：gh workflow run check.yml --ref 分支 -f only="measure-gale"
import { sandbox } from './lib/sandbox.js';
const errs = [], R = {}, jobs = [], SEEDS = [1, 2, 3];
const cell = async ([form, wait, cd, fps, seed]) => {
  const { T } = window, { g, p, w, u } = T, m = w.mainInst; if (T.enc) T.enc.update = () => {}; g.xp.drop = () => {}; g.coins.drop = () => {}; g.onDiscover = () => {}; g.firstTips.enabled = false; g.combat.showNumber = () => {};
  m.level = form[0] === 'lv' ? form[1] : 5;
  if (form[0] === 'spec') u.apply(u.candidates().filter((c) => c.kind === 'spec' && c.id === m.id)[form[1]]);
  if (form[0] === 'fuse' && (!T.learn(form[1].split('+').find((x) => x !== 'wind')) || !T.fuse(form[1]))) return null;
  p.stats.critChance = 0; p.stats.cooldownMul = cd; g.combat.elementBias = null; T.Rng.seed(seed * 7919); p.invuln = 1e9;
  const all = [...new Set([m, m.gale, ...(w.active || []), ...(w.list || [])])].filter((x) => x && x.pool && x.def && x.def.maxAlive && x.spawn); let n = 0;
  for (const x of all) { x.def = { ...x.def, wait }; const f = x.spawn.bind(x); x.spawn = (...a) => { n++; return f(...a); }; }
  const mobs = []; for (let i = 0; i < 24; i++) { const a = i * 2.399, d = 80 + (i * 53) % 300; mobs.push(T.mob(Math.cos(a) * d, Math.sin(a) * d, { hp: 3000 })); }
  let t = 0; g.inputCtl.getDirection = () => ({ x: Math.cos(t * 1.3), y: Math.sin(t * 1.3) });
  for (let i = 0; i < 60 * fps; i++) { g.snapT = 1e9; p.hp = p.stats.maxHp; for (const e of mobs) if (!e.dead) e.hp = e.maxHp; g.step(0, 1000 / fps); t += 1 / fps; }
  return [n, g.combat.ledger.summary().total / 60, all.length];
};
for (const form of [['lv', 3], ['lv', 5], ['spec', 0], ['spec', 1], ['fuse', 'thunder+wind'], ['fuse', 'fire+wind'], ['fuse', 'ice+wind'], ['fuse', 'poison+wind'], ['fuse', 'void+wind'], ['fuse', 'water+wind']]) for (const cd of [1, 0.84, 0.7, 0.6]) for (const fps of cd === 1 ? [30, 60] : [60]) for (const wait of [false, true]) jobs.push([form, wait, cd, fps]);
await Promise.all([0, 1, 2, 3].map(async () => { const S = await sandbox(process.argv);
  while (jobs.length) { const [form, wait, cd, fps] = jobs.shift(); try { let n = 0, dmg = 0, k = 0;
    for (const seed of SEEDS) { await S.start([], { stage: 1, main: 'tornado', seed }); const r = await S.page.evaluate(cell, [form, wait, cd, fps, seed]); if (!r) { errs.push('ASSERT: 做不出来 ' + form); break; } n += r[0] / SEEDS.length; dmg += r[1] / SEEDS.length; k = r[2]; }
    (R[`${form.join(' ')} 冷却×${cd} ${fps}帧`] ||= {})[wait ? '等' : '丢'] = `${n.toFixed(1)} 个，每秒 ${Math.round(dmg)}（${k} 份）`;
  } catch (e) { errs.push('EXCEPTION: ' + String(e.message || e).slice(0, 300)); } }
  errs.push(...S.errs); await S.page.context().browser().close(); }));
console.log(JSON.stringify({ errors: errs, report: R }, null, 1));
