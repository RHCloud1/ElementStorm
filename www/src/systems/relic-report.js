// 遗物这一局真起了多大作用（大纲第 14 章「遗物显示额外触发了几次、实际省了多少冷却；不能准确估算的不显示」）。
// 只写数得出来的：次数、秒数、现在的加成；现在没用上的直说没用上、为什么。画在 PauseScene（点遗物那一行）。
/**
 * @module M12
 * @feature ES-RELIC-03
 * @owner Claude（设计 Codex 第 14 章）
 * @status REVIEW
 * @contract 只读 relics.stats 和当前属性，不改遗物效果；没有小数；次数不进存档，续局写「继续以后」
 * @depends M12/relics, M12/relic-acts, M02/upgrades.capStatus, M05/bosses.extraN
 * @verify tools/test/check-relic-report.mjs
 * @evidence pending
 * @completed pending
 */
import { RELICS } from '../config/relics.js';

const pct = (v) => `${Math.round(v * 100)}%`;
const times = (n, yes, no) => (n > 0 ? yes(n) : no);

const SAY = {
  glass: (gs, d) => `伤害一直多 ${pct(d.dmgAdd)}，最大生命一直少 ${pct(1 - d.hpMul)}`,
  perpetual: (gs, d, s) => times(Math.round(s.sec || 0), (n) => `技能冷却一共缩短了 ${n} 秒`, '还没省下一秒：要多打出元素反应'),
  still: (gs, d, s) => times(Math.round(s.sec || 0), (n) => `一共站着吃到加成 ${n} 秒，现在 +${pct(s.bonus || 0)}`, '还没站定过，没有用上'),
  runner: (gs, d, s) => times(s.bonus || 0, (v) => `现在技能冷却缩短 ${pct(v)}`, '移动速度还没有加成，现在没有用上'),
  crown: (gs, d, s) => times(s.bonus || 0, (v) => `现在空 ${Math.round(v / d.per)} 个名额，伤害 +${pct(v)}`, '名额都满了，现在没有加成'),
  prism: (gs, d, s) => times(s.triggers, (n) => `多附带了 ${n} 次别的元素`, '还没附带过'),
  feast: (gs) => { const c = gs.upgrades.capStatus(); return `融合了 ${c.fusions[0]} 组，最多 ${c.fusions[1]} 组`; },
  vow: (gs) => { const c = gs.upgrades.capStatus(); return `觉醒了 ${c.specs[0]} 个，最多 ${c.specs[1]} 个`; },
  hunter: (gs) => times(gs.bosses.extraN || 0, (n) => `多引来 ${n} 只精英`, '还没多引来精英'),
  blood: (gs, d, s) => times(s.triggers, (n) => `付血多放了 ${n} 次`, '还没付血用过：按钮冷却时再按一下'),
  echo: (gs, d, s) => times(s.triggers, (n) => `自动多放了 ${n} 次`, '还没重放过：按一次主角按钮就有'),
  coat: (gs, d, s) => times(s.triggers, (n) => `放了 ${n} 次，一共麻住 ${s.mobs || 0} 只`, '还没放过：连着打死 100 只才放'),
  nomad: (gs, d, s) => times(gs.encounters ? gs.encounters.count - (s.from || 0) : 0, (n) => `拿到以后来了 ${n} 个祭坛或宝箱`, '拿到以后还没来过'),
  hourglass: (gs, d, s) => times(s.triggers, (n) => `多拿了 ${n} 张卡`, '还没多拿到：每第 4 次才两张都给'),
  parasite: (gs) => (gs.weapons.kept ? '主角技能融合以后照样打满伤害' : '主角技能还没融合，现在只有坏处：其他技能少一成'),
};

// 这一局带的每件遗物：[{ id, name, color, desc, did }]
export function relicReport(gs) {
  const r = gs.relics;
  if (!r) return [];
  const COUNTED = new Set(['perpetual', 'still', 'prism', 'hunter', 'blood', 'echo', 'coat', 'nomad', 'hourglass']);
  return r.owned.map((id) => {
    const d = RELICS[id], did = SAY[id] ? SAY[id](gs, d, r.stats[id] || { triggers: 0 }) : '';
    return { id, name: d.name, color: d.color, desc: d.desc, did: gs.resumeSnap && COUNTED.has(id) && /\d/.test(did) && !/100 只|第 4 次/.test(did) ? `继续以后，${did}` : did };
  });
}
