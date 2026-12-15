"""用负责人提供的 Logo 原图（tools/art/src/logo-source.jpg，1024 方形应用图标，金色圆角边框）生成：
  android/res/mipmap-*/ic_launcher.png            旧版图标（48～192，圆角外透明）
  android/res/mipmap-xxxhdpi/ic_launcher_fg.png   自适应图标前景（432，完整 logo 缩到中间 50%，四周透明；系统按自己的形状裁）
  www/assets/icon.png                             网页 favicon（192）
  www/assets/sprites/logo.png                     主菜单标题背后的徽标（256）
需要 Pillow（本机没有 → 在 GitHub Actions 的 art.yml 里跑，产物下载回来提交）。
用法（仓库根目录）：python3 tools/art/logo_from_image.py [原图路径]

旧的程序生成徽标（sprites.logo + icons.py）保留不删，build.py 里不再生成 logo.png（避免覆盖）。
"""
import os
import sys
from collections import deque

from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
SRC = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, 'src', 'logo-source.jpg')
RES = os.path.join(ROOT, 'android', 'res')
SIZES = {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}


def is_bg(p):
    r, g, b = p[:3]
    return min(r, g, b) > 225 and max(r, g, b) - min(r, g, b) < 30  # 近白、低饱和 = 原图四角的白底


def cut_corners(im):
    """从四角泛洪，把和角落相连的白底变透明（金框里面不受影响）"""
    im = im.convert('RGBA')
    w, h = im.size
    px = im.load()
    seen = bytearray(w * h)
    q = deque([(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)])
    while q:
        x, y = q.popleft()
        if x < 0 or y < 0 or x >= w or y >= h or seen[y * w + x]:
            continue
        seen[y * w + x] = 1
        if not is_bg(px[x, y]):
            continue
        px[x, y] = (0, 0, 0, 0)
        q.extend(((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)))
    # 边缘柔一点：alpha 通道轻微模糊后再收紧
    a = im.getchannel('A').filter(ImageFilter.GaussianBlur(1.2))
    a = a.point(lambda v: 0 if v < 40 else 255 if v > 215 else v)
    im.putalpha(a)
    return im


def frame_box(im):
    """金框外缘的包围盒（透明区以外）"""
    return im.getchannel('A').point(lambda v: 255 if v > 128 else 0).getbbox()


def main():
    src = Image.open(SRC)
    full = cut_corners(src)
    box = frame_box(full) or (0, 0) + full.size
    full = full.crop(box)
    side = max(full.size)
    sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    sq.paste(full, ((side - full.size[0]) // 2, (side - full.size[1]) // 2))

    def save(img, path, n):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        img.resize((n, n), Image.LANCZOS).save(path, optimize=True)
        print(os.path.relpath(path, ROOT), n)

    for d, n in SIZES.items():
        save(sq, os.path.join(RES, f'mipmap-{d}', 'ic_launcher.png'), n)
    save(sq, os.path.join(ROOT, 'www', 'assets', 'icon.png'), 192)
    save(sq, os.path.join(ROOT, 'www', 'assets', 'sprites', 'logo.png'), 256)

    # 自适应图标（Android 8+）：前景画布 108dp，桌面只显示中间约 72dp（66%），小米等再套方圆 / 圆形遮罩。
    # 旧做法把金框里面的画面铺满 432 → 外圈被裁掉（负责人 2026-12-15 在红米上看到 logo 只剩中间）。
    # 现在：完整 logo（带金框）缩到 FG_LOGO 放在正中，四周透明，背景色 ic_bg 补底。
    FG = 432
    # 65% 时金框圆角正好压在 72dp 可见区边上，红米的方圆 / 圆形遮罩还会切掉四角（负责人 12-16 仍看到不完整）→ 缩到 50%：
    # 边长 54dp，圆角（约 15%）最远点离中心 ≈ 0.645 × 54 ≈ 35dp，在最严的圆形遮罩（半径 36dp）里也完整
    FG_LOGO = 216
    fg = Image.new('RGBA', (FG, FG), (0, 0, 0, 0))
    logo = sq.resize((FG_LOGO, FG_LOGO), Image.LANCZOS)
    fg.paste(logo, ((FG - FG_LOGO) // 2, (FG - FG_LOGO) // 2), logo)
    path = os.path.join(RES, 'mipmap-xxxhdpi', 'ic_launcher_fg.png')
    fg.save(path, optimize=True)
    print(os.path.relpath(path, ROOT), FG)


if __name__ == '__main__':
    main()
