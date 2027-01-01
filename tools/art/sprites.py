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

def ground_tile(size=512, seed=7, base='ground', light='groundLight', line='groundLine', cracks=7, crack_alpha=0.4, glow=0.0, crack_w=0.6):
    """可无缝平铺的暗色地面：低频明暗斑 + 稀疏细裂纹（符文图案太显眼会暴露平铺，已去掉）。
    关卡地面复用它：换配色；glow > 0 时裂纹单独画一层并发光（熔岩裂缝 / 冰裂 / 电纹）"""
    rnd = random.Random(seed)
    c = Canvas(size, size)
    base, light, line = rgb(base), rgb(light), rgb(line)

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
    target = Canvas(size, size) if glow > 0 else c

    def wrapped(shape_fn):
        for ox in (-size, 0, size):
            for oy in (-size, 0, size):
                target.fill(shape_fn(ox, oy), line, alpha=crack_alpha)

    for _ in range(cracks):
        x, y = rnd.uniform(0, size), rnd.uniform(0, size)
        ang = rnd.uniform(0, math.pi * 2)
        for _ in range(rnd.randint(3, 6)):
            nx = x + math.cos(ang) * rnd.uniform(10, 26)
            ny = y + math.sin(ang) * rnd.uniform(10, 26)
            wrapped(lambda ox, oy, x=x, y=y, nx=nx, ny=ny: capsule(x + ox, y + oy, nx + ox, ny + oy, crack_w))
            x, y = nx, ny
            ang += rnd.uniform(-0.9, 0.9)

    if glow > 0:
        target.glow(4, glow)
        c.draw(target, 0, 0, mode='add')
    return c


def ground_marsh():
    """潮渊沼泽：暗青绿地面，稀疏暗色水纹"""
    return ground_tile(seed=21, base='marshGround', light='marshLight', line='marshLine', cracks=9, crack_alpha=0.5, crack_w=0.9)


def ground_lava():
    """熔火裂谷：焦黑岩地 + 发光的熔岩裂缝"""
    return ground_tile(seed=33, base='lavaGround', light='lavaLight', line='lavaLine', cracks=6, crack_alpha=0.32, glow=0.9, crack_w=0.8)


def ground_ice():
    """霜寂冰原：深蓝冰面 + 浅色冰裂"""
    return ground_tile(seed=45, base='iceGround', light='iceLight', line='iceLine', cracks=8, crack_alpha=0.16, glow=0.4, crack_w=0.55)


def ground_storm():
    """雷鸣荒原：暗紫地面 + 淡淡发光的电纹"""
    return ground_tile(seed=57, base='stormGround', light='stormLight', line='stormLine', cracks=6, crack_alpha=0.22, glow=0.7, crack_w=0.5)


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


# ---------------- Logo / 图标 ----------------

def logo(size=512, square=False):
    """元素风暴徽标：暗色圆盘 + 金色外环 + 中心三臂元素漩涡（白热核心）+ 一圈九元素光球。
    square=True：整张填充暗底（安卓旧版图标），否则圆形透明底（菜单 / 自适应图标前景）。"""
    c = Canvas(size, size)
    k = size / 512
    cx = cy = size / 2
    bg = rgb('void')
    if square:
        c.fill(polygon([(0, 0), (size, 0), (size, size), (0, size)]), bg)
    c.fill(circle(cx, cy, 248 * k), mix(bg, rgb('uiPanel2'), 0.6))
    c.radial(cx, cy, 240 * k, rgb('voidEl'), strength=0.35, power=1.6)
    # 金色外环
    ring = Canvas(size, size)
    ring.fill(subtract(circle(cx, cy, 238 * k), circle(cx, cy, 226 * k)), rgb('uiAccent'))
    ring.glow(6 * k, 1.2)
    c.draw(ring, 0, 0)
    # 三臂漩涡（对数螺线上的一串胶囊，越往外越细越暗）
    sw = Canvas(size, size)
    cols = [rgb('thunder'), rgb('fire'), rgb('wind')]
    for arm in range(3):
        base = arm * 2 * math.pi / 3
        px, py = cx, cy
        for j in range(1, 71):
            t = j / 70
            r = (14 + 170 * t) * k
            a = base + t * 3.4
            nx, ny = cx + math.cos(a) * r, cy + math.sin(a) * r
            col = mix(WHITE, cols[arm], min(1, t * 1.6))
            sw.fill(capsule(px, py, nx, ny, (11 - 8 * t) * k), col, alpha=1 - 0.55 * t)
            px, py = nx, ny
    sw.glow(10 * k, 1.5)
    c.draw(sw, 0, 0, mode='add')
    c.radial(cx, cy, 70 * k, WHITE, strength=1.0, power=2.2)
    c.radial(cx, cy, 120 * k, rgb('lightCore'), strength=0.35, power=2)
    # 九元素光球
    orbs = Canvas(size, size)
    names = ['light', 'fire', 'earth', 'poison', 'wind', 'ice', 'water', 'thunder', 'voidEl']
    for i, nm in enumerate(names):
        a = -math.pi / 2 + i * 2 * math.pi / len(names)
        ox, oy = cx + math.cos(a) * 200 * k, cy + math.sin(a) * 200 * k
        orbs.fill(circle(ox, oy, 15 * k), rgb(nm))
        orbs.fill(circle(ox - 4 * k, oy - 4 * k, 5 * k), WHITE, alpha=0.8)
    orbs.glow(8 * k, 1.6)
    c.draw(orbs, 0, 0)
    return c


def logo_square():
    return logo(512, square=True)


# ---------------- P3 关卡新怪（同一风格：近黑剪影 + 冷色轮廓光 + 发光眼睛 / 部件） ----------------

def _eyes(c, w, h, pts, color, r=(3.0, 3.6), glow_r=3, strength=1.6, hi=True):
    eyes = _glowing(w, h, lambda g: [g.fill(ellipse(x, y, r[0], r[1], rot), color) for x, y, rot in pts], glow_r, strength)
    c.draw(eyes, 0, 0)
    if hi:
        for x, y, _ in pts:
            c.fill(circle(x - 0.9, y - 1.2, 0.9), WHITE, alpha=0.8)


def beetle():
    """甲壳虫（草原，皮糙肉厚、抗击退）：圆甲壳 + 中缝 + 两只前角 + 六条短腿；琥珀色眼"""
    w, h = 68, 60
    c = Canvas(w, h)
    cx = w / 2

    def body_at(dx, dy):
        shell = ellipse(cx + dx, 34 + dy, 24, 21)
        head = ellipse(cx + dx, 14 + dy, 12, 8)
        horns = union(polygon([(cx - 8 + dx, 10 + dy), (cx - 15 + dx, 0 + dy), (cx - 4 + dx, 8 + dy)]),
                      polygon([(cx + 8 + dx, 10 + dy), (cx + 15 + dx, 0 + dy), (cx + 4 + dx, 8 + dy)]))
        legs = []
        for k, yy in enumerate((24, 34, 44)):
            legs.append(capsule(cx - 20 + dx, yy + dy, cx - 31 + dx, yy + 5 + k * 2 + dy, 2.2))
            legs.append(capsule(cx + 20 + dx, yy + dy, cx + 31 + dx, yy + 5 + k * 2 + dy, 2.2))
        return union(shell, head, horns, *legs)

    _rim_silhouette(c, body_at, rgb('enemyBody'), rgb('enemyRim'), offset=1.8)
    c.fill(ellipse(cx + 4, 36, 17, 14), rgb('enemyMid'), alpha=0.9, mode='atop')
    c.fill(capsule(cx, 18, cx, 54, 0.8), rgb('enemyRim'), alpha=0.7, mode='atop')
    _eyes(c, w, h, [(cx - 6, 14, 0.2), (cx + 6, 14, -0.2)], rgb('eyeEmber'), r=(2.4, 2.0))
    return c


def leech():
    """水蛭（沼泽，成群、一直潮湿）：一节节变细的蠕虫身体；水蓝小眼 + 背上一排发光斑"""
    w, h = 60, 30
    c = Canvas(w, h)

    def body_at(dx, dy):
        parts = []
        px, py = 12, 15
        for j in range(6):
            nx = 12 + (j + 1) * 7.5
            ny = 15 + math.sin(j * 1.1) * 3
            parts.append(capsule(px + dx, py + dy, nx + dx, ny + dy, max(3.0, 8.5 - j * 1.0)))
            px, py = nx, ny
        return union(*parts)

    _rim_silhouette(c, body_at, rgb('enemyBody'), rgb('enemyRim'), offset=1.4)
    tide = rgb('eyeTide')
    spots = _glowing(w, h, lambda g: [g.fill(circle(18 + j * 7.5, 11 + math.sin(j * 1.1) * 3, 1.4), tide, alpha=0.8) for j in range(5)], 2, 1.2)
    c.draw(spots, 0, 0)
    _eyes(c, w, h, [(9, 12, 0), (9, 18, 0)], tide, r=(1.8, 1.8), hi=False)
    return c


