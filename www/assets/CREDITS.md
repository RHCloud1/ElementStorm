# 第三方素材与库

| 名称 | 版本 | 来源 | 许可 | 位置 |
|---|---|---|---|---|
| Phaser | 3.90.0 | npm `phaser@3.90.0`（sha512 已校验） | MIT | `www/lib/phaser.min.js`、`www/lib/PHASER-LICENSE.md` |
| SSE Library: ELECTRICITY / WEATHER（电弧、电火花、电气闪电、雷声录音） | — | archive.org `SSE_Library_ELECTRICITY`、`SSE_Library_WEATHER`（USC Cinema / Sunset Editorial） | CC0 1.0 | 剪辑叠加后 `www/assets/sfx/electric-*.wav`（`tools/audio/electric_clips.py`） |
| Electricity Sound Effects（spark.wav） | — | opengameart.org `electricity-sound-effects-0` | CC0 1.0 | 同上 |

## 项目自有素材

| 名称 | 来源 | 位置 |
|---|---|---|
| Logo / 应用图标 | 项目负责人提供（AI 生成图，2026-12-14），原图 `tools/art/src/logo-source.jpg`，由 `tools/art/logo_from_image.py` 生成各尺寸 | `android/res/mipmap-*/ic_launcher*.png`、`www/assets/icon.png`、`www/assets/sprites/logo.png` |
| 其余贴图 | `tools/art/sprites.py` 程序生成 | `www/assets/sprites/` |
