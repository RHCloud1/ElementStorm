// 试验玩法的开关（ES-TRIAL-01，列表在 config/trials.js）。用法：开局 run.trials = Trials.begin(存档里的那一局)；战斗里 Trials.on(run, 'pace')。
/**
 * @module M08
 * @feature ES-TRIAL-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 默认全关；正式版没有入口也不生效；开局时定下、进快照，旧快照没有 = 没有试验；每日挑战不带
 * @depends M01/config.trials, M08/Save.data.trials, M08/run-save, M12/GameScene.create, M12/hub-panels trialsPanel
 * @verify tools/test/check-trials.mjs
 * @evidence pending
 * @completed pending
 */
import { TRIALS } from '../config/trials.js';
import { DEBUG_PANEL } from '../config/game.js';
import { Save } from './save.js';

export const Trials = {
  // 设置里打开的（下一局用）
  picked() {
    const list = Save.data.trials;
    return DEBUG_PANEL && Array.isArray(list) ? list.filter((id) => TRIALS[id] && TRIALS[id].ready) : [];
  },

  // 这一局带哪几样：续局用开局时的；fixed = 每周风暴大家都带的那几样
  begin(resume, plain, fixed) {
    const list = resume ? (resume.run && resume.run.trials) || [] : fixed || (plain ? [] : this.picked());
    return list.length ? list.slice() : undefined;
  },

  on(run, id) {
    return !!(run && run.trials && run.trials.includes(id));
  },

  toggle(id) {
    const on = new Set(this.picked());
    if (on.has(id)) on.delete(id); else on.add(id);
    Save.data.trials = [...on];
    Save.markDirty();
    return on.has(id);
  },
};
