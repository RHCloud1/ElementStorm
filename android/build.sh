#!/bin/sh
# 打包元素风暴 APK 到 $1（默认 dist/），不用 Gradle：外壳只有一个 Activity，aapt2 + javac + d8 + apksigner 就够了。
# 在仓库根目录运行。需要 ANDROID_HOME（build-tools + 一个 platform）和 JDK。GitHub Actions 的 ubuntu-latest 自带。
# 网页游戏（www/）原样打进 assets/www，由 MainActivity 离线加载。
#
# 签名：ELEMENTSTORM_KEYSTORE（PKCS12 文件）、ELEMENTSTORM_KEYSTORE_PASS、ELEMENTSTORM_KEY_ALIAS（默认 elementstorm）。
# 没有时用临时密钥签名（这样的 APK 不能覆盖安装正式密钥签名的版本）。
#
# VARIANT（用户 12-13：每次构建都出两版）：
#   normal（默认）→ ElementStorm-<ver>.apk，正式版：测试技能面板关掉（DEBUG_PANEL = false）
#   test          → ElementStorm-<ver>-test.apk，测试版：技能面板打开（随便选技能），
#                   包名 cc.rhcloud.elementstorm.test、桌面名"元素风暴测试"，可以和正式版同时装在一台手机上（存档各自独立）
#
# CLOUD_URL：账号服务器地址（ES-CLOUD-01），填进 config/cloud.js。没给 = 这个包没有登录功能
set -eu
variant=${VARIANT:-normal}
out=$(mkdir -p "${1:-dist}" && cd "${1:-dist}" && pwd)
ver=${VERSION:-0.1.0}
ver=${ver#v}
code=${VERSION_CODE:-1}
src=android
BT=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
PLATFORM=${ANDROID_PLATFORM:-}
if [ -z "$PLATFORM" ]; then
	PLATFORM=$(ls -d "$ANDROID_HOME"/platforms/android-* | grep -E '/android-[0-9]+$' | sort -V | tail -1)
	[ -d "$ANDROID_HOME/platforms/android-35" ] && PLATFORM=$ANDROID_HOME/platforms/android-35
fi
JAR=$PLATFORM/android.jar
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
echo "build-tools $BT, platform $JAR, version $ver ($code), variant $variant"

# 网页游戏 → assets/www（测试工具不打进去）
mkdir -p "$work/assets"
cp -r www "$work/assets/www"
cp -r "$src/res" "$work/res"
cfg=$work/assets/www/src/config/game.js
case $variant in
normal)
	sed -i 's/^export const DEBUG_PANEL = true;/export const DEBUG_PANEL = false;/' "$cfg"
	grep -q '^export const DEBUG_PANEL = false;' "$cfg"
	rename="" suffix=""
	;;
test)
	sed -i 's/^export const DEBUG_PANEL = false;/export const DEBUG_PANEL = true;/' "$cfg"
	grep -q '^export const DEBUG_PANEL = true;' "$cfg"
	sed -i 's|<string name="app_name">[^<]*</string>|<string name="app_name">元素风暴测试</string>|' "$work/res/values/strings.xml"
	rename="--rename-manifest-package cc.rhcloud.elementstorm.test" suffix="-test"
	;;
*) echo "unknown VARIANT $variant" >&2; exit 1 ;;
esac
if [ -n "${CLOUD_URL:-}" ]; then
	tools/set-cloud-url.sh "$work/assets/www" "$CLOUD_URL"
else
	echo "WARNING: no CLOUD_URL, this APK has no accounts"
fi

"$BT/aapt2" compile --dir "$work/res" -o "$work/res.zip"
# shellcheck disable=SC2086
"$BT/aapt2" link -o "$work/base.apk" -I "$JAR" --manifest "$src/AndroidManifest.xml" $rename \
	--java "$work/gen" --min-sdk-version 24 --target-sdk-version 35 \
	--version-code "$code" --version-name "$ver" -A "$work/assets" "$work/res.zip"

mkdir -p "$work/classes" "$work/dex"
javac -encoding UTF-8 -source 8 -target 8 -bootclasspath "$JAR:$BT/core-lambda-stubs.jar" -Xlint:-options \
	-d "$work/classes" $(find "$src/src" "$work/gen" -name '*.java')
"$BT/d8" --release --min-api 24 --lib "$JAR" --output "$work/dex" $(find "$work/classes" -name '*.class')

cp "$work/base.apk" "$work/unsigned.apk"
(cd "$work/dex" && zip -q "$work/unsigned.apk" classes.dex)
"$BT/zipalign" -p -f 4 "$work/unsigned.apk" "$work/aligned.apk"

ks=${ELEMENTSTORM_KEYSTORE:-}
pass=${ELEMENTSTORM_KEYSTORE_PASS:-}
alias=${ELEMENTSTORM_KEY_ALIAS:-elementstorm}
if [ -z "$ks" ]; then
	echo "WARNING: no ELEMENTSTORM_KEYSTORE, signing with a throwaway key"
	ks=$work/throwaway.p12
	pass=throwaway
	keytool -genkeypair -keystore "$ks" -storetype PKCS12 -storepass "$pass" -alias "$alias" \
		-keyalg RSA -keysize 2048 -validity 3650 -dname CN=throwaway >/dev/null 2>&1
fi
name=ElementStorm-$ver$suffix.apk
ELEMENTSTORM_KEYSTORE_PASS=$pass "$BT/apksigner" sign --ks "$ks" --ks-type PKCS12 \
	--ks-pass env:ELEMENTSTORM_KEYSTORE_PASS --ks-key-alias "$alias" --out "$out/$name" "$work/aligned.apk"
rm -f "$out/$name.idsig"
"$BT/apksigner" verify --print-certs "$out/$name" | grep -E 'certificate (DN|SHA-256)' || true
ls -la "$out/$name"
