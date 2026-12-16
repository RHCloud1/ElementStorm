# T-067 火电实战录音对照（check-impact-audio-live.mjs，正式 update 出手，Lv3）

> 由 `tools/test/check-impact-audio-live.mjs` 生成（CI run 49859749297）；16 段录音 audio-live-*.webm 在该次 artifact ElementStorm-check-shots 里。split 只在测试页里换限流，正式音色和限流没改。

音频 running；录音 可以（webm，同一主音量）。格式：声音(来源) 播放/限流（/并 = split 下同帧同元素合并）。来源 hit = combat.hit（火的命中 sear）、kill = combat.kill（火 sear / 电 arc）、bolt = combat.bolt（连锁闪电出手的电弧声）。

| 元素 | 场景 | 击杀 | 现状 current | 对照 split（击杀单独计时 + 同帧合并） |
|---|---|---|---|---|
| fire | none | 0 | sear(hit) 7/35 | sear(hit) 7/35 |
| fire | single | 1 | sear(hit) 2/0，sear(kill) 0/1 | sear(hit) 2/0，sear(kill) 1/0 |
| fire | chain6 | 4 | sear(hit) 7/27，reaction(hit) 3/0，explode(hit) 6/0，sear(kill) 0/4，gem(other) 1/0，levelup(other) 1/0 | sear(hit) 7/27，reaction(hit) 3/0，explode(hit) 6/0，sear(kill) 4/0，gem(other) 1/0，levelup(other) 1/0 |
| fire | burst | 6 | sear(hit) 1/5，sear(kill) 0/6，gem(other) 1/1，levelup(other) 1/1 | sear(hit) 1/5，sear(kill) 1/0/并5，gem(other) 1/1，levelup(other) 1/1 |
| thunder | none | 0 | zap(bolt) 2/8 | zap(bolt) 2/8 |
| thunder | single | 1 | zap(bolt) 1/0，arc(kill) 1/0，arc(bolt) 0/1 | zap(bolt) 1/0，arc(kill) 1/0，arc(bolt) 1/0 |
| thunder | chain6 | 6 | zap(bolt) 2/4，arc(kill) 2/4，arc(bolt) 0/6 | zap(bolt) 2/4，arc(kill) 2/0/并4，arc(bolt) 2/4 |
| thunder | burst | 6 | zap(bolt) 2/4，arc(kill) 2/4，arc(bolt) 0/6，gem(other) 1/0，levelup(other) 1/0 | zap(bolt) 2/4，arc(kill) 2/0/并4，arc(bolt) 2/4，gem(other) 1/0，levelup(other) 1/0 |

## 谁先占了间隔（current 下被限流的击杀声）

- fire · single：击杀声被限流 1 次，占住间隔的是 hit 1 次
- fire · chain6：击杀声被限流 4 次，占住间隔的是 hit 4 次
- fire · burst：击杀声被限流 6 次，占住间隔的是 hit 6 次
- thunder · chain6：击杀声被限流 4 次，占住间隔的是 kill 4 次
- thunder · burst：击杀声被限流 4 次，占住间隔的是 kill 4 次

## 逐条（current）

### fire · none

