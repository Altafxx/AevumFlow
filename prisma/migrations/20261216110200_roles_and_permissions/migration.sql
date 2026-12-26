-- AlterTable
ALTER TABLE "User" ADD COLUMN "role" TEXT NOT NULL DEFAULT 'GUEST';

-- CreateTable
CREATE TABLE "RolePermission" (
    "role" TEXT NOT NULL,
    "permission" TEXT NOT NULL,

    PRIMARY KEY ("role", "permission")
);

-- Default permissions. Guests can view. Users can upload and manage videos
-- and create folders. Admins and the super admin can do all of it.
INSERT INTO "RolePermission" ("role", "permission") VALUES
    ('SUPER_ADMIN', 'VIDEO_CREATE'),
    ('SUPER_ADMIN', 'VIDEO_READ'),
    ('SUPER_ADMIN', 'VIDEO_UPDATE'),
    ('SUPER_ADMIN', 'VIDEO_DELETE'),
    ('SUPER_ADMIN', 'FOLDER_CREATE'),
    ('SUPER_ADMIN', 'FOLDER_READ'),
    ('SUPER_ADMIN', 'FOLDER_UPDATE'),
    ('SUPER_ADMIN', 'FOLDER_DELETE'),
    ('ADMIN', 'VIDEO_CREATE'),
    ('ADMIN', 'VIDEO_READ'),
    ('ADMIN', 'VIDEO_UPDATE'),
    ('ADMIN', 'VIDEO_DELETE'),
    ('ADMIN', 'FOLDER_CREATE'),
    ('ADMIN', 'FOLDER_READ'),
    ('ADMIN', 'FOLDER_UPDATE'),
    ('ADMIN', 'FOLDER_DELETE'),
    ('USER', 'VIDEO_CREATE'),
    ('USER', 'VIDEO_READ'),
    ('USER', 'VIDEO_UPDATE'),
    ('USER', 'VIDEO_DELETE'),
    ('USER', 'FOLDER_CREATE'),
    ('USER', 'FOLDER_READ'),
    ('GUEST', 'VIDEO_READ'),
    ('GUEST', 'FOLDER_READ');
