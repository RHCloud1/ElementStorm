# ElementStorm 开发接手指南

> 写给**接手开发**的人和模型。读完这一份就能开始改代码，不需要先读完 `PROJECT_GUIDE.md`。
> - **`docs/ELEMENT_STORM_GUIDE.md`：主要设计指导 v2**。第一部分把立项总体蓝图（`docs/BLUEPRINT_v1.md`，原文）和现有 Demo 逐章对照：现状、融合方案、任务编号、**落地路线图（第 20 章）**、**待决策清单（第 21 章）**；第二部分是已落地的细节（觉醒攻守、模块 M01～M10、平衡验证、协作约定）。会持续修改，**每次开发前先在路线图里找到任务编号，再看对应章节**，不用通读。
> - 本文件：工作规则、设计红线、代码怎么组织、常见改动怎么做、踩过的坑。内容稳定，约定变了才改。
> - `PROJECT_GUIDE.md`：**已实现的**完整设计表（每个技能、融合、关卡、Boss 的现行数值和说明）、待办、**进度日志**（用户每次的原话要点）。查细节、看来龙去脉时再翻。
> - `README.md`：面向一般读者的简介。
>
> 最后整理：2026-12-14（对应提交 b7faaa9 之后）。

---

## 1. 一分钟了解现状

- **是什么**：竖屏安卓割草（幸存者类）游戏。Phaser 3.90 + 原生 ES Modules（`www/`），手写 Java WebView 外壳（`android/`）离线加载。单机、本地存档、关卡制。
- **玩法骨架**：
  - 开局选 1 个**主角元素**（起始元素，9 选 1）：开局就带一个主动按钮，跟着主角技能的等级变强（ES-MAIN-01，12-24，§6.3）。
  - 局内升级三选一，学其他元素技能。容量：闯关在场 4 / 主角之外累计元素 5 / 觉醒 2 / 融合 2，无尽 8 / 8 / 3 / 3（`RUN_CAPS`，`upgrades.capStatus()`；12-24 以前开的局用 `OLD_CAPS`）。
  - 任何满级技能（含主角的）二选一：**融合**（9 元素两两组合共 36 组，材料被消耗；主角被消耗时仍留在场上、伤害减半）或**觉醒**（两种里选一种，只能一次）。
  - 元素之间有反应、特性、累积条。
  - 击败关底 Boss 通关，目前 7 个主题关卡，第 8 关起噩梦循环。
- **进度**：
  - 战斗体系、关卡、存档、音效（合成）、Logo、APK 都已完成。
  - 已发布到 **v0.1.9**（12-17）。**每次开发的汇报、Codex 发的任务、Codex 代码的审核都在仓库根目录 `PROJECT_REPORT.md`，接手先读它。**
  - 分工：Codex 负责美术、音效、特效、交互、玩法设计和数值（规格在 `docs/art/*.md`、`docs/design-review-*.md`）；Claude 负责功能和系统逻辑，按规格接入。设计主文档是 `docs/ELEMENT_STORM_GUIDE.md`（第 20 章路线图带任务状态）。
  - 用户用测试版 APK 实机试玩，边玩边提意见。
- **v0.1.8 包含（12-16 已构建）**：T-034 战场角色新贴图 + 精英皇冠、T-038 暴击飘字、T-035 第一关无缝草地、T-037 战斗反馈回放（`check-impact.mjs`）、T-014 无尽时长奖励（`systems/endless-rewards.js`，存档 v4）、T-032 暂停页改版（`PauseScene.js`）、T-033 选卡前后对比（`LevelUpScene.viewOf / statDiff`）、T-015 研修突破（`config/study.js studyNext`、`Save.studyStep`）、T-013 主线元素能量（`systems/energy.js`，`ENERGY.enabled` 开关）。D18 §3 无尽压力分段（`systems/endless-pressure.js`，`config/endless.js PRESSURE`）。Codex 当前队列已做完 → T-033 → T-015；D18 体力（T-013）等负责人拍板。
- **v0.1.9 包含（12-17 已构建，Codex D19 `docs/design-review-d19.md`）**：T-039 无尽记录和快照同一次写盘（`endless-rewards.advance` 不再自己写盘）、T-040 未捡宝箱随快照（`pickups.saveChests / loadChests`）、T-041 战败登记补返能量（`Energy.markDefeat / settleDefeat`）、T-042 时钟回拨基准不动（`ENERGY.rollbackCapMs`）、T-043～046 八元素研修 Lv11～15 特性（`config/study.js STUDY_TRAITS`，倍率在 `status.js wetMul / chillMul / poisonMul`、`traits.js arcMul / galeMul / quakeMul / lumenMul / voidMul`）、T-047 研修页详情（`StudyScene.select / confirm`，资源图标 `assets/hud/resources.png`）、T-049 能量弹窗实时刷新、T-050 无尽结算钱包分列、T-055 首局条件教学（`systems/first-tips.js`）；测量工具 T-048 `balance-endless.mjs` 闪避机器人、T-051 `growth-audit.mjs`、T-052 `check-drops.mjs`、T-053 `check-impact-elements.mjs`、T-054 `perf-longrun.mjs`。
- **v0.1.9 之后（未构建，Codex D20 `docs/design-review-d20.md`）**：T-056 结算页隐藏战斗 HUD（`HudScene.setResultMode`、`GameScene.hudResult`）、T-057 提示排队 / 复核 / 文案（`systems/first-tips.js`）、T-062 蝙蝠 `flying` + 暗研修不加飞行怪、T-063 深渊使徒文案 + `detail`；测量：T-058 `check-energy-clock`、T-059 / 060 `growth-audit.mjs`、T-061 `balance-endless.mjs` variants（groups=endless-ranged）、T-063 `chars-measure.mjs`、T-064 `check-impact-audio`（含录音）、T-065 `regress-small` + `docs/regression-index.md`。 D21：T-066 体力回拨不重复补发（`energy.js` e.gap / e.last + 单调时钟）、T-070 雷灵 / 小眼魔 flying、T-071 招募确认框分行；测量 T-067 `check-impact-audio-live`、T-068 growth-audit A / C、T-069 `balance-opening.mjs`（groups=opening）、T-072 `ui-data-audit`。
- **D22～D25（未构建）**：冰攻 / 风守第一次觉醒给主动（`mains.js` alt.awaken 的 `active` / `activeMods`，`weapon-base.awakenWith` → `activeCfg`，`actives.cfg`、`upgrades.activeHolder` 统一查主动位；旧自动路线在 `alt.legacy`，快照没有 `formVer` 的局按旧规则，`inst.legacyForm`）；合并 Codex ES-VFX-23 / 24（`systems/spread-fx.js`、element-art 前后盘）；测试 `check-active-awaken`、`vfx-review`、`element-mul-audit`（T-073），平衡 `balance-weakness.mjs`（T-074，balance.yml `groups=weakness`）；`behaviors.js` 预警跳过同帧被复用的怪。
- **分工（12-16 负责人确认）**：Claude 独占 `www/`、`tools/`、CI 的修改（正式逻辑、资源转换、接入、自动测试）；Codex 负责玩法、数值、视听设计、母版（`docs/art/`）和验收。只在 PROJECT_REPORT 任务板交接。
- **还没做**：风廊、背景音乐、角色扩展（推迟）、真实支付（渠道未定）、正式签名密钥（Secrets 未设置）。待办清单见 `PROJECT_GUIDE.md` §0.3。

## 2. 硬规则（违反过就会出事，或用户明确要求过）

| 规则 | 说明 |
|---|---|
| **只有用户说「构建」才打包** | 平时只 commit 和 push。打包走 GitHub Actions：`gh workflow run android.yml -R RHCloud1/ElementStorm -f version=vX.Y.Z -f release=true -f prerelease=false`，版本号每次加一，每次出正式版和测试版两个 APK，都放在同一个正式发布里（负责人 2026-12-25：「不用临时版 直接发正版 反正还没正式上线 测试和普通都发」）。 |
| **Claude 美术例外（优先）** | 美术、素材、视觉试作和相应渲染代码只推 `art/claude-review`，与功能提交隔离。每次交 Codex 拉取运行，负责人试玩认可、回归通过后才合入对应版本。未验收不进 main 或发布包。见 PROJECT_REPORT.md 美术队列。 |
| **常规功能直接推 `main`** | 除美术及任务单另指定的分支外，主要开发者（Claude）常规功能不开分支，不开 PR。小步提交。设计指导 §7 / §10 的分支 / PR 流程只适用于其他协作者（目前是 Codex：主责声音、美术、特效、交互体验和玩法设计；Claude 主责功能实现和系统逻辑）。分工明确的功能不要重复做。 |
| **协作者的分支只在用户同意后合并** | 有新内容先告诉用户，用户说可以再合并进 main；合并后不删分支。 |
| **代码入口写完成声明** | 设计指导 §7：每个交付单元的实现入口写 JSDoc（`@module` `@feature ES-…` `@owner` `@status IN_PROGRESS→REVIEW→DONE` `@contract` `@depends` `@verify` `@evidence` `@completed`）。用户实机验收前停在 REVIEW。`git grep -n '@feature ES-'` 能找到全部。 |
| **本机不跑 node / Gradle / JDK** | 开发服务器只有 1 vCPU / 1.9G 内存，跑过会卡死。所有 JS 测试都在 CI 里跑（见 §4）。Python 脚本可以本机跑。 |
| **仓库目前公开** | 不提交密钥、服务器 IP、域名、支付地址。签名密钥在私有仓库 `RHCloud-secrets/ElementStorm/android-signing/`，服务器信息只写在 Claude 的记忆文件里。 |
| **已完成的东西不删** | 不用的技能或效果设 `hidden: true`，旧代码注释掉保留。例：`aura` / `fissure` / `miasma`、激光的 `bladeRing` / `faultLine` / `gust`，以及被暴风雨替换的「漩涡」那一行。以后可能做成角色能力。 |
| **用中文汇报** | 先说结论，再分条列出改了什么、实测数据、需要用户确认什么。用户经常一条消息里提五六件事，还会在你干活时连发消息：**逐条拆开，一条都不能漏**。 |
| **音效 / 手感要说明测不了** | 音效全是合成的，CI 只能证明「能生成、不报错」，好不好听必须让用户实机确认。汇报里写清楚。 |
| **每批改完更新文档** | `PROJECT_GUIDE.md` 要改三处：§8 加一条日志（含用户原话要点和实测数据），§0.3 完成情况和待办，§4 里受影响的设计表。约定或架构变了再改本文件。 |

## 3. 设计红线（用户反复强调，改任何战斗内容前对照）

1. **视觉是第一竞争力**：效果必须一眼看得出来；看不出来的效果，用户会要求重做。现在的风格是暗黑霓虹（ADD 叠加发光：白热芯 + 主色 + 泛光），**但美术风格待定、不写死，交给 Codex**（设计指导 v2 D5）。
2. **元素定位不能串，每个元素都要有一件别人替代不了的事**（负责人 12-24）：长处表见 `docs/ELEMENT_STORM_GUIDE.md` §4.1，改任何一个元素的数值前先看，改完用 `tools/test/balance-single.mjs`（balance.yml `groups=single`）再量一遍。

| 元素 | 定位 | 禁忌 |
|---|---|---|
| 光 | 单体、打 Boss，专注叠伤，射程重要 | 不给穿透（只有光暗、光风射线有）；其他射线射程不能超过光电 |
| 暗 | 黑洞 = **吸**。小球飞出，碰到第一只怪展开；**整个外圈都吸，黑球里最强，越远越弱**（平方反比，`config/pull.js`，ES-PULL-01；负责人 12-24：范围不是问题，是吸力太强。虚空龙卷同理）；**被抓住的小怪不占地方**，装得下多少只不看黑洞多大；**伤害也按离中心的远近算**，黑球里最疼（ES-HOLE-01）；普通暗觉醒后和极寒奇点一样大（180）；**极寒奇点只在里面的冰环（0.6）冻人，环里冻住的都要被拖进黑洞**，不往外推；场上只有一个；附带最大生命百分比伤害 | 别的元素尽量不吸 |
| 电 | 多目标、远、亮 | |
| 火 | 爆炸、扇形范围 | |
| 冰 | 减速、冻结，**挡飞行道具** | |
| 土 | 防御、击退、**打断突进**。击退按反比例：贴身的推到第二环外，远的只有小眩晕 | 不要以眩晕为主（和冻结太像） |
| 水 | 给周围挂潮湿、小减速 | |
| 风 | 控制：击飞、往外吹开、扩散 | 目前不吸怪。负责人原本希望风能聚怪，但必须和黑洞区分，方式待定（设计指导 v2 D12，Codex 补充） |
| 木（计划中） | 生命与生长：召唤物占领战场（设计指导 v2 D6，ES-WOOD-01） | 未实现 |
| 毒 | 走位留毒沼、叠层易伤 | 负责人提议改成酸性伤害：对金属怪额外伤害、金属抗电（设计指导 v2 D13，待和 Codex 商议，还没做） |

