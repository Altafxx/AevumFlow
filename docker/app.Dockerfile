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

COPY . .

RUN mkdir -p public

RUN npm rebuild better-sqlite3 --build-from-source

RUN bunx prisma generate

RUN bun run build


FROM node:24-alpine AS prisma-cli

WORKDIR /opt/prisma
RUN npm init -y >/dev/null \
    && npm install --omit=dev --no-audit --no-fund prisma@^7.10.1 dotenv@^18 \
    && npm cache clean --force


FROM node:24-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

RUN apk add --no-cache \
    openssl \
    ffmpeg \
    curl

COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/prisma.config.ts ./
COPY --from=builder /app/src/lib/database-url.ts ./src/lib/database-url.ts
COPY --from=builder /app/scripts/docker-start.sh ./scripts/docker-start.sh
COPY --from=prisma-cli /opt/prisma /opt/prisma

# Add healthcheck
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD curl -f http://localhost:3000/api/videos || exit 1

CMD ["sh", "scripts/docker-start.sh"]
