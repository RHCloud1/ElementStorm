"""T-035 第一关地面：Codex docs/art/world-01/meadow.png（1254×1254，单屏取景，不能直接平铺）→ 无缝平铺贴图。
  1. 等比放大到 1280×1280（Codex 试装按 1280 居中裁 720×1280 视口，像素密度和试装一致，游戏内 1:1 显示）。
  2. 压平大尺度明暗（只去掉 ~1/4 张图尺度的起伏，草簇和石板细节不动），平均亮度保持原图，避免跨接缝明暗跳变。
  3. 首尾重叠拼接（不镜像、不错位复制，每处内容在一张图里只出现一次）：右边 OVERLAP 宽的一条叠到左边同宽的一条上，
     在重叠区里用动态规划找 |右 − 左| 最小的接缝，接缝左边取右条、右边取左条，羽化 FEATHER px。宽度变成 1280 − OVERLAP。
     再对结果纵向做同样的事；此时横向已无缝，纵向接缝（沿横向走）首尾闭合，保证横向仍然无缝。
  输出 www/assets/world/ground_meadow.jpg（不透明地面用 JPEG，4:4:4 不压色度，暗蓝不出色带）；
  样片 tools/art/out/meadow_*.png（交汇点居中的原尺寸裁切、2×2 平铺缩略图、接缝标记），只给人看，不提交。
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

N = 1280          # 先放大到的尺寸
OVERLAP = 160     # 首尾重叠宽度 → 贴图 1120
MARGIN = 16       # 接缝离重叠区两端至少这么远（留给羽化）
FEATHER = 5       # 接缝羽化半径（px）
FLATTEN = 0.7     # 大尺度明暗压平比例


def lowfreq(img, cells=4):
    """很粗的低频亮度：缩到 cells×cells 再双三次放大回来。"""
    h, w = img.shape[:2]
    small = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).resize((cells, cells), Image.BOX)
    return np.asarray(small.resize((w, h), Image.BICUBIC), dtype=np.float32)


def seam_path(cost, closed):
    """cost[h, w] 自上而下找最小代价路径（每行左右最多挪 1 格），返回每行的列号。
    closed：起点固定在整列代价最小的列，终点回到起点 ±1（路径首尾相接，给已经无缝的方向用）。"""
    h, w = cost.shape
    inf = np.float32(1e18)
    acc = np.full((h, w), inf, dtype=np.float32)
    back = np.zeros((h, w), dtype=np.int8)
    start = int(np.argmin(cost.sum(axis=0))) if closed else None
    if closed:
        acc[0, start] = cost[0, start]
    else:
        acc[0] = cost[0]
    for y in range(1, h):
        prev = acc[y - 1]
        stack = np.stack([np.concatenate(([inf], prev[:-1])), prev, np.concatenate((prev[1:], [inf]))])
        k = np.argmin(stack, axis=0)
        acc[y] = stack[k, np.arange(w)] + cost[y]
        back[y] = k - 1
    if closed:
        lo, hi = max(0, start - 1), min(w, start + 2)
        x = lo + int(np.argmin(acc[-1, lo:hi]))
    else:
        x = int(np.argmin(acc[-1]))
    # 回溯：back 记的是「从上一行哪边来」（-1 左 / 0 中 / +1 右）
    path = np.zeros(h, dtype=np.int32)
    path[-1] = x
    for y in range(h - 1, 0, -1):
        x = x + int(back[y, x])
        path[y - 1] = x
    return path


def wrap_x(a, closed):
    """横向首尾重叠拼接，返回 (宽 W − OVERLAP 的结果, 接缝列号)。"""
    h, w = a.shape[:2]
    left, right = a[:, :OVERLAP], a[:, w - OVERLAP:]
    diff = np.sqrt(((left - right) ** 2).sum(axis=2))
    seam = seam_path(diff[:, MARGIN:OVERLAP - MARGIN], closed) + MARGIN
    # 接缝左边（j < seam）取右条，右边取左条；沿横向做两次方框模糊羽化（两端已经是 0 / 1，不越界）
    j = np.arange(OVERLAP)[None, :]
    m = (j >= seam[:, None]).astype(np.float32)
    for _ in range(2):
        pad = np.pad(m, ((0, 0), (FEATHER, FEATHER)), mode='edge')
        m = sum(pad[:, d:d + OVERLAP] for d in range(2 * FEATHER + 1)) / (2 * FEATHER + 1)
    m = m[..., None]
    out = a[:, :w - OVERLAP].copy()
    out[:, :OVERLAP] = left * m + right * (1 - m)
    return out, seam


def main():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    os.makedirs(PREVIEW, exist_ok=True)
    a = np.asarray(Image.open(SRC).convert('RGB').resize((N, N), Image.LANCZOS), dtype=np.float32)
    mean0 = a.mean(axis=(0, 1))
    low = lowfreq(a)
    a = a - FLATTEN * (low - low.mean(axis=(0, 1)))

    r1, seam_x = wrap_x(a, closed=False)                           # 横向：纵向还不连续，接缝不用闭合
    r2t, seam_y = wrap_x(np.transpose(r1, (1, 0, 2)).copy(), closed=True)  # 纵向：沿横向的接缝要首尾闭合
    out = np.transpose(r2t, (1, 0, 2))
    out += mean0 - out.mean(axis=(0, 1))  # 平均亮度回到原图（暗度不变）

    img = Image.fromarray(np.clip(np.rint(out), 0, 255).astype(np.uint8))
    img.save(OUT, quality=90, subsampling=0, optimize=True)
    T = img.size[0]
    print('ground_meadow', img.size, os.path.getsize(OUT), 'bytes')

    # 接缝误差：环绕边界两侧像素差 ÷ 图内相邻像素差（≈1 说明边界和图内任意相邻两列一样）
    o = np.asarray(img, dtype=np.float32)
    inner = np.abs(np.diff(o, axis=1)).mean()
    print('edge ratio x %.3f  y %.3f  (inner step %.2f)' % (
        np.abs(o[:, 0] - o[:, -1]).mean() / inner, np.abs(o[0] - o[-1]).mean() / inner, inner))
    print('mean rgb src', np.round(mean0, 2), 'out', np.round(o.mean(axis=(0, 1)), 2))

    tiled = Image.new('RGB', (T * 2, T * 2))
    for i in range(2):
        for j in range(2):
            tiled.paste(img, (i * T, j * T))
    tiled.crop((T // 2, T // 2, T // 2 + T, T // 2 + T)).save(os.path.join(PREVIEW, 'meadow_corner.png'))  # 四张交汇点居中
    tiled.resize((T, T), Image.LANCZOS).save(os.path.join(PREVIEW, 'meadow_tiled2x2.png'))
    marked = img.copy()
    d = ImageDraw.Draw(marked)
    d.point([(int(x), y) for y, x in enumerate(seam_x[:T])], fill=(255, 80, 80))   # 横向接缝（纵向拼接前的位置，示意）
    d.point([(x, int(y)) for x, y in enumerate(seam_y)], fill=(80, 255, 80))       # 纵向接缝
    marked.save(os.path.join(PREVIEW, 'meadow_seams.png'))


if __name__ == '__main__':
    main()
