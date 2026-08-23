#!/bin/sh
set -eu

shiyue_data_dir="${DATA_DIR:-/data}"
shiyue_backup_dir="${BACKUP_DIR:-/backups}"
shiyue_retention_days="${BACKUP_RETENTION_DAYS:-14}"
shiyue_timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
shiyue_sqlite_copy="${shiyue_backup_dir}/shiyue-${shiyue_timestamp}.sqlite"
shiyue_archive="${shiyue_backup_dir}/shiyue-${shiyue_timestamp}.tar.gz"

mkdir -p "$shiyue_backup_dir"
sqlite3 "${shiyue_data_dir}/shiyue.sqlite" ".backup '${shiyue_sqlite_copy}'"

if [ -d "${shiyue_data_dir}/objects" ]; then
  tar -czf "$shiyue_archive" -C "$shiyue_backup_dir" "$(basename "$shiyue_sqlite_copy")" -C "$shiyue_data_dir" objects
else
  tar -czf "$shiyue_archive" -C "$shiyue_backup_dir" "$(basename "$shiyue_sqlite_copy")"
fi

sha256sum "$shiyue_archive" > "${shiyue_archive}.sha256"
rm -f "$shiyue_sqlite_copy"
find "$shiyue_backup_dir" -type f \( -name 'shiyue-*.tar.gz' -o -name 'shiyue-*.tar.gz.sha256' \) -mtime "+${shiyue_retention_days}" -delete

echo "备份完成：${shiyue_archive}"