3. **融合后绝不比原来弱，但材料必须真的被消耗**（正式版）。融合技是**双属性伤害**：两个数字、两种颜色，两个元素的特殊效果都要有。暗参与的融合以另一个元素的形态为主。
4. **测试版例外**：测试面板里技能可以随便叠、不消耗，**只限测试版**。正式版靠升级学技能，不会有重复。
5. **吸附不能负收益**：不能把远处的怪吸到主角脸上（吸的中心离主角远，被吸的怪不造成碰撞伤害）。
6. **所有控制都要扣韧性**（ES-TOUGH-01）：每种怪一个数 `tenacity`（0～100，`config/enemies.js`；小怪 0，硬壳 40，石头和铁 60，精英 50～70，首领 70），每 1 点让吸力、冻结 / 眩晕 / 浮空 / 致盲的时间、减速、击退少 1%，伤害不变。代码里乘 `e.ccMul`（= 1 − 韧性 / 100），减速由 `status.update` 统一打折；改一只怪的韧性只走 `enemies.setTenacity`。表和量法见 `docs/design-pull-tenacity.md`。击退还要乘 `kbResist`。
7. **平衡**：范围越小伤害越高；后期主要追求「看着爽」，人和怪都厚、特效铺满；不能一个技能通吃；怪不要死在屏幕外；**一个元素不能挂机，几个元素搭起来可以**（负责人 2026-12-25：「挂机其实没关系 但是不能一个元素就挂机 最好是几个元素一起能挂机」，用 `tools/test/balance-afk.mjs` 量）；**一局最好不超过 15 分钟**（更久走无尽模式）；**Boss 抗性不低于 0.5**。
   满级特效不能盖住怪：盖住半个屏幕的东西画在 `UNDER_FOES`（怪的下面），改大小先看 `docs/design-skill-size.md`。
8. **不抄别的游戏的招牌技能**：机制可以参考（用户自己也会说「参考黑洞枪 / 玄冰阵」），名字和外观要做成自己的。
9. 拿不准的设计**先做一版给用户看**，在汇报里写清楚你的理解。
10. **每种怪的机制都要有克制它的办法**（负责人 12-24）：冰挡子弹、土打断突进、光照住瞬移怪（ES-COUNTER-01）。新做一种机制的怪，先想好哪种元素对付它，并写进开场提示。主线基调是**割草爽游 + 养成**。
11. **给玩家看的伤害 / 生命一律用 `num()`**（`www/src/core/num.js`，显示 = 内部 ×10，整数；ES-NUM-02）。说明文字里不要写死具体数；升级类的卡写「现在 → 选了以后」，用 `systems/skill-numbers.js`。规则见 `docs/design-numbers.md`。

## 4. 开发循环

本机没有 node，测试全在 GitHub Actions 里跑。

```
改代码（必要时用 Python 生成贴图）
  → 改了 JS 就把 www/index.html 里的 main.js?v=YYYYMMDDx 加一（手机 WebView / 浏览器会缓存旧模块）
  → git commit && git push            # 推到 main 自动触发 check.yml
  → gh run watch <id> -R RHCloud1/ElementStorm --exit-status
  → gh run download <id> -R RHCloud1/ElementStorm -n ElementStorm-check-shots -D <scratchpad>
  → 用 Read 看截图和 *.json（实测数据从这里抄进汇报）
```

- `tools/test/ci.sh` 依次做三件事：所有 `www/src/**/*.js` 的 `node --check`、起 `serve.py`、用 Playwright 跑 `check-claims`（纯 Node）+ `check-1213`、`check-1214`、`check-cards`、`check-forms`、`check-ledger`、`check-pressure`、`smoke`、`check-fusions`。JSON 里 `errors` 非空就失败。
- `check.yml` 在推送（或向 main 发 PR）改了 `www/**` 或 `tools/test/**` 时自动跑，不打包。全套按用时分 13 组并行（`tools/test/plan.py`，用时表 `tools/test/times.json`，新脚本不写按 60 秒算）。
- **打包不重复测**（12-25）：全套通过后留一个 30 天的记号 `tested-<www 和 tools/test 的内容>`；`android.yml` 打包前调用同一个 `check.yml`，内容没变就直接出包，变了才并行测一遍。所以打包前先跑 `gh workflow run check.yml --ref <分支>`（不填 `only`）；填了 `only` 的不算全套、不留记号。要强制重跑加 `-f force=true`。
- 新写的回归脚本记得加进 `ci.sh`。命名惯例是 `check-<月日>.mjs`，每批改动一个。
- 平衡对照：`gh workflow run balance.yml -R RHCloud1/ElementStorm -f seeds=10`（手动；每个起始技能一个并行任务），下载 artifact `ElementStorm-balance-<技能>` 里的 `balance.md`。`-f groups=r3` 跑第三轮试验组（技能里的 `exp*` 开关，默认关、只在对照里打开；新加试验组照这个办法，别直接改正式数值）。
- 其他脚本（`check-starter` / `check-stages` / `check-bosses` / `check-economy` / `check-round`、`vis-*.mjs` 截图）不在 CI 里。需要时临时加进 `ci.sh`，或者写一个一次性的 workflow 步骤。各脚本内容见 `PROJECT_GUIDE.md` §9.2。
- 本地试玩只需要静态服务：`python3 tools/test/serve.py 8080 www`（全部响应 no-cache）。目前没有可用的测试网址，测试机 2026-12-13 已过期。
- **构建**（仅在用户说了之后）：
  1. 跑 `gh workflow run android.yml …`（命令见 §2）。
  2. `gh run watch` 等它跑完。
  3. 用 `gh release view vX -R RHCloud1/ElementStorm` 拿到两个 APK 的地址给用户。
- 构建脚本会把正式版的 `DEBUG_PANEL` 改成 false，测试版用包名 `.test`，两版可以同时安装。仓库里的 `config/game.js` 始终保持 `DEBUG_PANEL = true`。
- **签名**：目前用的是临时密钥。用户设置 Secrets 后，换成正式密钥的那一版需要先卸载旧版（本地存档会丢），构建前提醒用户。命令见 `PROJECT_GUIDE.md` §9.4。

## 5. 代码地图

```
www/
  index.html            入口，main.js?v= 缓存版本号
  lib/phaser.min.js     Phaser 3.90.0（不要升级到 4.x）
  assets/sprites/*.png  全部由 tools/art 生成，不要手画或手改
  src/
    main.js             Phaser 配置、场景注册；window.__ES = game（测试脚本入口）
    config/             所有数值和表格（改平衡只动这里）
      game.js           分辨率、PLAYER_BASE、LIMITS、经验曲线、DEBUG_PANEL
      elements.js       元素配色、TRAITS 特性、STATUS 状态、REACTIONS 反应、BUILDUP 累积
      weapons.js        每个技能的 def + levels[5]（hidden = 保留但不进卡池）
      fusions.js        PAIRS（36 组融合）、mods 键说明（文件头注释是权威清单）
      mains.js          起始元素、解锁条件、两档觉醒、MAX_SKILLS
      enemies.js / bosses.js / stages.js   怪物数值与抗性 / Boss 技能 / 关卡主题与刷怪表、元素环境
      upgrades.js / pickups.js / economy.js 被动、道具、金币与价格
      pull.js           吸力随距离怎么变弱（黑洞、虚空龙卷共用）
      palette.js        自动生成（tools/art/palette.py），不要手改
    core/               math.js（clamp、inverseFalloff、knockFalloff、KB_PER_PX…）、pool.js、spatial-grid.js、rng.js（逻辑 / 表现随机）、view.js（屏幕范围：inView / edgeDist）
    entities/player.js  属性重算、受伤、护盾、contactDR
    systems/            各管一件事（下面详述）
    weapons/            每个技能一个类，继承 WeaponBase
    scenes/             Boot / Menu / Shop / CharacterSelect / WeaponSelect / SpecPref / Study / Talent / Codex / Game / Hud / LevelUp / Pause / GameOver / Debug
      MenuScene.js      主界面（ES-HUB-01，默认）+ 关卡列表（start('Menu', { view: 'stages' })）：开局、能量不足、确认弹窗；画面在 HomeView / StageView，
                        弹窗在 hub-panels，公共零件在 hub-kit（底图、钱包条、金按钮、弹窗底板），运行时画的图标在 hub-icons；商城 ShopScene 和角色页共用 WalletScene 的确认框
      PauseScene.js     T-032 两个页签：本局技能（格子复用 SkillBar，select(key) 原位展开说明 + ledger 占比）/ 战斗设置；tap() = 同对象按下松开才成交，放弃二次确认
      HudScene.js       顶栏（v4）、清场 / 主动 / 暂停按钮；bindTap = 按下松开同一热区才成交（T-029），hitButton 给摇杆排除用同一形状；
                        松开事件转给摇杆（T-036）；安全区挪位 topDy / bottomShift
      SkillBar.js       战斗底栏（主线四格 / 无尽八格，BAR_LAYOUT / barLayout(mode, dy)）、loadHudAssets、fusionIcon(scene, key, els, d)
    config/fusion-art.js  融合配方 key → www/assets/hud/fusions.png 帧号（火焰旋风单独原画）
    config/world-art.js   主角 / 小怪新贴图键 + 显示高度，artFor() 给出贴图和基础缩放（texScale）；WORLD_GROUNDS / groundFor() 按主题换地面（T-035）
    systems/safe-area.js  env(safe-area-inset-*) 按 canvas 投影换算成逻辑像素；测试用 window.__ES_SAFE 模拟
  assets/hud/           v3 底栏 SVG、v4 控件 SVG、elements.png（九元素 3×3×192）、fusions.png（35 融合 6×6×128）——由 tools/art/hud_assets.py 生成 / 复制
  assets/world/         T-034 角色贴图（2 倍显示高度）——由 tools/art/world_assets.py 生成；ground_meadow.jpg 第一关无缝草地（1120，1:1）——由 tools/art/meadow_tile.py 生成
android/                WebView 外壳 + build.sh（aapt2 + javac + d8 + apksigner，不用 Gradle）
tools/art/              sprites.py（自写光栅 Canvas，无 PIL）、build.py、palette.py、icons.py；
                        需要 Pillow 的 hud_assets.py / world_assets.py / meadow_tile.py（还要 numpy）/ logo_from_image.py 只在 art.yml 里跑（手动触发，下载 artifact 再提交）
tools/test/             ci.sh、check-*.mjs、vis-*.mjs、serve.py
.github/workflows/      check.yml（推送即测；手动触发可填 only="check-tap hud-samples" 只跑部分）、android.yml（手动打包 + Release）、art.yml、balance.yml
```

**GameScene 是唯一的编排者**。所有系统在 `create()` 里构造，靠构造参数互相拿引用，不用全局变量。每帧更新顺序：

`player → spawner → enemies → weapons → combat → xp → pickups → bosses → behaviors → coins → ambient`

技能拿到的 `ctx` 是 `{ scene, player, enemies, grid, combat }`，再加上 `WeaponManager` 传进去的东西。

