---
name: verify-local-app
description: Verifies AevumFlow UI and server-action changes on the local Docker app. Use when a change affects a page, form, or server action, or when the user asks to check the running app.
---

# Verify the local app

## Start or rebuild

Use the development compose overlay for hot reload (`src`, `content`, and `public` are mounted, so UI, route, and server-action edits apply without rebuilding):

```bash
env -u DATABASE_URL docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d app
```

Only add `--build` (or run `env -u DATABASE_URL docker compose up -d --build app` for a production build) when `package.json`, a Dockerfile, or the Prisma schema/client changes.

Unset `DATABASE_URL` first. Wait until the changed route responds, normally through `http://127.0.0.1:3000`.

## Check the flow

Use the available browser tools. Exercise the changed path the way a user would: open it, type, submit, and confirm the result. Also check a nearby page that reads the same data. A single screenshot is not the check.

Then add or update a Playwright spec for the flow in `e2e/`, and run `env -u DATABASE_URL bun run test:e2e` (see `.cursor/rules/e2e-testing.mdc`).

Leave these alone:

- The existing super admin and guest account
- Existing videos and folders
- `requireApiKeyForPublic` and the email-change and password-change code flags
- Send code, and any action that would send a real email

## Probe accounts

When the check needs a signed-in user, create that user inside the app container and delete it in `finally`. A Prisma write from the host can stay invisible inside the container.

```bash
docker compose exec -T -e PROBE_PASSWORD="$PROBE_PASSWORD" app node --input-type=module -e '...'
```

Use a `USER` role unless the check needs staff access. Confirm the super-admin count is still 1 after deletion. Do not print the probe password, a live API key, or other secrets in the final reply.
