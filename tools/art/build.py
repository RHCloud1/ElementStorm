"""生成全部贴图 + palette.js + 模拟截图。

用法（在仓库根目录）：
    python3 tools/art/build.py            # 全部生成
    python3 tools/art/build.py player     # 只生成指定精灵（加快迭代）
    python3 tools/art/build.py --mock     # 只重画模拟截图
输出：www/assets/sprites/*.png，www/src/config/palette.js，tools/art/out/mock.png（不入库）
"""
import os
import sys
import math
import random

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import sprites  # noqa: E402
from palette import PALETTE, rgb  # noqa: E402
from raster import Canvas  # noqa: E402

ROOT = os.path.normpath(os.path.join(HERE, '..', '..'))
SPRITE_DIR = os.path.join(ROOT, 'www', 'assets', 'sprites')
OUT_DIR = os.path.join(HERE, 'out')

SPRITES = {
    'ground': sprites.ground_tile,
    # 'logo': lambda: sprites.logo(256),  # 12-14：Logo 改用负责人提供的图（tools/art/logo_from_image.py），程序徽标保留不生成，免得覆盖
    'ground_marsh': sprites.ground_marsh,
    'ground_lava': sprites.ground_lava,
    'ground_ice': sprites.ground_ice,
    'ground_storm': sprites.ground_storm,
    'ground_blight': sprites.ground_blight,
    'ground_abyss': sprites.ground_abyss,
    'fog': sprites.fog,
    'vignette': sprites.vignette,
    'light': sprites.light,
    'shadow': sprites.shadow,
    'player': sprites.player,
    'player_core': sprites.player_core,
    'slime': sprites.slime,
    'bat': sprites.bat,
    'beetle': sprites.beetle,
    'leech': sprites.leech,
    'toad': sprites.toad,
    'imp': sprites.imp,
    'exploder': sprites.exploder,
    'wolf': sprites.wolf,
    'crystal': sprites.crystal,
    'wisp': sprites.wisp,
    'gargoyle': sprites.gargoyle,
    'flea': sprites.flea,
    'rhino': sprites.rhino,
    'fluff': sprites.fluff,
    'stove': sprites.stove,
    'needler': sprites.needler,
    'carrier': sprites.carrier,
    'larva': sprites.larva,
    'priest': sprites.priest,
    'stalker': sprites.stalker,
    'skate': sprites.skate,
    'golem': sprites.golem,
    'tidejelly': sprites.tidejelly,
    'magmafiend': sprites.magmafiend,
    'spider': sprites.spider,
    'shroom': sprites.shroom,
    'shade': sprites.shade,
    'eyeling': sprites.eyeling,
    'frostwitch': sprites.frostwitch,
    'stormlord': sprites.stormlord,
    'broodmother': sprites.broodmother,
    'voideye': sprites.voideye,
    'chest': sprites.chest,
    'coin': sprites.coin,
    'glow': sprites.glow,
    'orb': sprites.orb,
    'spark': sprites.spark,
    'ember': sprites.ember,
    'ring': sprites.ring,
    'wave': sprites.wave,
    'blade': sprites.blade,
    'shard': sprites.shard,
    'tornado': sprites.tornado,
    'beam': sprites.beam,
    'bloom': sprites.bloom,
    'gem': sprites.gem,
    'spike': sprites.spike,
    'boulder': sprites.boulder,
    'iceblock': sprites.iceblock,
    'vortex': sprites.vortex,
    'icearray': sprites.icearray,
    'rain': sprites.rain,
    'item_magnet': sprites.item_magnet,
    'item_shield': sprites.item_shield,
    'item_heal': sprites.item_heal,
    'item_bomb': sprites.item_bomb,
}


def write_palette_js():
    lines = [
        '// 自动生成，请勿手改：来源 tools/art/palette.py（运行 python3 tools/art/build.py）',
        '// HEX：0xRRGGBB 数值（给 Phaser 着色用）；CSS：字符串（给文字用）',
        'export const HEX = {',
    ]
    for k, v in PALETTE.items():
        lines.append(f"  {k}: 0x{v.lstrip('#')},")
    lines += ['};', '', 'export const CSS = {']
    for k, v in PALETTE.items():
        lines.append(f"  {k}: '{v}',")
    lines += ['};', '']
    with open(os.path.join(ROOT, 'www', 'src', 'config', 'palette.js'), 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines))


def tinted(src, col):
    c = src.copy()
    for i in range(len(c.a)):
        c.r[i] *= col[0]
        c.g[i] *= col[1]
        c.b[i] *= col[2]
    return c