def toad():
    """毒蟾（沼泽，远程吐毒）：矮胖圆身 + 大嘴 + 前腿；毒绿眼睛和背上发光毒斑"""
    w, h = 68, 56
    c = Canvas(w, h)
    cx = w / 2

    def body_at(dx, dy):
        bodyc = ellipse(cx + dx, 34 + dy, 26, 18)
        head = ellipse(cx + dx, 22 + dy, 20, 13)
        eyebumps = union(circle(cx - 11 + dx, 13 + dy, 6.5), circle(cx + 11 + dx, 13 + dy, 6.5))
        legs = union(capsule(cx - 16 + dx, 40 + dy, cx - 26 + dx, 52 + dy, 4), capsule(cx + 16 + dx, 40 + dy, cx + 26 + dx, 52 + dy, 4),
                     ellipse(cx - 27 + dx, 52 + dy, 6, 3), ellipse(cx + 27 + dx, 52 + dy, 6, 3))
        return union(bodyc, head, eyebumps, legs)

    _rim_silhouette(c, body_at, rgb('enemyBody'), rgb('enemyRim'), offset=1.8)
    c.fill(ellipse(cx + 3, 38, 18, 10), rgb('enemyMid'), alpha=0.9, mode='atop')
    c.fill(capsule(cx - 12, 28, cx + 12, 28, 1.0), rgb('enemyRim'), alpha=0.6, mode='atop')   # 大嘴
    tox = rgb('eyeToxic')
    spots = _glowing(w, h, lambda g: (g.fill(circle(cx - 10, 38, 2.2), tox, alpha=0.7), g.fill(circle(cx + 8, 42, 1.8), tox, alpha=0.7),
                                      g.fill(circle(cx + 14, 34, 1.5), tox, alpha=0.7)), 2, 1.2)
    c.draw(spots, 0, 0)
    _eyes(c, w, h, [(cx - 11, 13, 0), (cx + 11, 13, 0)], tox, r=(3.0, 3.4))
    return c


def imp():
    """火焰小鬼（裂谷，远程火球）：小个头、弯角、尖耳、蝠翼残翅和尖尾；熔岩色眼睛 + 头顶一簇火"""
    w, h = 60, 66
    c = Canvas(w, h)
    cx = w / 2

    def body_at(dx, dy):
        head = ellipse(cx + dx, 24 + dy, 11, 10)
        bodyc = polygon([(cx - 10 + dx, 30 + dy), (cx + 10 + dx, 30 + dy), (cx + 8 + dx, 50 + dy), (cx - 8 + dx, 50 + dy)])
        horns = union(polygon([(cx - 7 + dx, 17 + dy), (cx - 14 + dx, 6 + dy), (cx - 3 + dx, 15 + dy)]),
                      polygon([(cx + 7 + dx, 17 + dy), (cx + 14 + dx, 6 + dy), (cx + 3 + dx, 15 + dy)]))
        wings = union(polygon([(cx - 9 + dx, 32 + dy), (cx - 27 + dx, 22 + dy), (cx - 24 + dx, 36 + dy), (cx - 18 + dx, 34 + dy), (cx - 15 + dx, 42 + dy)]),
                      polygon([(cx + 9 + dx, 32 + dy), (cx + 27 + dx, 22 + dy), (cx + 24 + dx, 36 + dy), (cx + 18 + dx, 34 + dy), (cx + 15 + dx, 42 + dy)]))
        legs = union(capsule(cx - 5 + dx, 48 + dy, cx - 7 + dx, 60 + dy, 2.6), capsule(cx + 5 + dx, 48 + dy, cx + 7 + dx, 60 + dy, 2.6))
        tail = union(capsule(cx + 6 + dx, 48 + dy, cx + 18 + dx, 56 + dy, 1.6),
                     polygon([(cx + 16 + dx, 52 + dy), (cx + 24 + dx, 55 + dy), (cx + 17 + dx, 60 + dy)]))
        return union(head, bodyc, horns, wings, legs, tail)

    _rim_silhouette(c, body_at, rgb('enemyBody'), rgb('enemyRim'), offset=1.6)
    magma = rgb('eyeMagma')
    flame = _glowing(w, h, lambda g: (g.fill(polygon([(cx - 5, 14), (cx, 2), (cx + 5, 14)]), magma, alpha=0.8),
                                      g.fill(circle(cx, 40, 3.2), magma, alpha=0.7)), 3, 1.4)
    c.draw(flame, 0, 0)
    _eyes(c, w, h, [(cx - 4.5, 24, 0.3), (cx + 4.5, 24, -0.3)], mix(magma, rgb('fireCore'), 0.4), r=(2.4, 1.7))
    return c


def exploder():
    """爆裂虫（裂谷，冲过来自爆）：鼓胀的圆肚子 + 小短腿，肚子上发光的橙色裂纹（快炸了的感觉）"""
    w, h = 60, 54
    c = Canvas(w, h)
    cx = w / 2

    def body_at(dx, dy):
        belly = circle(cx + dx, 30 + dy, 19)
        head = ellipse(cx + dx, 12 + dy, 9, 7)
        legs = []
        for k, xx in enumerate((-14, -6, 6, 14)):
            legs.append(capsule(cx + xx + dx, 44 + dy, cx + xx * 1.3 + dx, 52 + dy, 2.0))
        return union(belly, head, *legs)

    _rim_silhouette(c, body_at, rgb('enemyBody'), rgb('enemyRim'), offset=1.6)
    ember = rgb('eyeMagma')
    cracks = _glowing(w, h, lambda g: (g.fill(circle(cx, 31, 9), ember, alpha=0.45),
                                       g.fill(capsule(cx - 10, 24, cx + 2, 30, 1.4), ember),
                                       g.fill(capsule(cx + 2, 30, cx - 4, 40, 1.3), ember),
                                       g.fill(capsule(cx + 2, 30, cx + 12, 34, 1.2), ember),
                                       g.fill(circle(cx, 31, 3.5), mix(ember, WHITE, 0.6))), 4, 1.7)
    c.draw(cracks, 0, 0)
    _eyes(c, w, h, [(cx - 4, 11, 0), (cx + 4, 11, 0)], rgb('eyeEmber'), r=(1.8, 1.8), hi=False)
    return c


def wolf():
    """冰狼（冰原，蓄力冲刺）：侧面狼形剪影（尖耳、长吻、蓬松尾巴、四条腿）；冰蓝眼睛，背上几道冰棱"""
    w, h = 92, 60
    c = Canvas(w, h)

    def body_at(dx, dy):
        torso = ellipse(46 + dx, 30 + dy, 24, 11)
        neck = polygon([(62 + dx, 24 + dy), (72 + dx, 16 + dy), (78 + dx, 26 + dy), (66 + dx, 34 + dy)])
        head = polygon([(68 + dx, 14 + dy), (80 + dx, 12 + dy), (90 + dx, 22 + dy), (84 + dx, 26 + dy), (72 + dx, 26 + dy)])
        ears = union(polygon([(70 + dx, 15 + dy), (72 + dx, 4 + dy), (76 + dx, 13 + dy)]), polygon([(75 + dx, 13 + dy), (78 + dx, 3 + dy), (80 + dx, 13 + dy)]))
        tail = polygon(path(quad_bezier((24 + dx, 26 + dy), (8 + dx, 18 + dy), (4 + dx, 30 + dy), 8),
                            quad_bezier((4 + dx, 30 + dy), (14 + dx, 32 + dy), (26 + dx, 34 + dy), 8)))
        legs = union(capsule(32 + dx, 36 + dy, 28 + dx, 55 + dy, 3), capsule(40 + dx, 36 + dy, 42 + dx, 55 + dy, 3),
                     capsule(56 + dx, 36 + dy, 54 + dx, 55 + dy, 3), capsule(64 + dx, 34 + dy, 68 + dx, 55 + dy, 3))
        return union(torso, neck, head, ears, tail, legs)

    _rim_silhouette(c, body_at, rgb('enemyBody'), rgb('enemyRim'), offset=1.8)
    c.fill(ellipse(48, 33, 16, 6), rgb('enemyMid'), alpha=0.9, mode='atop')
    frost = rgb('eyeFrost')
    spikes = _glowing(w, h, lambda g: [g.fill(polygon([(x - 3, 21), (x + 1, 11 - (k % 2) * 3), (x + 3, 21)]), frost, alpha=0.75) for k, x in enumerate((36, 44, 52, 60))], 3, 1.3)
    c.draw(spikes, 0, 0)
    _eyes(c, w, h, [(81, 18, -0.3)], frost, r=(2.2, 1.5))
    return c


