// 三套账（大纲第 12 章「验收经济的办法」）：每天玩 15 / 30 / 60 分钟 × 只练一系 / 三系轮换 / 追七图每日，60 天里什么时候拿到什么、先缺什么、多出来什么
// 价格、奖励、掉率全部读正式配置，不改数值；玩家怎么打是假设（ASSUME），结果是推算，不是玩家数据。
// 用法：gh workflow run check.yml --ref 分支 -f only="growth-ledger"；改 ASSUME 重跑。核心掉哪种、哪一档是随机的，每格算 RUNS 遍取中间那个
/**
 * @module M08
 * @feature ES-ECON-04.t
 * @owner Claude
 * @status REVIEW
 * @contract 只读配置，不写存档、不改数值
 * @depends config/economy, config/farm, config/study, config/endless, config/energy, config/stages, config/runes, config/quests
 * @verify 本文件
 * @evidence pending
 * @completed pending
 */
import { sandbox } from './lib/sandbox.js';
const S = await sandbox(process.argv), RUNS = 200, DAYS = 60;
const ASSUME = {
  gap: 1,        // 两局之间选关、结算、整理多少分钟
  kills: 13,     // 每秒打死几只（机器人整局：6 分半左右 4800～5500 只）
  failShare: 0.6, // 输的那局打到目标时长的几成
  three: true,   // 首通就是三星（没复活、没清场），第二天起能直接领
};
const C = await S.page.evaluate(async () => {
  const [eco, st, en, el, sd, bo, fm, rn, q] = await Promise.all(['economy', 'stages', 'energy', 'endless', 'study', 'bosses', 'farm', 'runes', 'quests'].map((k) => import(`./src/config/${k}.js`)));
  return {
    G: eco.GOLD, CORES: eco.CORES, MAT: eco.MAT_PRICE, EN: en.ENERGY, EL: el.ENDLESS, FIRST: Object.fromEntries(Object.entries(el.FIRSTS).map(([k, v]) => [k, v.cores || 0])), tiers: Array.from({ length: 12 }, (_, i) => el.tierReward(i + 1)), every: el.TIER_EVERY,
    ELITE: bo.ELITE, F: fm.FARM, ST: sd.STUDY, T2: sd.TIER2, T3: sd.TIER3, BR: sd.BREAKS.map((b) => b.cost), RT: rn.TIERS.map((t) => ({ scrap: t.scrap, reroll: t.reroll, name: t.name })), Q: { gold: q.DAILY_QUEST.gold, cores: q.DAILY_QUEST.cores },
    els: sd.STUDY_ELEMENTS, stages: Array.from({ length: 7 }, (_, i) => { const s = st.stageAt(i + 1); return { n: i + 1, title: s.title, sec: s.bosses.at(-1).at, bosses: s.bosses.length, reward: s.reward, first: s.firstClearMul, els: fm.dropsOf(s), mul: fm.lootMul(i + 1), odds: rn.oddsAt(i + 1) }; }),
  };
});
const sum = (L) => L.reduce((a, b) => a + b, 0), elites = (sec) => (sec < C.ELITE.firstAt ? 0 : 1 + Math.floor((sec - C.ELITE.firstAt) / ((C.ELITE.interval[0] + C.ELITE.interval[1]) / 2)));
const goldRun = (s, win, first, kills = ASSUME.kills) => { const sec = s.sec * (win ? 1 : ASSUME.failShare); return sec * kills * C.G.dropChance + elites(sec) * C.G.eliteCoins * C.G.eliteValue + (win ? s.bosses : s.bosses - 1) * C.G.bossCoins * C.G.bossValue + Math.floor(sec / 60) * C.G.perMinute + (win ? s.reward * (first ? s.first : 1) : 0); };
const shardRun = (s, mul) => (C.F.clear + (elites(s.sec) / 2) * C.F.elite + (s.bosses - 1) * C.F.boss) * s.mul * mul, shardClaim = (s) => C.F.clear * s.mul * C.F.freeMul;
// 下一级要什么：{ gold, shard, essence, crystal }，到顶 = null
const step = (lv, br) => (lv < 5 ? { gold: C.ST.costs[lv] } : lv === 5 && br < 1 ? { brk: 1, ...C.BR[0] } : lv < 10 ? { gold: C.T2.gold, shard: C.T2.shard[lv - 5] } : lv === 10 && br < 2 ? { brk: 1, ...C.BR[1] } : lv < 15 ? { gold: C.T3.gold, shard: C.T3.shard[lv - 10] } : null);
const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// plan：one 只练火 / three 火、电、光 / seven 每天先把七张图的免费都打掉或领掉，九种轮着练。o：live 无尽能撑几分钟，fails 新关先输几次，claim 领不领，melt 缺材料时拿金币换晶核买，only 只刷第几关
function play(min, plan, o, seed) {
  const R = rng(seed), want = plan === 'one' ? ['fire'] : plan === 'three' ? ['fire', 'thunder', 'light'] : C.els;
  const p = { gold: C.G.startGold, cores: 0, essence: 0, crystal: 0, heart: 0, sh: {}, lv: {}, br: {}, best: 0, own: {} }, hit = {}, short = {}, from = { fight: 0, claim: 0, scrap: 0 }, core = { fight: 0, claim: 0, quest: 0 }, firsts = new Set();
  let gift = false, fails = o.fails, runs = 0, endless = 0, melted = 0; const note = (k, d) => { hit[k] ??= d; };
  const give = (els, n, how) => { for (const el of els) p.sh[el] = (p.sh[el] || 0) + n; from[how] += n * els.length; };
  // 掉一枚核心：比手上同元素的好就换上，差的那枚拆掉
  const drop = (els, odds, how, d) => { core[how]++; const el = els[Math.floor(R() * els.length)]; let u = R() * sum(odds), q = 0; while (q < 4 && (u -= odds[q]) > 0) q++; if (want.includes(el) && q >= 1) note('rune', d); if (want.includes(el) && q >= 3) note('purple', d); const old = p.own[el] ?? -1, low = Math.min(old, q); p.own[el] = Math.max(old, q); if (low >= 0) give([el], C.RT[low].scrap, 'scrap'); };
  const next = () => want.map((el) => ({ el, s: step(p.lv[el] || 0, p.br[el] || 0) })).filter((x) => x.s).sort((a, b) => (p.lv[a.el] || 0) + (p.br[a.el] || 0) / 2 - (p.lv[b.el] || 0) - (p.br[b.el] || 0) / 2);
  const lack = (x) => { const out = {}; for (const k of ['gold', 'essence', 'crystal', 'heart']) if ((x.s[k] || 0) > p[k]) out[k] = x.s[k] - p[k]; if ((x.s.shard || 0) > (p.sh[x.el] || 0)) out.shard = x.s.shard - (p.sh[x.el] || 0); return out; };
  const spend = (d) => {
    const gapCore = C.CORES.charFirstPrice - p.cores; // 会凝炼的人：第一系五级以后，招募差的晶核也拿金币换
    if (!hit.char && o.melt && hit.lv5 && gapCore > 0 && p.gold >= gapCore * C.CORES.perCore) { p.gold -= gapCore * C.CORES.perCore; melted += gapCore * C.CORES.perCore; p.cores += gapCore; }
    if (!hit.char && p.cores >= C.CORES.charFirstPrice) { p.cores -= C.CORES.charFirstPrice; note('char', d); }
    for (;;) {
      const x = next()[0]; if (!x) { note('full', d); return; }
      const miss = lack(x), keys = Object.keys(miss);
      if (keys.length) {
        if (o.melt && hit.char && !miss.gold) { // 缺材料：晶核不够的部分拿金币凝炼，留够这一级自己要的金币
          const price = sum(keys.map((k) => Math.ceil(miss[k] / C.MAT[k].n) * C.MAT[k].cores)), need = Math.max(0, price - p.cores) * C.CORES.perCore;
          if (p.gold - (x.s.gold || 0) >= need) { p.gold -= need; melted += need; p.cores = Math.max(0, p.cores - price); for (const k of keys) { const n = Math.ceil(miss[k] / C.MAT[k].n) * C.MAT[k].n; if (k === 'shard') p.sh[x.el] = (p.sh[x.el] || 0) + n; else p[k] += n; } continue; }
        }
        return keys;
      }
      for (const k of ['gold', 'essence', 'crystal', 'heart']) p[k] -= x.s[k] || 0; if (x.s.shard) p.sh[x.el] -= x.s.shard;
      if (x.s.brk) { p.br[x.el] = (p.br[x.el] || 0) + 1; note('brk' + p.br[x.el], d); if (p.br[x.el] === 2 && hit.brk2 === d) hit.left ??= Math.round(p.gold); } else { p.lv[x.el] = (p.lv[x.el] || 0) + 1; for (const m of [5, 10, 15]) { if (p.lv[x.el] === m) note('lv' + m, d); if (want.every((el) => (p.lv[el] || 0) >= m)) note('all' + m, d); } }
    }
  };
  for (let d = 1; d <= DAYS; d++) {
    const free = new Set(C.stages.map((s) => s.n)); let left = min, en = C.EN.max, clears = 0;
    for (;;) {
      const blocked = spend(d) || [], x = next()[0], needMat = blocked.some((k) => k === 'essence' || k === 'crystal') && p.best >= 1 && !(blocked.includes('crystal') && o.live < 10 && !(o.gift && o.live >= 8 && !gift)) && !(o.live < 5);
      const open = C.stages.filter((s) => s.n <= p.best), rate = (s) => (x && s.els.includes(x.el) ? shardRun(s, 1) : 0) / (s.sec / 60 + ASSUME.gap);
      let s = null, push = false;
      if (o.only) s = C.stages[(p.best ? o.only : 1) - 1], push = p.best < 1;
      else if (p.best < 7 && !(needMat && runs % 2)) s = C.stages[p.best], push = true;
      else if (!needMat) { const f = open.filter((k) => free.has(k.n)); s = plan === 'seven' && f.length ? f[0] : f.filter((k) => x && k.els.includes(x.el)).sort((a, b) => rate(b) - rate(a))[0] || (en >= C.EN.cost ? open.filter((k) => x && k.els.includes(x.el)).sort((a, b) => rate(b) - rate(a))[0] : null); }
      if (!s) { // 无尽
        const m = Math.min(o.live, left - ASSUME.gap); if (m < 3) break; endless++; runs++; left -= m + ASSUME.gap;
        for (let k = 0; k < Math.floor(m); k++) p.gold += Math.min(C.EL.goldCap, C.EL.goldBase + C.EL.goldGrow * k); p.gold += m * 60 * o.kills * C.G.dropChance;
        for (let k = 1; k * C.every <= m; k++) { for (const [key, n] of Object.entries(C.tiers[k - 1])) p[key] += n; if (C.FIRST[k * C.every] && !firsts.has(k)) { firsts.add(k); p.cores += C.FIRST[k * C.every]; } } if (o.gift && !gift && m >= 8) { gift = true; p.crystal++; note('gift', d); } continue; // gift：账号第一次撑满 8 分钟送一枚结晶（T-191 假设，游戏里没有）
      }
      const win = !push || fails <= 0, t = (s.sec / 60) * (win ? 1 : ASSUME.failShare) + ASSUME.gap; if (left < t * 0.6) break; left -= t; runs++;
      if (!win) { fails--; p.gold += goldRun(s, false, false, o.kills); continue; }
      clears++; p.gold += goldRun(s, true, push, o.kills); let mul = 0;
      if (free.has(s.n)) { free.delete(s.n); mul = C.F.freeMul; } else if (en >= C.EN.cost) { en -= C.EN.cost; mul = 1; }
      if (mul) give(s.els, shardRun(s, mul), 'fight'); if (push || mul === C.F.freeMul) drop(s.els, s.odds, 'fight', d);
      if (push) { p.best = s.n; fails = o.fails; p.cores += C.CORES.firstClear[s.n - 1] || 0; }
    }
    if (o.claim) for (const s of C.stages) if (s.n <= p.best && free.has(s.n)) { give(s.els, shardClaim(s), 'claim'); drop(s.els, s.odds, 'claim', d); }
    const tasks = p.best ? (min >= 30 ? 3 : 2) : 0; p.gold += tasks * C.Q.gold; if (tasks === 3) for (let k = 0; k < C.Q.cores; k++) drop(C.els, C.stages[Math.max(0, p.best - 1)].odds, 'quest', d);
    const b = spend(d); if (b) for (const k of b) { short[k] = (short[k] || 0) + 1; if (d > 1) hit.short ??= [d, k]; }
    if (p.best >= 7) note('seven', d);
  }
  return { hit, short, from, core, runs, endless, melted, end: { gold: p.gold, cores: p.cores, essence: p.essence, crystal: p.crystal, lv: want.map((el) => p.lv[el] || 0) } };
}
const mid = (L) => { const a = L.map((x) => x ?? 999).sort((x, y) => x - y)[L.length >> 1]; return a === 999 ? null : a; }, day = (L) => { const m = mid(L); return m ? `第 ${m} 天` : `${DAYS} 天内没有`; }, avg = (L) => Math.round(sum(L) / L.length);
const NAME = { gold: '金币', shard: '碎片', essence: '精华', crystal: '结晶' }, PLAN = { one: '只练一系', three: '三系轮换', seven: '追七图每日' }, rows = {}, base = { kills: ASSUME.kills, live: 8, fails: 1, claim: true, melt: false };
const line = (min, plan, o = {}) => {
  const L = Array.from({ length: RUNS }, (_, i) => play(min, plan, { ...base, ...o }, i * 977 + 5)), of = (k) => L.map((r) => r.hit[k]), sh = ['fight', 'claim', 'scrap'].map((k) => avg(L.map((r) => r.from[k]))), tot = sum(sh), worst = Object.entries(L[0].short).sort((a, b) => b[1] - a[1])[0];
  return { 七关: day(of('seven')), 首个角色: day(of('char')), 第一枚合用核心: day(of('rune')), 紫色以上: day(of('purple')), 第一系五级: day(of('lv5')), 第一次突破: day(of('brk1')), 第一系十级: day(of('lv10')), 第二次突破: day(of('brk2')), 第一系满级: day(of('lv15')), 全部十级: day(of('all10')), 全部满级: day(of('all15')), 先缺: L[0].hit.short ? `第 ${L[0].hit.short[0]} 天缺${NAME[L[0].hit.short[1]]}` : '没缺过', 卡得最久: worst ? `${NAME[worst[0]]}（${worst[1]} 天）` : '没有', 碎片来源: tot ? `打 ${Math.round((sh[0] / tot) * 100)}% 领 ${Math.round((sh[1] / tot) * 100)}% 拆 ${Math.round((sh[2] / tot) * 100)}%` : '', 核心: `打 ${avg(L.map((r) => r.core.fight))} 领 ${avg(L.map((r) => r.core.claim))} 任务 ${avg(L.map((r) => r.core.quest))}`, 月底剩: `金币 ${avg(L.map((r) => r.end.gold))}、晶核 ${avg(L.map((r) => r.end.cores))}、精华 ${avg(L.map((r) => r.end.essence))}`, 月底等级: L[0].end.lv.join('/'), 局数: `${L[0].runs}（无尽 ${L[0].endless}）`, 凝炼花掉: avg(L.map((r) => r.melted)) };
};
for (const min of [15, 30, 60]) for (const plan of ['one', 'three', 'seven']) rows[`${min} 分钟 ${PLAN[plan]}`] = line(min, plan);
const VARY = { 照旧: {}, 无尽能撑十一分钟: { live: 11 }, 无尽只撑四分钟: { live: 4 }, 不领三星: { claim: false }, 新关先输三次: { fails: 3 }, 缺材料就拿金币凝炼来买: { melt: true }, 无尽只撑四分钟又凝炼: { live: 4, melt: true }, 只刷第一关: { only: 1 }, 怪只打死两成: { kills: 2.6 }, 怪只打死两成又凝炼: { kills: 2.6, melt: true } }, vary = {};
for (const min of [15, 30, 60]) for (const [k, o] of Object.entries(VARY)) vary[`${min} 分钟 一系 ${k}`] = line(min, 'one', o);
for (const min of [15, 30, 60]) for (const plan of ['three', 'seven']) for (const k of ['无尽能撑十一分钟', '缺材料就拿金币凝炼来买']) vary[`${min} 分钟 ${PLAN[plan]} ${k}`] = line(min, plan, VARY[k]);
// T-191：无尽只撑 8 分钟的人，第二次突破的三枚结晶怎么来：照旧 / 拿金币换 / 首次满 8 分钟送一枚 / 两样都有
const need = {}; for (const min of [15, 30, 60]) for (const plan of ['one', 'three', 'seven']) for (const [k, o] of Object.entries({ 照旧: {}, 拿金币换: { melt: true }, 送一枚不换: { gift: true }, 送一枚再换: { gift: true, melt: true } })) {
  const L = Array.from({ length: RUNS }, (_, i) => play(min, plan, { ...base, ...o }, i * 977 + 5)), m = (key) => mid(L.map((r) => r.hit[key]));
  need[`${min} 分钟 ${PLAN[plan]} ${k}`] = { 送到: m('gift'), 一破: m('brk1'), 首系十级: m('lv10'), 二破: m('brk2'), 二破后剩金币: mid(L.map((r) => r.hit.left)), 首系满级: m('lv15'), 全部满级: m('all15') || m('full'), 六十天剩金币: avg(L.map((r) => r.end.gold)), 换掉的金币: avg(L.map((r) => r.melted)), 卡结晶天数: avg(L.map((r) => r.short.crystal || 0)) };
}
// 每小时值多少：同一种玩法刷一小时
const hour = Object.fromEntries(C.stages.map((s) => { const k = 60 / (s.sec / 60 + ASSUME.gap); return [`${s.n} ${s.title}`, { 一局几分钟: +(s.sec / 60).toFixed(1), 金币: Math.round(goldRun(s, true) * k), 花能量的碎片: Math.round(shardRun(s, 1) * 2 * k), 免费那次碎片: Math.round(shardRun(s, 2) * 2), 直接领碎片: Math.round(shardClaim(s) * 2) }]; }));
for (const m of [5, 8, 11]) { const k = 60 / (m + ASSUME.gap); let g = m * 60 * ASSUME.kills * C.G.dropChance, e = 0; for (let i = 0; i < m; i++) g += Math.min(C.EL.goldCap, C.EL.goldBase + C.EL.goldGrow * i); for (let i = 1; i * C.every <= m; i++) e += C.tiers[i - 1].essence || 0; hour[`无尽撑 ${m} 分钟`] = { 金币: Math.round(g * k), 精华: Math.round(e * k) }; }
S.A(Object.values(rows).every((r) => r.首个角色), '有一行没算出来');
await S.finish({ ASSUME, 需要: { 五级金币: sum(C.ST.costs), 十级碎片: sum(C.T2.shard), 十级金币: C.T2.gold * 5, 满级碎片: sum(C.T3.shard), 满级金币: C.T3.gold * 5, 突破: C.BR }, rows, vary, hour, 结晶对照: need });
