// 融合：7 个元素技能（火 水 风 电 冰 毒 土）+ 光（激光）+ 暗（虚空）两两组合，36 组全部开放。
// 条件：两个非起始技能都满级，普通升级时统一展示可选配方。
// 结果：主体（host）升级成融合技能；材料技能被**消耗**（移除、不再刷出），它的关键效果做进主体 + 伤害倍数补偿，
//       融合后不比原来两者弱（用户：要消耗，但要在数值和效果上补回来）。
// 通用效果：主体保留自己的攻击方式，命中附带材料的元素、伤害 × dmgMul（默认 2，旋风 2.5）；配色主体为主、材料点缀。
// 用户要求：合成后至少是原来两者之和——材料消耗，靠 dmgMul + mods 把材料的作用补进主体。
// dual：命中时额外施加主体自身元素的特性（例如冰潮环既潮湿又叠寒冷）。
// reserved：不搭 / 还没想好的组合，先预留不开放。result：合成出一个新技能（主体和材料都被吸收）。
// 激光作为副技能时遵循相同满级规则。
// mods：数值调整/专属效果，由各技能类读取（weapon.mod(key, 默认值)），支持的键：
//   laser   rangeMul beamsAdd pierceAdd widthMul slowTarget noTrait pushback frozenBonus
//           splashRadius splashMul splashSlow splashTrait splashKnock freezeAfter freezeTime（目标周围溅射：减速 / 元素 / 击退 / 持续照射冻结）
//           pierceAll（整条线都打） pullToBeam pullWidth（真空射线：把光束两侧的敌人吸到光束上） pullCalm（1 = 沿光束离主角 150 以内的不吸，免得把旁边的怪拽到身上）
//   tornado countAdd radiusMul speedMul pull trailFire(1=沿途留下火焰) airTimeMul(浮空时间倍数) lifeMul(持续时间倍数)
//   nova    wavesAdd radiusMul
//   orbit   countAdd orbitMul sizeMul knockback frostNova(寒潮间隔) novaRadius
//   guard   quakeRadiusMul pulseMul frostAura(冻土半径) frostSlow
//   chain   targetsAdd chainsAdd bounceFreeze bounceBurst burstMul
//   tornado 另有 spreadFreeze（唯一能扩散冻结）
//   aura    radiusMul tickMul ringTrail trailLife trailTick trailMul（旧烈焰领域，已隐藏）
//   flame   angleMul lengthMul tickMul coneTrail trailLife trailTick trailMul（烈焰喷射；腐炎：喷过的地方留燃烧毒沼）
//   voidorb countAdd radiusMul pullMul speedMul lifeMul
//   meteor  damageMul cooldownMul radiusMul countOverride knockback stun（合成技能）

export const FUSION_WEIGHT = 4;    // 非标准候选池的权重，普通三选一由 draft 保留入口
export const FUSION_DMG_MUL = 2;   // 默认融合伤害倍数（各组合可以单独写 dmgMul）