def crystal():
    """冰晶怪（冰原，远程冰锥）：一簇悬浮的冰晶碎片，中间一颗发光的冰核"""
    w, h = 60, 76
    c = Canvas(w, h)
    cx = w / 2

    def body_at(dx, dy):
        shards = [
            polygon([(cx - 6 + dx, 64 + dy), (cx - 12 + dx, 30 + dy), (cx + dx, 6 + dy), (cx + 10 + dx, 30 + dy), (cx + 6 + dx, 64 + dy)]),
            polygon([(cx - 10 + dx, 56 + dy), (cx - 26 + dx, 32 + dy), (cx - 18 + dx, 18 + dy), (cx - 8 + dx, 40 + dy)]),
            polygon([(cx + 10 + dx, 56 + dy), (cx + 26 + dx, 30 + dy), (cx + 20 + dx, 16 + dy), (cx + 8 + dx, 40 + dy)]),
            polygon([(cx - 4 + dx, 70 + dy), (cx - 14 + dx, 60 + dy), (cx + dx, 56 + dy), (cx + 14 + dx, 60 + dy), (cx + 4 + dx, 70 + dy)]),
        ]
        return union(*shards)

    _rim_silhouette(c, body_at, rgb('enemyBody'), rgb('enemyRim'), offset=1.6)
    frost = rgb('eyeFrost')
    c.fill(capsule(cx, 10, cx, 60, 0.9), frost, alpha=0.35, mode='atop')
    core = _glowing(w, h, lambda g: (g.fill(circle(cx, 38, 8), frost, alpha=0.7), g.fill(circle(cx, 38, 3.6), WHITE)), 5, 1.8)
    c.draw(core, 0, 0)
    return c


def wisp():
    """雷灵（荒原，会瞬移）：火苗状的幽灵身体 + 飘动的尾巴，体内一团电光，双眼发亮"""
    w, h = 56, 68
    c = Canvas(w, h)
    cx = w / 2

    def body_at(dx, dy):
        top = quad_bezier((cx - 18 + dx, 36 + dy), (cx - 16 + dx, 6 + dy), (cx + dx, 4 + dy), 14)
        top2 = quad_bezier((cx + dx, 4 + dy), (cx + 16 + dx, 6 + dy), (cx + 18 + dx, 36 + dy), 14)
        tail = quad_bezier((cx + 18 + dx, 36 + dy), (cx + 10 + dx, 56 + dy), (cx - 4 + dx, 64 + dy), 12)
        tail2 = quad_bezier((cx - 4 + dx, 64 + dy), (cx + 0 + dx, 52 + dy), (cx - 18 + dx, 36 + dy), 12)
        return polygon(path(top, top2, tail, tail2))

    _rim_silhouette(c, body_at, rgb('enemyBody'), rgb('enemyRim'), offset=1.6)
    st = rgb('eyeStorm')
    core = _glowing(w, h, lambda g: (g.fill(circle(cx, 30, 9), rgb('thunder'), alpha=0.55),
                                     g.fill(capsule(cx - 5, 26, cx + 2, 32, 1.2), WHITE),
                                     g.fill(capsule(cx + 2, 32, cx - 3, 38, 1.1), WHITE)), 5, 1.6)
    c.draw(core, 0, 0)
    _eyes(c, w, h, [(cx - 6, 20, 0.2), (cx + 6, 20, -0.2)], st, r=(2.4, 3.0))
    return c


def gargoyle():
    """石像鬼（荒原，又厚又硬、抗击退）：蹲伏的石雕剪影，大蝠翼、弯角、利爪；紫色眼睛"""
    w, h = 96, 80
    c = Canvas(w, h)
    cx = w / 2

    def body_at(dx, dy):
        bodyc = ellipse(cx + dx, 46 + dy, 18, 20)
        head = ellipse(cx + dx, 22 + dy, 11, 10)
        horns = union(polygon([(cx - 8 + dx, 16 + dy), (cx - 16 + dx, 4 + dy), (cx - 4 + dx, 13 + dy)]),
                      polygon([(cx + 8 + dx, 16 + dy), (cx + 16 + dx, 4 + dy), (cx + 4 + dx, 13 + dy)]))

        def wing(sgn):
            return polygon([(cx + sgn * 14 + dx, 34 + dy), (cx + sgn * 34 + dx, 12 + dy), (cx + sgn * 46 + dx, 20 + dy),
                            (cx + sgn * 44 + dx, 44 + dy), (cx + sgn * 36 + dx, 38 + dy), (cx + sgn * 30 + dx, 50 + dy),
                            (cx + sgn * 22 + dx, 42 + dy), (cx + sgn * 16 + dx, 52 + dy)])
        legs = union(capsule(cx - 10 + dx, 60 + dy, cx - 14 + dx, 74 + dy, 4.5), capsule(cx + 10 + dx, 60 + dy, cx + 14 + dx, 74 + dy, 4.5))
        return union(bodyc, head, horns, wing(-1), wing(1), legs)

    _rim_silhouette(c, body_at, rgb('enemyBody'), rgb('enemyRim'), offset=2.0)
    c.fill(ellipse(cx + 3, 48, 12, 14), rgb('enemyMid'), alpha=0.9, mode='atop')
    _eyes(c, w, h, [(cx - 4.5, 22, 0.25), (cx + 4.5, 22, -0.25)], rgb('eyeVoid'), r=(2.4, 1.8))
    return c


# ---------------- 特效（白色，运行时着色） ----------------

def flea():
    """跳露虫（九系猎场 · 电，占位图，正式原画等 Codex）：一滴露水样的圆身子，两条折起来的大后腿，两根触须；水蓝眼"""
    w, h = 56, 50
    c = Canvas(w, h)

    def body_at(dx, dy):
        drop = union(ellipse(26 + dx, 28 + dy, 13, 11), polygon([(30 + dx, 18 + dy), (41 + dx, 21 + dy), (38 + dx, 34 + dy), (28 + dx, 36 + dy)]))
        hind = union(capsule(18 + dx, 30 + dy, 8 + dx, 15 + dy, 2.8), capsule(8 + dx, 15 + dy, 5 + dx, 42 + dy, 2.0), capsule(5 + dx, 42 + dy, 12 + dx, 44 + dy, 1.7))
        fore = union(capsule(30 + dx, 36 + dy, 33 + dx, 44 + dy, 1.7), capsule(22 + dx, 37 + dy, 20 + dx, 44 + dy, 1.7))
        feel = union(capsule(37 + dx, 20 + dy, 44 + dx, 8 + dy, 1.2), capsule(40 + dx, 22 + dy, 52 + dx, 13 + dy, 1.2))
        return union(drop, hind, fore, feel)

    tide = rgb('eyeTide')
    # 轮廓和肚子比别的怪亮：原来在第 1 关的草地上几乎和地面一个颜色（T-163）
    _rim_silhouette(c, body_at, mix(rgb('enemyBody'), tide, 0.14), mix(rgb('enemyRim'), tide, 0.6), offset=1.9)
    c.fill(ellipse(25, 30, 9, 7), mix(rgb('enemyMid'), tide, 0.38), alpha=0.95, mode='atop')
    dots = _glowing(w, h, lambda g: [g.fill(circle(x, y, 1.9), tide, alpha=0.9) for x, y in ((44, 8), (52, 13))] + [g.fill(ellipse(23, 23, 5, 2, -0.3), tide, alpha=0.45)], 2.5, 1.3)
    c.draw(dots, 0, 0)
    _eyes(c, w, h, [(36, 26, 0)], tide, r=(2.3, 2.6))
    return c