| 系统 | 职责 / 关键接口 |
|---|---|
| `events.js` | 战斗事件总线 `combat.bus`（= `gs.bus`；Phaser 自带的 `scene.events` 是另一个东西）。遗物、角色、图鉴、成就**一律监听这里**，不要再往 combat / status 里加回调。见 §6.10。 |
| `relics.js` / `resonance.js` | 遗物（持有、三选一、6 个效果：属性类走 `upgrades.extraMods`，规则类监听事件总线）/ 元素共鸣（按构筑算点数和阶数，写 `inst.resDmg`、`inst.resMods`）。新遗物：`config/relics.js` 加一项 + `RelicSystem.add/mods` 里实现。共鸣各阶效果：写进 `config/resonance.js RES_TIERS`，技能里 `this.mod()` 读。 |
| `codex.js` / `research.js` / `talents.js` | 局外长期（路线图 C）：图鉴（`Codex.discover`，本局 `CodexTracker` 监听事件 + 轮询构筑）、研究（`Research.grant`，经验 = 记账 `byEl`；解锁表 `config/research.js`）、天赋（`Talents.apply(gs)` 开局生效：`upgrades.baseMods`、工具次数、`combat.reactionMul`）。界面 `scenes/CodexScene.js` `TalentScene.js`（功能占位）。 |
| `character.js` | 角色（ES-CHAR-01）：`CharacterSystem` 开局按 `equippedChar` / 快照建；属性走 `upgrades.charMods`，机制走事件总线 / 每帧 update / `player.charAbsorb`；`hudText()` `summary()` `saveState()`。新角色：`config/characters.js` 加一项 + 这里按 id 写机制。外观暂时是同一张法师换袍子颜色：表里的 `robe` + `systems/hero-art.js heroTex(scene, id)`，有单独原画时在那里换贴图键。 |
| `affixes.js` | 精英词缀（ES-ELITE-01）：`BossDirector.spawnElite` 时 `apply`，每帧 `update`（再生 / 狂乱 / 头顶名字），击杀时 `onKill`（分裂）；元素护盾在 `combat.damage` 按 `e.wardEl`。新词缀：`config/affixes.js` 加一项 + 这里实现；敌人字段在 `enemy-manager.spawn` 里清零（对象池复用）。 |
| `daily.js` | 每日挑战（ES-MODE-01）：`Daily.of(日期键)` → 关卡 / 起始元素 / 灾变 / 种子；`Daily.settle` 记当天最好成绩、首通发奖励。GameScene 看 `this.daily`（和 `solo` 一样跳过主线结算 / 能量）。 |
| `training.js` | 训练场（ES-TRAIN-01）：主界面右边「训练场」→ `start('Game', { training: true })`。建在 `trial` 之上，规则全在这个文件里：场上一直 80 只厚血怪（`config/training.js`）、主角 `player.immortal`、没有经验和掉落、不写存档，进来先开技能面板。**只管怪和主角，不碰技能的效果和数值**；面板里能把暗的吸力换成直线来比，退出就换回来。 |
| `perf.js` | 性能监控（ES-PERF-03）：`gs.perf.summary()`；测试版暂停菜单开 HUD 面板。性能相关的预算 / 降频 / 合并分别在 `reactions.areaOk`、`enemy-manager.update`（镜头外）、`combat.showNumber`（同一只怪 0.2 秒内合并）。 |
| `settings.js` | 设置：特效强度（自动缩所有粒子数量）、震动、伤害数字；存在 `Save.data.settings`。要让别的效果也跟着特效强度变，读 `Settings.fxMul`。 |
| `energy.js` / `farm.js` | 能量和每日材料（ES-FARM-01，数值在 `config/farm.js`）：`Energy.deal(n)` 给出这一关花多少能量、掉不掉碎片（`free` 今天第一次 ×2 / `first` 没通关过 / `paid` 花能量 / `none` 不够）；开局第一帧 `Energy.charge` 写进 `run.loot`；`Farm.onKill` 记精英 / 首领掉的，`Farm.settle` 通关才入账，`Farm.claim` 三星直接领。碎片存 `Save.data.shards`，研修 6 级以后用。 |
| `runes.js` | 元素核心（ES-RUNE-01，词缀和数值在 `config/runes.js`，页面 `scenes/RuneScene.js`）：代码里叫 rune，`cores` 是风暴晶核，别混。开局 `Runes.begin` 抄一份带着的三枚进 `run.runes`（快照照旧），之后 `Runes.dmg / trait / card / main / mods` 都读这一份；中途换装不影响手上这局。加新词缀：`LINES` 加一项（三档整数 + 短句 + 长句；「学会以后」的基础属性写 `mod` 就行，别的自己找地方读 `Runes.sum`）。伤害和研修、力量天赋合计封顶 `RUNE.cap`。 |
| `quests.js` | 每日任务 + 成就（ES-QUEST-01，规则在 `config/quests.js`，弹窗 `scenes/quest-panel.js`）：`QuestTracker` 每局一个，监听击杀 / 反应 / `upgrades.onNote`，先记在自己身上，拍快照、一局结束、保存退出时 `flush()` 进 `Save.data.quests`。加每日任务：`DAILY_QUEST.pools` 加一项，`key` 用已有的计数；要新计数就在 `QuestTracker` 里 `up()`。加成就：`ACHIEVEMENTS` 加一项，`of` 读 `Quests.facts()`。 |
| `ledger.js` | 战斗记账：`combat.ledger` 记每次扣血的有效 / 溢出伤害、来源技能、击杀、反应次数；结算战报（`GameScene.battleReport()`）和平衡脚本读它。新写的伤害路径如果在 `combat.hit` 之外（比如定时器里的击飞落地），要把来源传进去（`opts.src` 或 `status.knockup(…, src)`），否则会记成「某元素·其他」。 |
| `combat.js` | **所有伤害的唯一入口**。`hit(e, amount, opts)` 依次处理：元素 → 暴击 → 反应 → `damage()`（抗性、环境、易伤）→ 特性 → 飘字。还提供特效工具：`bolt()`（闪电，自带音效）、`flash()`、`emitter(tex, color, cfg)`、冲击波。 |
| `status.js` / `reactions.js` / `traits.js` / `buildup.js` | 依次是：元素状态（灼烧、潮湿、寒冷、冻结、感电、中毒、眩晕、击飞）、8 种反应、命中特性（土的眩晕乘 `traits.stunMul`）、累积条满了触发的效果。 |
| `enemy-manager.js` | 敌人池、移动、互相推开、击退衰减（`kbX/kbY` 每秒衰减 e^-8）、`hitReact`。 |
| `behaviors.js` / `bosses.js` | 怪物行为（远程、自爆、冲刺、瞬移）、敌方子弹、预警圈 / Boss 技能循环、狂暴。 |
| `shotblock.js` | 冰挡飞行道具。 |
| `sound.js` | WebAudio 合成音效，没有音频文件（见 §6.5）。测试用 `Sound.trace`（记录每次 play：播放 / 限流 / 静音）和 `Sound.clock`（限流按游戏时间），正式运行为 null；用法见 `check-impact.mjs`。 |
| `endless-rewards.js` | 无尽时长奖励（T-014）：`advance(run)` 每帧在死亡判断前按有效时间补齐整分钟 / 5 分钟档，记进 `Save.data.endlessPending`；`settleRecord` 入账一次（`GameScene.settle → settleEndless`）；`settleOrphan` 主菜单 / 开新局时入账没法继续的记录。数值在 `config/endless.js`。 |
| `main-actives.js` | 九个主角按钮的效果和画面（ES-MAIN-01，§6.3），由 `actives.js` 调度。 |
| `first-tips.js` | 首局条件教学（T-055）：`GameScene.update` 每帧调 `update`，开局几秒没按过主角按钮 / 在场满 / 累计元素满 / 第一次见觉醒卡 / 第一次进无尽时排队，一次一条交给 `HudScene.showFirstTip`；游戏暂停时不出、主动教学待播时让路；`Save.data.seenTips` 出现即记已看，训练场不出。 |
| `endless-pressure.js` | 无尽压力分段（D18 §3）：`GameScene.updateEndless` 每帧调 `update`，按无尽有效秒数进段（读档直接定位、不重弹提醒）。刷怪混入走 `Spawner.press.pick`（只有进到有份额的段才消耗 `rand()`，主线随机序列不变）；高压波改 `spawner.waveMul`；精英节奏改 `bosses.eliteFrom / elitePair`；独立无尽早期首领血量 `bossHpMul`。状态都能由时间推出，快照不用存。数值在 `config/endless.js PRESSURE`。 |
| `cloud.js` | 账号和云存档（ES-CLOUD-01）：打开游戏、每 5 分钟、切回来、切到后台各和服务器对一次；别的设备玩过或登录时，两份进度比一比留多的（`compareSaves`），分不出才让玩家选，只在主界面换，打到一半不换；买的晶核由服务器在回复的 `granted` 里给；要整份换存档只走 `Save.replace`。地址在 `config/cloud.js`，仓库里永远是空的（公开仓库）。界面是网页表单 `scenes/account-panel.js`。充值入口（账号面板、商城）只负责拿一次性的票、打开充值网页，安卓包由 `MainActivity` 交给手机浏览器；到账由 `Cloud.collect` 查，一个单号给一次晶核。 |
| `save.js` / `run-save.js` | `localStorage` 键 `es.save`，版本 4，迁移链 `MIGRATIONS`（加字段见 §6.11）/ 进行中一局的快照（继续游戏，含逻辑随机状态）。 |
| `upgrades.js` | 三选一卡池、技能名额、融合卡出现条件；刷新 / 锁定 / 放逐 / 跳过（`tools` `banned` `lockKey`）；构筑路径 `history`（`note()`）。 |
| `weapon-manager.js` | `REGISTRY`（id → 类）、`add` / `levelUp` / `fuse(host, material, pair)`，以及 `owned` 和 `consumed`。 |

**性能约定**：频繁创建的东西一律走 `Pool`（新池创建后设 `pool.name`，池满丢弃按名字统计）；查附近敌人用 `grid.queryCircle`，不要遍历全部敌人；同屏敌人、粒子、飘字都有上限（`LIMITS`）。

## 6. 核心机制与扩展配方

### 6.1 技能（weapon）
- 定义：`config/weapons.js` 里写 `id: { name, icon, element, …常量, levels: [5 级 {damage, interval, radius…}] }`。只能靠融合获得的技能加 `hidden: true`。
- 类：`weapons/<id>.js`，`class X extends WeaponBase`，实现 `update(dt)` 和 `destroy()`。`destroy()` 在被当作材料消耗、或在测试面板里移除时调用，必须把画面上的残留对象清干净。
- 常用：
  - `this.stats`：当前等级的数值。
  - `this.def`：常量。
  - `this.mod(key, 默认值)`：融合 mods 或觉醒 mods。
  - `this.palette`：`{color, core, accent, text}`，融合后自动变成双色。
  - `this.hasElement(el)`：带不带某元素，元素特殊效果用。
  - `this.hit(e, dmg, fromX, fromY, kb, extra)`：统一伤害入口。融合倍率和觉醒倍率在这里乘。
- `extra` 的可选键：
  - `small`：持续伤害的小数字，不响 hit 音效。
  - `noTrait`：不施加元素特性。
  - `rawKnock`：击退已经按像素算好，不再乘元素击退倍率。
  - `stunMul`：土的眩晕倍数。
  - `blast`：爆心在怪身上的爆炸，不推向主角、不叠加（ES-BLAST-01，§6.4）。
  - `noReact`：这一击不触发元素反应（极寒奇点外圈用：潮湿的怪不能冻在黑洞外面）。
- 范围：大小类（半径、宽度、特效）乘 `this.area`，射程 / 索敌距离乘 `this.reach`；冷却乘 `player.stats.cooldownMul`。两个现在是同一个数（12-24 起「法术范围」每级只加 5%，不再按技能打折）；要调某个技能满级多大，改它自己的基础半径 / 觉醒倍数，量法见 `docs/design-skill-size.md`。画特效也用 `w.area`，不要直接读 `player.stats.areaMul`，否则画面和判定对不上。
- 只打看得见的怪：选目标用 `core/view.js` 的 `inView(player, e)`，往外飞 / 照的东西用 `edgeDist(ux, uy)` 截在屏幕边（负责人 12-24：还没看到怪就已经死了）。测试里的靶子也要摆在屏幕内（横向 ±360、纵向 ±640）。
- 技能词缀（ES-AFFIX-01，`config/affixes.js SKILL_AFFIXES`）靠这条生效：`WeaponManager.update` 在有词缀的技能更新期间把 `player.stats` 换成带这个技能倍率的副本。所以范围 / 伤害 / 冷却一律在 `update` 里现读 `player.stats`，别在构造函数里缓存；在 `update` 外面结算的伤害不吃词缀倍率。
- 注册：在 `weapon-manager.js` 里 import，加进 `REGISTRY`。新贴图见 §6.6。
- 可以直接继承别的技能复用逻辑。例：`Tempest extends Tornado`，构造时传 `super(ctx, 'tempest')`。
- **黑洞样子的技能都用 `weapons/black-hole.js` 的 `BlackHole`**（ES-HOLE-01，负责人 12-24：做成一个类，以后黑洞形态的技能都继承，不重复做）。普通暗、极寒奇点、虚空龙卷已经在用。它管：怎么拉、抓住以后走不动不咬人不占地方、绕着黑球慢慢往里沉、掉进黑球停在哪、伤害随距离怎么变。接法：
  - 构造函数里 `this.hole = new BlackHole(this, { core, swirl, sink, spin, near, far, … })`，每个选项的意思写在类的构造函数里。
  - 每帧 `this.hole.at(x, y, 外圈半径).suck(dt, 黑球里的吸力)`；会变大变小、会飘的，把完整半径和速度也传给 `at`。
  - 打伤害时乘 `this.hole.hurtK(e)`；要往中间猛拽一把用 `this.hole.gather(e, 几成)`。
  - 只有一条规则不一样，就 `class XxxHole extends BlackHole` 覆盖那一个方法（`k` 吸力曲线 / `force` 额外倍数 / `seat` 停在哪 / `hurtK` 伤害）。例：`voidorb.js` 的 `VoidHole` 只覆盖了 `force`。
  - 画面自己画。画了黑球盖住怪的，传 `cover: true`，被盖住的小怪不画血条。

