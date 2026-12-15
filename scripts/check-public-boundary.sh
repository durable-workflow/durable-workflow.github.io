#!/usr/bin/env bash
set -euo pipefail

script_root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
root="${1:-.}"
cd "$root"

# Exact source from durable-workflow/.github d3b990dac1cb076b88c95e0768cf757f39c3ded2.
# Refuse paths before existing content scans can open a local settings file.
python3 -I -B "$script_root/check-agent-local-settings.py"

status=0

pattern_from_hex() {
  local hex="$1"
  local output=""
  local byte

  while [[ -n "$hex" ]]; do
    byte="${hex:0:2}"
    hex="${hex:2}"
    output+=$(printf '%b' "\\x$byte")
  done

  printf '%s' "$output"
}

file_patterns=(
  "$(pattern_from_hex 7a6f72706f726174696f6e2f)"
  "$(pattern_from_hex 2f686f6d652f7673636f6465)"
  "$(pattern_from_hex 2f686f6d652f6c61622f776f726b73706163652d6871)"
  "$(pattern_from_hex 5b63726f73732d7265706f2066726f6d20)"
)

metadata_patterns=(
  "${file_patterns[@]}"
  "$(pattern_from_hex 4c6f6f702d49443a)"
  "$(pattern_from_hex 2e746d702f6c6f6f70732f)"
  "$(pattern_from_hex 6c6f6f702d72756e6e6572)"
  "$(pattern_from_hex 4064757261626c652d776f726b666c6f772e6c6f63616c)"
)

contract_issue_ref_pattern='(^|[^[:alnum:]_/-])(#[0-9]+|issue[[:space:]:#_-]*[0-9]+|gh-[0-9]+)([^[:alnum:]_/-]|$)'

pathspec=(
  .
  ':!.git'
  ':!vendor'
  ':!node_modules'
  ':!build'
  ':!dist'
  ':!coverage'
  ':!storage'
  ':!bootstrap/cache'
  ':!public/build'
  ':!var'
)

for pattern in "${file_patterns[@]}"; do
  while IFS=: read -r file line _; do
    [[ -n "${file:-}" ]] || continue
    printf 'public-boundary: forbidden file content at %s:%s\n' "$file" "$line" >&2
    status=1
  done < <(git grep -n -I -F -e "$pattern" -- "${pathspec[@]}" || true)
done

mapfile -t contract_files < <(git ls-files -- 'scripts/*contract*.json')

if [[ ${#contract_files[@]} -gt 0 ]]; then
  while IFS=: read -r file line _; do
    [[ -n "${file:-}" ]] || continue
    printf 'public-boundary: forbidden private-tracker issue reference at %s:%s\n' "$file" "$line" >&2
    status=1
  done < <(git grep -n -I -E -i -e "$contract_issue_ref_pattern" -- "${contract_files[@]}" || true)
fi

# --- CI image registry guard (begin) ---------------------------------------
# Our CI and automation pull Durable Workflow images from GHCR
# (ghcr.io/durable-workflow/<name>), so Docker Hub pull counts reflect outside
# users and CI is not rate-limited. Docker Hub stays the documented public
# address. Any Docker Hub reference to an image GHCR also publishes fails here
# unless its file is allow-listed below: release push and Docker Hub
# verification paths, and reader-facing files that CI overrides through an
# image variable. Waterline is not on GHCR yet, so it is not matched.
dockerhub_ci_image='(^|[^A-Za-z0-9._/])((docker|index\.docker|registry-1\.docker)\.io/)?durableworkflow/(server|sample-app-devcontainer)([^A-Za-z0-9_-]|$)'
dockerhub_ci_scope=(
  .github
  scripts
  tests/kubernetes-workers
  ':(glob)**/*compose*.yml'
  ':(glob)**/*compose*.yaml'
  ':(glob)**/Dockerfile*'
  ':(exclude,glob)**/*.md'
)
dockerhub_ci_allow=(
  # Reader-facing: renders the public Docker Hub image names in the docs.
  ':!scripts/public-artifact-versions.js'
)
while IFS=: read -r file line _; do
  [[ -n "${file:-}" ]] || continue
  printf 'public-boundary: CI pulls Durable Workflow images from ghcr.io/durable-workflow, not Docker Hub, at %s:%s\n' "$file" "$line" >&2
  status=1
done < <(git grep -n -I -E -e "$dockerhub_ci_image" -- "${dockerhub_ci_scope[@]}" "${dockerhub_ci_allow[@]}" || true)
# --- CI image registry guard (end) -----------------------------------------

if [[ -n "${PUBLIC_BOUNDARY_GIT_RANGE:-}" ]]; then
  read -r -a rev_args <<< "$PUBLIC_BOUNDARY_GIT_RANGE"
else
  rev_args=(-1 HEAD)
fi

if mapfile -t commits < <(git rev-list "${rev_args[@]}" 2>/dev/null); then
  for commit in "${commits[@]}"; do
    metadata="$(git show -s --format='%an <%ae>%n%s%n%b' "$commit")"

    for pattern in "${metadata_patterns[@]}"; do
      if grep -Fq -- "$pattern" <<< "$metadata"; then
        printf 'public-boundary: forbidden commit metadata at %s\n' "${commit:0:12}" >&2
        status=1
        break
      fi
    done
  done
else
  printf 'public-boundary: unable to inspect commit metadata range: %s\n' "${PUBLIC_BOUNDARY_GIT_RANGE:-HEAD}" >&2
  status=1
fi

exit "$status"
