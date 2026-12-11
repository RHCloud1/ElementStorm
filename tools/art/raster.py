"""极简光栅化工具（纯 Python，无第三方依赖），用来生成游戏贴图。

画布内部用预乘 alpha 的浮点 RGBA。常用：
    c = Canvas(64, 64)
    c.fill(circle(32, 32, 20), (1, 0.5, 0.2))      # 抗锯齿填充
    c.fill(circle(32, 32, 20), shade_fn)            # shade_fn(x, y) -> (r, g, b) 渐变
    c.glow(radius=6, strength=1.2)                  # 给已有内容加外发光
    c.save('out.png')
颜色分量都是 0~1 浮点。
"""
import math
import struct
import zlib

SS = 3  # 每像素 SS×SS 次采样做抗锯齿


def hex_rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def mix(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


# ---------- 形状：返回 (inside(x, y) -> bool, bbox) ----------

def circle(cx, cy, r):
    r2 = r * r
    return (lambda x, y: (x - cx) ** 2 + (y - cy) ** 2 <= r2,
            (cx - r, cy - r, cx + r, cy + r))


def ellipse(cx, cy, rx, ry, rot=0.0):
    cs, sn = math.cos(-rot), math.sin(-rot)
    ext = max(rx, ry)

    def inside(x, y):
        dx, dy = x - cx, y - cy
        u = dx * cs - dy * sn
        v = dx * sn + dy * cs
        return (u / rx) ** 2 + (v / ry) ** 2 <= 1
    return inside, (cx - ext, cy - ext, cx + ext, cy + ext)


def polygon(pts):
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    n = len(pts)

    def inside(x, y):
        c = False
        j = n - 1
        for i in range(n):
            xi, yi = pts[i]
            xj, yj = pts[j]
            if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
                c = not c
            j = i
        return c
    return inside, (min(xs), min(ys), max(xs), max(ys))


def capsule(x0, y0, x1, y1, r):
    dx, dy = x1 - x0, y1 - y0
    l2 = dx * dx + dy * dy or 1e-9
    r2 = r * r

    def inside(x, y):
        t = max(0.0, min(1.0, ((x - x0) * dx + (y - y0) * dy) / l2))
        px, py = x0 + t * dx - x, y0 + t * dy - y
        return px * px + py * py <= r2
    return inside, (min(x0, x1) - r, min(y0, y1) - r, max(x0, x1) + r, max(y0, y1) + r)


def union(*shapes):
    fns = [s[0] for s in shapes]
    bb = (min(s[1][0] for s in shapes), min(s[1][1] for s in shapes),
          max(s[1][2] for s in shapes), max(s[1][3] for s in shapes))
    return (lambda x, y: any(f(x, y) for f in fns)), bb


def subtract(a, b):
    fa, fb = a[0], b[0]
    return (lambda x, y: fa(x, y) and not fb(x, y)), a[1]


def quad_bezier(p0, p1, p2, steps=12):
    out = []
    for i in range(steps + 1):
        t = i / steps
        u = 1 - t
        out.append((u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
                    u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]))
    return out


def path(*segments):
    """把若干段点列表拼成一个多边形点序列（去掉相邻重复点）。"""
    pts = []
    for seg in segments:
        for p in seg:
            if not pts or (abs(pts[-1][0] - p[0]) > 1e-6 or abs(pts[-1][1] - p[1]) > 1e-6):
                pts.append(p)
    return pts


# ---------- 画布 ----------

