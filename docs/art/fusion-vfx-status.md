# 双元素战斗特效台账

Codex · 2026-12-21 · 核对主线 d4bdbaf 的 [PAIRS](../../www/src/config/fusions.js) 与绘制入口。九元素共 36 对。T-031 的图标与卡面另计。下表是美术工作状态，本轮没有逐项真机验收。实现列相对 www/src，省略 .js。每次改动更新状态并附预览或提交号。

## 保留 · 5 组

已认可或要求保留，暂不重做。

| 元素 | 技能 | 配方键 | 实现入口 | 现状或下一步 |
|---|---|---|---|---|
| 风火 | 火焰旋风 | fire+wind | weapons/tornado | 火径与火旋风，负责人要求保留 |
| 光暗 | 真空射线 | light+void | systems/vacuum-art | ES-VFX-26 直束暗芯与双侧流光已合入 |
| 电光 | 闪电束 | light+thunder | weapons/laser | 多目标分束，负责人要求保留 |
| 暗冰 | 极寒奇点 | ice+void | systems/fx-ports | 试映已接入，吸弹与冰晶坍缩 |
| 水毒 | 蚀潮 | poison+water | systems/fx-ports | 试映已接入，毒潭与二次浪 |

## 待验 · 18 组

已有独立技能或专项表现，待混战和低画质复核。

| 元素 | 技能 | 配方键 | 实现入口 | 现状或下一步 |
|---|---|---|---|---|
| 风水 | 暴风雨 | water+wind | weapons/tempest | 全图斜雨、水花与游走风柱 |
| 电水 | 雷霆风暴 | thunder+water | weapons/storm | 雷云与边缘电弧 |
| 电火 | 炎链 | fire+thunder | weapons/chain | 跳点火爆 fireBurst |
| 火土 | 陨火 | earth+fire | weapons/meteor | 陨落与落地范围 |
| 水土 | 泥石流 | earth+water | weapons/mudslide | 泥流前沿轮廓 |
| 火毒 | 腐炎喷射 | fire+poison | weapons/flame | coneTrail 燃烧毒地 |
| 冰水 | 冰潮环 | ice+water | weapons/orbit | frostNova 周期寒潮 |
| 冰土 | 冻土 | earth+ice | weapons/guard | 冰阵、震击与地刺 |
| 冰光 | 冷冻光束 | ice+light | weapons/laser | drawFrost 寒冰圈 |
| 水火 | 沸腾潮汐 | fire+water | weapons/nova | boilFx 火环与蒸汽 |
| 水光 | 高压水炮 | light+water | weapons/laser | 水柱与落点水花 |
| 火光 | 灼热射线 | fire+light | weapons/laser | 光束命中后扇形喷火 |
| 电毒 | 毒雷网 | poison+thunder | weapons/toxnet | 毒雷网连接与触发 |
| 冰毒 | 毒冰棱 | ice+poison | weapons/orbit | toxMist 毒雾与气泡 |
| 毒光 | 蚀骨射线 | light+poison | weapons/laser | toxEvery 毒滴落潭 |
| 风土 | 沙尘暴 | earth+wind | weapons/sandstorm | 沙墙方向与致盲范围 |
| 电土 | 雷岩柱 | earth+thunder | weapons/rodpillar | 岩柱与落雷时序 |
| 土光 | 磐石射线 | earth+light | weapons/laser | rockEvery 命中点岩刺 |

## 待做 · 13 组

仍需单独设计，当前以宿主形态、换色或共用命中反馈为主。

| 元素 | 技能 | 配方键 | 实现入口 | 现状或下一步 |
|---|---|---|---|---|
| 风电 | 雷暴旋风 | thunder+wind | weapons/tornado | 风柱与放电节奏 |
| 风冰 | 暴雪旋风 | ice+wind | weapons/tornado | 卷雪与冻结传播 |
| 风光 | 疾风射线 | light+wind | weapons/laser | 让状态传递更清晰 |
| 电冰 | 冰链 | ice+thunder | weapons/chain | 寒意沿跳点递进 |
| 暗火 | 冥焰喷射 | fire+void | weapons/flame | 已有本地对照试稿，未认可，暂停；先讨论融合理由和吸引强度 |
| 暗电 | 虚空雷链 | thunder+void | weapons/chain | 优先，电弧跳点体现暗核 |
| 暗水 | 深渊潮汐 | void+water | weapons/nova | 优先，暗潮回流与减速反馈 |
| 暗风 | 虚空龙卷 | void+wind | weapons/tornado | 风柱吸入与释放 |
| 冰火 | 冰火两重天 | fire+ice | weapons/flame | 优先，冰火交替与融化命中 |
| 风毒 | 瘴气旋风 | poison+wind | weapons/tornado | 毒雾沿风柱流动 |
| 毒土 | 腐蚀岩盾 | earth+poison | weapons/guard | 毒蚀从岩缝渗出 |
| 暗毒 | 蚀魂毒沼 | poison+void | weapons/trail | 暗核与毒潭持续侵蚀 |
| 暗土 | 重力震地 | earth+void | weapons/guard | 震击后的重力压制反馈 |

## 接下来

上次停在冥焰喷射，本地试稿不计完成。下一组建议暗电「虚空雷链」，先讨论再试作，随后是深渊潮汐、冰火两重天。逐个确认，避免改动共用宿主导致其他组合退化。验收至少对比未融合双技、当前融合、候选新版，记录低档、群怪、敌弹可读性。参考 [A 稿](fusion-a-v1.md)、[B 稿](fusion-b-v1.md)、[首批试映](fusion-review-01.md)。

## 三元素单列 · 等负责人决定

主线 5211df0 已接入试验规则，v0.1.13 尚无。指定两元素组合再吸收一个未专精、未融合、非起始的满级副技能。天灾风暴来自火焰旋风加电或雷暴旋风加火。永恒寒域来自暴雪旋风加水或暴风雨加冰。只再合一次，材料消耗，原组合原位进化。两种新版演出仅在本地保留。本次不扩展、不移植、不改现有开关。正式开放和发布范围需负责人另行决定。
