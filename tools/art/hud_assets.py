"""战斗栏 v3 素材（Codex docs/art/hud-v3/README.md、docs/art/hud-elements-v1.png）缩成游戏用尺寸，原图留在 docs、不打进 APK：
  www/assets/hud/elements.png       九元素图集 3×3，每格 192（原 418）；格序：0 火 1 水 2 冰 / 3 电 4 风 5 土 / 6 毒 7 光 8 暗
  www/assets/hud/fusion-fire-wind.png  火焰旋风原画 192
显示最大约 82 逻辑像素（无尽主技 112 × 0.73），192 ≥ 两倍。SVG 框 / 角标不缩，直接复制（tools/art/hud_assets.py 也顺手复制）。
  www/assets/hud/fusions.png        T-031 融合图集 6×6，每格 128（Codex docs/art/fusion-01 四张 3×3、每格 418），
                                   格序 = index.json entries 里 frame 不为空的顺序（火焰旋风 frame 为空，继续用上面的独立图），
                                   和 www/src/config/fusion-art.js 的 FUSION_ART_FRAME 一一对应（测试核对）。
                                   融合只出现在副格（最大约 52 逻辑像素），128 够用；逐格按 418 裁，不跨格采样。
  www/assets/hud/resources.png      T-047 / T-050 资源图标 4×1，每格 128（Codex docs/art/resources-01/resources.png 母图 1254，
                                   按 README 的矩形裁，等比居中放进方形、保留透明边）：格序 0 精华 1 结晶 2 风暴之心 3 风暴晶核。
                                   详情最大 64 逻辑像素，128 够用；母图和示意图不进 APK。
需要 Pillow（本机没有 → GitHub Actions art.yml 里跑，产物下载回来提交）。用法（仓库根目录）：python3 tools/art/hud_assets.py
"""
import json
import os
import shutil

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'www', 'assets', 'hud')
CELL = 192
FCELL = 128
FCOLS = 6


def fusions():
    """融合图集：按 index.json entries 顺序（跳过 frame 为空的火焰旋风）逐格裁 418 → 128"""
    base = os.path.join(ROOT, 'docs', 'art', 'fusion-01')
    idx = json.load(open(os.path.join(base, 'index.json'), encoding='utf-8'))
    n = idx['frameSize']
    gx = idx['grid'][0]
    sheets = {}
    entries = [e for e in idx['entries'] if e['frame'] is not None]
    rows = (len(entries) + FCOLS - 1) // FCOLS
    atlas = Image.new('RGBA', (FCELL * FCOLS, FCELL * rows), (0, 0, 0, 0))
    for i, e in enumerate(entries):
        if e['source'] not in sheets:
            sheets[e['source']] = Image.open(os.path.join(base, e['source'])).convert('RGBA')
        sh = sheets[e['source']]
        cx, cy = e['frame'] % gx, e['frame'] // gx
        cell = sh.crop((cx * n, cy * n, cx * n + n, cy * n + n)).resize((FCELL, FCELL), Image.LANCZOS)
        atlas.paste(cell, ((i % FCOLS) * FCELL, (i // FCOLS) * FCELL))
    atlas.save(os.path.join(OUT, 'fusions.png'), optimize=True)
    print('fusions', len(entries), [e['key'] for e in entries])


RCELL = 128
# docs/art/resources-01/README.md：左上原点矩形（x, y, 宽, 高）
RESOURCES = [('essence', 140, 39, 361, 564), ('crystal', 680, 52, 473, 538), ('heart', 55, 661, 545, 536), ('cores', 652, 649, 540, 555)]


def resources():
    """资源图标：每个矩形等比缩进 RCELL 方格居中（不拉伸、不裁边）"""
    src = Image.open(os.path.join(ROOT, 'docs', 'art', 'resources-01', 'resources.png')).convert('RGBA')
    atlas = Image.new('RGBA', (RCELL * len(RESOURCES), RCELL), (0, 0, 0, 0))
    for i, (name, x, y, w, h) in enumerate(RESOURCES):
        k = RCELL / max(w, h)
        cell = src.crop((x, y, x + w, y + h)).resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS)
        atlas.paste(cell, (i * RCELL + (RCELL - cell.width) // 2, (RCELL - cell.height) // 2), cell)
    atlas.save(os.path.join(OUT, 'resources.png'), optimize=True)
    print('resources', [r[0] for r in RESOURCES])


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
    # T-033 被动图标（hud-v5，原样复制）
    for f in ('life', 'power', 'area', 'haste'):
        shutil.copy(os.path.join(ROOT, 'docs', 'art', 'hud-v5', f + '.svg'), os.path.join(OUT, 'passive-' + f + '.svg'))
    fusions()
    resources()
    print('ok', sorted(os.listdir(OUT)))


if __name__ == '__main__':
    main()
