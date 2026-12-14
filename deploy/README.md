# Running EduCentrex on a server of our own

One Linux server with Docker runs everything: MongoDB, the API and the web app, at `https://educentrex.in`.

## 1. DNS (Hostinger hPanel > Domains > educentrex.in > DNS)

| Type | Name | Value |
|---|---|---|
| A | `@` | the server's IPv4 address |
| A (or CNAME to `educentrex.in`) | `www` | the server's IPv4 address |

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

Daily backup at 02:30: `crontab -e`, then add

    30 2 * * * bash /opt/educentrex/deploy/backup.sh >> /var/log/educentrex-backup.log 2>&1

## 3. Outside the server

- Google Cloud > Clients > EduCentrex Web: add `https://educentrex.in` to the JavaScript origins.
- Cloudflare > Turnstile > EduCentrex: add the hostname `educentrex.in`.
- Mobile app: `SERVER_ORIGIN=https://educentrex.in` in its `.env`, then a new build.

## Updating

Copy the code again (the `git archive` line), then `docker compose up -d --build` in `/opt/educentrex/deploy`.
`.env` and `api.env` are not part of the code and stay.
