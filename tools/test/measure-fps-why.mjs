// 帧率差得多的那几种，按来源拆开看：每种来源打了几下、打了多少（手动跑，配合 measure-fps）。用法：gh workflow run check.yml --ref 分支 -f only="measure-fps-why"
import { sandbox } from './lib/sandbox.js';
const FPS = [30, 60, 120], SEEDS = [1, 2, 3, 4, 5], SEC = 20, errs = [], rows = {};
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
  const s = g.combat.ledger.summary(); return { rows: s.rows.map((r) => [r.name, r.hits, r.eff, r.direct]), react: s.reactions, gust: w.mainInst?.gustTime, dmg: s.total, far: far / n, left: mobs.filter((e) => !e.dead).length, hits: [...g.combat.ledger.src.values()].reduce((a, r) => a + r.hits, 0), moved: Math.round(Math.hypot(p.x - x0, p.y - y0)) };
};
const jobs = [], forms = ['lv5 poison', 'spec poison 0', 'spec poison 1', 'fuse poison+void', 'fuse fire+poison', 'fuse ice+poison', 'fuse poison+water'].map((x) => x.split(' ').map((y) => (/^\d$/.test(y) ? +y : y)));
for (const form of forms) for (const arena of ['still', 'crowd']) for (const fps of FPS) jobs.push([form, arena, fps]);
const out = {}; await Promise.all([0, 1, 2, 3].map(async () => { const S = await sandbox(process.argv);
  while (jobs.length) { const [form, arena, fps] = jobs.shift(); try { const sum = {}; let gust = 0; const re = {};
    for (const seed of SEEDS) { await S.start([], { stage: 1, main: MAIN[form[1].split('+')[0]], seed }); const r = await S.page.evaluate(cell, [form, arena, fps, seed, SEC]); gust += r.gust || 0; for (const [n, h, e] of r.rows || []) { const q = (sum[n] ||= [0, 0]); q[0] += h / SEEDS.length; q[1] += e / SEEDS.length; } for (const [k, v] of Object.entries(r.react || {})) re[k] = (re[k] || 0) + v / SEEDS.length; }
    ((out[`${form.join(' ')} ${arena}`] ||= {})[fps]) = [Object.entries(sum).map(([n, [h, e]]) => `${n} ${Math.round(h)} 下 ${Math.round(e)}`).join('；'), JSON.stringify(re), gust ? +(gust / SEEDS.length).toFixed(1) : ''].join(' | ');
  } catch (e) { errs.push('EXCEPTION: ' + String(e.message || e).slice(0, 300)); } }
  errs.push(...S.errs); await S.page.context().browser().close(); }));
console.log(JSON.stringify({ errors: errs, report: out }, null, 1));
