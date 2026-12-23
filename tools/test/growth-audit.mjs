// T-051 成长节奏审计（Codex D19 §C，docs/design-review-d19.md）：沿用现有价格，模拟新档每天玩 15 / 30 / 60 分钟、
// 主线为主 / 无尽为主两条路线，列首次角色招募、首个元素 Lv5 / 10 / 15、首颗风暴之心的天数和卡点。
// 价格、奖励、能量、材料表全部在浏览器里 import 正式配置（config/*.js）读取；只有玩家表现是假设（见 ASSUME，报告里逐条列出）。
// 这是模型推算，不是玩家数据：不新增付费接口、遥测，不改任何数值。达不到门槛的写「不可达」。
// T-059（Codex D20）：加金币凝炼晶核（50 金 1 枚，差额凝炼 + 首次招募价，config/economy.js CORES），三种策略对比：
//   none 不凝炼（原 T-051）/ recruit 能凑够就先凝炼招募 / lv5first 先把一个元素升到 Lv5 再凝炼招募；
//   保留原六组（每天 15 / 30 / 60 × 主线为主 / 无尽为主中档），加「每局只活 4 分钟」组（主线打不过第一关、无尽 4 分钟）和旧档组；
//   列首次招募天数、凝炼花掉的金币（缺口）、Lv5 / 10 / 15 天数和相对不凝炼的延迟；另在游戏里实测持有 15 晶核时 749 / 750 金的分界。
// T-060（Codex D20）：主线给精华的两个方案（只模拟，不发奖励、不写存档）：A 第 2～7 关首通各给 5 精华；B 首通后每累计 3 次主线胜利给 5 精华；
//   和现状对比单元素 / 三系分摊（三个元素一起升，需求 ×3）的 Lv5 / Lv10 天数、60 天精华，另列刷第一关和打无尽每小时精华。结晶、风暴之心仍只在无尽。
// T-068（Codex D21）：主线精华过渡——倾向方案 A（第 2～7 关首通各 5，共 30）；另比方案 C（首通之外，已通关的不同关卡各再赢一次记一格，
//   集齐 3 个不同关卡给 5 精华、清空本轮；同一关刷不满），以及 A + C。重玩方式：rotate 轮着打已通关卡 / farm1 只刷第一关。
//   比单系 / 三系、每天 15 / 30 / 60 分钟，列首招、Lv5、Lv6、Lv10、60 天精华和无尽对照；旧档补领方案 A 的单测（幂等）也在这里。只模拟。
// ES-FARM-01（负责人 12-24）：研修 Lv6～15 改用碎片（主线地图掉，每图每天免费一次 ×2），原来每级的精华 / 结晶只剩突破要。最后一节按「每天先把免费的打完」推算碎片够不够。
// 用法（GitHub Actions balance.yml，groups=growth）：node growth-audit.mjs [url] [outDir] → outDir/growth.md + growth.json
/**
 * @module M08
 * @feature ES-ECON-02
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 只读配置、不改数值；假设逐条写进报告；模型结果不代表真实玩家
 * @depends config/economy, config/stages, config/energy, config/endless, config/study, config/bosses
 * @verify tools/test/growth-audit.mjs
 * @evidence pending
 * @completed pending
 */
import fs from 'node:fs';
import { chromium } from 'playwright';
const url = process.argv[2] || 'http://127.0.0.1:8080/';
const out = process.argv[3] || '.';
fs.mkdirSync(out, { recursive: true });

// 玩家表现假设（不是配置；改这里重跑）
const ASSUME = {
  days: 60,
  menuOverheadMin: 1,          // 每局之间选关 / 结算 / 选卡的额外分钟
  killShare: 0.9,              // 主线：刷出来的怪有多少被打死（金币掉落按击杀算）
  newStageFailsFirst: 1,       // 每个新关第一次通关前要失败几次（失败局按目标时长的 60% 算）
  failTimeShare: 0.6,
  maxStage: 7,                 // 首通奖励 / 晶核只算前 7 关（之后重玩当前最高关）
  replayStage: 'best',         // 七关通完后重玩最高关
  // 独立无尽：每局坚持多久（分钟）。三档：新档机器人基线附近 / 有一定成长 / 熟练
  endlessMin: { low: 4, mid: 8, high: 22 },
  endlessKillsPerMin: 110,     // 无尽每分钟击杀（压力分段后更多；按 D18 机器人基线量级取，偏保守）
  goldToCores: false,          // 是否用金币凝炼晶核去招募（默认不凝炼，只用首通晶核）
};

const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e)));
await page.goto(url);
await page.waitForFunction(() => window.__ES?.scene.getScene('Menu')?.sys.isActive(), null, { timeout: 20000 });

