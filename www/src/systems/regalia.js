// 元素圣器的收藏、换装和一局里的收益（ES-REGALIA-01，列表在 config/regalia.js）。
//   局外  Regalia.sync() 按已解锁的起手元素补发 → Regalia.worn(角色, 起手) 现在用哪件 → Regalia.wear(角色, 元素) 换上
//   开局  run.regalia = Regalia.begin(快照, 试验开没开, 角色, 起手)：记在这一局里，之后换装、关开关都不影响
/**
 * @module M08
 * @feature ES-REGALIA-01
 * @owner Claude（设计 Codex 大纲第 9 章，T-159 / T-160）
 * @status REVIEW
 * @contract 试验 regalia 默认关，关着时不写存档、不改任何一局；基础件按元素补发，重复登录、同步、换设备都不会多发；收藏全账号共享，每个角色各记各的选择；
 *           没选过 = 跟着起手走，选的那件不在收藏里 = 退回起手那件，再没有就用第一件；换起手不会悄悄换掉已经选好的圣器；
 *           旧快照没有 regalia = 按钮跟着起手（老规则打完）；每日、每周、试炼、训练场不带圣器；
 *           元素伤害加成按这一下属于哪种元素只算一次（融合取两个元素的平均，和研修一样）；不占技能格、不进融合材料、不解锁同系领域
 * @depends config/regalia.js, config/mains.js, M08/Save.data.regalia, M08/Trials, M06/ActiveSkills.setMain, M03/WeaponBase.studyMul
 * @verify tools/test/check-regalia.mjs
 * @evidence pending
 * @completed pending
 */
import { REGALIA, REGALIA_IDS, REGALIA_BONUS } from '../config/regalia.js';
import { MAIN_WEAPONS, mainDef, isMainUnlocked } from '../config/mains.js';
import { Save } from './save.js';
import { Trials } from './trials.js';

export const Regalia = {
  live: null, // 这一局带的那件（元素）；null = 没带

  // 试验打开了没有（局外的入口和页面看这个）
  get on() { return Trials.picked().includes('regalia'); },

  data() {
    const d = Save.data.regalia;
    if (!d || typeof d !== 'object') return (Save.data.regalia = { own: [], by: {} });
    if (!Array.isArray(d.own)) d.own = [];
    if (!d.by || typeof d.by !== 'object') d.by = {};
    return d;
  },

  // 按已解锁的起手元素补发，返回这次新给的
  sync() {
    const d = this.data(), had = new Set(d.own);
    const got = MAIN_WEAPONS.filter((m) => REGALIA[m.el] && !had.has(m.el) && isMainUnlocked(m, Save)).map((m) => m.el);
    if (got.length) { d.own = [...d.own, ...got]; Save.markDirty(); }
    return got;
  },

  owned(el) { return !!REGALIA[el] && this.data().own.includes(el); },

  // 这个角色现在用哪件
  worn(char, main) {
    const d = this.data(), pick = d.by[char], own = (el) => this.owned(el);
    if (own(pick)) return pick;
    const same = (mainDef(main) || {}).el;
    return own(same) ? same : REGALIA_IDS.find(own) || same || 'light';
  },

  // 换上；没有的换不了
  wear(char, el) {
    if (!char || !this.owned(el)) return false;
    this.data().by[char] = el;
    Save.markDirty();
    return true;
  },

  // ---- 一局里 ----
  begin(resume, on, char, main) {
    if (on && !resume) this.sync();
    const el = resume ? (resume.run && resume.run.regalia) || null : on ? this.worn(char, main) : null;
    this.live = REGALIA[el] ? el : null;
    return this.live || undefined;
  },

  // 按钮取自哪个起手技能；没带圣器 = 起手自己
  skill(run, main) { return run && REGALIA[run.regalia] ? REGALIA[run.regalia].skill : main; },

  // 技能伤害加成：融合技能取两个元素的平均
  dmg(els) { return this.live ? (els.filter((el) => el === this.live).length / els.length) * REGALIA_BONUS.dmg : 0; },

  // 按钮冷却倍数：起手和圣器同系才有
  cd(el, main) { return el && (mainDef(main) || {}).el === el ? 1 - REGALIA_BONUS.cd : 1; },
};
