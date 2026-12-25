#!/usr/bin/env python3
"""把 ci.sh 里的全部检查按用时分成几组并行跑（check.yml 的 plan 任务用）。
用法：plan.py [组数] → 一行 JSON：[{"n": 1, "tests": "check-a check-b"}, …]。用时（秒）在 times.json，没写的按 60 秒算；新脚本不写也能跑。"""
import json, os, re, sys

here = os.path.dirname(os.path.abspath(__file__))
parts = int(sys.argv[1]) if len(sys.argv) > 1 else 13
names = re.search(r'^ALL="([^"]*)"', open(os.path.join(here, 'ci.sh'), encoding='utf-8').read(), re.M).group(1).split() + ['check-fusions']
assert len(names) == len(set(names)), 'ci.sh ALL 里有重复的检查'
times = json.load(open(os.path.join(here, 'times.json'), encoding='utf-8'))
bins = [[0, []] for _ in range(parts)]
for t in sorted(names, key=lambda x: -times.get(x, 60)):  # 最长的先放，每次放进当前最短的一组
    b = min(bins, key=lambda x: x[0])
    b[0] += times.get(t, 60)
    b[1].append(t)
print(json.dumps([{'n': i + 1, 'tests': ' '.join(b[1])} for i, b in enumerate(bins) if b[1]]))
