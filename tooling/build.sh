#!/bin/sh
set -eu
cd "$(dirname "$0")"
npm ci --ignore-scripts
for module in tags crop; do
  node_modules/.bin/esbuild "$module.js" --bundle --platform=browser --minify --format=esm --outfile="../public/vendor/$module.js"
done
find node_modules -iname 'license*' -not -path '*/esbuild/*' -type f | sort | while read -r license; do
  echo "$license"
  cat "$license"
  echo
done > ../public/vendor/licenses.txt
