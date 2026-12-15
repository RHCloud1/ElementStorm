"""战斗栏 v3 素材（Codex docs/art/hud-v3/README.md、docs/art/hud-elements-v1.png）缩成游戏用尺寸，原图留在 docs、不打进 APK：
  www/assets/hud/elements.png       九元素图集 3×3，每格 192（原 418）；格序：0 火 1 水 2 冰 / 3 电 4 风 5 土 / 6 毒 7 光 8 暗
  www/assets/hud/fusion-fire-wind.png  火焰旋风原画 192
显示最大约 82 逻辑像素（无尽主技 112 × 0.73），192 ≥ 两倍。SVG 框 / 角标不缩，直接复制（tools/art/hud_assets.py 也顺手复制）。
需要 Pillow（本机没有 → GitHub Actions art.yml 里跑，产物下载回来提交）。用法（仓库根目录）：python3 tools/art/hud_assets.py
"""
import os
import shutil

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'www', 'assets', 'hud')
CELL = 192


def main():
    os.makedirs(OUT, exist_ok=True)
    src = Image.open(os.path.join(ROOT, 'docs', 'art', 'hud-elements-v1.png')).convert('RGBA')
    w, h = src.size
    cw, ch = w // 3, h // 3
    atlas = Image.new('RGBA', (CELL * 3, CELL * 3), (0, 0, 0, 0))
    for i in range(9):
        cx, cy = i % 3, i // 3
        cell = src.crop((cx * cw, cy * ch, cx * cw + cw, cy * ch + ch)).resize((CELL, CELL), Image.LANCZOS)
        atlas.paste(cell, (cx * CELL, cy * CELL))
    atlas.save(os.path.join(OUT, 'elements.png'), optimize=True)
    fw = Image.open(os.path.join(ROOT, 'docs', 'art', 'hud-v3', 'fire-wind.png')).convert('RGBA')
    side = min(fw.size)
    fw = fw.crop(((fw.width - side) // 2, (fw.height - side) // 2, (fw.width + side) // 2, (fw.height + side) // 2)).resize((CELL, CELL), Image.LANCZOS)
    fw.save(os.path.join(OUT, 'fusion-fire-wind.png'), optimize=True)
    for f in os.listdir(os.path.join(ROOT, 'docs', 'art', 'hud-v3')):
        if f.endswith('.svg'):
            shutil.copy(os.path.join(ROOT, 'docs', 'art', 'hud-v3', f), os.path.join(OUT, f))
    print('ok', sorted(os.listdir(OUT)))


if __name__ == '__main__':
    main()
