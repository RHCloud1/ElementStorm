// 每周风暴（ES-WEEK-01，试验）：这一周的题（周一的日期 → 种子 → 关卡 / 起始元素 / 两条规则）、个人最佳、分享码、称号。数值在 config/weekly.js。
// 开局走每日挑战那条路：run.daily 里放的是「W + 周一日期」，GameScene 看见 W 开头就用这里的题。
/**
 * @module M12
 * @feature ES-WEEK-01
 * @owner Claude（主要开发者，直接推 main；规则 / 奖励 Codex）
 * @status REVIEW
 * @contract 同一周在任何设备上得到同样的关卡、起始元素、规则和种子；不带核心 / 天赋 / 研修；不耗能量、不能复活、不记主线；
 *           成绩只和同一周、同一版本的比；一周最多算一次通关周数，回拨时钟、旧周续局不再算；分享码认不出、别的周、别的版本都说明原因不收
 * @depends M12/config.weekly, M12/systems.daily（同一条开局路）, M12/config.calamity, M12/GameScene, M12/hub-panels weeklyPanel
 * @verify tools/test/check-weekly.mjs
 * @evidence pending
 * @completed pending
 */
import { WEEKLY, WEEK_RULES, WEEK_TITLES } from '../config/weekly.js';
import { CALAMITIES } from '../config/calamity.js';
import { MAIN_WEAPONS } from '../config/mains.js';
import { Trials } from './trials.js';
import { Save } from './save.js';
import { formatTime } from '../core/math.js';

const pad = (n) => String(n).padStart(2, '0');
const DAY = 864e5, WEEK0 = Date.UTC(2026, 0, 5); // 2026-01-05 是周一：第 0 周

// FNV-1a 32 位（不能用 rand()：不能动本局逻辑随机）
function hash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

// 游戏版本：index.html 里 main.js?v= 后面那串，每次改 JS 都会变
const src = typeof document === 'undefined' ? null : document.querySelector('script[src*="main.js"]');
const VER = ((src && src.getAttribute('src').split('v=')[1]) || 'dev').replace(/\W.*$/, '');
const verNo = (v) => hash(`es-ver:${v}`) % 1296;

// 谁的成绩好：正数 = a 好
export const rate = (a, b) => (a.cleared ? 1 : 0) - (b.cleared ? 1 : 0) || a.kills - b.kills || b.time - a.time;

