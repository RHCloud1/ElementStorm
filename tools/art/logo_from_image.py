"""用负责人提供的 Logo 原图（tools/art/src/logo-source.jpg，1024 方形应用图标，金色圆角边框）生成：
  android/res/mipmap-*/ic_launcher.png            旧版图标（48～192，圆角外透明）
  android/res/mipmap-xxxhdpi/ic_launcher_fg.png   自适应图标前景（432，完整 logo 占 68dp / 108dp，四周透明；系统按自己的形状裁）
  android/res/mipmap-xxxhdpi/ic_launcher_bg.png   自适应图标背景（432，金框同色的上下渐变，铺满）
  tools/art/out/icon-masks.png                    方圆 / 圆角方 / 圆三种遮罩的预览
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

    # 自适应图标（Android 8+）：画布 108dp，桌面只显示中间约 72dp，各家再套自己的形状（小米 / 三星方圆、Pixel 圆）。
    # 历史：金框铺到 72dp 边上（65%）→ 红米方圆遮罩切掉四角；缩到 50% → 四周露出一圈黑底（负责人 12-17：太小、一圈黑）。
    # 现在：背景层改成金框同色（从原图金框上下取色做渐变），前景完整 logo 占 68dp。
    # 不管遮罩什么形状，遮罩边到金框之间都是金色，和金框连成一圈贴着图标边；框里的画面在方圆 / 圆角方遮罩里不被切，
    # 圆形遮罩只切到画面四角。
    FG = 432
    FG_LOGO = 272  # 68dp

    def band(y0, y1):
        """取金框上 / 下边中段的平均色（不透明像素）"""
        n = sq.size[0]
        px = sq.load()
        acc, cnt = [0, 0, 0], 0
        for y in range(int(n * y0), int(n * y1)):
            for x in range(int(n * 0.3), int(n * 0.7)):
                r, g, b, a = px[x, y]
                if a > 250:
                    acc[0] += r; acc[1] += g; acc[2] += b; cnt += 1
        return tuple(v // max(1, cnt) for v in acc)

    top, bottom = band(0.008, 0.03), band(0.97, 0.992)
    print('frame gold top', top, 'bottom', bottom)
    bg = Image.new('RGBA', (FG, FG))
    for y in range(FG):
        t = y / (FG - 1)
        c = tuple(round(top[i] + (bottom[i] - top[i]) * t) for i in range(3)) + (255,)
        for x in range(FG):
            bg.putpixel((x, y), c)
    path = os.path.join(RES, 'mipmap-xxxhdpi', 'ic_launcher_bg.png')
    bg.save(path, optimize=True)
    print(os.path.relpath(path, ROOT), FG)

    fg = Image.new('RGBA', (FG, FG), (0, 0, 0, 0))
    logo = sq.resize((FG_LOGO, FG_LOGO), Image.LANCZOS)
    fg.paste(logo, ((FG - FG_LOGO) // 2, (FG - FG_LOGO) // 2), logo)
    path = os.path.join(RES, 'mipmap-xxxhdpi', 'ic_launcher_fg.png')
    fg.save(path, optimize=True)
    print(os.path.relpath(path, ROOT), FG)

    # 预览：背景 + 前景，按 72dp 可见区裁出，再套三种遮罩（方圆 n=5、圆角方 r=25%、圆）
    comp = Image.alpha_composite(bg, fg)
    vis = comp.crop((FG * 18 // 108, FG * 18 // 108, FG * 90 // 108, FG * 90 // 108)).resize((288, 288), Image.LANCZOS)
    def mask(kind):
        m = Image.new('L', (288, 288), 0)
        mp = m.load()
        for y in range(288):
            for x in range(288):
                u, v = abs(x + 0.5 - 144) / 144, abs(y + 0.5 - 144) / 144
                if kind == 'squircle': ok = u ** 5 + v ** 5 <= 1
                elif kind == 'circle': ok = u * u + v * v <= 1
                else:
                    r = 0.25
                    cu, cv = max(0, u - (1 - r)), max(0, v - (1 - r))
                    ok = u <= 1 and v <= 1 and cu * cu + cv * cv <= r * r
                mp[x, y] = 255 if ok else 0
        return m
    prev = Image.new('RGBA', (288 * 3 + 40, 288 + 20), (235, 235, 240, 255))
    for i, kind in enumerate(('squircle', 'rounded', 'circle')):
        prev.paste(vis, (10 + i * 298, 10), mask(kind))
    os.makedirs(os.path.join(HERE, 'out'), exist_ok=True)
    prev.save(os.path.join(HERE, 'out', 'icon-masks.png'))
    print('tools/art/out/icon-masks.png')


if __name__ == '__main__':
    main()