def rhino():
    """角锤犀（九系猎场 · 土，占位图）：侧面厚重身子，前低后高的肩甲，锤头一样的大角；琥珀色眼"""
    w, h = 104, 68
    c = Canvas(w, h)

    def body_at(dx, dy):
        torso = union(ellipse(38 + dx, 34 + dy, 30, 19), ellipse(60 + dx, 30 + dy, 20, 20))
        head = polygon([(68 + dx, 24 + dy), (84 + dx, 30 + dy), (88 + dx, 44 + dy), (76 + dx, 49 + dy), (62 + dx, 44 + dy)])
        horn = union(polygon([(80 + dx, 33 + dy), (91 + dx, 12 + dy), (97 + dx, 16 + dy), (89 + dx, 42 + dy)]), capsule(88 + dx, 12 + dy, 99 + dx, 17 + dy, 4.2))
        ear = polygon([(68 + dx, 26 + dy), (66 + dx, 12 + dy), (76 + dx, 24 + dy)])
        tail = capsule(10 + dx, 30 + dy, 3 + dx, 42 + dy, 1.8)
        legs = union(*[capsule(x + dx, 46 + dy, x + k + dx, 62 + dy, 5) for x, k in ((20, -1), (34, 1), (56, 1), (70, 2))])
        return union(torso, head, horn, ear, tail, legs)

    ember = rgb('eyeEmber')
    # 轮廓和背甲带土黄：原来在第 1 关的草地上几乎和地面一个颜色（T-163）
    _rim_silhouette(c, body_at, mix(rgb('enemyBody'), ember, 0.1), mix(rgb('enemyRim'), ember, 0.5), offset=2.4)
    rim = mix(rgb('enemyRim'), ember, 0.42)
    for x0, r in ((60, 17), (44, 16), (28, 14)):  # 三片肩背甲
        c.fill(subtract(ellipse(x0, 30, r, r + 1), ellipse(x0 - 3, 32, r, r + 1)), rim, alpha=0.85, mode='atop')
    edge = _glowing(w, h, lambda g: [g.fill(capsule(92, 15, 86, 36, 1.0), ember, alpha=0.6)], 2.5, 1.2)
    c.draw(edge, 0, 0)
    _eyes(c, w, h, [(75, 33, 0.3)], ember, r=(2.6, 1.9))
    return c


def skate():
    """剪翼鳐（九系猎场 · 风，占位图）：从上往下看，两片后掠的长翼像张开的剪刀，细长尾巴；淡青眼和翼尖"""
    w, h = 108, 66
    c = Canvas(w, h)
    cx = w / 2

    def body_at(dx, dy):
        body = ellipse(cx + dx, 27 + dy, 11, 15)
        wings = []
        for s in (-1, 1):
            wings.append(polygon(path(quad_bezier((cx + s * 5 + dx, 14 + dy), (cx + s * 30 + dx, 6 + dy), (cx + s * 51 + dx, 34 + dy), 10),
                                      quad_bezier((cx + s * 51 + dx, 34 + dy), (cx + s * 30 + dx, 26 + dy), (cx + s * 7 + dx, 40 + dy), 10))))
        fins = union(polygon([(cx - 3 + dx, 12 + dy), (cx - 9 + dx, 3 + dy), (cx - 8 + dx, 16 + dy)]), polygon([(cx + 3 + dx, 12 + dy), (cx + 9 + dx, 3 + dy), (cx + 8 + dx, 16 + dy)]))
        tail = capsule(cx + dx, 38 + dy, cx + dx, 63 + dy, 1.5)
        return union(body, fins, tail, *wings)

    sky = rgb('eyeFrost')
    # 轮廓带一点青、翼尖加一道白光：原来在暗地面上几乎看不见（T-172）
    _rim_silhouette(c, body_at, rgb('enemyBody'), mix(rgb('enemyRim'), sky, 0.38), offset=1.9)
    c.fill(ellipse(cx, 28, 6, 10), rgb('enemyMid'), alpha=0.9, mode='atop')
    tips = _glowing(w, h, lambda g: [g.fill(capsule(cx + s * 31, 16.5, cx + s * 47, 30, 1.5), sky, alpha=0.95) for s in (-1, 1)]
                    + [g.fill(capsule(cx + s * 38, 20.5, cx + s * 47, 29.5, 0.9), WHITE) for s in (-1, 1)], 3.2, 1.5)
    c.draw(tips, 0, 0)
    _eyes(c, w, h, [(cx - 4, 17, 0), (cx + 4, 17, 0)], sky, r=(1.9, 2.2), hi=False)
    return c


def fluff():
    """霜绒（九系猎场 · 火，占位图）：矮胖的绒球，顶上一撮冰棱，短腿；淡蓝轮廓、霜白脸"""
    w, h = 48, 46
    c = Canvas(w, h)
    frost = rgb('eyeFrost')

    def body_at(dx, dy):
        ball = ellipse(24 + dx, 27 + dy, 16, 14)
        tufts = [polygon([(24 + math.cos(a) * 12 + math.cos(a + 1.57) * 5 + dx, 27 + math.sin(a) * 11 + math.sin(a + 1.57) * 5 + dy),
                          (24 + math.cos(a) * 21 + dx, 27 + math.sin(a) * 18 + dy),
                          (24 + math.cos(a) * 12 - math.cos(a + 1.57) * 5 + dx, 27 + math.sin(a) * 11 - math.sin(a + 1.57) * 5 + dy)])
                 for a in [i * 2 * math.pi / 11 + 0.2 for i in range(11)]]
        ice = union(polygon([(18 + dx, 16 + dy), (16 + dx, 4 + dy), (23 + dx, 14 + dy)]), polygon([(22 + dx, 15 + dy), (25 + dx, 1 + dy), (29 + dx, 15 + dy)]))
        legs = union(capsule(17 + dx, 39 + dy, 16 + dx, 43 + dy, 2.4), capsule(31 + dx, 39 + dy, 32 + dx, 43 + dy, 2.4))
        return union(ball, ice, legs, *tufts)

    _rim_silhouette(c, body_at, mix(rgb('enemyBody'), frost, 0.18), mix(rgb('enemyRim'), frost, 0.62), offset=1.9)
    c.fill(ellipse(27, 29, 9, 7), mix(rgb('enemyMid'), frost, 0.34), alpha=0.95, mode='atop')
    _eyes(c, w, h, [(25, 27, 0), (33, 27, 0)], frost, r=(2.0, 2.4))
    return c


def stove():
    """炭炉兽（九系猎场 · 水，占位图）：圆鼓鼓的炉子身子，背上一截烟囱，肚子上三道炉口；橙红火光"""
    w, h = 92, 74
    c = Canvas(w, h)
    lava, fire = rgb('eyeMagma'), rgb('fireCore')

    def body_at(dx, dy):
        belly = union(ellipse(42 + dx, 41 + dy, 31, 23), ellipse(46 + dx, 34 + dy, 24, 20))
        pipe = union(capsule(28 + dx, 24 + dy, 24 + dx, 8 + dy, 5), capsule(18 + dx, 7 + dy, 30 + dx, 5 + dy, 3.4))
        head = union(ellipse(74 + dx, 36 + dy, 13, 11), polygon([(78 + dx, 28 + dy), (90 + dx, 36 + dy), (80 + dx, 46 + dy)]))
        legs = union(*[capsule(x + dx, 56 + dy, x + k + dx, 68 + dy, 5.5) for x, k in ((22, -2), (38, 0), (52, 0), (64, 2))])
        return union(belly, pipe, head, legs)

    _rim_silhouette(c, body_at, mix(rgb('enemyBody'), lava, 0.1), mix(rgb('enemyRim'), lava, 0.5), offset=2.4)
    grate = _glowing(w, h, lambda g: [g.fill(capsule(x, 34 + abs(x - 40) * 0.12, x - 1, 52 - abs(x - 40) * 0.12, 2.3), lava, alpha=0.95) for x in (30, 40, 50)]
                     + [g.fill(capsule(x, 38, x - 0.5, 48, 1.0), fire, alpha=0.9) for x in (30, 40, 50)], 4, 1.4)
    c.draw(grate, 0, 0)
    _eyes(c, w, h, [(77, 34, 0.2)], lava, r=(2.6, 2.2))
    return c


