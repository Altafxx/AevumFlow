# AevumFlow

AevumFlow is a video-on-demand app. People sign in, upload videos, and watch them as HLS. NGINX with the Kaltura VOD module serves the streams. A Next.js app handles accounts, the library, and the admin panel.

For how to use the site, from a visitor through a super admin, see [docs/README.md](docs/README.md).

## Features

- HLS playback through `master.m3u8`
- Uploads with generated renditions, a thumbnail, and an optional hover preview
- Folders, public and private videos, and API keys for external players
- Accounts with guest, user, admin, and super admin roles
- Personal statistics and a staff-wide statistics page
- Email verification and SMTP, when mail is configured

## Prerequisites

- Docker and Docker Compose
- Disk space for the video files
- Linux or macOS. On Windows, use WSL2.

## Installation

1. Clone the repository:

```bash
git clone https://github.com/Altafxx/aevumflow.git
cd aevumflow
```

2. Copy the environment file and set `NEXTAUTH_URL` and `NEXTAUTH_SECRET`:

```bash
cp .env.example .env
```

`NEXTAUTH_SECRET` is a random value from `openssl rand -base64 32`. Generate it and paste it into `.env`:

```bash
openssl rand -base64 32
```

Or let `bun run generate-secret` run that same command and write it into `.env` when `NEXTAUTH_SECRET` is empty:

```bash
bun run generate-secret
```

Leave `DATABASE_URL` empty unless you intend to override the database path. A value set in the shell overrides `.env`.

SMTP values are optional at first. Mail is required before email verification or emailed account-change codes can be sent. The setup wizard can fill these in, and staff can change them later in Admin.

3. Start the stack:

```bash
docker compose up -d --build
```

Docker builds for the machine it is running on. The first start creates `data/` for videos, manifests, previews, the placeholder thumbnail, the database, and MinIO. Stop the stack with `docker compose down`.

4. Open `http://localhost:3000`. When no super admin exists, the app sends you to `/setup` to create that account. Setup is a one-time wizard: the admin password, optional mail, and the home-page hover style.

## What is running

| Service | Address | Purpose |
| --- | --- | --- |
| Site | `http://localhost:3000` | NGINX on port 3000, proxying to the Next.js app and serving video |
| MinIO | `http://localhost:9000` | Thumbnail storage. Bound to localhost only, and the bucket is private. |
| MinIO console | `http://localhost:9001` | MinIO admin UI, bound to localhost only. The port comes from `MINIO_CONSOLE_PORT`. |

Thumbnails reach the browser through `/previews/<id>?kind=thumbnail`, which applies the same access check as the video. Starting the app removes any public read policy left on the thumbnail bucket by an older install.

To use an existing MinIO on the same machine (`MINIO_ENDPOINT=host.docker.internal`) or on another device, set `MINIO_ENDPOINT`, `MINIO_PORT`, `MINIO_USE_SSL`, `MINIO_BUCKET`, and the credentials in `.env`, then start only the app and video services with `docker compose up -d app video`. To expose the bundled MinIO on your LAN instead of localhost only, set `MINIO_BIND_HOST=0.0.0.0`.

Video files and JSON manifests live in `data/vod` and `data/json`. Hover previews live in `data/previews`. The SQLite database lives in `data/sqlite`.

A playback URL looks like:

```text
http://localhost:3000/video/<workspace-id>/<video-id>.json/master.m3u8
```

Folders only control who can see a video, so putting a video in a folder, or deleting the folder, never changes its URL. Every video uses the `<workspace-id>/<video-id>` URL, including videos uploaded before this layout. Copy the exact URL from the video page.

## Configuration

- `.env`, copied from `.env.example`: site URL, auth secret, SMTP, MinIO, and allowed origins
- `docker-compose.yml`: services, ports, and volumes
- `docker/nginx.conf`: NGINX and Kaltura VOD
- Admin → Settings, after setup: verification, account-change codes, public playback keys, hover style, and SMTP

## Development

The project uses [Bun](https://bun.sh) for installing packages and running scripts. Node.js 24 still runs the app, workers, and tests. Use `bun install`, `bun run test`, `bun run typecheck`, and `bun run lint` locally.

There are two Docker setups:

- **Development** runs `bun run dev` (Next.js with hot reload). `src`, `public`, `scripts`, and the config files are mounted into the containers, so most edits show up without a rebuild. Changes to `package.json` or `bun.lock` need a rebuild.

  ```bash
  env -u DATABASE_URL docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build
  ```

- **Production-style** (the default `docker-compose.yml`) runs the compiled build. `src` is mounted into the container, but the running site uses the compiled `.next` output. After a UI, route, or server-action change, rebuild the app:

  ```bash
  env -u DATABASE_URL docker compose up -d --build app
  ```

`env -u DATABASE_URL` keeps a shell database URL from overriding `.env`.

Logs:

```bash
docker compose logs
```

## License

Don't know yet which to choose, just use how ever you want. Probally will be using WTFPL in the future. Lol


## Contributing

Pull requests are welcome. For a large change, open an issue first.
