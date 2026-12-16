# T-072 升级与结算数据核对（ui-data-audit.mjs，只输出、不改规则）

> 由 `tools/test/ui-data-audit.mjs` 生成（CI run 49860615443）。只输出、没改规则和文案。

## 1 九元素技能相邻等级

| 技能 | 等级 | 真实变化 | 旧文案 | 文案写的伤害 | 实际伤害变化 | 差异 |
|---|---|---|---|---|---|---|
| 烈焰喷射 | 1→2 | damage 6→8，length 190→205，half 0.45→0.48 | 伤害 +33%，喷得更远 | +33% | +33% |  |
| 烈焰喷射 | 2→3 | damage 8→9，tick 0.2→0.18，length 205→222，half 0.48→0.52 | 伤害 +12%，结算更快，火焰更宽 | +12% | +13% | **不一致** |
| 烈焰喷射 | 3→4 | damage 9→11，length 222→240，half 0.52→0.55 | 伤害 +22%，喷得更远、更宽 | +22% | +22% |  |
| 烈焰喷射 | 4→5 | damage 11→13，tick 0.18→0.16，length 240→262，half 0.55→0.6 | 伤害 +18%，结算更快，火焰大幅加长 | +18% | +18% |  |
| 潮汐环 | 1→2 | damage 10→13，cooldown 2.6→2.4，radius 200→215，knockback 200→210 | 伤害 +3，范围扩大 | +3 | +3 |  |
| 潮汐环 | 2→3 | damage 13→15，cooldown 2.4→2.2，radius 215→230，waves 1→2，knockback 210→220 | 水波 +1 | — | — |  |
| 潮汐环 | 3→4 | damage 15→19，cooldown 2.2→2，radius 230→250，knockback 220→240 | 伤害 +4，范围扩大，冷却缩短 | +4 | +4 |  |
| 潮汐环 | 4→5 | damage 19→24，cooldown 2→1.8，radius 250→270，waves 2→3，knockback 240→260 | 水波 +1，伤害 +5 | +5 | +5 |  |
| 霜棱环 | 1→2 | damage 18→23，count 2→3 | 冰锥 +1，伤害 +5 | +5 | +5 |  |
| 霜棱环 | 2→3 | damage 23→26，orbit 95→110，spin 2.8→3.1 | 伤害 +3，环绕半径扩大、转得更快 | +3 | +3 |  |
| 霜棱环 | 3→4 | damage 26→33，count 3→4 | 冰锥 +1，伤害 +7 | +7 | +7 |  |
| 霜棱环 | 4→5 | damage 33→40，count 4→5，orbit 110→125，spin 3.1→3.4 | 冰锥 +1，被冰锥打中会短暂冻结 | — | — |  |
| 连锁闪电 | 1→2 | damage 23→28，cooldown 1.15→0.95，targets 3→4 | 伤害 +5，弹跳 +1 | +5 | +5 |  |
| 连锁闪电 | 2→3 | damage 28→32，cooldown 0.95→0.88，targets 4→5 | 弹跳 +1，冷却缩短 | — | — |  |
| 连锁闪电 | 3→4 | damage 32→39，cooldown 0.88→0.8，targets 5→6 | 伤害 +6，弹跳 +1 | +6 | +7 | **不一致** |
| 连锁闪电 | 4→5 | damage 39→48，cooldown 0.8→0.72，targets 6→7，chains 1→2 | 同时释放 2 道闪电，弹跳 +1 | — | — |  |
| 旋风 | 1→2 | damage 8→10，cooldown 2.4→2.2，push 200→210 | 冷却缩短 | — | — |  |
| 旋风 | 2→3 | damage 10→12，count 1→2，radius 44→46，life 2→2.1，push 210→220 | 龙卷风 +1（扇形推出） | — | — |  |
| 旋风 | 3→4 | damage 12→14，cooldown 2.2→2，radius 46→56，life 2.1→2.4，push 220→250 | 龙卷风变大，吹得更远 | — | — |  |
| 旋风 | 4→5 | damage 14→18，cooldown 2→1.8，radius 56→64，life 2.4→2.6，push 250→320 | 龙卷风更大，把周围的敌人远远吹开 | — | — |  |
| 岩盾 | 1→2 | dr 0.12→0.16，pulse 4→3.8，damage 20→24，radius 75→78 | 碰撞伤害 -16%，伤害 +4 | +4 | +4 |  |
| 岩盾 | 2→3 | dr 0.16→0.2，pulse 3.8→3.6，waves 1→2，damage 24→27，radius 78→82 | 震地变成两段（第二段更大），碰撞伤害 -20% | — | — |  |
| 岩盾 | 3→4 | dr 0.2→0.25，pulse 3.6→3.4，damage 27→31，radius 82→86 | 碰撞伤害 -25%，伤害 +4，震得更频繁 | +4 | +4 |  |
| 岩盾 | 4→5 | dr 0.25→0.3，pulse 3.4→3.2，waves 2→3，damage 31→36，radius 86→90 | 满级：震地三段一圈比一圈大，碰撞伤害 -30% | — | — |  |
| 毒沼路径 | 1→2 | damage 8→10，radius 30→34，duration 2.5→3 | 伤害 +2，毒沼更宽、持续更久 | +2 | +2 |  |
| 毒沼路径 | 2→3 | damage 10→13，radius 34→38，duration 3→3.5 | 伤害 +2，毒沼更宽、持续更久 | +2 | +3 | **不一致** |
| 毒沼路径 | 3→4 | damage 13→17，radius 38→44，duration 3.5→4 | 伤害 +3，毒沼更宽、持续更久 | +3 | +4 | **不一致** |
| 毒沼路径 | 4→5 | damage 17→21，radius 44→52，duration 4→5 | 伤害 +3，毒沼大幅加宽、持续 5 秒 | +3 | +4 | **不一致** |
| 激光 | 1→2 | dps 64→85，range 300→320，width 1→1.1 | 伤害 +30%，射程 +20 | +30% | +33% | **不一致** |
| 激光 | 2→3 | dps 85→104，range 320→340，width 1.1→1.25 | 伤害 +23%，射程 +20 | +23% | +22% | **不一致** |
| 激光 | 3→4 | dps 104→130，range 340→360，width 1.25→1.35 | 伤害 +25%，射程 +20 | +25% | +25% |  |
| 激光 | 4→5 | dps 130→169，range 360→390，width 1.35→1.6 | 专注：对同一目标持续照射伤害越来越高；射程 +30 | — | — |  |
| 虚空 | 1→2 | damage 12→15，cooldown 0.9→0.8，radius 40→46，life 2.8→3，pull 28→65 | 黑洞更大，吸力增强 | — | — |  |
| 虚空 | 2→3 | damage 15→18，radius 46→52，life 3→3.2，pull 65→122 | 黑洞更大，吸力增强 | — | — |  |
| 虚空 | 3→4 | damage 18→22，cooldown 0.8→0.7，radius 52→58，life 3.2→3.4，pull 122→210 | 黑洞更大，吸力增强，持续更久 | — | — |  |
| 虚空 | 4→5 | damage 22→28，radius 58→64，life 3.4→3.8，pull 210→250 | 完全黑洞：几乎停在敌群里，把周围的怪完全吸住直到消失，最后坍缩重创 | — | — |  |

