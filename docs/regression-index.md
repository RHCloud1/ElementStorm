# 回归索引（T-065，D19 / D20 之后）

> 每一项：在哪个测试里、怎么验、截图叫什么。CI 全套 = `tools/test/ci.sh`（check.yml，推送自动跑）；单跑某几项用 check.yml 的 `only` 输入。
> 截图都在 Actions artifact `ElementStorm-check-shots`。文件名带 `-jump` 的是用测试跳时间得到的状态，`-live` 是按真实时间走到的。
> 测量 / 实验（不是通过 / 失败）在 balance.yml：`groups=endless-dodge`（T-048）、`endless-ranged`（T-061）、`growth`（T-051 / 059 / 060）、`perf`（T-054 / 065）。

## 存档与结算

| 内容 | 测试 | 截图 / 产物 |
|---|---|---|
| 无尽记录和快照同一次写盘、半写存档恢复两次不重发（T-039） | check-endless-sync | — |
| 未捡宝箱续局：位置、寿命、遗物标记，捡过的不重生（T-040） | check-chest-resume | — |
| 战败页关应用补返能量、复活取消（T-041） | check-energy-sync | — |
| 时钟回拨：上限内基准不动（T-042）；上限 ± 1 ms、来回、重启的补发（T-058） | check-energy-sync、check-energy-clock | energy-clock.md（docs/energy-clock-t058.md） |
| 能量不足弹窗实时刷新、继续挑战只开一局（T-049） | check-energy-dialog | energy-dialog-*.png |
| 无尽结算钱包分列、复活只用钱包、六位数（T-050） | check-endless-wallet | endless-wallet-*.png |
| 结算页隐藏战斗 HUD、复活 / 续战恢复、文字不重叠（T-056） | check-result-layout | result-<宽>-*.png（360 / 390；opening、normal-60s、endless40-jump、victory-jump） |

## 研修

| 内容 | 测试 | 截图 |
|---|---|---|
| 八元素 Lv11～15 特性：基础值 / 最终值 / 边界内外 / 融合一次 / 反例 / 续局（T-043～046）；蝙蝠飞行不吃暗加成、火焰旋风只乘一次（T-062） | check-study-traits | study-traits.png |
| 研修页详情：前后值、缺口、首次产出、确认才扣、滑出 / 长按 / 连点（T-047） | check-study-page | study-<宽>-*.png |
| 研修阶梯、突破、未开放（测试夹具） | check-study | study-fire.png、study-fresh.png |

## 战斗 / 教学 / 角色

| 内容 | 测试 | 截图 / 产物 |
|---|---|---|
| 首局提示：横幅 / 发现提示 / 结算页让位、复核容量、累计满优先、Codex 两行文案（T-055 / 057） | check-first-tips | first-tip-slots.png |
| 九元素同帧击杀回放（T-053） | check-impact-elements | impact9-*.png、impact9-summary.md |
| 火电击杀音频基线 + 1.5 秒录音（T-064） | check-impact-audio | audio-<元素>-<场景>.webm、impact-audio.md |
| 掉落与拾取回放（T-052） | check-drops | drops-<宽>-*.png、drops-timeline.md |
| 角色机制实测、深渊使徒文案、训练场不污染存档（T-063） | check-chars、chars-measure | chars-*.png、chars-measure.md |
| 重开监听数不增（T-054 修的泄漏） | check-restart-listeners | — |

## 小屏外观（T-065）

| 场景 | 360×640 | 390×844 |
|---|---|---|
| 首局提示（真实时间） | small-360-tip-live.png | small-390-tip-live.png |
| 研修 Lv10 详情 | small-360-study-live.png | small-390-study-live.png |
| 无尽 40 分钟 + 六位钱包结算（跳时） | small-360-wallet-jump.png | small-390-wallet-jump.png |
| 招募补差（15 晶核 + 800 金） | small-360-recruit-live.png | small-390-recruit-live.png |
| 续局后宝箱（跳时） | small-360-resume-jump.png | small-390-resume-jump.png |
| 高密掉落（200 经验 + 60 金币） | small-360-drops-live.png | small-390-drops-live.png |

测试：regress-small（文字不出屏；结算页文字不重叠）。

## 性能（T-054 / 065）

| 环境 | 结果 | 说明 |
|---|---|---|
| 软件渲染（无头 Chrome + swiftshader，GitHub runner） | docs/perf-t054.md（修泄漏前）、本次 run 49846406595（修后：五次重开 HUD 事件 50 不变、纹理 201 → 202、堆 28 MB） | 帧间隔只看相对变化 |
| 硬件渲染（有 GPU 的电脑浏览器） | 未测 | GitHub runner 没有 GPU |
| 真机 | 未测 | 没有设备；复测步骤见 docs/perf-t054.md 末尾 |