// T-059：持有 15 晶核、首次招募价 30 → 差 15 枚 = 750 金；749 不够、750 正好
const boundary = await page.evaluate(async () => {
  const { Save } = await import('./src/systems/save.js');
  const { CHARACTER_IDS, CHARACTERS } = await import('./src/config/characters.js');
  const id = CHARACTER_IDS.find((k) => !Save.ownsChar(k) && CHARACTERS[k].sale !== false && k !== CHARACTER_IDS[0]) || CHARACTER_IDS[1];
  const keep = JSON.stringify(Save.data);
  const tryBuy = (gold) => { Save.data = JSON.parse(keep); Save.data.cores = 15; Save.data.gold = gold; Save.data.charFirstUsed = false; Save.data.characters = []; Save.flush = () => {}; const r = Save.buyChar(id, true); return { ...r, goldAfter: Save.data.gold, coresAfter: Save.data.cores }; };
  const r749 = tryBuy(749), r750 = tryBuy(750);
  Save.data = JSON.parse(keep);
  return { id, r749, r750 };
});

const cfg = await page.evaluate(async () => {
  const eco = await import('./src/config/economy.js');
  const st = await import('./src/config/stages.js');
  const en = await import('./src/config/energy.js');
  const el = await import('./src/config/endless.js');
  const sd = await import('./src/config/study.js');
  const bo = await import('./src/config/bosses.js');
  const ch = await import('./src/config/characters.js');
  const fm = await import('./src/config/farm.js');
  // 每关：目标时长、刷怪总数（按压缩后的刷怪段积分）、Boss 数、通关奖励
  const stages = [];
  for (let n = 1; n <= 7; n++) {
    const s = st.stageAt(n);
    const end = s.bosses[s.bosses.length - 1].at;
    let spawns = 0;
    for (let i = 0; i < s.spawn.length; i++) {
      const a = s.spawn[i], b = s.spawn[i + 1];
      const t1 = Math.min(end, b ? b.time : end);
      if (t1 <= a.time) continue;
      spawns += ((a.rate + (a.rateEnd ?? a.rate)) / 2) * (t1 - a.time);
    }
    stages.push({ n, title: s.title, time: end, spawns: Math.round(spawns), bosses: s.bosses.length, reward: s.reward, firstMul: s.firstClearMul, els: fm.dropsOf(s), lootMul: fm.lootMul(n) });
  }
  const tiers = Array.from({ length: 12 }, (_, i) => ({ at: (i + 1) * el.TIER_EVERY, ...el.tierReward(i + 1) }));
  const minuteGold = Array.from({ length: 60 }, (_, i) => Math.min(el.ENDLESS.goldCap ?? Infinity, el.ENDLESS.goldBase + el.ENDLESS.goldGrow * i));
  const firsts = Object.entries(el.FIRSTS).map(([at, f]) => ({ at: +at, cores: f.cores || 0, name: f.name }));
  const price = (ch.CHARACTERS && Object.values(ch.CHARACTERS).find((c) => c.price)) || null;
  return {
    GOLD: eco.GOLD, CORES: eco.CORES, ENERGY: en.ENERGY, ELITE: { firstAt: bo.ELITE.firstAt, interval: bo.ELITE.interval },
    stages, tiers, minuteGold, firsts, chest: el.ENDLESS.chest,
    FARM: fm.FARM, STUDY: sd.STUDY, TIER2: sd.TIER2, TIER3: sd.TIER3, BREAKS: sd.BREAKS.map((b) => ({ at: b.at, cost: b.cost, ready: b.ready !== false })),
    charPrice: eco.CORES.charFirstPrice, charPriceNext: eco.CORES.charPrice, priceSample: price && price.name,
  };
});

// ---------------- 模型 ----------------
const G = cfg.GOLD;
const elitesIn = (sec) => (sec < cfg.ELITE.firstAt ? 0 : 1 + Math.floor((sec - cfg.ELITE.firstAt) / ((cfg.ELITE.interval[0] + cfg.ELITE.interval[1]) / 2)));
// 一局主线的金币（击杀掉落 + 精英 + Boss + 存活奖励 + 通关奖励）
function mainRun(stage, win, firstClear) {
  const sec = win ? stage.time : stage.time * ASSUME.failTimeShare;
  const kills = stage.spawns * (sec / stage.time) * ASSUME.killShare;
  let gold = kills * G.dropChance + elitesIn(sec) * G.eliteCoins * G.eliteValue + (win ? stage.bosses : Math.max(0, stage.bosses - 1)) * G.bossCoins * G.bossValue;
  gold += Math.floor(sec / 60) * G.perMinute;
  if (win) gold += stage.reward * (firstClear ? stage.firstMul : 1);
  return { min: sec / 60, gold };
}
// 一局独立无尽（坚持 m 分钟）：定时金币 + 宝箱（不算宝箱内容）+ 击杀掉落；材料按档位；首次奖励晶核
function endlessRun(m, firstsDone) {
  let gold = 0;
  for (let k = 0; k < Math.floor(m); k++) gold += cfg.minuteGold[k];
  gold += m * ASSUME.endlessKillsPerMin * G.dropChance + Math.floor(m * 60 / 120) * G.bossCoins * G.bossValue; // 每 2 分钟一个首领
  const mat = { essence: 0, crystal: 0, heart: 0 };
  for (const t of cfg.tiers) if (t.at <= m) for (const k of Object.keys(mat)) mat[k] += t[k] || 0;
  let cores = 0;
  for (const f of cfg.firsts) if (f.at <= m && !firstsDone.has(f.at)) { firstsDone.add(f.at); cores += f.cores; }
  return { min: m + 0, gold, mat, cores };
}
// 元素研修：单个元素到 Lv5 / 10 / 15 要的累计资源（按 config/study.js）
const S = cfg.STUDY, T2 = cfg.TIER2, T3 = cfg.TIER3;
const need5 = { gold: S.costs.reduce((a, b) => a + b, 0), essence: 0, crystal: 0 };
const need10 = { gold: need5.gold + T2.gold * 5, essence: (cfg.BREAKS[0].cost.essence || 0) + (T2.essence || 0) * 5, crystal: 0 };
const need15 = { gold: need10.gold + T3.gold * 5, essence: need10.essence, crystal: (cfg.BREAKS[1].cost.crystal || 0) + (T3.crystal || 0) * 5 };