def needler():
    """棘针射手（九系猎场 · 冰，占位图）：弓着背站着，背上一排向后张的长刺，尖嘴朝前；暗红眼、刺尖发亮"""
    w, h = 70, 66
    c = Canvas(w, h)
    blood = rgb('eyeBlood')
    quills = [(30 + i * 1.5, 26 + i * 3.4, 24 - i * 7.0 + 6 - 2 * i, 2 + i * 8.5) for i in range(5)]

    def body_at(dx, dy):
        back = union(ellipse(36 + dx, 36 + dy, 15, 17), ellipse(46 + dx, 28 + dy, 11, 10))
        snout = polygon([(52 + dx, 21 + dy), (68 + dx, 30 + dy), (52 + dx, 35 + dy)])
        spikes = [polygon([(x0 + 4 + dx, y0 - 3 + dy), (x1 + dx, y1 + dy), (x0 - 1 + dx, y0 + 4 + dy)]) for x0, y0, x1, y1 in quills]
        legs = union(capsule(31 + dx, 50 + dy, 28 + dx, 62 + dy, 3.4), capsule(42 + dx, 50 + dy, 45 + dx, 62 + dy, 3.4))
        return union(back, snout, legs, *spikes)

    _rim_silhouette(c, body_at, mix(rgb('enemyBody'), blood, 0.12), mix(rgb('enemyRim'), blood, 0.5), offset=2.0)
    c.fill(ellipse(40, 38, 8, 10), mix(rgb('enemyMid'), blood, 0.25), alpha=0.9, mode='atop')
    tips = _glowing(w, h, lambda g: [g.fill(capsule(x1 + (x0 - x1) * 0.08, y1 + (y0 - y1) * 0.08, x1 + (x0 - x1) * 0.4, y1 + (y0 - y1) * 0.4, 0.9), blood, alpha=0.8) for x0, y0, x1, y1 in quills], 2.5, 1.2)
    c.draw(tips, 0, 0)
    _eyes(c, w, h, [(51, 27, 0.2)], blood, r=(2.4, 2.0))
    return c


def carrier():
    """铆壳运兵虫（九系猎场 · 毒，占位图）：长圆的铁壳，一排铆钉，肚子上一道发绿光的舱门，六条短腿"""
    w, h = 100, 64
    c = Canvas(w, h)
    tox, steel = rgb('eyeToxic'), (0.56, 0.62, 0.72)

    def body_at(dx, dy):
        shell = union(ellipse(44 + dx, 30 + dy, 38, 21), ellipse(36 + dx, 26 + dy, 26, 19))
        head = union(ellipse(82 + dx, 36 + dy, 11, 10), capsule(88 + dx, 29 + dy, 97 + dx, 20 + dy, 1.8))
        legs = union(*[capsule(x + dx, 46 + dy, x + k + dx, 58 + dy, 3.4) for x, k in ((18, -4), (32, -2), (46, 0), (60, 2), (72, 4))])
        return union(shell, head, legs)

    _rim_silhouette(c, body_at, mix(rgb('enemyBody'), steel, 0.14), mix(rgb('enemyRim'), steel, 0.7), offset=2.3)
    c.fill(subtract(ellipse(44, 30, 31, 16), ellipse(44, 33, 31, 16)), steel, alpha=0.55, mode='atop')
    for x, y in ((18, 23), (30, 16), (44, 14), (58, 17), (70, 24)):
        c.fill(circle(x, y, 2.0), steel, alpha=0.95, mode='atop')
    hatch = _glowing(w, h, lambda g: (g.fill(ellipse(42, 38, 15, 5), tox, alpha=0.75), g.fill(capsule(30, 38, 54, 38, 0.9), WHITE, alpha=0.7)), 4, 1.3)
    c.draw(hatch, 0, 0)
    _eyes(c, w, h, [(85, 34, 0.1)], tox, r=(2.4, 2.2))
    return c


def larva():
    """铆壳幼虫（占位图）：三节小虫，头上一点绿光"""
    w, h = 34, 24
    c = Canvas(w, h)
    tox = rgb('eyeToxic')

    def body_at(dx, dy):
        return union(ellipse(8 + dx, 14 + dy, 6, 5), ellipse(16 + dx, 12 + dy, 7, 6.5), ellipse(25 + dx, 12 + dy, 7, 6.5),
                     *[capsule(x + dx, 17 + dy, x + dx, 21 + dy, 1.2) for x in (9, 16, 24)])

    _rim_silhouette(c, body_at, mix(rgb('enemyBody'), tox, 0.16), mix(rgb('enemyRim'), tox, 0.55), offset=1.5)
    _eyes(c, w, h, [(27, 11, 0)], tox, r=(2.0, 2.0))
    return c


def priest():
    """缝魂祭司（九系猎场 · 光，占位图）：拖地长袍、尖兜帽，身前一根带灯的长杖；紫眼、品红灯火"""
    w, h = 66, 84
    c = Canvas(w, h)
    soul, rim2 = rgb('eyeVoid'), rgb('voidRim')

    def body_at(dx, dy):
        robe = polygon([(30 + dx, 22 + dy), (44 + dx, 44 + dy), (50 + dx, 79 + dy), (40 + dx, 75 + dy), (30 + dx, 81 + dy), (20 + dx, 75 + dy), (9 + dx, 79 + dy), (16 + dx, 44 + dy)])
        hood = union(ellipse(30 + dx, 22 + dy, 12, 13), polygon([(20 + dx, 17 + dy), (25 + dx, 2 + dy), (38 + dx, 13 + dy)]))
        arm = capsule(36 + dx, 40 + dy, 53 + dx, 36 + dy, 3.4)
        staff = union(capsule(54 + dx, 14 + dy, 54 + dx, 80 + dy, 1.8), capsule(54 + dx, 14 + dy, 46 + dx, 8 + dy, 1.6), capsule(54 + dx, 14 + dy, 62 + dx, 8 + dy, 1.6))
        return union(robe, hood, arm, staff)

    _rim_silhouette(c, body_at, mix(rgb('enemyBody'), soul, 0.16), mix(rgb('enemyRim'), soul, 0.75), offset=2.2)  # 轮廓提亮（T-172）
    lamp = _glowing(w, h, lambda g: (g.fill(circle(54, 8, 4.4), rim2, alpha=0.9), g.fill(circle(54, 8, 1.8), WHITE),
                                     g.fill(capsule(30, 46, 30, 70, 0.9), soul, alpha=0.6)), 4.5, 1.5)
    c.draw(lamp, 0, 0)
    _eyes(c, w, h, [(29, 23, 0.1), (37, 23, -0.1)], soul, r=(2.0, 2.4))
    return c


def stalker():
    """围猎石傀（九系猎场 · 暗，占位图）：几块大石头拼成的宽肩傀儡，两只拳头垂到地上，石缝里透品红光"""
    w, h = 84, 76
    c = Canvas(w, h)
    rim2, stone = rgb('voidRim'), (0.50, 0.47, 0.62)

    def body_at(dx, dy):
        torso = polygon([(22 + dx, 24 + dy), (38 + dx, 14 + dy), (58 + dx, 20 + dy), (64 + dx, 38 + dy), (54 + dx, 56 + dy), (30 + dx, 56 + dy), (20 + dx, 40 + dy)])
        head = polygon([(44 + dx, 8 + dy), (58 + dx, 6 + dy), (64 + dx, 16 + dy), (56 + dx, 24 + dy), (43 + dx, 20 + dy)])
        fists = union(polygon([(4 + dx, 42 + dy), (16 + dx, 38 + dy), (22 + dx, 50 + dy), (16 + dx, 64 + dy), (4 + dx, 60 + dy)]),
                      polygon([(64 + dx, 44 + dy), (77 + dx, 42 + dy), (81 + dx, 56 + dy), (74 + dx, 66 + dy), (62 + dx, 60 + dy)]))
        arms = union(capsule(24 + dx, 28 + dy, 13 + dx, 46 + dy, 5), capsule(60 + dx, 28 + dy, 71 + dx, 48 + dy, 5))
        legs = union(capsule(34 + dx, 54 + dy, 32 + dx, 69 + dy, 5.5), capsule(50 + dx, 54 + dy, 53 + dx, 69 + dy, 5.5))
        return union(torso, head, fists, arms, legs)

    _rim_silhouette(c, body_at, mix(rgb('enemyBody'), stone, 0.2), mix(rgb('enemyRim'), stone, 0.72), offset=2.4)
    cracks = _glowing(w, h, lambda g: [g.fill(capsule(*p, 1.0), rim2, alpha=0.85) for p in ((34, 24, 42, 36), (42, 36, 36, 48), (42, 36, 54, 42), (10, 48, 15, 55), (70, 50, 74, 57))], 3, 1.3)
    c.draw(cracks, 0, 0)
    _eyes(c, w, h, [(56, 14, 0.15)], rim2, r=(2.8, 1.9))
    return c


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