### 6.2 融合
- 在 `config/fusions.js` 的 `PAIRS` 里加一项：`{ els:[a,b], host:'技能id', name, desc, dmgMul?, dual?, mods:{…} }`。
  - `desc` 就是游戏内卡片文字，写给玩家看。
  - `result:'新技能id'` 表示两个都消耗，合成一个新技能（新技能本身要在 weapons.js 里 `hidden` 并注册）。
  - `reserved` 表示预留，不开放。
- 主体技能类里用 `this.mod('xxx', 默认)` 读取 mods。新增的 mod 键要补进文件头的注释清单。
- 替换已有组合时，旧的那一行**注释掉保留**。
- 双属性伤害：一半按融合元素（触发反应），一半按另一元素（单独算抗性和地图环境），在 `combat.hit` 里通过 `secondElement` 处理。
- `PROJECT_GUIDE.md` §4.5 的融合表是由配置生成的，改了 PAIRS 要同步那张表。

### 6.2b 觉醒（原「普通专精」，ES-SPEC-01 / ES-MAIN-01）
- **12-24 起「专精」和起始技能的两档「觉醒」合成一个，叫觉醒**：每个技能两种（甲 `SPECS`，乙 `AWAKEN_B`，键 `id` / `id.b`），含主角技能；`dmgMul` 是觉醒后的伤害倍数（`WeaponBase.formMul`）。代码里仍叫 `spec`，存档键没变。
- 配置在 `config/specs.js`，键是技能 id，`mods` 走 `WeaponBase.mod()` 的专精层（顺序：融合 → 觉醒 → 专精 → 共鸣）。技能类里用 `this.mod('xxx', 默认)` 读，`this.spec` 不为空表示已专精。
- 条件（`UpgradeSystem.specChoices`）：满级、未融合、不是合成技能、没专精过。专精后 `fusionChoices` 跳过它（主体 / 材料都不行）。
- 选卡：专精卡和融合卡一起进 `draft` 的同一个候选位，`groupFusion` 合成一张卡（`pairs` 里 kind 可能是 `fusion` 也可能是 `spec`）；`LevelUpScene.inspect`（底部面板详情，`openSpec` 是旧名字）写名额、是否主动、`forfeits`（本局放弃的配方，超过 5 种可展开），点「确认觉醒」才生效。
- 存档：快照里每个技能的 `spec` 字段（值是技能 id）；有内部状态的（土岩甲层数）放 `saveState`。
- 站着不动能不能活（ES-WARD-01，`systems/ward.js`）：改控制、击退、挡弹、回血或融合以后，跑 balance.yml `groups=afk`（单个元素，不该能一直挂下去；不要求必死，负责人 12-25：「其实我也没说必须得死」，别为此专门削弱）和 `groups=intel` 的 `@whole=1@rules=2@afk=0.75`（整套，不该比设计文档第七节低）。护体只在站定时有，别改成一直生效。
- 新增 / 改一种觉醒：改 `config/specs.js` → 技能类里读 mod → `check-spec.mjs`（机制）、`check-main-rules.mjs`（十八种都能选、存得回来）。

### 6.2c 移植 Codex 试映特效（fx-pen / fx-ports）
- Codex 的演出常先做在独立试映页（`tools/evolution`、`tools/fusion-lab`，canvas 2D）。接入时**画面也要搬**，不能只接玩法（12-15 负责人指出过）。
- 画笔 `systems/fx-pen.js`：和试映同名的 `line / ball / glow / poly / star / ribbon / arc` + `save / restore / translate / rotate / scale`，可以逐行对照搬；`glow` 用 'glow' 贴图代替径向渐变；三层：`add()` 人物上方 ADD、`normal()` 人物上方普通、`floor()` 地面 ADD。
- 移植代码放 `systems/fx-ports.js`，`ElementArt.update` 只负责分派（ElementArt 是 Codex 的文件，尽量少改）。数量按 `art.q`（特效档位）缩减。

### 6.3 主角元素与主动按钮（ES-MAIN-01，设计见 `docs/design-main-element.md`）
- **规则版本** `run.rules`：2 = 新规则；1 = 12-24 以前开的局（快照里没有这个字段），按老规则打完：没有按钮、主角不能融合、两档觉醒、主动专精。`GameScene.setRules(n)` 是唯一入口，老规则的测试在开局后调 `setRules(1)`。
- **按钮**：配置 `config/actives.js`（九个，`act` 里是数值；`ACTIVE_POWER` 按主角技能等级和是否觉醒 / 融合乘伤害），效果 `systems/main-actives.js`（每个一组 `start / run / draw / guard`），调度在 `systems/actives.js`（`setMain / trigger / hit / power`）。伤害记账单独一行「主动 · 名字」。
- **按钮的边界**：只补这个元素最差的一项，不比本行的元素强；推怪一律往主角外面推；暗的按钮不碰子弹（负责人 12-24）；水的按钮不再加保命。
- **旋风场上满了**：放不下的记在 `Tornado.owed`，空出位置就补，最多 `owe` 个（`config/weapons.js` tornado，REVIEW），不往下一次攒；融合后另放的普通旋风（`avoidOf`）不欠。测试 `check-gale-owe`，量的脚本 `measure-gale`。
- **冷却对每个技能都要有用**（ES-HASTE-01）：一直在打的技能（光、毒沼、火、冰甲）缩的是两下之间的间隔，每一下的伤害不许跟着变少。以后真做了不吃冷却的技能，把基类的 `usesCooldown` 覆盖成 false，就不会因为它发「咏唱加速」。测试 `check-haste-card` 九个元素都真打一遍，光和毒要求真的变多，别的只报数。冰棱完整的一下还是 0.45 秒一次，冷却缩短的部分按比例补成「只有伤害」的下数、不多冻（ES-HASTE-02）。
- 纯毒只吃一半（ES-HASTE-03）：`trail.pure.hasteGain`，算法 `config/weapons.js partCd`，卡上的数字 `skill-numbers.js` 用同一个。一地东西各自定时结算时要错开时刻（`trail.js`）：按「铺下的时刻 + 间隔」走，会和走路铺的节拍撞上，几十滩挤在几个时刻一起结算。
- 按路程触发的东西（ES-TRAIL-01，`trail.js walk`）：零头留到下一次、长帧补齐，不要跨过就清零，不然低帧率会少。测试换帧率比命中时，把怪钉在原地：离主角太远的怪会被挪回屏幕边，时刻随帧率变。
- 领域的光晕小图放内存（ES-PERF-03.i，`storm-celestial.js glow`）：大画布也在内存里，放显存每画一次要取回一次。`?halo=0` 切回。测试 `check-halo`。
- **按固定时间触发的效果**（光束的毒液、岩刺、裂地、吹飞落地）：间隔把零头留到下一次（`t += every`，不是 `t = every`）。测试 `check-ray-haste`；扫「加成反而变弱」用 `measure-gain`（`still` / `crowd` 的怪打不死，被围那一场只能当线索；下结论用 `ARENAS = ['kill']`，比打死多少）。
- **主角被融合用掉**：`WeaponManager.retire / keep`，留在 `weapons.kept`，伤害 × `KEPT_MUL`（旋风不减，并且不再另放一份 ES-FUSE-12 的旋风），不占格。要找主角技能用 `weapons.mainInst`，要遍历场上在放的全部技能用 `weapons.live()`，别直接读 `owned`。
- **水越推越近**：`config/weapons.js` nova `tire`，同一只怪接连被推时每次 × 0.6（只管纯水）。

### 6.3a 旧：起始元素的两档觉醒（只给 12-24 以前开的局）
### 6.2d 火流（systems/flame-stream.js，ES-VFX-29）
- 火要像气体，不能像一根跟着手转的棍子（负责人 12-23）：离手越远，画的是越早以前瞄的方向（末端晚 `REACH` 秒），用 Phaser 的 `Rope` 把 `fire-stream` 序列帧沿弯过来的火流铺开；火离开的地方按扫过的面积留余火（`fire-lick`，一行一种、从左到右烧尽）。
- 不转、不走时必须和整张旋转的旧画法是同一张画（`check-flame-turn` 逐像素比）。只管画面：伤害、范围、转向速度在 `weapons/flame.js`，新旧画法打到的次数和伤害要一样。
- 变淡的火要同时往暗红走（`cool()`）：黄色变淡后叠在深蓝地面上会发青绿。
- 改余火贴图：改 `tools/art/fire_lick.py`（只用 Python 标准库）再运行一次。

### 6.3 起始元素与觉醒
- 在 `config/mains.js` 配置。觉醒 mods 由 `WeaponBase.awakenWith` 合并：`xxxMul` 相乘，`xxxAdd` 相加，其他键直接覆盖；伤害倍数相乘。
- 起始技能不能融合，所以觉醒 mods 和融合 mods 不会同时存在。
- 名额：起始技能 + 最多 6 个元素技能（`MAX_SKILLS`）。被消耗的材料也占名额。

### 6.3b 觉醒路线（攻势 / 守势）
- 数据在 `config/mains.js`：`route`（原两档觉醒的方向）+ `alt`（另一条，`offer: false` 可停发新卡但仍能读档）。只用 `routesOf / awakenDef / defaultRoute / offeredRoutes` 取定义。
- 流程：第一次觉醒出二选一卡（带 `routes`）→ `LevelUpScene.openRoutes`（底部面板两个方向 → 详情带二觉预告 → 确认） → `UpgradeSystem.applyAwaken` 重查后写入 `inst.route` 并 `awakenWith`。
- 形态有储能 / 冷却时实现 `saveState() / loadState(st)`，`run-save` 会存（防读档套利）。
- 新增一条路线：在 `alt.awaken` 写两档 mods → 技能类里用 `this.mod()` 读 → `check-forms` 加用例。

### 6.4 击退 / 控制
- 击退位移约等于 `kb × 0.1335` 像素（60 fps，衰减 e^-8/s），即 `KB_PER_PX = 7.5`。要把怪推到某个距离，就用 `目标像素 × KB_PER_PX` 算 kb，并传 `rawKnock: true`。
- 距离衰减统一用 `core/math.js` 的 `inverseFalloff(d, r, d0, k)`，取值范围 [1 → 0]，形状是 `(1−t)/(1+k·t)`。土系从接触距离 `d0 = player.radius + e.radius` 开始算 t。
- **爆心在怪身上的爆炸**（毒爆、超载、崩裂、陨火、回燃、破浪、地刺，ES-BLAST-01）：`combat.damage` 传 `blast: true`，走 `enemy-manager.blastReact`——往爆心外推，但不推向主角；几个一起炸不叠加。新做这类爆炸都要带上。以主角为中心的击退（水波、岩盾、炸弹）不用。
- 一切控制都要乘 `ccMul`，击退还要乘 `(1 − kbResist)`。都在 `hitReact` / `status` 里统一处理，新技能不要绕过 `combat.hit` 直接改敌人坐标。黑洞吸附这类「拖拽」也要按 `ccMul` 缩放（`check-tenacity` 会拿韧性 0 和 50 的怪逐项比）。
- **吸力**（ES-PULL-01）：离中心多远吸多狠统一问 `config/pull.js` 的 `pullAt(距离, 黑球半径, 外圈半径)`。吸力比怪走路快才算抓住：抓住的不咬人、推不走、身子不占地方；没抓住的只是走得慢一点，照样会咬人。这些都在 `BlackHole` 里，新技能不要自己再写一份。
- **怪的身子占多大地方**：`e.room`，0 = 不占（别的怪能穿过去），1 以上 = 原来大小。黑洞每帧写 `e.roomTo`，`enemy-manager.update` 用完清掉；没人拉了在一秒里慢慢长回来，散开的速度有上限（`config/pull.js BODY`），不会一下子弹开。判定打没打中仍然用 `e.radius`，不受影响。