class Canvas:
    def __init__(self, w, h):
        self.w, self.h = w, h
        n = w * h
        self.r = [0.0] * n
        self.g = [0.0] * n
        self.b = [0.0] * n
        self.a = [0.0] * n

    def copy(self):
        c = Canvas(self.w, self.h)
        c.r, c.g, c.b, c.a = self.r[:], self.g[:], self.b[:], self.a[:]
        return c

    def _bbox(self, bb):
        x0 = max(0, int(math.floor(bb[0])) - 1)
        y0 = max(0, int(math.floor(bb[1])) - 1)
        x1 = min(self.w - 1, int(math.ceil(bb[2])) + 1)
        y1 = min(self.h - 1, int(math.ceil(bb[3])) + 1)
        return x0, y0, x1, y1

    def fill(self, shape, color, alpha=1.0, mode='over'):
        """mode: over 正常覆盖 | add 叠加发光 | erase 擦除 | atop 只画在已有像素上"""
        inside, bb = shape
        x0, y0, x1, y1 = self._bbox(bb)
        shade = color if callable(color) else None
        offs = [(i + 0.5) / SS for i in range(SS)]
        tot = SS * SS
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                hits = 0
                for oy in offs:
                    for ox in offs:
                        if inside(x + ox, y + oy):
                            hits += 1
                if hits == 0:
                    continue
                cov = hits / tot * alpha
                col = shade(x + 0.5, y + 0.5) if shade else color
                self._blend(y * self.w + x, col, cov, mode)

    def _blend(self, i, col, cov, mode):
        if mode == 'over':
            inv = 1 - cov
            self.r[i] = col[0] * cov + self.r[i] * inv
            self.g[i] = col[1] * cov + self.g[i] * inv
            self.b[i] = col[2] * cov + self.b[i] * inv
            self.a[i] = cov + self.a[i] * inv
        elif mode == 'atop':
            a = self.a[i]
            if a <= 0:
                return
            k = cov
            self.r[i] = col[0] * k * a + self.r[i] * (1 - k)
            self.g[i] = col[1] * k * a + self.g[i] * (1 - k)
            self.b[i] = col[2] * k * a + self.b[i] * (1 - k)
        elif mode == 'add':
            self.r[i] += col[0] * cov
            self.g[i] += col[1] * cov
            self.b[i] += col[2] * cov
            self.a[i] = min(1.0, self.a[i] + cov * max(col))
        elif mode == 'erase':
            inv = 1 - cov
            self.r[i] *= inv
            self.g[i] *= inv
            self.b[i] *= inv
            self.a[i] *= inv

    def radial(self, cx, cy, radius, color, strength=1.0, power=2.0, mode='add'):
        """径向渐变光斑：中心 strength，边缘 0，衰减曲线 (1-d/r)^power"""
        x0, y0, x1, y1 = self._bbox((cx - radius, cy - radius, cx + radius, cy + radius))
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                d = math.hypot(x + 0.5 - cx, y + 0.5 - cy)
                if d >= radius:
                    continue
                v = (1 - d / radius) ** power * strength
                self._blend(y * self.w + x, color, min(1.0, v) if mode == 'over' else v, mode)

    def blur(self, radius, passes=3):
        """近似高斯模糊（多次盒式模糊），作用于预乘通道"""
        rad = max(1, int(radius))
        for ch in (self.r, self.g, self.b, self.a):
            for _ in range(passes):
                _box_h(ch, self.w, self.h, rad)
                _box_v(ch, self.w, self.h, rad)

    def glow(self, radius, strength=1.0, color=None):
        """把当前内容模糊后叠加到自身下方/上方，形成外发光。color 不为空时发光改用该颜色。"""
        g = self.copy()
        if color is not None:
            for i in range(len(g.a)):
                a = g.a[i]
                g.r[i], g.g[i], g.b[i] = color[0] * a, color[1] * a, color[2] * a
        g.blur(radius)
        for i in range(len(self.a)):
            ga = g.a[i] * strength
            if ga <= 0:
                continue
            # 发光放在原图下方
            inv = 1 - self.a[i]
            self.r[i] += g.r[i] * strength * inv
            self.g[i] += g.g[i] * strength * inv
            self.b[i] += g.b[i] * strength * inv
            self.a[i] = min(1.0, self.a[i] + ga * inv)

    def draw(self, src, dx, dy, mode='over', alpha=1.0, scale=1.0):
        """把另一张画布画到 (dx, dy)（左上角），支持缩放（双线性）和叠加模式"""
        sw, sh = src.w * scale, src.h * scale
        x0, y0 = max(0, int(dx)), max(0, int(dy))
        x1, y1 = min(self.w, int(math.ceil(dx + sw))), min(self.h, int(math.ceil(dy + sh)))
        for y in range(y0, y1):
            sy = (y + 0.5 - dy) / scale - 0.5
            for x in range(x0, x1):
                sx = (x + 0.5 - dx) / scale - 0.5
                r, g, b, a = src.sample(sx, sy)
                if a <= 0 and mode != 'add':
                    continue
                i = y * self.w + x
                r, g, b, a = r * alpha, g * alpha, b * alpha, a * alpha
                if mode == 'add':
                    self.r[i] += r
                    self.g[i] += g
                    self.b[i] += b
                    self.a[i] = min(1.0, self.a[i] + a)
                elif mode == 'multiply_dark':  # 按 alpha 压暗（暗角用）
                    k = 1 - a
                    self.r[i] *= k
                    self.g[i] *= k
                    self.b[i] *= k
                else:
                    inv = 1 - a
                    self.r[i] = r + self.r[i] * inv
                    self.g[i] = g + self.g[i] * inv
                    self.b[i] = b + self.b[i] * inv
                    self.a[i] = a + self.a[i] * inv

    def sample(self, x, y):
        x0, y0 = int(math.floor(x)), int(math.floor(y))
        fx, fy = x - x0, y - y0
        out = [0.0, 0.0, 0.0, 0.0]
        for (xx, yy, w) in ((x0, y0, (1 - fx) * (1 - fy)), (x0 + 1, y0, fx * (1 - fy)),
                            (x0, y0 + 1, (1 - fx) * fy), (x0 + 1, y0 + 1, fx * fy)):
            if w <= 0 or xx < 0 or yy < 0 or xx >= self.w or yy >= self.h:
                continue
            i = yy * self.w + xx
            out[0] += self.r[i] * w
            out[1] += self.g[i] * w
            out[2] += self.b[i] * w
            out[3] += self.a[i] * w
        return out

    def tint_all(self, col):
        """把不透明部分统一换成某颜色（保留 alpha），做阴影/剪影用"""
        for i in range(len(self.a)):
            a = self.a[i]
            self.r[i], self.g[i], self.b[i] = col[0] * a, col[1] * a, col[2] * a

    def save(self, path):
        raw = bytearray()
        for y in range(self.h):
            raw.append(0)
            for x in range(self.w):
                i = y * self.w + x
                a = min(1.0, self.a[i])
                if a > 0:
                    r, g, b = self.r[i] / a, self.g[i] / a, self.b[i] / a
                else:
                    r = g = b = 0
                raw += bytes((_u8(r), _u8(g), _u8(b), _u8(a)))
        _write_png(path, self.w, self.h, bytes(raw))

    def save_opaque(self, path, bg=(0, 0, 0)):
        """输出不透明图（模拟截图用），alpha 外的部分填背景色"""
        raw = bytearray()
        for y in range(self.h):
            raw.append(0)
            for x in range(self.w):
                i = y * self.w + x
                inv = max(0.0, 1 - self.a[i])
                raw += bytes((_u8(self.r[i] + bg[0] * inv), _u8(self.g[i] + bg[1] * inv),
                              _u8(self.b[i] + bg[2] * inv), 255))
        _write_png(path, self.w, self.h, bytes(raw))


