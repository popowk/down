#!/usr/bin/env bash
set -euo pipefail
git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
sync_index() {
  for attempt in {1..48}; do
    if node scripts/sync-sealed.mjs "$@"; then return 0; fi
    sleep 10
  done
  return 1
}
publish() {
  npm run build
  git add -- sealed-assets.json public/phonehub/sealed
  if ! git diff --cached --quiet; then git commit -m "$1"; fi
  local remote
  remote=$(git ls-remote origin refs/heads/main | cut -f1)
  if [[ "$remote" != "$(git rev-parse HEAD)" ]]; then
    git push origin HEAD:refs/heads/main
  fi
}
# The prepared catalog and new ciphertext travel to ESA together.
sync_index
publish 'Deploy signed PhoneHub catalog and encrypted core'
sync_index --verified
publish 'Retire superseded ciphertext after origin decryption check'
gh workflow run latest-only.yml --ref main
