"""所有精灵的绘制函数。每个函数返回 Canvas。尺寸是游戏内实际显示尺寸（720x1280 设计分辨率）。"""
import math
import random

from raster import (Canvas, circle, ellipse, polygon, capsule, union, subtract, quad_bezier, path, mix)
from palette import rgb

WHITE = (1, 1, 1)
BLACK = (0, 0, 0)


def _rim_silhouette(c, shape_at, body, rim, offset=1.6):
    """先画整体描边色，再把主体色错位盖上去，留出左上方一圈轮廓光。
    shape_at(dx, dy) 返回平移后的形状。"""
    c.fill(shape_at(0, 0), rim)
    c.fill(shape_at(offset, offset * 0.8), body, mode='atop')


def _glowing(w, h, draw, glow_r, strength, color=None):
    """在单独画布上画发光部件（眼睛、核心），加外发光后返回"""
    g = Canvas(w, h)
    draw(g)
    g.glow(glow_r, strength, color)
    return g


# ---------------- 环境 ----------------

def ground_tile(size=512, seed=7):
    """可无缝平铺的暗色地面：低频明暗斑 + 稀疏细裂纹（符文图案太显眼会暴露平铺，已去掉）"""
    rnd = random.Random(seed)
    c = Canvas(size, size)
    base, light, line, rune = rgb('ground'), rgb('groundLight'), rgb('groundLine'), rgb('groundRune')

    # 周期性数值噪声（格点在边界处取模，保证平铺无缝）
    def make_lattice(n):
        return [[rnd.random() for _ in range(n)] for _ in range(n)]

    def noise(lat, n, x, y):
        fx, fy = x / size * n, y / size * n
        x0, y0 = int(fx) % n, int(fy) % n
        x1, y1 = (x0 + 1) % n, (y0 + 1) % n
        tx, ty = fx - int(fx), fy - int(fy)
        tx, ty = tx * tx * (3 - 2 * tx), ty * ty * (3 - 2 * ty)
        a = lat[y0][x0] + (lat[y0][x1] - lat[y0][x0]) * tx
        b = lat[y1][x0] + (lat[y1][x1] - lat[y1][x0]) * tx
        return a + (b - a) * ty

    l4, l8, l16 = make_lattice(4), make_lattice(8), make_lattice(16)
    for y in range(size):
        for x in range(size):
            v = noise(l4, 4, x, y) * 0.55 + noise(l8, 8, x, y) * 0.3 + noise(l16, 16, x, y) * 0.15
            t = max(0.0, min(1.0, (v - 0.35) * 1.6))
            col = mix(base, light, t * 0.85)
            # 细颗粒
            col = mix(col, BLACK, rnd.random() * 0.06)
            i = y * size + x
            c.r[i], c.g[i], c.b[i], c.a[i] = col[0], col[1], col[2], 1.0

    # 裂纹：随机折线，在 ±size 偏移处重复绘制以保证无缝
    def wrapped(shape_fn):
        for ox in (-size, 0, size):
            for oy in (-size, 0, size):
                c.fill(shape_fn(ox, oy), line, alpha=0.4)

    for _ in range(7):
        x, y = rnd.uniform(0, size), rnd.uniform(0, size)
        ang = rnd.uniform(0, math.pi * 2)
        for _ in range(rnd.randint(3, 6)):
            nx = x + math.cos(ang) * rnd.uniform(10, 26)
            ny = y + math.sin(ang) * rnd.uniform(10, 26)
            wrapped(lambda ox, oy, x=x, y=y, nx=nx, ny=ny: capsule(x + ox, y + oy, nx + ox, ny + oy, 0.6))
            x, y = nx, ny
            ang += rnd.uniform(-0.9, 0.9)

    return c


def fog(size=384, seed=11):
    """暗雾层：可平铺的低频暗斑（黑色 + alpha）。尺寸与地面 512 不同，叠加后看不出重复。"""
    rnd = random.Random(seed)
    c = Canvas(size, size)
    n = 3
    lat = [[rnd.random() for _ in range(n)] for _ in range(n)]
    lat2 = [[rnd.random() for _ in range(n * 2)] for _ in range(n * 2)]

    def noise(lt, m, x, y):
        fx, fy = x / size * m, y / size * m
        x0, y0 = int(fx) % m, int(fy) % m
        x1, y1 = (x0 + 1) % m, (y0 + 1) % m
        tx, ty = fx - int(fx), fy - int(fy)
        tx, ty = tx * tx * (3 - 2 * tx), ty * ty * (3 - 2 * ty)
        a = lt[y0][x0] + (lt[y0][x1] - lt[y0][x0]) * tx
        b = lt[y1][x0] + (lt[y1][x1] - lt[y1][x0]) * tx
        return a + (b - a) * ty

    for y in range(size):
        for x in range(size):
            v = noise(lat, n, x, y) * 0.65 + noise(lat2, n * 2, x, y) * 0.35
            c.a[y * size + x] = max(0.0, min(1.0, (v - 0.4) * 1.4)) * 0.55
    return c


