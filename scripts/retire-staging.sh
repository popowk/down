#!/usr/bin/env bash
set -euo pipefail
[[ "$GITHUB_REPOSITORY" == popowk/down && "$GITHUB_REF" == refs/heads/main ]]
current=$(jq -er '.version' pages-assets.json)
[[ "$current" =~ ^0\.17\.([0-9]+)$ ]] || exit 0
limit=${BASH_REMATCH[1]}
git fetch --no-tags --filter=blob:none --unshallow origin '+refs/heads/*:refs/remotes/origin/*'
[[ "$(git rev-parse origin/main)" == "$GITHUB_SHA" ]]
args=()
refs=()
while read -r sha branch; do
  branch=${branch#origin/}
  if [[ "$branch" =~ ^phonehub-(ready|publish)-0\.17\.([1-9][0-9]*)$ ]]; then
    kind=${BASH_REMATCH[1]}
    version=${BASH_REMATCH[2]}
  elif [[ "$branch" =~ ^publish-down-(catalog|pages)-([1-9][0-9]*)$ ]]; then
    kind=publish
    version=${BASH_REMATCH[2]}
  else continue; fi
  (( version <= limit )) || continue
  if [[ $kind == ready ]]; then
    git merge-base --is-ancestor "$sha" HEAD || continue
  else
    # Only a disposable workflow commit based directly on a published main.
    git merge-base --is-ancestor "$sha^" HEAD || continue
    [[ $(git rev-list --parents -n1 "$sha" | wc -w) == 2 ]] || continue
    path=$(git diff --name-only "$sha^" "$sha")
    [[ "$path" =~ ^\.github/workflows/[a-zA-Z0-9._-]+\.ya?ml$ ]] || continue
    git show "$sha:$path" | grep -F "branches: [$branch]" >/dev/null || continue
    git show "$sha:$path" | grep -F "0.17.$version" >/dev/null || continue
  fi
  echo "Retiring $branch at $sha"
  args+=("--force-with-lease=refs/heads/$branch:$sha")
  refs+=(":refs/heads/$branch")
done < <(git for-each-ref --format='%(objectname) %(refname:short)' refs/remotes/origin)
if (( ${#refs[@]} )); then git push --atomic "${args[@]}" origin "${refs[@]}"; fi
