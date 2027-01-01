// 元素图鉴（ES-CODEX-01）：永久记录在 Save.data.codex（{ 分类: { id: 第一次发现的时间戳 } }），本局追踪器 CodexTracker 负责发现。
//   反应 / 怪物：监听战斗事件总线（reaction、kill；怪物在击杀时记）；
//   融合 / 形态 / 印记 / 遗物：每 POLL 秒看一眼构筑（不用往融合、觉醒、遗物代码里插调用）。
// 本局新发现列在 tracker.found（结算战报「新发现」），HUD 飘一行提示（gs.onDiscover）。
/**
 * @module M11
 * @feature ES-CODEX-01
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 每个条目只在第一次发现时记一次并提示；未发现条目只显示元素提示；形态印记按 FORM_MARKS 计数达标点亮；存档持久
 * @depends M13/events（reaction / kill）, M08/Save.codex（ES-SAVE-02）, M01/config.codex
 * @verify tools/test/check-meta.mjs（codex）
 * @evidence pending
 * @completed pending
 */
import { Save } from './save.js';
import { CODEX_CATS, REACTION_HINT, FORM_MARKS } from '../config/codex.js';
import { REACTIONS, ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { PAIRS } from '../config/fusions.js';
import { routesOf } from '../config/mains.js';
import { SPECS, AWAKEN_B } from '../config/specs.js';
import { ENEMIES } from '../config/enemies.js';
import { TENACITY, eliteTenacity } from '../config/bosses.js';
import { RELICS } from '../config/relics.js';

const POLL = 0.5;
const elName = (el) => (ELEMENTS[el] || MAIN_ELEMENTS[el] || { name: el }).name;
// 怪物的韧性（ES-TOUGH-01）写成一句话
const tenacityText = (e) => {
  const n = e.boss ? TENACITY.boss.tenacity : e.tenacity || 0;
  return `韧性 ${n}：${n ? `吸力、冻结、眩晕、减速、击退都少 ${n}%` : '吸得动、冻得久、推得远'}${e.boss ? '' : `（精英 ${eliteTenacity(e)}）`}`;
};

export const Codex = {
  data() {
    const d = Save.data;
    if (!d.codex || typeof d.codex !== 'object') d.codex = {};
    for (const c of [...CODEX_CATS.map((x) => x.id), 'marks']) if (!d.codex[c]) d.codex[c] = {};
    return d.codex;
  },
  has(cat, id) {
    return !!this.data()[cat][id];
  },
  // 返回是否是第一次发现
  discover(cat, id) {
    const c = this.data()[cat];
    if (!c || c[id]) return false;
    c[id] = Date.now();
    Save.markDirty();
    return true;
  },

  // 图鉴界面用：分类下的全部条目 { id, name, found, hint, sub }
  entries(cat) {
    if (cat === 'reactions') {
      return Object.entries(REACTIONS).map(([id, r]) => ({ id, name: r.name, found: this.has(cat, id), hint: REACTION_HINT[id] || '' }));
    }
    if (cat === 'fusions') {
      return PAIRS.filter((p) => !p.reserved).map((p) => ({
        id: p.key, name: p.name, found: this.has(cat, p.key), hint: p.els.map(elName).join(' + ') + (p.hint ? ` · ${p.hint}` : ''),
      }));
    }
    if (cat === 'routes') {
      const out = [];
      const marks = Object.entries(FORM_MARKS);
      for (const id of Object.keys(SPECS)) { // 每个技能两种觉醒（ES-MAIN-01）
        for (const c of [SPECS[id], AWAKEN_B[id]]) {
          const m = marks.find(([, x]) => x.spec === c.key);
          out.push({
            id: c.key, name: c.name, found: this.has(cat, c.key) || (!!c.from && this.has(cat, c.from)), hint: `${elName(c.el)} · 觉醒`,
            sub: m ? `印记「${m[1].name}」：${this.has('marks', m[0]) ? '已点亮' : m[1].desc}` : null,
          });
        }
      }
      return out;
    }
    if (cat === 'enemies') {
      return Object.entries(ENEMIES).filter(([id, e]) => !e.trial || this.has(cat, id) || (Save.data.trials || []).includes(e.trial)).map(([id, e]) => ({ id, name: e.name, found: this.has(cat, id), hint: e.boss ? 'Boss' : '', sub: this.has(cat, id) ? tenacityText(e) : null }));
    }
    if (cat === 'relics') {
      return Object.entries(RELICS).filter(([id, r]) => !r.trial || this.has(cat, id) || (Save.data.trials || []).includes(r.trial)).map(([id, r]) => ({ id, name: r.name, found: this.has(cat, id), hint: '遗物', sub: this.has(cat, id) ? r.desc : null }));
    }
    return [];
  },

  progress(cat) {
    const list = this.entries(cat);
    return { found: list.filter((x) => x.found).length, total: list.length };
  },
};

// 本局追踪
export class CodexTracker {
  constructor(gs) {
    this.gs = gs;
    this.found = [];   // 本局新发现 [{ cat, id, name }]
    this.t = 0;
    const bus = gs.bus;
    this.offs = [
      bus.on('reaction', (ev) => this.hit('reactions', ev.id, REACTIONS[ev.id] ? REACTIONS[ev.id].name : ev.id)),
      bus.on('kill', (ev) => { const id = ev.e.typeId; if (id && ENEMIES[id]) this.hit('enemies', id, ENEMIES[id].name); }),
    ];
  }

  hit(cat, id, name) {
    if (this.gs.trial) return; // 训练场 / 角色试用不记图鉴（反应和击杀走事件，以前漏了）
    if (!Codex.discover(cat, id)) return;
    this.found.push({ cat, id, name });
    if (this.gs.onDiscover) this.gs.onDiscover(`图鉴新发现：${name}`);
  }

  update(dt) {
    this.t -= dt;
    if (this.t > 0) return;
    this.t = POLL;
    const gs = this.gs;
    for (const inst of gs.weapons.owned.values()) {
      if (inst.spec && !inst.spec.active) {
        this.hit('routes', inst.spec.key, `觉醒 ${inst.spec.name}`);
        const m = Object.entries(FORM_MARKS).find(([, x]) => x.spec === inst.spec.key);
        if (m && (inst[m[1].stat] || 0) >= m[1].need) this.hit('marks', m[0], `觉醒印记 ${m[1].name}`);
      }
      if (inst.fusion && inst.fusion.key && (inst.fused || inst.fusion.result === inst.id)) this.hit('fusions', inst.fusion.key, inst.fusion.name);
      if (inst.route && inst.awaken > 0) {
        if (!Codex.has('routes', inst.route)) {
          const r = routesOf(inst.id).find((x) => x.id === inst.route);
          this.hit('routes', inst.route, r ? `形态 ${r.tiers[0].name}` : inst.route);
        }
        const mark = FORM_MARKS[inst.route];
        if (mark && inst.id === mark.weapon && (inst[mark.stat] || 0) >= mark.need) this.hit('marks', inst.route, `形态印记 ${mark.name}`);
      }
    }
    if (gs.relics) for (const id of gs.relics.owned) this.hit('relics', id, RELICS[id].name);
  }

  destroy() {
    for (const off of this.offs) off();
  }
}
