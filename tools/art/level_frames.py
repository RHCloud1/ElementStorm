"""等级色外框（T-099）：从现有 hud 框的 SVG 换色生成，只用标准库。在仓库根目录跑：python tools/art/level_frames.py
颜色和 www/src/config/game.js 的 LEVEL_COLORS / FUSED_COLOR 一致；外描边加粗，缩到 25 像素宽也看得清。"""
import pathlib, re
D = pathlib.Path('www/assets/hud')
LEVEL = [0xe8e6f0, 0x3ee07a, 0x3a86ff, 0xa45cff, 0xff9a2e]
RED = 0xff3b3b

def mix(a, b, t):
    return '#' + ''.join('%02x' % round((a >> s & 255) + ((b >> s & 255) - (a >> s & 255)) * t) for s in (16, 8, 0))

def recolor(name, c, out):
    s = (D / f'{name}.svg').read_text()
    stops = f'<stop offset="0" stop-color="{mix(c, 0xffffff, .55)}"/><stop offset="0.36" stop-color="{mix(c, 0xffffff, .08)}"/><stop offset="0.75" stop-color="{mix(c, 0, .22)}"/><stop offset="1" stop-color="{mix(c, 0xffffff, .3)}"/>'
    s = re.sub(r'(<linearGradient [^>]*>).*?(</linearGradient>)', lambda m: m[1] + stops + m[2], s)
    s = s.replace('stroke-width="10"', 'stroke-width="13"').replace('stroke-width="5"', 'stroke-width="8"')  # 方框
    s = s.replace('stroke-width="9"', 'stroke-width="11"').replace('stroke-width="4"/>', 'stroke-width="6"/>').replace('stroke-width="2.2"', 'stroke-width="4"') if name == 'frame-starter' else s
    (D / f'{out}.svg').write_text(s)

for i, c in enumerate(LEVEL, 1):
    recolor('frame-max' if i == 5 else 'frame-normal', c, f'frame-lv{i}')
    recolor('frame-starter', c, f'frame-starter-lv{i}')
for n in ('fusion', 'special', 'active'):
    recolor(f'frame-{n}', RED, f'frame-{n}-red')
