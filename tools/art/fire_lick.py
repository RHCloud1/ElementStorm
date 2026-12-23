# 余火贴图（负责人 12-23：火转向时，老位置要留下一些火焰，没有补充，慢慢烧尽）。
# 只用 Python 标准库；噪声和颜色表跟 tools/art/element-textures.mjs 的 fire-stream 一样，两张图放在一起看不出接缝。
# 一行一种火团，从左到右烧尽：亮橙 → 暗红 → 裂开缩没。融合火焰要染别的颜色时，运行时再转灰度（systems/flame-stream.js）。
# 用法：python3 tools/art/fire_lick.py → www/assets/fx/fire-lick.png
import math, os, struct, sys, zlib

N = 88          # 每格边长
STAGES = 10     # 烧尽过程分几格
KINDS = 4       # 几种火团
PEAK = (.90, .20)  # 最热的一点：刚离开火流时 → 烧尽前最后一格
COLORS = [(113,17,9,0),(212,38,4,130),(254,69,5,227),(255,130,9,248),(255,197,41,255),(255,237,128,255),(255,255,237,255)]

seed = 712
def random():
    global seed
    seed = (seed * 1664525 + 1013904223) & 0xffffffff
    return seed / 4294967296
FIELD = [random() * 2 - 1 for _ in range(4096)]

def noise(x, y):
    i = math.floor(x); j = math.floor(y)
    u = x - i; v = y - j
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v)
    a = i & 63; b = (i + 1) & 63; c = (j & 63) * 64; d = ((j + 1) & 63) * 64
    return (FIELD[a+c] * (1-u) + FIELD[b+c] * u) * (1-v) + (FIELD[a+d] * (1-u) + FIELD[b+d] * u) * v

def sat(x): return 0 if x < 0 else 1 if x > 1 else x

def heat_at(kind, s, x, y):
    """kind 哪一种，s 烧了多少（0～1），x / y 在 -1～1，+x 是火流的方向。返回这一点有多热"""
    o = 13.7 * kind
    # 先扭曲坐标，边缘才会卷；烧得越久扭得越厉害
    k = .30 + .22 * s
    wx = x + k * noise(x * 1.7 + o - 1.1 * s, y * 1.7 + 5 + o)
    wy = y + k * noise(x * 1.7 + 31 + o, y * 1.7 + o - .8 * s)
    # 迎着火流的一头圆，另一头拖尾
    rho = math.hypot(wx * (.92 if wx > 0 else .78), wy * (1.28 + .35 * sat(-wx)))
    n1 = noise(wx * 2.6 + o * 2 - 1.6 * s, wy * 3.0 + o)
    n2 = noise(wx * 5.4 + o - 3.1 * s, wy * 6.0 + 17 + o)
    n3 = noise(wx * 11 + o - 5 * s, wy * 12 + 40)
    return .92 - 1.04 * rho + .42 * n1 + .25 * n2 + .11 * n3 - .28 * s * abs(n2)

def color(heat, x, y):
    h = sat(heat) * 5.999; b = int(h); m = h - b
    c = [COLORS[b][q] * (1 - m) + COLORS[b + 1][q] * m for q in range(4)]
    c[3] *= sat(heat * 9) * sat((.97 - math.hypot(x, y)) * 6)
    return c

def bake():
    W, H = N * STAGES, N * KINDS
    at = [(k + .5) / N * 2 - 1 for k in range(N)]
    rows = [bytearray(W * 4) for _ in range(H)]
    for kind in range(KINDS):
        for st in range(STAGES):
            s = st / (STAGES - 1)
            grid = [[heat_at(kind, s, at[i], at[j]) for i in range(1, N - 1)] for j in range(1, N - 1)]
            top = max(max(r) for r in grid)
            cool = top - (PEAK[0] + (PEAK[1] - PEAK[0]) * s ** .85)  # 每种火团按同样的快慢冷下来
            for j in range(1, N - 1):
                for i in range(1, N - 1):
                    r, g, b, a = color(grid[j-1][i-1] - cool, at[i], at[j])
                    if a < 1: continue
                    p = (st * N + i) * 4
                    rows[kind * N + j][p:p+4] = bytes((int(r), int(g), int(b), int(a)))
    return W, H, rows

def png(path, w, h, rows):
    out = bytearray(); prev = bytes(w * 4)
    for r in rows:
        out.append(2); out += bytes((r[x] - prev[x]) & 255 for x in range(w * 4)); prev = r
    ck = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + ck(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)) + ck(b'IDAT', zlib.compress(bytes(out), 9)) + ck(b'IEND', b''))

if __name__ == '__main__':
    here = os.path.dirname(os.path.abspath(__file__))
    path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, '../../www/assets/fx/fire-lick.png')
    w, h, rows = bake(); png(path, w, h, rows)
    print(path, w, h, os.path.getsize(path))
