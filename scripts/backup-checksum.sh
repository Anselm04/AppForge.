#!/usr/bin/env bash

verify_backup_checksum() {
  local file="$1" expected actual
  expected=$(awk 'NR == 1 { print $1 }' "$file.sha256")
  if command -v sha256sum >/dev/null 2>&1; then
    actual=$(sha256sum < "$file") || return 1
  elif command -v shasum >/dev/null 2>&1; then
    actual=$(shasum -a 256 < "$file") || return 1
  else
    echo "A SHA-256 utility (sha256sum or shasum) is required." >&2
    return 1
  fi
  if ! [[ "$expected" =~ ^[[:xdigit:]]{64}$ ]] || [ "$expected" != "${actual%% *}" ]; then
    echo "Backup checksum verification failed: $file" >&2
    return 1
  fi
}