function simulate(daily, route, endlessKey, strategy = 'none', opt = {}) {
  const firstsDone = new Set();
  let gold = opt.gold ?? G.startGold, cores = opt.cores ?? 0, best = opt.best ?? 0, failsLeft = ASSUME.newStageFailsFirst;
  let spent = 0, recruitGold = null; // 凝炼花掉的金币（研修可用 = 累计金币 − spent）
  const rule = opt.essenceRule || 'none', split = opt.split || 1; // T-060
  let winsAfterFirst = 0, rot = 0;
  const round = new Set(); // 方案 C 本轮已赢过的不同关卡
  const mat = { essence: 0, crystal: 0, heart: 0 };
  let energy = cfg.ENERGY.max;
  const hit = {};
  const note = (k, day) => { if (!hit[k]) hit[k] = day; };
  const em = ASSUME.endlessMin[endlessKey];
  for (let day = 1; day <= ASSUME.days; day++) {
    energy = cfg.ENERGY.max; // 每天间隔远大于 10 小时，登录时满
    let left = daily;
    while (left > 0) {
      const wantMain = route === 'main' ? true : best < 1 && !opt.mainMin; // 无尽为主：先打通第一关解锁独立无尽（假设），之后全打无尽（4 分钟组直接打无尽）
      if (wantMain) {
        const next = Math.min(best + 1, ASSUME.maxStage);
        let sn = best >= ASSUME.maxStage ? ASSUME.maxStage : next;
        if (opt.replay === 'farm1' && best >= 1) sn = 1;                                   // 只刷第一关
        else if (opt.replay === 'rotate' && best >= ASSUME.maxStage) sn = 1 + (rot++ % ASSUME.maxStage); // 轮着打已通关卡
        const stage = cfg.stages[sn - 1];
        const isNew = best < ASSUME.maxStage && stage.n === best + 1;
        const win = opt.mainMin ? false : !(isNew && failsLeft > 0); // 每局只活 4 分钟：主线一关都过不了
        // 能量：第一关首通前、新关第一次开战免费；其余 10，失败返 5
        const free = (stage.n === 1 && best === 0) || (isNew && failsLeft === ASSUME.newStageFailsFirst);
        const cost = free ? 0 : cfg.ENERGY.cost;
        if (energy < cost) { // 能量不够：剩下时间去打无尽（免费）
          const r = endlessRun(Math.min(em, left), firstsDone);
          gold += r.gold; cores += r.cores; for (const k in mat) mat[k] += r.mat[k];
          left -= Math.min(em, left) + ASSUME.menuOverheadMin;
          continue;
        }
        energy -= cost;
        const r = opt.mainMin ? { min: opt.mainMin, gold: mainRun({ ...stage, time: opt.mainMin * 60 / ASSUME.failTimeShare }, false, false).gold } : mainRun(stage, win, isNew && win);
        if (!win && cost) energy += cfg.ENERGY.refund;
        energy = Math.min(cfg.ENERGY.max, energy + (r.min + ASSUME.menuOverheadMin) * 60000 / cfg.ENERGY.regenMs);
        gold += r.gold;
        if (win && best >= 1 && rule === 'every3' && ++winsAfterFirst % 3 === 0) mat.essence += 5; // 方案 B
        if (win && !isNew && (rule === 'cycle3' || rule === 'AC')) { round.add(stage.n); if (round.size >= 3) { mat.essence += 5; round.clear(); } } // 方案 C
        if (win && isNew) { best = stage.n; cores += cfg.CORES.firstClear[stage.n - 1] || 0; failsLeft = ASSUME.newStageFailsFirst; if ((rule === 'firstClear' || rule === 'AC') && stage.n >= 2) mat.essence += 5; } else if (!win) failsLeft = Math.max(0, failsLeft - 1); // 方案 A
        left -= r.min + ASSUME.menuOverheadMin;
      } else {
        const m = Math.min(em, Math.max(1, left - ASSUME.menuOverheadMin));
        const r = endlessRun(m, firstsDone);
        gold += r.gold; cores += r.cores; for (const k in mat) mat[k] += r.mat[k];
        left -= m + ASSUME.menuOverheadMin;
      }
    }
    // 里程碑（金币 / 材料留给同一个元素的研修；晶核只用于招募；凝炼按策略花金币）
    const avail = () => gold - spent;
    if (!hit.recruit) {
      const need = Math.max(0, cfg.charPrice - cores);
      const cost = need * cfg.CORES.perCore;
      const free = strategy === 'lv5first' ? (hit.lv5 ? avail() - need5.gold : -1) : avail();
      if (need === 0) { note('recruit', day); recruitGold = 0; }
      else if (strategy !== 'none' && free >= cost) { spent += cost; recruitGold = cost; note('recruit', day); }
    }
    if (avail() >= need5.gold * split) note('lv5', day);
    if (avail() >= need5.gold * split && mat.essence >= 30 * split) note('break1', day);
    if (avail() >= (need5.gold + cfg.TIER2.gold) * split && mat.essence >= (30 + (cfg.TIER2.essence || 0)) * split) note('lv6', day);
    if (avail() >= need10.gold * split && mat.essence >= need10.essence * split) note('lv10', day);
    if (avail() >= need15.gold * split && mat.essence >= need15.essence * split && mat.crystal >= need15.crystal * split) note('lv15', day);
    if (mat.heart >= 1) note('heart', day);
  }
  return { hit, recruitGold, end: { gold: Math.round(gold - spent), cores, best, mat } };
}

