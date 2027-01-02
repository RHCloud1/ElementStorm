// 拿了加强会不会反而打得少：每个技能的满级、两条觉醒、每种融合，分别减冷却、加范围、加数量，和什么都不加比（手动跑，只量不判定，60 帧）
// 四份一起跑：measure-gain、-b、-c、-d。用法：gh workflow run check.yml --ref 分支 -f only="measure-gain"
/**
 * @module M03
 * @feature ES-BAL-17.g
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const SEEDS = globalThis.SEEDS || [1, 2], SEC = 20, errs = [], R = {}, part = globalThis.PART || 0;
const GAINS = globalThis.GAINS || [[null, 1], ['cooldownMul', 0.92], ['cooldownMul', 0.84], ['cooldownMul', 0.7], ['areaMul', 1.15], ['areaMul', 1.3], ['projectileBonus', 1], ['projectileBonus', 2]];
const ELS = ['fire', 'wind', 'light', 'thunder', 'ice', 'void', 'poison', 'water', 'earth'];
const MAIN = { fire: 'flame', wind: 'tornado', light: 'laser', thunder: 'chain', ice: 'orbit', void: 'voidorb', poison: 'trail', water: 'nova', earth: 'guard' };

// 页面里：做好这一样 → 布置怪 → 打 SEC 秒
const HP = globalThis.MOB_HP || 1500, SPINS = globalThis.SPINS; // SPINS：每种站位走圈的快慢换着来
const cell = async ([form, arena, gain, seed, sec, hp, spin]) => {
  const { T } = window, { g, p, w, u } = T, main = w.mainInst; T.enc && (T.enc.update = () => {}); g.xp.drop = () => {}; g.coins.drop = () => {}; g.onDiscover = () => {}; g.firstTips.enabled = false; g.combat.showNumber = () => {}; g.combat.showReaction = () => {};
  main.level = 5;
  if (form[0] === 'spec') { const list = u.candidates().filter((c) => c.kind === 'spec' && c.id === main.id); if (!list[form[2]]) return { skip: '没有这条觉醒' }; u.apply(list[form[2]]); }
  if (form[0] === 'fuse') { const [a, b] = form[1].split('+'); if (!T.learn(b) || !T.fuse(form[1])) return { skip: '融不出来' }; }
  p.stats.critChance = 0; g.combat.elementBias = null; T.Rng.seed(seed * 7919);
  // run：同 kill，主角走圈（毒要走着铺）。kill：怪会死（1500 血），死一只就从外圈补一只，30 秒内场上一直 30 只，比打死多少（数 ×1000）
  const die = arena === 'kill' || arena === 'run'; let kills = 0, born = 0;
  const add = () => { const a = born++ * 2.399 + seed * 0.71, d = 380 + ((born * 37) % 80), e = T.mob(Math.cos(a) * d, Math.sin(a) * d, { hp }); e.speed = e.def.speed; e.kbResist = 0; return e; };
  const mobs = []; if (die) for (let i = 0; i < 30; i++) mobs.push(add()); else for (let i = 0; i < (arena === 'still' ? 24 : 30); i++) { const a = i * 2.399 + seed * 0.71, d = ((seed * 17) % 50) + (arena === 'still' ? 80 + (i * 53) % 300 : 340 + (i * 37) % 160), e = T.mob(Math.cos(a) * d, Math.sin(a) * d, { hp: 3000 }); if (arena === 'crowd') { e.speed = e.def.speed; e.kbResist = 0; } mobs.push(e); }
  const base = { cooldownMul: p.stats.cooldownMul, areaMul: p.stats.areaMul, projectileBonus: p.stats.projectileBonus }, [what, v] = gain, fps = 60;
  const x0 = p.x, y0 = p.y, dt = 1000 / fps; let t = 0, far = 0, held = 0, n = 0; g.inputCtl.getDirection = () => (arena === 'still' || arena === 'run' ? { x: Math.cos(t * spin), y: Math.sin(t * spin) } : { x: 0, y: 0 });
  for (let i = 0; i < sec * fps; i++) { g.snapT = 1e9; if (what) p.stats[what] = what === 'projectileBonus' ? base[what] + v : base[what] * v; p.hp = p.stats.maxHp; if (!die) for (const e of mobs) if (!e.dead) e.hp = e.maxHp; g.step(0, dt); if (die) for (let k = 0; k < mobs.length; k++) if (mobs[k].dead) { kills++; mobs[k] = add(); } t += dt / 1000; if (i % (fps / 10) === 0) for (const e of mobs) if (!e.dead) { far += Math.hypot(e.x - p.x, e.y - p.y); n++; } }
  const s = g.combat.ledger.summary(); return { dmg: die ? kills * 1000 : s.total, far: far / n, left: mobs.filter((e) => !e.dead).length, hits: [...g.combat.ledger.src.values()].reduce((a, r) => a + r.hits, 0), moved: Math.round(Math.hypot(p.x - x0, p.y - y0)) };
};
const first = await sandbox(process.argv), pairs = await first.page.evaluate(async () => { const { PAIRS } = await import('./src/config/fusions.js'); return PAIRS.map((c) => c.key || c.els.slice().sort().join('+')).filter((k) => k.split('+').length === 2); });
const forms = globalThis.ONLY || [...ELS.flatMap((el) => [['lv5', el], ['spec', el, 0], ['spec', el, 1]]), ...pairs.map((k) => ['fuse', k])].filter((_, i) => globalThis.ONLY || i % 4 === part), jobs = [];
for (const form of forms) for (const arena of globalThis.ARENAS || ['still', 'crowd']) for (const seed of SEEDS) for (const gain of GAINS) jobs.push([form, arena, gain, seed]);
const work = async (S) => {
  while (jobs.length) {
    const [form, arena, gain, seed] = jobs.shift(), name = `${form.join(' ')} ${arena}`;
    try {
      await S.start([], { stage: 1, main: MAIN[form[1].split('+')[0]], seed });
      const r = await S.page.evaluate(cell, [form, arena, gain, seed, SEC, HP, SPINS ? SPINS[SEEDS.indexOf(seed) % SPINS.length] : 1.3]);
      if (r.skip) { errs.push(`ASSERT: ${name} ${r.skip}`); for (let i = jobs.length - 1; i >= 0; i--) if (jobs[i][0] === form) jobs.splice(i, 1); continue; }
      ((R[name] ||= {})[`${gain[0] || '不加'} ${gain[1]}`] ||= [])[SEEDS.indexOf(seed)] = r;
    } catch (e) { errs.push(`EXCEPTION: ${name} ${gain} ${String(e.message || e).slice(0, 200)}`); }
  }
  errs.push(...S.errs); await S.page.context().browser().close();
};
await Promise.all([first, ...await Promise.all([1, 2, 3].map(() => sandbox(process.argv)))].map(work));
const LAB = { cooldownMul: '冷却', areaMul: '范围', projectileBonus: '数量' }, avg = (L) => L.reduce((a, r) => a + r.dmg, 0) / L.length, table = {}, worse = [];
for (const [name, by] of Object.entries(R)) {
  const b = by['不加 1']; if (!b) continue; const d0 = avg(b), lo = []; if (!d0) { table[name] = '打不到'; continue; }
  const cells = GAINS.slice(1).filter(([w, v]) => by[`${w} ${v}`]).map(([w, v]) => { const k = Math.round((avg(by[`${w} ${v}`]) / d0) * 100); if (k < 93) lo.push(`${LAB[w]}${w === 'projectileBonus' ? '+' : '×'}${v} ${k}%`); const L = by[`${w} ${v}`], less = L.filter((r, i) => b[i] && r.dmg < b[i].dmg).length; return `${LAB[w]}${w === 'projectileBonus' ? '+' : '×'}${v} ${k}%（${less}/${L.length} 次变少）`; });
  if (globalThis.HITS) table[`${name} 命中`] = GAINS.filter(([w, v]) => by[`${w || '不加'} ${v}`]).map(([w, v]) => { const L = by[`${w || '不加'} ${v}`]; return `${v}：${Math.round(L.reduce((a, r) => a + r.hits, 0) / L.length)} 下，打死 ${(avg(L) / 1000).toFixed(1)}`; }).join('　');
  table[name] = `${cells.join('　')}　每秒 ${Math.round(d0 / SEC)}　换站位差 ${Math.round(((Math.max(...b.map((r) => r.dmg)) - Math.min(...b.map((r) => r.dmg))) / d0) * 100)}%`; if (lo.length) worse.push(`${name}：${lo.join('，')}`);
}
console.log(JSON.stringify({ errors: errs, report: { worse, table } }, null, 1));
