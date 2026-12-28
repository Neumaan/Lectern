#!/usr/bin/env bash
set -euo pipefail

baseline=docs/api/openapi-internal-baseline.json
scratch=$(mktemp -d)
trap 'rm -f "$scratch/oasdiff.tar.gz" "$scratch/oasdiff" "$scratch/baseline.json"; rmdir "$scratch"' EXIT

if [[ $# -gt 0 ]]; then
  if [[ ! $1 =~ ^([0-9a-f]{40}|[0-9a-f]{64})$ ]]; then
    printf '%s\n' 'Supply a full OpenAPI baseline revision.' >&2
    exit 2
  fi
  base=$1
  if ! git cat-file -e "$base:$baseline"; then
    # The first promotion predates the reviewed contract in main's history.
    base=4f3afaf59bb045b027e6784093179b9eb44e6cfbe2055afdd799e88d162cc5a8
  fi
  git show "$base:$baseline" > "$scratch/baseline.json"
  baseline="$scratch/baseline.json"
fi

binary=${OASDIFF_BIN:-$scratch/oasdiff}
if [[ -z ${OASDIFF_BIN:-} ]]; then
  curl --fail --silent --show-error --location --max-time 60 \
    'https://github.com/oasdiff/oasdiff/releases/download/v1.46.0/oasdiff_1.46.0_linux_amd64.tar.gz' \
    --output "$scratch/oasdiff.tar.gz"
  (cd "$scratch" && sha256sum --check <<< 'f426537c8798109d096d2b72e63b02bfcc1de03f3b732c215032b872f76b39c9  oasdiff.tar.gz')
  tar -xzf "$scratch/oasdiff.tar.gz" -C "$scratch" oasdiff
fi

node tooling/openapi/generate-openapi.ts
"$binary" breaking "$baseline" packages/api-contract/dist/openapi-internal.json --fail-on ERR --format text