const rows = [];
for (const daily of [15, 30, 60]) for (const route of ['main', 'endless']) for (const ek of ['low', 'mid', 'high']) {
  if (route === 'main' && ek !== 'mid') continue; // 主线为主：无尽只在能量不够时打，取中档
  rows.push({ daily, route, endless: ek, ...simulate(daily, route, ek) });
}

// 卡点：材料门槛
const gate = (m) => { const t = cfg.tiers.find((x) => x[m]); return t ? t.at : null; };
const day = (d) => (d ? `第 ${d} 天` : '不可达');
let md = `# 成长节奏审计（T-051，${new Date().toISOString().slice(0, 10)}，模型推算，不是玩家数据）\n\n`;
md += '## 引用的正式配置\n\n';
md += `- 金币：新档 ${G.startGold}；普通怪 ${G.dropChance * 100}% 掉 1 枚；精英 ${G.eliteCoins}×${G.eliteValue}；首领 ${G.bossCoins}×${G.bossValue}；存活每分钟 ${G.perMinute}\n`;
md += `- 关卡（目标时长秒 / 刷怪数 / 首领数 / 通关奖励 / 首通倍数）：${cfg.stages.map((s) => `${s.n}：${s.time} / ${s.spawns} / ${s.bosses} / ${s.reward} / ×${s.firstMul}`).join('；')}\n`;
md += `- 晶核：首通 ${cfg.CORES.firstClear.join(' / ')}；首次招募 ${cfg.charPrice}、之后 ${cfg.charPriceNext}；金币凝炼 ${cfg.CORES.perCore} 金 / 枚${ASSUME.goldToCores ? '（模型计入）' : '（模型不计入）'}\n`;
md += `- 能量：上限 ${cfg.ENERGY.max}、每局 ${cfg.ENERGY.cost}、战败返 ${cfg.ENERGY.refund}、每 ${cfg.ENERGY.regenMs / 60000} 分钟 +1；第一关首通前和新关第一次开战免费\n`;
md += `- 无尽：每分钟定时金币 ${cfg.minuteGold.slice(0, 6).join(' / ')}…；材料档 ${cfg.tiers.slice(0, 8).map((t) => `${t.at}′ ${['essence', 'crystal', 'heart'].filter((k) => t[k]).map((k) => `${k} ${t[k]}`).join('+')}`).join('；')}；首次晶核 ${cfg.firsts.filter((f) => f.cores).map((f) => `${f.at}′ ${f.cores}`).join('、')}\n`;
md += `- 研修单元素累计：Lv5 = ${need5.gold} 金；Lv10 = ${need10.gold} 金 + 精华 ${need10.essence}；Lv15 = ${need15.gold} 金 + 精华 ${need15.essence} + 结晶 ${need15.crystal}；最终突破（风暴之心）${cfg.BREAKS[2].ready ? '可用' : '演出未做、禁用'}\n`;
md += `- 材料门槛：精华 ${gate('essence')} 分钟、结晶 ${gate('crystal')} 分钟、风暴之心 ${gate('heart')} 分钟（单局无尽坚持到才有）\n\n`;
md += '## 假设（不是配置，玩家表现）\n\n';
md += `- 每天登录时能量满；每局之间额外 ${ASSUME.menuOverheadMin} 分钟；主线击杀 = 刷怪 × ${ASSUME.killShare}\n`;
md += `- 每个新关第一次通关前失败 ${ASSUME.newStageFailsFirst} 次（失败局打到目标时长 ${ASSUME.failTimeShare * 100}%）；七关通完后重玩第 7 关\n`;
md += `- 独立无尽每局坚持：低 ${ASSUME.endlessMin.low} 分钟（新档机器人基线附近）/ 中 ${ASSUME.endlessMin.mid} 分钟 / 高 ${ASSUME.endlessMin.high} 分钟；每分钟击杀 ${ASSUME.endlessKillsPerMin}；宝箱内容不计\n`;
md += '- 无尽为主：先打通第一关（假设解锁独立无尽需要），之后每天全部时间打独立无尽；主线为主：能量不够时剩余时间打无尽（中档）\n';
md += '- 金币和材料全部留给同一个元素的研修；不花在复活 / 清场；晶核只用于招募；不计研究院 / 天赋等其他成长\n\n';
md += `## 结果（${ASSUME.days} 天内首次达到的天数）\n\n| 每天 | 路线 | 无尽每局 | 首次招募 | 元素 Lv5 | 元素 Lv10 | 元素 Lv15 | 首颗风暴之心 | ${ASSUME.days} 天后（金币 / 晶核 / 最高关 / 精华·结晶·心） |\n|---|---|---|---|---|---|---|---|---|\n`;
for (const r of rows) {
  md += `| ${r.daily} 分钟 | ${r.route === 'main' ? '主线为主' : '无尽为主'} | ${ASSUME.endlessMin[r.endless]} 分钟 | ${day(r.hit.recruit)} | ${day(r.hit.lv5)} | ${day(r.hit.lv10)} | ${day(r.hit.lv15)} | ${day(r.hit.heart)} | ${r.end.gold} / ${r.end.cores} / ${r.end.best} / ${r.end.mat.essence}·${r.end.mat.crystal}·${r.end.mat.heart} |\n`;
}
md += '\n## 卡点\n\n';
const lowE = rows.filter((r) => r.route === 'endless' && r.endless === 'low');
md += `- 精华要单局无尽坚持 ${gate('essence')} 分钟、结晶 ${gate('crystal')} 分钟、风暴之心 ${gate('heart')} 分钟。无尽每局只坚持 ${ASSUME.endlessMin.low} 分钟时：Lv10 ${lowE.every((r) => !r.hit.lv10) ? '不可达' : '可达'}、风暴之心不可达（研修只加伤害，模型不让坚持时长随研修增长）。\n`;
md += '- 主线只产金币和晶核；Lv5 之后的研修全部卡在无尽材料上，主线为主的玩家能多快过 Lv5 取决于无尽坚持时长，而不是每天玩多久。\n';
md += '- 首次招募只靠首通晶核：要通到能凑够首次招募价的那一关；七关之后不再有晶核来源（无尽 10 分钟首次 5 枚只发一次）。\n';
md += '\n## 和真实数据的差别\n\n- 击杀、坚持时长、失败次数都是假设；真人会花金币复活 / 清场、会把金币分给多个元素和研究院，实际会更慢。\n- 宝箱、遗物、局内升级不进模型；能量按每天登录时满计算，没有模拟一天多次短登录。\n- 等有真实留存 / 时长数据后，用同一个脚本改 ASSUME 重跑。\n';
// ---------------- T-059：凝炼招募三种策略 ----------------
const GROUPS = [];
for (const daily of [15, 30, 60]) for (const route of ['main', 'endless']) GROUPS.push({ label: `${daily} 分钟 · ${route === 'main' ? '主线为主' : '无尽为主'}`, daily, route, ek: 'mid', opt: {} });
for (const daily of [15, 30, 60]) GROUPS.push({ label: `${daily} 分钟 · 每局只活 4 分钟`, daily, route: 'endless', ek: 'low', opt: { mainMin: 4 } });
GROUPS.push({ label: '30 分钟 · 主线为主 · 旧档（已通 3 关、2000 金、20 晶核）', daily: 30, route: 'main', ek: 'mid', opt: { gold: 2000, cores: 20, best: 3 } });
const STRATS = { none: '不凝炼', recruit: '先凝炼招募', lv5first: '先升一个 Lv5 再招募' };
const t59 = GROUPS.map((g) => ({ ...g, res: Object.fromEntries(Object.keys(STRATS).map((k) => [k, simulate(g.daily, g.route, g.ek, k, g.opt)])) }));
const delay = (a, b) => (a && b ? (a - b ? `+${a - b}` : '0') : a && !b ? '—' : !a && b ? '不可达' : '—');
let md59 = `\n---\n\n# T-059 招募与成长重算（凝炼晶核，${new Date().toISOString().slice(0, 10)}）\n\n`;
md59 += `- 规则读配置：差额凝炼 ${cfg.CORES.perCore} 金 / 枚，首次招募 ${cfg.charPrice} 晶核、之后 ${cfg.charPriceNext}；新档赠送 ${G.startGold} 金。研修可用金币 = 累计金币 − 凝炼花掉的。\n`;
md59 += `- 游戏内实测（Save.buyChar 差额凝炼，角色 ${boundary.id}）：持有 15 晶核时 749 金 → ${boundary.r749.ok ? '成功（不对！）' : '失败，没扣任何东西'}（金 ${boundary.r749.goldAfter}、核 ${boundary.r749.coresAfter}）；750 金 → ${boundary.r750.ok ? '成功' : '失败（不对！）'}（剩金 ${boundary.r750.goldAfter}、核 ${boundary.r750.coresAfter}）。\n\n`;
md59 += '| 组 | 策略 | 首次招募 | 凝炼花掉的金币 | Lv5（延迟） | Lv10（延迟） | Lv15（延迟） |\n|---|---|---|---|---|---|---|\n';
for (const g of t59) for (const [k, name] of Object.entries(STRATS)) {
  const r = g.res[k], n = g.res.none;
  md59 += `| ${g.label} | ${name} | ${day(r.hit.recruit)} | ${r.recruitGold ?? '—'} | ${day(r.hit.lv5)}（${delay(r.hit.lv5, n.hit.lv5)}） | ${day(r.hit.lv10)}（${delay(r.hit.lv10, n.hit.lv10)}） | ${day(r.hit.lv15)}（${delay(r.hit.lv15, n.hit.lv15)}） |\n`;
}
md59 += '\n- 「每局只活 4 分钟」：主线第一关（5 分钟）打不过、拿不到首通晶核，只能靠凝炼；无尽 4 分钟拿不到精华，Lv10 起不可达。\n- 先不降价（Codex 要求）；这里只看凝炼能不能把首招拉进可达范围，以及会拖慢研修几天。\n';
md += md59;

