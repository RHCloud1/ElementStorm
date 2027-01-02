// 毒和火在三种打法里比（T-189，手动跑，只量不判定）：满级毒、毒的两条觉醒、毒暗，对满级火和火的两条觉醒；冷却不减 / 0.84 / 0.6
//   追逐：绕圈跑，30 只 300 血的怪追着，死一只补一只；小圈：原地转很小的圈，同样的怪围上来（站着不动毒不会铺，量出来是 0，不比）；精英：绕圈跑，场上一直 3 只 6000 血的精英，量每秒掉多少血、合打死一只要多久
//   覆盖 = 怪活着的时间里有几成正中着毒或烧着；白打 = 打死以后多出来的伤害占几成
// 用法：gh workflow run check.yml --ref 分支 -f only="measure-poison-fire"；PRE=1 的那份（-pre）把毒的减半关掉，和减半以前比
import { sandbox } from './lib/sandbox.js';
const PRE = !!globalThis.PRE, SEEDS = globalThis.SEEDS || [1, 2, 3, 4, 5, 6, 7, 8], SEC = 24, errs = [], rows = {};
const FORMS = globalThis.FORMS || (PRE ? [['lv5', 'poison'], ['spec', 'poison', 0], ['spec', 'poison', 1], ['fuse', 'poison+void']] : [['lv5', 'poison'], ['spec', 'poison', 0], ['spec', 'poison', 1], ['fuse', 'poison+void'], ['lv5', 'fire'], ['spec', 'fire', 0], ['spec', 'fire', 1]]), MAIN = { fire: 'flame', wind: 'tornado', light: 'laser', thunder: 'chain', ice: 'orbit', void: 'voidorb', poison: 'trail', water: 'nova', earth: 'guard' };
const cell = async ([form, arena, cd, seed, sec, pre]) => {
  const { WEAPONS } = await import('./src/config/weapons.js'); WEAPONS.trail.pure.hasteGain = pre ? 1 : 0.5;
  const { T } = window, { g, p, w, u } = T; if (T.enc) T.enc.update = () => {}; g.xp.drop = () => {}; g.coins.drop = () => {}; g.onDiscover = () => {}; g.firstTips.enabled = false; g.combat.showNumber = () => {}; g.combat.showReaction = () => {};
  const el = form[1].split('+')[0], id = T.ids[el]; w.mainInst.level = 5; if (form[0] === 'spec') { const L = u.candidates().filter((c) => c.kind === 'spec' && c.id === id); if (!L[form[2]]) return { skip: '没有这条觉醒' }; u.apply(L[form[2]]); } if (form[0] === 'fuse' && (!T.learn(form[1].split('+')[1]) || !T.fuse(form[1]))) return { skip: '融不出来' };
  const keep = form[0] === 'fuse' ? [...w.owned.values()].find((i) => i.fusion) : null; if (keep) { for (const i of w.owned.values()) if (i !== keep) i.update = () => {}; if (w.kept) w.kept.update = () => {}; }
  p.stats.critChance = 0; g.combat.elementBias = null; T.Rng.seed(seed * 7919); const base = p.stats.cooldownMul, spin = [0.8, 1, 1.15, 1.3, 1.5, 1.7, 2, 2.4][seed - 1] * (arena === '小圈' ? 3.5 : 1), elite = arena === '精英'; let t = 0, born = 0, kills = 0, alive = 0, on = 0; const took = [], mobs = [];
  g.inputCtl.getDirection = () => ({ x: Math.cos(t * spin), y: Math.sin(t * spin) });
  const add = () => { const i = born++, a = i * 2.399 + seed * 0.71, d = born <= 30 && !elite ? 220 + i * 12 : 380 + ((i * 37) % 80), e = T.mob(Math.cos(a) * d, Math.sin(a) * d, { hp: elite ? 6000 : 300, elite }); e.speed = e.def.speed; e.kbResist = 0; e.t0 = t; return e; };
  for (let i = 0; i < (elite ? 3 : 30); i++) mobs.push(add());
  for (let i = 0; i < sec * 60; i++) { g.snapT = 1e9; p.stats.cooldownMul = base * cd; p.hp = p.stats.maxHp; g.step(0, 1000 / 60); t += 1 / 60; for (let k = 0; k < mobs.length; k++) { const e = mobs[k]; if (e.dead) { kills++; took.push(t - e.t0); mobs[k] = add(); } else { alive++; if (e.poison > 0 || e.burnTime > 0) on++; } } }
  const s = g.combat.ledger.summary(); WEAPONS.trail.pure.hasteGain = 0.5; return { kills, over: s.overkill, eff: s.total, on: on / alive, took: took.length ? took.reduce((a, b) => a + b, 0) / took.length : null };
};
const jobs = []; for (const form of FORMS) for (const arena of globalThis.WHERE || ['追逐', '小圈', '精英']) for (const cd of globalThis.CDS || [1, 0.84, 0.6]) for (const seed of SEEDS) jobs.push([form, arena, cd, seed]);
await Promise.all((await Promise.all([1, 2, 3, 4].map(() => sandbox(process.argv)))).map(async (S) => { while (jobs.length) { const [form, arena, cd, seed] = jobs.shift(); try { await S.start([], { stage: 1, main: MAIN[form[1].split('+')[0]], seed }); const r = await S.page.evaluate(cell, [form, arena, cd, seed, SEC, PRE]); if (r.skip) errs.push(`ASSERT: ${form} ${r.skip}`); else (((rows[arena] ||= {})[form.join(' ')] ||= {})[cd] ||= []).push(r); } catch (e) { errs.push('EXCEPTION: ' + String(e.message || e).slice(0, 300)); } } errs.push(...S.errs); await S.page.context().browser().close(); }));
const avg = (L, f) => L.reduce((a, r) => a + f(r), 0) / L.length, table = {};
for (const [arena, by] of Object.entries(rows)) for (const [form, cds] of Object.entries(by)) table[`${arena} ${form}`] = Object.entries(cds).sort((a, b) => b[0] - a[0]).map(([cd, L]) => { return `×${cd} 每秒 ${(avg(L, (r) => r.kills) / SEC).toFixed(2)}${arena === '精英' ? ` 每秒掉血 ${Math.round(avg(L, (r) => r.eff) / SEC)}（一只约 ${Math.round(6000 / (avg(L, (r) => r.eff) / SEC))} 秒）` : ''} 覆盖 ${Math.round(avg(L, (r) => r.on) * 100)}% 白打 ${Math.round((avg(L, (r) => r.over) / (avg(L, (r) => r.eff) + avg(L, (r) => r.over))) * 100)}%`; }).join('　');
console.log(JSON.stringify({ errors: errs, report: { 减半: !PRE, table } }, null, 1));