export const Weekly = {
  ver: VER,
  on: () => Trials.picked().includes('week'),
  is: (key) => typeof key === 'string' && key[0] === 'W',
  // 这一局叫什么（每日 / 每周共用一条路，写字的地方都问这里）
  label: (key) => (Weekly.is(key) ? '每周风暴' : '每日挑战'),

  // 这一周的键：W + 周一的本地日期
  key(ms = Date.now()) {
    const d = new Date(ms), m = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7), 12);
    return `W${m.getFullYear()}-${pad(m.getMonth() + 1)}-${pad(m.getDate())}`;
  },
  // 第几周（分享码里用）
  no(key) {
    const [y, m, d] = key.slice(1).split('-').map(Number);
    return Math.round((Date.UTC(y, m - 1, d) - WEEK0) / (7 * DAY));
  },
  // 还有几天换题（周一换）
  left(ms) { return 7 - ((new Date(ms).getDay() + 6) % 7); },

  // 这一周的题：{ key, week, seed, stage, main, rule, calamity: [id] }
  of(key) {
    const seed = hash(`es-week:${key}`);
    let s = seed;
    const next = () => { s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 >>> 0; return s >>> 4; };
    const pick = (list) => list[next() % list.length];
    return { key, week: true, seed, stage: pick(WEEKLY.stages), main: pick(MAIN_WEAPONS).id, rule: pick(WEEK_RULES), calamity: [pick(CALAMITIES).id] };
  },

  // 规则一落到这一局（各系统都建好以后；续局也要走一遍，遗物由快照恢复）
  apply(gs, resume) {
    const r = gs.daily.rule;
    if (r.wet) gs.enemies.allWet = true;
    if (r.charge) gs.storm.gainMul = r.charge;
    if (r.elites) gs.bosses.moreElites = r.elites;
    if (r.relic && !resume) gs.relics.add(r.relic);
  },

  data() { return Save.data.weekly || (Save.data.weekly = { key: '', ver: VER, best: null, wins: 0, last: '', plays: 0, pals: [], worn: false }); },
  // 这一周的记录：换到更新的一周、换了版本，最好成绩和好友重新来（通关周数、称号留着）；比记录还旧的周只给看、不记
  record(key) {
    const d = this.data();
    if (key < d.key) return { ...d, key, best: null, pals: [] };
    if (d.key !== key || d.ver !== VER) { Object.assign(d, { ver: VER, best: null, pals: [], plays: d.key === key ? d.plays : 0, key }); Save.markDirty(); }
    return d;
  },
  // 结算页写的本周最佳（没通关时这一局还没记进去，先拿来比一下）
  peek(key, run) {
    const now = { cleared: !!run.victory, kills: run.kills || 0, time: Math.floor(run.time) }, d = Save.data.weekly, old = d && d.key === key && d.ver === VER ? d.best : null;
    return old && rate(old, now) > 0 ? old : now;
  },
  text: (r) => `${r.cleared ? '通关' : '没通关'} · ${r.kills} 只 · ${formatTime(r.time)}`,

  // 一局结束。返回的样子和 Daily.settle 一样（不给金币）
  settle(key, run, nowKey = this.key()) {
    const now = { cleared: !!run.victory, kills: run.kills || 0, time: Math.floor(run.time) }, out = { week: true, gold: 0, first: false, cleared: now.cleared, best: now, better: false };
    if (key > nowKey) return out; // 将来的周（改过时钟）：不记
    const d = this.record(key), old = d.best;
    out.better = !old || rate(now, old) > 0;
    if (out.better) d.best = now;
    d.plays = (d.plays || 0) + 1;
    out.best = d.best;
    const last = Save.data.weekly.last || '';
    if (now.cleared && key > last) { const n = this.titleOf(); Object.assign(Save.data.weekly, { wins: (Save.data.weekly.wins || 0) + 1, last: key }); if (this.titleOf() !== n) out.title = this.titleOf(); }
    Save.markDirty();
    return out;
  },

  // ---- 称号 ----
  titleOf() { const n = this.data().wins || 0, t = WEEK_TITLES.filter(([k]) => n >= k).pop(); return t ? t[1] : null; },
  title() { const d = Save.data.weekly; return d && d.worn && this.on() ? this.titleOf() : null; },
  wear(on) { this.data().worn = !!on && !!this.titleOf(); if (this.data().worn && Save.data.night) Save.data.night.worn = false; Save.markDirty(); return this.data().worn; },

  // ---- 分享码：ES-XXXX-XXXX-XXXX = 第几周 + 版本 + 通没通关 + 几只 + 几秒 + 两位校验。只防抄错，不防作弊 ----
  code(key, r, ver = VER) {
    const n = (((this.no(key) * 1296 + verNo(ver)) * 2 + (r.cleared ? 1 : 0)) * 100000 + Math.min(99999, r.kills)) * 4096 + Math.min(4095, r.time);
    const s = (n.toString(36).padStart(10, '0') + (hash(`es-code:${n}`) % 1296).toString(36).padStart(2, '0')).toUpperCase();
    return `ES-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
  },
  read(text) {
    const m = /(?:^|[^0-9A-Z])(?:ES[-\s]*)([0-9A-Z]{4})[-\s]*([0-9A-Z]{4})[-\s]*([0-9A-Z]{4})(?![0-9A-Z])/.exec(` ${String(text || '').toUpperCase()}`);
    if (!m) return null;
    const s = (m[1] + m[2] + m[3]).toLowerCase(), n = parseInt(s.slice(0, 10), 36);
    if ((hash(`es-code:${n}`) % 1296).toString(36).padStart(2, '0') !== s.slice(10)) return null;
    let v = Math.floor(n / 4096);
    const time = n % 4096, kills = v % 100000;
    v = Math.floor(v / 100000);
    const cleared = v % 2 === 1;
    v = Math.floor(v / 2);
    return { week: Math.floor(v / 1296), ver: v % 1296, cleared, kills, time };
  },
  // 收下好友的码。返回 { ok, message }
  addPal(key, text) {
    const r = this.read(text), d = this.record(key), w = this.no(key);
    if (!r) return { ok: false, message: '没认出来，检查一下有没有抄错' };
    if (r.week !== w) return { ok: false, message: r.week < w ? '这是以前那一周的，题目不一样' : '这是下一周的，还没开始' };
    if (r.ver !== verNo(VER)) return { ok: false, message: '两个人的游戏版本不一样，不能比' };
    const p = { cleared: r.cleared, kills: r.kills, time: r.time };
    if (!d.pals.some((q) => rate(p, q) === 0)) d.pals = [p, ...d.pals].slice(0, WEEKLY.pals);
    Save.markDirty();
    return { ok: true, message: !d.best ? '记下了，去打一局比比' : rate(p, d.best) > 0 ? '好友领先' : rate(p, d.best) < 0 ? '你领先' : '一模一样' };
  },
};
