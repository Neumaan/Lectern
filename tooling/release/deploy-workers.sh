#!/usr/bin/env bash
set -euo pipefail

: "${RELEASE_IDENTITY:?Expected the admitted staging revision}"
mode=()
case ${1:-} in
  --dry-run) mode=(--dry-run) ;;
  '') : "${CLOUDFLARE_API_TOKEN:?Expected a staging Workers token}" ;;
  *) printf '%s\n' 'Use --dry-run for a local packaging check.' >&2; exit 2 ;;
esac
deploy() {
  local app=$1 config=$2 flags
  shift 2
  flags=$(node tooling/staging/definitions.ts deploy-args "$app")
  local flags_array=()
  if [[ -n $flags ]]; then read -r -a flags_array <<< "$flags"; fi
  pnpm staging:wrangler deploy --config "$config" "${flags_array[@]}" "$@" "${mode[@]}"
}

deploy site apps/site/wrangler.jsonc --tag "$RELEASE_IDENTITY"
deploy workspace apps/web/wrangler.jsonc --tag "$RELEASE_IDENTITY"
deploy keepAwake apps/site/src/keep-awake/wrangler.jsonc