// 每组的补偿思路：材料被消耗 → 把材料的关键效果做进主体（mods）+ 伤害倍数，让融合后 ≥ 原来两者之和
export const PAIRS = [
  // 风（旋风本体伤害低，融合给 ×3）
  { els: ['wind', 'fire'],    host: 'tornado', name: '火焰旋风', desc: '保留原来的旋风，另外再加：燃烧的龙卷风：伤害 +240%、灼烧，沿途留下更烫的火焰地面', mods: { trailFire: 1, trailMul: 0.6, radiusMul: 1.1 }, dmgMul: 3.4 }, // 用户：火旋风削弱一点 4→3.4
  { els: ['wind', 'thunder'], host: 'tornado', name: '雷暴旋风', desc: '保留原来的旋风，另外再加：带电的龙卷风：伤害 +250%，命中放出电弧连锁，数量 +1', mods: { countAdd: 1 }, dmgMul: 3.5 },
  // 暴风雨（用户 12-14：风水做成暴风雨，全图挂潮湿；龙卷风改成范围内随机刷）：合成新技能 tempest（weapons/tempest.js）
  { els: ['wind', 'water'],   host: 'tornado', result: 'tempest', name: '暴风雨', desc: '保留原来的旋风，另外再加：整张地图下起暴风雨：所有敌人一直潮湿（配电最好，配冰能冻住）；身边一大片范围内不停随机刮起龙卷风，卷到的敌人被击飞吹开', mods: {} },
  // 漩涡（用户：水风暴偏弱、不知道有什么用）→ 几乎不动的大漩涡，长时间把一大片怪聚到一起并打湿（配合电的传导 / 范围技能）
  // 12-14 被暴风雨取代（代码保留：tornado.js 的 pull / carry / fling / spawnAhead）
  // { els: ['wind', 'water'],   host: 'tornado', name: '漩涡', desc: '在前方生成几乎不动的巨大漩涡，把一大片敌人吸到一起并打湿（配合电的传导）；被吸住的怪不造成碰撞伤害，漩涡结束时把它们往远处抛出，伤害 ×3', mods: { radiusMul: 1.4, pull: 210, carry: 1, speedMul: 0.25, lifeMul: 1.7, spawnAhead: 240, fling: 1100 }, dmgMul: 3 },
  // 暴雪旋风：唯一能扩散冻结的（spreadFreeze）
  { els: ['wind', 'ice'],     host: 'tornado', name: '暴雪旋风', desc: '保留原来的旋风，另外再加：怪受风暴影响更久（浮空 +80%、持续 +30%），伤害 +280%、叠寒冷冻结；唯一能把冻结扩散出去的', mods: { radiusMul: 1.1, airTimeMul: 1.8, lifeMul: 1.3, spreadFreeze: true }, dmgMul: 3.8 },
  // 光风：疾风射线（12-12 第三版，用户：颜色没问题，效果就是附带攻击特效，旋转的叶子不好看、特效改回原来的）→
  // 去掉旋转风刃（bladeRing 代码保留），回到普通光束外观（风的绿色）；效果 = 本局学过的所有元素效果每 0.5 秒挂给光束上被击中的所有目标，
  // 穿透 +3，光束路径上的灼烧 / 中毒 / 潮湿扩散给被击中的目标，伤害 ×2.4
  // 负责人 12-29：「要不把原本的效果换给疾风射线吧」→ 吸到线上、整条线都打、转向限速、小激光锁瞬移怪都给它；学过的元素照旧挂，但只挂最近的 4 只（以前就是 4 只）。数值 REVIEW
  { els: ['wind', 'light'],   host: 'laser',   name: '疾风射线', desc: '光束带着风：把两侧的敌人吹到光束上，线上的敌人全部受伤；本局学过的所有元素效果每秒两次挂给线上最近的敌人，路径上的状态也扩散过去，伤害 +140%',
    mods: { glide: true, pierceAll: true, pullToBeam: 300, pullWidth: 160, pullCalm: 1, pathSpread: true, infuseEvery: 0.5, infuseMax: 4, infuseStun: 0.35, infuseRock: 0.5 }, dmgMul: 2.4 },
  // 光暗：合成技能 真空射线（光束两侧吸到光束上 + 穿透 + 路径扩散 + 最大生命 0.5%/跳）——补上最后一组，9 个元素两两都能融合
  { els: ['light', 'void'],   host: 'laser', result: 'vacuum', name: '真空射线', desc: '激光和虚空合成紫色真空光束：伤害翻倍、射程更远，两侧的敌人被吸到光束上，线上的敌人全部受伤，路径上的状态扩散，附带最大生命百分比伤害',
    trialDesc: { gulp: '=一道吞光的黑缝：两侧的敌人被吸到线上，伤害先攒着；每 2.4 秒一口气吐成亮白光柱，整条线上的敌人一起挨打。附带最大生命百分比伤害' },
    mods: { glide: true, pierceAll: true, pullToBeam: 300, pullWidth: 160, pullCalm: 1, pathSpread: true, pctHp: 0.005 } }, // pullCalm：负责人 12-27 同意加进正式版。12-29：吸力 170 → 300、两侧 140 → 160（黑洞最强处是 260）；穿透 2 只 → 整条线
  // 电
  { els: ['thunder', 'ice'],   host: 'chain', name: '冰链', desc: '伤害 +160%，每跳必定把敌人冻住一小会儿，同时释放闪电 +1', mods: { chainsAdd: 1, bounceFreeze: 0.6 }, dual: true, dmgMul: 2.6 },
  // 水电：合成新技能 雷霆风暴（用户：类似凯南大招那种围绕自身的雷暴；只借鉴机制）；旧的"水雷链"见下方注释
  { els: ['thunder', 'water'], host: 'chain', result: 'storm', name: '雷霆风暴', desc: '自身周围形成雷暴：范围内敌人持续潮湿（可被风扩散），不停劈向范围内的敌人，连续被劈会眩晕', mods: {} },
  // { els: ['thunder', 'water'], host: 'chain', name: '水雷链', desc: '每跳潮湿敌人（可触发传导），弹跳 +3', mods: { targetsAdd: 3 }, dual: true },
  // 炎链（用户 12-12：火的主要效果就是爆炸，电火电到的就会爆炸）→ 每个被电到的敌人都炸开：半径 60 → 90、爆炸伤害 0.45 → 0.7
  { els: ['thunder', 'fire'],  host: 'chain', name: '炎链', desc: '伤害 +140%，被电到的每个敌人都会爆炸（范围伤害 + 点燃周围），弹跳 +2', mods: { targetsAdd: 2, bounceBurst: 90, burstMul: 0.7, boltColor: 0xff7a1a, boltCore: 0xffe0a0, boltEdge: 0x7a5cff }, dual: true, dmgMul: 2.4 }, // 闪电橙色（用户）
  { els: ['thunder', 'light'], host: 'laser', name: '闪电束', desc: '射程 +60%，同时照射 3 个目标，伤害 +60%', mods: { rangeMul: 1.6, beamsAdd: 2, noTrait: true }, dmgMul: 1.6 },
  // 暗（虚空主武器）：第一版（用户 2026-12-12：组合要完善，不能有落单的技能，先有再改）
  // 暗系融合第二版（用户 12-12：暗的攻击形态不算特别好，融合时以其他元素的形态为主；除了光暗其他暗相关技能都不太好）→
  // 主体换成另一个元素的技能，暗加上最大生命百分比伤害（pctHp，每次命中；精英一半 / Boss 四分之一）+ 一个暗的特点；颜色主体色 + 暗紫点缀
  { els: ['void', 'fire'],    host: 'flame', name: '冥焰喷射', desc: '黑紫色的冥焰：喷射每 10 次命中额外扣掉最大生命的 4%（越厚的怪越疼），火焰更长，伤害 +120%', mods: { pctHp: 0.004, lengthMul: 1.1 }, dmgMul: 2.2 },
  // 旧版暗冰（保留）：{ els: ['void', 'ice'], host: 'orbit', name: '虚空冰棱', desc: '冰锥带着虚空：每两次命中额外扣掉最大生命的 3%，冰锥 +1，伤害 +120%', mods: { pctHp: 0.015, countAdd: 1 }, dmgMul: 2.2 },
  // 暗冰 · 极寒奇点（Codex 首批融合试映 docs/art/fusion-review-01.md T-009，首测值）：保留黑洞聚怪；每轮存在 3.2 秒、间隙 0.25 秒，视界半径 180；
  // 黑洞存在期间吸走半径 390 内敌方可拦截的飞行道具（不画范围圈）。配方键不变。
  // 负责人 12-24：冻在外圈的怪吸不到、还往外推 → 冰环 iceRing = 视界的 0.6（基础 108，只跟着范围涨一半，全满 131；黑球是 0.35）：环里累计 1.1 秒冻结（× 韧性；精英 / 首领走冻结条），
  // T-102（12-26）：百分比伤害补上精英一半、首领四分之一（以前漏了，首领多厚都是 7～9 秒），每跳最多基础的 pctCap 倍；小怪不受影响。REVIEW
  // 环外只受伤、减速、被慢慢拖进来（ES-PULL-01：整个外圈都吸，越近越狠）；冻结和坍缩都不再往外推（原 shatterKnock 240 去掉）
  { els: ['void', 'ice'],     host: 'voidorb', name: '极寒奇点', desc: '黑洞带着极寒：冰环里的敌人冻住并拖进黑洞，附近的飞行道具也被吸走，最后坍缩碎冰，伤害 +120%',
    mods: { frostHole: true, lifeOverride: 3.2, cdOverride: 0.25, horizonR: 180, iceRing: 0.6, freezeStay: 1.1, absorbR: 390, pctElite: 0.5, pctBoss: 0.25, pctCap: 12 }, dual: true, dmgMul: 2.2 },
  { els: ['void', 'thunder'], host: 'chain', name: '虚空雷链', desc: '黑紫色的闪电：每跳额外造成最大生命 2% 伤害，弹跳 +1，伤害 +120%', mods: { pctHp: 0.02, targetsAdd: 1, boltColor: 0xa02cff, boltCore: 0xa6b4ff }, dmgMul: 2.2 }, // 外层暗紫、内芯电蓝（负责人 12-24：两种颜色都留）
  // 旧版暗水（保留）：{ els: ['void', 'water'],   host: 'nova', name: '深渊潮汐', desc: '深渊的潮水：水波命中额外造成最大生命 3% 伤害，被冲到的敌人陷入深渊减速 40%（2 秒），伤害 +120%', mods: { pctHp: 0.03, novaSlow: 0.4, novaSlowTime: 2 }, dmgMul: 2.2 },
  // 暗水 · 退潮（负责人 12-23 选定，docs/design-fusion-claude.md 一.3 路线 A；数值 REVIEW）：浪照常推开，本轮最后一道浪到头后 delay 秒，
  // 把本轮被打中的怪往回拽到离主角 ring 的一圈（每只最多 maxMove，精英一半，首领不动），停住时结算 mul 倍浪伤 + pct 最大生命。百分比只在这里算
  { els: ['void', 'water'],   host: 'nova', name: '深渊潮汐', desc: '水波先把敌人推开，再退潮把它们拽回身前一圈，等下一轮浪一起打；退潮造成最大生命 6% 伤害（首领减弱），被冲到的敌人减速 40%，伤害 +120%',
    mods: { ebb: { delay: 0.2, time: 0.35, ring: 170, maxMove: 120, mul: 0.5, pct: 0.06 }, novaSlow: 0.4, novaSlowTime: 2 }, dmgMul: 2.2 },
  { els: ['void', 'wind'],    host: 'tornado', name: '虚空龙卷', desc: '保留原来的旋风，另外再加：黑紫色的龙卷风：一路把两侧的敌人吸进来带着走（龙卷风是往外走的，所以是把怪带离你），命中额外造成最大生命 1% 伤害，伤害 +180%', mods: { pull: 140, carry: 1, pctHp: 0.01, radiusMul: 1.1 }, dmgMul: 2.8 },
  // 火土：合成新技能 陨火（领域和岩盾都被消耗；陨石更痛更频繁、落地击退 + 灼烧 + 眩晕）
  { els: ['fire', 'earth'], host: 'flame', result: 'meteor', name: '陨火', desc: '火与土凝成陨石砸向敌群：落地爆炸、强击退、灼烧并眩晕，留下燃烧地面',
    // 强度评估（用户：火土伤害太高，比原来的火和土强就行）：原来 烈焰领域 + 岩盾 满级 ≈ 每只怪 70 秒伤 + 防御；
    // 陨火 每 1.6 秒 2 颗（66 伤害、半径约 99），燃烧地面 + 灼烧覆盖面积 ≈ 烈焰领域，落点内 ≈ 85 秒伤 + 击退 + 眩晕 ≈ 原来的 1.2 倍
    // 用户第二次反馈频率仍过高 → 冷却 ×1.4（约 2.7 秒一轮）
    // 用户 12-12：陨火太弱，一次只打两下 → 间隔不变但不要间断：每轮的时间里均匀地一颗接一颗落下（rain 颗 / 轮，约 0.67 秒一颗）
    mods: { damageMul: 1, cooldownMul: 1.4, radiusMul: 1.15, countOverride: 2, rain: 4, knockback: 300, stun: 0.4 } }, // 用户：范围再大一点 0.85→1.15
  // 水土：合成新技能 泥石流（潮汐环和岩盾都被消耗）
  { els: ['water', 'earth'], host: 'nova', result: 'mudslide', name: '泥石流', desc: '朝敌群推出扇形泥浪：伤害、眩晕、潮湿、减速 50%，并把敌人推离自己', trialDesc: { mud: '；推过的路和脚边留 3 秒泥，踩进去减速掉血，出手先推开贴身的' }, mods: {} },
  // 火毒 腐炎领域（用户：整个火圈都会留下路径，大范围燃烧 + 毒伤害）：烈焰领域 ← 毒沼路径
  // 火改成烈焰喷射后：喷过的地方不断留下燃烧毒沼（原"腐炎领域"是整个火圈留路径）
  { els: ['fire', 'poison'], host: 'flame', name: '腐炎喷射', desc: '喷过的地方不断留下燃烧的毒沼（灼烧 + 中毒），火焰更宽，伤害 +80%',
    mods: { coneTrail: true, trailLife: 3, trailTick: 0.5, trailMul: 0.6, angleMul: 1.15 }, dual: true, dmgMul: 1.8 },
  // 冰
  // 冰潮环（用户：水冰不知道有什么用）→ 群体冻结控制：冰锥每隔一段时间爆出一圈寒潮，先打湿再冰冻（冻结反应），范围内的怪直接冻住
  { els: ['ice', 'water'], host: 'orbit', name: '冰潮环', desc: '冰锥 +2、伤害 +120%；每隔 2 秒多爆出一圈寒潮，把范围内的敌人直接冻住', mods: { countAdd: 2, sizeMul: 1.2, knockback: 120, frostNova: 2.6, novaRadius: 230 }, dual: true, dmgMul: 2.2 },
  // 冰土 冻土（用户：范围减速 + 多次击中冻结）：岩盾 ← 霜棱环。身边常驻冻土减速；震地变冰震（更大、更频繁，叠寒冷 3 次冻结）；仍然挡伤害
  // 用户 2026-12-12：冻土频率略微降低、太强 → pulseMul 0.5→0.65（满级岩盾 3.2 秒 → 冰震约每 1.6 秒 改为约每 2.1 秒）
  { els: ['ice', 'earth'], host: 'guard', name: '冻土', desc: '身边冻土让敌人减速 40%；震地变冰震（范围略大、约每 2 秒一次），多次被震叠满寒冷冻结；碰撞减伤照常',
    mods: { quakeRadiusMul: 1.12, pulseMul: 0.65, frostAura: 150, frostSlow: 0.4, quakeChill: 1 }, dual: true, dmgMul: 1.6 }, // 每次冰震叠 2 层寒冷，被震 2 次冻结
  // 冰火两重天（第一版）：领域每次结算先冰后火——冰打在灼烧的敌人身上触发融化 ×2，随后火又重新点燃，持续融化
  { els: ['ice', 'fire'], host: 'flame', name: '冰火两重天', desc: '冰火交织的喷射：冰命中灼烧的敌人触发融化（×2），随后再次点燃，持续融化；叠寒冷冻结，火焰更长，伤害 +60%',
    mods: { lengthMul: 1.15 }, dual: true, dmgMul: 1.6 },
  // 冷冻光束（用户重做：小怪直接冻结；精英 / Boss 有冻结条，被照一直减速，照满一定时间冻结，冻结结束重新累计）
  // 冷冻光束第三版（用户 12-12：太弱 → 目标周围一个寒冰圈，圈里的怪都吃冰属性伤害、叠寒冷，满了全部冻结；被打的直接冻结；精英要累积）
  { els: ['ice', 'light'], host: 'laser', name: '冷冻光束', desc: '伤害 +180%；照到的小怪直接冻住（打冻结目标 +50%）；目标周围展开寒冰圈：圈里的敌人受到 60% 的冰伤害并叠寒冷，叠满冻结；精英 / Boss 累计冻结条',
    mods: { slowTarget: 0.6, noTrait: true, frozenBonus: 1.5, rangeMul: 1.2, splashRadius: 120, splashMul: 0.6, splashSlow: 0.5, splashTrait: true, frostRing: true,
      freezeOnHit: true, frostRate: 2, freezeAfter: 0.6, freezeTime: 0.8 }, dmgMul: 2.8 },
  // 水
  // 沸腾潮汐（第一版）：潮汐环 ← 烈焰领域，水波带火：灼烧 + 潮湿，火打潮湿触发蒸发
  { els: ['water', 'fire'], host: 'nova', name: '沸腾潮汐', desc: '滚烫的潮汐：灼烧 + 潮湿（火打潮湿触发蒸发），范围 +10%、波数 +1，伤害 +100%',
    mods: { radiusMul: 1.1, wavesAdd: 1, boilFx: true }, dmgMul: 2 }, // boilFx：水环内侧火环 + 火苗 + 蒸汽（用户：火直接没了）
  // 高压水炮（用户 12-12：水枪没问题，主要就是给周围挂潮湿；光不给穿透）→ 去掉穿透，目标周围 140 内水花四溅：全部潮湿 + 轻击退
  { els: ['water', 'light'], host: 'laser', name: '高压水炮', desc: '伤害 +120%，更粗的水柱；目标周围一大片水花四溅：范围内的敌人全部潮湿（配合电的传导）并被轻轻推开',
    mods: { widthMul: 1.8, splashRadius: 140, splashMul: 0.4, splashTrait: true, splashKnock: 120 }, dmgMul: 2.2 },
  // 火
  // 灼热射线（用户：太弱）→ ×3.2；第二次（用户：按现在的火元素改成目标身后扇形火焰穿透，被烧到就短暂持续灼烧，伤害再提一点）
  //   → 伤害 ×3.6；圆形溅射换成从目标身上穿透出去的扇形火焰（长 170、半角 0.45 弧度），扇形内 0.4 倍伤害 + 1.5 秒持续灼烧
  { els: ['fire', 'light'], host: 'laser', name: '灼热射线', desc: '伤害 +260%，持续灼烧叠层，打灼烧中的目标再 +30%；火焰从目标身上穿透出去，身后一片扇形火焰，被烧到的敌人受伤并持续灼烧',
    mods: { widthMul: 1.3, burnBonus: 1.3, fireCone: true, coneLength: 170, coneHalf: 0.45, coneMul: 0.4, coneBurn: 0.3, coneBurnTime: 1.5 }, dmgMul: 3.6 },
  // ---- 第一版补全（用户 2026-12-12：土和毒、水和毒、电和毒、电和土……不能落单，先有再改） ----
  // 毒
  { els: ['wind', 'poison'], host: 'tornado', name: '瘴气旋风', desc: '保留原来的旋风，另外再加：裹着毒雾的龙卷风：卷到的敌人叠中毒（易伤、死亡传染），数量 +1、范围 +10%，伤害 +200%',
    mods: { countAdd: 1, radiusMul: 1.1 }, dmgMul: 3 },
  // 旧版水毒（保留）：{ els: ['water', 'poison'], host: 'trail', name: '腐沼', desc: '毒沼范围 +50%、持续 +40%，踩到的敌人中毒 + 潮湿（配合电），伤害 +100%', mods: { radiusMul: 1.5, lifeMul: 1.4 }, dmgMul: 2 },
  // 水毒 · 蚀潮（Codex 首批融合试映 T-010）：水波每 2.25 秒一轮，约 1.55 秒扩到半径 248，轻推并施加潮湿、中毒；命中处留下毒潭（间距 ≥ 94，每轮最多 4 处，
  // 半径 34–50，留存 3.85 秒）；后面的浪扫过旧潭时把它炸开，卷成扇形毒浪（约 0.98 秒推进 205，半宽 28 → 95），毒浪不再生成毒潭；每个目标共用 0.5 秒施毒间隔。
  // 伤害倍数（浪 1 / 潭 0.5 / 毒浪 0.8）是 Claude 先定的，等 Codex 调。配方键不变。
  { els: ['water', 'poison'], host: 'nova', name: '蚀潮', desc: '水波带毒：冲到的敌人潮湿 + 中毒，命中处留下毒潭；下一道浪冲过毒潭时把它炸成扇形毒浪，伤害 +100%',
    mods: { tide: true }, dual: true, dmgMul: 2 },
  // 电毒：原第一版"雷毒沼"（带电毒沼，用户：太弱）→ 合成新技能 毒雷网（中毒的敌人连成电网）
  { els: ['thunder', 'poison'], host: 'chain', result: 'toxnet', name: '毒雷网', desc: '毒电针让敌人中毒，中毒的敌人之间连成电网：持续电击（层数越多越痛）、毒沿电网蔓延，你和最近的中毒敌人之间也连着电', mods: {} },
  // 毒冰棱（用户 12-12：毒直接没了，视觉很重要）→ 冰锥裹黑绿毒雾、拖毒雾尾巴、冒毒泡；冰锥扫过的一圈持续叠中毒（mod toxMist）
  { els: ['ice', 'poison'], host: 'orbit', name: '毒冰棱', desc: '冰锥裹着毒雾：命中叠寒冷 + 中毒，冰锥扫过的一圈每秒两次给圈上的敌人叠中毒，冰锥 +1，伤害 +120%',
    mods: { countAdd: 1, toxMist: true, bandMul: 0.6 }, dual: true, dmgMul: 2.2 },
  { els: ['poison', 'earth'], host: 'guard', name: '腐蚀岩盾', desc: '震地的岩刺带毒：眩晕 + 中毒叠层，震地范围 +10%、更频繁；碰撞减伤照常，伤害 +100%',
    mods: { quakeRadiusMul: 1.1, pulseMul: 0.7 }, dual: true, dmgMul: 2 },
  // 光毒：蚀骨射线（用户 12-12：光毒没试过，看看能不能改；原"腐蚀射线"目标周围中毒）→ 目标脚下不断滴毒液成毒滩，光束对中毒的敌人每层 +8% 伤害
  { els: ['poison', 'light'], host: 'laser', name: '蚀骨射线', desc: '毒光束：目标脚下每 3 秒滴下 5 滩毒液（3 秒，范围内敌人持续中毒），光束对中毒的敌人每层中毒伤害 +8%（最多 10 层 = +80%），伤害 +120%',
    mods: { toxEvery: 0.6, toxRadius: 75, toxLife: 3, toxMul: 0.4, toxPerStack: 0.08 }, dmgMul: 2.2 },
  { els: ['void', 'poison'], host: 'trail', name: '蚀魂毒沼', desc: '走过的地方留下黑紫色的毒沼：每 5 次结算额外扣掉最大生命的 3%（越厚的怪越疼），毒沼更宽，伤害 +100%', mods: { pctHp: 0.006, radiusMul: 1.1 }, dmgMul: 2 },
  // 土
  // 风土：合成新技能 沙尘暴（用户：要有新意）。旧的第一版"沙暴"（龙卷风 + 眩晕击退）替换掉
  { els: ['wind', 'earth'], host: 'tornado', result: 'sandstorm', name: '沙尘暴', desc: '保留原来的旋风，另外再加：从脚下朝两边各推出一堵沙墙扫过整个屏幕：砂石伤害、把敌人往外卷走，并致盲——看不见你、往远处乱走、不造成碰撞伤害、受到伤害 +15%', mods: {} },
  // 电土：原第一版"磁岩链"（每跳眩晕击退，用户：好奇怪）→ 合成新技能 雷岩柱（避雷岩柱）
  { els: ['thunder', 'earth'], host: 'chain', result: 'rodpillar', name: '雷岩柱', desc: '在敌群中升起避雷岩柱：升起时震伤并眩晕周围的敌人，之后不断引雷劈向周围最多 3 个敌人（潮湿的优先，可触发传导），最多同时 3 根', mods: {} },
  // 光土：裂地光束（用户 12-12：光土的不好；原"岩爆射线"目标周围岩爆）→ 光束在地上烧出裂缝，每 0.8 秒整条线爆出岩刺：
  // 线上的敌人受伤、短暂眩晕、被推到光束两侧
  // 磐石射线（用户 12-12：光土怪怪的、光不给穿透；裂地光束代码保留不用）→ 每 1 秒目标脚下爆出一圈岩刺：目标 1.5 倍伤害，周围敌人被往远处震开、突进被打断
  { els: ['earth', 'light'], host: 'laser', name: '磐石射线', desc: '更粗的光束，每 1 秒在目标脚下爆出一圈岩刺：目标受到 150% 的伤害，周围的敌人被往远离你的方向震开（离岩刺越近震得越远，并打断突进），伤害 +140%',
    mods: { widthMul: 1.3, rockEvery: 1, rockMul: 1.5, rockRadius: 75, rockPush: 240 }, dmgMul: 2.4 },
  { els: ['void', 'earth'], host: 'guard', name: '重力震地', desc: '震地带着重力：每段震地额外造成最大生命 3% 伤害，被震到的敌人被重力压住减速 45%（1 秒半），震地范围 +10%，伤害 +100%', mods: { pctHp: 0.03, quakeRadiusMul: 1.1, gravSlow: 0.45, gravTime: 1.5 }, dmgMul: 2 },
];

