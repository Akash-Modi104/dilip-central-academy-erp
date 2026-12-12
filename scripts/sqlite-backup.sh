#!/usr/bin/env bash

# The snapshot destination must be absent and live in a private staging directory.
sqlite_backup() {
  local db_file="$1" snapshot="$2" integrity
  if [[ ! -f "$db_file" || -e "$snapshot" || -L "$snapshot" || ! "$snapshot" =~ ^/[a-zA-Z0-9/._-]+$ ]]; then
    echo "SQLite backup requires an existing database and an unused absolute snapshot path." >&2
    return 1
  fi
  sqlite3 -batch -bail -readonly "$db_file" ".timeout 15000" ".backup '$snapshot'" || return 1
  # A standalone archive must be readable without a WAL or shared-memory file.
  sqlite3 -batch -bail "$snapshot" "PRAGMA journal_mode=DELETE;" >/dev/null || return 1
  integrity="$(sqlite3 -batch -bail -readonly "$snapshot" "PRAGMA integrity_check;")" || return 1
  if [[ "$integrity" != "ok" ]]; then
    echo "SQLite snapshot failed its integrity check." >&2
    return 1
  fi
}