文案和实际伤害不一致：烈焰喷射 Lv2→3（写 +12%，实际 +13%）；连锁闪电 Lv3→4（写 +6，实际 +7）；毒沼路径 Lv2→3（写 +2，实际 +3）；毒沼路径 Lv3→4（写 +3，实际 +4）；毒沼路径 Lv4→5（写 +3，实际 +4）；激光 Lv1→2（写 +30%，实际 +33%）；激光 Lv2→3（写 +23%，实际 +22%）。

## 2 八个被动每级

| 被动 | 等级 | 文案 | 实际增量（相对上一级） |
|---|---|---|---|
| 元素之力 | 1 | 所有伤害 +10% | damageMul +0.1 |
| 元素之力 | 2 | 所有伤害 +20% | damageMul +0.1 |
| 元素之力 | 3 | 所有伤害 +30% | damageMul +0.1 |
| 元素之力 | 4 | 所有伤害 +40% | damageMul +0.1 |
| 元素之力 | 5 | 所有伤害 +50% | damageMul +0.1 |
| 生命水晶 | 1 | 最大生命 +20，每秒回复 0.3 | maxHp +20，regen +0.3 |
| 生命水晶 | 2 | 最大生命 +40，每秒回复 0.6 | maxHp +20，regen +0.3 |
| 生命水晶 | 3 | 最大生命 +60，每秒回复 0.9 | maxHp +20，regen +0.3 |
| 生命水晶 | 4 | 最大生命 +80，每秒回复 1.2 | maxHp +20，regen +0.3 |
| 生命水晶 | 5 | 最大生命 +100，每秒回复 1.5 | maxHp +20，regen +0.3 |
| 轻灵之靴 | 1 | 移动速度 +8% | moveSpeed +16 |
| 轻灵之靴 | 2 | 移动速度 +16% | moveSpeed +16 |
| 轻灵之靴 | 3 | 移动速度 +24% | moveSpeed +16 |
| 轻灵之靴 | 4 | 移动速度 +32% | moveSpeed +16 |
| 轻灵之靴 | 5 | 移动速度 +40% | moveSpeed +16 |
| 咏唱加速 | 1 | 技能冷却 -8% | cooldownMul -0.08 |
| 咏唱加速 | 2 | 技能冷却 -16% | cooldownMul -0.08 |
| 咏唱加速 | 3 | 技能冷却 -24% | cooldownMul -0.08 |
| 咏唱加速 | 4 | 技能冷却 -32% | cooldownMul -0.08 |
| 咏唱加速 | 5 | 技能冷却 -40% | cooldownMul -0.08 |
| 法术范围 | 1 | 技能范围 +10% | areaMul +0.1 |
| 法术范围 | 2 | 技能范围 +20% | areaMul +0.1 |
| 法术范围 | 3 | 技能范围 +30% | areaMul +0.1 |
| 法术范围 | 4 | 技能范围 +40% | areaMul +0.1 |
| 法术范围 | 5 | 技能范围 +50% | areaMul +0.1 |
| 多重施法 | 1 | 投射物数量 +1（受各技能上限限制） | — |
| 多重施法 | 2 | 多重技能伤害再 +4%（最多 +8%） | multicastDamage +0.04 |
| 多重施法 | 3 | 投射物数量 +1（受各技能上限限制） | projectileBonus +1 |
| 多重施法 | 4 | 多重技能伤害再 +4%（最多 +8%） | multicastDamage +0.04 |
| 多重施法 | 5 | 投射物数量 +1（受各技能上限限制） | projectileBonus +1 |
| 幸运星 | 1 | 暴击率 +5%，经验获取 +5% | critChance +0.05，xpMul +0.05 |
| 幸运星 | 2 | 暴击率 +10%，经验获取 +10% | critChance +0.05，xpMul +0.05 |
| 幸运星 | 3 | 暴击率 +15%，经验获取 +15% | critChance +0.05，xpMul +0.05 |
| 幸运星 | 4 | 暴击率 +20%，经验获取 +20% | critChance +0.05，xpMul +0.05 |
| 幸运星 | 5 | 暴击率 +25%，经验获取 +25% | critChance +0.05，xpMul +0.05 |
| 磁石 | 1 | 拾取范围 +25% | pickupRadius +25 |
| 磁石 | 2 | 拾取范围 +50% | pickupRadius +25 |
| 磁石 | 3 | 拾取范围 +75% | pickupRadius +25 |
| 磁石 | 4 | 拾取范围 +100% | pickupRadius +25 |
| 磁石 | 5 | 拾取范围 +125% | pickupRadius +25 |