def vignette(w=180, h=320):
    """暗角（游戏中放大 4 倍铺满屏幕）。黑色，alpha 越靠边越大。"""
    c = Canvas(w, h)
    for y in range(h):
        for x in range(w):
            nx = (x + 0.5) / w * 2 - 1
            ny = (y + 0.5) / h * 2 - 1
            d = math.sqrt(nx * nx * 1.0 + ny * ny * 0.85)
            t = max(0.0, min(1.0, (d - 0.5) / 0.75))
            a = t * t * (3 - 2 * t) * 0.82
            c.a[y * w + x] = a
    return c


def light(size=256):
    """柔光：白色径向渐变，游戏里以 ADD 叠加、低透明度，照亮玩家周围地面"""
    c = Canvas(size, size)
    c.radial(size / 2, size / 2, size / 2, WHITE, 1.0, 1.8, mode='over')
    return c


def shadow(w=64, h=24):
    c = Canvas(w, h)
    c.fill(ellipse(w / 2, h / 2, w / 2 - 8, h / 2 - 6), BLACK, alpha=0.7)
    c.blur(3)
    return c


# ---------------- 角色 ----------------

def player():
    """兜帽法师剪影：尖兜帽 + 斗篷，帽檐下一双亮眼。胸口元素核心是单独的 player_core。"""
    w, h = 72, 88
    c = Canvas(w, h)
    cx = w / 2

    def body_at(dx, dy):
        hood = path(quad_bezier((cx - 15 + dx, 40 + dy), (cx - 14 + dx, 14 + dy), (cx + 5 + dx, 6 + dy)),
                    quad_bezier((cx + 5 + dx, 6 + dy), (cx + 2 + dx, 16 + dy), (cx + 15 + dx, 40 + dy)))
        cloak = path(
            [(cx - 13 + dx, 36 + dy)],
            quad_bezier((cx - 13 + dx, 36 + dy), (cx - 22 + dx, 60 + dy), (cx - 24 + dx, 80 + dy)),
            quad_bezier((cx - 24 + dx, 80 + dy), (cx - 12 + dx, 76 + dy), (cx - 6 + dx, 81 + dy)),
            quad_bezier((cx - 6 + dx, 81 + dy), (cx + 2 + dx, 76 + dy), (cx + 8 + dx, 81 + dy)),
            quad_bezier((cx + 8 + dx, 81 + dy), (cx + 16 + dx, 76 + dy), (cx + 24 + dx, 80 + dy)),
            quad_bezier((cx + 24 + dx, 80 + dy), (cx + 22 + dx, 60 + dy), (cx + 13 + dx, 36 + dy)),
        )
        return union(polygon(hood), polygon(cloak))

    _rim_silhouette(c, body_at, rgb('cloak'), rgb('cloakRim'), offset=1.8)

    # 斗篷褶皱（稍亮的细线）
    fold = rgb('cloakLight')
    c.fill(capsule(cx - 6, 50, cx - 10, 76, 1.1), fold, alpha=0.7, mode='atop')
    c.fill(capsule(cx + 5, 52, cx + 9, 76, 1.1), fold, alpha=0.5, mode='atop')

    # 兜帽里的阴影脸
    c.fill(ellipse(cx + 1, 31, 8.5, 7.5), rgb('void'))

    # 眼睛
    eyes = _glowing(w, h, lambda g: (g.fill(ellipse(cx - 2.5, 31, 1.8, 1.3), rgb('playerEye')),
                                     g.fill(ellipse(cx + 4.5, 31, 1.8, 1.3), rgb('playerEye'))), 2, 1.6)
    c.draw(eyes, 0, 0)
    return c


def player_core(size=40):
    """胸口元素核心（白色菱形 + 光晕），游戏中按元素着色、ADD 叠加"""
    c = Canvas(size, size)
    m = size / 2
    c.radial(m, m, m, WHITE, 0.55, 2.4, mode='over')
    c.fill(polygon([(m, m - 6), (m + 4, m), (m, m + 6), (m - 4, m)]), WHITE)
    return c


def slime():
    """暗影史莱姆：近黑的软泥团，左上冷色轮廓光，一双酸绿色发光眼"""
    w, h = 64, 56
    c = Canvas(w, h)
    cx = w / 2

    def body_at(dx, dy):
        top = quad_bezier((6 + dx, 46 + dy), (8 + dx, 8 + dy), (cx + dx, 10 + dy), 16)
        top2 = quad_bezier((cx + dx, 10 + dy), (w - 8 + dx, 8 + dy), (w - 6 + dx, 46 + dy), 16)
        bottom = quad_bezier((w - 6 + dx, 46 + dy), (cx + dx, 54 + dy), (6 + dx, 46 + dy), 16)
        return union(polygon(path(top, top2, bottom)), circle(14 + dx, 47 + dy, 4.5), circle(w - 18 + dx, 48 + dy, 3.5))

    _rim_silhouette(c, body_at, rgb('enemyBody'), rgb('enemyRim'), offset=1.8)
    # 内部层次（稍亮的一团，体现半透明感）
    c.fill(ellipse(cx + 4, 36, 15, 9), rgb('enemyMid'), alpha=0.9, mode='atop')

    acid = rgb('eyeAcid')
    eyes = _glowing(w, h, lambda g: (g.fill(ellipse(cx - 8, 27, 4.2, 5.2, 0.15), acid),
                                     g.fill(ellipse(cx + 8, 27, 4.2, 5.2, -0.15), acid)), 3, 1.5)
    c.draw(eyes, 0, 0)
    # 眼睛高光
    c.fill(circle(cx - 9, 25.5, 1.2), (1, 1, 1), alpha=0.85)
    c.fill(circle(cx + 7, 25.5, 1.2), (1, 1, 1), alpha=0.85)
    return c