// ---------------- T-060：主线给精华 ----------------
const RULES = { none: '现状（主线不给精华）', firstClear: 'A：第 2～7 关首通各 5 精华', every3: 'B：首通后每 3 次主线胜利 5 精华' };
let md60 = `\n---\n\n# T-060 主线成长对照（只模拟，不发奖励、不写存档）\n\n`;
md60 += `- 需求读配置：Lv5 突破 ${cfg.BREAKS[0].cost.essence} 精华，到 Lv10 共 ${need10.essence} 精华；三系分摊 = 三个元素一起升，金币和精华都 ×3。结晶、风暴之心仍只在无尽。\n\n`;
md60 += '| 每天 | 路线 | 方案 | 分摊 | Lv5 | Lv5 突破 | Lv10 | 60 天精华 |\n|---|---|---|---|---|---|---|---|\n';
for (const daily of [15, 30, 60]) for (const [rk, rn] of Object.entries(RULES)) for (const split of [1, 3]) {
  const r = simulate(daily, 'main', 'mid', 'none', { essenceRule: rk, split });
  md60 += `| ${daily} 分钟 | 主线为主 | ${rn} | ${split === 1 ? '单元素' : '三系'} | ${day(r.hit.lv5)} | ${day(r.hit.break1)} | ${day(r.hit.lv10)} | ${r.end.mat.essence} |\n`;
}
for (const daily of [15, 30, 60]) for (const split of [1, 3]) {
  const r = simulate(daily, 'endless', 'mid', 'none', { split });
  md60 += `| ${daily} 分钟 | 无尽为主（每局 ${ASSUME.endlessMin.mid} 分钟） | 现状 | ${split === 1 ? '单元素' : '三系'} | ${day(r.hit.lv5)} | ${day(r.hit.break1)} | ${day(r.hit.lv10)} | ${r.end.mat.essence} |\n`;
}
// 每小时精华：刷第一关（方案 B，失败不算胜利）vs 无尽
const s1 = cfg.stages[0];
const runMin = s1.time / 60 + ASSUME.menuOverheadMin;
const perHourB = (60 / runMin / 3) * 5;
const endlessPerHour = (m) => { let e = 0; for (const t of cfg.tiers) if (t.at <= m) e += t.essence || 0; return (60 / (m + ASSUME.menuOverheadMin)) * e; };
md60 += `\n## 每小时精华\n\n| 玩法 | 每局分钟 | 每小时精华 |\n|---|---|---|\n`;
md60 += `| 方案 B 反复刷第一关（每局 ${s1.time / 60} 分钟 + ${ASSUME.menuOverheadMin}，每局都赢） | ${runMin} | ${perHourB.toFixed(1)} |\n`;
md60 += `| 方案 A 刷第一关 | ${runMin} | 0（首通只给一次） |\n`;
for (const m of [4, 5, 8, 10, 22]) md60 += `| 独立无尽每局 ${m} 分钟 | ${m + ASSUME.menuOverheadMin} | ${endlessPerHour(m).toFixed(1)} |\n`;
md60 += `\n- 方案 A 一共只给 ${5 * 6} 精华（第 2～7 关），够第一次突破（30）、不够到 Lv10（80）；不会被刷。\n- 方案 B 能刷：反复打最简单的第一关每小时约 ${perHourB.toFixed(1)} 精华，比无尽每局 5 分钟（${endlessPerHour(5).toFixed(1)}）${perHourB < endlessPerHour(5) ? '少' : '多'}；如果要防刷，可以只算当前最高关或体力消耗局。\n`;
md += md60;

