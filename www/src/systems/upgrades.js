// 升级：生成三选一选项、应用玩家的选择、根据被动道具重新计算玩家属性。
// 选项种类：元素技能（新/升级）、激光升级、属性被动（新/升级）、融合、全满时的回血药水。
// 属性被动不限数量；元素技能（用户 12-12）：起始技能 + 最多 6 个其他元素（两两融合成 3 个组合技，一局最多学 7 个）。
// 起始技能（weapons.starter）不能融合（既不当主体也不当材料），满级后出两档"觉醒"卡（config/mains.js awaken）。
import { PASSIVES, PASSIVE_MAX_LEVEL, CHOICE_WEIGHTS, HEAL_FALLBACK } from '../config/upgrades.js';
import { WEAPONS } from '../config/weapons.js';
import { PAIRS, FUSION_WEIGHT, elementOfSkill } from '../config/fusions.js';
import { ELEMENTS, MAIN_ELEMENTS, REACTIONS, reactionsBetween } from '../config/elements.js';
import { LIMITS } from '../config/game.js';
import { HEX } from '../config/palette.js';
import { alternatives, pathFor } from '../config/forms.js';
import { mainDef, MAX_SKILLS } from '../config/mains.js';
import { weightedSample } from '../core/math.js';

export class UpgradeSystem {
  constructor(player, weapons) {
    this.player = player;
    this.weapons = weapons;
    this.passives = new Map(); // 被动 id -> 等级
  }

  // 新元素技能能和已有技能触发哪些反应，例如 "可触发 融化 · 蒸发"；没有返回 null
  reactionHint(id) {
    const el = WEAPONS[id].element;
    if (!el) return null;
    const names = new Set();
    for (const owned of this.weapons.owned.values()) {
      const other = owned.fused || owned.def.element;
      if (other) for (const r of reactionsBetween(el, other)) names.add(REACTIONS[r].name);
    }
    return names.size ? `可触发 ${[...names].join(' · ')}` : null;
  }

  // 已占用的元素技能名额（不含起始技能）：被消耗的元素 + 手上的非合成技能（融合主体算 1，它吸收的材料在 consumed 里）
  usedSlots() {
    const w = this.weapons;
    let n = w.consumed.size;
    for (const inst of w.owned.values()) if (inst.id !== w.starter && !inst.locked) n++;
    return n;
  }

  // 起始技能的觉醒卡（满级后依次两档）
  awakenChoice(out) {
    const w = this.weapons;
    const inst = w.starter && w.owned.get(w.starter);
    const m = inst && mainDef(w.starter);
    if (!m || !m.awaken || inst.level < w.maxLevel(inst.id) || inst.awaken >= m.awaken.length) return;
    // @feature ES-FORM-01.b @module M02 @owner Codex @status REVIEW @verify check-forms
    const route = inst.route || 'original';
    const cfg = pathFor(m, route)[inst.awaken];
    const elc = ELEMENTS[m.el] || MAIN_ELEMENTS[m.el];
    const card = {
      route, kind: 'awaken', id: inst.id, tier: inst.awaken + 1, awaken: cfg, level: 0, isNew: false,
      name: `${inst.def.name} · ${cfg.name}`, desc: cfg.desc, color: elc.color, icon: elc.name,
      hint: `起始技能专属觉醒 ${inst.awaken + 1}/${m.awaken.length}`,
      weight: FUSION_WEIGHT,
    };
    if (!inst.awaken && alternatives[m.id]) {
      const alt = alternatives[m.id][0];
      const earth = m.id === 'guard';
      const branches = [
        { ...card, name: (earth ? '守' : '攻') + ' · ' + cfg.name, hint: '二觉 · ' + m.awaken[1].name },
        { ...card, route: 'alternate', awaken: alt, name: (earth ? '攻' : '守') + ' · ' + alt.name,
          desc: alt.desc, hint: '二觉 · ' + alternatives[m.id][1].name },
      ];
      out.push({ ...card, branches, name: inst.def.name + ' · 选形态',
        desc: branches.map(b => b.name).join('   /   '), hint: '点开比较，本局锁定' });
    } else out.push(card);
  }

  // 正在学习（没升满）的元素技能数量
  learningCount() {
    const w = this.weapons;
    let n = 0;
    for (const inst of w.owned.values()) if (!inst.def.main && inst.level < w.maxLevel(inst.id)) n++;
    return n;
  }

