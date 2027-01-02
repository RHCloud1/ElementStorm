// 圣所展陈（V3.1 第 12 章「圣所的成长先体现在可展示的收集架、七地修复图与角色履历」；试验玩法 hall）：只把已经做到的事摆出来，不发奖励、没有领取。
// 七张图各四步：通关、三星、见齐那儿的怪、噩梦通关；每做到一步，那张图亮一分。
/**
 * @module M11
 * @feature ES-HALL-01
 * @owner Claude（主要开发者，直接推 main；设计 Codex 第 12 章）
 * @status REVIEW
 * @contract 只读存档，不写任何东西；每一步都有写得出来的条件；没打开试验时主界面没有入口
 * @depends M08/Save.best, M11/codex, M01/stages seals, M10/research
 * @verify tools/test/check-hall.mjs
 * @evidence pending
 * @completed pending
 */
import { THEMES } from '../config/stages.js';
import { CODEX_CATS } from '../config/codex.js';
import { SEALS } from '../config/seals.js';
import { RESEARCH_ELEMENTS } from '../config/research.js';
import { CHARACTER_IDS } from '../config/characters.js';
import { FEATS } from '../config/feats.js';
import { Save } from './save.js';
import { Codex } from './codex.js';
import { Seals } from './seals.js';
import { Research } from './research.js';
import { Feats } from './feats.js';
import { MapNotes } from './map-notes.js';
import { Trials } from './trials.js';

export const HALL_STATES = ['荒着', '点起一盏灯', '有人回来了', '热闹起来', '修好了'];

export const Hall = {
  on: () => Trials.picked().includes('hall'),

  // 第 i 张图修到哪一步
  region(i) {
    const m = THEMES[i], N = THEMES.length, best = (n) => Save.best(n) || {}, boss = m.bosses[m.bosses.length - 1].id;
    const live = [...m.enemies, boss], met = live.filter((id) => Codex.has('enemies', id)).length;
    let deep = 0;
    for (let k = 1; (i + 1 + k * N) <= Save.unlocked && k < 40; k++) if (best(i + 1 + k * N).cleared) deep = k;
    const steps = [
      { name: '通关一次', done: !!best(i + 1).cleared },
      { name: '拿到三星', done: (best(i + 1).stars || 0) >= 3, more: best(i + 1).cleared ? `现在 ${best(i + 1).stars || 1} 星` : '' },
      { name: '见齐这儿的怪', done: met === live.length, more: `${met} / ${live.length}` },
      { name: '噩梦里通关', done: deep > 0, more: deep ? `最深噩梦 ${deep}` : '' },
    ];
    const n = steps.filter((s) => s.done).length;
    return { i, stage: i + 1, name: m.name, accent: m.accent, open: i + 1 <= Save.unlocked, steps, n, state: HALL_STATES[n], law: MapNotes.law(m), after: steps[0].done ? MapNotes.after(m) : '' };
  },
  regions() { return THEMES.map((_, i) => this.region(i)); },

  // 收集架：每样有几个、一共几个；tab = 点了去图鉴哪一页
  shelf() {
    const rows = CODEX_CATS.map((c) => ({ id: c.id, name: c.name, tab: c.id, ...Codex.progress(c.id) }));
    rows.push({ id: 'seals', name: '刻印', found: Object.keys(SEALS).filter((el) => Seals.known(el)).length, total: Object.keys(SEALS).length });
    rows.push({ id: 'titles', name: '研究称号', tab: 'research', found: RESEARCH_ELEMENTS.filter((el) => Research.level(el) >= 9).length, total: RESEARCH_ELEMENTS.length });
    rows.push({ id: 'feats', name: '角色专长', found: CHARACTER_IDS.filter((id) => FEATS[id] && (Save.data.feats || {})[id] && Feats.done(id)).length, total: CHARACTER_IDS.length });
    return rows;
  },
  total() { const r = this.regions(); return Math.round((r.reduce((a, x) => a + x.n, 0) / (r.length * 4)) * 100); },
};
