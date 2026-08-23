#!/bin/sh
set -eu

mkdir -p "${DATA_DIR:-/data}" "${BACKUP_DIR:-/backups}"
chown -R shiyue:shiyue "${DATA_DIR:-/data}" "${BACKUP_DIR:-/backups}"

exec gosu shiyue "$@"
