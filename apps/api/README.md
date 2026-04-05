# VLMS API

Minimal Express + TypeScript backend for the Video Library Management System prototype.

## Scripts

- `npm install`
- `npm run dev`
- `npm run build`
- `npm start`
- `npm test`

The API runs on `http://localhost:4000` by default.

Optional environment variables:

- `PORT` to change the listening port
- `HOST` to change the bind host
- `CORS_ORIGIN` to restrict allowed browser origins in non-local environments
- `VLMS_DATA_DIR` to override the development data directory
- `VLMS_DB_PATH` to set the SQLite database file path explicitly
- `VLMS_ADMIN_USERNAME` to override the default development admin username
- `VLMS_ADMIN_PASSWORD` to override the default development admin password
- `VLMS_AUTH_SECRET` to override the development auth signing secret
- `VLMS_MEDIA_STORAGE_DRIVER` set to `local` (default) or `s3`
- `VLMS_MEDIA_S3_BUCKET` bucket name when `VLMS_MEDIA_STORAGE_DRIVER=s3`
- `VLMS_MEDIA_S3_REGION` region when `VLMS_MEDIA_STORAGE_DRIVER=s3`
- `VLMS_MEDIA_S3_ENDPOINT` optional custom endpoint for S3-compatible platforms (MinIO, R2, etc.)
- `VLMS_MEDIA_S3_ACCESS_KEY_ID` optional static access key when not using workload identity
- `VLMS_MEDIA_S3_SECRET_ACCESS_KEY` optional static secret when not using workload identity
- `VLMS_MEDIA_S3_FORCE_PATH_STYLE` optional path-style toggle (default `true`)
- `VLMS_FFMPEG_PATH` ffmpeg binary path (default `ffmpeg`)
- `VLMS_PROCESSING_MAX_ATTEMPTS` max job attempts before terminal failure (default `3`)
- `VLMS_PROCESSING_SIMULATE` set to `true` to simulate artifact outputs without invoking ffmpeg
- `VLMS_AUTH_MFA_ENABLED` set to `true` to require TOTP during login
- `VLMS_AUTH_MFA_SECRET` optional Base32 secret for TOTP MFA (falls back to `VLMS_AUTH_SECRET` if unset)

## Endpoints

- `GET /health`
- `GET /ready`
- `GET /metrics` Prometheus-style metrics for request latency, processing latency, outcomes, and queue depth
- `GET /api/home`
- `GET /api/videos`
- `GET /api/upload-overview`
- `GET /api/player`
- `GET /api/player/:videoId`
- `POST /api/auth/login`
- `GET /api/auth/me`
- `POST /api/auth/refresh`
- `POST /api/auth/logout`
- `GET /api/admin` requires a valid auth token
- `POST /api/videos` accepts JSON metadata or `multipart/form-data` with a `file` field and requires a valid auth token
- `POST /api/uploads/sessions` creates a resumable upload session and requires a valid auth token
- `PATCH /api/uploads/sessions/:sessionId/chunks` appends binary chunk data (`application/octet-stream`) to a session
- `POST /api/uploads/sessions/:sessionId/complete` finalizes a resumable upload and creates a video entry
- `PATCH /api/videos/:videoId/status` requires a valid auth token
- `POST /api/demo/reset` requires a valid auth token
- `POST /api/jobs/process/run` runs the processing queue worker on demand
- `GET /api/jobs` lists processing jobs with pipeline stage and artifact metadata
- `GET /api/jobs/:jobId` gets a processing job including ffmpeg-ready task model
- `GET /media/*` serves local uploads directly or proxies object storage reads depending on storage driver

## Persistence

Runtime changes are stored in a SQLite database (`data/library.db` by default) so uploads and status updates survive server restarts.

When a legacy `data/library-state.json` file exists and the database is empty, the API migrates that state into SQLite on startup.

With `VLMS_MEDIA_STORAGE_DRIVER=local`, uploaded source files are stored under `data/uploads` and served directly.

With `VLMS_MEDIA_STORAGE_DRIVER=s3`, uploads are written to object storage and streamed through `/media/*`.

## Processing pipeline behavior

- Direct multipart uploads create videos and queue processing jobs.
- Resumable uploads append chunks to a temporary session file, then create videos when complete.
- Each queued job carries a pipeline contract with stage/progress, artifact targets, and ffmpeg-ready command arguments.
- The worker executes ffmpeg tasks in sequence, validates expected outputs, and updates artifact readiness.
- The worker now generates a thumbnail plus a two-rendition HLS ladder and master manifest.
- In `s3` mode, the worker materializes source media locally for ffmpeg and uploads generated HLS/thumbnail artifacts back to object storage.
- Failed jobs are retried up to `VLMS_PROCESSING_MAX_ATTEMPTS`; after final failure they are marked failed and the video returns to `review`.
- A background worker loop runs every 8 seconds to move queued jobs through analyzing -> transcoding -> packaging -> finalizing.
- `POST /api/jobs/process/run` can be used for manual trigger from ops tooling.

## Auth/session behavior

- Login creates a persistent server-side session record and returns an access token plus refresh token.
- Access tokens are short-lived and validated against active session state.
- Refresh rotates the refresh token and issues a new access token.
- Logout revokes the server-side session so both access and refresh tokens become unusable.
- When `VLMS_AUTH_MFA_ENABLED=true`, login also requires a valid 6-digit TOTP code.

## Containers

The API can be built with the included Dockerfile and is also wired into the workspace `docker-compose.yml`.

## API hardening included

- `helmet` security headers
- request rate limiting on `/api`
- schema validation for upload and status mutation endpoints
- schema validation for catalog filter and pagination query parameters
- health and readiness endpoints for ops checks
- structured JSON request logs with request IDs
- automated integration tests with Vitest and Supertest

## Production gaps

- Expand authentication with external identity integration
- Expand processing workers for CDN publishing and optional DRM packaging
- Add tracing/alerts and deployment automation beyond the included CI/build pipeline