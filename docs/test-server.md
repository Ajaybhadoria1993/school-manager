# Test server: https://test.educentrex.in

A second, separate copy of the product on the same server as the live one, to try changes before they go live.

| | Address | Git branch | Database |
|---|---|---|---|
| Local | localhost:5173 | any | MongoDB on the developer's computer |
| Test | test.educentrex.in | `test` | `school_erp_staging` in a MongoDB of its own |
| Live | educentrex.in | `main` | `school_erp` |

## Working with it

1. Make the change on a feature branch.
2. Merge it into `test`, push, and press **Redeploy** on "EduCentrex Test" in Coolify.
3. Try it on test.educentrex.in.
4. Merge the feature branch (not `test`) into `main`, push, and Redeploy the live app.

`test` is never merged into `main`: it may hold work that is not ready.

Steps 2 and 4 are one command each, from the project folder (they need the server's SSH key, `~/.ssh/contabo-school`):

    powershell -ExecutionPolicy RemoteSigned -File deploy\push-test.ps1 feature/xyz     # merge into test, push, redeploy
    powershell -ExecutionPolicy RemoteSigned -File deploy\push-live.ps1 feature/xyz     # backup, merge into main, push, redeploy

Without a branch name they take the one you are on; `-DryRun` only checks. `push-live.ps1` refuses a branch that is not yet on
`test`, takes a backup of the live database first and asks you to type LIVE.

## Why the test server cannot touch live data

- **Its own database**: another MongoDB container, another volume (`educentrex_test_mongo_data`), other passwords.
- **No network path**: only the two web containers share the Docker network `educentrex_edge`. The live API and database
  are not on it, and neither are the test ones.
- **The database's mark** (`backend/src/config/appEnvironment.ts`): on first use a database is marked `local`, `test` or
  `production` (collection `appenvironment`), and a server of another kind stops at startup. The test server marks only an
  empty database. A `local` server connects only to 127.0.0.1 / localhost. A live backup restored into the test database
  carries the `production` mark, so the test server refuses it.
- **Nothing is sent**: the test server has no WhatsApp, email or push keys (`deploy/docker-compose.staging.yml`).

Never copy live data to the test server: it is real children's data. Fill it with made-up schools.

## Setup (once)

1. DNS: A record `test` to the server's address.
2. On the server: `docker network create educentrex_edge`. The live app's compose file needs it: without it a live
   redeploy fails.
3. Coolify: a new app "EduCentrex Test" in the project, this repository, branch `test`, Docker Compose, base directory
   `/deploy`, file `/docker-compose.staging.yml`, proxy "Custom". Coolify makes the `SERVICE_...` passwords itself. Fill in
   `SUPER_ADMIN_EMAIL` and `SUPER_ADMIN_PASSWORD` for the test sign-in (8 characters or more, with a capital letter,
   a small letter, a number and a special character; a weaker one is refused and no super admin is made).
4. Redeploy the live app once, so its Caddy starts handing `test.educentrex.in` over.