- 帧 4 · 200 ms · sear（hit）· 播放
- 帧 4 · 200 ms · sear（hit）· 限流（被 hit 占）
- 帧 4 · 200 ms · sear（hit）· 限流（被 hit 占）
- 帧 4 · 200 ms · sear（hit）· 限流（被 hit 占）
- 帧 4 · 200 ms · sear（hit）· 限流（被 hit 占）
- 帧 4 · 200 ms · sear（hit）· 限流（被 hit 占）
- 帧 10 · 400 ms · sear（hit）· 播放
- 帧 10 · 400 ms · sear（hit）· 限流（被 hit 占）
- 帧 10 · 400 ms · sear（hit）· 限流（被 hit 占）
- 帧 10 · 400 ms · sear（hit）· 限流（被 hit 占）
- 帧 10 · 400 ms · sear（hit）· 限流（被 hit 占）
- 帧 10 · 400 ms · sear（hit）· 限流（被 hit 占）
- 帧 16 · 600 ms · sear（hit）· 播放
- 帧 16 · 600 ms · sear（hit）· 限流（被 hit 占）
- 帧 16 · 600 ms · sear（hit）· 限流（被 hit 占）
- 帧 16 · 600 ms · sear（hit）· 限流（被 hit 占）
- 帧 16 · 600 ms · sear（hit）· 限流（被 hit 占）
- 帧 16 · 600 ms · sear（hit）· 限流（被 hit 占）
- 帧 22 · 800 ms · sear（hit）· 播放
- 帧 22 · 800 ms · sear（hit）· 限流（被 hit 占）
- 帧 22 · 800 ms · sear（hit）· 限流（被 hit 占）
- 帧 22 · 800 ms · sear（hit）· 限流（被 hit 占）
- 帧 22 · 800 ms · sear（hit）· 限流（被 hit 占）
- 帧 22 · 800 ms · sear（hit）· 限流（被 hit 占）
- 帧 28 · 1000 ms · sear（hit）· 播放
- 帧 28 · 1000 ms · sear（hit）· 限流（被 hit 占）
- 帧 28 · 1000 ms · sear（hit）· 限流（被 hit 占）
- 帧 28 · 1000 ms · sear（hit）· 限流（被 hit 占）
- 帧 28 · 1000 ms · sear（hit）· 限流（被 hit 占）
- 帧 28 · 1000 ms · sear（hit）· 限流（被 hit 占）
- 帧 34 · 1200 ms · sear（hit）· 播放
- 帧 34 · 1200 ms · sear（hit）· 限流（被 hit 占）
- 帧 34 · 1200 ms · sear（hit）· 限流（被 hit 占）
- 帧 34 · 1200 ms · sear（hit）· 限流（被 hit 占）
- 帧 34 · 1200 ms · sear（hit）· 限流（被 hit 占）
- 帧 34 · 1200 ms · sear（hit）· 限流（被 hit 占）
- 帧 40 · 1400 ms · sear（hit）· 播放
- 帧 40 · 1400 ms · sear（hit）· 限流（被 hit 占）
- 帧 40 · 1400 ms · sear（hit）· 限流（被 hit 占）
- 帧 40 · 1400 ms · sear（hit）· 限流（被 hit 占）
- 帧 40 · 1400 ms · sear（hit）· 限流（被 hit 占）
- 帧 40 · 1400 ms · sear（hit）· 限流（被 hit 占）

### fire · single

- 帧 4 · 200 ms · sear（hit）· 播放
- 帧 10 · 400 ms · sear（hit）· 播放
- 帧 10 · 400 ms · 击杀
- 帧 10 · 400 ms · sear（kill）· 限流（被 hit 占）

### fire · chain6

- 帧 4 · 200 ms · sear（hit）· 播放
- 帧 4 · 200 ms · sear（hit）· 限流（被 hit 占）
- 帧 4 · 200 ms · sear（hit）· 限流（被 hit 占）
- 帧 4 · 200 ms · sear（hit）· 限流（被 hit 占）
- 帧 4 · 200 ms · sear（hit）· 限流（被 hit 占）
- 帧 4 · 200 ms · sear（hit）· 限流（被 hit 占）
- 帧 10 · 400 ms · sear（hit）· 播放
- 帧 10 · 400 ms · reaction（hit）· 播放
- 帧 10 · 400 ms · explode（hit）· 播放
- 帧 10 · 400 ms · sear（hit）· 限流（被 hit 占）
- 帧 10 · 400 ms · sear（hit）· 限流（被 hit 占）
- 帧 10 · 400 ms · sear（hit）· 限流（被 hit 占）
- 帧 10 · 400 ms · sear（hit）· 限流（被 hit 占）
- 帧 10 · 400 ms · sear（hit）· 限流（被 hit 占）
- 帧 16 · 600 ms · sear（hit）· 播放
- 帧 16 · 600 ms · sear（hit）· 限流（被 hit 占）
- 帧 16 · 600 ms · sear（hit）· 限流（被 hit 占）
- 帧 16 · 600 ms · sear（hit）· 限流（被 hit 占）
- 帧 16 · 600 ms · explode（hit）· 播放
- 帧 16 · 600 ms · 击杀
- 帧 16 · 600 ms · sear（kill）· 限流（被 hit 占）
- 帧 16 · 600 ms · sear（hit）· 限流（被 hit 占）
- 帧 16 · 600 ms · sear（hit）· 限流（被 hit 占）
- 帧 22 · 800 ms · sear（hit）· 播放
- 帧 22 · 800 ms · sear（hit）· 限流（被 hit 占）
- 帧 22 · 800 ms · reaction（hit）· 播放
- 帧 22 · 800 ms · explode（hit）· 播放
- 帧 22 · 800 ms · sear（hit）· 限流（被 hit 占）
- 帧 22 · 800 ms · sear（hit）· 限流（被 hit 占）
- 帧 22 · 800 ms · sear（hit）· 限流（被 hit 占）
- 帧 22 · 800 ms · gem（other）· 播放
- 帧 22 · 800 ms · levelup（other）· 播放
- 帧 28 · 1000 ms · sear（hit）· 播放
- 帧 28 · 1000 ms · explode（hit）· 播放
- 帧 28 · 1000 ms · 击杀
- 帧 28 · 1000 ms · sear（kill）· 限流（被 hit 占）
- 帧 28 · 1000 ms · sear（hit）· 限流（被 hit 占）
- 帧 28 · 1000 ms · sear（hit）· 限流（被 hit 占）
- 帧 28 · 1000 ms · sear（hit）· 限流（被 hit 占）
- 帧 34 · 1200 ms · sear（hit）· 播放
- 帧 34 · 1200 ms · sear（hit）· 限流（被 hit 占）
- 帧 34 · 1200 ms · sear（hit）· 限流（被 hit 占）
- 帧 34 · 1200 ms · reaction（hit）· 播放
- 帧 34 · 1200 ms · explode（hit）· 播放
- 帧 34 · 1200 ms · 击杀
- 帧 34 · 1200 ms · sear（kill）· 限流（被 hit 占）
- 帧 34 · 1200 ms · sear（hit）· 限流（被 hit 占）
- 帧 40 · 1400 ms · sear（hit）· 播放
- 帧 40 · 1400 ms · sear（hit）· 限流（被 hit 占）
- 帧 40 · 1400 ms · sear（hit）· 限流（被 hit 占）
- 帧 40 · 1400 ms · explode（hit）· 播放
- 帧 40 · 1400 ms · 击杀
- 帧 40 · 1400 ms · sear（kill）· 限流（被 hit 占）