def golem():
    """石巨人（第一个 Boss）：近黑的岩石巨人剪影，宽肩粗臂，冷色轮廓光；胸口与眼睛是熔岩橙的发光裂缝"""
    w, h = 176, 168
    c = Canvas(w, h)
    cx = w / 2

    def body_at(dx, dy):
        torso = polygon([(cx - 44 + dx, 52 + dy), (cx + 44 + dx, 52 + dy), (cx + 34 + dx, 122 + dy), (cx - 34 + dx, 122 + dy)])
        head = polygon([(cx - 20 + dx, 22 + dy), (cx + 20 + dx, 22 + dy), (cx + 24 + dx, 52 + dy), (cx - 24 + dx, 52 + dy)])
        armL = polygon([(cx - 44 + dx, 54 + dy), (cx - 70 + dx, 70 + dy), (cx - 74 + dx, 128 + dy), (cx - 54 + dx, 132 + dy), (cx - 40 + dx, 86 + dy)])
        armR = polygon([(cx + 44 + dx, 54 + dy), (cx + 70 + dx, 70 + dy), (cx + 74 + dx, 128 + dy), (cx + 54 + dx, 132 + dy), (cx + 40 + dx, 86 + dy)])
        fistL = circle(cx - 64 + dx, 136 + dy, 15)
        fistR = circle(cx + 64 + dx, 136 + dy, 15)
        legs = union(polygon([(cx - 30 + dx, 118 + dy), (cx - 6 + dx, 118 + dy), (cx - 10 + dx, 160 + dy), (cx - 34 + dx, 160 + dy)]),
                     polygon([(cx + 6 + dx, 118 + dy), (cx + 30 + dx, 118 + dy), (cx + 34 + dx, 160 + dy), (cx + 10 + dx, 160 + dy)]))
        return union(torso, head, armL, armR, fistL, fistR, legs)

    _rim_silhouette(c, body_at, rgb('enemyBody'), rgb('enemyRim'), offset=2.4)
    c.fill(polygon([(cx - 30, 60), (cx + 26, 58), (cx + 20, 110), (cx - 24, 112)]), rgb('enemyMid'), alpha=0.9, mode='atop')
    ember = rgb('eyeEmber')
    glow = _glowing(w, h, lambda g: (
        g.fill(polygon([(cx - 13, 34), (cx - 4, 36), (cx - 5, 40), (cx - 13, 39)]), ember),
        g.fill(polygon([(cx + 13, 34), (cx + 4, 36), (cx + 5, 40), (cx + 13, 39)]), ember),
        g.fill(capsule(cx - 6, 70, cx + 3, 84, 2.2), ember),
        g.fill(capsule(cx + 3, 84, cx - 4, 98, 1.8), ember),
        g.fill(capsule(cx + 3, 84, cx + 16, 92, 1.5), ember),
        g.fill(circle(cx - 2, 80, 6), ember, alpha=0.6),
    ), 4, 1.6)
    c.draw(glow, 0, 0)
    return c


def tidejelly():
    """潮渊水母（水 Boss）：近黑的伞盖 + 垂下的波浪触手，冷色轮廓光；伞盖里一颗水蓝发光核心和一排发光斑点"""
    w, h = 184, 184
    c = Canvas(w, h)
    cx = w / 2

    def body_at(dx, dy):
        top = quad_bezier((cx - 70 + dx, 82 + dy), (cx - 66 + dx, 8 + dy), (cx + dx, 10 + dy), 18)
        top2 = quad_bezier((cx + dx, 10 + dy), (cx + 66 + dx, 8 + dy), (cx + 70 + dx, 82 + dy), 18)
        # 伞盖下缘：扇贝形
        rim = []
        n = 7
        for i in range(n):
            x0 = cx + 70 - (140 * i) / n
            x1 = cx + 70 - (140 * (i + 1)) / n
            rim += quad_bezier((x0 + dx, 82 + dy), ((x0 + x1) / 2 + dx, 98 + dy), (x1 + dx, 82 + dy), 6)
        bell = polygon(path(top, top2, rim))
        parts = [bell]
        # 触手：一串变细的胶囊，左右摆动
        for k, x in enumerate((-52, -30, -10, 10, 30, 52)):
            ph = k * 1.3
            px, py = cx + x * 0.9 + dx, 88 + dy
            for j in range(7):
                nx = cx + x * (0.9 + j * 0.06) + math.sin(ph + j * 0.9) * 7 + dx
                ny = 88 + (j + 1) * 12.5 + dy
                parts.append(capsule(px, py, nx, ny, max(1.6, 5.2 - j * 0.55)))
                px, py = nx, ny
        return union(*parts)

    _rim_silhouette(c, body_at, rgb('enemyBody'), rgb('enemyRim'), offset=2.4)
    c.fill(ellipse(cx + 6, 54, 44, 24), rgb('enemyMid'), alpha=0.9, mode='atop')
    tide = rgb('eyeTide')
    glow = _glowing(w, h, lambda g: (
        g.fill(circle(cx, 50, 15), tide, alpha=0.75),
        g.fill(circle(cx, 50, 7), mix(tide, WHITE, 0.6)),
        g.fill(ellipse(cx - 22, 66, 5, 6, 0.2), tide),
        g.fill(ellipse(cx + 22, 66, 5, 6, -0.2), tide),
        *[g.fill(circle(cx + x, 84 + abs(x) * 0.05, 2.4), tide, alpha=0.9) for x in (-54, -36, -18, 0, 18, 36, 54)],
    ), 5, 1.7)
    c.draw(glow, 0, 0)
    c.fill(circle(cx - 23, 64, 1.6), WHITE, alpha=0.85)
    c.fill(circle(cx + 21, 64, 1.6), WHITE, alpha=0.85)
    return c


