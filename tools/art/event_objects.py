"""事件物件原画（T-093 / T-094，Codex docs/art/event-objects-v1.png、event-chest-layers.png）裁成运行图，源稿留在 docs、不进包。
按有效透明边界裁切留边；预乘透明度后做面积平均缩小，去掉边缘低透明度的红 / 青毛刺。只用标准库。仓库根目录跑：python tools/art/event_objects.py
输出 www/assets/event/*.png，约 2.5 倍显示尺寸；打印的边框供 www/src/systems/event-art/painted.js 对锚点。"""
import os, struct, zlib

OUT = 'www/assets/event'
OBJ, CHEST = 'docs/art/event-objects-v1.png', 'docs/art/event-chest-layers.png'
# 名字：源图、裁切框（实测有效边界）、输出宽
PARTS = {
    'altar-base': (OBJ, (28, 229, 608, 526), 256),
    'altar-crystal': (OBJ, (722, 57, 1155, 566), 156),
    'chest-lock': (OBJ, (693, 676, 1187, 1186), 88),
    'chest-lid': (CHEST, (136, 65, 1116, 462), 248),
    'chest-body': (CHEST, (151, 727, 1102, 1201), 240),
}

def load(path):
    d = open(path, 'rb').read(); i = 8; z = b''
    while i < len(d):
        n, t = struct.unpack('>I4s', d[i:i + 8]); c = d[i + 8:i + 8 + n]
        if t == b'IHDR':
            W, H, bits, kind, _, _, lace = struct.unpack('>IIBBBBB', c); assert (bits, kind, lace) == (8, 6, 0)
        if t == b'IDAT': z += c
        i += 12 + n
    raw = zlib.decompress(z); s = W * 4; prev = bytearray(s); rows = []
    for y in range(H):
        f = raw[y * (s + 1)]; l = bytearray(raw[y * (s + 1) + 1:(y + 1) * (s + 1)])
        for x in range(s):
            a = l[x - 4] if x >= 4 else 0; u = prev[x]; c = prev[x - 4] if x >= 4 else 0
            if f == 1: l[x] = (l[x] + a) & 255
            elif f == 2: l[x] = (l[x] + u) & 255
            elif f == 3: l[x] = (l[x] + (a + u) // 2) & 255
            elif f == 4:
                q = a + u - c; pa, pb, pc = abs(q - a), abs(q - u), abs(q - c)
                l[x] = (l[x] + (a if pa <= pb and pa <= pc else u if pb <= pc else c)) & 255
        rows.append(l); prev = l
    return W, H, rows

def save(path, w, h, px):
    raw, s = b'', w * 4
    for y in range(h):  # Up 滤波，压得小一点
        raw += b'\2' + bytes((px[y * s + x] - (px[(y - 1) * s + x] if y else 0)) & 255 for x in range(s))
    ch = lambda t, c: struct.pack('>I', len(c)) + t + c + struct.pack('>I', zlib.crc32(t + c))
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)) + ch(b'IDAT', zlib.compress(raw, 9)) + ch(b'IEND', b''))

def spans(n, k, off):  # 输出每格盖住哪些源像素、各占多少
    out = []
    for i in range(n):
        a, b = i * k + off, (i + 1) * k + off
        out.append([(j, min(b, j + 1) - max(a, j)) for j in range(int(a // 1), int(-(-b // 1)))])
    return out

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    src = {}
    for name, (path, (x0, y0, x1, y1), w) in PARTS.items():
        if path not in src: src[path] = load(path)
        W, H, R = src[path]
        m = 2; k = (x1 - x0) / (w - 2 * m); h = round((y1 - y0) / k) + 2 * m  # 四周留 2 像素透明边
        xs, ys = spans(w, k, x0 - m * k), spans(h, k, y0 - m * k)
        px = bytearray(w * h * 4)
        for j, sy in enumerate(ys):
            for i, sx in enumerate(xs):
                r = g = b = a = t = 0.0
                for v, wy in sy:
                    for u, wx in sx:
                        q = wx * wy; t += q
                        if not (x0 <= u < x1 and y0 <= v < y1): continue
                        o = u * 4; al = R[v][o + 3]
                        al = max(0.0, (al - 96) / 159)  # 毛刺都在低透明度
                        if not al: continue
                        q *= al; a += q; r += R[v][o] * q; g += R[v][o + 1] * q; b += R[v][o + 2] * q
                if a > 0: px[(j * w + i) * 4:(j * w + i) * 4 + 4] = bytes((round(r / a), round(g / a), round(b / a), round(a / t * 255)))
        save(f'{OUT}/{name}.png', w, h, px)
        print(name, (w, h), os.path.getsize(f'{OUT}/{name}.png'))