### fire · burst

- 帧 4 · 200 ms · sear（hit）· 播放
- 帧 4 · 200 ms · 击杀
- 帧 4 · 200 ms · sear（kill）· 限流（被 hit 占）
- 帧 4 · 200 ms · sear（hit）· 限流（被 hit 占）
- 帧 4 · 200 ms · 击杀
- 帧 4 · 200 ms · sear（kill）· 限流（被 hit 占）
- 帧 4 · 200 ms · sear（hit）· 限流（被 hit 占）
- 帧 4 · 200 ms · 击杀
- 帧 4 · 200 ms · sear（kill）· 限流（被 hit 占）
- 帧 4 · 200 ms · sear（hit）· 限流（被 hit 占）
- 帧 4 · 200 ms · 击杀
- 帧 4 · 200 ms · sear（kill）· 限流（被 hit 占）
- 帧 4 · 200 ms · sear（hit）· 限流（被 hit 占）
- 帧 4 · 200 ms · 击杀
- 帧 4 · 200 ms · sear（kill）· 限流（被 hit 占）
- 帧 4 · 200 ms · sear（hit）· 限流（被 hit 占）
- 帧 4 · 200 ms · 击杀
- 帧 4 · 200 ms · sear（kill）· 限流（被 hit 占）
- 帧 10 · 400 ms · gem（other）· 播放
- 帧 10 · 400 ms · levelup（other）· 播放
- 帧 11 · 433 ms · gem（other）· 限流（被 other 占）
- 帧 11 · 433 ms · levelup（other）· 限流（被 other 占）

### thunder · none

- 帧 16 · 600 ms · zap（bolt）· 播放
- 帧 16 · 600 ms · zap（bolt）· 限流（被 bolt 占）
- 帧 16 · 600 ms · zap（bolt）· 限流（被 bolt 占）
- 帧 16 · 600 ms · zap（bolt）· 限流（被 bolt 占）
- 帧 16 · 600 ms · zap（bolt）· 限流（被 bolt 占）
- 帧 43 · 1500 ms · zap（bolt）· 播放
- 帧 43 · 1500 ms · zap（bolt）· 限流（被 bolt 占）
- 帧 43 · 1500 ms · zap（bolt）· 限流（被 bolt 占）
- 帧 43 · 1500 ms · zap（bolt）· 限流（被 bolt 占）
- 帧 43 · 1500 ms · zap（bolt）· 限流（被 bolt 占）

### thunder · single

- 帧 16 · 600 ms · zap（bolt）· 播放
- 帧 16 · 600 ms · 击杀
- 帧 16 · 600 ms · arc（kill）· 播放
- 帧 16 · 600 ms · arc（bolt）· 限流（被 kill 占）

### thunder · chain6