/**
 * 融合配方的稳定 ID（设计指导 §5 接口约定 4：存档不再依赖 PAIRS 的序号，改表顺序不影响旧档）。
 * 默认 = 两个元素按字母排序后用 + 连接（例如 "fire+wind"）；同一对元素以后要有第二条配方时，给那一条写明 key。
 * @module M01
 * @feature ES-SAVE-01.a
 * @owner Claude（主要开发者，直接推 main）
 * @status REVIEW
 * @contract 每组配方 key 唯一且不随表顺序变化；旧档的序号仍可读（run-save 兜底）
 * @depends —
 * @verify tools/test/check-ledger.mjs（pairKeys）
 * @evidence pending
 * @completed pending
 */
for (const p of PAIRS) if (!p.key) p.key = [...p.els].sort().join('+');
const PAIR_BY_KEY = new Map();
for (const p of PAIRS) {
  if (PAIR_BY_KEY.has(p.key)) console.error(`fusions: 重复的配方 key ${p.key}`);
  PAIR_BY_KEY.set(p.key, p);
}
export function pairByKey(key) {
  return PAIR_BY_KEY.get(key) || null;
}

/**
 * 三元素融合（ES-TRI-01，设计指导 §4.4，D7）：一个组合技 + 第三个元素的满级技能 → 终极技。
 * 组合技原地升级（不占新名额，D7「终极技占 1 个组合技名额」= 沿用原来那一组），第三个元素被消耗。
 * from：能进化的组合技配方 key（两两融合的 pair.key）；el：需要的第三个元素随组合技而定（els 里组合技没有的那个）。
 * mods 叠在组合技 mods 前面（同名键以终极技为准）；dmgMul 乘在组合技伤害上。数值全是试验值（REVIEW），正式演出待 Codex。
 * @module M01
 * @feature ES-TRI-01
 * @owner Claude（主要开发者，直接推 main；设计 / 数值 / 演出 Codex）
 * @status REVIEW
 * @contract 只出现在融合 / 专精那一格；组合技没有终极技、第三元素技能满级且没融合 / 专精 / 不是起始技能才给；
 *           确认时重查；快照存 triad key，旧快照没有 = 没有终极技
 * @depends M02/triadChoices, M03/weapon-manager.triFuse combat.hit(triEl), M08/run-save
 * @verify tools/test/check-triad.mjs
 * @evidence pending
 * @completed pending
 */
