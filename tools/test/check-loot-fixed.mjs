// 主线掉的核心开局就定死（T-177 / T-178，ES-FARM-01.t2）：首通、当日免费、定向刷三种来源，打的过程、随机用了多少次、退出续局都改不了；三种互不影响；再加领奖的边界
// 用法（CI：tools/test/ci.sh）：node check-loot-fixed.mjs [url] [outDir] → 打印 JSON（errors 为空即通过）
/**
 * @module M08
 * @feature ES-FARM-01.t2
 * @owner Claude
 * @status REVIEW
 * @contract 只读游戏，不改代码
 * @depends systems/farm.js, systems/hunt.js, systems/runes.js, systems/energy.js, tools/test/lib/sandbox.js
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), { page, A } = S, R = {};
// 开局前的存档。kind：first 没通过这一关 / free 通过了、今天还免费 / paid 今天免费的用掉了；wins 定向已经赢了几次
const prep = (o) => page.evaluate(async ({ stage, kind, wins = 0, runes, day = 0 }) => {
  const { Save } = await import('./src/systems/save.js'), { Energy } = await import('./src/systems/energy.js'), d = Save.data;
  window.__now = new Date(2026, 11, 24 + day, 12).getTime(); Energy.clock = () => window.__now; d.energy = null; d.unlocked = 14; d.best = {};
  for (let n = 1; n <= 14; n++) if (kind !== 'first' || n !== stage) d.best[n] = { cleared: true, time: 400, kills: 1, stars: 3 };
  if (kind !== 'free') Energy.useFree(stage); // 免费的排在首通前面：今天的用掉了才是单独的首通
  d.runes = runes || { list: [], on: [], next: 1, seen: 0 }; d.hunt = { el: 'thunder', wins: { thunder: wins, 'thunder+': wins }, got: {} }; d.shards = {};
}, o);
// 打一局再结算。mess：中间乱来多少（推进几秒、打死几只、多抽几次战斗随机）；back：退出续局几次；u：定向的运气
const play = async ({ mess = 0, back = 0, u, trials = ['hunt'], seed = 77, lose = false, mid, ...o }) => {
  await prep(o); await S.start(trials, { stage: o.stage, main: 'flame', seed });
  const act = (n) => page.evaluate(async ([n, u]) => {
    const { rand } = await import('./src/core/rng.js'), { T } = window, { g } = T; if (!g.run.energyDone) T.go(1 / 60);
    if (u !== undefined && g.run.loot.hunt) g.run.loot.hunt.u = u;
    for (let i = 0; i < n; i++) { const e = T.mob(60, 0, { hp: 5 }); g.combat.kill(e); } for (let i = 0; i < n * 7; i++) rand(); if (n) T.go(n * 0.3); return JSON.parse(JSON.stringify(g.run.loot));
  }, [n, u]);
  const loot = await act(mess);
  for (let i = 0; i < back; i++) { const snap = await page.evaluate(() => window.T.snap()); await S.start(trials, { resume: snap }); await act(mess + i); }
  if (mid) await page.evaluate(mid);
  return { loot, ...await page.evaluate(async (lose) => {
    const { Farm } = await import('./src/systems/farm.js'), { Save } = await import('./src/systems/save.js'), { Rng } = await import('./src/core/rng.js'), { Energy } = await import('./src/systems/energy.js'), { g } = window.T;
    const bare = (r) => { if (!r) return null; const { id, ...x } = r; return JSON.stringify(x); }, count = () => Save.data.runes.list.length + (Save.data.runes.wait || []).length; g.run.victory = !lose; const c = Rng.calls, n0 = count(), got = Farm.settle(g), used = Rng.calls - c, n1 = count(), again = Farm.settle(g);
    return { won: got.won, core: bare(got.rune), hunt: got.hunt ? bare(got.hunt.rune) : undefined, left: got.hunt ? got.hunt.left : undefined, q: got.hunt && got.hunt.rune ? got.hunt.rune.q : 0, wait: !!got.wait, scrap: got.scrap ? got.scrap.n : 0, used, add: n1 - n0, again, same: count() === n1, wins: JSON.stringify(Save.data.hunt.wins), free: Energy.freeToday(g.stageN) };
  }, lose) };
};
try {
  // ---- T-177 定向：碰运气拿到 / 必得 / 没拿到，普通和噩梦；乱打、续局都一样 ----
  for (const [name, o] of Object.entries({ luck: { u: 0.1 }, sure: { u: 0.93, wins: 2 }, miss: { u: 0.93 } })) for (const stage of [2, 9]) {
    const L = []; for (const way of [{}, { mess: 5 }, { mess: 2, back: 1 }, { mess: 3, back: 2 }]) L.push(await play({ stage, kind: 'paid', ...o, ...way }));
    const a = L[0], key = `${name}${stage}`; R[key] = [a.hunt, a.left, a.q];
    A(L.every((x) => x.hunt === a.hunt && x.left === a.left && x.wins === a.wins), `定向 ${key} 怎么打都一样 ${JSON.stringify(L.map((x) => x.hunt))}`);
    A(L.every((x) => x.used === 0 && x.core === null), `定向 ${key} 结算不用战斗随机 ${L.map((x) => x.used)}`);
    A(name === 'miss' ? a.hunt === null && a.left === 2 : a.hunt && a.left === 3 && a.q >= (name === 'sure' ? (stage > 7 ? 3 : 2) : 1), `定向 ${key} 该不该掉、保底 ${JSON.stringify(a)}`);
  }
  // ---- T-178 首通、当日免费 ----
  for (const kind of ['first', 'free']) {
    const L = []; for (const way of [{}, { mess: 5 }, { mess: 2, back: 1 }, { mess: 3, back: 2 }]) L.push(await play({ stage: 2, kind, trials: [], ...way }));
    R[kind] = L[0].core; A(L[0].loot.why === kind && !L[0].loot.hunt && L.every((x) => x.core && x.core === L[0].core && x.used === 0 && x.add === 1), `${kind} 怎么打都一样 ${JSON.stringify(L.map((x) => [x.core, x.used]))}`);
    // 和定向一起出：两枚都不变
    const solo = await play({ stage: 2, kind: 'paid', u: 0.1 }), both = await play({ stage: 2, kind, u: 0.1, mess: 4, back: 1 }), off = await play({ stage: 2, kind, u: 0.93, mess: 1 });
    A(both.core === L[0].core && both.hunt === solo.hunt && off.core === L[0].core && off.hunt === null && both.add === 2, `${kind} 和定向互不影响 ${JSON.stringify([both, solo.hunt, L[0].core])}`);
  }
  // 换一局就换一枚；大量抽的时候分布照原来的表
  R.seeds = []; for (const seed of [78, 79, 80, 81]) R.seeds.push((await play({ stage: 2, kind: 'first', trials: [], seed })).core); A(new Set([R.first, ...R.seeds]).size >= 4, `换一局就换 ${R.seeds}`);
  R.spread = await page.evaluate(async () => {
    const { Farm } = await import('./src/systems/farm.js'), { Save } = await import('./src/systems/save.js'), { Hunt } = await import('./src/systems/hunt.js'), { oddsAt } = await import('./src/config/runes.js'), N = 6000, t = [0, 0, 0, 0, 0], h = [0, 0, 0, 0, 0], els = {}; let same = 0;
    for (let i = 0; i < N; i++) {
      Save.data.runes = { list: [], on: [], next: 1, seen: 0 }; Save.data.hunt = { el: 'thunder', wins: {}, got: {} }; const seed = (i * 2654435761) >>> 0, u = (((i * 40503) % 65536) / 65536) * 0.25;
      const r = Farm.settle({ stageN: 2, calamity: { goldMul: 1 }, run: { seed, victory: true, loot: { why: 'first', mul: 1, els: ['thunder', 'water'], got: {}, turn: 0, hunt: { el: 'thunder', u } } } });
      t[r.rune.q - 1]++; h[r.hunt.rune.q - 1]++; els[r.rune.el] = (els[r.rune.el] || 0) + 1; if (r.rune.q === r.hunt.rune.q) same++;
    }
    const odds = oddsAt(2), all = odds.reduce((a, b) => a + b, 0), want = odds.map((x) => x / all); return { t: t.map((x) => +(x / N).toFixed(3)), h: h.map((x) => +(x / N).toFixed(3)), want: want.map((x) => +x.toFixed(3)), els, same: +(same / N).toFixed(3), sameWant: +want.reduce((a, x) => a + x * x, 0).toFixed(3) };
  });
  { const o = R.spread, ok = (a) => a.every((x, i) => Math.abs(x - o.want[i]) < 0.03); A(ok(o.t) && ok(o.h) && Math.abs(o.els.thunder / 6000 - 0.5) < 0.03 && Math.abs(o.same - o.sameWant) < 0.03, `分布不变、两种来源没有关联 ${JSON.stringify(o)}`); }
  // ---- 边界 ----
  // 打到一半在外面把今天的直接领了，再回来打赢：这一局不再给核心，碎片按一倍
  const claimed = await play({ stage: 2, kind: 'free', trials: [], mess: 1, mid: async () => { const { Farm } = await import('./src/systems/farm.js'); window.__claim = !!Farm.claim(1).rune; } });
  A(claimed.core === null && claimed.add === 0 && await page.evaluate(() => window.__claim), `直接领过就不再给 ${JSON.stringify(claimed)}`);
  // 跨日：昨天开的局今天打赢，掉的还是那一枚，今天的免费还在
  const night = await play({ stage: 2, kind: 'free', trials: [], mid: () => { window.__now += 864e5; } }); A(night.core === R.free && night.free, `跨日 ${JSON.stringify(night)}`);
  // 背包满：同一枚，放待领取；自动分解：同一枚，换成碎片
  const many = (n, auto) => ({ list: Array.from({ length: n }, (_, i) => ({ id: i + 1, el: 'fire', q: 2, l: [['hp', 1]] })), on: [], wait: [], next: n + 1, seen: n, auto });
  const full = await play({ stage: 2, kind: 'first', trials: [], runes: many(60, 0) }), auto = await play({ stage: 2, kind: 'first', trials: [], runes: many(3, 5) });
  A(full.core === R.first && full.wait && full.add === 1, `背包满 ${JSON.stringify(full)}`); A(auto.core === R.first && (auto.scrap > 0 ? auto.add === 0 : auto.add === 1), `自动分解 ${JSON.stringify(auto)}`);
  // 重复结算；输了什么都不给、不花免费、不动次数；再开一局照常
  const lost = await play({ stage: 2, kind: 'free', wins: 1, u: 0.1, lose: true }); A(!lost.won && lost.add === 0 && lost.free && JSON.parse(lost.wins).thunder === 1, `输了 ${JSON.stringify(lost)}`);
  for (const x of [full, auto, lost, night, claimed]) A(x.again === null && x.same, `重复结算 ${JSON.stringify(x)}`);
  // 旧版本存下的局：没有定向那一项，别的一样
  await prep({ stage: 2, kind: 'first' }); await S.start([], { stage: 2, main: 'flame', seed: 77 }); const old = await page.evaluate(() => { window.T.go(0.1); const s = window.T.snap(); for (const k of Object.keys(s.run.loot)) if (!['why', 'mul', 'day', 'els', 'got', 'turn'].includes(k)) delete s.run.loot[k]; return s; });
  await S.start([], { resume: old }); R.old = await page.evaluate(async () => { const { Farm } = await import('./src/systems/farm.js'), { g } = window.T; g.run.victory = true; const { id, ...r } = Farm.settle(g).rune; return JSON.stringify(r); }); A(R.old === R.first, `旧快照 ${R.old} ${R.first}`);
  // 开关关着不多用随机；开着只在开局用一次
  const calls = async (trials) => { await prep({ stage: 2, kind: 'free' }); await S.start(trials, { stage: 2, main: 'flame', seed: 77 }); return page.evaluate(async () => { const { Rng } = await import('./src/core/rng.js'), { Energy } = await import('./src/systems/energy.js'), { g } = window.T; g.run.energyDone = false; const c = Rng.calls; Energy.charge(g); return Rng.calls - c; }); };
  R.calls = [await calls([]), await calls(['hunt'])]; A(R.calls.join() === '0,1', `开局用几次随机 ${R.calls}`);
} catch (e) { S.errs.push('EXCEPTION: ' + (e.stack || e)); }
await S.finish(R);
