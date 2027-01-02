// 战斗里按住底栏一格看到什么（大纲第 14 章「长按看到等级、来源和下一步」）。这里只整理字，画在 scenes/slot-hold.js
/**
 * @module M02
 * @feature ES-HOLD-01
 * @owner Claude（设计 Codex 第 14 章；外观 Codex）
 * @status REVIEW
 * @contract 只读；下一步只写真做得到的：融合、觉醒名额用完了就说用完；没做出过的融合不写名字；数字和暂停页同一个
 * @depends M02/upgrades.capStatus mainLocked blockedPairs, M02/skill-numbers.nowNumber, M09/codex
 * @verify tools/test/check-slot-hold.mjs
 * @evidence pending
 * @completed pending
 */
import { ELEMENTS, MAIN_ELEMENTS } from '../config/elements.js';
import { PAIRS, elementOfSkill } from '../config/fusions.js';
import { nowNumber } from './skill-numbers.js';
import { Codex } from './codex.js';

const elName = (k) => (ELEMENTS[k] || MAIN_ELEMENTS[k] || { name: '' }).name;

// i = -1 主角技能，0 起是副技能格（顺序和底栏一样）。返回 { title, lines }，没有这一格返回 null
export function slotTip(gs, i) {
  const w = gs.weapons, u = gs.upgrades, main = w.mainInst, st = u.capStatus();
  const inst = i < 0 ? main : [...w.owned.values()].filter((x) => x !== main)[i];
  if (!inst) {
    if (i < 0 || i >= st.slots[1]) return null;
    return st.blocked === 'elements' ? { title: '锁定的格子', lines: [`这一局已经学满 ${st.elements[1]} 种元素，不再出新的`] }
      : { title: '空格', lines: [`升级时可以学新元素，还能再学 ${st.elements[1] - st.elements[0]} 种`] };
  }
  const now = nowNumber(gs, inst), from = inst.fusion ? inst.fusion.els.map(elName).join(' + ') : elName(elementOfSkill(inst.def));
  const title = inst.fusion ? inst.fusion.name : inst.spec ? `${inst.def.name} · ${inst.spec.name}` : inst.def.name;
  const what = inst.fusion ? '融合' : inst.spec ? '已觉醒' : inst.level >= w.maxLevel(inst.id) ? '满级' : `${inst.level} 级`;
  return { title, lines: [`${from} · ${what}${i < 0 ? ' · 主角' : ''}${now ? `　${now.text}` : ''}`, ...nextStep(gs, inst, st)] };
}

function nextStep(gs, inst, st) {
  const w = gs.weapons, u = gs.upgrades, full = (x) => x.level >= w.maxLevel(x.id), free = (x) => !u.mainLocked(x) && !x.fused && !x.fusion && !x.locked && !x.spec;
  if (inst === w.kept) return ['已经融进别的技能，自己还留在场上'];
  if (inst.fusion || inst.spec || !free(inst)) return [inst.spec ? '觉醒过的不能再融合，接着拿被动' : '已经成型，接着拿被动'];
  const canFuse = st.fusions[0] < st.fusions[1], canWake = st.specs[0] < st.specs[1], out = [];
  if (!full(inst)) out.push(`再升 ${w.maxLevel(inst.id) - inst.level} 级满级${canFuse || canWake ? `，满级后可以${[canFuse && '融合', canWake && '觉醒'].filter(Boolean).join('或')}` : ''}`);
  if (canFuse) {
    const mine = elementOfSkill(inst.def), mates = [...w.owned.values()].filter((x) => x !== inst && free(x)).sort((a, b) => b.level - a.level);
    const say = mates.map((x) => {
      const el = elementOfSkill(x.def), p = PAIRS.find((q) => !q.reserved && !u.blockedPairs.has(q.key) && q.els.includes(mine) && q.els.includes(el) && (q.host === inst.id || q.host === x.id));
      return p && `${elName(el)}${full(x) ? '' : `（差 ${w.maxLevel(x.id) - x.level} 级）`}${Codex.has('fusions', p.key) ? ` → ${p.name}` : ''}`;
    }).filter(Boolean).slice(0, 2);
    if (say.length) out.push(`能融合：${say.join('、')}`);
  }
  if (full(inst)) {
    if (canWake) out.push('升级时会出觉醒卡，和融合只能选一样');
    if (!canFuse && !canWake) out.push('这一局的融合和觉醒都用完了');
  }
  return out;
}