## 3 融合配方图标（36 组）

缺图标：无。

| 配方 | 键 | 主体 | 合成技能 | 图标 |
|---|---|---|---|---|
| 火焰旋风 | fire+wind | tornado | — | solo |
| 雷暴旋风 | thunder+wind | tornado | — | atlas#9 |
| 暴风雨 | water+wind | tornado | tempest | atlas#10 |
| 暴雪旋风 | ice+wind | tornado | — | atlas#11 |
| 疾风射线 | light+wind | laser | — | atlas#12 |
| 真空射线 | light+void | laser | vacuum | atlas#13 |
| 冰链 | ice+thunder | chain | — | atlas#0 |
| 雷霆风暴 | thunder+water | chain | storm | atlas#14 |
| 炎链 | fire+thunder | chain | — | atlas#15 |
| 闪电束 | light+thunder | laser | — | atlas#4 |
| 冥焰喷射 | fire+void | flame | — | atlas#16 |
| 极寒奇点 | ice+void | voidorb | — | atlas#2 |
| 虚空雷链 | thunder+void | chain | — | atlas#17 |
| 深渊潮汐 | void+water | nova | — | atlas#18 |
| 虚空龙卷 | void+wind | tornado | — | atlas#19 |
| 陨火 | earth+fire | flame | meteor | atlas#6 |
| 泥石流 | earth+water | nova | mudslide | atlas#20 |
| 腐炎喷射 | fire+poison | flame | — | atlas#21 |
| 冰潮环 | ice+water | orbit | — | atlas#22 |
| 冻土 | earth+ice | guard | — | atlas#5 |
| 冰火两重天 | fire+ice | flame | — | atlas#23 |
| 冷冻光束 | ice+light | laser | — | atlas#24 |
| 沸腾潮汐 | fire+water | nova | — | atlas#25 |
| 高压水炮 | light+water | laser | — | atlas#26 |
| 灼热射线 | fire+light | laser | — | atlas#27 |
| 瘴气旋风 | poison+wind | tornado | — | atlas#28 |
| 蚀潮 | poison+water | nova | — | atlas#3 |
| 毒雷网 | poison+thunder | chain | toxnet | atlas#29 |
| 毒冰棱 | ice+poison | orbit | — | atlas#8 |
| 腐蚀岩盾 | earth+poison | guard | — | atlas#1 |
| 蚀骨射线 | light+poison | laser | — | atlas#30 |
| 蚀魂毒沼 | poison+void | trail | — | atlas#31 |
| 沙尘暴 | earth+wind | tornado | sandstorm | atlas#32 |
| 雷岩柱 | earth+thunder | chain | rodpillar | atlas#7 |
| 磐石射线 | earth+light | laser | — | atlas#33 |
| 重力震地 | earth+void | guard | — | atlas#34 |

