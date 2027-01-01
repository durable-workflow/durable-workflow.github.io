#!/bin/sh

set -eu

GO_BIN="${GO_BIN:-go}"
COMPOSER_BIN="${COMPOSER_BIN:-composer}"
PIP_BIN="${PIP_BIN:-pip}"
CARGO_BIN="${CARGO_BIN:-cargo}"
NPM_BIN="${NPM_BIN:-npm}"

usage() {
    echo "Usage: install-sdk.sh <go|php|python|rust|typescript|workflow|waterline>" >&2
    exit 64
}

target="${1:-}"
test -n "$target" || usage
test "$#" -eq 1 || usage

case "$target" in
    go)
        exec "$GO_BIN" get 'go.durable-workflow.com/sdk@v1'
        ;;
    php)
        exec "$COMPOSER_BIN" require 'durable-workflow/sdk:^3.9'
        ;;
    workflow)
        exec "$COMPOSER_BIN" require 'durable-workflow/workflow:^2.0'
        ;;
    waterline)
        exec "$COMPOSER_BIN" require 'durable-workflow/waterline:^2.0'
        ;;
    python)
        extras="${DURABLE_WORKFLOW_PYTHON_EXTRAS:-}"
        if test -n "$extras" && ! printf '%s' "$extras" | grep -Eq '^[A-Za-z0-9_-]+(,[A-Za-z0-9_-]+)*$'; then
            echo 'DURABLE_WORKFLOW_PYTHON_EXTRAS must be a comma-separated package extra list.' >&2
            exit 64
        fi
        if test -n "$extras"; then
            exec "$PIP_BIN" install "durable-workflow[$extras]>=2,<3"
        fi
        exec "$PIP_BIN" install 'durable-workflow>=2,<3'
        ;;
    rust)
        exec "$CARGO_BIN" add 'durable-workflow@6'
        ;;
    typescript)
        exec "$NPM_BIN" install '@durable-workflow/sdk@^0.14'
        ;;
    *)
        usage
        ;;
esac