- 帧 16 · 600 ms · zap（bolt）· 播放
- 帧 16 · 600 ms · 击杀
- 帧 16 · 600 ms · arc（kill）· 播放
- 帧 16 · 600 ms · arc（bolt）· 限流（被 kill 占）
- 帧 16 · 600 ms · zap（bolt）· 限流（被 bolt 占）
- 帧 16 · 600 ms · 击杀
- 帧 16 · 600 ms · arc（kill）· 限流（被 kill 占）
- 帧 16 · 600 ms · arc（bolt）· 限流（被 kill 占）
- 帧 16 · 600 ms · zap（bolt）· 限流（被 bolt 占）
- 帧 16 · 600 ms · 击杀
- 帧 16 · 600 ms · arc（kill）· 限流（被 kill 占）
- 帧 16 · 600 ms · arc（bolt）· 限流（被 kill 占）
- 帧 16 · 600 ms · zap（bolt）· 限流（被 bolt 占）
- 帧 16 · 600 ms · 击杀
- 帧 16 · 600 ms · arc（kill）· 限流（被 kill 占）
- 帧 16 · 600 ms · arc（bolt）· 限流（被 kill 占）
- 帧 16 · 600 ms · zap（bolt）· 限流（被 bolt 占）
- 帧 16 · 600 ms · 击杀
- 帧 16 · 600 ms · arc（kill）· 限流（被 kill 占）
- 帧 16 · 600 ms · arc（bolt）· 限流（被 kill 占）
- 帧 43 · 1500 ms · zap（bolt）· 播放
- 帧 43 · 1500 ms · 击杀
- 帧 43 · 1500 ms · arc（kill）· 播放
- 帧 43 · 1500 ms · arc（bolt）· 限流（被 kill 占）

### thunder · burst

- 帧 16 · 600 ms · zap（bolt）· 播放
- 帧 16 · 600 ms · 击杀
- 帧 16 · 600 ms · arc（kill）· 播放
- 帧 16 · 600 ms · arc（bolt）· 限流（被 kill 占）
- 帧 16 · 600 ms · zap（bolt）· 限流（被 bolt 占）
- 帧 16 · 600 ms · 击杀
- 帧 16 · 600 ms · arc（kill）· 限流（被 kill 占）
- 帧 16 · 600 ms · arc（bolt）· 限流（被 kill 占）
- 帧 16 · 600 ms · zap（bolt）· 限流（被 bolt 占）
- 帧 16 · 600 ms · 击杀
- 帧 16 · 600 ms · arc（kill）· 限流（被 kill 占）
- 帧 16 · 600 ms · arc（bolt）· 限流（被 kill 占）
- 帧 16 · 600 ms · zap（bolt）· 限流（被 bolt 占）
- 帧 16 · 600 ms · 击杀
- 帧 16 · 600 ms · arc（kill）· 限流（被 kill 占）
- 帧 16 · 600 ms · arc（bolt）· 限流（被 kill 占）
- 帧 16 · 600 ms · zap（bolt）· 限流（被 bolt 占）
- 帧 16 · 600 ms · 击杀
- 帧 16 · 600 ms · arc（kill）· 限流（被 kill 占）
- 帧 16 · 600 ms · arc（bolt）· 限流（被 kill 占）
- 帧 22 · 800 ms · gem（other）· 播放
- 帧 22 · 800 ms · levelup（other）· 播放
- 帧 43 · 1500 ms · zap（bolt）· 播放
- 帧 43 · 1500 ms · 击杀
- 帧 43 · 1500 ms · arc（kill）· 播放
- 帧 43 · 1500 ms · arc（bolt）· 限流（被 kill 占）

## 录音

- fire · none：audio-live-fire-none-current.webm、audio-live-fire-none-split.webm
- fire · single：audio-live-fire-single-current.webm、audio-live-fire-single-split.webm
- fire · chain6：audio-live-fire-chain6-current.webm、audio-live-fire-chain6-split.webm
- fire · burst：audio-live-fire-burst-current.webm、audio-live-fire-burst-split.webm
- thunder · none：audio-live-thunder-none-current.webm、audio-live-thunder-none-split.webm
- thunder · single：audio-live-thunder-single-current.webm、audio-live-thunder-single-split.webm
- thunder · chain6：audio-live-thunder-chain6-current.webm、audio-live-thunder-chain6-split.webm
- thunder · burst：audio-live-thunder-burst-current.webm、audio-live-thunder-burst-split.webm

- split 只在测试页里替换 Sound.play，正式音色和限流没改；要不要采用、音色怎么做由 Codex 定。
