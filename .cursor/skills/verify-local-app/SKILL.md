---
name: verify-local-app
description: Verifies AevumFlow UI and server-action changes on the local Docker app. Use when a change affects a page, form, or server action, or when the user asks to check the running app.
---

# Verify the local app

## Rebuild

`next start` serves the compiled `.next` build. After a UI, route, or server-action change, rebuild before checking behavior:

```bash
env -u DATABASE_URL docker compose up -d --build app
```

Unset `DATABASE_URL` first. Wait until the changed route responds, normally through `http://127.0.0.1:3000`.

## Check the flow

Use the available browser tools. Exercise the changed path the way a user would: open it, type, submit, and confirm the result. Also check a nearby page that reads the same data. A single screenshot is not the check.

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