### 6.5 音效（`systems/sound.js`）
- 调用：`Sound.play(name, arg)`。会先检查 `MIN_GAP`（同名声音的最小间隔），再按 `DUCK` 压音量：0.6 秒内同名声音每多响一次，音量 ×1/(1+k·n)。
- 新音效就是在 `voice(name, arg, t)` 的 switch 里加一个 case，用现成的积木拼：
  - `tone(freq, dur, {type, vol, to, delay, attack, lp, rev})`
  - `noise(dur, {filter, freq, to, q, sweep, brown, rev…})`
  - `crackle(count, span, …)`
  - 变体用 `arg` 或随机数切换，音高要带随机微调。
- 持续音（雨、呼啸、黑洞低鸣）：在 `makeHold(name)` 里定义，技能**每帧**调用 `Sound.hold(name, level)`，停止调用约 0.3 秒后自动淡出。不用手动停。
- 总线结构：master（0.6）→ 压缩器 → 输出，外加一路混响发送。大量同时发声不会爆音，但新音效的音量仍要和 hit / zap 对比着调。
- 设计经验（来自用户反馈）：
  - 高频触发的声音要准备多个变体，避免机械重复。
  - 「重」的部分要限频，例如雷声的隆隆 0.45 秒内只响一次。
  - 持续伤害不要每跳都响。
- 新音效名要加进 `check-1214.mjs` 的合成检查列表。

### 6.6 美术
- 新贴图分三步：
  1. 在 `tools/art/sprites.py` 写绘制函数。白色绘制，运行时用 `setTint` 按元素着色。
  2. 在 `build.py` 的 `SPRITES` 里注册。
  3. 把 key 加进 `BootScene.SPRITE_KEYS`。
- 生成：`python3 -I tools/art/build.py <名字…>`，会同时重写 `palette.js`。
- 本机没有 PIL。要看效果，用脚本里的 Canvas 把贴图合成到一张 PNG（放 scratchpad），再用 Read 看；或者直接看 CI 截图。
- 颜色只用 `palette.py` 里的元素色。三层亮度：地面暗 → 怪物近黑剪影 + 发光眼 → 主角和技能最亮。
- **Codex 母图接入**（12-15 起）：母图放 `docs/art/…`，不进 APK。按 README 的切帧表写进 `tools/art/hud_assets.py` / `world_assets.py`，`gh workflow run art.yml` → 下载 artifact `ElementStorm-art` → 看一眼 → 复制进 `www/assets/` 提交。
  - 贴图按显示尺寸 2 倍打包，运行时缩放 = 显示尺寸 ÷ 贴图尺寸（敌人的 `e.texScale` 要和呼吸 / 朝向 / 精英倍数相乘，`death-fx` 直接复制 scale）。
  - SVG 用 `load.svg(key, path, {width, height})` 按 2 倍显示尺寸栅格化。
  - 图集按 key 查帧（`fusion-art.js`），不要按名字或排序位置；缺图只回退那一项。
  - **平铺地面**（T-035）：Codex 的地面母图是单屏取景，不能直接平铺。`meadow_tile.py` 用「首尾重叠 + 最小色差接缝」做无缝（不镜像、不错位复制，否则同一张图里会出现重复草簇），art.yml 的 artifact 里 `tools/art/out/meadow_corner.png`（四张交汇点居中）用来肉眼看接缝。不透明大图用 JPEG（4:4:4）。新关卡照这个脚本改母图路径即可，再在 `WORLD_GROUNDS` 加一项。

### 6.7 敌人 / Boss / 关卡
- 怪物数值和元素抗性（`elementMul`）在 `config/enemies.js`。行为写在怪物的 `behavior: { type: ranged | exploder | charger | blink, … }` 字段里，执行在 `behaviors.js`；没有这个字段就是普通追击。
- Boss 技能在 `config/bosses.js BOSS_SKILLS`，类型有 `ring`、`bolts`、`blink`、`pull`、`chill`、`enrage`，执行在 `systems/bosses.js`。
- 关卡在 `config/stages.js`：地面贴图、氛围粒子、刷怪表、倍率、Boss 时间表、`elementBias`。
- 刷怪位置：`config/enemies.js SPAWN`——贴着屏幕边外 60 像素刷（精英 90、首领 150），走远了超过 320 像素就挪回边上（`Spawner.edgePoint` / `recycle`）。主角在跑的时候正前方留一条路，被甩掉的怪从身后或斜前方来，**不许再往主角前进方向上堆怪**（ES-SPAWN-02，[走位的空间](docs/design-spawn-kite.md)）。
- 敌情（ES-INTEL-01，`config/intel.js`）：主线每一局开头 90 秒 + 中段一波换成同一类怪（虫潮 / 重甲 / 突袭），开战前写在主界面和关卡卡片上。`applyIntel(stage, id)` 只换刷怪表，每秒总经验和原来一样；这一局是哪一类存在 `run.intel`（续局沿用）。这几段出来的小怪「怕」`INTEL[id].fit` 里的元素（`e.fears`，`combat.damage` 里 × `weak`，怪自己的抗性不低于 1 再乘；精英、首领不吃）。各地图出什么怪在 `CAST`。改完跑 `check-intel` 和 `balance.yml -f groups=intel`；调数时在 ids 里写 `voidorb.armor@weak=1.5@thick=2`，不改代码就能并排比几组数。
- 掉落物被吸过来的样子（ES-PULL-02）：`core/pull-look.js`，晶体和金币共用，只改大小和抬高，不碰位置。测试 `check-pull-look`。
- 按住底栏一格看说明（ES-HOLD-01）：字在 `systems/slot-tip.js`，画在 `scenes/slot-hold.js`；只读摇杆的起点和偏移，不加触摸监听，底栏起手走路不受影响。测试 `check-slot-hold`（`sandbox(argv, { touch: true })` 才收得到触摸）。
- 飞行怪的影子（ES-FLYER-01，`enemy-manager.drawShade`）：看 `config/enemies.js flying`，剪翼鳐在 `foes.js` 里自己画。测试 `check-flyer-shadow`。
- 再生精英的提示（ES-REGEN-01，`systems/affixes.js drawHeal`）：准备 / 在回 / 被打断三种画法，共用一个 Graphics，只画不改数值；`sign` 是给测试读的计数。测试 `check-regen-sign`。
- 怪潮（ES-WAVE-01，`config/intel.js applyTide / TIDE`）：主线关底首领前 75～45 秒，用这张图「虫潮」的怪，单只血 ×0.45、每秒总血量和经验 ×1.4，场上到 160 只先不来。第 1 关第一次通关前、无尽、每日、训练场都没有。机器人对照用 `@tide=0` 关掉。
- **会突进的怪**（冲刺 / 瞬移贴脸 / 冲过来自爆）：任何模式开局 30 秒不出，90 秒内场上最多 1 只、隔 12 秒一只，精英也不用它们（`DASH`，`Spawner.draw`）。负责人要求，新增这类怪时 `behavior.type` 要写对，`isDasher` 才认得。
- 瞬移怪（雷灵、暗影）怕光（ES-COUNTER-01，`LIGHT_HOLD`）：带着光系技能时提前 0.9 秒亮出落点，落地后光束优先照它，被光照到 2 秒内不能再瞬移（`Behaviors.expose` / `aimBlink`）。第一次被贴身时出一次说明。
- 通关：关底首领倒下后停止刷怪，**清完场上的怪才算通关**（`systems/sweep.js`，ES-SWEEP-01）；HUD 首领血条换成「剩下的敌人」。
- 新怪要有元素抗性或弱点，并在开局横幅里预告。

### 6.7b 技能学完以后的升级（技能点，ES-POTION-01）
- 没有别的卡可选（`upgrades.onlyPotions()`）时升级不弹窗，存成技能点（`gs.potions`，代码里沿用 potion 这个名字，玩家看到的都叫「技能点」）。数值在 `config/upgrades.js POTION`，最多存 30 点。
- **存着的点一有得学就自动弹出选择窗口**，一点选一次（`takeBack`，每秒看一次；真的学了东西马上再看）。进无尽名额变多时调用 `potions.wake()` 立刻弹。以后再做会让可学的东西变多的内容，也调一次 `wake()`。
- 窗口里「先存着」不扣点、不给跳过的金币，也不再自动弹；这时按钮上写「学」，点它重新打开。没得学时点按钮才是回血（每点 30%，隔 3 秒），或者点「强化」换生命上限 / 减伤。
- 升级卡里再加新的种类时，记得它算不算「有得选」（`onlyPotions` 看的是候选里除了药水还有没有别的）。
- **站着不动要会死**（设计红线；2026-12-25 起放宽：一个元素不能挂机，几个元素搭起来可以）：改技能点回血、生命上限、减伤之前先跑 `tools/test/balance-potion.mjs`（主角不动、只用技能点回血）。2026-12-24 的结果（秒，以前弹回血卡 → 手里 3 点 → 再把 20 次强化全点满）：

  | 场面 | 贴身流（火水冰土毒） | 远程流（电风水暗毒） |
  |---|---|---|
  | 第 3 关第 5 分钟 | 17 → 22 → 110（关底首领被打死，过关） | 23 → 34 → 58 |
  | 第 7 关第 5 分钟 | 9 → 14 → 120 秒没死 | 8 → 60 → 109 |
  | 无尽第 10 分钟 | 14 → 53 → 96 | 24 → 45 → 61 |

  第 7 关那个 120 秒没死的是极端假设：第 5 分钟才 30 级左右，正常玩不可能已经攒出 20 次强化。每格只有一局，只看方向。
  手里攒满 30 点、不换强化（同一天，上限从 9 提到 30 以后测的；贴身流 / 远程流）：第 3 关 28 / 74（关底首领被打死，过关），第 7 关 14 / 77，无尽 21 / 49。点再多，每 3 秒也只能回 30%，站着不动照样死。
- 机器人脚本自己处理升级的，要自己回血：`if (gs.potions && p.hp < p.stats.maxHp * 0.5) gs.potions.drink()`。

### 6.8 测试面板（测试版）和训练场
- `scenes/DebugScene.js`，入口是 HUD 的「技」按钮。训练场（`gs.training`）里正式版也有这个按钮，面板多一行「技能等级 1～5」「被动满级」「暗吸力」「毒沼」。
- **训练场在完成开发之前一直开着**（负责人 12-24：「训练场开着啊 在完成开发之前都开着 方便我测试」）：主界面的入口、面板里的测试开关都不收、不隐藏，哪怕那条规则已经定了；合进 main、打安装包也一样。
- **看技能效果、对比数值先用训练场**：怪的种类、只数、血量固定，没有元素环境，顶上写最近 5 秒的每秒伤害；天赋、研修、角色按自己的存档算。
- 换一批敌人（ES-TRAIN-02）：顶上「敌人：… ›」，六批在 `config/training.js foes`，`Training.nextFoes()` 换下一批；第一批没写 crowd / hp 的用 `TRAINING.crowd / hp`。训练场的怪都带 `free`，打死不给任何东西。测试 `check-train-foes`。
- 点了直接获得技能，**不做冲突判定、不消耗**。组合技是独立实例，键为 `pair:n`；觉醒版键为 `awk:id`。
- 存档快照（`run-save.js`）会保存这些独立实例。
- 改 `owned` 的键结构时，`run-save` 和 `check-1213` 要一起改。

