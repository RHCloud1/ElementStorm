// 角色履历和专长（V3.1 第 09 章「熟练度记录用这个角色做对的事」；试验玩法 feats，系统 systems/feats.js）。数值 REVIEW。
//   每个角色一件拿手的事，攒够 need 次 = 练成：开局多一段出场动作（只是画面）。
//   side：练成以后可以换的侧向变化（同强度、换一种用法）。大纲说先拿磁环试，别的角色等看过再定。
export const FEATS = {
  wanderer: { name: '百家', desc: '一局带 5 种以上元素通关', unit: '局', need: 3, els: 5 },
  thunderwalker: { name: '借势', desc: '超载的时候打死精英或首领', unit: '只', need: 20 },
  frostknight: { name: '补甲', desc: '霜甲被打光后 3 秒内又拿到一层', unit: '次', need: 40, within: 3 },
  abyssal: { name: '搏命', desc: '生命不到一半时打死精英或首领', unit: '只', need: 20, below: 0.5 },
  magnetar: {
    name: '穿行', desc: '过载加速时从子弹旁边擦过去，没有挨打', unit: '颗', need: 60, near: 85, gone: 150,
    side: { name: '存劲', desc: '吃满 40 枚不马上加速，先存着；按主角按钮时才放出来，持续时间多一半', mul: 1.5 },
  },
};