def mock(cache):
    """按游戏里的叠加方式拼一张模拟截图（半尺寸 360x640），用于检查整体配色"""
    S = 0.5
    W, H = 360, 640
    rnd = random.Random(3)
    c = Canvas(W, H)
    get = lambda k: cache.get(k) or SPRITES[k]()  # noqa: E731

    ground = get('ground')
    gs = ground.w * S
    for ty in range(int(H / gs) + 1):
        for tx in range(int(W / gs) + 1):
            c.draw(ground, tx * gs, ty * gs, scale=S)

    fg = get('fog')
    fs = fg.w * S
    for ty in range(int(H / fs) + 1):
        for tx in range(int(W / fs) + 1):
            c.draw(fg, tx * fs, ty * fs, scale=S)

    px, py = W / 2, H / 2
    lt = get('light')
    c.draw(lt, px - 260 * S, py - 260 * S, mode='add', alpha=0.16, scale=520 / lt.w * S)

    sh, sl, bt, pl = get('shadow'), get('slime'), get('bat'), get('player')
    enemies = []
    for _ in range(22):
        a = rnd.uniform(0, math.pi * 2)
        d = rnd.uniform(140, 330)
        enemies.append(('slime' if rnd.random() < 0.6 else 'bat', px + math.cos(a) * d * S * 2 * 0.5, py + math.sin(a) * d * S * 2 * 0.5))
    for kind, x, y in sorted(enemies, key=lambda e: e[2]):
        spr = sl if kind == 'slime' else bt
        c.draw(sh, x - sh.w * S / 2, y + spr.h * S * 0.32, alpha=0.8, scale=S)
        c.draw(spr, x - spr.w * S / 2, y - spr.h * S / 2, scale=S)

    c.draw(sh, px - sh.w * S / 2, py + pl.h * S * 0.38, scale=S)
    c.draw(pl, px - pl.w * S / 2, py - pl.h * S / 2, scale=S)
    core = tinted(get('player_core'), rgb('fire'))
    c.draw(core, px - core.w * S / 2, py + 4 * S, mode='add', scale=S)

    # 火球 + 拖尾 + 一次爆炸
    gl, ob, rg, em = get('glow'), get('orb'), get('ring'), get('ember')
    fire, fcore = rgb('fire'), rgb('fireCore')
    gl_fire = tinted(gl, fire)
    for (fx, fy, ang) in ((px + 70, py - 60, -0.7), (px - 50, py + 80, 2.2)):
        for k in range(6):
            tx, ty = fx - math.cos(ang) * k * 7, fy - math.sin(ang) * k * 7
            c.draw(tinted(em, fire), tx - 4, ty - 4, mode='add', alpha=0.8 - k * 0.12, scale=0.6)
        c.draw(gl_fire, fx - 24, fy - 24, mode='add', alpha=0.9, scale=48 / gl.w)
        c.draw(tinted(ob, fcore), fx - 8, fy - 8, mode='add', scale=0.5)
    ex, ey = px + 110, py - 130
    c.draw(gl_fire, ex - 45, ey - 45, mode='add', alpha=0.8, scale=90 / gl.w)
    c.draw(tinted(rg, fire), ex - 40, ey - 40, mode='add', alpha=0.9, scale=80 / rg.w)
    sp = get('spark')
    for k in range(7):
        a = k / 7 * math.pi * 2 + 0.3
        c.draw(tinted(sp, fcore), ex + math.cos(a) * 34 - 6, ey + math.sin(a) * 34 - 2, mode='add', scale=0.45)

    gm = get('gem')
    for _ in range(9):
        gx, gy = px + rnd.uniform(-150, 150), py + rnd.uniform(-260, 260)
        c.draw(gm, gx, gy, scale=S)

    vg = get('vignette')
    c.draw(vg, 0, 0, mode='multiply_dark', scale=W / vg.w)

    c.save_opaque(os.path.join(OUT_DIR, 'mock.png'), rgb('void'))


def main(args):
    os.makedirs(SPRITE_DIR, exist_ok=True)
    os.makedirs(OUT_DIR, exist_ok=True)
    only_mock = '--mock' in args
    names = [a for a in args if not a.startswith('--')] or (list(SPRITES) if not only_mock else [])
    cache = {}
    for n in names:
        img = SPRITES[n]()
        img.save(os.path.join(SPRITE_DIR, n + '.png'))
        cache[n] = img
        print('sprite', n, img.w, 'x', img.h)
    write_palette_js()
    if only_mock or not [a for a in args if not a.startswith('--')]:
        mock(cache)
        print('mock -> tools/art/out/mock.png')


if __name__ == '__main__':
    main(sys.argv[1:])