### 6.9 写回归测试（照着 `tools/test/check-1214.mjs` 抄）
1. `page.goto(url)`，等 Menu 激活。
2. `Menu.startStage(1, true, '起始技能id')`，等 Game 场景激活。
3. 屏蔽干扰：`gs.openLevelUp = () => {}`、`gs.spawner.update = () => {}`、`gs.bosses.update = () => {}`，并把主角血量调高。
4. 手动摆怪：`gs.enemies.spawn('slime', x, y, hp)`，设 `e.speed = 0`。
5. 获得技能：`gs.weapons.add(id)`，然后 `owned.get(id).level = 5`；融合用 `gs.weapons.fuse(host, mat, PAIRS.find(…))`。
6. 用 `gs.update(0, 33)` 手动推进逻辑（每步约 33 ms），然后测距离、状态、计数，**只返回纯 JSON**。
7. 末尾写断言，失败时 `errs.push('ASSERT: …')`；最后输出 `{…report, errors: errs}`。
8. 截图用 `page.screenshot`，文件名带前缀，例如 `1214-*.png`。
9. **触控测试**（`check-tap.mjs` / `check-hud-v4.mjs`）：`browser.newContext({ hasTouch: true, isMobile: true })`，`ctx.newCDPSession(page)` 发 `Input.dispatchTouchEvent`。
   - touchStart / touchMove 列出当前所有按着的点；**touchEnd 列出这次抬起的点**（空 = 全抬起）。
   - 逻辑坐标换 CSS 坐标按 `canvas.getBoundingClientRect()` 比例算。
   - 每个用例从新局开始（清场价格会递增）。

10. **等游戏走几秒，用 `lib/watch.mjs`，别用现实时间掐表**（T-148）：`const W = await watch(page)`（在 `goto` 之前），再 `await W.until(() => 条件)`。慢机器每秒不到 5 帧，引擎每帧只算 1/60 秒，走 6 秒要 361 帧。它只在没有进展时失败，还会说清是卡死、暂停、切后台还是循环停了。
11. **`page.evaluate(() => 某某.start(…))` 要加花括号**，条件里也别返回对象：不加会把整个场景搬回测试端，内存撑爆，看着像卡死。
12. 量数据的脚本要核对场景真的摆出来了：敌人上限 260，满了以后 `spawn` 什么都不放，也不报错。

### 6.10 随机数与战斗事件（路线图 A 底座）
- **随机**：不要写 `Math.random`（CI 会拦）。会影响结算的（伤害、暴击、目标、位置、掉落、选卡、怪的行为）用 `rand()`，只影响画面和声音的用 `fxRand()`，都从 `core/rng.js` 引。拿不准就用 `rand()`。表现随机用多少次都不会改变逻辑结果，这是「低特效结算不变」和种子复现的前提。
- **事件**：`gs.bus.on('kill', (ev) => …)` 返回取消函数，场景关闭前要取消（总线跟着 Combat 每局新建，一般不用管）。payload 字段见 `events.js` 文件头。发事件前先 `bus.has(type)`，没人监听就别建对象。监听里可以照常调 `combat.hit / damage`，深度上限会截断无限连锁；需要「同一只怪同一帧只触发一次」就给 `emit` 传 key（例如 `e.serial`）。
- 新技能每次施放调一次 `this.newCast()`：记账的施放 ID 和 `cast` 事件都靠它。

### 6.11 存档加字段
- `save.js`：`SAVE_VERSION` 加一，`fresh()` 里加默认值，`MIGRATIONS[旧版本]` 写一个旧 → 新的函数（只加不删）。`check-core` 的 save 部分照着加断言。
- 进行中一局的快照（`run-save.js`）加字段要能读旧快照（没有这个字段时按默认）。

### 6.12 试验玩法（V3.1，T-103～T-130，分支 `feat/v3-phase1`）
- 开关在 `config/trials.js`，默认全关，只有测试版的 设置 →「试验玩法」能打开。开局时记进 `run.trials`，续局照旧，每日挑战 / 训练场 / 试炼题不带。
- **写新试验**：`TRIALS` 加一条，写清 `group`（面板的哪一页，一页最多 8 个）；战斗里判断用 `Trials.on(run, 'id')`，局外界面用 `Trials.picked().includes('id')`；没打开时结果、随机数、存档要和原来完全一样，测试里要有一条「关着」。

| 开关 | 代码 | 测试 |
|---|---|---|
| `pace` 开场节奏 | `systems/xp.js`、`config/upgrades.js PACE` | check-trials |
| `storm` 元素风暴 | `config/storm.js`、`systems/storm.js`（充能、风眼、续局）、`storm-fields.js`（电冰暗）、`storm-fields2.js`（火水风土毒光）、`storm-art.js`、`storm-art2.js`、`scenes/hud-storm.js` | check-storm、check-storm-six |
| `clear` 画面清爽 | `systems/clarity.js` | check-numbers、check-trials |
| `hunt` 定向刷核心 | `systems/hunt.js` | check-hunt |
| `grow` 成品成长、觉醒深化 | `config/growth.js`、`weapon-base.js growWith` | check-grow |
| `land` 地上的机关：第 1、2 关草丛和水洼 | `config/land.js`、`systems/land.js`（什么时候放在哪）、`terrain.js` 的 rules | check-land |
| `land` 第 3～7 关：地缝、冰面、雷柱、孢子、引力井 | `config/land.js` 里带 `more` 的五条、`systems/land-more.js`（`Ground` 继承 `Terrain`）、`enemy-manager.js` 的 `e.iceT` | check-land-more |
| `vows` 改名额的遗物 | `config/relics.js`、`systems/plan.js`（还凑不凑得齐） | check-vows |
| `charms` 七件元素遗物 | `config/relics.js`、`systems/relic-acts.js`（效果和什么时候出）、`actives.js` 的 `pay` / `startEcho` | check-charms |
| `events` 三种地图事件、诅咒宝箱的怪潮（`SIEGE`） | `config/map-events.js`、`systems/map-events.js` | check-map-events |
| `seal` 刻印 | `config/seals.js`、`systems/seals.js`、`main-actives.js`、`chain.js` | check-seals |
| `study` 研究奖励 | `config/research.js RESEARCH_GIFTS`、`systems/research.js claim` | check-study-gifts |
| `quiz` 九道试炼 | `config/quiz.js`、`systems/quiz.js`（补怪在 `fill()`，计数在 `WATCH` 指的方法里，只旁听技能状态，不改技能） | check-quiz、check-quiz-2（带照提示走位的机器人） |
| `why` 战后一句话 | `systems/explain.js` | check-quiz |
| `night` 噩梦：混地形；噩梦 2 起首领抢风眼 | `config/land.js LAND_NIGHT`、`systems/land.js`、`terrain.js melt`；`config/storm.js RIVAL`、`systems/storm-rival.js`、`enemy-manager.js` 的 `e.lure` | check-land、check-rival |
| `night` 噩梦 3：自选两条规则 | `config/nightmare.js`、`systems/nightmare.js`（`Nightmare` 局外、`NightRun` 局内，`run.oaths`）、`hub-panels.js nightPanel` | check-nightmare |
| `links` 元素连锁 | `config/links.js`、`systems/links.js`（听 `reaction` 和 `spread`） | check-links |
| `kin` 元素生态 | `config/kin.js`、`systems/kin.js`（精英护盾打碎：`WARD_BREAK`、`wear()`）、`behaviors.js` 的 `e.coolT`；精英词缀怎么凑：`config/affixes.js` 的 `AFFIX_CLASH`、`systems/affixes.js` 的 `roll()` | check-kin、check-ward-break、check-elite-pairs |
| `feats` 角色履历 | `config/feats.js`、`systems/feats.js`（`Feats` 局外、`FeatRun` 局内）、`character.js hold / release`、`CharacterSelectScene openFeat` | check-feats |
| `golem` 首领新打法（七个） | `config/bosses.js GOLEM / JELLY / MOVES`、`systems/golem.js`、`systems/jelly.js`、`systems/boss-moves.js`（另外五个共用一套骨架 `Moves`） | check-golem、check-jelly、check-moves |
| `atlas` 图鉴详情、借构筑去训练场 | `systems/atlas.js`、`scenes/codex-atlas.js`、`training.js Training(gs, kit)` | check-atlas、check-try-fusion |
| `shift` 无尽轮换 | `config/endless.js SHIFT`、`systems/endless-shift.js`、`config/intel.js shiftSeg`、`spawner.force` | check-shift |
| `hall` 圣所展陈 | `systems/hall.js`、`scenes/HallScene.js`、`config/map-notes.js`（每张图两句话） | check-hall、check-map-notes |
| `fall` 倒下与复活 | `systems/fall.js`、`entities/player.js fatal`（最后一下是谁、从哪儿来） | check-fall |
| `sets` 天赋预设 | `systems/talents.js Presets`、`config/talents.js TALENT_SETS` | check-talent-sets |
| `book` 收藏构筑 | `systems/book.js`、`LevelUpScene starred`、图鉴「收藏」 | check-book |
| `replay` 复盘 | `systems/replay.js`（每 30 秒一段）、`scenes/replay-view.js` | check-replay |
| `week` 每周风暴 | `config/weekly.js`、`systems/weekly.js`、`scenes/text-entry.js`（打一行字的网页表单） | check-weekly |

- 研究 Lv6 的风暴变体在 `config/storm.js STORM_ALTS`，读风暴的数一律走 `storm.cfg(el)`，别直接读 `STORMS[el]`；Lv9 称号在 `config/research.js TITLES`。
- 每周风暴和每日挑战走同一条开局路：`gs.daily` 不为空就是其中一种，`gs.daily.week` 才是每周；写名字用 `Weekly.label(键)`。它不带核心、天赋、研修（`studyFair`），新加局外养成时记得也在这里关掉。
- 会伤主角的地块要在 `Ground.risky(x, y, 留多宽)` 里认出来，机器人靠它躲；首领的新打法同理（`tools/test/lib/run-bot.js` 的 `drawn`），不然量出来的难度是假的。
- 反应之后带出来的动静（传开、溅开）发 `spread`，`Reactions.tell(n)` 要放在算完伤害以后。
- 首领要改打法就写一个 driver：简单的照 `systems/boss-moves.js` 继承 `Moves`，写一张时间表 `steps` 就行，`bosses.driver` 在的时候原来的出招不走；手工摆首领的测试要设 `bosses.bossId`，不然 HUD 会报错。
- 局外的回血倍率用 `player.healMul`，持续掉血用 `player.bleed(数, 来源名)`，不要直接改 `hp`。
- 研究奖励：没做的写 `made: false`，做好了改成 `true`，等级早就到了的存档下次进主界面自动补一次。别先写「已解锁」。
- 挨打来源：`player.takeDamage(数, 种类, 来源名, 打人的东西)`。第三个给结算说明用；第四个给倒下定格画来路用：子弹带 `x y vx vy`，圈带 `x y r`，怪直接传怪。新加伤害来源时都带上。
- 写这类测试用 `tools/test/lib/sandbox.js`：开一局停住，`T.go(秒)` 按固定步长走，`T.learn / fuse / wake / mob` 摆局面。主角坐标是只读的，要用 `p.sprite.setPosition`；离主角太远的怪会被挪回来，地块要先挪到身边再摆怪。
- `page.evaluate` 只带回数字、文字、真假。箭头函数直接写 `scene.resume()` 会把整个场景带回来，测试进程内存会爆。
- **同种子整局记录**（T-108）：`gh workflow run balance.yml --ref 分支 -f groups=record -f seeds=10 -f seconds=20 -f ids="flame.1+4@els=wind@trial=grow@side=a"`，一个 id 一个任务。选项见 `tools/test/record-run.mjs` 文件头。只用来前后比，机器人打得比人差。

