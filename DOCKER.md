# Docker Setup Guide

This project supports local development with hot reload, local builds of the production image, and production deployment using pre-built images from GitHub Container Registry.

## 🔥 Development Setup (Hot Reload with Bun)

Use this while you are changing code. The `app` container runs `bun run dev` (Next.js with Turbopack), and `src`, `public`, `scripts`, and the config files are mounted into the containers, so most edits show up on save.

```bash
env -u DATABASE_URL docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build
```

Rebuild the dev image only when `package.json`, `bun.lock`, or the Dockerfile changes. Stop it with `docker compose -f docker-compose.yml -f docker-compose.dev.yml down`.

**Uses:** `docker/app.dev.Dockerfile`, `scripts/docker-dev-start.sh`, `docker-compose.yml`, and `docker-compose.dev.yml`

## 🏗️ Build Locally (Production-Style)

Use this to test the compiled production image locally:

```bash
# Build and run with local builds
docker compose up -d --build

# Or just build
docker compose build

# Run without building
docker compose up -d
```

**Uses:** `docker-compose.yml` (includes build configuration)

The app image installs dependencies with Bun (`bun install --frozen-lockfile`) and builds with `bun run build`. The worker images use the same lockfile. `better-sqlite3` comes from its Node 24 musl prebuild during that install. `scripts/ensure-better-sqlite3.sh` then checks that Node can open an in-memory database, and runs `npm rebuild better-sqlite3` only if that check fails. That rebuild asks for the prebuild again, and compiles the addon only when the download is unavailable.

## 🚀 Production Setup (Pull from GitHub)

Use this for production deployment using pre-built images:

```bash
# Pull and run pre-built images from GitHub Container Registry
docker compose -f docker-compose.prod.yml up -d

# Pull latest images
docker compose -f docker-compose.prod.yml pull
```

**Uses:** `docker-compose.prod.yml` (no build, only pulls images)

## 📦 Available Images

The following images are automatically built and published to GitHub Container Registry:

- **Frontend**: `ghcr.io/altafxx/aevumflow/frontend:latest`
- **Video Engine**: `ghcr.io/altafxx/aevumflow/video-engine:latest`

### Image Tags

- `latest` - Latest stable release from main/master branch
- `main` or `master` - Latest commit from main/master branch  
- `v1.0.0` - Specific version tags (when you create releases)
- `pr-123` - Pull request builds

## 🔄 Automatic Builds

Images are automatically built and pushed when:

- ✅ **Push to main/master branch** → `latest` tag
- ✅ **Create a release/tag** → version tags (e.g., `v1.0.0`)
- ✅ **Open pull request** → PR-specific tags (e.g., `pr-123`)

## 🛠️ Manual Image Management

### Building and Pushing Images

```bash
# Build for multiple platforms
docker buildx build --platform linux/amd64,linux/arm64 \
  -f docker/app.Dockerfile \
  -t ghcr.io/altafxx/aevumflow/frontend:latest \
  --push .

docker buildx build --platform linux/amd64,linux/arm64 \
  -f docker/video.Dockerfile \
  -t ghcr.io/altafxx/aevumflow/video-engine:latest \
  --push .
```

### Pulling Specific Versions

```bash
# Pull specific version
docker pull ghcr.io/altafxx/aevumflow/frontend:v1.0.0
docker pull ghcr.io/altafxx/aevumflow/video-engine:v1.0.0

# Pull latest
docker pull ghcr.io/altafxx/aevumflow/frontend:latest
docker pull ghcr.io/altafxx/aevumflow/video-engine:latest
```

## 🔐 Authentication

### For Public Images
No authentication required - images are publicly accessible.

### For Private Repositories
If your repository is private, authenticate with GitHub Container Registry:

```bash
# Login to GitHub Container Registry
echo $GITHUB_TOKEN | docker login ghcr.io -u USERNAME --password-stdin

# Or use GitHub CLI
gh auth token | docker login ghcr.io -u USERNAME --password-stdin
```

## 📋 Environment Variables

Both setups support the same environment variables. Create a `.env` file:

```bash
# Copy example
cp .env.example .env

# Edit your values
nano .env
```

**Key variables:**
- `DATABASE_URL` - Database connection string
- `NEXTAUTH_SECRET` - Authentication secret
- `GITHUB_ID` / `GITHUB_SECRET` - GitHub OAuth
- `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY` - MinIO credentials

## 🎯 Quick Start Commands

### Development
```bash
git clone https://github.com/Altafxx/AevumFlow.git
cd AevumFlow
cp .env.example .env
# Edit .env with your values
env -u DATABASE_URL docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build
```

### Production
```bash
git clone https://github.com/Altafxx/AevumFlow.git
cd AevumFlow
cp .env.example .env
# Edit .env with your values
docker compose -f docker-compose.prod.yml up -d
```

## 🔍 Troubleshooting

### Image Pull Issues
```bash
# Check if images exist
docker manifest inspect ghcr.io/altafxx/aevumflow/frontend:latest

# Force pull latest
docker compose -f docker-compose.prod.yml pull --ignore-pull-failures
```

### Build Issues
```bash
# Clean build
docker compose down
docker system prune -f
docker compose build --no-cache
```

### Check Running Containers
```bash
# View logs
docker compose logs -f

# Check container status
docker compose ps
```
