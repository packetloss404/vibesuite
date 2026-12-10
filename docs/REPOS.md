# Repos module

> **Final as of 2026-12-10.** See [ARCHIVE.md](./ARCHIVE.md) for resume context.

The "where was I in the code?" view. Ported into Vibesuite from the
standalone Vibetrack project; runs as a `Repos` route and a `repos` table.

## What it does

Vibesuite scans a configurable list of directories for git repositories,
imports each one into the `repos` table with a snapshot of branch, last
commit, and remote, and lets you track status, progress, checklist, notes,
tags, description, and language against it.

## Configuration

| Variable | Default |
|---|---|
| `VIBETRACK_SCAN` | parent of the vibesuite dir |

`VIBETRACK_SCAN` is a comma-separated list. Each entry must be readable;
missing or unreadable dirs are silently skipped. The scan is shallow — it
only looks one level deep. The scanner checks for a `.git` directory in
each immediate child.

In Docker, each configured path must also exist inside the container. Tracked
Compose mounts `./repos` read-only at `/repos` as a placeholder; mapping the
actual host repository roots without baking machine-specific paths into the
repository is tracked as backlog item `VS-009`.

## Lifecycle

1. `POST /api/repos/scan` (or the `scan now` button in the UI) calls
   `scanGitRepos()` in `server/index.mjs`.
2. The scanner iterates `SCAN_DIRS`, reads each child, and for any
   child that has a `.git` directory, runs three git commands in
   parallel:
   - `git -C <path> rev-parse --abbrev-ref HEAD` → branch
   - `git -C <path> log -1 --format=%H%x09%ct%x09%s` → hash, timestamp, message
   - `git -C <path> config --get remote.origin.url` → remote URL
3. The result is upserted into `repos` by `local_path`:
   - **New path** → insert with `status='active'`, `progress=0`, empty
     tags/todos/notes.
   - **Existing path** → update `git_info` and `url` (if it was empty);
     `updated_at` moves to the commit timestamp only when the HEAD
     hash changed, so quiet repos don't keep "bumping" in the list.
4. The response is `{ ok, scanned, added, updated, dirs }`.

Scanning is idempotent: it adds new repos, refreshes git info on existing
ones by `local_path`, and never duplicates. Removing a repo from tracking
only forgets your tracking layer; a later scan re-adds it if it's still on
disk.

## Tracking fields

| Field | Notes |
|---|---|
| `name` | Default is `<github-owner>/<github-repo>` if the remote is a GitHub URL, else the folder name. Free to rename. |
| `url` | Browser-friendly URL (e.g. `https://github.com/owner/repo`). |
| `local_path` | The scanner's identity key. Read-only from the UI. |
| `status` | `active` / `paused` / `blocked` / `done` / `idea`. |
| `status_text` | Short freeform note ("waiting on review", "scoping", etc.). |
| `progress` | 0..100. Auto-recomputed from the checklist on every toggle, but manually editable. |
| `tags` | JSON array of strings. |
| `todos` | JSON array of `{ t, d }` where `t` is the text and `d` is "done". |
| `notes` | Long-form freeform. |
| `descr` | One-line description. |
| `lang` | Free text (e.g. "TypeScript"). |
| `git_info` | JSON snapshot of branch, lastHash, lastTime, lastMsg, remote. Refreshed by scan. |

## Linking to submissions

The server normalizes a git remote URL and a submission's `repo_url` to
the same key. On the Repos page, if a submission's `repo_url` matches the
repo's `url` or `git_info.remote`, a "submission" chip appears on the
row and in the expanded view, and clicking it jumps to that submission
on the Submissions route (with the row pre-expanded via
`sessionStorage.vh:focus-entry`).

The matching is in `src/modules.jsx#repoLinkKey`, mirrored on the server
by `server/db.mjs#gitRemoteKey`. Both treat ssh and https remotes the
same, strip `.git` and `www.`, lowercase the host, and drop trailing
slashes.
