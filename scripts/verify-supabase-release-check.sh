#!/usr/bin/env bash
set -euo pipefail

release_sha="${1:?Release SHA required}"
repo="${GITHUB_REPOSITORY:?GitHub repository required}"
if [[ ! "$release_sha" =~ ^[a-f0-9]{40}$ ]]; then
  echo "Invalid release SHA; refusing production release." >&2
  exit 1
fi

main_sha="$(gh api "/repos/$repo/git/ref/heads/main" --jq '.object.sha')"
if [[ "$release_sha" != "$main_sha" ]]; then
  echo "Supabase release evidence must belong to the current main revision." >&2
  exit 1
fi

# Identify the installed Supabase GitHub App instead of trusting the display name alone.
app_id=330661
checks="$(gh api "/repos/$repo/commits/$release_sha/check-runs?check_name=Supabase%20Preview&app_id=$app_id&filter=latest&per_page=100")"
if ! jq -e --arg sha "$release_sha" --argjson app_id "$app_id" '
  (.total_count == (.check_runs | length)) and
  ([.check_runs[]
    | select(.name == "Supabase Preview" and .app.id == $app_id and .head_sha == $sha)]
    | max_by(.id)
    | .status == "completed" and .conclusion == "success")
' <<<"$checks" >/dev/null; then
  echo "No successful latest Supabase Preview check for $release_sha; refusing production release." >&2
  exit 1
fi

echo "Supabase Preview passed for exact release SHA $release_sha."
