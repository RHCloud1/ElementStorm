# 双元素战斗特效台账

Codex · 2026-12-21 · 核对主线 d4bdbaf 的 [PAIRS](../../www/src/config/fusions.js) 与绘制入口。九元素共 36 对。T-031 的图标与卡面另计。下表是美术工作状态，本轮没有逐项真机验收。实现列相对 www/src，省略 .js。每次改动更新状态并附预览或提交号。

## 保留 · 5 组

已认可或要求保留，暂不重做。

| 元素 | 技能 | 配方键 | 实现入口 | 现状或下一步 |
|---|---|---|---|---|
| 风火 | 火焰旋风 | fire+wind | weapons/tornado | 火径与火旋风，负责人要求保留 |
| 光暗 | 真空射线 | light+void | systems/vacuum-art | ES-VFX-26 第四版（Claude，12-28，负责人点名重做）在试玩页，未进 main，见 vacuum-v4.md |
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

## 画面认可，待集成 · 13 组

2026-12-27 · Codex · art/codex-fusion-trio 基于 demo fe511ec（玩法 v0.1.19）。[本机对照](http://127.0.0.1:18766/) 同屏未融合、当前融合、新版，另可进训练场。负责人认可画面方向，玩法未定。以下仅改画面，新增绘制入口 systems/trio-art。手机帧耗、低画质与长局混合待验证。

| 技能 | 配方键 | 试映 |
|---|---|---|
| 冰链 | ice+thunder | 沿真实跳点分枝，冰晶短暂绽开 |
| 瘴气旋风 | poison+wind | 风柱卷毒液气泡，保持普通风可分辨 |
| 重力震地 | earth+void | 三段裂地、浮岩回落，不增加吸力 |
| 虚空雷链 | thunder+void | 紫色裂隙、蓝芯与暗核收缩，命中点不额外吸怪 |
| 深渊潮汐 | void+water | 不规则蓝色浪锋与紫色回卷，收束到现有退潮半径 |
| 冰火两重天 | fire+ice | 极寒焰心，冰蓝内焰与橙红外焰共用喷流轮廓，旧稿可切换 |
| 暴雪旋风 | ice+wind | 雪脊随风收卷，冰片沿风壁上升、细雪离开后下落 |
| 疾风射线 | light+wind | 直束保留，侧风向光芯收拢，按真实附着节拍取色。预览可模拟已学火冰 |
| 腐蚀岩盾 | earth+poison | 岩脊龟裂透出荧光毒液，毒珠随震击抛落，不增加地面判定 |
| 雷暴旋风 | thunder+wind | 风壁积电，按命中节奏放出分叉电弧 |
| 冥焰喷射 | fire+void | 火舌包裹暗芯向前喷射，无额外黑洞或吸力 |
| 虚空龙卷 | void+wind | 暗色风眼，风壁向内收卷 |
| 蚀魂毒沼 | poison+void | 毒液围绕暗核回流，降低漩纹密度 |

复核：普通、密集两种同步靶场各九组，另测疾风射线携带火冰，共 19 场，第 249 帧逐目标核对现版和试作剩余生命，一致。仅作画面回归，不代替真机验收。

本轮五组各跑普通和密集靶场，另测冰火旧稿密集场，共 11 场。第 249 帧逐目标剩余生命与现版一致。

## 接下来

2026-12-27 · Codex 已在 art/codex-fusion-13 适配 demo 5883ee4。新基线下 13 组第 249 帧逐目标剩余生命均与未改画面的 demo 一致。Chrome 本地跑过 check-fusions（36 对）、check-v3-all、check-bosses、check-terrain。未测真机，尚未合入 demo。旧稿切换仅供本地试映，游戏直接采用新版。验收至少对比未融合双技、当前融合、候选新版，记录低档、群怪、敌弹可读性。参考 [A 稿](fusion-a-v1.md)、[B 稿](fusion-b-v1.md)、[首批试映](fusion-review-01.md)。

## 三元素单列 · 等负责人决定

主线 5211df0 已接入试验规则，v0.1.13 尚无。指定两元素组合再吸收一个未专精、未融合、非起始的满级副技能。天灾风暴来自火焰旋风加电或雷暴旋风加火。永恒寒域来自暴雪旋风加水或暴风雨加冰。只再合一次，材料消耗，原组合原位进化。两种新版演出仅在本地保留。本次不扩展、不移植、不改现有开关。正式开放和发布范围需负责人另行决定。
