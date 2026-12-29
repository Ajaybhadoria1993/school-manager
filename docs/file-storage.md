# Uploaded files: MongoDB or Cloudflare R2

Photos, documents, resumes, logos, diary and syllabus pictures and pickup photos can be kept in MongoDB (as before) or in a private
Cloudflare R2 bucket. Built 2026-12-20.

## Compression

| File | Made smaller where | Limit |
|---|---|---|
| Picture (photo, logo, document, diary, syllabus) | in the browser, or by the app's picker, before it is sent | as each screen says |
| PDF | on the server, with Ghostscript (`backend/src/utils/compressPdf.ts`; installed by `deploy/Dockerfile.api`) | chosen up to 10 MB, kept within 2 MB |
| Word, Excel | not compressed | 2 MB, 5 MB |

A PDF is left as it is when it is 300 KB or smaller, digitally signed, locked with a password, or broken. On a computer without
Ghostscript (a developer's Windows) every PDF is left as it is. Files saved before 2026-12-20 are not compressed again.

Every upload shows a loader with its percent: `FrontEnd-React/src/components/ui/UploadProgress.tsx` and
`school_mob_app/src/shared/ui/UploadProgress.tsx`.

## The switch

| `FILE_STORAGE` | A new file is written |
|---|---|
| `db` (default) | into its record in MongoDB |
| `r2` | into the R2 bucket; the record keeps only its `storageKey` |

A file is always read from where its record says it is, so old files keep working after the switch, and nothing has to be moved.
A file that is uploaded again moves to wherever `FILE_STORAGE` points then.

## Turning it on (live server only)

In Coolify, on the live app > Environment Variables, then Redeploy:

| Name | Value |
|---|---|
| `FILE_STORAGE` | `r2` |
| `R2_ENDPOINT` | `https://<account id>.r2.cloudflarestorage.com` |
| `R2_BUCKET` | `educentrex-live` |
| `R2_ACCESS_KEY_ID` | from the R2 API token |
| `R2_SECRET_ACCESS_KEY` | from the R2 API token |

The server refuses to start when `FILE_STORAGE` is `r2` and one of these is missing. The bucket stays private: a file is given out only
by the API, after the same checks as before.

## Turning it off

Set `FILE_STORAGE` to `db` and **keep the four `R2_*` values**: files already in R2 are still read and deleted there.

## Removed files and backups

A removed or replaced file is not deleted at once: it moves to `trash/<its old name>` in the same bucket. The daily database backup
also goes to the bucket, under `backups/`, and the hourly one under `backups/hourly/` (`deploy/backup.sh`).

The bucket deletes both by itself. Set this up once, in Cloudflare > R2 > the bucket > Settings > Object lifecycle rules:

| Prefix | Delete objects after |
|---|---|
| `trash/` | 30 days |
| `backups/` | 30 days |

Without these rules nothing in `trash/` or `backups/` is ever deleted.

To get a removed file back, copy it from `trash/` to its old name and point its record at that name again.

## Keep in mind

- **The MongoDB backup does not hold the files that are in R2.** It holds their names only.
- Objects are named `<APP_ENV>/<school>/<kind>/<random>`. A server deletes only objects of its own `APP_ENV`, so a copy of the live
  database on another server cannot delete the live files.
- Pictures sent from a phone and not yet saved (`phoneupload`) are temporary and stay in MongoDB.
- The same tests run against a stand-in for R2 with `TEST_FILE_STORAGE=memory`.
