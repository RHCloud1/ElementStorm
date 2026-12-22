#!/usr/bin/env python3
"""电音色素材（ES-AUDIO-06）：从真实放电 / 雷声录音里剪、叠、淡出，生成 www/assets/sfx/electric-*.wav。只用标准库。
用法：python3 -I tools/audio/electric_clips.py <放原始录音的目录> <输出目录>
原始录音（都标 CC0 1.0，不进仓库）：
  zap / hiss / arc.wav  archive.org/details/SSE_Library_ELECTRICITY（USC Cinema / Sunset Editorial）
      = ELECZap_Machine made electrical lightning explosions / ELECSprk_Huge hissing electric sparks nearby / ELECArc_Electrical arcing and sparking
  clap.wav              archive.org/details/SSE_Library_WEATHER = THUN_Thunder claps with long ring out; variation
  oga.wav               opengameart.org/content/electricity-sound-effects-0 = spark.wav（小特斯拉线圈）
"""
import array, json, math, struct, sys
SR = 48000

def load(p):
    b = open(p, 'rb').read(); i = 12; fmt = None
    while i < len(b) - 8:
        t = b[i:i + 4]; n = struct.unpack('<I', b[i + 4:i + 8])[0]
        if t == b'fmt ': fmt = struct.unpack('<HHIIHH', b[i + 8:i + 24])
        if t == b'data': d = b[i + 8:i + 8 + n]; break
        i += 8 + n + (n & 1)
    ch, sr, bits = fmt[1], fmt[2], fmt[5]; k = bits // 8 * ch
    x = [int.from_bytes(d[j:j + bits // 8], 'little', signed=True) / 2 ** (bits - 1) for j in range(0, len(d) - k + 1, k)]
    return sr, x

def cut(src, at, dur, tau, hp, rate=1.0):
    """从 at 秒附近的起音处剪 dur 秒：高通 hp（去掉像鼓的低频）、指数淡出 tau、归一化"""
    sr, x = src; i0 = int(at * sr); win = x[i0:i0 + int(0.25 * sr)]
    pk = max(abs(v) for v in win); on = i0 + next(i for i, v in enumerate(win) if abs(v) > 0.3 * pk) - int(0.0015 * sr)
    step = sr / SR * rate; out = []
    for j in range(int(dur * SR)):
        p = max(0, on) + j * step; q = int(p)
        if q + 1 >= len(x): break
        out.append(x[q] + (x[q + 1] - x[q]) * (p - q))
    w = 2 * math.pi * hp / SR; al = math.sin(w) / 1.414; c = math.cos(w); a0 = 1 + al
    b0, b1, a1, a2 = (1 + c) / 2 / a0, -(1 + c) / a0, -2 * c / a0, (1 - al) / a0
    for _ in range(2):
        x1 = x2 = y1 = y2 = 0.0
        for j, v in enumerate(out):
            y = b0 * v + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2
            x2, x1, y2, y1 = x1, v, y1, y; out[j] = y
    n = len(out)
    out = [v * math.exp(-j / (tau * SR)) * min(1, j / 48) * min(1, (n - 1 - j) / (0.02 * SR)) for j, v in enumerate(out)]
    pk = max(map(abs, out)); return [v / pk for v in out]

def mix(*parts):
    out = [0.0] * max(int(t * SR) + len(x) for t, _, x in parts)
    for t, g, x in parts:
        o = int(t * SR)
        for j, v in enumerate(x): out[o + j] += v * g
    out = [math.tanh(v * 1.1) for v in out]; pk = max(map(abs, out)); return [v / pk * 0.95 for v in out]

def main(src, dst, every=''):
    R = {n: load(f'{src}/{n}.wav') for n in ('zap', 'hiss', 'arc', 'clap', 'oga')}
    spark = lambda hp=500, rate=1.0, dur=0.12, tau=0.03: cut(R['oga'], 0.12, dur, tau, hp, rate)
    Z = [(0.0, 1.0), (6.95, 1.0), (0.0, 1.13)]; A = [(11.5, 1.0), (16.7, 1.0), (26.15, 1.0)]; RS = [(0.047, 0.081), (0.062, 0.09), (0.038, 0.105)]
    sets = {}
    for i in range(3):
        (zt, zr), (at, ar), (r1, r2) = Z[i], A[i], RS[i]
        sets.setdefault('D', {}).setdefault('zap', []).append(mix((0, 0.9, spark(400, 1 + 0.07 * i)), (0, 0.8, cut(R['zap'], zt, 0.45, 0.12, 260, zr)), (0.004, 0.4, cut(R['hiss'], 0.1, 0.28, 0.08, 900, zr)), (r1, 0.45, spark(600, 1.15))))
        sets.setdefault('E', {}).setdefault('zap', []).append(mix((0, 1.0, spark(500, 1 + 0.07 * i)), (0.003, 0.7, cut(R['arc'], at, 0.32, 0.1, 500, ar)), (r1, 0.6, spark(700, 1.2)), (r2, 0.4, spark(700, 0.9))))
        sets.setdefault('F', {}).setdefault('zap', []).append(mix((0, 1.0, spark(400, 1 + 0.07 * i)), (0, 0.8, cut(R['clap'], 0.1 , 0.55, 0.15, 320, 1 + 0.09 * i))))
        for s in 'DEF':
            sets[s].setdefault('arc', []).append(spark(900, [0.92, 1.08, 1.25][i], 0.07, 0.014) if s != 'E' else mix((0, 0.6, spark(900, 1.1, 0.06, 0.012)), (0, 0.6, cut(R['arc'], at, 0.08, 0.025, 1200))))
        if i < 2:
            crack = [(0, 1.0, spark(300, 0.9)), (r1, 0.7, spark(400, 1.1)), (r2, 0.55, spark(400, 0.8))]
            sets['D'].setdefault('thunder', []).append(mix(*crack, (0, 0.9, cut(R['zap'], zt, 1.0, 0.24, 140)), (0.03, 0.55, cut(R['clap'], 0.1, 1.9, 0.5, 70, 1 - 0.08 * i))))
            sets['E'].setdefault('thunder', []).append(mix(*crack, (0, 0.8, cut(R['arc'], at, 0.6, 0.2, 350)), (0.02, 0.6, cut(R['zap'], zt, 0.8, 0.2, 180))))
            sets['F'].setdefault('thunder', []).append(mix(*crack, (0, 1.0, cut(R['clap'], 0.1, 2.4, 0.7, 60, 1 - 0.08 * i))))
    # 负责人 12-23 选定：出手 / 小火花用 D 劈裂，落雷用 F 炸雷。第三个参数写 all 时三套全部输出（试听用）
    if every != 'all': sets = {'D': {'zap': sets['D']['zap'], 'arc': sets['D']['arc'], 'thunder': sets['F']['thunder']}}
    want = {'zap': 0.010, 'arc': 0.0011, 'thunder': 0.024}  # 目标响度（能量，经过 0.6 总音量）
    man = {}
    for s, kinds in sets.items():
        for k, clips in kinds.items():
            for i, x in enumerate(clips):
                f = f'electric-{s}-{k}{i}.wav'; d = array.array('h', (int(v * 32767) for v in x)).tobytes()
                open(f'{dst}/{f}', 'wb').write(b'RIFF' + struct.pack('<I', 36 + len(d)) + b'WAVEfmt ' + struct.pack('<IHHIIHH', 16, 1, 1, SR, SR * 2, 2, 16) + b'data' + struct.pack('<I', len(d)) + d)
                e = math.sqrt(sum(v * v for v in x) / SR); man.setdefault(s, {}).setdefault(k, []).append([f, round(want[k] / e / 0.6, 3)])
                lo = cut((SR, x), 0, len(x) / SR, 9, 2000); print(f, f'{len(x) / SR:.2f}s {len(d) // 1024}K vol {man[s][k][-1][1]}')
    print(json.dumps(man))

main(*sys.argv[1:])
