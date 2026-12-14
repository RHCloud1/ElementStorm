# ElementStorm（元素风暴）

元素主题的割草（幸存者类）安卓小游戏：9 个元素任选起始技能，两两融合成 36 种组合技，关卡制、本地存档。

**设计方向见 [docs/ELEMENT_STORM_GUIDE.md](docs/ELEMENT_STORM_GUIDE.md)**（主要设计指导：总体蓝图 [docs/BLUEPRINT_v1.md](docs/BLUEPRINT_v1.md) × 现有 Demo 的融合、路线图、待决策清单）；**接手开发先读 [DEVELOPING.md](DEVELOPING.md)**（工作规则、设计红线、代码地图、扩展配方、踩坑清单），查细节再看 [PROJECT_GUIDE.md](PROJECT_GUIDE.md)：第 0 节（接手须知、工作规则、用户偏好、完成情况与待办）、第 4 节（当前设计）、第 8 节（进度日志，最新的在最前）、第 9 节（测试、部署、APK 构建）。

| 目录 | 内容 |
|---|---|
| `www/` | 网页游戏本体（Phaser 3 + 原生 ES Modules，不需要打包工具） |
| `android/` | 安卓 WebView 外壳 + `build.sh`（不用 Gradle） |
| `tools/art/` | 纯 Python 生成全部贴图、Logo、安卓图标 |
| `tools/test/` | 无头浏览器测试 / 截图脚本、测试服务器 `serve.py` |
| `.github/workflows/android.yml` | 手动触发打包 APK 并发布 Release |

本地试玩（无需构建）：

```bash
python3 tools/test/serve.py 8080 www
# 浏览器打开 http://<服务器IP>:8080/
```

安卓测试包：见 GitHub Releases（v0.1.0 起）。