// 三元素总开关（负责人 12-23：从游戏里拿掉，代码保留，以后可能启用）。false = 所有版本（含测试版、试玩页）都不出卡；要启用改成 true。
// 用对象是为了让 check-triad 能临时打开，保证这套代码一直可用。已经合成终极技的旧存档照常读取
export const TRIAD_SWITCH = { on: false };
export const TRIADS = [
  { key: 'fire+thunder+wind', els: ['fire', 'thunder', 'wind'], from: ['fire+wind', 'thunder+wind'], name: '天灾风暴',
    desc: '燃烧又带电的龙卷风：沿途留下火焰地面，命中放出电弧，数量 +1、范围 +25%，伤害再 +35%',
    mods: { trailFire: 1, trailMul: 0.7, countAdd: 1, radiusMul: 1.25 }, dmgMul: 1.35 },
  { key: 'ice+water+wind', els: ['ice', 'water', 'wind'], from: ['ice+wind', 'water+wind'], name: '永恒寒域',
    desc: '潮湿与寒冷一起卷起：敌人同时变得潮湿、受寒，更容易冻结；范围 +35%、浮空更久，伤害再 +35%',
    mods: { radiusMul: 1.35, airTimeMul: 1.8, lifeMul: 1.4, spreadFreeze: true }, dmgMul: 1.35 },
];
const TRIAD_BY_KEY = new Map(TRIADS.map((t) => [t.key, t]));
export function triadByKey(key) {
  return TRIAD_BY_KEY.get(key) || null;
}

