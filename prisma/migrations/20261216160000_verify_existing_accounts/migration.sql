-- Accounts created before email verification stay able to sign in.
UPDATE "User"
SET "emailVerified" = CAST(strftime('%s', 'now') AS INTEGER) * 1000
WHERE "emailVerified" IS NULL;
