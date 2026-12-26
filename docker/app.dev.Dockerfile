FROM oven/bun:1-alpine AS bun

FROM node:24-alpine

COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
COPY --from=bun /usr/local/bin/bunx /usr/local/bin/bunx

RUN apk add --no-cache \
    python3 \
    make \
    g++ \
    openssl \
    ffmpeg \
    curl

WORKDIR /app

ENV NODE_ENV=development
ENV HOSTNAME=0.0.0.0
ENV PORT=3000

COPY package.json bun.lock ./
COPY scripts/ensure-better-sqlite3.sh ./scripts/ensure-better-sqlite3.sh
RUN bun install --frozen-lockfile
RUN sh scripts/ensure-better-sqlite3.sh

COPY prisma ./prisma
COPY prisma.config.ts ./
COPY src/lib/database-url.ts ./src/lib/database-url.ts

RUN bunx prisma generate

EXPOSE 3000

CMD ["sh", "/docker-dev-start.sh"]