def magmafiend():
    """熔岩魔（火 Boss）：弓背的魁梧剪影，两只弯角，粗壮的前臂；身上熔岩裂缝和眼睛发红橙光"""
    w, h = 184, 172
    c = Canvas(w, h)
    cx = w / 2

    def body_at(dx, dy):
        torso = polygon([(cx - 50 + dx, 60 + dy), (cx + 50 + dx, 60 + dy), (cx + 36 + dx, 124 + dy), (cx - 36 + dx, 124 + dy)])
        hump = ellipse(cx + dx, 66 + dy, 54, 24)
        head = polygon([(cx - 22 + dx, 34 + dy), (cx + 22 + dx, 34 + dy), (cx + 26 + dx, 62 + dy), (cx - 26 + dx, 62 + dy)])
        hornL = polygon(path(quad_bezier((cx - 18 + dx, 38 + dy), (cx - 50 + dx, 30 + dy), (cx - 46 + dx, 4 + dy), 10),
                             quad_bezier((cx - 46 + dx, 4 + dy), (cx - 40 + dx, 24 + dy), (cx - 12 + dx, 32 + dy), 10)))
        hornR = polygon(path(quad_bezier((cx + 18 + dx, 38 + dy), (cx + 50 + dx, 30 + dy), (cx + 46 + dx, 4 + dy), 10),
                             quad_bezier((cx + 46 + dx, 4 + dy), (cx + 40 + dx, 24 + dy), (cx + 12 + dx, 32 + dy), 10)))
        armL = polygon([(cx - 48 + dx, 62 + dy), (cx - 78 + dx, 84 + dy), (cx - 80 + dx, 134 + dy), (cx - 58 + dx, 138 + dy), (cx - 42 + dx, 92 + dy)])
        armR = polygon([(cx + 48 + dx, 62 + dy), (cx + 78 + dx, 84 + dy), (cx + 80 + dx, 134 + dy), (cx + 58 + dx, 138 + dy), (cx + 42 + dx, 92 + dy)])
        clawL = polygon([(cx - 84 + dx, 132 + dy), (cx - 54 + dx, 134 + dy), (cx - 60 + dx, 152 + dy), (cx - 70 + dx, 146 + dy), (cx - 80 + dx, 154 + dy)])
        clawR = polygon([(cx + 84 + dx, 132 + dy), (cx + 54 + dx, 134 + dy), (cx + 60 + dx, 152 + dy), (cx + 70 + dx, 146 + dy), (cx + 80 + dx, 154 + dy)])
        legs = union(polygon([(cx - 32 + dx, 120 + dy), (cx - 6 + dx, 120 + dy), (cx - 12 + dx, 166 + dy), (cx - 38 + dx, 166 + dy)]),
                     polygon([(cx + 6 + dx, 120 + dy), (cx + 32 + dx, 120 + dy), (cx + 38 + dx, 166 + dy), (cx + 12 + dx, 166 + dy)]))
        return union(torso, hump, head, hornL, hornR, armL, armR, clawL, clawR, legs)

    _rim_silhouette(c, body_at, rgb('enemyBody'), rgb('enemyRim'), offset=2.4)
    c.fill(polygon([(cx - 34, 70), (cx + 30, 68), (cx + 22, 118), (cx - 26, 120)]), rgb('enemyMid'), alpha=0.9, mode='atop')
    magma = rgb('eyeMagma')
    hot = mix(magma, rgb('fireCore'), 0.5)
    glow = _glowing(w, h, lambda g: (
        g.fill(polygon([(cx - 15, 46), (cx - 4, 49), (cx - 5, 53), (cx - 15, 51)]), hot),
        g.fill(polygon([(cx + 15, 46), (cx + 4, 49), (cx + 5, 53), (cx + 15, 51)]), hot),
        g.fill(circle(cx, 92, 10), magma, alpha=0.85),
        g.fill(circle(cx, 92, 4.5), mix(hot, WHITE, 0.4)),
        g.fill(capsule(cx - 4, 80, cx - 18, 70, 2.0), magma),
        g.fill(capsule(cx + 6, 100, cx + 20, 114, 2.0), magma),
        g.fill(capsule(cx - 8, 102, cx - 22, 110, 1.6), magma),
        g.fill(capsule(cx + 4, 82, cx + 24, 76, 1.6), magma),
        g.fill(capsule(cx - 66, 104, cx - 60, 126, 1.6), magma),
        g.fill(capsule(cx + 66, 104, cx + 60, 126, 1.6), magma),
    ), 5, 1.7)
    c.draw(glow, 0, 0)
    return c


