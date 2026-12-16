# T-064 火电击杀音频基线（check-impact-audio.mjs）

> 由 `tools/test/check-impact-audio.mjs` 生成（CI run 49846940627）；录音 audio-*.webm 在该次 artifact ElementStorm-check-shots 里。音色和限流没改。

音频状态 running；录音 可以（webm / opus，同一主音量）。限流按游戏时间算；击杀声：火 → sear，电 → arc，其余 → kill（combat.kill）。

| 元素 | 场景 | 击杀 | 声音（播放 / 限流） | 录音 |
|---|---|---|---|---|
| fire | none | 0 | sear 1/5 | audio-fire-none.webm（8334 字节） |
| fire | single | 1 | sear 1/1 | audio-fire-single.webm（6620 字节） |
| fire | spaced | 6 | sear 3/9 | audio-fire-spaced.webm（13641 字节） |
| fire | burst | 6 | sear 1/11 | audio-fire-burst.webm（6692 字节） |
| thunder | none | 0 | — | audio-thunder-none.webm（525 字节） |
| thunder | single | 1 | arc 1/1 | audio-thunder-single.webm（4676 字节） |
| thunder | spaced | 6 | arc 4/8 | audio-thunder-spaced.webm（10737 字节） |
| thunder | burst | 6 | arc 1/11 | audio-thunder-burst.webm（2766 字节） |

## 逐条（帧 · 游戏时间 ms · 声音 · 结果）

### fire · none

- 帧 5 · 233 ms · sear · 播放（音量 ×1）
- 帧 5 · 233 ms · sear · 限流
- 帧 5 · 233 ms · sear · 限流
- 帧 5 · 233 ms · sear · 限流
- 帧 5 · 233 ms · sear · 限流
- 帧 5 · 233 ms · sear · 限流

### fire · single

- 帧 5 · 233 ms · sear · 播放（音量 ×1）
- 帧 5 · 233 ms · 击杀
- 帧 5 · 233 ms · sear · 限流

### fire · spaced

- 帧 5 · 233 ms · sear · 播放（音量 ×1）
- 帧 5 · 233 ms · 击杀
- 帧 5 · 233 ms · sear · 限流
- 帧 8 · 333 ms · sear · 限流
- 帧 8 · 333 ms · 击杀
- 帧 8 · 333 ms · sear · 限流
- 帧 11 · 433 ms · sear · 播放（音量 ×0.714）
- 帧 11 · 433 ms · 击杀
- 帧 11 · 433 ms · sear · 限流
- 帧 14 · 533 ms · sear · 限流
- 帧 14 · 533 ms · 击杀
- 帧 14 · 533 ms · sear · 限流
- 帧 17 · 633 ms · sear · 播放（音量 ×0.556）
- 帧 17 · 633 ms · 击杀
- 帧 17 · 633 ms · sear · 限流
- 帧 20 · 733 ms · sear · 限流
- 帧 20 · 733 ms · 击杀
- 帧 20 · 733 ms · sear · 限流

### fire · burst

- 帧 5 · 233 ms · sear · 播放（音量 ×1）
- 帧 5 · 233 ms · 击杀
- 帧 5 · 233 ms · sear · 限流
- 帧 5 · 233 ms · sear · 限流
- 帧 5 · 233 ms · 击杀
- 帧 5 · 233 ms · sear · 限流
- 帧 5 · 233 ms · sear · 限流
- 帧 5 · 233 ms · 击杀
- 帧 5 · 233 ms · sear · 限流
- 帧 5 · 233 ms · sear · 限流
- 帧 5 · 233 ms · 击杀
- 帧 5 · 233 ms · sear · 限流
- 帧 5 · 233 ms · sear · 限流
- 帧 5 · 233 ms · 击杀
- 帧 5 · 233 ms · sear · 限流
- 帧 5 · 233 ms · sear · 限流
- 帧 5 · 233 ms · 击杀
- 帧 5 · 233 ms · sear · 限流

### thunder · none

- 无

### thunder · single

- 帧 5 · 233 ms · 击杀
- 帧 5 · 233 ms · arc · 播放（音量 ×1）
- 帧 5 · 233 ms · arc · 限流

### thunder · spaced

- 帧 5 · 233 ms · 击杀
- 帧 5 · 233 ms · arc · 播放（音量 ×1）
- 帧 5 · 233 ms · arc · 限流
- 帧 8 · 333 ms · 击杀
- 帧 8 · 333 ms · arc · 播放（音量 ×0.667）
- 帧 8 · 333 ms · arc · 限流
- 帧 11 · 433 ms · 击杀
- 帧 11 · 433 ms · arc · 限流
- 帧 11 · 433 ms · arc · 限流
- 帧 14 · 533 ms · 击杀
- 帧 14 · 533 ms · arc · 播放（音量 ×0.5）
- 帧 14 · 533 ms · arc · 限流
- 帧 17 · 633 ms · 击杀
- 帧 17 · 633 ms · arc · 播放（音量 ×0.4）
- 帧 17 · 633 ms · arc · 限流
- 帧 20 · 733 ms · 击杀
- 帧 20 · 733 ms · arc · 限流
- 帧 20 · 733 ms · arc · 限流

### thunder · burst

- 帧 5 · 233 ms · 击杀
- 帧 5 · 233 ms · arc · 播放（音量 ×1）
- 帧 5 · 233 ms · arc · 限流
- 帧 5 · 233 ms · 击杀
- 帧 5 · 233 ms · arc · 限流
- 帧 5 · 233 ms · arc · 限流
- 帧 5 · 233 ms · 击杀
- 帧 5 · 233 ms · arc · 限流
- 帧 5 · 233 ms · arc · 限流
- 帧 5 · 233 ms · 击杀
- 帧 5 · 233 ms · arc · 限流
- 帧 5 · 233 ms · arc · 限流
- 帧 5 · 233 ms · 击杀
- 帧 5 · 233 ms · arc · 限流
- 帧 5 · 233 ms · arc · 限流
- 帧 5 · 233 ms · 击杀
- 帧 5 · 233 ms · arc · 限流
- 帧 5 · 233 ms · arc · 限流

## 说明

- 火的命中声和击杀声都叫 sear、共用 0.19 秒最短间隔：同一帧既命中又击杀时，击杀的 sear 会被命中的 sear 限流掉；电的击杀声 arc（0.1 秒）同理。
- 通用击杀声 kill 只在最后元素不是火 / 电时播放。这次不叠通用击杀声，音色交 Codex。
