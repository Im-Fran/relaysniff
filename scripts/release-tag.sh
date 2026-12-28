#!/usr/bin/env bash
# Creates (and optionally pushes) the tag that starts a deploy.
#   release-tag.sh 1.4.0               -> v1.4.0      (production)
#   release-tag.sh 1.4.0 --dev         -> v1.4.0.dev  (development)
#   release-tag.sh 1.4.0 [--dev] --push   asks before pushing
# RELEASE_BRANCH: integration branch (default: origin's HEAD).
# RELEASE_REF: commit to tag (default: tip of that branch).
set -euo pipefail
die() { echo "error: $*" >&2; exit 1; }
here=$(cd "$(dirname "$0")" && pwd)

version='' suffix='' push=''
for arg in "$@"; do
  case $arg in
    --dev) suffix=.dev ;;
    --push) push=1 ;;
    -*) die "unknown option $arg" ;;
    *) [ -z "$version" ] || die "one version only"; version=${arg#v} ;;
  esac
done
[ -n "$version" ] || die "usage: release-tag.sh X.Y.Z [--dev] [--push]"
case $version in *.dev) die "use --dev instead of typing the suffix" ;; esac
tag="v$version$suffix"
target=$(bash "$here/resolve-target.sh" "$tag")

branch=${RELEASE_BRANCH:-$(git symbolic-ref --short refs/remotes/origin/HEAD 2>/dev/null | sed 's|^origin/||')}
[ -n "$branch" ] || die "set RELEASE_BRANCH"
git fetch --quiet --tags origin "$branch"
sha=$(git rev-parse --verify "${RELEASE_REF:-origin/$branch}^{commit}")
git merge-base --is-ancestor "$sha" "origin/$branch" || die "$sha is not on origin/$branch"
[ -z "$(git tag --list "$tag")" ] || die "$tag already exists locally"
remote=$(git ls-remote --tags origin "refs/tags/$tag")
[ -z "$remote" ] || die "$tag already exists on origin"

echo "$tag -> $target"
git log -1 --format='commit %h %s' "$sha"
git tag -a "$tag" "$sha" -m "$tag"
[ -n "$push" ] || { echo "push it with: git push origin $tag"; exit 0; }
answer=''
read -r -p "Push $tag? It starts a $target deploy and cannot be moved. [y/N] " answer || true
[ "$answer" = y ] || { echo "not pushed; delete it with: git tag -d $tag"; exit 0; }
git push origin "$tag"