## 4 局面与上限

- 上限（config/upgrades.js RUN_CAPS）：闯关 {"slots":4,"elements":6,"specs":1,"actives":1,"fusions":3}；无尽 {"slots":8,"elements":8,"specs":2,"actives":1,"fusions":4}。
- **闯关**：开局 在场 0/4、累计元素 0/6、专精 0/1、融合 0/3；烈焰喷射专精会放弃 7 种融合（火焰旋风、炎链、冥焰喷射、陨火、腐炎喷射、冰火两重天、沸腾潮汐）。
  - 在场满（4/4）：在场已满：两个满级技能融合可腾出一格，再学新元素；候选 spec、passive·新、weapon
  - 累计满（7/6）：累计元素已满：融合腾出格子也不再出新元素（起始技能另算）；候选 passive·新、weapon、spec
- **无尽**：开局 在场 0/8、累计元素 0/8、专精 0/2、融合 0/4；烈焰喷射专精会放弃 7 种融合（火焰旋风、炎链、冥焰喷射、陨火、腐炎喷射、冰火两重天、沸腾潮汐）。
  - 在场满（7/8）：起始 激光另算，不占在场格和累计元素；候选 weapon、spec、weapon
  - 累计满（7/8）：起始 激光另算，不占在场格和累计元素；候选 weapon、spec、weapon

## 5 结算样例（拾取 / 已到账 / 待领 / 钱包）

### 首通转无尽

| 步骤 | 本局金币（含待领） | 已到账 | 待领金币 | 钱包 | 复活价 |
|---|---|---|---|---|---|
| 拾取 37 金（主线中） | 37 | 37 | 0 | 1037 | — |
| 首通结算（通关奖励已到账） | 37 | 37 | 0 | 1178 | — |
| 续战 5 分钟 | 187 | 37 | 150 | 1178 | — |
| 死亡（结算页） | 187 | 37 | 150 | 1178 | — |
| 离开结算页（入账） | — | — | — | 1328 | — |

### 无尽两次复活

| 步骤 | 本局金币（含待领） | 已到账 | 待领金币 | 钱包 | 复活价 |
|---|---|---|---|---|---|
| 无尽 2 分钟 | 45 | 0 | 45 | 5000 | — |
| 第 1 次死亡 | 45 | 0 | 45 | 5000 | 100 |
| 第 1 次复活后 | 45 | 0 | 45 | 4900 | — |
| 第 2 次死亡 | 75 | 0 | 75 | 4900 | 200 |
| 第 2 次复活后 | 75 | 0 | 75 | 4700 | — |
| 第 3 次死亡（不能再复活） | 110 | 0 | 110 | 4700 | — |
| 离开结算页（入账） | — | — | — | 4810 | — |

### 钱包不够、待领够

| 步骤 | 本局金币（含待领） | 已到账 | 待领金币 | 钱包 | 复活价 |
|---|---|---|---|---|---|
| 死亡：钱包 0、待领够复活 | 350 | 0 | 350 | 0 | 100（复活失败，没扣） |
| 离开结算页（入账） | — | — | — | 350 | — |