def coin(size=30):
    """金币：金色圆片 + 内圈暗线 + 中间方孔感的高光，外发光"""
    c = Canvas(size, size)
    cx = size / 2
    gold = rgb('gold')
    c.fill(circle(cx, cx, size * 0.36), mix(gold, BLACK, 0.25))
    c.fill(circle(cx - 0.8, cx - 0.8, size * 0.33), gold)
    c.fill(subtract(circle(cx, cx, size * 0.24), circle(cx, cx, size * 0.2)), mix(gold, BLACK, 0.35))
    c.fill(polygon([(cx - 3, cx - 3), (cx + 3, cx - 3), (cx + 3, cx + 3), (cx - 3, cx + 3)]), mix(gold, WHITE, 0.55))
    c.fill(ellipse(cx - 3.5, cx - 4.5, 3.2, 1.6, -0.6), WHITE, alpha=0.8)
    c.glow(2, 0.8, gold)
    return c


def chest():
    """宝箱：深色箱体 + 金色包边，缝隙里透出金光"""
    w, h = 52, 44
    c = Canvas(w, h)
    gold = rgb('gold')
    c.fill(polygon([(6, 18), (46, 18), (44, 40), (8, 40)]), rgb('uiPanel2'))
    c.fill(polygon([(6, 18), (10, 6), (42, 6), (46, 18)]), rgb('uiPanel'))
    for poly in ([(6, 17), (46, 17), (46, 20), (6, 20)], [(23, 6), (29, 6), (29, 40), (23, 40)], [(6, 38), (46, 38), (45, 41), (7, 41)]):
        c.fill(polygon(poly), gold, alpha=0.95)
    c.fill(polygon([(22, 19), (30, 19), (30, 27), (22, 27)]), (1, 1, 0.85))
    c.glow(3, 1.0, gold)
    return c


def bat():
    """暗影蝙蝠：锯齿翅膀剪影，血红色发光眼"""
    w, h = 80, 52
    c = Canvas(w, h)
    cx = w / 2

    def body_at(dx, dy):
        def wing(sign):
            s = sign
            pts = [
                (cx + s * 6 + dx, 20 + dy),
                (cx + s * 22 + dx, 8 + dy),
                (cx + s * 36 + dx, 12 + dy),
                (cx + s * 37 + dx, 30 + dy),
                (cx + s * 30 + dx, 26 + dy),
                (cx + s * 25 + dx, 36 + dy),
                (cx + s * 18 + dx, 30 + dy),
                (cx + s * 11 + dx, 38 + dy),
                (cx + s * 6 + dx, 30 + dy),
            ]
            return polygon(pts)
        ears = union(polygon([(cx - 9 + dx, 18 + dy), (cx - 7 + dx, 5 + dy), (cx - 2 + dx, 14 + dy)]),
                     polygon([(cx + 9 + dx, 18 + dy), (cx + 7 + dx, 5 + dy), (cx + 2 + dx, 14 + dy)]))
        return union(wing(-1), wing(1), ellipse(cx + dx, 25 + dy, 10, 13), ears)

    _rim_silhouette(c, body_at, rgb('enemyBody'), rgb('enemyRim'), offset=1.6)
    blood = rgb('eyeBlood')
    eyes = _glowing(w, h, lambda g: (g.fill(ellipse(cx - 4.2, 22, 2.6, 2.0, 0.3), blood),
                                     g.fill(ellipse(cx + 4.2, 22, 2.6, 2.0, -0.3), blood)), 3, 1.7)
    c.draw(eyes, 0, 0)
    return c


# ---------------- 特效（白色，运行时着色） ----------------

def glow(size=128):
    """柔和光晕：ADD 叠加用"""
    c = Canvas(size, size)
    c.radial(size / 2, size / 2, size / 2, WHITE, 1.0, 2.2, mode='over')
    return c


def orb(size=32):
    """投射物的白热核心"""
    c = Canvas(size, size)
    m = size / 2
    c.radial(m, m, m, WHITE, 0.8, 2.0, mode='over')
    c.fill(circle(m, m, size * 0.2), WHITE)
    return c


def spark(w=28, h=8):
    """细长火花（受击/爆炸碎屑）"""
    c = Canvas(w, h)
    m = h / 2
    pts = [(1, m), (w * 0.7, 1.2), (w - 1, m), (w * 0.7, h - 1.2)]
    c.fill(polygon(pts), WHITE)
    c.glow(1, 0.6)
    return c


def ember(size=14):
    c = Canvas(size, size)
    m = size / 2
    c.radial(m, m, m, WHITE, 1.0, 1.5, mode='over')
    return c


