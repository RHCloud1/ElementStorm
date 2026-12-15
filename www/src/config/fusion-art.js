// T-031 融合图标映射（Codex docs/art/fusion-01/index.json）：配方 key → www/assets/hud/fusions.png 的帧号（6×6，每格 128）。
// 帧序 = index.json entries 里 frame 不为空的顺序（tools/art/hud_assets.py 按同一顺序打图集）。
// 火焰旋风 fire+wind 不在图集里，用 v3 独立原画 hud-fusion-fire-wind（优先级最高）。缺的配方回退成两个元素图对半拼。
// 只管图标显示，不影响融合判定、倍率和存档。
export const FUSION_ATLAS = { key: 'hud-fusions', cell: 128, cols: 6 };
export const FUSION_SOLO_ART = { 'fire+wind': 'hud-fusion-fire-wind' };
export const FUSION_ART_FRAME = {
  'ice+thunder': 0, // 冰链
  'earth+poison': 1, // 腐蚀岩盾
  'ice+void': 2, // 极寒奇点
  'poison+water': 3, // 蚀潮
  'light+thunder': 4, // 闪电束
  'earth+ice': 5, // 冻土
  'earth+fire': 6, // 陨火
  'earth+thunder': 7, // 雷岩柱
  'ice+poison': 8, // 毒冰棱
  'thunder+wind': 9, // 雷暴旋风
  'water+wind': 10, // 暴风雨
  'ice+wind': 11, // 暴雪旋风
  'light+wind': 12, // 疾风射线
  'light+void': 13, // 真空射线
  'thunder+water': 14, // 雷霆风暴
  'fire+thunder': 15, // 炎链
  'fire+void': 16, // 冥焰喷射
  'thunder+void': 17, // 虚空雷链
  'void+water': 18, // 深渊潮汐
  'void+wind': 19, // 虚空龙卷
  'earth+water': 20, // 泥石流
  'fire+poison': 21, // 腐炎喷射
  'ice+water': 22, // 冰潮环
  'fire+ice': 23, // 冰火两重天
  'ice+light': 24, // 冷冻光束
  'fire+water': 25, // 沸腾潮汐
  'light+water': 26, // 高压水炮
  'fire+light': 27, // 灼热射线
  'poison+wind': 28, // 瘴气旋风
  'poison+thunder': 29, // 毒雷网
  'light+poison': 30, // 蚀骨射线
  'poison+void': 31, // 蚀魂毒沼
  'earth+wind': 32, // 沙尘暴
  'earth+light': 33, // 磐石射线
  'earth+void': 34, // 重力震地
};
