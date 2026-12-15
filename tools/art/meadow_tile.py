"""T-035 第一关地面：Codex docs/art/world-01/meadow.png（1254×1254，单屏取景，不能直接平铺）→ 无缝平铺贴图。
  1. 等比放大到 1280×1280（Codex 试装按 1280 居中裁 720×1280 视口，游戏内 1:1 显示）。
  2. 压平大尺度明暗（只去掉 ~1/3 张图尺度的起伏，草簇和石板细节不动），整体平均亮度保持原图，避免跨接缝明暗跳变。
  3. 错位半张拼接（不镜像，不会出现对称草簇）：A = 原图，B = A 横向错开半张。B 的左右边缘本来就连续，
     中间有断口；A 的断口在边缘。左右两条带里用动态规划找 |A − B| 最小的接缝，接缝外取 B、内取 A，接缝羽化 6 px。
     再对结果纵向做同样的事（横向接缝必须首尾闭合，保证横向仍然无缝）。
  输出 www/assets/world/ground_meadow.jpg（不透明地面用 JPEG，4:4:4 不压色度，暗蓝不出色带）；
  样片 tools/art/out/meadow_*.png（2×2 平铺缩略图、接缝标记图），只给人看，不提交。
需要 Pillow + numpy（本机没有 → GitHub Actions art.yml）。用法（仓库根目录）：python3 tools/art/meadow_tile.py
"""
import os

import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
SRC = os.path.join(ROOT, 'docs', 'art', 'world-01', 'meadow.png')
OUT = os.path.join(ROOT, 'www', 'assets', 'world', 'ground_meadow.jpg')
PREVIEW = os.path.join(HERE, 'out')

N = 1280
BAND = (96, 352)   # 接缝搜索带：离边缘 96～352 px（B 的断口在中间，A 的断口在边缘，两边都远离）
FEATHER = 6        # 接缝羽化半径（px）
FLATTEN = 0.7      # 大尺度明暗压平比例


def blur_lowfreq(img, cells=4):
    """很粗的低频亮度：缩到 cells×cells 再双三次放大回来（只保留 1/cells 张图以上尺度的起伏）。"""
    h, w = img.shape[:2]
    small = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).resize((cells, cells), Image.BOX)
    return np.asarray(small.resize((w, h), Image.BICUBIC), dtype=np.float32)


def seam_path(cost, start=None):
    """cost[h, w] 自上而下找一条最小代价路径（每行左右最多挪 1 格），返回每行的列号。
    start 给定时起点固定在该列，且终点回到 start 附近（±1，首尾闭合，供环绕方向使用）。"""
    h, w = cost.shape
    inf = np.float32(1e18)
    acc = np.full((h, w), inf, dtype=np.float32)
    back = np.zeros((h, w), dtype=np.int8)
    if start is None:
        acc[0] = cost[0]
    else:
        acc[0, start] = cost[0, start]
    for y in range(1, h):
        prev = acc[y - 1]
        left = np.concatenate(([inf], prev[:-1]))
        right = np.concatenate((prev[1:], [inf]))
        stack = np.stack([left, prev, right])
        k = np.argmin(stack, axis=0)
        acc[y] = stack[k, np.arange(w)] + cost[y]
        back[y] = k - 1
    if start is None:
        x = int(np.argmin(acc[-1]))
    else:
        lo, hi = max(0, start - 1), min(w, start + 2)
        x = lo + int(np.argmin(acc[-1, lo:hi]))
    # 回溯：back 记的是「从上一行哪边来」（-1 左 / 0 中 / +1 右）
    path = np.zeros(h, dtype=np.int32)
    path[-1] = x
    for y in range(h - 1, 0, -1):
        x = x + int(back[y, x])
        path[y - 1] = x
    return path


def feather_mask(mask, r):
    """0/1 掩码的环绕方框模糊两次（≈ 高斯），只用于接缝两侧过渡。"""
    m = mask.astype(np.float32)
    for _ in range(2):
        for axis in (0, 1):
            acc = np.zeros_like(m)
            for d in range(-r, r + 1):
                acc += np.roll(m, d, axis=axis)
            m = acc / (2 * r + 1)
    return m