### 6.13 第二轮试玩与回归（T-131～T-138，分支 `feat/v3-playtest`）
- **一键配置**：`config/trials.js TRIAL_PRESETS`（plain 全关、pick 推荐七样），`Trials.preset / diff / use / before / restore`。第一次从自己那套切走时存进 `Save.data.trialsBefore`。加新试验不用动它；要进推荐名单先看依赖。
- **双元素新画面**：`systems/trio-art.js`，五个武器在 `element-art / chain / flame / guard / laser / tornado` 里触发。三元素技能要排除（`w.triad`），不然会被画成它的前身。
- **停下来之前先存**：`GameScene.keepRun(now)`。新加会让战斗停住的界面（选择、教学）时，要在划掉「还欠一次」**之前**调它，弹出来再存就丢了。
- **能点的范围**：360 宽的手机上不小于 40 像素 = 80 个游戏像素。文字按钮用 `scenes/touch-pad.js touchPad(文字, 左右, 上, 下)` 只放大热区；容器直接 `setSize`。`check-phone` 会量主页、首领战、选卡、暂停、结算。
- **首领和地形要有路**：预警至少 = 半径 ÷ 230（基础移速）+ 0.25 秒反应 + 一点余量。`check-dodge` 把七关都搜一遍；新招的危险放在 `driver.marks`、`bosses.slams / pools / shots` 里它就认得，放别处要在它的 `list()` 里加。
- **前后开销**：`balance.yml` 的 `groups=perf ids=duo`（`perf-duo.mjs`）从标签取旧版文件，同一台机器旧新新旧各跑一遍。没有显卡，只看「画几毫秒、传几毫秒」，别看帧率。
- **拿旧版真文件玩出存档再升级**：`check-upgrade`。改存档结构时跑它。

### 6.14 核心整理（T-139～T-146，试验玩法 `loot`，分支 `feat/loot-followup`）
- 算账都在 `systems/loot-plan.js`：`where(元素)` 去哪刷、`best(结算)` 战后看哪枚、`plan(现在, 换成)` 得失、`Kits` 两套搭配、`afterScrap` 分解以后。都是「看」，不写存档；只有 `Kits.save / wear / rename / drop / release` 会写。
- 弹窗在 `scenes/loot-view.js`，核心页、图鉴、结算页共用。新加入口时传 `go / onClose`，关掉以后引用由那一页自己清；返回键在 `main.js` 先关 `lootBox / whereBox`。
- 搭配存在 `Save.data.runes.kits`（别用 `sets`：v0.1.20 会把它当编号列表读，退回旧版会报错），按核心编号认（`Runes.add` 发的 `id`，不会变）。别按数组位置认。
- `Runes.guard` 只看核心在不在搭配里，**不看试验开没开**（T-147：以前关掉开关就不护了，切到「推荐试玩」会被批量分解误拆）。凡是保护玩家东西的判断，都别挂在开关上。
- 背包占几格用 `Runes.used`（带着的不算），满没满用 `Runes.full`，别再拿 `list.length` 和 `RUNE.bag` 比。
- 定向第三场必得那枚的保底档在 `config/farm.js` 的 `HUNT.floor`（[普通, 噩梦]）。
- 结算里的核心早就入账了，弹窗只是拿出来看；`won.shown` 保证同一次结算只弹一次（通关后接着打无尽会再开一次结算页）。
- 要拿数字和真实一局对：`check-loot` 先记下 `plan().rows`，换上，再开一局比 `Runes.live / dmgOf`。

### 6.22 秘境和领域传奇（试验 `realm`，分支 `feat/tide-temple`）

- 数值 `config/realms.js`（REALMS 一张图一项，LEGENDS 领域传奇），规则 `systems/realm.js`：`Realm` 管目标、进度、掉落，`RealmRun` 管两边来怪、精英、首领退潮。测试 `check-realm.mjs`；机器人整局 `record-run` 加 `@realm=tide@legend=hourglass`。
- `gs.realm` = 现在打的是哪张秘境。它和每日挑战一样不耗能量、不写主线成绩、不能复活、没有随机事件，新写「主线才有」的规则时把它一起排除。
- 传奇刻在核心上（`r.d`），和刻印占同一个位置。开局写进 `run.legend`（进快照），`campaign-domain.js` 只看它。
- 掉什么开局就定（`run.realm` 的 u / v / w，进快照），连品质、词缀、档位都由这三个数算出来（`core/rng.js` 的 `streamOf`，T-169），**结算时不准再抽 `rand()`**；按局号只发一次。测试 `check-realm-drop.mjs`。
- 主线的核心也一样（T-177 / T-178）：`Farm.settle` 给每种来源一条 `rewardStream(run.seed, 名字)`（`core/rng.js`），只看开局种子。以后再加一种局内奖励，换个名字就行，**不要共用一条，也不要抽 `rand()`**。直接领取、任务送的没有战斗，仍用 `rand()`。测试 `check-loot-fixed.mjs`。
- `Save.data.realm` 可能缺字段（旧档、别的设备同步来的），一律走 `Realm.data()` 补齐再写（T-183）。从没解锁到两件都有的整条流程：`check-legend-flow.mjs`。
- 攒着选（`XpSystem.due`）：`since` 会被任何弹窗清零，`held` 是最早那次没选的升级等了多久，到 gap + wait 就放行（T-182）。测试 `check-chain.mjs`。
- 领域的满屏背景（`storm-celestial.js`）：特效「低」用半尺寸画布，两种尺寸各一张贴图，用到才建（T-180）。测试 `check-domain-fx.mjs`；画质不改变战斗由 `check-quality.mjs` 看着。
- 领域的战绩在 `CampaignDomain.tally`（只记不改，进快照），结算页和战报用 `legendText()`。攒能量一律走 `fill()`，别直接改 `charge`，不然沙漏多攒的数不准。
- 哪一件传奇起作用只问 `Realm.live()`；核心页要写的原因用 `Realm.why(r)`。
- 「秘境连着选卡」（试验 `chain`，数在 `config/game.js` 的 `CHAIN`；`inside: 'realm'` = 开关只在秘境面板里，不进设置页，设置页一页最多 8 个）：只在秘境里生效，只攒着选，不改经验。连着选时每选完一次都会存快照（`openLevelUp` 里的 `keepRun`）。

### 6.21 九系猎场第一批（试验 `foes`，分支 `feat/foe-families`）

- 怪在 `config/enemies.js`（flea / rhino / skate，带 `trial: 'foes'`，没打开时图鉴里不列），什么时候来、来几只在 `config/foes.js`，动作、排队、姿势在 `systems/foes.js`（ES-FOE-01），测试 `check-foes.mjs`，九种元素对照 `measure-foes.mjs`（不在全套里）。
- 角锤犀还是 `charger`（多了 lock / pant / stuck），所以原来管冲刺的规则（土截停、主动冰、主动风、免疫推拉）都直接有效；`bState` 3 = 喘气，4 = 卡角。
- `e.high` = 高飞：**贴地的伤害要跳过它**。现在跳过的有震地、地脊、岩刺、岩柱、泥浪、毒沼、陨石坑、风留下的痕迹；新写贴地技能时照着加 `|| e.high`。
- 占位图由 `tools/art/sprites.py` 生成，动作只用缩放、旋转、抬高摆；正式分件原画等 Codex。
- 实验场（技能面板右上「实验场」）六种各有一场，不用开试验。
- 第二批（分支 `feat/foe-families-2`，同一个开关，测试 `check-foes-2.mjs`）：霜绒 fluff、炭炉兽 stove、棘针射手 needler。
  - `e.openUp` 是受伤倍数，大于 1 多受（卡角、炭炉兽歇着），小于 1 少受（霜绒有壳挡着），每帧由 `foes.update` 重写。
  - 霜绒谁替谁挡是 `foes.line(e, 前面那只)` 连的；正面、侧面按主角在它朝向的哪边算，不看伤害从哪来。
  - 棘针就是普通敌方子弹（`behavior.needle` 只改形状），冰晶、截光、吸弹都直接管用。
- 第三批（测试 `check-foes-3.mjs`）：运兵虫 carrier（放 larva）、缝魂祭司 priest、围猎石傀 stalker。
  - `e.free` = 放出来、拉起来的怪，**什么好处都不给**：经验、金币、碎片、领域充能都要跳过它；新写「打死怪给东西」的地方照着加 `if (e.free) return`。
  - 石傀三只共用 `e.team`（站位、示意、合拢的状态都在里面），少于两只就是普通追人。
  - 怪身上的新字段别叫 `body`：那是 Phaser 精灵自己的，写进去退出场景时会报错。
  - 轮换起点 = `(第几批 + (关数 − 1) × FOES.shift) % 9 批`。一关只够来六七批，从头轮的话后面几种永远见不到。

### 6.20 主线元素领域（Codex 写，T-156 审核；分支 `feat/domain-review`）

规则 `systems/campaign-domain.js`、`domain-rules.js`、`domain-mods.js`，借旧风暴的 `Storm` 壳子（`gs.storm.domain` = 现在是领域）。试验开关 `domain` 和 `storm` 互斥（`config/trials.js` 的 `not`）。测试 `check-domain.mjs`，性能 `perf-domain.mjs`（不在全套里）。续局数据在快照 `storm` 里，`def.load(a, s, player)` 的参数别写反。

圣器、领域、三种新怪一起开的回归在 `check-trial-mix.mjs`（81 种搭配、复活、续局）和 `check-trial-mix-runs.mjs`（整局）。新加会同时生效的试验时，把它的 id 加进这两个文件的 `ALL`。

整局机器人在 `check-domain-runs.mjs`，从 `check-domain` 拆出来（2027-01-01）。领域的满屏画每步都重画，五局一起要四十多分钟，会把 CI 整组拖过 60 分钟；`run-bot.js` 的 `thin: 10` 让它隔 10 步画一次，只省时间、不影响对局，量耗时和截图前的几步照画。别的整局测试开领域时也该带上。

首关第一次提前（T-164，分支 `feat/domain-first`）：`DEBUT` 只在第 1 关没通过、这局还没放过时生效，状态是 `gs.storm.d.debut`，跟着存档走。领域自己打死的怪（来源以「风暴 · 」开头）不给充能。机器人加了 `@debut=0`（关掉提前，用来前后对照）和 `first.domainPick / domainFull / domainOpen / domainHit`。测试 `check-domain-own`；手动量耗时用 `perf-domain-foes`、`perf-domain-canvas`：要走整个场景（`game.scene.update`），只推 `g.step` 时粒子和动画不走，会越量越慢；领域画布每步都重画，量之前先空画一帧清掉积压。

### 6.19 元素圣器、昵称头像（分支 `feat/regalia`、`feat/profile`）

- 圣器：列表 `config/regalia.js`（键 = 元素），规则 `systems/regalia.js`（ES-REGALIA-01），页面 `scenes/RegaliaScene.js`，测试 `check-regalia.mjs`。一局里只认 `run.regalia`，开局写一次；按钮取自哪个技能问 `Regalia.skill(run, 起手)`，不要再直接用 `gs.mainWeapon`。「主动按钮是哪种元素」问 `Runes.button`，「主角是哪种元素」还是 `Runes.hero`。
- 昵称：`systems/profile.js`（ES-PROFILE-01），界面在 `scenes/account-panel.js`，和服务端的约定 `docs/account-profile.md`，测试 `check-profile.mjs`。资料不进存档；服务器回 404 就当没有这个功能。

### 6.18 日蚀、疾风射线（分支 `feat/solar-eclipse`）

- 日蚀：`weapons/eclipse.js`（ES-SOL-01）、`systems/eclipse-art.js`；测试 `check-eclipse.mjs`，看样子跑 `eclipse-shots.mjs`，比参数用 `fusion-weak.mjs` 的 `SUNS`。
- 会转的射线：配方写 `glide: true`，打法在 `Laser`（`pickNear / steer / seek`），参数在 `config/weapons.js` `RAY`。现在只有疾风射线用。
- 配方换成品（`result` 改名）时，旧局由 `run-save.js` 按配方换成新的，不用另写迁移。

### 6.17 真空射线第四版、吞吐（分支 `feat/eclipse-beam`；12-29 起不再合成，代码留着）

画面 `systems/vacuum-art.js`（ES-VFX-26），看样子跑 `vacuum-shots.mjs`（只截图）。吞吐 `weapons/laser.js` 的 `Vacuum`（ES-GULP-01，试验 `gulp`），测试 `check-gulp.mjs`，量强弱 `fusion-weak.mjs`（ids=light+void，`GULPS`）。打法（瞄准、限速转向、整条线、小激光）也在 `Vacuum`（ES-AIM-02），测试 `check-vacuum.mjs`。光束的朝向在 `b.steer.a`，和「指着目标」不是一回事：要用方向就读它，锁定的那只可能还没照到（`b.steer.off`）。`trialDesc` 写成 `'=…'` 表示整句换掉。贴图边长是 2 的幂时会首尾相接，边上要留一圈空像素。