def ring(size=128):
    """冲击波环"""
    c = Canvas(size, size)
    m = size / 2
    rr = size / 2 - 10
    c.fill((lambda x, y: rr - 5 <= math.hypot(x - m, y - m) <= rr, (m - rr, m - rr, m + rr, m + rr)), WHITE)
    c.glow(4, 1.2)
    return c


def wave(size=256):
    """潮汐环的水波：外缘一圈亮边 + 内侧一道细波纹 + 向中心渐隐的水幕"""
    c = Canvas(size, size)
    m = size / 2
    R = size / 2 - 10
    r2 = R * 0.84
    for y in range(size):
        for x in range(size):
            d = math.hypot(x + 0.5 - m, y + 0.5 - m)
            if d <= R:
                a = 0.3 * (d / R) ** 5 + max(0.0, 1 - (R - d) / 7) ** 1.5
                a += 0.35 * max(0.0, 1 - abs(d - r2) / 2.5)
            else:
                a = max(0.0, 1 - (d - R) / 1.5)
            a = min(1.0, a)
            i = y * size + x
            c.r[i] = c.g[i] = c.b[i] = c.a[i] = a
    c.glow(3, 0.8)
    return c


def blade(size=96):
    """疾风刃的旋风：三条渐细的螺旋风臂 + 白热中心；运行时旋转 + 着色"""
    c = Canvas(size, size)
    m = size / 2
    R = size * 0.42
    steps = 18
    for k in range(3):
        a0 = k * math.tau / 3
        left, right = [], []
        for i in range(steps + 1):
            t = 0.12 + 0.88 * i / steps
            th = a0 + t * 2.4
            r = R * t
            w = size * 0.11 * math.sin(math.pi * min(1.0, t * 1.15)) + 0.6
            x, y = m + math.cos(th) * r, m + math.sin(th) * r
            # 螺旋切线的法向近似用径向方向
            nx, ny = math.cos(th), math.sin(th)
            left.append((x + nx * w / 2, y + ny * w / 2))
            right.append((x - nx * w / 2, y - ny * w / 2))
        c.fill(polygon(left + right[::-1]), WHITE, alpha=0.95)
    c.radial(m, m, size * 0.22, WHITE, 0.9, 1.6, mode='over')
    c.glow(3, 1.0)
    return c


def shard(w=32, h=70):
    """霜棱环的冰锥：细长多切面冰晶（左亮、右中、底暗、中脊高光 + 亮边），尖端朝上；运行时着色并沿切线旋转"""
    c = Canvas(w, h)
    cx = w / 2
    top, bot = 3, h - 4
    mid = top + (bot - top) * 0.66
    half = 9
    tip, base = (cx, top), (cx, bot)
    lft, rgt = (cx - half, mid), (cx + half, mid)
    c.fill(polygon([tip, rgt, base, lft]), WHITE, alpha=0.5)
    c.fill(polygon([tip, (cx, mid + 3), lft]), WHITE, alpha=0.95)          # 左上亮面
    c.fill(polygon([tip, rgt, (cx, mid + 3)]), WHITE, alpha=0.62)          # 右上
    c.fill(polygon([lft, (cx, mid + 3), base]), WHITE, alpha=0.42)         # 左下暗面
    c.fill(polygon([(cx, mid + 3), rgt, base]), WHITE, alpha=0.28)         # 右下最暗
    c.fill(polygon([tip, (cx + 1, mid + 3), (cx - 1, mid + 3)]), WHITE)    # 中脊高光
    c.fill(polygon([tip, (cx - half * 0.55, top + (mid - top) * 0.55), (cx - half * 0.4, top + (mid - top) * 0.55)]), WHITE)  # 左边缘反光
    c.glow(3, 1.0)
    return c


def tornado(w=112, h=144):
    """旋风（亚索式龙卷风）：下窄上宽的漏斗，由一圈圈螺旋风痕组成（每圈只画一段弧、沿弧渐隐，起点逐圈错开），
    前半弧亮、后半弧暗，略微弯曲；运行时着灰白色（融合后带材料元素色），左右摆动 + 缩放模拟旋转"""
    c = Canvas(w, h)
    bands = 12
    for k in range(bands):
        t = k / (bands - 1)                        # 0 底 → 1 顶
        cy = h - 10 - t * (h - 26)
        rx = 6 + t * (w * 0.43 - 6)
        ry = rx * 0.27 + 1.5
        cx = w / 2 + math.sin(t * 3.0) * 7
        th = 1.8 + t * 2.6
        a0 = k * 1.15                              # 每圈起点错开 → 螺旋感
        for start, span, bright in ((a0, 3.4, 1.0), (a0 + math.pi, 2.2, 0.45)):
            def inside(x, y, cx=cx, cy=cy, rx=rx, ry=ry, th=th, start=start, span=span):
                dx, dy = (x - cx) / rx, (y - cy) / ry
                d = math.hypot(dx, dy)
                if abs(d - 1) * min(rx, ry * 2.2) > th / 2:
                    return False
                ang = (math.atan2(dy, dx) - start) % math.tau
                return ang <= span
            def shade(x, y, cx=cx, cy=cy, rx=rx, ry=ry, start=start, span=span, bright=bright):
                ang = (math.atan2((y - cy) / ry, (x - cx) / rx) - start) % math.tau
                v = bright * (0.25 + 0.75 * (ang / span))  # 沿弧由暗到亮（风痕的头部最亮）
                return (v, v, v)
            c.fill((inside, (cx - rx - th, cy - ry - th, cx + rx + th, cy + ry + th)), shade, alpha=0.5 + 0.4 * t)
    c.fill(polygon([(w / 2 - 3, h - 10), (w / 2 + 3, h - 10), (w / 2 + w * 0.28, 22), (w / 2 - w * 0.28, 22)]), WHITE, alpha=0.08)
    c.glow(3, 0.8)
    return c