def _u8(v):
    return 0 if v <= 0 else 255 if v >= 1 else int(v * 255 + 0.5)


def _box_h(ch, w, h, r):
    win = 2 * r + 1
    for y in range(h):
        row = y * w
        src = ch[row:row + w]
        acc = 0.0
        for x in range(-r, r + 1):
            if 0 <= x < w:
                acc += src[x]
        for x in range(w):
            ch[row + x] = acc / win
            xo, xi = x - r, x + r + 1
            if 0 <= xo < w:
                acc -= src[xo]
            if 0 <= xi < w:
                acc += src[xi]


def _box_v(ch, w, h, r):
    win = 2 * r + 1
    for x in range(w):
        col = ch[x::w]
        acc = 0.0
        for y in range(-r, r + 1):
            if 0 <= y < h:
                acc += col[y]
        for y in range(h):
            ch[y * w + x] = acc / win
            yo, yi = y - r, y + r + 1
            if 0 <= yo < h:
                acc -= col[yo]
            if 0 <= yi < h:
                acc += col[yi]


def _write_png(path, w, h, raw):
    def chunk(tag, data):
        c = struct.pack('>I', len(data)) + tag + data
        return c + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    png = b'\x89PNG\r\n\x1a\n'
    png += chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress(raw, 9))
    png += chunk(b'IEND', b'')
    with open(path, 'wb') as f:
        f.write(png)
