/**
 * 每日任务 + 成就（ES-QUEST-01，规则和数值在 config/quests.js）：计数、进度、领奖。
 *   存档 Save.data.quests = { day, n: { 计数 }, got: [已领的每日任务 id / 'all'], days: 做完三件的天数, life: { 长期计数 }, ach: { 成就 id: 领奖时间 } }
 *   - 换到更新的一天才重置（把手机时间往回拨不会多出一天，和每日挑战一样）
 *   - 战斗里的数先记在 QuestTracker 身上，拍快照 / 一局结束 / 保存退出时加进存档（flush 只加没加过的部分，多调几次也不会重复）
 *   - 旧档第一次读：长期击败数用每关最好成绩打底、首领数用通关数打底（肯定打过的那些）
 * @module M08
 * @feature ES-QUEST-01
 * @owner Claude（主要开发者，直接推 main；数值 Codex）
 * @status REVIEW
 * @contract 每件每日任务一天领一次、成就只领一次；没做到不能领；训练场 / 角色试用不计数；同一天所有人任务一样
 * @depends config/quests.js, systems/save, systems/energy.today, systems/daily.of（日期种子）, systems/codex（发现数）, systems/runes（核心）, M13/events
 * @verify tools/test/check-quests.mjs
 * @evidence pending
 * @completed pending
 */
import { DAILY_QUEST, PEAKS, ACHIEVEMENTS } from '../config/quests.js';
import { RUNE_ELEMENTS } from '../config/runes.js';
import { THEMES } from '../config/stages.js';
import { Codex } from './codex.js';
import { Daily } from './daily.js';
import { Energy } from './energy.js';
import { Runes } from './runes.js';
import { Save } from './save.js';

const POLL = 0.5;
const bump = (o, k, v) => { o[k] = PEAKS.includes(k) ? Math.max(o[k] || 0, v) : (o[k] || 0) + v; };

