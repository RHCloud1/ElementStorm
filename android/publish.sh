#!/bin/sh
# 把打好的两个包发到 GitHub Release（android.yml 用）。发之前先对标签，标签和这次打包的提交对不上就停，什么都不写（T-149）。
# 用法：publish.sh check <版本> <提交>         只看能不能发（打包之前先跑，省得测完打完才发现版本号用过了）
#       publish.sh release <版本> <提交> <包目录>  真的发
#       publish.sh summary <版本> <提交> <包目录>  只写构建摘要：版本、来源提交、文件名和 SHA-256
# 环境：REPLACE=true 才允许覆盖同一个提交的旧包；PRERELEASE=true 预发布；NOTES 说明文字；GH_TOKEN
# 退出码：3 查不到远端标签（网络 / 权限）  4 版本号已经指着别的提交  5 查不到发布状态（网络 / 权限）  6 创建失败  7 发完标签不对  8 已发过、没允许覆盖  9 有发布没标签  10 包不全
# 标签一律只读：不移动、不删除。要换提交就换版本号。
set -eu
mode=$1 ver=$2 sha=$3 dir=${4:-}
say() { echo "$*" >&2; }
die() { code=$1; shift; say "::error::$*"; exit "$code"; }

# 标签指着哪个提交：附注标签取它包着的那个提交；没有标签 = 空
tag_commit() {
	refs=$(git ls-remote --tags origin "refs/tags/$ver" "refs/tags/$ver^{}") || return 1
	c=$(printf '%s\n' "$refs" | awk '$2 ~ /\^\{\}$/ {print $1}')
	[ -n "$c" ] || c=$(printf '%s\n' "$refs" | awk 'NF {print $1; exit}')
	printf '%s' "$c"
}

files() { n=${ver#v}; for f in "$dir/ElementStorm-$n.apk" "$dir/ElementStorm-$n-test.apk"; do [ -s "$f" ] || die 10 "少了 $f，没有发布"; printf '%s\n' "$f"; done; }

summary() {
	list=$(files)
	{
		echo "### 元素风暴 $ver"
		echo
		echo "- 来源提交：$sha"
		[ -z "${GITHUB_RUN_ID:-}" ] || echo "- 构建：$GITHUB_RUN_ID"
		echo
		echo "| 文件 | SHA-256 |"
		echo "|---|---|"
		printf '%s\n' "$list" | while IFS= read -r f; do echo "| $(basename "$f") | \`$(sha256sum "$f" | cut -d' ' -f1)\` |"; done
	} | tee -a "${GITHUB_STEP_SUMMARY:-/dev/null}"
}

# 结果放在 state：new 没发过 / same 同一个提交发过
look() {
	tag=$(tag_commit) || die 3 "查不到远端标签（网络或权限），没有发布。这不代表 $ver 没发过，稍后重试"
	[ -z "$tag" ] || [ "$tag" = "$sha" ] || die 4 "$ver 已经指着别的提交，没有发布。标签 $tag，这次打包 $sha。换一个版本号"
	err=$(mktemp)
	if gh release view "$ver" --json tagName >/dev/null 2>"$err"; then
		[ -n "$tag" ] || die 9 "$ver 有发布但没有标签（可能是草稿），没有动它，请先人工看一下"
		state=same
	elif grep -qi 'release not found' "$err"; then state=new
	else die 5 "查不到 $ver 的发布状态（网络或权限），没有发布：$(tr '\n' ' ' < "$err")"
	fi
	rm -f "$err"
	[ $state = new ] || [ "${REPLACE:-false}" = true ] || die 8 "$ver 已经用同一个提交（$sha）发过，没有覆盖。确实要换掉旧包，重跑时勾上 replace"
}

case $mode in
check) look; say "$ver 可以发：$state，提交 $sha" ;;
summary) summary ;;
release)
	files >/dev/null
	look
	n=${ver#v}; a=$dir/ElementStorm-$n.apk; b=$dir/ElementStorm-$n-test.apk
	if [ $state = same ]; then
		gh release upload "$ver" "$a" "$b" --clobber || die 6 "覆盖 $ver 的包失败，旧包可能已经少了，请看发布页"
	else
		pre=''; [ "${PRERELEASE:-false}" != true ] || pre=--prerelease
		# 标签已经先打好（同一个提交）就用它；没有就让它建在这次打包的提交上，不能落到默认分支
		# shellcheck disable=SC2086
		gh release create "$ver" "$a" "$b" $pre --target "$sha" --title "元素风暴 $ver" --notes "${NOTES:-}" || die 6 "创建 $ver 失败，没有去覆盖任何已有的包。先看发布页是不是建了一半，再决定重试"
	fi
	now=$(tag_commit) || die 3 "包传上去了，但查不到远端标签，请人工核对 $ver 是不是指着 $sha"
	[ "$now" = "$sha" ] || die 7 "发完核对：$ver 指着 ${now:-（没有标签）}，不是这次打包的 $sha。标签没有动，请人工处理"
	say "$ver 已发布（$state），标签 = $sha" ;;
*) die 2 "不认识的用法 $mode" ;;
esac
