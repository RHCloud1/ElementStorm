// 升级：生成三选一选项、应用玩家的选择、根据被动道具重新计算玩家属性。
import { PASSIVES, PASSIVE_MAX_LEVEL, CHOICE_WEIGHTS, HEAL_FALLBACK } from '../config/upgrades.js';
import { WEAPONS, ELEMENTS, REACTIONS, AWAKENINGS, reactionsBetween } from '../config/elements.js';
import { LIMITS } from '../config/game.js';
import { HEX } from '../config/palette.js';
import { weightedSample } from '../core/math.js';

export class UpgradeSystem {
  constructor(player, weapons) {
    this.player = player;
    this.weapons = weapons;
    this.passives = new Map(); // id -> 等级
  }

  // 新技能能和已有技能触发哪些反应，例如 "可触发 融化 · 蒸发"；没有返回 null
  reactionHint(id) {
    const el = WEAPONS[id].element;
    const names = new Set();
    for (const owned of this.weapons.owned.keys()) {
      for (const r of reactionsBetween(el, WEAPONS[owned].element)) names.add(REACTIONS[r].name);
    }
    return names.size ? `可触发 ${[...names].join(' · ')}` : null;
  }

  // 被动卡片提示：拥有配对技能且尚未觉醒时，提示这个被动能让它觉醒
  awakenHint(passiveId) {
    const wid = PASSIVES[passiveId].pair;
    if (!wid || !this.weapons.has(wid) || this.weapons.isAwakened(wid)) return null;
    return `${WEAPONS[wid].name} 满级可觉醒`;
  }

  // 选项结构：{ kind: 'weapon'|'passive'|'awaken'|'heal', id, level, isNew, name, desc, color, icon, weight, hint? }
  choices(n = 3) {
    const out = [];
    const w = this.weapons;

    // 觉醒：技能满级 + 拥有配对被动
    for (const [id, a] of Object.entries(AWAKENINGS)) {
      if (!w.has(id) || w.isAwakened(id) || w.levelOf(id) < w.maxLevel(id)) continue;
      if (!this.passives.has(a.passive)) continue;
      const el = ELEMENTS[WEAPONS[id].element];
      out.push({
        kind: 'awaken', id, level: 0, isNew: false,
        name: a.name, desc: a.desc, color: el.color, icon: el.name,
        hint: `${WEAPONS[id].name} 觉醒`, weight: CHOICE_WEIGHTS.awaken,
      });
    }

    for (const id of w.availableIds()) {
      const def = WEAPONS[id];
      const el = ELEMENTS[def.element];
      const lv = w.levelOf(id);
      if (lv === 0 && w.owned.size >= LIMITS.weaponSlots) continue;
      if (lv >= w.maxLevel(id)) continue;
      out.push({
        kind: 'weapon', id, level: lv + 1, isNew: lv === 0,
        name: def.name, desc: lv === 0 ? def.desc : def.levels[lv].desc,
        color: el.color, icon: el.name,
        hint: lv === 0 ? this.reactionHint(id) : null,
        weight: lv === 0 ? CHOICE_WEIGHTS.weaponNew : CHOICE_WEIGHTS.weaponUpgrade,
      });
    }

    for (const [id, def] of Object.entries(PASSIVES)) {
      const lv = this.passives.get(id) || 0;
      if (lv === 0 && this.passives.size >= LIMITS.passiveSlots) continue;
      if (lv >= PASSIVE_MAX_LEVEL) continue;
      out.push({
        kind: 'passive', id, level: lv + 1, isNew: lv === 0,
        name: def.name, desc: def.levelDesc(lv + 1),
        color: def.color, icon: def.name[0],
        hint: lv === 0 ? this.awakenHint(id) : null,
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
    } else if (choice.kind === 'awaken') {
      this.weapons.awaken(choice.id);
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