export const Quests = {
  data() {
    const d = Save.data;
    if (!d.quests || typeof d.quests !== 'object') {
      const best = Object.values(d.best || {});
      d.quests = { day: '', n: {}, got: [], days: 0, life: { kills: best.reduce((a, b) => a + (b.kills || 0), 0), bosses: best.filter((b) => b.cleared).length }, ach: {} };
    }
    const q = d.quests, day = Energy.today();
    if (day > q.day) Object.assign(q, { day, n: {}, got: [] });
    return q;
  },

  open() { return Daily.open(Save); },

  // 这一天的三件：按日期种子每栏抽一件
  tasksOf(day) {
    let s = Daily.of(day).seed;
    return DAILY_QUEST.pools.map((pool) => { s = Math.imul(s ^ (s >>> 13), 0x5bd1e995) >>> 0; return pool[(s >>> 8) % pool.length]; });
  },
  // [{ …任务, now, done, got }]；extra = 这一局还没进存档的计数
  tasks(extra = null) {
    const q = this.data();
    return this.tasksOf(q.day).map((t) => {
      const v = { [t.key]: q.n[t.key] || 0 };
      if (extra && extra[t.key]) bump(v, t.key, extra[t.key]);
      const now = Math.min(t.need, Math.floor(v[t.key]));
      return { ...t, now, done: now >= t.need, got: q.got.includes(t.id) };
    });
  },
  // 三件都领了、那份额外的还没拿
  get bonus() {
    const q = this.data();
    return { done: this.tasksOf(q.day).every((t) => q.got.includes(t.id)), got: q.got.includes('all') };
  },

  // 一局里的计数加进存档
  add(delta) {
    const q = this.data();
    for (const [k, v] of Object.entries(delta)) if (v > 0) { bump(q.n, k, v); bump(q.life, k, v); }
    Save.markDirty();
  },

  // 领一件每日任务：返回金币数（不能领 = 0）
  claim(id) {
    const t = this.tasks().find((x) => x.id === id);
    if (!t || !t.done || t.got) return 0;
    this.data().got.push(id);
    Save.addGold(DAILY_QUEST.gold);
    Save.flush();
    return DAILY_QUEST.gold;
  },
  // 三件都领完的那份：返回掉的核心 [{ rune, scrap }]（不能领 = null）
  claimBonus() {
    const b = this.bonus, q = this.data();
    if (!b.done || b.got) return null;
    q.got.push('all');
    q.days = (q.days || 0) + 1;
    const n = Math.max(1, Save.unlocked - 1), list = Array.from({ length: DAILY_QUEST.cores }, () => Runes.drop(n, RUNE_ELEMENTS));
    Save.flush();
    return list;
  },

  // 成就要看的数，全从存档里算
  facts() {
    const d = Save.data, q = this.data(), done = Object.entries(d.best || {}).filter(([, b]) => b.cleared).map(([n]) => Number(n));
    const main = done.filter((n) => n <= THEMES.length);
    return {
      cleared: main.length ? Math.max(...main) : 0,
      nightmare: done.filter((n) => n > THEMES.length).length,
      stars: Object.values(d.best || {}).reduce((a, b) => a + (b.stars ?? (b.cleared ? 1 : 0)), 0),
      kills: q.life.kills || 0, bosses: q.life.bosses || 0, streak: q.life.streak || 0,
      fusions: Codex.progress('fusions').found, awakens: Codex.progress('routes').found,
      solo: d.soloBest || 0, study: Math.max(0, ...Object.values(d.study || {})),
      orange: Runes.bestTier() >= 5 ? 1 : 0, days: q.days || 0,
    };
  },
  // 能领的排最前，然后没做完的（照原来的顺序），领过的放最后
  achievements() {
    const q = this.data(), x = this.facts();
    const list = ACHIEVEMENTS.map((a) => { const now = Math.min(a.need, Math.floor(a.of(x))); return { ...a, now, done: now >= a.need, got: !!q.ach[a.id] }; });
    const rank = (a) => (a.got ? 2 : a.done ? 0 : 1);
    return list.map((a, i) => [a, i]).sort(([a, i], [b, j]) => rank(a) - rank(b) || i - j).map(([a]) => a);
  },
  claimAch(id) {
    const a = this.achievements().find((x) => x.id === id);
    if (!a || !a.done || a.got) return 0;
    this.data().ach[id] = Date.now();
    Save.addGold(a.gold);
    Save.flush();
    return a.gold;
  },

  // 一次全领：{ gold, runes: [核心] }
  claimAll() {
    let gold = 0;
    for (const t of this.tasks()) gold += this.claim(t.id);
    const runes = (this.claimBonus() || []).map((r) => r.rune);
    for (const a of this.achievements()) gold += this.claimAch(a.id);
    return { gold, runes };
  },

  // 有几样能领（主界面红点）
  ready() {
    if (!this.open()) return 0;
    const b = this.bonus;
    return this.tasks().filter((t) => t.done && !t.got).length + (b.done && !b.got ? 1 : 0) + this.achievements().filter((a) => a.done && !a.got).length;
  },
};

// 一局里的计数
export class QuestTracker {
  constructor(gs) {
    this.gs = gs;
    this.n = {};
    this.t = 0;
    this.told = new Set(Quests.tasks().filter((t) => t.done).map((t) => t.id));
    gs.bus.on('kill', ({ e }) => { this.up('kills'); if (e.elite && !e.extra) this.up('elites'); if (e.boss) this.up('bosses'); });
    gs.bus.on('reaction', () => this.up('reacts'));
    gs.upgrades.onNote = (kind) => { if (kind === 'fusion') this.up('fuse'); else if (kind === 'awaken' || kind === 'spec') this.up('awake'); };
  }

  up(k, v = 1) { bump(this.n, k, v); }

  update(dt) {
    this.up('time', dt);
    this.up('streak', this.gs.bus.bestChain);
    this.t += dt;
    if (this.t < POLL) return;
    this.t = 0;
    if (!Quests.open()) return;
    for (const t of Quests.tasks(this.n)) {
      if (!t.done || this.told.has(t.id)) continue;
      this.told.add(t.id);
      this.gs.onDiscover(`每日任务完成：${t.text}`);
    }
  }

  flush() {
    const n = this.n;
    this.n = {};
    Quests.add(n);
  }
}
