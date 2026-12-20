// 灾变（ES-DIFF-01，设计指导 §12）：主线开局前在主菜单勾选的负面条件。每条加难度点，主线结算金币（存活 + 通关）按点数加成。
// 只作用于主线关卡：独立无尽、训练场不吃灾变；通关、星级、首通晶核照常计算。
// 数值全是 Claude 的试验值（REVIEW），等 Codex 定条目、点数和奖励。
export const CALAMITY = {
  unlockStage: 1,     // 第几关通关后开放
  goldPerPoint: 0.15, // 每点难度：主线结算金币 +15%
};

// spawnMul 刷怪数量倍率 / speedMul 敌人移速倍率 / eliteMul 精英间隔倍率 / choices 升级选项数 / noHeal 无法回复生命
export const CALAMITIES = [
  { id: 'horde', name: '潮涌', desc: '敌人数量 +30%', pts: 1, spawnMul: 1.3 },
  { id: 'swift', name: '疾行', desc: '敌人移速 +15%', pts: 1, speedMul: 1.15 },
  { id: 'elite', name: '精英频出', desc: '精英出现间隔 −35%', pts: 1, eliteMul: 0.65 },
  { id: 'narrow', name: '窄选', desc: '升级只给两个选项', pts: 2, choices: 2 },
  { id: 'noheal', name: '断愈', desc: '无法回复生命（药水、回血、吸取都无效）', pts: 2, noHeal: true },
];

/**
 * 勾选的条目 → 合并后的效果。未知 id（旧版本存的、以后删掉的）忽略。
 * @module M12
 * @feature ES-DIFF-01
 * @owner Claude（主要开发者，直接推 main；数值 Codex）
 * @status REVIEW
 * @contract 只给主线关卡用；同一局开局时定下（进快照），中途改主菜单勾选不影响进行中的一局
 * @depends M05/spawner enemy-manager bosses, M02/UpgradeSystem.choiceCount, M03/player.noHeal, M12/GameScene.settle
 * @verify tools/test/check-calamity.mjs
 * @evidence pending
 * @completed pending
 */
export function calamityOf(ids) {
  const list = (Array.isArray(ids) ? ids : []).map((id) => CALAMITIES.find((c) => c.id === id)).filter(Boolean);
  const out = { ids: list.map((c) => c.id), names: list.map((c) => c.name), pts: 0, spawnMul: 1, speedMul: 1, eliteMul: 1, choices: 3, noHeal: false };
  for (const c of list) {
    out.pts += c.pts;
    if (c.spawnMul) out.spawnMul *= c.spawnMul;
    if (c.speedMul) out.speedMul *= c.speedMul;
    if (c.eliteMul) out.eliteMul *= c.eliteMul;
    if (c.choices) out.choices = Math.min(out.choices, c.choices);
    if (c.noHeal) out.noHeal = true;
  }
  out.goldMul = 1 + out.pts * CALAMITY.goldPerPoint;
  return out;
}

export function calamityOpen(save) {
  return !!save.best(CALAMITY.unlockStage)?.cleared;
}
