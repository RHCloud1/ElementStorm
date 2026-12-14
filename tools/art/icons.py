"""【旧】用程序徽标 sprites.logo 生成 App 图标。2026-12-14 起 Logo 改用负责人提供的图片：tools/art/logo_from_image.py（art.yml 里跑）。
本脚本保留不删，不要再运行（会覆盖新图标）。
生成 App 图标（徽标 sprites.logo）：
  android/res/mipmap-*/ic_launcher.png      旧版图标（整张暗底，48～192）
  android/res/mipmap-xxxhdpi/ic_launcher_fg.png  自适应图标前景（432，徽标占中间 68%，背景色在 values/styles.xml ic_bg）
  www/assets/icon.png                       网页 favicon（192）
用法（仓库根目录）：python3 tools/art/icons.py
"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import sprites  # noqa: E402
from raster import Canvas  # noqa: E402

ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
RES = os.path.join(ROOT, 'android', 'res')
SIZES = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}

for d, n in SIZES.items():
    os.makedirs(os.path.join(RES, f'mipmap-{d}'), exist_ok=True)
    sprites.logo(n, square=True).save(os.path.join(RES, f'mipmap-{d}', 'ic_launcher.png'))
    print('ic_launcher', d, n)

fg = Canvas(432, 432)
emb = sprites.logo(294)
fg.draw(emb, (432 - 294) // 2, (432 - 294) // 2)
fg.save(os.path.join(RES, 'mipmap-xxxhdpi', 'ic_launcher_fg.png'))
print('ic_launcher_fg 432')

sprites.logo(192).save(os.path.join(ROOT, 'www', 'assets', 'icon.png'))
print('www/assets/icon.png 192')
