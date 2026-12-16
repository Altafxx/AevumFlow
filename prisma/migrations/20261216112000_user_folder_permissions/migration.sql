-- Users can update and delete their own folders. Guests stay view-only.
INSERT INTO "RolePermission" ("role", "permission") VALUES
    ('USER', 'FOLDER_UPDATE'),
    ('USER', 'FOLDER_DELETE');
