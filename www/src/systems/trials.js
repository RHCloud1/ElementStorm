// 试验玩法的开关（ES-TRIAL-01，列表在 config/trials.js）。用法：开局 run.trials = Trials.begin(存档里的那一局)；战斗里 Trials.on(run, 'pace')。
/**
 * @module M08
 * @feature ES-TRIAL-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 默认全关；正式版没有入口也不生效；开局时定下、进快照，旧快照没有 = 没有试验；每日挑战不带；
 *           快捷配置（T-132）只改下一局的选择，自己调过的那套先存着（Save.data.trialsBefore），两个快捷配置来回换不会盖掉它
 * @depends M01/config.trials, M08/Save.data.trials, M08/run-save, M12/GameScene.create, M12/hub-panels trialsPanel
 * @verify tools/test/check-trials.mjs
 * @evidence pending
 * @completed pending
 */
import { TRIALS, TRIAL_PRESETS } from '../config/trials.js';
import { DEBUG_PANEL } from '../config/game.js';
import { Save } from './save.js';

export const Trials = {
  // 设置里打开的（下一局用）
  picked() {
    const list = Save.data.trials;
    if (!DEBUG_PANEL || !Array.isArray(list)) return [];
    const on = list.filter((id) => TRIALS[id] && TRIALS[id].ready);
    return on.filter((id, i) => !on.some((k, j) => j > i && (TRIALS[id].not || []).includes(k))); // 不能一起开的（一页全开会撞上）：留后开的那个
  },

  // 这一局带哪几样：续局用开局时的；fixed = 每周风暴大家都带的那几样
  begin(resume, plain, fixed) {
    const list = resume ? (resume.run && resume.run.trials) || [] : fixed || (plain ? [] : this.picked());
    return list.length ? list.slice() : undefined;
  },

  on(run, id) {
    return !!(run && run.trials && run.trials.includes(id));
  },

  // 融合说明：这一局开着的试验改了它，就把那一句接在后面；写成 '=…' 的整句换掉（config/fusions.js trialDesc）
  desc(run, pair) {
    const add = Object.entries(pair.trialDesc || {}).filter(([id]) => this.on(run, id)).map(([, s]) => s), whole = add.find((s) => s[0] === '=');
    return whole ? whole.slice(1) : pair.desc + add.join('');
  },

  toggle(id) {
    const on = new Set(this.picked());
    if (on.has(id)) on.delete(id); else { on.add(id); for (const k of TRIALS[id].not || []) on.delete(k); } // not：不能一起开的
    Save.data.trials = [...on];
    Save.markDirty();
    return on.has(id);
  },

  // 现在正好是哪个快捷配置；自己调过的 = null
  preset() {
    const on = this.picked();
    return Object.keys(TRIAL_PRESETS).find((k) => { const ids = TRIAL_PRESETS[k].ids; return ids.length === on.length && ids.every((id) => on.includes(id)); }) || null;
  },

  // 换成 ids 会打开哪几样、关掉哪几样
  diff(ids) {
    const on = this.picked();
    return { add: ids.filter((id) => !on.includes(id)), drop: on.filter((id) => !ids.includes(id)) };
  },

  use(key) {
    const p = TRIAL_PRESETS[key];
    if (!p) return false;
    if (!this.preset()) Save.data.trialsBefore = this.picked(); // 只存自己调过的，快捷配置之间来回换不盖掉
    Save.data.trials = p.ids.slice();
    Save.markDirty();
    return true;
  },

  // 换快捷配置以前自己调的那套；没有 = null
  before() {
    const b = Save.data.trialsBefore;
    return DEBUG_PANEL && Array.isArray(b) ? b.filter((id) => TRIALS[id] && TRIALS[id].ready) : null;
  },

  restore() {
    const b = this.before();
    if (!b) return false;
    Save.data.trials = b;
    Save.data.trialsBefore = null;
    Save.markDirty();
    return true;
  },
};
