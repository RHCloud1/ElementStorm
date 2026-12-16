// T-051 成长节奏审计（Codex D19 §C，docs/design-review-d19.md）：沿用现有价格，模拟新档每天玩 15 / 30 / 60 分钟、
// 主线为主 / 无尽为主两条路线，列首次角色招募、首个元素 Lv5 / 10 / 15、首颗风暴之心的天数和卡点。
// 价格、奖励、能量、材料表全部在浏览器里 import 正式配置（config/*.js）读取；只有玩家表现是假设（见 ASSUME，报告里逐条列出）。
// 这是模型推算，不是玩家数据：不新增付费接口、遥测，不改任何数值。达不到门槛的写「不可达」。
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

const cfg = await page.evaluate(async () => {
  const eco = await import('./src/config/economy.js');
  const st = await import('./src/config/stages.js');
  const en = await import('./src/config/energy.js');
  const el = await import('./src/config/endless.js');
  const sd = await import('./src/config/study.js');
  const bo = await import('./src/config/bosses.js');
  const ch = await import('./src/config/characters.js');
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
    stages.push({ n, time: end, spawns: Math.round(spawns), bosses: s.bosses.length, reward: s.reward, firstMul: s.firstClearMul });
  }
  const tiers = Array.from({ length: 12 }, (_, i) => ({ at: (i + 1) * el.TIER_EVERY, ...el.tierReward(i + 1) }));
  const minuteGold = Array.from({ length: 60 }, (_, i) => Math.min(el.ENDLESS.goldCap ?? Infinity, el.ENDLESS.goldBase + el.ENDLESS.goldGrow * i));
  const firsts = Object.entries(el.FIRSTS).map(([at, f]) => ({ at: +at, cores: f.cores || 0, name: f.name }));
  const price = (ch.CHARACTERS && Object.values(ch.CHARACTERS).find((c) => c.price)) || null;
  return {
    GOLD: eco.GOLD, CORES: eco.CORES, ENERGY: en.ENERGY, ELITE: { firstAt: bo.ELITE.firstAt, interval: bo.ELITE.interval },
    stages, tiers, minuteGold, firsts, chest: el.ENDLESS.chest,
    STUDY: sd.STUDY, TIER2: sd.TIER2, TIER3: sd.TIER3, BREAKS: sd.BREAKS.map((b) => ({ at: b.at, cost: b.cost, ready: b.ready !== false })),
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
const need10 = { gold: need5.gold + T2.gold * 5, essence: (cfg.BREAKS[0].cost.essence || 0) + T2.essence * 5, crystal: 0 };
const need15 = { gold: need10.gold + T3.gold * 5, essence: need10.essence, crystal: (cfg.BREAKS[1].cost.crystal || 0) + T3.crystal * 5 };

function simulate(daily, route, endlessKey) {
  const firstsDone = new Set();
  let gold = G.startGold, cores = 0, best = 0, failsLeft = ASSUME.newStageFailsFirst;
  const mat = { essence: 0, crystal: 0, heart: 0 };
  let energy = cfg.ENERGY.max;
  const hit = {};
  const note = (k, day) => { if (!hit[k]) hit[k] = day; };
  const em = ASSUME.endlessMin[endlessKey];
  for (let day = 1; day <= ASSUME.days; day++) {
    energy = cfg.ENERGY.max; // 每天间隔远大于 10 小时，登录时满
    let left = daily;
    while (left > 0) {
      const wantMain = route === 'main' ? true : best < 1; // 无尽为主：先打通第一关解锁独立无尽（假设），之后全打无尽
      if (wantMain) {
        const next = Math.min(best + 1, ASSUME.maxStage);
        const stage = cfg.stages[(best >= ASSUME.maxStage ? ASSUME.maxStage : next) - 1];
        const isNew = best < ASSUME.maxStage && stage.n === best + 1;
        const win = !(isNew && failsLeft > 0);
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
        const r = mainRun(stage, win, isNew && win);
        if (!win && cost) energy += cfg.ENERGY.refund;
        energy = Math.min(cfg.ENERGY.max, energy + (r.min + ASSUME.menuOverheadMin) * 60000 / cfg.ENERGY.regenMs);
        gold += r.gold;
        if (win && isNew) { best = stage.n; cores += cfg.CORES.firstClear[stage.n - 1] || 0; failsLeft = ASSUME.newStageFailsFirst; } else if (!win) failsLeft--;
        left -= r.min + ASSUME.menuOverheadMin;
      } else {
        const m = Math.min(em, Math.max(1, left - ASSUME.menuOverheadMin));
        const r = endlessRun(m, firstsDone);
        gold += r.gold; cores += r.cores; for (const k in mat) mat[k] += r.mat[k];
        left -= m + ASSUME.menuOverheadMin;
      }
    }
    // 里程碑（假设金币 / 材料全部留给同一个元素的研修；晶核只用于招募）
    if (cores >= cfg.charPrice || (ASSUME.goldToCores && cores + gold / cfg.CORES.perCore >= cfg.charPrice)) note('recruit', day);
    if (gold >= need5.gold) note('lv5', day);
    if (gold >= need10.gold && mat.essence >= need10.essence) note('lv10', day);
    if (gold >= need15.gold && mat.essence >= need15.essence && mat.crystal >= need15.crystal) note('lv15', day);
    if (mat.heart >= 1) note('heart', day);
  }
  return { hit, end: { gold: Math.round(gold), cores, best, mat } };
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
fs.writeFileSync(`${out}/growth.json`, JSON.stringify({ assume: ASSUME, cfg, rows, need: { need5, need10, need15 }, errors: errs }, null, 1));
fs.writeFileSync(`${out}/growth.md`, md);
console.log(md);
await browser.close();
if (errs.length) { console.log(JSON.stringify(errs)); process.exit(1); }
