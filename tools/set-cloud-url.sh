#!/bin/sh
# 把账号服务器地址填进一份 www/ 副本（打包、发试玩页时用；别对仓库里的 www/ 跑，仓库是公开的，地址不能提交）
# 用法：set-cloud-url.sh <www 目录> <https://主机[:端口]>
set -eu
f=$1/src/config/cloud.js
printf '%s' "$2" | grep -Eqx 'https://[A-Za-z0-9.-]+(:[0-9]+)?' || { echo "bad cloud url (want https://host[:port], no path)" >&2; exit 1; }
sed -i "s|^export const CLOUD_URL = '';|export const CLOUD_URL = '$2';|" "$f"
grep -qF "export const CLOUD_URL = '$2';" "$f"