# ---------------- 12-13 新关卡：地面、小怪、Boss ----------------

def ground_blight():
    """腐毒林地：黑绿腐土 + 发光的毒绿裂纹"""
    return ground_tile(seed=69, base='blightGround', light='blightLight', line='blightLine', cracks=7, crack_alpha=0.22, glow=0.7, crack_w=0.6)


def ground_abyss():
    """虚空深渊：近黑的紫色地面 + 淡淡发光的紫色裂隙"""
    return ground_tile(seed=81, base='abyssGround', light='abyssLight', line='abyssLine', cracks=6, crack_alpha=0.26, glow=0.9, crack_w=0.55)


def spider():
    """毒蛛（林地，成群、快）：圆鼓的腹部 + 小头 + 八条弯折的腿；四只毒绿小眼，腹部发光毒纹"""
    w, h = 84, 56
    c = Canvas(w, h)
    cx = w / 2

    def body_at(dx, dy):
        abdomen = ellipse(cx + dx, 34 + dy, 15, 13)
        head = ellipse(cx + dx, 18 + dy, 8, 7)
        legs = []
        for k, (yy, kx, ky) in enumerate(((20, 22, 6), (25, 28, 14), (31, 28, 26), (36, 22, 36))):
            for sgn in (-1, 1):
                kneeX, kneeY = cx + sgn * kx + dx, yy - 10 + k * 2 + dy
                footX, footY = cx + sgn * (kx + 8) + dx, yy + ky * 0.5 + 6 + dy
                legs.append(capsule(cx + sgn * 6 + dx, yy + dy, kneeX, kneeY, 1.8))
                legs.append(capsule(kneeX, kneeY, footX, footY, 1.5))
        return union(abdomen, head, *legs)

    _rim_silhouette(c, body_at, rgb('enemyBody'), rgb('enemyRim'), offset=1.6)
    c.fill(ellipse(cx + 3, 36, 10, 9), rgb('enemyMid'), alpha=0.9, mode='atop')
    tox = rgb('eyeToxic')
    marks = _glowing(w, h, lambda g: (
        g.fill(polygon([(cx, 26), (cx + 5, 34), (cx, 44), (cx - 5, 34)]), tox, alpha=0.55),
        g.fill(circle(cx, 34, 2.2), mix(tox, WHITE, 0.5)),
    ), 3, 1.3)
    c.draw(marks, 0, 0)
    _eyes(c, w, h, [(cx - 4, 16, 0), (cx + 4, 16, 0), (cx - 2, 20, 0), (cx + 2, 20, 0)], tox, r=(1.5, 1.5), hi=False)
    return c


def shroom():
    """孢子菇（林地，远程孢子）：宽伞盖 + 粗菌柄，伞盖上一圈发光毒斑，菌柄上一双小眼"""
    w, h = 64, 72
    c = Canvas(w, h)
    cx = w / 2

    def body_at(dx, dy):
        top = quad_bezier((cx - 28 + dx, 34 + dy), (cx - 26 + dx, 4 + dy), (cx + dx, 4 + dy), 14)
        top2 = quad_bezier((cx + dx, 4 + dy), (cx + 26 + dx, 4 + dy), (cx + 28 + dx, 34 + dy), 14)
        under = quad_bezier((cx + 28 + dx, 34 + dy), (cx + dx, 40 + dy), (cx - 28 + dx, 34 + dy), 10)
        cap = polygon(path(top, top2, under))
        stem = polygon([(cx - 9 + dx, 34 + dy), (cx + 9 + dx, 34 + dy), (cx + 12 + dx, 66 + dy), (cx - 12 + dx, 66 + dy)])
        foot = ellipse(cx + dx, 66 + dy, 15, 4)
        return union(cap, stem, foot)

    _rim_silhouette(c, body_at, rgb('enemyBody'), rgb('enemyRim'), offset=1.8)
    c.fill(polygon([(cx - 6, 38), (cx + 8, 38), (cx + 10, 62), (cx - 8, 62)]), rgb('enemyMid'), alpha=0.9, mode='atop')
    tox = rgb('poisonCore')
    spots = _glowing(w, h, lambda g: [g.fill(circle(x, y, r), tox, alpha=0.85) for x, y, r in
                                      ((cx - 14, 20, 3.4), (cx + 2, 12, 4.0), (cx + 15, 22, 3.0), (cx - 4, 26, 2.4), (cx + 20, 30, 2.0), (cx - 21, 29, 2.0))], 4, 1.5)
    c.draw(spots, 0, 0)
    _eyes(c, w, h, [(cx - 4, 46, 0.2), (cx + 4, 46, -0.2)], rgb('eyeToxic'), r=(1.8, 2.4))
    return c


def shade():
    """暗影（深渊，会瞬移）：兜帽幽魂，下摆破碎飘散；品红发光的眼睛"""
    w, h = 60, 76
    c = Canvas(w, h)
    cx = w / 2

    def body_at(dx, dy):
        hood = quad_bezier((cx - 18 + dx, 40 + dy), (cx - 18 + dx, 2 + dy), (cx + 4 + dx, 4 + dy), 14)
        hood2 = quad_bezier((cx + 4 + dx, 4 + dy), (cx + 22 + dx, 10 + dy), (cx + 20 + dx, 40 + dy), 14)
        hem = [(cx + 22 + dx, 58 + dy), (cx + 14 + dx, 52 + dy), (cx + 10 + dx, 72 + dy), (cx + 3 + dx, 56 + dy),
               (cx - 4 + dx, 70 + dy), (cx - 9 + dx, 54 + dy), (cx - 16 + dx, 66 + dy), (cx - 22 + dx, 56 + dy)]
        robe = polygon(path(hood, hood2, hem))
        armL = capsule(cx - 16 + dx, 30 + dy, cx - 26 + dx, 46 + dy, 3.2)
        armR = capsule(cx + 18 + dx, 30 + dy, cx + 27 + dx, 44 + dy, 3.2)
        return union(robe, armL, armR)

    _rim_silhouette(c, body_at, rgb('enemyBody'), rgb('enemyRim'), offset=1.8)
    c.fill(ellipse(cx + 1, 22, 10, 10), (0, 0, 0), alpha=0.95, mode='atop')  # 兜帽里漆黑
    _eyes(c, w, h, [(cx - 4, 22, 0.15), (cx + 5, 22, -0.15)], rgb('voidRim'), r=(2.2, 1.4))
    return c


def eyeling():
    """小眼魔（深渊，远程）：悬浮的眼球 + 下方几条短触手；紫色虹膜 + 黑色竖瞳"""
    w, h = 60, 64
    c = Canvas(w, h)
    cx = w / 2

    def body_at(dx, dy):
        ball = circle(cx + dx, 26 + dy, 19)
        parts = [ball]
        for k, x in enumerate((-12, -4, 4, 12)):
            px, py = cx + x + dx, 40 + dy
            for j in range(4):
                nx = cx + x * (1.1 + j * 0.12) + math.sin(k * 1.7 + j) * 3 + dx
                ny = 40 + (j + 1) * 5.5 + dy
                parts.append(capsule(px, py, nx, ny, max(1.2, 3.0 - j * 0.5)))
                px, py = nx, ny
        return union(*parts)

    _rim_silhouette(c, body_at, rgb('enemyBody'), rgb('enemyRim'), offset=1.6)
    v = rgb('voidEl')
    iris = _glowing(w, h, lambda g: (g.fill(ellipse(cx, 25, 11, 9), v, alpha=0.9), g.fill(ellipse(cx, 25, 6, 5), mix(v, rgb('voidRim'), 0.5))), 4, 1.6)
    c.draw(iris, 0, 0)
    c.fill(ellipse(cx, 25, 1.8, 6), (0, 0, 0))
    c.fill(circle(cx - 4, 21, 1.4), WHITE, alpha=0.8)
    return c


