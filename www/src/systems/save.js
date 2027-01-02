// 本地存档（localStorage JSON，带版本号；每次进去可以接着上次的玩）。登录账号后另外同步到云端，见 systems/cloud.js（ES-CLOUD-01）。
// 存：金币、关卡进度（unlocked 已解锁到第几关、best 每关最好成绩）、上次选的关卡 / 主武器、进行中的一局（run，见 systems/run-save.js）。
// 用法：Save.gold、Save.addGold(n)、Save.spendGold(n) → 是否成功、Save.flush() 立即写盘（加减金币会自动延迟写盘）；
//       Save.unlocked、Save.clearStage(n, record) → 是否首通、Save.best(n)、Save.run / Save.setRun(snap)。
import { GOLD, CORES, firstClearCores, matOffer } from '../config/economy.js';
import { studyNext } from '../config/study.js';

const KEY = 'es.save';
const BACKUP_KEY = 'es.save.bak'; // 迁移前的原始存档（迁移出错 / 版本回退时能找回）
export const SAVE_VERSION = 4;
const VERSION = SAVE_VERSION;
const STATS_KEEP = 50;

function fresh() {
  return {
    v: VERSION, gold: GOLD.startGold, characters: [], unlocked: 1, best: {}, lastStage: 1, lastMain: 'laser', run: null,
    // v2（设计指导 v2 路线图 A，ES-SAVE-02）：长期养成的存放位置先占好，各系统做的时候往里写
    codex: {},      // 元素图鉴与发现（ES-CODEX-01）
    research: {},   // 元素研究院（ES-LAB-01）
    talents: {},    // 全局天赋（ES-TALENT-01）
    relics: {},     // 遗物解锁（ES-RELIC-01）
    settings: { fx: 'high', shake: true, numbers: true }, // 设置（ES-SET-01，systems/settings.js）
    // v3（D17 金币与风暴晶核，ES-ECON-01）
    cores: 0,          // 风暴晶核
    coreClears: {},    // 已经发过首通晶核的关卡 { n: 枚数 }（一次性记账）
    charFirstUsed: false, // 首次招募折扣用掉了没有（历史免费解锁不算）
    // v4（D18 §4 无尽时长奖励，T-014；systems/endless-rewards.js）
    materials: { essence: 0, crystal: 0, heart: 0 }, // 研究院库存：元素精华 / 共鸣结晶 / 风暴之心（钱包只显示金币和晶核）
    runes: { list: [], on: [], next: 1, seen: 0 }, // 元素核心（ES-RUNE-01，systems/runes.js）；旧档没有 = 一枚都没有
    shards: {},           // 元素碎片 { 元素: 数量 }（ES-FARM-01，config/farm.js）：主线掉落，研修 6 级以后用
    endlessFirsts: {},    // 无尽首次达成 { 分钟: 达成时间 }（全档一次，独立 / 续战共享；外观类只存标记）
    endlessPending: null, // 无尽本局待领记录（最终死亡 / 确认退出时入账后清空）
    studyBreak: {},       // 研修突破（T-015）：元素 → 已完成的突破数 0～3（study[元素] 是等级 0～15）
    energy: { value: 100, at: Date.now(), free: {}, charge: null }, // 主线元素能量（T-013，systems/energy.js）
    energyStats: {},      // 能量耗尽后的去向统计（T-013 首测观察：耗尽次数、转无尽、取消、次日回访）
    calamity: [],         // 主菜单勾选的灾变条目（ES-DIFF-01，config/calamity.js）；旧档没有 = 不勾
    daily: null,          // 每日挑战今天的记录（ES-MODE-01，systems/daily.js）：{ key, best, cleared, claimed, plays }；旧档没有 = 没玩过
    realm: null,          // 秘境（ES-REALM-01，systems/realm.js）：{ aim 想要哪件, miss: { 传奇: 连着几次没拿到 }, got, clears, last 上次发过奖的局号 }；旧档没有 = 没打过
    quests: null,         // 每日任务和成就（ES-QUEST-01，systems/quests.js）；旧档没有 = 第一次读时建，长期击败数用每关最好成绩打底
    topups: {},           // 已经给过晶核的充值 { 单号: 枚数 }（ES-CLOUD-01）；旧档没有 = 没充过
    played: 0,            // 总共玩了多少秒（训练场不算；ES-CLOUD-01 登录时比哪份进度多）；旧档没有 = 用最近几局的时间打底
    weekly: null,         // 每周风暴（ES-WEEK-01，systems/weekly.js）：{ key, ver, best, wins, last, plays, pals, worn }；旧档没有 = 没玩过
    night: null,          // 噩梦 3 自选规则（ES-NIGHT-03，systems/nightmare.js）：{ picks, won: { 规则: 通关次数 }, clears, worn }；旧档没有 = 没打过
    fell: {},             // 上次怎么倒在每种怪手里（ES-CODEX-02，systems/atlas.js）：{ 怪: { t, stage, sec, main, kind, pct, n } }
    mapSeen: {},          // 每张图从头打过几次，只记到两次（ES-HALL-02，systems/map-notes.js）；旧档没有 = 都没去过
    feats: {},            // 角色履历（ES-CHAR-03，systems/feats.js）：{ 角色: { n, runs, wins, maps, deep, solo, entry, side } }；旧档没有 = 都没练过
    quiz: {},             // 试炼题最快用时（ES-QUIZ-01）
    builds: [],           // 收藏的构筑（ES-BOOK-01，systems/book.js）；旧档没有 = 一套都没有
    regalia: { own: [], by: {} }, // 圣器（ES-REGALIA-01，systems/regalia.js）：own 收藏（元素），by { 角色: 选的那件 }；旧档没有 = 按已解锁的起始元素补发
    trials: [],           // 设置里打开的试验玩法（ES-TRIAL-01，config/trials.js）；旧档没有 = 全关
    trialsBefore: null,   // 换成快捷配置以前自己调的那套（T-132）；没有 = null
    // characters：已拥有的出售角色 id（漫游者免费不记）
  };
}