def make_periodic_x(a, closed):
    """横向变成无缝：返回 (结果, 两条接缝)。closed=True 时接缝首尾闭合（纵向也已无缝时用）。"""
    h, w = a.shape[:2]
    b = np.roll(a, w // 2, axis=1)
    diff = np.sqrt(((a - b) ** 2).sum(axis=2))
    seams = []
    lo, hi = BAND
    for side in ('left', 'right'):
        x0, x1 = (lo, hi) if side == 'left' else (w - hi, w - lo)
        cost = diff[:, x0:x1].copy()
        start = int(np.argmin(cost.sum(axis=0))) if closed else None
        p = seam_path(cost, start) + x0
        seams.append(p)
    left, right = seams
    cols = np.arange(w)[None, :]
    mask = (cols >= left[:, None]) & (cols < right[:, None])  # True = 取 A
    m = feather_mask(mask, FEATHER)[..., None]
    return a * m + b * (1 - m), seams, diff


def main():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    os.makedirs(PREVIEW, exist_ok=True)
    src = Image.open(SRC).convert('RGB').resize((N, N), Image.LANCZOS)
    a = np.asarray(src, dtype=np.float32)
    mean0 = a.mean(axis=(0, 1))

    low = blur_lowfreq(a)
    a = a - FLATTEN * (low - low.mean(axis=(0, 1)))

    # 横向：A 本身纵向还不连续，接缝不用闭合
    r1, seams_x, _ = make_periodic_x(a, closed=False)
    # 纵向：转置后同样处理；此时横向已无缝，纵向接缝（转置后的「列」）要首尾闭合，保持横向无缝
    r2t, seams_y, _ = make_periodic_x(np.transpose(r1, (1, 0, 2)).copy(), closed=True)
    out = np.transpose(r2t, (1, 0, 2))

    out += mean0 - out.mean(axis=(0, 1))  # 平均亮度回到原图（暗度不变）
    img = Image.fromarray(np.clip(np.rint(out), 0, 255).astype(np.uint8))
    img.save(OUT, quality=90, subsampling=0, optimize=True, progressive=False)
    print('ground_meadow', img.size, os.path.getsize(OUT), 'bytes')

    # 接缝误差：环绕边界两侧像素差 vs 图内相邻像素差（越接近 1 越看不出边）
    o = np.asarray(img, dtype=np.float32)
    inner = np.abs(np.diff(o, axis=1)).mean()
    wrap_x = np.abs(o[:, 0] - o[:, -1]).mean()
    wrap_y = np.abs(o[0] - o[-1]).mean()
    print('edge ratio x %.3f  y %.3f  (inner step %.2f)' % (wrap_x / inner, wrap_y / inner, inner))
    print('mean rgb src', np.round(mean0, 2), 'out', np.round(o.mean(axis=(0, 1)), 2))

    # 样片：2×2 平铺（缩到 1280）+ 同图标出接缝位置
    tiled = Image.new('RGB', (N * 2, N * 2))
    for i in range(2):
        for j in range(2):
            tiled.paste(img, (i * N, j * N))
    tiled.resize((N, N), Image.LANCZOS).save(os.path.join(PREVIEW, 'meadow_tiled2x2.png'))
    # 原尺寸看接缝细节：以四张交汇点为中心裁 1280×1280
    tiled.crop((N // 2, N // 2, N // 2 + N, N // 2 + N)).save(os.path.join(PREVIEW, 'meadow_corner.png'))
    marked = img.copy()
    d = ImageDraw.Draw(marked)
    for p in seams_x:
        d.point([(int(x), y) for y, x in enumerate(p)], fill=(255, 80, 80))
    for p in seams_y:
        d.point([(y, int(x)) for y, x in enumerate(p)], fill=(80, 255, 80))
    marked.save(os.path.join(PREVIEW, 'meadow_seams.png'))


if __name__ == '__main__':
    main()
