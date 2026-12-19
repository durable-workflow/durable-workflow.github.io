#!/bin/sh
# Runs inside the Playwright container; see run.sh.
set -e
cd /h
rules=/docs/security/browser-headers/zone-rules.json
script=/docs/scripts/docs-security-headers.js
node server.cjs go.durable-workflow.com /sites/go 8101 "$rules" "$script" &
node server.cjs typescript.durable-workflow.com /sites/ts 8102 "$rules" "$script" &
sleep 1
NODE_PATH=/deps/node_modules timeout 900 node browser.cjs /out/result.json
