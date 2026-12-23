FROM oven/bun:1-alpine AS bun

FROM node:24-alpine AS builder

COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
COPY --from=bun /usr/local/bin/bunx /usr/local/bin/bunx

RUN apk add --no-cache \
    python3 \
    make \
    g++ \
    sqlite-dev \
    openssl

WORKDIR /app

ENV BETTER_SQLITE3_FORCE_SYSTEM_SQLITE=true

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY prisma ./prisma
COPY prisma.config.ts ./
COPY src/lib/database-url.ts ./src/lib/database-url.ts

RUN npm rebuild better-sqlite3 --build-from-source
RUN bunx prisma generate


FROM node:24-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production

RUN apk add --no-cache \
    openssl \
    ffmpeg

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/src/generated ./src/generated
COPY package.json ./
COPY src ./src
COPY scripts/register-alias.mjs ./scripts/register-alias.mjs
COPY scripts/docker-worker-start.sh ./scripts/docker-worker-start.sh

CMD ["sh", "scripts/docker-worker-start.sh", "encode"]
