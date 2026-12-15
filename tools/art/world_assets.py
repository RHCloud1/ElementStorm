"""T-034 战场角色贴图（Codex docs/art/world-01、world-02 母图 → 游戏用尺寸）。母图留在 docs，不打进 APK。
  按 README 的矩形裁切（左上原点），等比缩到「显示高度 × 2」（720 宽画布下），LANCZOS 高质量缩小：
    world-01/actors.png  player 86 / slime 40 / bat 36
    world-02/armor.png   beetle 52 / riveter 46 / ironclad 60 / crown 22（皇冠宽约 33）
  输出 www/assets/world/<key>.png；运行时按 www/src/config/world-art.js 的显示高度换算缩放（贴图高度 ÷ 2）。
需要 Pillow（本机没有 → GitHub Actions art.yml）。用法（仓库根目录）：python3 tools/art/world_assets.py
"""
import os

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'www', 'assets', 'world')
ART = os.path.join(ROOT, 'docs', 'art')

# key: (母图, x, y, 宽, 高, 显示高)
FRAMES = {
    'player': ('world-01/actors.png', 164, 58, 326, 510, 86),
    'slime': ('world-01/actors.png', 710, 185, 426, 318, 40),
    'bat': ('world-01/actors.png', 34, 793, 584, 248, 36),
    'beetle': ('world-02/armor.png', 88, 84, 480, 432, 52),
    'riveter': ('world-02/armor.png', 684, 92, 494, 416, 46),
    'ironclad': ('world-02/armor.png', 31, 614, 628, 584, 60),
    'crown': ('world-02/armor.png', 807, 811, 286, 188, 22),
}


def main():
    os.makedirs(OUT, exist_ok=True)
    sheets = {}
    for key, (src, x, y, w, h, disp) in FRAMES.items():
        if src not in sheets:
            sheets[src] = Image.open(os.path.join(ART, src)).convert('RGBA')
        th = disp * 2
        tw = max(1, round(w * th / h))
        img = sheets[src].crop((x, y, x + w, y + h)).resize((tw, th), Image.LANCZOS)
        img.save(os.path.join(OUT, key + '.png'), optimize=True)
        print(key, (tw, th))


if __name__ == '__main__':
    main()
