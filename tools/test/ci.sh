#!/bin/sh
# GitHub Actions 里跑的检查（12-13：测试机过期了，改在构建前由 CI 跑）。在仓库根目录运行。
#   1) 所有游戏 JS 做语法检查（node --check，按 ES 模块）
#   2) 起静态服务，无头浏览器跑 check-1213 / check-1214 / check-cards / check-forms / check-fusions / smoke，页面报错或断言失败就失败
# 需要：node、playwright（工作流里装）。截图输出到 $1（默认 ci-shots/）。
set -eu
# ONLY="check-tap hud-samples" 只跑列出的浏览器检查（check.yml 手动触发的 only 输入）
out=$(mkdir -p "${1:-ci-shots}" && cd "${1:-ci-shots}" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"; [ -n "${srv:-}" ] && kill "$srv" 2>/dev/null || true' EXIT

echo "== syntax"
fail=0
for f in $(find www/src -name '*.js'); do
	cp "$f" "$tmp/check.mjs"
	node --check "$tmp/check.mjs" 2>"$tmp/err" || { echo "SYNTAX ERROR in $f"; cat "$tmp/err"; fail=1; }
done
[ $fail -eq 0 ] || exit 1
echo "syntax ok"

# 随机源（ES-CORE-01）：游戏代码只能用 core/rng.js 的 rand()（逻辑）/ fxRand()（表现），不能直接写 Math.random
echo "== rng"
if grep -rn "Math\.random" www/src --include='*.js' | grep -v "^www/src/core/rng.js:"; then echo "Math.random outside core/rng.js (use rand / fxRand)"; exit 1; fi
echo "rng ok"

echo "== check-claims"
node tools/test/check-claims.mjs > "$out/check-claims.json"
cat "$out/check-claims.json"
node -e 'const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); if (r.errors.length) process.exit(1);' "$out/check-claims.json"

python3 tools/test/serve.py 8080 www >/dev/null 2>&1 &
srv=$!
sleep 1
url=http://127.0.0.1:8080/

# 输出整体是 JSON 且 errors 为空才算通过
json_ok() {
	node -e 'const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); const e = r.errors || []; if (e.length) { console.error(JSON.stringify(e, null, 1)); process.exit(1); }' "$1"
}

cd tools/test
ALL="check-ice-earth check-slot-busy check-core check-regalia-art check-foes check-foes-2 check-foes-3 check-realm check-realm-drop check-legend-flow check-chain check-gale-owe check-ray-haste check-haste-card check-domain-own check-domain-fx check-release check-watch check-loot check-loot-ten check-bag check-endless-edge check-phone check-dodge check-upgrade check-journey check-duo-art check-tide check-quests check-hub-motion check-runes check-ward check-main-rules check-main-actives check-kite check-hole check-pure-tables check-pull check-tenacity check-frosthole check-blast check-num-cards check-potion check-light-counter check-intel check-farm check-hunt check-loot-fixed check-flame-turn check-stages check-hub check-cloud check-training check-sweep check-build check-meta check-chars chars-measure check-recruit-dialog ui-data-audit check-perf check-endless check-endless-reward check-endless-sync check-chest-resume check-endless-wallet check-result-layout regress-small check-drops check-endless-pressure check-study check-study-traits check-study-page check-energy check-energy-sync check-energy-dialog check-energy-clock check-first-tips check-exp check-elite check-ban check-spec check-active check-metal check-water check-ebb check-flame-near check-econ check-modes hud-samples check-tap check-pause check-draft-diff check-hud-v4 check-fusion-icons check-world-art check-ground check-impact check-impact-elements check-impact-audio check-impact-audio-live check-electric-audio check-restart-listeners vfx-review check-active-awaken element-mul-audit check-void-draft check-calamity check-triad check-encounters check-record check-quality check-trials check-storm check-grow check-mud check-eclipse check-regalia check-vacuum check-land check-vows check-map-events check-seals check-quiz check-quiz-2 check-quiz-hint check-study-gifts check-v3-all check-storm-six check-charms check-book check-skill-affix check-daily check-weekly check-replay check-rival check-golem check-jelly check-moves check-nightmare check-links check-kin check-ward-break check-feats check-atlas check-shift check-hall check-map-notes check-elite-pairs check-go-there check-try-fusion check-why-spread check-how-number check-relic-report check-train-foes check-regen-sign check-flyer-shadow check-slot-hold check-pull-look check-trail-step check-knock-same check-hole-tick check-halo check-fall check-talent-sets check-land-more check-draft-guard check-draft-pool check-tool-touch check-select-ui check-breakout check-single-target check-wind-path check-wind-carry check-magnet check-title check-lab check-terrain check-numbers check-1213 check-1214 check-cards check-forms check-frame check-draft check-ledger check-pressure smoke check-profile check-domain check-domain-runs check-trial-mix check-trial-mix-runs"
# 输出是文字不是 JSON，单独判定；也能用 only="check-fusions" 点名跑
fusions() {
	node check-fusions.mjs "$url" "$out" > "$out/check-fusions.txt"
	cat "$out/check-fusions.txt"
	tail -1 "$out/check-fusions.txt" | grep -qx 'errors \[\]'
}
one() {
	if [ "$1" = check-fusions ]; then fusions; return; fi
	node "$1.mjs" "$url" "$out" > "$out/$1.json" || { cat "$out/$1.json"; return 1; }
	cat "$out/$1.json"
	json_ok "$out/$1.json"
}
# 有一项没过也接着跑完，最后一起报（12-25 以前第一个失败就停，后面的问题要修完再跑一轮才看得到）
bad=""
for t in ${ONLY:-$ALL check-fusions}; do
	echo "== $t"
	one "$t" || { echo "FAILED $t"; bad="$bad $t"; }
done
[ -z "$bad" ] || { echo "FAILED:$bad"; exit 1; }
echo "${ONLY:-ALL CHECKS} PASSED"