def frostwitch():
    """霜冠女巫（冰 Boss）：悬浮的长袍身影，头顶一圈冰冠，袍摆是锯齿冰凌，手持冰晶法杖；冰蓝发光"""
    w, h = 176, 188
    c = Canvas(w, h)
    cx = w / 2

    def body_at(dx, dy):
        head = ellipse(cx + dx, 42 + dy, 15, 17)
        hood = polygon([(cx - 22 + dx, 52 + dy), (cx - 16 + dx, 26 + dy), (cx + dx, 18 + dy), (cx + 16 + dx, 26 + dy), (cx + 22 + dx, 52 + dy)])
        crown = union(*[polygon([(cx + x - 5 + dx, 26 + dy), (cx + x + dx, 26 - hh + dy), (cx + x + 5 + dx, 26 + dy)])
                        for x, hh in ((-16, 12), (-8, 20), (0, 28), (8, 20), (16, 12))])
        shoulders = polygon([(cx - 40 + dx, 66 + dy), (cx - 18 + dx, 52 + dy), (cx + 18 + dx, 52 + dy), (cx + 40 + dx, 66 + dy)])
        hem = []
        n = 8
        for i in range(n + 1):
            x = cx + 58 - (116 * i) / n
            hem.append((x + dx, (176 if i % 2 == 0 else 156) + dy))
        robe = polygon([(cx - 40 + dx, 66 + dy), (cx + 40 + dx, 66 + dy)] + hem)
        sleeveL = polygon([(cx - 38 + dx, 66 + dy), (cx - 64 + dx, 112 + dy), (cx - 50 + dx, 118 + dy), (cx - 30 + dx, 90 + dy)])
        sleeveR = polygon([(cx + 38 + dx, 66 + dy), (cx + 62 + dx, 100 + dy), (cx + 50 + dx, 108 + dy), (cx + 30 + dx, 88 + dy)])
        staff = capsule(cx + 60 + dx, 34 + dy, cx + 54 + dx, 170 + dy, 2.8)
        return union(head, hood, crown, shoulders, robe, sleeveL, sleeveR, staff)

    _rim_silhouette(c, body_at, rgb('enemyBody'), rgb('enemyRim'), offset=2.4)
    c.fill(polygon([(cx - 26, 74), (cx + 24, 74), (cx + 40, 150), (cx - 38, 152)]), rgb('enemyMid'), alpha=0.9, mode='atop')
    frost = rgb('eyeFrost')
    glow = _glowing(w, h, lambda g: (
        *[g.fill(polygon([(cx + x - 3, 25), (cx + x, 25 - hh + 4), (cx + x + 3, 25)]), mix(frost, WHITE, 0.3), alpha=0.9)
          for x, hh in ((-16, 12), (-8, 20), (0, 28), (8, 20), (16, 12))],
        g.fill(ellipse(cx - 6, 44, 3.2, 2.0, 0.2), frost),
        g.fill(ellipse(cx + 6, 44, 3.2, 2.0, -0.2), frost),
        g.fill(polygon([(cx + 60, 14), (cx + 69, 32), (cx + 60, 48), (cx + 51, 32)]), frost, alpha=0.9),
        g.fill(circle(cx + 60, 31, 4), WHITE),
        g.fill(circle(cx, 96, 7), frost, alpha=0.55),
        *[g.fill(capsule(cx + x, 150, cx + x * 1.05, 166, 1.3), frost, alpha=0.7) for x in (-42, -14, 14, 42)],
    ), 5, 1.8)
    c.draw(glow, 0, 0)
    return c


def stormlord():
    """雷霆君主（电 Boss）：披甲的巨人，带尖刺的肩甲和角盔，背后一圈雷环；胸口雷核和身上的电纹发蓝紫光"""
    w, h = 192, 184
    c = Canvas(w, h)
    cx = w / 2

    def body_at(dx, dy):
        torso = polygon([(cx - 42 + dx, 62 + dy), (cx + 42 + dx, 62 + dy), (cx + 30 + dx, 128 + dy), (cx - 30 + dx, 128 + dy)])
        helm = polygon([(cx - 18 + dx, 30 + dy), (cx + 18 + dx, 30 + dy), (cx + 22 + dx, 62 + dy), (cx - 22 + dx, 62 + dy)])
        hornL = polygon([(cx - 16 + dx, 34 + dy), (cx - 34 + dx, 6 + dy), (cx - 8 + dx, 30 + dy)])
        hornR = polygon([(cx + 16 + dx, 34 + dy), (cx + 34 + dx, 6 + dy), (cx + 8 + dx, 30 + dy)])
        padL = polygon([(cx - 40 + dx, 56 + dy), (cx - 76 + dx, 50 + dy), (cx - 86 + dx, 36 + dy), (cx - 72 + dx, 76 + dy), (cx - 40 + dx, 80 + dy)])
        padR = polygon([(cx + 40 + dx, 56 + dy), (cx + 76 + dx, 50 + dy), (cx + 86 + dx, 36 + dy), (cx + 72 + dx, 76 + dy), (cx + 40 + dx, 80 + dy)])
        armL = polygon([(cx - 62 + dx, 74 + dy), (cx - 76 + dx, 126 + dy), (cx - 58 + dx, 132 + dy), (cx - 44 + dx, 84 + dy)])
        armR = polygon([(cx + 62 + dx, 74 + dy), (cx + 76 + dx, 126 + dy), (cx + 58 + dx, 132 + dy), (cx + 44 + dx, 84 + dy)])
        fists = union(circle(cx - 67 + dx, 134 + dy, 13), circle(cx + 67 + dx, 134 + dy, 13))
        legs = union(polygon([(cx - 28 + dx, 124 + dy), (cx - 6 + dx, 124 + dy), (cx - 10 + dx, 176 + dy), (cx - 34 + dx, 176 + dy)]),
                     polygon([(cx + 6 + dx, 124 + dy), (cx + 28 + dx, 124 + dy), (cx + 34 + dx, 176 + dy), (cx + 10 + dx, 176 + dy)]))
        return union(torso, helm, hornL, hornR, padL, padR, armL, armR, fists, legs)

    st = rgb('thunder')
    halo = _glowing(w, h, lambda g: g.fill(subtract(circle(cx, 70, 66), circle(cx, 70, 61)), st, alpha=0.55), 4, 1.4)
    c.draw(halo, 0, 0)
    _rim_silhouette(c, body_at, rgb('enemyBody'), rgb('enemyRim'), offset=2.4)
    c.fill(polygon([(cx - 28, 70), (cx + 26, 70), (cx + 20, 120), (cx - 22, 122)]), rgb('enemyMid'), alpha=0.9, mode='atop')
    eye = rgb('eyeStorm')
    glow = _glowing(w, h, lambda g: (
        g.fill(polygon([(cx - 14, 44), (cx - 3, 47), (cx - 4, 51), (cx - 14, 49)]), eye),
        g.fill(polygon([(cx + 14, 44), (cx + 3, 47), (cx + 4, 51), (cx + 14, 49)]), eye),
        g.fill(circle(cx, 90, 11), st, alpha=0.8),
        g.fill(circle(cx, 90, 5), WHITE),
        g.fill(capsule(cx - 4, 80, cx - 16, 70, 1.6), eye),
        g.fill(capsule(cx - 16, 70, cx - 22, 76, 1.4), eye),
        g.fill(capsule(cx + 6, 100, cx + 18, 112, 1.6), eye),
        g.fill(capsule(cx + 18, 112, cx + 14, 120, 1.4), eye),
        g.fill(capsule(cx - 70, 96, cx - 64, 112, 1.4), eye),
        g.fill(capsule(cx + 70, 96, cx + 64, 112, 1.4), eye),
    ), 5, 1.8)
    c.draw(glow, 0, 0)
    return c