/**
 * 存档版本迁移链（ES-SAVE-02）：MIGRATIONS[n] 把 v n 的存档升到 v n+1。读档时从存档自己的版本一路升到 SAVE_VERSION。
 * 规则：只加字段、改结构，不删玩家已有的进度；加新版本 = SAVE_VERSION + 1，再在这里写一个 n → n+1 的函数。
 * 迁移前的原始 JSON 存进 BACKUP_KEY；迁移抛错时尽量保留能读的字段（旧档字段 + 新默认值），不清空进度。
 * 比当前版本还新的存档（装回了旧版 App）：原样备份，按当前版本能认的字段读，不降级覆盖备份。
 * @module M08
 * @feature ES-SAVE-02
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract v1 存档升到 v2 后金币 / 关卡 / 最好成绩 / 进行中一局 / 统计都保留；新字段有默认值；迁移出错不清档
 * @depends —
 * @verify tools/test/check-core.mjs（save）
 * @evidence pending
 * @completed pending
 */
export const MIGRATIONS = {
  // v3 → v4（T-014）：材料库存、首次达成、待领记录；旧无尽快照的材料按历史时长在读档后补记（endless-rewards.advance）
  3: (d) => {
    const m = d.materials && typeof d.materials === 'object' ? d.materials : {};
    d.materials = { essence: m.essence | 0, crystal: m.crystal | 0, heart: m.heart | 0 };
    d.endlessFirsts = d.endlessFirsts && typeof d.endlessFirsts === 'object' ? d.endlessFirsts : {};
    d.endlessPending = d.endlessPending && typeof d.endlessPending === 'object' ? d.endlessPending : null;
    d.studyBreak = d.studyBreak && typeof d.studyBreak === 'object' ? d.studyBreak : {}; // T-015（同一版 v4，还没发布过）
    if (!d.energy || typeof d.energy !== 'object') d.energy = { value: 100, at: Date.now(), free: {}, charge: null }; // T-013：老玩家 100 / 100，历史通关关卡按已用首战免费算（systems/energy.js 动态判断）
    d.energyStats = d.energyStats && typeof d.energyStats === 'object' ? d.energyStats : {};
    return d;
  },
  // v2 → v3（D17）：晶核钱包；按历史通关条件已经解锁的角色写进已拥有（保留当前装备）；按前七关已有通关记录一次性补发首通晶核；金币不动
  2: (d) => {
    d.cores = Number.isFinite(d.cores) ? d.cores : 0;
    d.coreClears = d.coreClears && typeof d.coreClears === 'object' ? d.coreClears : {};
    d.charFirstUsed = !!d.charFirstUsed;
    d.characters = Array.isArray(d.characters) ? d.characters : [];
    const best = d.best || {};
    const legacy = { thunderwalker: 1, frostknight: 2, abyssal: 3 }; // 旧规则：通关第 n 关解锁
    for (const [id, n] of Object.entries(legacy)) if (best[n] && best[n].cleared && !d.characters.includes(id)) d.characters.push(id);
    for (let n = 1; n <= CORES.firstClear.length; n++) {
      if (best[n] && best[n].cleared && d.coreClears[n] === undefined) {
        d.coreClears[n] = firstClearCores(n);
        d.cores += firstClearCores(n);
      }
    }
    return d;
  },
  // v1 → v2：长期养成字段 + 设置
  1: (d) => {
    d.characters = Array.isArray(d.characters) ? d.characters : [];
    for (const k of ['codex', 'research', 'talents', 'relics']) if (!d[k] || typeof d[k] !== 'object') d[k] = {};
    if (!d.settings || typeof d.settings !== 'object') d.settings = { fx: 'high', shake: true, numbers: true };
    return d;
  },
};