  // 融合候选：PAIRS 里每组（非预留）——主体技能满级未融合 + 另一元素的技能满级未融合 → 一张卡（主体升级、材料被消耗）
  fusionChoices(out) {
    const w = this.weapons;
    const maxedByEl = new Map(); // 元素 -> 满级且未融合的技能实例
    for (const inst of w.owned.values()) {
      if (inst.id === w.starter) continue; // 起始技能不能融合
      if (!inst.fused && !inst.locked && inst.level >= w.maxLevel(inst.id)) maxedByEl.set(elementOfSkill(inst.def), inst);
    }
    for (const pair of PAIRS) {
      if (pair.reserved) continue;
      const host = w.owned.get(pair.host);
      if (!host || host.fused || host.locked || host.id === w.starter) continue;
      // 主体也要满级（光不再是"万能主体"，用户 12-12：光变普通元素）
      if (host.level < w.maxLevel(host.id)) continue;
      const matEl = pair.els.find((el) => el !== elementOfSkill(host.def));
      const mat = maxedByEl.get(matEl);
      if (!mat || mat === host) continue;
      out.push({
        kind: 'fusion', id: host.id, material: mat.id, fusion: pair, level: 0, isNew: false,
        name: pair.name, desc: pair.desc, color: (ELEMENTS[matEl] || MAIN_ELEMENTS[matEl]).color, icon: (ELEMENTS[matEl] || MAIN_ELEMENTS[matEl]).name,
        hint: pair.result ? `${host.def.name} + ${mat.def.name} 合成新技能` : `${host.def.name} 吸收 ${mat.def.name}（消耗，效果并入）`,
        weight: FUSION_WEIGHT,
      });
    }
  }

  // 选项结构：{ kind: 'weapon'|'passive'|'fusion'|'heal', id, material?, fusion?, level, isNew, name, desc, color, icon, weight, hint? }
  choices(n = 3) {
    const out = [];
    const w = this.weapons;
    this.fusionChoices(out);
    this.awakenChoice(out);
    const full = this.usedSlots() >= MAX_SKILLS;

    for (const id of w.availableIds()) {
      const def = WEAPONS[id];
      const lv = w.levelOf(id);
      // 新元素技能：名额满了不再刷出；被融合吸收的元素不再刷出（光 / 暗也是普通元素，可以学）
      if (lv === 0 && (full || w.consumed.has(elementOfSkill(def)))) continue;
      if (lv >= w.maxLevel(id)) continue;
      out.push({
        kind: 'weapon', id, level: lv + 1, isNew: lv === 0,
        name: def.name, desc: lv === 0 ? def.desc : def.levels[lv].desc,
        color: def.element ? ELEMENTS[def.element].color : MAIN_ELEMENTS[def.mainElement].color, icon: def.icon,
        hint: lv === 0 ? this.reactionHint(id) : null,
        weight: lv === 0 ? CHOICE_WEIGHTS.weaponNew : CHOICE_WEIGHTS.weaponUpgrade,
      });
    }

    for (const [id, def] of Object.entries(PASSIVES)) {
      const lv = this.passives.get(id) || 0;
      if (lv >= PASSIVE_MAX_LEVEL) continue;
      out.push({
        kind: 'passive', id, level: lv + 1, isNew: lv === 0,
        name: def.name, desc: def.levelDesc(lv + 1),
        color: def.color, icon: def.name[0],
        weight: lv === 0 ? CHOICE_WEIGHTS.passiveNew : CHOICE_WEIGHTS.passiveUpgrade,
      });
    }

    const picked = weightedSample(out, n);
    if (picked.length === 0) {
      picked.push({
        kind: 'heal', id: 'heal', level: 0, isNew: false,
        name: '生命药水', desc: `回复 ${HEAL_FALLBACK * 100}% 生命`,
        color: HEX.hp, icon: '药',
      });
    }
    return picked;
  }

  apply(choice) {
    if (choice.kind === 'weapon') {
      this.weapons.add(choice.id);
    } else if (choice.kind === 'fusion') {
      this.weapons.fuse(choice.id, choice.material, choice.fusion);
    } else if (choice.kind === 'awaken') {
      const inst = this.weapons.owned.get(choice.id);
      const m = mainDef(choice.id);
      const route = choice.route || 'original';
      if (!inst || !m || this.weapons.starter !== choice.id || inst.level < this.weapons.maxLevel(choice.id)
        || choice.tier !== inst.awaken + 1 || !['original', 'alternate'].includes(route)
        || (inst.awaken && route !== (inst.route || 'original'))) return false;
      const cfg = pathFor(m, route)?.[inst.awaken];
      if (!cfg) return false;
      inst.route = route;
      inst.awakenWith(cfg);
    } else if (choice.kind === 'passive') {
      this.passives.set(choice.id, (this.passives.get(choice.id) || 0) + 1);
      this.recalcPlayer();
    } else if (choice.kind === 'heal') {
      this.player.heal(this.player.stats.maxHp * HEAL_FALLBACK);
    }
  }

  recalcPlayer() {
    const mods = [];
    for (const [id, lv] of this.passives) {
      const def = PASSIVES[id];
      mods.push((s) => def.apply(s, lv));
    }
    this.player.recalc(mods);
  }
}
