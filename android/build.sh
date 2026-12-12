#!/bin/sh
# 打包元素风暴 APK 到 $1（默认 dist/），不用 Gradle：外壳只有一个 Activity，aapt2 + javac + d8 + apksigner 就够了。
# 在仓库根目录运行。需要 ANDROID_HOME（build-tools + 一个 platform）和 JDK。GitHub Actions 的 ubuntu-latest 自带。
# 网页游戏（www/）原样打进 assets/www，由 MainActivity 离线加载。
#
# 签名：ELEMENTSTORM_KEYSTORE（PKCS12 文件）、ELEMENTSTORM_KEYSTORE_PASS、ELEMENTSTORM_KEY_ALIAS（默认 elementstorm）。
# 没有时用临时密钥签名（这样的 APK 不能覆盖安装正式密钥签名的版本）。
set -eu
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
echo "build-tools $BT, platform $JAR, version $ver ($code)"

# 网页游戏 → assets/www（测试工具不打进去）
mkdir -p "$work/assets"
cp -r www "$work/assets/www"

"$BT/aapt2" compile --dir "$src/res" -o "$work/res.zip"
"$BT/aapt2" link -o "$work/base.apk" -I "$JAR" --manifest "$src/AndroidManifest.xml" \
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
name=ElementStorm-$ver.apk
ELEMENTSTORM_KEYSTORE_PASS=$pass "$BT/apksigner" sign --ks "$ks" --ks-type PKCS12 \
	--ks-pass env:ELEMENTSTORM_KEYSTORE_PASS --ks-key-alias "$alias" --out "$out/$name" "$work/aligned.apk"
rm -f "$out/$name.idsig"
"$BT/apksigner" verify --print-certs "$out/$name" | grep -E 'certificate (DN|SHA-256)' || true
ls -la "$out/$name"