// ---------------- T-068：主线精华过渡（A / C / A + C） ----------------
// 旧档补领方案 A 的单测：已通第 2～7 关里没领过的各补 5，再跑一次不重复
function backfillA(save) {
  const got = save.essenceFirstClear || (save.essenceFirstClear = {});
  let add = 0;
  for (let n = 2; n <= 7; n++) if (save.cleared.includes(n) && !got[n]) { got[n] = 1; add += 5; }
  save.essence = (save.essence || 0) + add;
  return add;
}
const bf = { cleared: [1, 2, 3, 4], essence: 0 };
const bfRuns = [backfillA(bf), backfillA(bf)];
bf.cleared.push(5); bfRuns.push(backfillA(bf));
const bfAll = { cleared: [1, 2, 3, 4, 5, 6, 7, 8, 9], essence: 12, essenceFirstClear: { 2: 1 } };
bfRuns.push(backfillA(bfAll));
const bfOk = bfRuns.join() === '15,0,5,25' && bf.essence === 20 && bfAll.essence === 37;
if (!bfOk) errs.push(`T-068 旧档补领单测不对：${bfRuns} / ${bf.essence} / ${bfAll.essence}`);
const RULES68 = { none: '现状', firstClear: 'A：第 2～7 关首通各 5', cycle3: 'C：不同已通关卡各赢一次，集齐 3 关给 5', AC: 'A + C' };
let md68 = `\n---\n\n# T-068 主线精华过渡（只模拟，不写钱包）\n\n`;
md68 += `- 旧档补领方案 A 单测：已通 1～4 关 → 补 ${bfRuns[0]}；再跑一次 → ${bfRuns[1]}；后来通第 5 关 → ${bfRuns[2]}；已通 9 关、第 2 关领过 → ${bfRuns[3]}。${bfOk ? '幂等，通过。' : '**不对**'}\n`;
md68 += '- 招募照旧：首次 30、之后 60、50 金凝炼 1 枚（这里不凝炼）。结晶、风暴之心仍只在无尽。重玩：rotate = 七关通完后轮着打；farm1 = 通了第一关就只刷第一关。\n\n';
md68 += '| 每天 | 方案 | 重玩 | 分摊 | 首招 | Lv5 | Lv6 | Lv10 | 60 天精华 |\n|---|---|---|---|---|---|---|---|---|\n';
for (const daily of [15, 30, 60]) for (const [rk, rn] of Object.entries(RULES68)) for (const split of [1, 3]) {
  const r = simulate(daily, 'main', 'mid', 'none', { essenceRule: rk, split, replay: 'rotate' });
  md68 += `| ${daily} 分钟 | ${rn} | 轮着打 | ${split === 1 ? '单系' : '三系'} | ${day(r.hit.recruit)} | ${day(r.hit.lv5)} | ${day(r.hit.lv6)} | ${day(r.hit.lv10)} | ${r.end.mat.essence} |\n`;
}
for (const daily of [15, 30, 60]) for (const rk of ['firstClear', 'AC']) {
  const r = simulate(daily, 'main', 'mid', 'none', { essenceRule: rk, split: 1, replay: 'farm1' });
  md68 += `| ${daily} 分钟 | ${RULES68[rk]} | 只刷第一关 | 单系 | ${day(r.hit.recruit)} | ${day(r.hit.lv5)} | ${day(r.hit.lv6)} | ${day(r.hit.lv10)} | ${r.end.mat.essence} |\n`;
}
for (const daily of [15, 30, 60]) {
  const r = simulate(daily, 'endless', 'mid', 'none', { split: 1 });
  md68 += `| ${daily} 分钟 | 对照：无尽为主（每局 ${ASSUME.endlessMin.mid} 分钟） | — | 单系 | ${day(r.hit.recruit)} | ${day(r.hit.lv5)} | ${day(r.hit.lv6)} | ${day(r.hit.lv10)} | ${r.end.mat.essence} |\n`;
}
const avgMin = cfg.stages.reduce((a, x) => a + x.time / 60 + ASSUME.menuOverheadMin, 0) / cfg.stages.length;
md68 += `\n- 每小时精华：方案 C 轮着打七关约 ${((60 / avgMin / 3) * 5).toFixed(1)}（平均每局 ${avgMin.toFixed(1)} 分钟、3 局一份）；只刷第一关 0（同一关不算）；方案 A 只在首通时给，共 30；无尽每局 5 分钟约 ${endlessPerHour(5).toFixed(1)}、8 分钟约 ${endlessPerHour(8).toFixed(1)}。\n`;
md68 += '- 主线首通之前（七关没打完）C 不起作用：模型里新关先失败一次再过，过程中没有「已通关卡再赢」。\n';
md += md68;

