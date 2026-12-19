#!/bin/sh
# Loads every page of the go and typescript Pages builds in headless Chromium
# under their real origins, with the headers zone-rules.json sets on them, and
# fails on any CSP violation, console error or failed request.
#
#   security/browser-headers/sdk-sites/run.sh GO_SITE TS_SITE BEACON_JS OUT_DIR
#
# GO_SITE and TS_SITE are unpacked Pages artifacts. BEACON_JS is a copy of
# https://static.cloudflareinsights.com/beacon.min.js; the browser container
# has no network, so the beacon and its reports are served locally.
set -eu
here=$(cd -- "$(dirname -- "$0")" && pwd)
docs=$(cd -- "$here/../../.." && pwd)
go_site=$(cd -- "$1" && pwd)
ts_site=$(cd -- "$2" && pwd)
beacon=$(cd -- "$(dirname -- "$3")" && pwd)/$(basename -- "$3")
out=$(mkdir -p "$4" && cd -- "$4" && pwd)
image=mcr.microsoft.com/playwright:v1.66.0-noble
deps=$(mktemp -d)
trap 'rm -rf "$deps"' EXIT
docker run --rm --name general-sechdr-deps -u "$(id -u):$(id -g)" -e HOME=/tmp -e PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 \
  -v "$deps:/deps" -w /deps "$image" npm install --no-audit --no-fund --no-save playwright@1.66.0 > /dev/null
docker run --rm --name general-sechdr-browser --network none --cpus 4 --memory 4g --shm-size 1g --init \
  -u "$(id -u):$(id -g)" -e HOME=/tmp \
  -v "$here:/h:ro" -v "$deps:/deps:ro" -v "$go_site:/sites/go:ro" -v "$ts_site:/sites/ts:ro" \
  -v "$beacon:/fixtures/beacon.min.js:ro" -v "$docs:/docs:ro" -v "$out:/out" \
  "$image" /h/entry.sh
