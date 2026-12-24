#!/usr/bin/env bash
# 建置 GitHub Pages 備用版（純靜態網頁，資料連到 Vercel 上的 API），輸出到 out/。
# 在暫存目錄裡建置，因為要先拿掉靜態網站不支援的部分（API、proxy、動態路徑）。
set -euo pipefail
cd "$(dirname "$0")/.."
root=$PWD
work=$(mktemp -d "$root/.pages-build.XXXXXX")
trap 'rm -rf "$work"' EXIT

cp -R src public package.json tsconfig.json next.config.ts "$work/"
ln -s "$root/node_modules" "$work/node_modules"
cd "$work"
rm -rf src/app/api src/proxy.ts "src/app/questions/[id]"

export PAGES_BASE_PATH=${PAGES_BASE_PATH:-/joshuawatch}
export NEXT_PUBLIC_API_BASE=${NEXT_PUBLIC_API_BASE:-https://joshuawatch.vercel.app}
npx next build

rm -rf "$root/out"
mv out "$root/out"