def beam(w=64, h=48):
    """激光光束：横向均匀、纵向是细亮芯 + 宽柔光，减去边缘值保证上下边缘完全透明（放大做泛光时不会出现硬边）；
    游戏里横向拉伸到目标距离并旋转"""
    c = Canvas(w, h)
    m = h / 2

    def f(dy):
        return math.exp(-(dy / 2.6) ** 2) + 0.45 * math.exp(-(dy / 8.5) ** 2)

    edge = f(m)
    for y in range(h):
        a = max(0.0, (f(y + 0.5 - m) - edge) / (1 - edge))
        a = min(1.0, a)
        for x in range(w):
            i = y * w + x
            c.r[i] = c.g[i] = c.b[i] = c.a[i] = a
    return c


def bloom(w=64, h=48):
    """激光泛光层：纵向宽柔光（边缘完全透明）× 横向两端渐隐，避免泛光矩形的两端出现硬边"""
    c = Canvas(w, h)
    m = h / 2

    def f(dy):
        return math.exp(-(dy / (h / 5)) ** 2)

    edge = f(m)
    for y in range(h):
        v = max(0.0, (f(y + 0.5 - m) - edge) / (1 - edge))
        for x in range(w):
            u = (x + 0.5) / w
            ramp = min(1.0, u / 0.2, (1 - u) / 0.2)
            ramp = ramp * ramp * (3 - 2 * ramp)
            i = y * w + x
            c.r[i] = c.g[i] = c.b[i] = c.a[i] = v * ramp
    return c


def spike(w=44, h=64):
    """裂地的岩刺：一大两小的尖锐岩柱，多切面（左亮右暗），底部碎石；白色绘制，运行时着琥珀褐色"""
    c = Canvas(w, h)
    def rock(cx, top, half, base, a):
        tip = (cx + half * 0.15, top)
        l, r = (cx - half, base), (cx + half, base)
        mid = (cx + half * 0.1, base - (base - top) * 0.35)
        c.fill(polygon([tip, r, l]), WHITE, alpha=0.55 * a)
        c.fill(polygon([tip, mid, l]), WHITE, alpha=0.95 * a)      # 左亮面
        c.fill(polygon([tip, (tip[0] + 0.8, top + 2), mid]), WHITE, alpha=a)  # 棱线高光
    rock(w * 0.3, h * 0.38, 7, h - 6, 0.75)
    rock(w * 0.72, h * 0.45, 6.5, h - 6, 0.7)
    rock(w * 0.5, 3, 11, h - 4, 1.0)
    for bx, by, br in ((w * 0.18, h - 5, 3.5), (w * 0.82, h - 4, 3), (w * 0.55, h - 3, 2.5)):
        c.fill(circle(bx, by, br), WHITE, alpha=0.6)
    c.glow(2, 0.5)
    return c


def iceblock(w=72, h=72):
    """冻结时罩在怪物身上的冰壳：不规则多边形冰块，半透明，左上亮面 + 棱线高光 + 亮边；白色绘制，运行时着冰色"""
    c = Canvas(w, h)
    pts = [(10, 22), (26, 6), (50, 8), (64, 24), (62, 50), (46, 66), (22, 64), (8, 46)]
    c.fill(polygon(pts), WHITE, alpha=0.32)
    c.fill(polygon([(10, 22), (26, 6), (50, 8), (36, 30), (18, 34)]), WHITE, alpha=0.32)   # 左上亮面
    c.fill(polygon([(36, 30), (50, 8), (64, 24), (62, 50)]), WHITE, alpha=0.14)            # 右侧
    for a, b in (((26, 6), (36, 30)), ((36, 30), (46, 66)), ((36, 30), (8, 46)), ((50, 8), (36, 30))):
        c.fill(capsule(a[0], a[1], b[0], b[1], 0.9), WHITE, alpha=0.7)                       # 棱线
    ring = subtract(polygon(pts), polygon([(x * 0.9 + 3.6, y * 0.9 + 3.6) for x, y in pts]))
    c.fill(ring, WHITE, alpha=0.85)                                                          # 亮边
    c.fill(polygon([(16, 22), (26, 12), (30, 14), (20, 26)]), WHITE, alpha=0.9)               # 反光
    c.glow(2, 0.6)
    return c