// 纯函数：任意版本的存档对象 → 当前版本（测试直接调）
export function migrate(d) {
  if (!d || typeof d !== 'object') return fresh();
  let v = Number.isInteger(d.v) && d.v >= 1 ? d.v : 1; // 没有版本号的按 v1
  let out = { ...d };
  try {
    while (v < VERSION) {
      const step = MIGRATIONS[v];
      if (!step) throw new Error(`缺少 v${v} → v${v + 1} 的迁移`);
      out = step(out) || out;
      v++;
      out.v = v;
    }
  } catch (err) {
    console.warn('[save] 迁移出错，按旧字段 + 新默认值读取', err);
  }
  const base = fresh();
  const merged = { ...base, ...out, v: VERSION };
  // 嵌套的默认值（新版本给 settings 加了项、旧档没有）
  merged.settings = { ...base.settings, ...(out.settings || {}) };
  if (!Number.isFinite(out.played)) merged.played = Math.round((Array.isArray(out.runStats) ? out.runStats : []).reduce((a, x) => a + (x.time || 0), 0));
  return merged;
}

class SaveStore {
  constructor() {
    this.data = fresh();
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d && d.v !== VERSION) {
          try { localStorage.setItem(BACKUP_KEY, raw); } catch (e) { /* 空间不够也继续 */ }
          this.migratedFrom = d.v ?? 1; // 测试 / 调试读取
        }
        this.data = migrate(d);
      }
    } catch (e) { /* 隐私模式 / 数据损坏：用新存档 */ }
    this.dirty = false;
  }

  get gold() {
    return Math.floor(this.data.gold);
  }

  addGold(n) {
    if (!(n > 0)) return;
    this.data.gold += n;
    this.markDirty();
  }

  spendGold(n) {
    if (this.data.gold < n) return false;
    this.data.gold -= n;
    this.flush(); // 花钱立即写盘
    return true;
  }

  /**
   * 风暴晶核（D17，Codex docs/design-review-currency.md）：凝炼、首通发放、角色招募。
   * @module M08
   * @feature ES-ECON-01
   * @owner Claude（主要开发者，直接推 main；设计 Codex）
   * @status REVIEW
   * @contract 50 金币单向凝炼 1 晶核（整数、无随机）；余额不足不扣款；招募一次确认最多扣一次（含按差额凝炼），失败不改钱包；
   *           首通晶核前七关各发一次（coreClears 记账），旧档迁移按历史通关补发一次；历史免费解锁不消耗首次折扣
   * @depends M01/config/economy.js CORES, M11/config/characters.js
   * @verify tools/test/check-econ.mjs
   * @evidence pending
   * @completed pending
   */
  get cores() {
    return Math.floor(this.data.cores || 0);
  }

  addCores(n) {
    if (!(n > 0)) return;
    this.data.cores = (this.data.cores || 0) + n;
    this.markDirty();
  }

  // 用晶核补材料（ES-MAT-01）：gaps = { shard, essence, crystal, heart } 各缺多少，碎片补给元素 el；晶核不够不扣，返回是否成功
  buyMats(el, gaps) {
    const { items, cores } = matOffer(gaps);
    if (!items.length || this.cores < cores) return false;
    this.data.cores = this.cores - cores;
    const mat = this.data.materials || (this.data.materials = { essence: 0, crystal: 0, heart: 0 });
    for (const it of items) if (it.key === 'shard') this.addShards({ [el]: it.n }); else mat[it.key] = (mat[it.key] || 0) + it.n;
    this.flush();
    return true;
  }

  // 充值到账：一个单号只给一次晶核，返回给了多少
  grantTopup(no, n) {
    const got = this.data.topups || (this.data.topups = {});
    if (got[no] !== undefined || !(n > 0)) return 0;
    got[no] = n;
    this.data.cores = (this.data.cores || 0) + n;
    this.flush();
    return n;
  }

  // 凝炼 n 枚：金币够才扣，返回是否成功
  convert(n) {
    n = Math.floor(n);
    const cost = n * CORES.perCore;
    if (!(n > 0) || this.data.gold < cost) return false;
    this.data.gold -= cost;
    this.data.cores = (this.data.cores || 0) + n;
    this.flush();
    return true;
  }

  // 首通晶核（前七关一次性）：返回发了多少
  grantFirstClear(n) {
    const c = this.data.coreClears || (this.data.coreClears = {});
    if (c[n] !== undefined) return 0;
    const k = firstClearCores(n);
    if (!k) return 0;
    c[n] = k;
    this.data.cores = (this.data.cores || 0) + k;
    this.flush();
    return k;
  }

  // 元素研修（D16，config/study.js）：买下一阶，金币不够 / 满阶返回 false
  buyStudy(el, costs, maxTier) {
    const s = this.data.study || (this.data.study = {});
    const tier = s[el] || 0;
    if (tier >= maxTier) return false;
    const cost = costs[tier];
    if (this.data.gold < cost) return false;
    this.data.gold -= cost;
    s[el] = tier + 1;
    this.flush();
    return true;
  }

  // 元素碎片（ES-FARM-01）
  shards(el) {
    return Math.floor((this.data.shards && this.data.shards[el]) || 0);
  }

  addShards(got) {
    const s = this.data.shards || (this.data.shards = {});
    for (const [el, n] of Object.entries(got)) if (n > 0) s[el] = (s[el] || 0) + n;
    this.markDirty();
  }

  // 花碎片（重洗元素核心）；不够就不扣、返回 false
  spendShards(el, n) {
    if (this.shards(el) < n) return false;
    this.data.shards[el] = this.shards(el) - n;
    this.markDirty();
    return true;
  }

  // T-015 研修下一步（config/study.js studyNext）：普通升级或突破。未开放 / 演出未就绪 / 金币、材料或碎片不够 → 什么都不扣。
  // 返回 { ok, step, reason }
  studyStep(el) {
    const step = studyNext(this, el);
    if (!step.enabled) return { ok: false, step, reason: step.reason || '未开放' };
    const mat = this.data.materials || (this.data.materials = { essence: 0, crystal: 0, heart: 0 });
    const c = step.cost;
    if ((c.gold || 0) > this.data.gold) return { ok: false, step, reason: '金币不够' };
    for (const m of ['essence', 'crystal', 'heart']) if ((c[m] || 0) > (mat[m] || 0)) return { ok: false, step, reason: '材料不够' };
    if ((c.shard || 0) > this.shards(el)) return { ok: false, step, reason: '碎片不够' };
    if (c.shard) this.data.shards[el] = this.shards(el) - c.shard;
    this.data.gold -= c.gold || 0;
    for (const m of ['essence', 'crystal', 'heart']) mat[m] = (mat[m] || 0) - (c[m] || 0);
    if (step.kind === 'break') {
      const b = this.data.studyBreak || (this.data.studyBreak = {});
      b[el] = (b[el] || 0) + 1;
    } else {
      const s = this.data.study || (this.data.study = {});
      s[el] = step.level;
    }
    this.flush();
    return { ok: true, step };
  }

  ownsChar(id) {
    return (this.data.characters || []).includes(id);
  }

  // 招募价格（没折扣用过 = 首次价）
  charPrice() {
    return this.data.charFirstUsed ? CORES.charPrice : CORES.charFirstPrice;
  }

  // 招募：晶核不够时 convert = true 按差额凝炼（同一次确认，两种余额都写清楚）。返回 { ok, price, gold, cores, need }
  buyChar(id, convert = false) {
    if (this.ownsChar(id)) return { ok: false, owned: true };
    const price = this.charPrice();
    const need = Math.max(0, price - this.cores);
    const gold = need * CORES.perCore;
    if (need > 0 && (!convert || this.data.gold < gold)) return { ok: false, price, need, gold };
    this.data.gold -= gold;
    this.data.cores = (this.data.cores || 0) + need - price;
    (this.data.characters || (this.data.characters = [])).push(id);
    this.data.charFirstUsed = true;
    this.flush();
    return { ok: true, price, gold, cores: price };
  }

  // ---- 关卡进度 ----
  get unlocked() {
    return this.data.unlocked || 1;
  }

  best(n) {
    return this.data.best[n] || null;
  }

  // 记录一局成绩（通关或失败都记最好存活时间 / 击杀）；通关解锁下一关。返回是否首次通关
  // stars：这一局拿到的星数（ES-STAR-01，config/stages.js starsOf），记最高
  record(n, { time, kills, cleared, stars = 0 }) {
    const b = this.data.best[n] || { time: 0, kills: 0, cleared: false };
    b.stars = Math.max(b.stars ?? (b.cleared ? 1 : 0), stars);
    const first = cleared && !b.cleared;
    b.time = Math.max(b.time, Math.floor(time));
    b.kills = Math.max(b.kills, kills);
    b.cleared = b.cleared || !!cleared;
    this.data.best[n] = b;
    if (cleared) this.data.unlocked = Math.max(this.unlocked, n + 1);
    this.flush();
    return first;
  }

  setLast(stage, main) {
    this.data.lastStage = stage;
    this.data.lastMain = main;
    this.markDirty();
  }

  // 整份换掉（ES-CLOUD-01 换成账号里的进度；data = null → 新档）。keep：这几项留本机现在的
  replace(data, keep = []) {
    const old = this.data;
    this.data = migrate(data);
    for (const k of keep) if (old[k] !== undefined) this.data[k] = old[k]; else delete this.data[k];
    this.flush();
  }

  // ---- 进行中的一局（继续游戏）----
  /**
   * 觉醒出现时间统计（设计指导 §2 选择节奏 3：先统计首次觉醒出现时间和通关前没见过觉醒的比例，再决定是否把预选前移）。
   * 每局一条 { id, main, stage, victory, time, awakenAt }（awakenAt = 第一次刷出觉醒卡的局内秒数，没见过为 null），
   * 同一局（复活后再结束）按 id 覆盖，只留最近 STATS_KEEP 局。
   * @module M08
   * @feature ES-FORM-02.a
   * @owner Claude（主要开发者，直接推 main）
   * @status REVIEW
   * @contract 只追加统计，不影响进度 / 金币；旧存档没有 stats 字段时按空处理
   * @depends —
   * @verify tools/test/check-ledger.mjs（awakenStats）
   * @evidence pending
   * @completed pending
   */
  recordRunStats(entry) {
    const list = this.data.runStats || (this.data.runStats = []);
    const i = list.findIndex((x) => x.id === entry.id);
    if (i >= 0) list[i] = entry;
    else list.push(entry);
    while (list.length > STATS_KEEP) list.shift();
    this.markDirty();
  }

  // 汇总：局数、通关数、首次觉醒的中位时间、通关前没见过觉醒的比例
  awakenSummary() {
    const list = this.data.runStats || [];
    const seen = list.filter((x) => x.awakenAt !== null && x.awakenAt !== undefined).map((x) => x.awakenAt).sort((a, b) => a - b);
    const clears = list.filter((x) => x.victory);
    return {
      runs: list.length,
      clears: clears.length,
      medianAwakenAt: seen.length ? seen[Math.floor(seen.length / 2)] : null,
      clearsWithoutAwaken: clears.filter((x) => x.awakenAt === null || x.awakenAt === undefined).length,
    };
  }

  get run() {
    return this.data.run || null;
  }

  // snap = null 表示这一局结束了（死亡 / 通关 / 退出）
  setRun(snap, now = false) {
    this.data.run = snap;
    if (now) this.flush();
    else this.markDirty();
  }

  // 又玩了 dt 秒（GameScene 每帧调）：凑满整秒才记，不单独写盘，跟着别的改动一起存
  addPlayed(dt) {
    this.playedPart = (this.playedPart || 0) + dt;
    const n = Math.floor(this.playedPart);
    if (n > 0) { this.playedPart -= n; this.data.played = (this.data.played || 0) + n; }
  }

  markDirty() {
    if (this.dirty) return;
    this.dirty = true;
    setTimeout(() => this.flush(), 2000);
  }

  flush() {
    this.dirty = false;
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch (e) { /* 忽略 */ }
  }
}

export const Save = new SaveStore();

// 切到后台 / 关闭页面前立刻写盘（安卓 WebView 切后台也会触发 visibilitychange）
try {
  document.addEventListener('visibilitychange', () => { if (document.hidden) Save.flush(); });
  window.addEventListener('pagehide', () => Save.flush());
} catch (e) { /* 非浏览器环境 */ }
