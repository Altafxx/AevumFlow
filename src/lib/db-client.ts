import { PrismaClient } from '@/generated/prisma/client';
import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { resolveDatabaseUrl } from '@/lib/database-url';

const globalForPrisma = global as unknown as { prisma: PrismaClient };

// Prisma 6 stored SQLite DateTime values as epoch milliseconds; keep that format.
const adapter = new PrismaBetterSqlite3({ url: resolveDatabaseUrl() }, { timestampFormat: 'unixepoch-ms' });

export const db = globalForPrisma.prisma || new PrismaClient({ adapter })

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db;
