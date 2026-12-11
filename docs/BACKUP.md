# Backup and restore

**Status:** archived. The original deployment's data and backup paths are not
part of this public repository. This is the generic procedure used by the app.

Use the storage commands instead of copying a live `.db` file. SQLite WAL may
contain committed changes that have not reached that file yet. The commands
use SQLite's online backup API, verify integrity and foreign keys, and report
row counts for all six application tables. They do not start the application,
run migrations, seed data, or start scanners.

## Archive checklist

1. Run a backup with the current image and keep both the `.db` and `.json`
   manifest.
2. Verify the copy with `npm run db:verify -- --source <backup>.db`.
3. Copy both files off the host and confirm they open.
4. Only then freeze or decommission the service.

## Create a backup

From the project root:

```text
npm run db:backup -- --source vibesuite.db --dir backups
```

`--source` defaults to `VH_DB_PATH`, then `vibesuite.db`; `--dir` defaults to
`VH_BACKUP_DIR`, then `backups`. The source must already exist. Backups may run
while the application is writing to the database. Each snapshot has a unique
timestamped filename and a `.db.json` manifest containing its SHA-256 checksum,
source path, creation time, integrity result, and table counts. Keep both files.

Snapshots use a standalone database format so they can be read from read-only
recovery mounts without SQLite WAL/SHM sidecars. A blocked or excessively long
snapshot stops after 60 seconds with an error; retry once the source is
available.

No old backup is deleted by default. To retain the newest seven managed
snapshots for that source in the selected directory:

```text
npm run db:backup -- --source vibesuite.db --dir backups --keep 7
```

Unrecognized files and snapshots from other source paths are left alone. The
backup directory is excluded from Git and the Docker build context. Restrict
access to backups as you would the live database. Keep an additional copy on a
separate device; a backup on the same disk does not cover disk loss.

## Restore drill and recovery

```text
npm run db:restore -- --from backups/CHOSEN-BACKUP.db --to backups/restore-check.db
npm run db:verify -- --source backups/restore-check.db
```

The destination must be a **new path**: restore refuses to replace an existing
database or a path with SQLite sidecars. A manifest, when present, must have a
matching checksum. Corrupt or incompatible databases fail verification before
the destination is published. Inspect representative submissions, notes, and
repository links after restoring.

To recover the application, take a final backup of the current database if
possible, stop the application, restore the selected snapshot to a new path,
then set `VH_DB_PATH` to that path and restart. Do not rename a `.db` file over
an active database or remove its WAL/SHM files. Retain the previous database
and its sidecars for rollback. Only switch back after stopping the application.

## Docker

The production image includes the storage command. Write backups under the
writable `/data` mount, not the read-only application directory:

```text
docker compose exec -T vibesuite node scripts/storage.mjs backup --source /data/vibesuite.db --dir /data/backups --keep 7
docker compose stop vibesuite
docker compose run --rm --no-deps vibesuite node scripts/storage.mjs restore --from /data/backups/CHOSEN-BACKUP.db --to /data/restored.db
```

Use a deployment-local Compose override to set `VH_DB_PATH: /data/restored.db`
before starting the service again. Keep the previous database available for
rollback. Verify application health and the restored counts before accepting
new writes. Copy selected backups off the host separately.

Application rollback and database recovery are separate steps; see
[DEPLOYMENT.md](./DEPLOYMENT.md).