// 技能的元素（主武器：激光 = 光、虚空 = 暗）
export function elementOfSkill(def) {
  return def.element || def.mainElement || 'light';
}

// R2 的"主体:元素"融合表：R3 起不再随机刷出，保留留作角色特殊能力（例如某角色可以多融合一次）。
export const LEGACY_FUSIONS = {
  // 激光（主武器）
  'laser:fire':    { name: '熔火射线', desc: '光束叠加灼烧，变粗', mods: { widthMul: 1.3 } },
  'laser:ice':     { name: '冷冻光束', desc: '光束命中立即冻结目标，对冻结目标伤害 +50%', mods: { freezeOnHit: 1.2, frozenBonus: 1.5 } },
  'laser:thunder': { name: '雷光束', desc: '光束不断向周围放出电弧，多照射 1 个目标', mods: { beamsAdd: 1 } },
  'laser:water':   { name: '高压水炮', desc: '更粗的水柱，潮湿目标', mods: { widthMul: 1.8 } },
  'laser:wind':    { name: '真空射线', desc: '多照射 2 个目标，扩散目标身上的状态', mods: { beamsAdd: 2 } },
  // 烈焰领域（火）
  'aura:ice':     { name: '冰封领域', desc: '领域内敌人不断叠寒冷直到冻结', mods: { radiusMul: 1.15 } },
  'aura:thunder': { name: '雷域', desc: '领域内电弧乱窜，结算更快', mods: { tickMul: 0.8 } },
  'aura:water':   { name: '沸腾领域', desc: '领域扩大，潮湿并推开敌人', mods: { radiusMul: 1.25 } },
  'aura:wind':    { name: '风域', desc: '领域扩大，扩散敌人身上的状态', mods: { radiusMul: 1.3 } },
  // 潮汐环（水）
  'nova:fire':    { name: '炎爆新星', desc: '水波化为炎浪，附带灼烧，范围扩大', mods: { radiusMul: 1.2 } },
  'nova:ice':     { name: '霜冻新星', desc: '寒潮叠加寒冷，冻结一圈敌人', mods: { radiusMul: 1.1, wavesAdd: 1 } },
  'nova:thunder': { name: '雷霆新星', desc: '波上带电弧连锁，波数 +1', mods: { wavesAdd: 1 } },
  'nova:wind':    { name: '飓风新星', desc: '把敌人远远吹开，范围扩大', mods: { radiusMul: 1.3 } },
  // 旋风（风）
  'tornado:fire':    { name: '火焰旋风', desc: '燃烧的龙卷风，沿途留下火焰地面', mods: { trailFire: 1 } },
  'tornado:ice':     { name: '暴雪旋风', desc: '卷入的敌人被冻结，龙卷风变大', mods: { radiusMul: 1.25 } },
  'tornado:thunder': { name: '雷暴旋风', desc: '龙卷风带电弧连锁，数量 +1', mods: { countAdd: 1 } },
  'tornado:water':   { name: '漩涡', desc: '巨大的漩涡，强力吸引周围敌人', mods: { radiusMul: 1.5, pull: 200, speedMul: 0.6 } },
  // 连锁闪电（电）
  'chain:fire':  { name: '炎链', desc: '闪电化为火链，每跳附带灼烧，弹跳 +2', mods: { targetsAdd: 2 } },
  'chain:ice':   { name: '冰链', desc: '每跳叠加寒冷，同时释放闪电 +1', mods: { chainsAdd: 1 } },
  'chain:water': { name: '水雷链', desc: '每跳潮湿敌人，弹跳 +3', mods: { targetsAdd: 3 } },
  'chain:wind':  { name: '风雷链', desc: '扩散状态，同时释放闪电 +1，弹跳 +1', mods: { chainsAdd: 1, targetsAdd: 1 } },
  // 霜棱环（冰）
  'orbit:fire':    { name: '火轮', desc: '环绕的火轮附带灼烧，数量 +1', mods: { countAdd: 1 } },
  'orbit:thunder': { name: '电环', desc: '接触时连锁电弧，数量 +1', mods: { countAdd: 1 } },
  'orbit:water':   { name: '水环', desc: '环绕半径扩大，潮湿并击退', mods: { orbitMul: 1.3 } },
  'orbit:wind':    { name: '风暴环', desc: '环绕半径和体积大幅扩大', mods: { orbitMul: 1.4, sizeMul: 1.4 } },
};