def broodmother():
    """腐沼毒母（毒 Boss）：巨大的蛛后，鼓胀的腹部上是发光的毒纹，八条粗腿，前面一圈毒绿小眼"""
    w, h = 200, 160
    c = Canvas(w, h)
    cx = w / 2

    def body_at(dx, dy):
        abdomen = ellipse(cx + dx, 96 + dy, 46, 40)
        thorax = ellipse(cx + dx, 50 + dy, 26, 20)
        head = ellipse(cx + dx, 30 + dy, 16, 12)
        fangs = union(polygon([(cx - 8 + dx, 36 + dy), (cx - 12 + dx, 50 + dy), (cx - 4 + dx, 40 + dy)]),
                      polygon([(cx + 8 + dx, 36 + dy), (cx + 12 + dx, 50 + dy), (cx + 4 + dx, 40 + dy)]))
        legs = []
        for k, (yy, kx, fy) in enumerate(((42, 54, 8), (50, 70, 34), (58, 72, 86), (66, 60, 132))):
            for sgn in (-1, 1):
                kneeX, kneeY = cx + sgn * kx + dx, yy - 22 + k * 6 + dy
                footX, footY = cx + sgn * (kx + 26) + dx, fy + 14 + dy
                legs.append(capsule(cx + sgn * 20 + dx, yy + dy, kneeX, kneeY, 4.2))
                legs.append(capsule(kneeX, kneeY, footX, footY, 3.4))
        return union(abdomen, thorax, head, fangs, *legs)

    _rim_silhouette(c, body_at, rgb('enemyBody'), rgb('enemyRim'), offset=2.4)
    c.fill(ellipse(cx + 6, 100, 34, 30), rgb('enemyMid'), alpha=0.9, mode='atop')
    tox = rgb('eyeToxic')
    core = rgb('poisonCore')
    glow = _glowing(w, h, lambda g: (
        g.fill(polygon([(cx, 64), (cx + 16, 92), (cx, 132), (cx - 16, 92)]), tox, alpha=0.6),
        g.fill(polygon([(cx, 76), (cx + 8, 92), (cx, 116), (cx - 8, 92)]), core, alpha=0.9),
        g.fill(ellipse(cx - 28, 100, 6, 10, 0.3), tox, alpha=0.6),
        g.fill(ellipse(cx + 28, 100, 6, 10, -0.3), tox, alpha=0.6),
        *[g.fill(circle(cx + x, y, r), tox) for x, y, r in ((-6, 26, 2.6), (6, 26, 2.6), (-11, 30, 1.8), (11, 30, 1.8), (-3, 32, 1.5), (3, 32, 1.5))],
    ), 5, 1.8)
    c.draw(glow, 0, 0)
    return c


def voideye():
    """虚空之眼（暗 Boss）：悬浮的巨大眼球，外面一圈尖刺眼睑，下面垂着长触手；紫色虹膜、品红外圈、漆黑竖瞳"""
    w, h = 188, 196
    c = Canvas(w, h)
    cx = w / 2
    cy = 74

    def body_at(dx, dy):
        ball = circle(cx + dx, cy + dy, 52)
        spikes = []
        for k in range(12):
            a = k / 12 * math.pi * 2 + 0.13
            ca, sa = math.cos(a), math.sin(a)
            tip = 72 if k % 2 == 0 else 64
            spikes.append(polygon([(cx + ca * 46 - sa * 9 + dx, cy + sa * 46 + ca * 9 + dy),
                                   (cx + ca * tip + dx, cy + sa * tip + dy),
                                   (cx + ca * 46 + sa * 9 + dx, cy + sa * 46 - ca * 9 + dy)]))
        parts = [ball, *spikes]
        for k, x in enumerate((-36, -18, 0, 18, 36)):
            px, py = cx + x * 0.8 + dx, cy + 44 + dy
            for j in range(8):
                nx = cx + x * (0.8 + j * 0.07) + math.sin(k * 1.4 + j * 0.8) * 8 + dx
                ny = cy + 44 + (j + 1) * 9 + dy
                parts.append(capsule(px, py, nx, ny, max(1.6, 6.0 - j * 0.6)))
                px, py = nx, ny
        return union(*parts)

    _rim_silhouette(c, body_at, rgb('enemyBody'), rgb('enemyRim'), offset=2.4)
    v = rgb('voidEl')
    rim = rgb('voidRim')
    glow = _glowing(w, h, lambda g: (
        g.fill(subtract(circle(cx, cy, 36), circle(cx, cy, 31)), rim, alpha=0.9),
        g.fill(circle(cx, cy, 31), v, alpha=0.9),
        g.fill(circle(cx, cy, 18), mix(v, rim, 0.45)),
    ), 6, 1.9)
    c.draw(glow, 0, 0)
    c.fill(ellipse(cx, cy, 5, 24), (0, 0, 0))
    c.fill(ellipse(cx - 12, cy - 13, 5, 3.4, -0.6), WHITE, alpha=0.8)
    return c


# ---------------- 12-14 新增特效贴图 ----------------

def vortex(size=192):
    """黑洞的旋涡（用户 12-14：参考"黑洞枪"那种旋涡）：四条向内卷的螺旋臂，内侧亮、外缘渐隐，中心留空给黑色球心；
    运行时 ADD 叠加 + 快速旋转 + 着色（紫 / 白）"""
    c = Canvas(size, size)
    m = size / 2
    R = size / 2 - 4
    arms = 5
    for y in range(size):
        for x in range(size):
            dx, dy = x + 0.5 - m, y + 0.5 - m
            d = math.hypot(dx, dy)
            if d >= R or d < 2:
                continue
            u = d / R
            th = math.atan2(dy, dx)
            # 对数螺旋：越往里绕得越紧
            ph = arms * th + 9.0 * math.log(u + 0.04)
            arm = (0.5 + 0.5 * math.cos(ph)) ** 7
            env = min(1.0, max(0.0, (u - 0.14) / 0.16)) * (1 - u) ** 1.1  # 中心空、外缘淡
            a = min(1.0, (arm * 1.9 + 0.16) * env * 1.5)
            i = y * size + x
            c.r[i] = c.g[i] = c.b[i] = c.a[i] = a
    c.glow(2, 0.6)
    return c


def icearray(size=256):
    """冻土 · 玄冰阵的地面法阵（用户 12-14：参考玄冰阵）：内外双环 + 刻度符文 + 六芒星 + 六条带分枝的冰晶辐条 + 内环；
    运行时压扁成椭圆贴地、慢慢旋转、ADD 着冰色，震地时闪亮"""
    c = Canvas(size, size)
    m = size / 2
    R = size / 2 - 8

    def ring_shape(r0, r1):
        return (lambda x, y: r0 <= math.hypot(x - m, y - m) <= r1, (m - r1 - 1, m - r1 - 1, m + r1 + 1, m + r1 + 1))

    def line(a, b, w, alpha):
        c.fill(capsule(a[0], a[1], b[0], b[1], w), WHITE, alpha=alpha)

    def pt(r, ang):
        return (m + math.cos(ang) * r, m + math.sin(ang) * r)

    c.fill(ring_shape(R - 2.2, R), WHITE, alpha=0.95)          # 外环
    c.fill(ring_shape(R * 0.88 - 1.4, R * 0.88), WHITE, alpha=0.8)
    for k in range(48):                                         # 双环之间的刻度（符文感）
        a = k * math.tau / 48
        long = k % 4 == 0
        line(pt(R * 0.89, a), pt(R * (0.985 if long else 0.94), a), 1.0 if long else 0.7, 0.75)
    for k in range(12):                                         # 小菱形符文
        a = (k + 0.5) * math.tau / 12
        cx, cy = pt(R * 0.935, a)
        s = 3.2
        c.fill(polygon([(cx, cy - s), (cx + s, cy), (cx, cy + s), (cx - s, cy)]), WHITE, alpha=0.85)
    r6 = R * 0.86                                               # 六芒星
    for off in (0.0, math.pi / 3):
        tri = [pt(r6, off - math.pi / 2 + k * math.tau / 3) for k in range(3)]
        for k in range(3):
            line(tri[k], tri[(k + 1) % 3], 1.2, 0.7)
    c.fill(ring_shape(R * 0.43 - 1.6, R * 0.43), WHITE, alpha=0.85)  # 内环
    for k in range(6):                                          # 冰晶辐条（雪花分枝）
        a = k * math.tau / 6 - math.pi / 2
        line(pt(R * 0.12, a), pt(R * 0.43, a), 1.3, 0.9)
        for f, ln in ((0.24, 0.07), (0.33, 0.05)):
            base = pt(R * f, a)
            for s in (-1, 1):
                line(base, pt(R * f + R * ln * 1.2, a + s * 0.35 * (0.43 / f) * 0.4), 0.9, 0.8)
    c.radial(m, m, R * 0.2, WHITE, 0.55, 1.6, mode='add')     # 阵心
    c.radial(m, m, R, WHITE, 0.12, 0.6, mode='add')            # 整体淡淡的冰光
    c.glow(3, 1.1)
    return c


def rain(w=6, h=44):
    """暴风雨的雨丝：上淡下亮的细线；运行时斜着落、着淡蓝色"""
    c = Canvas(w, h)
    m = w / 2
    for y in range(h):
        t = y / (h - 1)
        a = 0.15 + 0.85 * t ** 1.6
        for x in range(w):
            d = abs(x + 0.5 - m)
            cov = max(0.0, 1 - d / 1.4)
            i = y * w + x
            v = a * cov
            c.r[i] = c.g[i] = c.b[i] = c.a[i] = v
    return c