def boulder(w=40, h=36):
    """岩盾的护甲石块：圆润的不规则多边形岩石，左上亮面、右下暗面、几道裂纹；白色绘制，运行时着琥珀褐"""
    c = Canvas(w, h)
    pts = [(7, 14), (13, 6), (24, 4), (33, 9), (36, 19), (31, 29), (19, 33), (9, 29), (4, 21)]
    c.fill(polygon(pts), WHITE, alpha=0.62)
    c.fill(polygon([(7, 14), (13, 6), (24, 4), (22, 15), (11, 19)]), WHITE, alpha=0.38)        # 左上亮面
    c.fill(polygon([(22, 15), (33, 9), (36, 19), (31, 29), (24, 24)]), WHITE, alpha=0.12, mode='erase')  # 右侧暗一点
    c.fill(polygon([(9, 29), (19, 33), (31, 29), (24, 24), (14, 25)]), WHITE, alpha=0.25, mode='erase')  # 底部暗面
    for a, b in (((22, 15), (24, 24)), ((22, 15), (11, 19)), ((24, 24), (14, 25))):
        c.fill(capsule(a[0], a[1], b[0], b[1], 0.7), WHITE, alpha=0.2, mode='erase')                     # 裂纹
    c.fill(polygon([(12, 9), (17, 6.5), (18, 8), (13, 11)]), WHITE, alpha=0.9)                          # 高光
    c.glow(2, 0.45)
    return c


# ---------------- 地图道具图标（白色，运行时着色；外圈光晕由游戏里叠加） ----------------

def _icon_canvas():
    return Canvas(44, 44)


def item_magnet():
    """磁铁：倒 U 形马蹄铁，两端白色磁极"""
    c = _icon_canvas()
    m = 22
    ring = subtract(circle(m, m - 2, 13), circle(m, m - 2, 6.5))
    top_half = (lambda x, y: y <= m - 2, (0, 0, 44, 44))
    c.fill((lambda x, y: ring[0](x, y) and top_half[0](x, y), ring[1]), WHITE, alpha=0.85)
    c.fill(polygon([(m - 13, m - 2), (m - 6.5, m - 2), (m - 6.5, m + 9), (m - 13, m + 9)]), WHITE, alpha=0.85)
    c.fill(polygon([(m + 6.5, m - 2), (m + 13, m - 2), (m + 13, m + 9), (m + 6.5, m + 9)]), WHITE, alpha=0.85)
    c.fill(polygon([(m - 13, m + 9), (m - 6.5, m + 9), (m - 6.5, m + 14), (m - 13, m + 14)]), WHITE)
    c.fill(polygon([(m + 6.5, m + 9), (m + 13, m + 9), (m + 13, m + 14), (m + 6.5, m + 14)]), WHITE)
    c.glow(2, 0.8)
    return c


def item_shield():
    """护盾：盾牌外形 + 内侧高光"""
    c = _icon_canvas()
    m = 22
    pts = [(m, 6), (m + 14, 11), (m + 13, 24), (m, 38), (m - 13, 24), (m - 14, 11)]
    c.fill(polygon(pts), WHITE, alpha=0.6)
    inner = [(m, 10), (m + 10, 13.5), (m + 9.3, 23.5), (m, 33.5), (m - 9.3, 23.5), (m - 10, 13.5)]
    c.fill(polygon(inner), WHITE, alpha=0.35, mode='erase')
    c.fill(polygon([(m - 10, 13.5), (m, 10), (m, 33.5), (m - 9.3, 23.5)]), WHITE, alpha=0.55)
    c.glow(2, 0.8)
    return c


def item_heal():
    """回复：圆角十字"""
    c = _icon_canvas()
    m = 22
    c.fill(capsule(m, 9, m, 35, 5.5), WHITE, alpha=0.9)
    c.fill(capsule(9, m, 35, m, 5.5), WHITE, alpha=0.9)
    c.glow(2, 0.8)
    return c


def item_bomb():
    """炸弹：八角爆炸星 + 白热中心"""
    c = _icon_canvas()
    m = 22
    pts = []
    for k in range(16):
        r = 17 if k % 2 == 0 else 8
        a = k * math.pi / 8 - math.pi / 2
        pts.append((m + math.cos(a) * r, m + math.sin(a) * r))
    c.fill(polygon(pts), WHITE, alpha=0.75)
    c.radial(m, m, 9, WHITE, 1.0, 1.4, mode='over')
    c.glow(2, 0.8)
    return c


def gem():
    """经验水晶：竖长六边形，左亮右暗的切面 + 洋红光晕"""
    w, h = 36, 44
    c = Canvas(w, h)
    cx, cy = w / 2, h / 2
    base, core = rgb('xp'), rgb('xpCore')
    top, bot = (cx, cy - 13), (cx, cy + 13)
    l_up, l_dn = (cx - 7, cy - 4), (cx - 7, cy + 4)
    r_up, r_dn = (cx + 7, cy - 4), (cx + 7, cy + 4)
    c.fill(polygon([top, r_up, r_dn, bot, l_dn, l_up]), base)
    c.fill(polygon([top, (cx, cy), l_dn, l_up]), core, alpha=0.9)          # 左上亮面
    c.fill(polygon([(cx, cy), r_up, r_dn, bot]), mix(base, BLACK, 0.35))    # 右下暗面
    c.glow(4, 1.3, base)
    return c
