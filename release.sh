#!/bin/sh
# 发布新版本：统一改版本号，提交并推送。手机上的网页会在 30 分钟内（或下次打开时）自动换成新版本。
set -e
cd "$(dirname "$0")"
V=$(date +%Y%m%d%H%M)
sed -i '' -E "s/window\.APP_VERSION = \"[^\"]*\"/window.APP_VERSION = \"$V\"/; s/\.js\?v=[^\"]*\"/.js?v=$V\"/g" index.html
printf '{"v":"%s"}\n' "$V" > version.json
git add -A index.html app.js lunar.js sun.js icon.png version.json release.sh
git commit -m "${1:-发布 $V}"
git push
echo "已发布版本 $V"
