# VLMS Frontend Prototype

This folder contains the frontend for the Video Library Management System. It is built with React, TypeScript, Vite, and React Router, and now talks to the backend over HTTP.

## What is implemented

- Multi-page frontend routes for Home, Upload, Player, and Admin
- Shared HTTP client in `src/services/api.ts`
- Shared app state for uploads and current player selection in `src/context/VlmsContext.tsx`
- Interactive search, category filters, status filters, sorting, and pagination on the Home page
- Upload form that sends metadata plus a real video file through the API
- Data-driven player and admin pages that react to new uploads
- Player page that uses a real HTML5 video element when an uploaded media file exists
- Sign-in page plus protected admin and upload routes
- Access-token + refresh-token handling with automatic refresh retry on 401 responses
- Sign-in page now includes an optional MFA code field for TOTP-enabled environments
- Configurable API base URL with Vite proxy support for local development

## Run locally

```bash
npm install
npm run dev
```

If the API is running on a different origin, create `.env` from `.env.example` and set `VITE_API_BASE_URL`.

For containerized usage, the included Nginx config proxies `/api` to the backend service so the frontend can stay on a single origin.

Production build:

```bash
npm run build
```

## Project structure

- `src/pages` route-level pages
- `src/components` reusable UI blocks
- `src/context` shared app state
- `src/services` API client and async data source
- `src/data` seed content and static copy
- `src/types` shared TypeScript models

## Notes

- During development, the frontend proxies `/api` requests to the backend server.
- During development, the frontend also proxies `/media` requests for uploaded source files.
- Seed catalog items still use a placeholder playback surface because they do not include source media.
- Default development credentials are `admin` / `vlms-admin` unless overridden by the API environment.

## What is still left for full project completion

- External identity provider integration
- TOTP MFA is supported for the built-in local auth flow via the login page
- Deep observability dashboards/alerts and full deployment automation
- Video processing for S3 source/processed artifact workflows
- Audit logging and larger-scale discovery features beyond the current catalog controls
- Production-grade end-to-end and load testing
