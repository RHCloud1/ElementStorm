// 火、光、火光、光暗换帧率差多少、从哪一秒开始差（手动跑，T-187）：同样的种子，30 / 60 / 120 帧各打 20 秒，按游戏时间逐秒记出手、命中、换目标、持续伤害、反应、击杀
//   single 一只钉死不动的怪；pinned 24 只钉死、不死的怪；crowd 30 只会走、会死的怪（300 血），thick 同样但 1500 血。死了的每半秒统一补一次（以前死了下一帧就补，补在光里又马上死，帧率越高补得越勤，光暗看着差两成其实是这么来的）。主角都站着。钉死的怪还差 = 计时有零头；只有 crowd 差 = 选怪和走位的先后变了
// 用法：gh workflow run check.yml --ref 分支 -f only="measure-fps-trace"
import { sandbox } from './lib/sandbox.js';
const FPS = [30, 60, 120], SEEDS = [1, 2, 3, 4, 5, 6, 7, 8], SEC = 20, errs = [], rows = {};
const FORMS = [['lv5', 'fire'], ['lv5', 'light'], ['lv5', 'void'], ['fuse', 'fire+light'], ['fuse', 'light+void']], MAIN = { fire: 'flame', light: 'laser', void: 'voidorb' };
const cell = ([form, arena, fps, seed, sec]) => {
  const { T } = window, { g, p, w } = T; if (T.enc) T.enc.update = () => {}; g.xp.drop = () => {}; g.coins.drop = () => {}; g.onDiscover = () => {}; g.firstTips.enabled = false; g.combat.showNumber = () => {}; g.combat.showReaction = () => {}; g.inputCtl.getDirection = () => ({ x: 0, y: 0 });
  w.mainInst.level = 5; if (form[0] === 'fuse') { const [a, b] = form[1].split('+'); if (!T.learn(a) || !T.learn(b) || !T.fuse(form[1])) return { skip: '融不出来' }; for (const i of w.owned.values()) if (!i.fusion) i.update = () => {}; if (w.kept) w.kept.update = () => {}; }
  p.stats.critChance = 0; g.combat.elementBias = null; T.Rng.seed(seed * 7919);
  const it = form[0] === 'fuse' ? [...w.owned.values()].find((i) => i.fusion) : w.mainInst, n = arena === 'single' ? 1 : arena === 'pinned' ? 24 : 30, mobs = [], walks = arena === 'crowd' || arena === 'thick'; let born = 0;
  const add = () => { const i = born++, a = i * 2.399 + seed * 0.37, d = arena === 'single' ? 150 : arena === 'pinned' ? 80 + (i * 53) % 220 : 340 + (i * 37) % 160, e = T.mob(Math.cos(a) * d, Math.sin(a) * d, { hp: arena === 'crowd' ? 300 : arena === 'thick' ? 1500 : 3000 }); if (walks) { e.speed = e.def.speed; e.kbResist = 0; } e.keep = [e.x, e.y]; return e; };
  for (let i = 0; i < n; i++) mobs.push(add());
  const S = Array.from({ length: sec }, () => ({ 出手: 0, 命中: 0, 直伤: 0, 连带: 0, 换目标: 0, 死: 0 })); let t = 0, last = null, now = S[0], deep = 0, inHit = false; const cb = g.combat, hit = it.hit, dmg = cb.damage; let stamp = -1;
  it.hit = function (e, ...a) { now.命中++; if (stamp !== t) { stamp = t; now.出手++; } inHit = true; try { return hit.call(it, e, ...a); } finally { inHit = false; } };
  cb.damage = function (e, x, o) { const h = e.hp; deep++; try { return dmg.call(cb, e, x, o); } finally { deep--; if (!deep) { const d = Math.max(0, h - Math.max(0, e.hp)); if (inHit && o && o.direct) now.直伤 += d; else now.连带 += d; } } };
  for (let i = 0; i < sec * fps; i++) { now = S[Math.min(sec - 1, Math.floor(i / fps))]; g.snapT = 1e9; p.hp = p.stats.maxHp; if (!walks) for (const e of mobs) { e.hp = e.maxHp; e.x = e.keep[0]; e.y = e.keep[1]; } g.step(0, 1000 / fps); t = (i + 1) / fps;
    const b = it.beams && it.beams[0], q = (b && (b.target || b.t)) || it.target || null, id = q && q.serial !== undefined ? q.serial : null; if (id !== last) { now.换目标++; last = id; }
    for (let k = 0; k < mobs.length; k++) { if (mobs[k] && mobs[k].dead) { now.死++; mobs[k] = null; } if (!mobs[k] && (i + 1) % (fps / 2) === 0) mobs[k] = add(); } }
  delete cb.damage; return { S: S.map((s) => Object.values(s).map((v) => Math.round(v))) };
};
const jobs = []; for (const form of FORMS) for (const arena of ['pinned', 'crowd', 'thick']) for (const seed of arena !== 'pinned' ? SEEDS : SEEDS.slice(0, 2)) for (const fps of FPS) jobs.push([form, arena, fps, seed]);
await Promise.all((await Promise.all([1, 2, 3, 4].map(() => sandbox(process.argv)))).map(async (S) => { while (jobs.length) { const [form, arena, fps, seed] = jobs.shift(); try { await S.start([], { stage: 1, main: MAIN[form[1].split('+')[0]], seed }); const r = await S.page.evaluate(cell, [form, arena, fps, seed, SEC]); if (r.skip) errs.push(`ASSERT: ${form} ${r.skip}`); else ((rows[`${form.join(' ')} ${arena}`] ||= {})[seed] ||= {})[fps] = r.S; } catch (e) { errs.push('EXCEPTION: ' + String(e.message || e).slice(0, 300)); } } errs.push(...S.errs); await S.page.context().browser().close(); }));
const K = ['出手', '命中', '直伤', '连带', '换目标', '死'], sumAll = (L) => K.map((_, k) => L.reduce((n, s) => n + s[k], 0)), table = {}, first = {}, trace = {};
for (const [name, by] of Object.entries(rows)) { const tot = {}; for (const f of FPS) tot[f] = K.map((_, k) => Object.values(by).reduce((n, q) => n + sumAll(q[f])[k], 0)); table[name] = K.map((k, i) => `${k} ${FPS.map((f) => tot[f][i]).join('/')}`).join('　');
  const all = Object.values(by).map((q) => { const d = (f) => { const s = sumAll(q[f]); return s[2] + s[3]; }; return [d(30) / d(60), d(120) / d(60)].map((x) => Math.round(x * 100)).join('/'); }); first[name] = { 每颗种子的伤害比60帧: all.join('　'), 第几秒起差: Object.values(by).map((q) => [30, 120].map((f) => { let a = 0, b = 0; for (let i = 0; i < SEC; i++) { a += q[f][i][1]; b += q[60][i][1]; if (Math.abs(a - b) > Math.max(2, b * 0.04)) return i + 1; } return '-'; }).join('/')).join('　') }; const q = Object.values(by)[0]; trace[name] = Object.fromEntries(FPS.map((f) => [f, q[f].map((s) => s.join(',')).join(' | ')])); }
console.log(JSON.stringify({ errors: errs, report: { 列: K.join(), table, first, trace } }, null, 1));
