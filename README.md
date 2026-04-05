# Video Library Management System

This workspace contains a connected frontend and backend for the VLMS prototype.

## Workspace layout

- `apps/web`: React + Vite frontend
- `apps/api`: Express + TypeScript backend

## Local development

Install root tooling once:

```bash
npm install
```

Start both apps together from the workspace root:

```bash
npm run dev
```

Or start each app separately:

Start the API:

```bash
cd apps/api
npm install
npm run dev
```

Start the frontend in another terminal:

```bash
cd apps/web
npm install
npm run dev
```

The frontend uses `/api` requests and proxies them to the backend during development.

## Containerized run

You can also run the stack with Docker Compose:

```bash
docker compose up --build
```

- Web app: `http://localhost:8080`
- API: `http://localhost:4000`

The web container proxies `/api` traffic to the API container, so the browser can use one origin.

## Production deployment

The repository now includes a release workflow at `.github/workflows/release.yml` that publishes API and web images to GitHub Container Registry.

For a single-host production deploy, use `docker-compose.prod.yml` with `IMAGE_NAMESPACE=<owner>/<repo>` and the required secrets/env vars described in `docs/deployment.md`.

See [docs/deployment.md](docs/deployment.md) for the release and compose deployment details.

## Current status

- Frontend pages are connected to the backend over HTTP
- Uploads now send multipart form data with local file persistence
- Uploaded media files can be previewed through the player screen
- Admin status changes and demo reset go through the API
- Admin and upload routes now require a signed-in session
- Backend state now persists in SQLite (`apps/api/data/library.db` by default)
- Media storage uses a pluggable driver (`local` or `s3`) while keeping `/media/*` playback paths stable
- API now supports resumable upload sessions with chunked completion endpoints
- API includes a processing queue contract with ffmpeg task execution, artifact validation, and retry policy
- API now supports refresh-token session rotation and server-side session revocation
- API now exposes Prometheus-style metrics including request latency and processing queue depth
- Processing now generates a thumbnail plus an ABR HLS ladder with a master playlist
- Home catalog browsing now uses server-backed filtering, sorting, and pagination
- API now emits structured JSON request and server lifecycle logs
- API now emits trace-aware request and worker logs plus Prometheus metrics and alert rules
- Seed catalog items still use a placeholder player surface because they do not have source media files

## CI automation

GitHub Actions now runs API tests plus API/web production builds on pushes and pull requests via `.github/workflows/ci.yml`.

## Production work still required

- Configure production object storage credentials and policies for the `s3` media driver
- Expand processing with CDN publishing and optional DRM packaging
- Expand auth with external identity integration and MFA
- Add tracing/alerts and deployment configuration beyond the included container setup

## Local auth for development

- Default username: `admin`
- Default password: `vlms-admin`
- Override with `VLMS_ADMIN_USERNAME`, `VLMS_ADMIN_PASSWORD`, and `VLMS_AUTH_SECRET`
- Optional database location override: `VLMS_DB_PATH`
- Media storage defaults to `local`; set `VLMS_MEDIA_STORAGE_DRIVER=s3` and related `VLMS_MEDIA_S3_*` variables for object storage

## GitHub upload checklist

Use this checklist before pushing the repository to GitHub:

1. Copy environment templates and set your local values:
	- `apps/api/.env.example` to `apps/api/.env`
	- `apps/web/.env.example` to `apps/web/.env`
2. Confirm secret values are only in local `.env` files and not in tracked files.
3. Verify the root `.gitignore` is active so local data and build artifacts are excluded.
4. Run a quick quality pass:
	- `npm run test`
	- `npm run build`
5. Initialize git and create the first commit (if not already done):
	- `git init`
	- `git add .`
	- `git commit -m "Initial commit: Video Library Management System"`
6. Create a GitHub repository and push:
	- `git remote add origin https://github.com/<your-username>/<your-repo>.git`
	- `git branch -M main`
	- `git push -u origin main`