// ---------------- ES-FARM-01：碎片够不够 ----------------
// 一局每种元素拿多少（mul：今天第一次 = freeMul）；直接领 = 通关底数 × freeMul
const F = cfg.FARM;
const shardRun = (s, mul) => (F.clear + (elitesIn(s.time) / 2) * F.elite + (s.bosses - 1) * F.boss) * s.lootMul * mul;
const shardClaim = (s) => F.clear * s.lootMul * F.freeMul;
const sum = (a) => a.reduce((x, y) => x + y, 0);
const NEED = { lv10: { shard: sum(T2.shard), gold: T2.gold * 5 }, lv15: { shard: sum(T2.shard) + sum(T3.shard), gold: T2.gold * 5 + T3.gold * 5 } };
// 七张图都通关过；每天先打有目标元素的免费局，再花能量打目标里最缺的；star3：没打的图直接领
function farmDays(daily, targets, star3) {
  const have = {}, hit = {};
  let gold = 0;
  const useful = cfg.stages.filter((s) => s.els.some((el) => targets.includes(el)));
  const worth = (s) => (s.els.filter((el) => targets.includes(el)).length * shardRun(s, 1)) / (s.time / 60 + ASSUME.menuOverheadMin);
  for (let d = 1; d <= 120; d++) {
    const free = new Set(cfg.stages.map((s) => s.n));
    let left = daily, energy = cfg.ENERGY.max;
    for (;;) {
      const f = useful.filter((s) => free.has(s.n)).sort((a, b) => worth(b) - worth(a))[0];
      const s = f || useful.slice().sort((a, b) => Math.min(...a.els.filter((el) => targets.includes(el)).map((el) => have[el] || 0)) - Math.min(...b.els.filter((el) => targets.includes(el)).map((el) => have[el] || 0)))[0];
      const min = s.time / 60 + ASSUME.menuOverheadMin;
      if (left < min * 0.6) break;
      let mul = F.freeMul;
      if (f) free.delete(s.n); else { mul = energy >= cfg.ENERGY.cost ? 1 : 0; energy -= mul * cfg.ENERGY.cost; }
      for (const el of s.els) have[el] = (have[el] || 0) + shardRun(s, mul);
      gold += mainRun(s, true, false).gold;
      left -= min;
    }
    if (star3) for (const s of cfg.stages) if (free.has(s.n)) for (const el of s.els) have[el] = (have[el] || 0) + shardClaim(s);
    const low = Math.min(...targets.map((el) => have[el] || 0));
    for (const [k, v] of Object.entries(NEED)) {
      if (low >= v.shard && !hit[k + 'S']) hit[k + 'S'] = d;
      if (gold >= v.gold * targets.length && !hit[k + 'G']) hit[k + 'G'] = d;
    }
  }
  return hit;
}
let mdF = `\n---\n\n# ES-FARM-01 元素碎片（主线每图每天免费一次，模型推算）\n\n`;
mdF += `- 每级要的碎片：Lv6～10 ${T2.shard.join(' / ')}，Lv11～15 ${T3.shard.join(' / ')}（只算 Lv5 以后；突破另要精华 / 结晶）。\n\n`;
mdF += '| 地图 | 掉落 | 一局每种 | 今天免费那次 | 三星直接领 |\n|---|---|---|---|---|\n';
for (const s of cfg.stages) mdF += `| ${s.title} | ${s.els.join('、')} | ${Math.round(shardRun(s, 1))} | ${Math.round(shardRun(s, F.freeMul))} | ${Math.round(shardClaim(s))} |\n`;
mdF += '\n七张图都通关过、每天先打免费的，从 Lv5 练到 Lv10 / Lv15 要几天（碎片 / 金币哪个晚到就卡哪个）：\n\n| 每天 | 练哪些 | 没打的图 | Lv10 碎片 | Lv10 金币 | Lv15 碎片 | Lv15 金币 |\n|---|---|---|---|---|---|---|\n';
const farmRows = [];
for (const daily of [15, 30, 60]) for (const [name, els] of [['火', ['fire']], ['光', ['light']], ['火、电、光', ['fire', 'thunder', 'light']], ['九种一起', ['fire', 'water', 'ice', 'thunder', 'wind', 'earth', 'poison', 'light', 'void']]]) for (const star3 of [false, true]) {
  const h = farmDays(daily, els, star3);
  farmRows.push({ daily, name, star3, ...h });
  mdF += `| ${daily} 分钟 | ${name} | ${star3 ? '直接领' : '不领'} | ${day(h.lv10S)} | ${day(h.lv10G)} | ${day(h.lv15S)} | ${day(h.lv15G)} |\n`;
}
md += mdF;
if (farmRows.some((r) => !(r.lv10S > 0))) errs.push(`碎片推算有缺：${JSON.stringify(farmRows.filter((r) => !(r.lv10S > 0)))}`);
if (boundary.r749.ok || !boundary.r750.ok || boundary.r750.goldAfter !== 0) errs.push(`749/750 分界不对：${JSON.stringify(boundary)}`);
fs.writeFileSync(`${out}/growth.json`, JSON.stringify({ assume: ASSUME, cfg, rows, t59: t59.map((g) => ({ label: g.label, res: g.res })), boundary, need: { need5, need10, need15 }, errors: errs }, null, 1));
fs.writeFileSync(`${out}/growth.md`, md);
console.log(md);
await browser.close();
if (errs.length) { console.log(JSON.stringify(errs)); process.exit(1); }
