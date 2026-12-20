// 每日挑战（ES-MODE-01）：今天的配置（日期 → 种子 → 关卡 / 起始元素 / 灾变）和当天记录。数值在 config/daily.js。
/**
 * @module M12
 * @feature ES-MODE-01.daily
 * @owner Claude（主要开发者，直接推 main；规则 / 奖励 Codex）
 * @status REVIEW
 * @contract 同一个日期键在任何设备上得到同样的关卡、起始元素、灾变和种子；当天第一次通关发一次奖励，换一天记录重置；
 *           续局用快照里开局那天的键（跨零点也按开局那天算）
 * @depends M12/config.daily, M12/config.calamity, M01/config.mains MAIN_WEAPONS, M09/Save.data.daily
 * @verify tools/test/check-daily.mjs
 * @evidence pending
 * @completed pending
 */
import { DAILY } from '../config/daily.js';
import { CALAMITIES } from '../config/calamity.js';
import { MAIN_WEAPONS } from '../config/mains.js';

const pad = (n) => String(n).padStart(2, '0');

// FNV-1a 32 位（不能用 rand()：不能动本局逻辑随机）
function hash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

export const Daily = {
  // 本地日期键 YYYY-MM-DD（补零，字符串比较就是日期先后）
  key(ms = Date.now()) {
    const d = new Date(ms);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  },

  open(save) {
    return !!save.best(DAILY.unlockStage)?.cleared;
  },

  // 这一天的配置：{ key, seed, stage, main, calamity: [id] }
  of(key) {
    const seed = hash(`es-daily:${key}`);
    let s = seed;
    const next = () => { s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 >>> 0; return s; };
    const stage = DAILY.stages[next() % DAILY.stages.length];
    const main = MAIN_WEAPONS[next() % MAIN_WEAPONS.length].id;
    const pool = CALAMITIES.map((c) => c.id);
    const calamity = [];
    while (calamity.length < DAILY.calamities && pool.length) calamity.push(pool.splice(next() % pool.length, 1)[0]);
    return { key, seed, stage, main, calamity: CALAMITIES.filter((c) => calamity.includes(c.id)).map((c) => c.id) };
  },

  // 当天记录（换一天重置；读一个比记录还旧的键返回空记录、不覆盖）
  record(save, key) {
    const r = save.data.daily;
    if (r && r.key === key) return r;
    if (r && r.key > key) return { key, best: 0, cleared: false, claimed: false, plays: 0 };
    return (save.data.daily = { key, best: 0, cleared: false, claimed: false, plays: 0 });
  },

  // 一局结束：记最好成绩，当天第一次通关发奖励。返回 { gold, first, best, cleared }
  settle(save, key, run) {
    const r = this.record(save, key);
    r.plays = (r.plays || 0) + 1;
    r.best = Math.max(r.best || 0, Math.floor(run.time));
    const cleared = !!run.victory;
    let gold = 0;
    if (cleared && !r.claimed) { gold = DAILY.reward; r.claimed = true; save.addGold(gold); }
    if (cleared) r.cleared = true;
    save.markDirty();
    return { gold, first: gold > 0, best: r.best, cleared: r.cleared };
  },
};
