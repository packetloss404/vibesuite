# Backup and restore

> **Archive-ready 2026-12-10.** Automatic scheduling and off-host copying were never
> enabled. Take a fresh backup and copy it off the VPS before freezing or
> decommissioning. The last recorded production drill is from 2026-10-28.

Use the storage commands instead of copying a live `.db` file. SQLite WAL may
contain committed changes that have not reached that file yet. The commands
use SQLite's online backup API, verify integrity and foreign keys, and report
row counts for all six application tables. They do not start the application,
run migrations, seed data, or start scanners.

## Archive checklist

1. Run a backup with the current image and keep both the `.db` and `.json`
   manifest.
2. Verify the copy with `npm run db:verify -- --source <backup>.db`.
3. Copy both files off the VPS and confirm they open.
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
snapshot stops after 60 seconds with an error; retry once the source is available.

No old backup is deleted by default. To explicitly retain the newest seven
managed snapshots for that source in the selected directory:

```text
npm run db:backup -- --source vibesuite.db --dir backups --keep 7
```

Unrecognized files and snapshots from other source paths are left alone. The
backup directory is excluded from Git and the Docker build context. Restrict
access to backups as you would the live database. Keep an additional copy on a
separate device; a backup on the same disk does not cover disk loss.

Recommended operation: back up daily and before migrations, imports, or
deployments; retain at least seven recent daily snapshots and a pre-release
snapshot. These commands do not install a scheduler. Periodically perform the
restore drill below and compare row counts and important records.

## Restore drill and recovery

```text
npm run db:restore -- --from backups/CHOSEN-BACKUP.db --to backups/restore-check.db
npm run db:verify -- --source backups/restore-check.db
```

The destination must be a **new path**: restore refuses to replace an existing
database or a path with SQLite sidecars. A manifest, when present, must have a
matching checksum. Corrupt or incompatible databases fail verification before
the destination is published. The restored row counts should match the backup
manifest; inspect representative submissions, notes, and repository links too.

To recover the application, take a final backup of the current database if
possible, stop the application, restore the selected snapshot to a new path,
then set `VH_DB_PATH` to that path and restart. Do not rename a `.db` file over
an active database or remove its WAL/SHM files. Retain the previous database
and its sidecars for rollback. Only switch back after stopping the application.
Restoring selects the snapshot's state; later writes are not replayed.

PowerShell example after stopping the application and restoring:

```powershell
$env:VH_DB_PATH = 'D:\projects\vibesuite\backups\restore-check.db'
npm start
```

Build frontend assets with `npm run build` first on a fresh checkout. Confirm
`/healthz`, authenticate when enabled, and inspect the restored records. The
application's additive schema updates may run when it opens the restored file.

## Docker

The production image includes the storage command. Write backups under the
writable `/data` mount, not the read-only application directory:

On the VPS, first `cd /srv/vibesuite` so Compose loads the deployment-local
release override and existing `.env`.

```text
docker compose exec -T vibesuite node scripts/storage.mjs backup --source /data/vibesuite.db --dir /data/backups --keep 7
docker compose stop vibesuite
docker compose run --rm --no-deps vibesuite node scripts/storage.mjs restore --from /data/backups/CHOSEN-BACKUP.db --to /data/restored.db
```

Use a deployment-local Compose override to set `VH_DB_PATH: /data/restored.db`
before starting the service again. Keep that file and the previous database
available for rollback. Verify application health and the restored table counts
before accepting new writes. Copy selected backups off the host separately.

Keep the override's existing release image/build settings when adding the
database path. Application rollback and database recovery are separate steps;
see [DEPLOYMENT.md](./DEPLOYMENT.md#rollback).

## Production recovery drill — 2026-10-28 (source repair)

Before deploying `r3`, the live database was backed up with the new
image to
`/data/backups/vibesuite-2026-10-29T00-43-24-234Z-d4c7d60d-c9a9-4289-a5e1-48af4bdc412e.db`
and restored to `/data/backups/restore-drill-r3.db`. Integrity and
checksum checks passed, and the restore matched all six snapshot counts:
hacks 569, entries 6, repos 41, sources 12, agent_log 22,019, notifications
8,988. Evidence is in `/srv/vibesuite/releases/r3/`.

## Production recovery drill — 2026-10-28

Before deploying `r2`, the live database was backed up with the new
image to
`/data/backups/vibesuite-2026-10-29T00-03-31-541Z-f8be7c08-a7e0-468f-8747-afad9b2cdc64.db`
and restored to `/data/backups/restore-drill-r2.db`. Integrity and
checksum checks passed, and the restore matched all six snapshot counts:

| Table | Rows at backup time |
|---|---:|
| hacks | 569 |
| entries | 6 |
| repos | 41 |
| sources | 12 |
| agent_log | 45,761 |
| notifications | 8,982 |

Evidence is stored in `/srv/vibesuite/releases/r2/` as
`backup-before-deploy.json` and `restore-drill.json`. The new server opened the
live database, ran retained-column migrations, and pruned `agent_log` to 22,005
rows under the configured 30-day policy. Automatic scheduling and off-host
copies remain disabled.

## Production recovery drill — 2026-09-04

Before deploying `r1`, the live database was backed up with the new image
and restored to `/data/backups/restore-drill-r1.db`. Integrity and checksum
checks passed. The restore matched all six snapshot counts:

| Table | Rows at backup time |
|---|---:|
| hacks | 340 |
| entries | 6 |
| repos | 41 |
| sources | 12 |
| agent_log | 6,146 |
| notifications | 1,743 |

The new server opened and migrated the restored copy successfully. After the
release switched, live integrity and preservation of submission fields and
contest/repo/source records were verified. These are historical snapshot
counts; scanners and retention may change live counts afterward.

The host backup is under `/srv/vibesuite/data/backups/`:
`vibesuite-2026-09-04T21-43-52-871Z-8b0c9157-6720-4150-9d25-f569de48d9a6.db`,
with its adjacent `.db.json` manifest. Deployment evidence is stored in
`/srv/vibesuite/releases/r1/backup-before-deploy.json` and
`restore-drill.json`. Automatic scheduling and off-host copies were not set up
by this deployment; the recommended daily policy above is not yet automated.
