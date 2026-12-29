# Running EduCentrex on a server of our own

One Linux server with Docker runs everything: MongoDB, the API and the web app, at `https://educentrex.in`.

## 1. DNS (Hostinger hPanel > Domains > educentrex.in > DNS)

| Type | Name | Value |
|---|---|---|
| A | `@` | the server's IPv4 address |
| A (or CNAME to `educentrex.in`) | `www` | the server's IPv4 address |
| A | `docs` | the server's IPv4 address (the help guide, `docs-site/`) |
| A | `docs.test` | the server's IPv4 address (the test copy of the guide) |

Remove other A / AAAA records of `@` and `www` (the parking page). HTTPS starts working only after this.

## 2. Server, once

Docker with the compose plugin, ports 22, 80 and 443 open. If another web server already uses 80 and 443, do not start the `web`
service: publish the API and the built pages through that server instead.

Copy the code from this computer (from the repo root):

    git archive HEAD | ssh root@SERVER 'mkdir -p /opt/educentrex && tar -x -C /opt/educentrex'

Then on the server:

    cd /opt/educentrex/deploy
    bash setup-env.sh          # makes .env and api.env with new secrets
    nano api.env               # fill in the empty values
    docker compose up -d --build
    docker compose ps          # all three should become healthy

To bring over the data of the old database: `bash import-data.sh`.

Daily backup at 02:30 (kept 14 days) and one every hour (kept 2 days, in `/var/backups/educentrex/hourly`): `crontab -e`, then add

    30 2 * * * bash /opt/educentrex/deploy/backup.sh >> /var/log/educentrex-backup.log 2>&1
    0 * * * * flock -n /run/educentrex-hourly.lock bash /opt/educentrex/deploy/backup.sh hourly >> /var/log/educentrex-backup.log 2>&1
    20 * * * * flock -n /run/educentrex-watch.lock bash /opt/educentrex/deploy/backup-watch.sh >> /var/log/educentrex-backup.log 2>&1

The last line emails when the backups, or their copies in R2, have stopped (`backup-watch.sh`): once a day while it lasts, and once when they
are back. It writes to `BACKUP_ALERT_EMAIL` (a line `BACKUP_ALERT_EMAIL=...` at the top of the crontab), or else to the super admin.
`bash backup-watch.sh test` sends a test email. It cannot write while the app or the whole server is down.

The server's clock is UTC, so 02:30 is 08:00 in India.

When the app has R2 settings, each backup is also copied to the R2 bucket under `backups/` (`docs/file-storage.md`). The copies of
`backup.sh` and `backup-watch.sh` that cron runs are not updated by Coolify: copy them to `/opt/educentrex/deploy` again when they change.

### A copy off the server

On the Windows computer that has the SSH key, once:

    powershell -ExecutionPolicy RemoteSigned -File deploy\pull-backup.ps1 -Install

It adds the task "EduCentrex backup copy": daily at 10:00 and at sign-in, it copies new backups to `%USERPROFILE%\EduCentrex-backups`
(`pull.log` there says what happened; a notification appears if it fails). The computer must be on now and then: the server keeps 14 days.

To restore one, copy it back to the server (the hourly ones are there already). Take a backup of what is there now, stop the app's `api`
container so that nothing is written meanwhile, and run (`--drop` replaces the data that is there):

    docker exec -i "$(docker ps -q --filter volume=educentrex_mongo_data)" sh -c 'mongorestore --drop --archive --gzip -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin' < FILE.archive.gz

Then start `api` again. To only see whether a backup is good, restore it into a throwaway database container without a network, never into
the test server's (`docs/test-server.md`).

## 3. Outside the server

- Google Cloud > Clients > EduCentrex Web: add `https://educentrex.in` to the JavaScript origins.
- Cloudflare > Turnstile > EduCentrex: add the hostname `educentrex.in`.
- Mobile app: `SERVER_ORIGIN=https://educentrex.in` in its `.env`, then a new build.

## Updating

Copy the code again (the `git archive` line), then `docker compose up -d --build` in `/opt/educentrex/deploy`.
`.env` and `api.env` are not part of the code and stay.

## Uploaded files (Cloudflare R2)

Photos and documents are kept in MongoDB unless the live app's environment variables say `FILE_STORAGE=r2`. Names of the variables,
and what the backup then does not hold: `docs/file-storage.md`.

## Coolify

**Coolify deploys the live app** (since 2026-12-14): project EduCentrex, this repository's `main` branch,
base directory `/deploy`, file `/docker-compose.coolify.yml`, proxy "Custom" (Caddy here holds ports 80 and 443).

- A push does not deploy by itself (GitHub cannot reach the dashboard): press **Redeploy** in Coolify.
- Passwords and keys are the app's Environment Variables in Coolify. `set-secrets.sh` and `docker compose up` are for the setup
  without Coolify (the sections above); on this server `docker-compose.yml` is renamed so the two cannot run together.
- To go back: stop the app in Coolify, rename the file back in `/opt/educentrex/deploy`, and `docker compose up -d`.
- Google Analytics runs on the live website and help guide, never in the signed-in app. Its id is the default of `GA_ID` in the
  compose file (public, it is in every page); the test server has none. It is built into the pages, so Redeploy after changing it.
- `backup.sh`, `pull-backup.ps1` and `import-data.sh` work either way.

Coolify itself is in `/data/coolify`. Ports 8000, 6001, 6002 and 8080 are dropped from the internet by `coolify-lockdown.service`
(Docker's ports skip ufw). Open the dashboard through SSH, then go to `http://localhost:8000`:

    ssh -i "$env:USERPROFILE\.ssh\contabo-school" -N -L 8000:127.0.0.1:8000 -L 6001:127.0.0.1:6001 -L 6002:127.0.0.1:6002 root@13.140.71.205

Keep a copy of `/data/coolify/source/.env` in a password manager. Root signs in to the server with the SSH key only
(`/etc/ssh/sshd_config.d/00-no-root-password.conf`); the Contabo console still takes the password.