### 6.16 泥石流留泥、换关提醒（分支 `feat/mud-trail`）
- 泥带在 `weapons/mudslide.js`（`beds`：扇形跟着泥浪铺，`half = π` 的是脚边那圈），数在 `config/weapons.js` `mudslide.mud`。掉血走 `combat.damage`，不走 `hit()`，所以不打断、不触发反应。
- 试验改了某个融合的效果，就在 `config/fusions.js` 那一项写 `trialDesc: { 开关: '接在后面的一句' }`，融合卡片和暂停页会自己接上（`Trials.desc`）。
- 换关提醒：`Hunt.nudge(选着的关)` 返回该去哪一关，画在 `scenes/HomeView.js` `drawNudge`。
- 比参数：`fusion-weak.mjs` 里 `MUDS` 多写几个名字，就会多跑几组 `fused~名字`。
- 拍技能的截图要让游戏真跑几秒：用 `T.go` 快进时粒子不会消失，会堆成一片假画面。

### 6.15 第四轮（T-148～T-155，分支 `feat/round4`）
- 发布只走 `android/publish.sh`（`check` / `release` / `summary`），别在 `android.yml` 里直接写 `gh release`。标签和提交对不上就停；同一个提交重发要勾 `replace`。脚本不移动标签。改它要跑 `check-release`。
- 不进全套、手动跑的脚本：`ward-probe`（慢帧对照）、`fusion-weak`（balance.yml `groups=weak`）、`perf-late`（`groups=perf ids=late`）、`hunt-cost`、`bag-old-client`。

## 7. 踩坑清单

- CI 的无头浏览器只有约 20 帧 / 秒，单帧时长又有上限（`LIMITS.maxDt`），按「真实时间等 X 秒」写的测试会比预期慢：要么按游戏时间 / 帧数等，要么手动 `gs.update`。
- **要逐帧可复现的测试**（比如同种子对比）：先 `game.loop.sleep()`，再用 `game.scene.update(t, 33.3)` 手动推进（`check-core` 的 `__step`）。直接调 `gs.update` 时浏览器自己的帧也在跑，每次结果都不一样。
- **Playwright 的 `page.evaluate` 不能返回 Phaser 对象**（`scene.start()` 的返回值也算），序列化会撑爆内存。一律写成 `() => { …; }`，只返回纯数据。
- 无头浏览器里逻辑推进比实时快，数量类指标会偏大（例如雨丝数）。断言只写下限或范围，不写精确值。
- 测试里打死「关底 Boss」会直接结束本局（`run.over`），Boss 类测试先设 `gs.bosses.schedule = null`。起始技能不能融合，融合测试先设 `gs.weapons.starter = null`，或者用别的起始技能开局。
- 浏览器和 WebView 会缓存 ES 模块：改了 JS 一定要改 `index.html` 里的 `?v=`。
- Phaser 粒子：直接改 `emitter.ops.x` 不可靠。做法是把 emitter 放在 (0,0)，每帧手动 `emitParticleAt(世界坐标)`。`Rectangle.setSize` 也不可靠，要在构造时就给足尺寸。
- WebAudio：从噪声 buffer 的随机偏移开始播放时要设 `src.loop = true`，否则可能越界没有声音。必须先经过用户手势 `Sound.unlock()`，CI 里 Chromium 加了 `--autoplay-policy=no-user-gesture-required`。
- 本机不要 `pkill -f <文件名>`，会把自己的 shell 也杀掉。远程杀进程写成 `pkill -9 -f '[h]eadless_shell'`。
- 用 Python 批量替换代码时，旧字符串要逐字匹配（中文注释的措辞也一样）。脚本里写成「有一处没匹配上就整体放弃」。
- `gh secret set` 会被本机的自动权限拦截，要让用户自己在终端用 `! 命令` 执行。
- `tools/test/ci.sh` 有一项没过也会跑完剩下的，最后一行 `FAILED: …` 列出全部没过的（12-25 起；以前第一个失败就停）。
- 升级卡的融合组 `pairs` 里现在混有专精卡（没有 `fusion` 字段）。测试或界面代码遍历 `pairs` 时先判断 `kind === 'fusion'`（12-15 check-ban 就是这样挂的）。
- **怪、子弹这些精灵就是 Phaser 的 Image，自己加的字段名别和 Phaser 撞**：`body`（物理身体，销毁时会去调 `body.destroy()`）、`state`、`data`、`input`、`scale`、`parentContainer`…… 12-24 给怪加了个数字字段叫 `body`，第一局正常，一重开就报错。加之前在 `lib/phaser.min.js` 里搜一下。
- 技能实例上的字段名别和 `WeaponManager` 撞：`w.absorbed` 是「被吸收后继续生效的技能」列表（会被遍历），12-15 极寒奇点用它当吸弹计数，一跑就报错。计数器加后缀（`absorbedShots`）。
- 测试里刚 `enemies.spawn` 的怪下一帧才进网格（`grid.queryCircle` 查不到），先 `gs.update(0, 33)` 一帧；`enemies.releaseAll()` 不会把怪标成 `dead`。
- **整局可复现**（`tools/test/balance-pace.mjs`）：开局前把 Game 实例的 `update` 换成空函数，Phaser 在 create 时读 `scene.update`，实时循环就不推进逻辑；再把 `create` 包一层，先设种子再调原型上的 create。之后用 `Object.getPrototypeOf(gs).update.call(gs, 0, ms)` 逐帧推进。只在开局后 `scene.pause()` 不够，因为暂停前已经跑了几帧没设种子的逻辑。
- 平衡 / 节奏测量都走 `balance.yml`（手动触发，不影响 main）：
  - `groups=pace`：首关节奏，T-021。
  - `groups=t022`：路线对照。
  - `groups=single`：单元素平衡（`balance-single.mjs`，结果和读法见 `docs/balance-single-elements.md`）。九个技能各一个任务，种子分几份并行：`-f ids="laser,voidorb,flame,nova,chain,tornado,orbit,trail,guard" -f seeds=1-10`、`11-20`…；想试一种改法，写进脚本里的 `TRY`，用 `ids=orbit~try` 量，正式数值不用动。每格至少 40 局。
  - `groups=intel` 量开局时，ids 要写真正会遇到的那一类（第 2 关 `.swarm`、第 3、5 关 `.armor`、第 7 关 `.rush`；`.base` 是旧刷怪表，只有第 1 关还在用）。
  - `groups=r3` / `all`：觉醒路线。
  - 结果在 artifact 的 `*.md` / `*.json`，整理后写进 `docs/balance-*.md`。
- 测试里取 HUD 技能栏角标：`hud.updateSkills(gs.weapons)` 之后读 `hud.skillIcons[i].kind / lv.text`（T-019）。容量说明文字用 `upgrades.capText()`，选卡页和暂停页共用（T-020）。
- **HUD 在 Game 上层**：手指在 HUD 按钮上松开时，Phaser 只把 pointerup 交给 HUD，Game 的摇杆收不到（T-036）。HUD 的 pointerup / pointerupoutside 已转给 `inputCtl.onUp`，摇杆每帧也会确认手指还按着。以后新加 HUD 按钮不用另外处理，但别去掉这段转发。
- **手动逐帧推进时每帧都要渲染**（`renderer.preRender(); game.scene.render(renderer); renderer.postRender()`）：镜头的可视范围在渲染时才更新，只在截图帧渲染，敌人会被当成镜头外隐藏、降频（影响逻辑）。`check-impact.mjs` 的 `I.tick` 是样板。
- Phaser 3.60+ 的 TileSprite：`tileSprite.texture` 是它自己生成的画布（键是 UUID），原贴图在 `displayTexture`。测试里读地面 / 雾用的贴图要读 `displayTexture.key`；`setTexture()` 照常可用。
- Phaser 的 `removeInteractive()` 要到下一帧才真正移除，紧接着 `setInteractive()` 会被一起清掉。要换热区就直接改 `obj.input.hitArea` / `hitAreaCallback`。
- Phaser 对 touchcancel 也发 pointerup（`pointer.wasCanceled = true`）。按钮成交前要检查它。
- 数值分两套：没融合的技能读 `WEAPONS[id].pureLevels` / `pure`（`inst.stats`、`inst.dv(key)`），融合照旧读 `levels` 和 def。光 / 暗 / 电 / 土（T-083）和水 / 风 / 冰（ES-BAL-13）有自己的 `pureLevels`，毒只有 `pure.stack`（叠在一起算一团），火还是一套。改数值要先看清改哪套，`check-pure-tables.mjs` 守着：等级只升不降，改单元素时融合一个数都不能变；测试里取射程等常数用 `inst.dv('range')`，不要直接读 `def.range`。
- T-082 冰狼冲刺（`e.dashing`）免疫被动控制：要让技能打断冲刺，调 `gs.enemies.behaviors.endDash(e, 原因)`，不要直接改 `bState`。
- 升级界面（T-081）的控件都走 `LevelUpScene.bindTap`（同一指针按下抬起、滑出 / 移动 / 第二根手指作废、换层后 300 ms 内不收）。测试点控件读 `s.hits[id]`（游戏坐标中心 + 宽高：`card0` `more` `roll` `skip` `load` `undo` `row0` `back` `ok` `next` `block`），面板内容读 `s.sheet`（`kind` `rows` `ok` `desc` `after`），程序调用用 `choose / inspect / manage / openMore / back`。旧的 `toolButtons / setMode / useOn` 已删。
- `waitForFunction` 的条件要能区分新旧状态：12-16 check-build 等共鸣文字时写成「包含'电'」，旧文字本来就有，等于没等。
- CI 帧率低时暂停页、HUD 文字要下一帧甚至几百毫秒后才出现：断言前用 `waitForFunction(…, { timeout: 3000 })` 等，不要固定等 100～400 ms。
- 合并协作者分支：先在临时 `ci/*` 分支上合并、`gh workflow run check.yml --ref ci/...` 跑绿，再推 main，最后删临时分支（协作者自己的分支不删）。直接 `git merge` 进 main 可能被本机权限拦下，需要用户明确同意。

## 8. 版本与文档

| 版本 | 内容 |
|---|---|
| v0.1.0（12-12） | 第一个 APK，临时密钥 |
| v0.1.1（12-13） | 土系收紧、测试面板第二版、新关卡 6 / 7 + 4 个 Boss；从这版起每次出两个包 |
| v0.1.2（12-14） | 土系反比例击退 + 冻土玄冰阵、黑洞视界、暴风雨（风+水）、音效重做；设计指导第一批（升级卡排版、觉醒攻守、火守 / 土攻 / 电守） |
| v0.1.3（12-14） | 路线图 A 底座 / B 局内构筑 / C 图鉴研究院天赋 + Codex 音效 / 特效两版 |
| v0.1.4（12-15） | 性能、无尽模式、精英词缀、3 星评价、第三轮实验开关（默认关） |
| v0.1.5（12-15） | 本局屏蔽融合、天雷选目标、暗按等级牵引、光守截光、九元素普通专精 |
| v0.1.6（12-15） | 风守 / 冰守主动、毒酸性 + 金属锈蚀、Codex 试映特效移植（fx-pen / fx-ports）、水波去重 + 叠浪、暗冰极寒奇点、水毒蚀潮 |
| v0.1.7（12-16） | 封测前整改 T-016～T-028、独立无尽、战斗底栏（四格 / 八格）、v4 顶栏和控件 + 安全区、35 个融合图标、清场 / 暂停防误触、摇杆松手修复、天雷说明 |
| v0.1.8（12-16） | 角色新贴图 + 精英皇冠、暴击飘字、第一关无缝草地、战斗反馈回放、无尽时长奖励（存档 v4）、暂停页两页签、选卡前后对比、研修突破、主线元素能量、App 图标前景 50%、无尽压力分段 |
| v0.1.9（12-17） | D19：无尽写盘一致 / 宝箱续局 / 战败补返能量 / 时钟回拨、八元素研修特性 + 研修页详情、能量弹窗实时、无尽结算钱包分列、首局教学、资源图标、HUD 监听泄漏修复 |

- 新的一批改动的流程：
  1. 改代码、写或更新 `check-<日期>.mjs`。
  2. 推送，等 CI 通过，看截图。
  3. 更新 `PROJECT_GUIDE.md` 的 §8 日志、§0.3 和 §4，再推送。
  4. 用中文汇报，等用户说「构建」。
- `PROJECT_GUIDE.md` §8 日志的顺序：**新条目插在第一条 2026-12-12 条目前面**（紧跟在「2026-12-11 · R5」后），所以那个位置的条目就是最新的。
