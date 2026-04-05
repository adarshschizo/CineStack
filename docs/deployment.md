# Deployment

This workspace supports two deployment paths:

1. Docker Compose for local or single-host deployments.
2. GitHub Actions release workflow that builds and publishes API and web container images to GitHub Container Registry.

## Release workflow

The release workflow lives at `.github/workflows/release.yml` and runs on:

- pushes to `main` or `master`
- version tags like `v1.2.3`
- manual dispatch

It publishes two images:

- `ghcr.io/<owner>/<repo>/api`
- `ghcr.io/<owner>/<repo>/web`

## Production compose

Use `docker-compose.prod.yml` on a host that can pull the published images.

Required or recommended variables:

- `VLMS_AUTH_SECRET`
- `VLMS_MEDIA_STORAGE_DRIVER`
- `VLMS_MEDIA_S3_BUCKET` when using S3
- `VLMS_MEDIA_S3_REGION`
- `VLMS_MEDIA_S3_ENDPOINT` for S3-compatible storage
- `VLMS_MEDIA_S3_ACCESS_KEY_ID`
- `VLMS_MEDIA_S3_SECRET_ACCESS_KEY`
- `VLMS_FFMPEG_PATH` if ffmpeg is not on PATH
- `VLMS_PROCESSING_SIMULATE=false` for real processing

The API container exposes `/health`, `/ready`, and `/metrics` for health and observability checks.
