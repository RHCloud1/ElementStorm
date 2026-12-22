# T-101 · T-083 后融合属性继承审计（2026-12-23，Claude）

只报告，没改数值。基线：`demo` 分支 67610a2（main + 火焰修复 + 退潮 + 实验场）。入口：`tools/test/fusion-audit.mjs`（CI 手动跑 `only=fusion-audit`，确定性读数，不涉及种子）。两个材料都是 5 级，用真实融合卡融合。

## 结论

- 36 组融合：先学哪个材料、存档续局前后，运行时取值都一致，没有发现丢属性或重复套用。
- 差异来自同一个机制：T-083 的新表只给单独技能，融合后读旧表。涉及光、电、暗、土、风五个主体。火、水、冰、毒主体没有差异；8 组合成新技能用自己的表。

## 逐项建议（待 Codex / 负责人定）

| 项目 | 单独 → 融合 | 影响配方 | 性质 | 建议 |
|---|---|---|---|---|
| 暗：百分比上限 | 最多 3 倍基础 → 没有上限 | 极寒奇点 | 疑似遗漏，且被重复放大：每跳 2% 最大生命还会乘融合 ×2.2，首领也没有减免 | **独立配置上限**，并给首领减免，数据见 T-102 |
| 暗：结算间隔 / 范围 / 基础 | 0.6 秒、350、35 → 0.3 秒、420、28 | 极寒奇点 | 旧表整体，配方另设了持续和冷却 | 保留；先解决上限 |
| 电：首次索敌 | 600 → 420 | 冰链、炎链、虚空雷链 | 疑似遗漏：融合后反而够不着原来能打的怪 | 继承 600 |
| 电：跳跃距离 | 220 → 190 | 同上 | 疑似遗漏 | 继承 220；炎链每跳会爆炸，改完要复测 |
| 电：间隔和单发 | 0.60 秒 40 → 0.72 秒 48 | 同上 | 每秒伤害相同（66.7），只是手感不同 | 保留 |
| 光：结算间隔 | 0.1 → 0.2 秒 | 疾风、闪电束、冷冻、高压水炮、灼热、蚀骨、磐石 | 伤害按间隔折算，每秒不变；专注两边都有 | 保留（改成 0.1 会让按次触发的效果翻倍） |
| 光：射程 | 440 → 基础 390，融合至少 ×1.3，实际 507；闪电束 858 | 同上 | 有意取舍，融合后更远 | 保留 |
| 土：地刺间隔和单发 | 2.4 秒 27 → 3.2 秒 36 | 冻土、腐蚀岩盾、重力震地 | 每秒伤害相同；冻土和腐蚀岩盾另有间隔缩短，重力震地没有 | 冻土、腐蚀岩盾保留；重力震地可单独考虑 2.4 秒 |
| 风：转向追踪、携带状态 | 有 → 无 | 火焰、雷暴、暴雪、虚空、瘴气旋风 | 追踪疑似遗漏；携带状态可能和配方自带的扩散重复 | 追踪可逐个试；携带状态保留现状 |

## 36 组运行时取值

| 配方 | 名字 | 主体 | 主体纯系有而融合没有的取值（纯系 → 融合） | 融合修正 | 伤害倍率 | 学习顺序一致 | 续局一致 |
|---|---|---|---|---|---|---|---|
| fire+wind | 火焰旋风 | tornado | steer 有 → 无；carryStatus 有 → 无 | {"trailFire":1,"trailMul":0.6,"radiusMul":1.15} | ×3.4 | 是 | 是 |
| thunder+wind | 雷暴旋风 | tornado | steer 有 → 无；carryStatus 有 → 无 | {"countAdd":1} | ×3 | 是 | 是 |
| water+wind | 暴风雨 | tempest（独立技能） | 自己的表：{"damage":26,"interval":0.7,"radius":60,"life":3.4,"pull":0,"push":240} | {} | ×1 | 是 | 是 |
| ice+wind | 暴雪旋风 | tornado | steer 有 → 无；carryStatus 有 → 无 | {"radiusMul":1.2,"airTimeMul":1.8,"lifeMul":1.3,"spreadFreeze":true} | ×3 | 是 | 是 |
| light+wind | 疾风射线 | laser | range 440 → 390；tick 0.1 → 0.2；实际射程 440 → 507 | {"pierceAdd":3,"pullWidth":140,"pathSpread":true,"infuseEvery":0.5,"infuseStun":0.35,"infuseRock":0.5} | ×2.4 | 是 | 是 |
| light+void | 真空射线 | vacuum（独立技能） | 自己的表：{"dps":340,"range":525,"width":2.4,"pierce":0,"ramp":true} | {"pierceAdd":2,"pullToBeam":170,"pullWidth":140,"pathSpread":true,"pctHp":0.005} | ×1 | 是 | 是 |
| ice+thunder | 冰链 | chain | damage 40 → 48；cooldown 0.6 → 0.72；range 600 → 420；bounceRange 220 → 190 | {"chainsAdd":1,"bounceFreeze":0.6} | ×2.6 | 是 | 是 |
| thunder+water | 雷霆风暴 | storm（独立技能） | 自己的表：{"damage":24,"interval":0.3,"radius":230} | {} | ×1 | 是 | 是 |
| fire+thunder | 炎链 | chain | damage 40 → 48；cooldown 0.6 → 0.72；range 600 → 420；bounceRange 220 → 190 | {"targetsAdd":2,"bounceBurst":90,"burstMul":0.7,"boltColor":16742938,"boltCore":16769184} | ×2.4 | 是 | 是 |
| light+thunder | 闪电束 | laser | range 440 → 390；tick 0.1 → 0.2；实际射程 440 → 858 | {"rangeMul":2.2,"beamsAdd":2,"noTrait":true} | ×1.6 | 是 | 是 |
| fire+void | 冥焰喷射 | flame | 没有差异 | {"pctHp":0.004,"lengthMul":1.1} | ×2.2 | 是 | 是 |
| ice+void | 极寒奇点 | voidorb | damage 35 → 28；tick 0.6 → 0.3；range 350 → 420；pctCap 3 → 无 | {"frostHole":true,"lifeOverride":3.2,"cdOverride":0.25,"horizonR":180,"freezeStay":1.1,"absorbR":390,"shatterKnock":240} | ×2.2 | 是 | 是 |
| thunder+void | 虚空雷链 | chain | damage 40 → 48；cooldown 0.6 → 0.72；range 600 → 420；bounceRange 220 → 190 | {"pctHp":0.02,"targetsAdd":1} | ×2.2 | 是 | 是 |
| void+water | 深渊潮汐 | nova | 没有差异 | {"ebb":{"delay":0.2,"time":0.35,"ring":170,"maxMove":120,"mul":0.5,"pct":0.06},"novaSlow":0.4,"novaSlowTime":2} | ×2.2 | 是 | 是 |
| void+wind | 虚空龙卷 | tornado | steer 有 → 无；carryStatus 有 → 无 | {"pull":140,"carry":1,"pctHp":0.01,"radiusMul":1.15} | ×2.4 | 是 | 是 |
| earth+fire | 陨火 | meteor（独立技能） | 自己的表：{"damage":66,"cooldown":1.9,"count":3,"radius":116,"ground":3.5} | {"damageMul":1,"cooldownMul":1.4,"radiusMul":1.15,"countOverride":2,"rain":4,"knockback":300,"stun":0.4} | ×1 | 是 | 是 |
| earth+water | 泥石流 | mudslide（独立技能） | 自己的表：{"damage":52,"cooldown":3.2} | {} | ×1 | 是 | 是 |
| fire+poison | 腐炎喷射 | flame | 没有差异 | {"coneTrail":true,"trailLife":3,"trailTick":0.5,"trailMul":0.6,"angleMul":1.15} | ×1.8 | 是 | 是 |
| ice+water | 冰潮环 | orbit | 没有差异 | {"countAdd":2,"sizeMul":1.2,"knockback":120,"frostNova":2.6,"novaRadius":230} | ×2.2 | 是 | 是 |
| earth+ice | 冻土 | guard | pulse 2.4 → 3.2；damage 27 → 36 | {"quakeRadiusMul":1.12,"pulseMul":0.65,"frostAura":135,"frostSlow":0.4,"quakeChill":1} | ×1.6 | 是 | 是 |
| fire+ice | 冰火两重天 | flame | 没有差异 | {"lengthMul":1.15} | ×1.6 | 是 | 是 |
| ice+light | 冷冻光束 | laser | range 440 → 390；tick 0.1 → 0.2；实际射程 440 → 507 | {"slowTarget":0.6,"noTrait":true,"frozenBonus":1.5,"rangeMul":1.2,"splashRadius":120,"splashMul":0.6,"splashSlow":0.5,"splashTrait":true,"frostRing":true,"freezeOnHit":true,"frostRate":2,"freezeAfter":0.6,"freezeTime":0.8} | ×2.8 | 是 | 是 |
| fire+water | 沸腾潮汐 | nova | 没有差异 | {"radiusMul":1.15,"wavesAdd":1,"boilFx":true} | ×2 | 是 | 是 |
| light+water | 高压水炮 | laser | range 440 → 390；tick 0.1 → 0.2；实际射程 440 → 507 | {"widthMul":1.8,"splashRadius":140,"splashMul":0.4,"splashTrait":true,"splashKnock":120} | ×2.2 | 是 | 是 |
| fire+light | 灼热射线 | laser | range 440 → 390；tick 0.1 → 0.2；实际射程 440 → 507 | {"widthMul":1.3,"burnBonus":1.3,"fireCone":true,"coneLength":170,"coneHalf":0.45,"coneMul":0.4,"coneBurn":0.3,"coneBurnTime":1.5} | ×3.6 | 是 | 是 |
| poison+wind | 瘴气旋风 | tornado | steer 有 → 无；carryStatus 有 → 无 | {"countAdd":1,"radiusMul":1.2} | ×3 | 是 | 是 |
| poison+water | 蚀潮 | nova | 没有差异 | {"tide":true} | ×2 | 是 | 是 |
| poison+thunder | 毒雷网 | toxnet（独立技能） | 自己的表：{"seedDamage":30,"linkDamage":9} | {} | ×1 | 是 | 是 |
| ice+poison | 毒冰棱 | orbit | 没有差异 | {"countAdd":1,"toxMist":true,"bandMul":0.6} | ×2.2 | 是 | 是 |
| earth+poison | 腐蚀岩盾 | guard | pulse 2.4 → 3.2；damage 27 → 36 | {"quakeRadiusMul":1.1,"pulseMul":0.7} | ×2 | 是 | 是 |
| light+poison | 蚀骨射线 | laser | range 440 → 390；tick 0.1 → 0.2；实际射程 440 → 507 | {"toxEvery":0.6,"toxRadius":75,"toxLife":3,"toxMul":0.4,"toxPerStack":0.08} | ×2.2 | 是 | 是 |
| poison+void | 蚀魂毒沼 | trail | 没有差异 | {"pctHp":0.006,"radiusMul":1.2} | ×2 | 是 | 是 |
| earth+wind | 沙尘暴 | sandstorm（独立技能） | 自己的表：{"damage":70,"cooldown":4.2} | {} | ×1 | 是 | 是 |
| earth+thunder | 雷岩柱 | rodpillar（独立技能） | 自己的表：{"raiseDamage":45,"zapDamage":24} | {} | ×1 | 是 | 是 |
| earth+light | 磐石射线 | laser | range 440 → 390；tick 0.1 → 0.2；实际射程 440 → 507 | {"widthMul":1.3,"rockEvery":1,"rockMul":1.5,"rockRadius":75,"rockPush":240} | ×2.4 | 是 | 是 |
| earth+void | 重力震地 | guard | pulse 2.4 → 3.2；damage 27 → 36 | {"pctHp":0.03,"quakeRadiusMul":1.1,"gravSlow":0.45,"gravTime":1.5} | ×2 | 是 | 是 |
